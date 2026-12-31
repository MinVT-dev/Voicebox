/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Looks once a day whether a newer Voicebox has been published, and tells you once for each version. The request is
// made by the main process (native.ts), to one fixed address, and sends nothing about you.

import { Logger } from "@utils/Logger";
import { PluginNative } from "@utils/types";

import { VERSION } from "./core/types";
import { CHECK_EVERY_MS, isNewer, updateLine } from "./core/update";
import { alertUser } from "./engine";
import { settings } from "./settings";

const logger = new Logger("Voicebox");

export interface UpdateInfo { latest?: string; at?: number; told?: string; }

let timer: ReturnType<typeof setInterval> | undefined;
let first: ReturnType<typeof setTimeout> | undefined;

export const updateTuning = { firstMs: 90_000, everyMs: 6 * 60 * 60_000 };

/** Asks whether there is a newer version, if it is time or you pressed the button. Returns a line saying what is known. */
export async function checkUpdate(button: boolean): Promise<string> {
    const info: UpdateInfo = settings.store.updateInfo ?? {};
    const now = Date.now();
    if (!settings.store.updateCheck && !button) return updateLine(VERSION, info.latest, info.at, now);
    if (!button && info.at && now - info.at < CHECK_EVERY_MS) return updateLine(VERSION, info.latest, info.at, now);

    const native = (globalThis as any).VencordNative?.pluginHelpers?.Voicebox as PluginNative<typeof import("./native")> | undefined;
    let answer: { version?: string; error?: string; } | undefined;
    try {
        answer = await native?.updateCheck?.();
    } catch (error) {
        logger.warn("Could not check for updates", error);
    }
    if (!answer?.version) return `Updates: couldn't check (${answer?.error ?? "not available here"}). ${updateLine(VERSION, info.latest, info.at, now)}`;

    if (isNewer(answer.version, VERSION) && notes?.version !== answer.version) {
        const lines = await native?.updateNotes?.(answer.version).catch(() => []) ?? [];
        notes = { version: answer.version, lines };
    }
    let { told } = info;
    if (isNewer(answer.version, VERSION) && told !== answer.version) {
        told = answer.version;
        alertUser("Update", `Voicebox V${answer.version} is out, and you have V${VERSION}.${notes?.lines.length ? ` New: ${notes.lines.slice(0, 3).map(line => line.split(":")[0]).join(", ")}.` : ""} The Health tab shows what changed and can update a git install.`);
    }
    settings.store.updateInfo = { latest: answer.version, at: now, ...told ? { told } : {} };
    return updateLine(VERSION, answer.version, now, now);
}

let notes: { version: string; lines: string[]; } | undefined;
/** what is new in the version that is out, when there is a newer one */
export const updateNews = (): { version: string; lines: string[]; } | undefined => notes && isNewer(notes.version, VERSION) ? notes : undefined;
export const updateWaiting = (): boolean => isNewer(settings.store.updateInfo?.latest ?? "", VERSION);

const nativeSide = () => (globalThis as any).VencordNative?.pluginHelpers?.Voicebox as PluginNative<typeof import("./native")> | undefined;

/** What the update is doing right now, or nothing while none runs. */
export const updateStep = async (): Promise<{ name: string; since: number; } | undefined> => {
    try {
        return await nativeSide()?.updateProgress?.();
    } catch {
        return undefined;
    }
};

/** Builds the files that are here, without fetching any. Says how it went. */
export async function buildAgain(): Promise<string> {
    try {
        return await nativeSide()?.updateBuild?.() ?? "Building from here isn't available. UPDATING.md in the repository shows how.";
    } catch (error) {
        logger.warn("Could not build", error);
        return "Building didn't work. What runs now stays as it is.";
    }
}

/** whether what an update said means that a restart brings it in */
export const needsRestart = (said: string): boolean => /^(?:Updated|Built)\./.test(said);

/** Updates a git install, after you pressed the button twice: gets the new files and builds. Says how it went. */
export async function installUpdate(): Promise<string> {
    try {
        return await nativeSide()?.updateInstall?.() ?? "Updating from here isn't available. UPDATING.md in the repository shows how.";
    } catch (error) {
        logger.warn("Could not update", error);
        return "The update didn't work. Nothing was changed that UPDATING.md can't put right.";
    }
}

export function startUpdates() {
    first = setTimeout(() => void checkUpdate(false), updateTuning.firstMs);
    timer = setInterval(() => void checkUpdate(false), updateTuning.everyMs);
}

export function stopUpdates() {
    clearTimeout(first);
    clearInterval(timer);
    first = timer = undefined;
}

export const updateStatus = (): string => {
    const info: UpdateInfo = settings.store.updateInfo ?? {};
    return updateLine(VERSION, info.latest, info.at, Date.now());
};
