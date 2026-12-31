/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The web remote's side in the plugin: opens and closes the page, and carries out what is pressed on it as the keyholder
// you chose, with what that keyholder may do. While you are held the page only adds, so whoever has the address, you too,
// can't let you out with it.

import { Logger } from "@utils/Logger";
import { PluginNative } from "@utils/types";
import { ChannelStore } from "@webpack/common";

import { parseCommand } from "./core/commands";
import { plainText } from "./core/format";
import { oneLine } from "./core/help";
import { KEY_PATTERN, webButtons, webLine } from "./core/webRemote";
import { alertUser, nameOf, placeOf, runCommand } from "./engine";
import { settings } from "./settings";
import { getState } from "./state";
import { Asked } from "./webServer";

const logger = new Logger("Voicebox");
const native = () => (globalThis as any).VencordNative?.pluginHelpers?.Voicebox as PluginNative<typeof import("./native")> | undefined;

export interface WebState { on: boolean; port?: number; addresses: string[]; said: string; }
let current: WebState = { on: false, addresses: [], said: "Switched off." };
const listeners = new Set<() => void>();
export const webState = (): WebState => current;
export const onWebChange = (listener: () => void) => (listeners.add(listener), () => void listeners.delete(listener));
const tell = (next: WebState) => {
    current = next;
    listeners.forEach(listener => listener());
};

/** a key nobody can guess, made here */
export const newKey = (): string => [...crypto.getRandomValues(new Uint8Array(16))].map(byte => byte.toString(16).padStart(2, "0")).join("");

/** who the page acts as, while they are still a keyholder */
const actsAs = () => {
    const id = settings.store.webRemoteAs?.trim();
    const perms = id && Object.hasOwn(settings.store.keyholders, id) ? settings.store.keyholders[id] : undefined;
    return perms ? { id: id!, perms } : undefined;
};

/** What a question from the page gets back. */
export function answerWeb(asked: Asked): unknown {
    const who = actsAs();
    if (!who) return { error: "Nobody is chosen for this page.", now: "Nobody is chosen for this page yet.", buttons: [], text: "Nobody is chosen for this page." };
    const place = placeOf(ChannelStore.getDMFromUserId(who.id) ?? "0");
    if (asked.kind === "state")
        return { now: plainText(oneLine(getState(), place, Date.now())), buttons: webButtons(who.perms).map(({ id, label, group, slider }) => ({ id, label, group, slider: slider && { ...slider, start: getState().fx?.strength?.all ?? slider.start } })) };
    const line = webLine(asked.id, asked.value);
    const parsed = line && parseCommand(line);
    if (!parsed || !parsed.ok) return { text: "That button isn't on this page." };
    const outcome = runCommand(parsed.command, { kind: "keyholder", id: who.id, perms: who.perms }, place, undefined, false, true);
    if (!outcome.refused) alertUser(`${nameOf(who.id)}'s web remote: !${parsed.command.name}`, outcome.reply);
    return { text: plainText(outcome.reply) || "Done." };
}

/** counts up at every start and stop, so an older loop knows that it is over */
let round = 0;

async function listen(mine: number) {
    while (mine === round) {
        const asked = await native()?.webTake?.() ?? [];
        for (const each of asked) {
            let answer: unknown;
            try {
                answer = mine === round ? answerWeb(each) : { error: "The remote was switched off." };
            } catch (error) {
                logger.warn("The web remote could not do that", error);
                answer = { text: "That didn't work." };
            }
            void native()?.webAnswer?.(each.n, answer);
        }
    }
}

export async function startWeb(): Promise<void> {
    const mine = ++round;
    if (!settings.store.webRemote) return;
    if (!KEY_PATTERN.test(settings.store.webRemoteKey ?? "")) settings.store.webRemoteKey = newKey();
    try {
        const started = await native()?.webStart?.(Number(settings.store.webRemotePort), settings.store.webRemoteKey);
        if (mine !== round) return;
        if (!started?.ok) return tell({ on: false, addresses: [], said: started ? `Couldn't start: ${started.error}.` : "Not available here: it needs the Discord app, restarted once after the update." });
        tell({ on: true, port: started.port, addresses: started.addresses ?? [], said: "The page is open on your own network." });
        void listen(mine).catch(error => {
            logger.warn("The web remote stopped", error);
            if (mine === round) void stopWeb();
        });
    } catch (error) {
        logger.warn("Could not start the web remote", error);
        tell({ on: false, addresses: [], said: "Couldn't start." });
    }
}

export async function stopWeb(): Promise<void> {
    round++;
    tell({ on: false, addresses: [], said: "Switched off." });
    try {
        await native()?.webStop?.();
    } catch (error) {
        logger.warn("Could not stop the web remote", error);
    }
}
