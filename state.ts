/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import * as DataStore from "@api/DataStore";
import { Logger } from "@utils/Logger";
import { useForceUpdater } from "@utils/react";
import { useEffect } from "@webpack/common";

import { GAG_IDS } from "./core/gags";
import { addEvent, reconcileLock, sanitizeLock } from "./core/lock";
import { repairState, works } from "./core/repair";
import { emptyState, GagState, SoftGag, unbound } from "./core/types";
import { defaultGag, settings } from "./settings";
import { measure } from "./usage";

const logger = new Logger("Voicebox");
/** The second copy of the lock, in IndexedDB, so editing the settings file does not remove it. */
const MIRROR_KEY = "Voicebox_lock";

interface Mirror {
    lock: GagState["lock"];
    released: string[];
}

let current = emptyState();
/** the backup must not be overwritten before it has been read */
let mirrorRead = false;
const listeners = new Set<(next: GagState, previous: GagState) => void>();

export const getState = () => current;

export function subscribe(listener: (next: GagState, previous: GagState) => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
}

/** Filled in by the engine, which imports this file. */
export const stateHooks = {
    onSaveFailed() { }
};
let warnedSave = false;

/** Never throws: a save that fails must not block a message, a command or switching off. */
function persist() {
    const copy: GagState = JSON.parse(JSON.stringify(current));
    try {
        settings.store.state = copy;
        warnedSave = false;
    } catch (error) {
        logger.error("Could not save the gag state", error);
        if (!warnedSave) stateHooks.onSaveFailed();
        warnedSave = true;
    }
    if (!mirrorRead) return;
    DataStore.set(MIRROR_KEY, { lock: copy.lock, released: copy.released } satisfies Mirror)
        .catch(error => logger.error("Could not save the backup copy of the lock", error));
}

export function setState(next: GagState) {
    if (next === current) return;
    const previous = current;
    current = next;
    measure("saving", persist);
    // whoever listens is on their own: one that fails keeps neither the others nor the change itself back
    listeners.forEach(listener => {
        try {
            listener(next, previous);
        } catch (error) {
            logger.error("Something that follows your state failed", error);
        }
    });
}

/** V2 kept a JSON string of channel ID to { expiresAt, type }. */
function migrateLegacy(now: number): SoftGag[] {
    try {
        const map = JSON.parse(settings.store.gaggedChannelsJson || "{}");
        return Object.entries<any>(map)
            .filter(([, data]) => data && !(data.expiresAt && data.expiresAt <= now))
            .map(([id, data]) => ({
                scope: { kind: "channel", id },
                layers: [GAG_IDS.has(data.type) ? data.type : defaultGag()],
                intensity: 5,
                expiresAt: data.expiresAt
            }));
    } catch (error) {
        logger.warn("Old gag data could not be read", error);
        return [];
    }
}

/** what was left out of your saved state at the last load, because nothing could run on it */
let dropped: string[] = [];
export const droppedAtLoad = () => dropped;

/**
 * Loads the settings copy at once, so nothing slips out while IndexedDB answers, then checks it
 * against the backup copy. Resolves to true when the backup had to restore a lock.
 */
export async function loadState(): Promise<boolean> {
    const now = Date.now();
    mirrorRead = false;
    const raw: Partial<GagState> | null = settings.store.state ? JSON.parse(JSON.stringify(settings.store.state)) : null;
    const repaired = repairState({ ...raw, version: 1, lock: sanitizeLock(raw?.lock, now) }, now);
    dropped = repaired.dropped;
    const stored: GagState = { ...repaired.state, soft: [...repaired.state.soft, ...migrateLegacy(now)] };
    settings.store.gaggedChannelsJson = "{}";

    current = { ...stored, lock: reconcileLock(stored.lock, null, stored.released, now).lock };

    let mirror: Mirror | undefined;
    try {
        // the second key is where V2 kept it, read until V3 has saved its own
        mirror = await DataStore.get<Mirror>(MIRROR_KEY) ?? await DataStore.get<Mirror>("GagSpeakMeV3_lock") ?? await DataStore.get<Mirror>("GagSpeakMeV2_lock");
    } catch (error) {
        logger.error("Could not read the backup copy of the lock", error);
    }
    mirrorRead = true;

    const released = [...new Set([...current.released, ...mirror?.released ?? []])].slice(-100);
    // read `current` again: a command may have changed things while we waited
    let { lock, restored } = reconcileLock(current.lock, mirror?.lock, released, now);
    // a backup copy nothing can run on is no lock either
    if (lock && !works({ ...current, lock }, now)) {
        lock = null;
        restored = false;
        dropped = [...dropped, "lock"];
    }
    let next: GagState = { ...current, lock, released };

    if (raw?.lock && !lock) {
        next = addEvent({ ...next, ...unbound(), released: [...released, ...typeof raw.lock.id === "string" ? [raw.lock.id] : []] },
            dropped.includes("lock") ? "A lock was damaged and couldn't be kept, so it ended." : "A lock ran out while Discord was closed.", now);
    }
    setState(next);
    return restored;
}

export function useGagState(): GagState {
    const update = useForceUpdater();
    useEffect(() => subscribe(() => update()), []);
    return current;
}
