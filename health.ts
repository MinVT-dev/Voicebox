/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Discord updates break things quietly. These checks turn that into a readable message.

import { getUserSettingLazy } from "@api/UserSettings";
import { PluginNative } from "@utils/types";
import { findByPropsLazy, findStoreLazy } from "@webpack";
import { FluxDispatcher, MediaEngineStore, MessageStore } from "@webpack/common";
import { patches } from "@webpack/patcher";

import { Check, watchdogDetails, watchdogText } from "./core/live";
import { guardDryRun } from "./core/selfcheck";
import { isGuardAttached } from "./guard";
import { faults } from "./heal";

const SoundboardStore = findStoreLazy("SoundboardStore");
const VoiceActions = findByPropsLazy("toggleSelfMute");
const VoiceChannels = findByPropsLazy("selectVoiceChannel", "selectChannel");

const SCREEN: [name: string, selector: string][] = [
    ["Corner, kennel and short sight", '[data-list-id="chat-messages"]'],
    ["Hood and eyes down", '[id^="message-username-"]'],
    ["Straitjacket and armbinder", '[class*="channelTextArea"]'],
    ["Blind typing and heavy cuffs", '[class*="channelTextArea"] [role="textbox"]'],
    ["Late hearing", 'li[id^="chat-messages-"]'],
    ["Straitjacket buttons", '[class*="attachWrapper"], [class*="expression-picker-chat-input-button"]'],
    ["Blinders and spreader bar", '[data-list-item-id^="guildsnav___"]'],
    ["Held at the bottom", '[class*="messagesWrapper"]'],
    ["Slow walk and wallpaper", '[class*="chatContent"]']
];

/** what the newer restraints ask of Discord's stores */
const STORES: [name: string, part: () => unknown][] = [
    ["Muzzled mic", () => MediaEngineStore.getInputVolume],
    ["Name shuffle", () => (MessageStore as any).getMessages],
    ["Soundboard voice", () => (SoundboardStore as any).getSoundById],
    ["Their sounds only", () => (FluxDispatcher as any).addInterceptor]
];

/**
 * Everything there is to check, for the panel and !health. Wider than the check at start: a change
 * to Discord that hasn't been needed yet shows up here too. Nothing is sent.
 */
export function runSelfCheck(): Check[] {
    const through = guardDryRun(Date.now());
    const waiting = patches.filter(patch => patch.plugin === "Voicebox" && !patch.all).map(patch => String(patch.find));
    return [
        ...runHealthChecks(),
        ...STORES.map(([name, part]) => probe(`${name} (Discord)`, "Discord's part for this wasn't found", () => typeof part() === "function")),
        { name: "Network blocks", ok: !through.length, detail: through.length ? `would get through: ${through.join(", ")}` : "all stop what they should" },
        {
            name: "Discord hooks", ok: !waiting.length,
            detail: waiting.length ? `not applied yet (open that screen once, or Discord changed): ${waiting.join(", ")}` : "all applied"
        }
    ];
}

export type { Check } from "./core/live";

/** what the main process sees of the watchdog's heartbeat and log, or nothing when it can't be asked */
async function watchdogInfo() {
    const native = (globalThis as any).VencordNative?.pluginHelpers?.Voicebox as PluginNative<typeof import("./native")> | undefined;
    try {
        return await native?.watchdogStatus?.();
    } catch {
        return undefined;
    }
}

/** how the watchdog is doing, as one line */
export const watchdogLine = async (now = Date.now()): Promise<string> => watchdogText(await watchdogInfo(), now);
/** the same with its last restart and how to start it, for the panel */
export const watchdogForPanel = async (now = Date.now()) => watchdogDetails(await watchdogInfo(), now);

function probe(name: string, broken: string, test: () => boolean): Check {
    let ok = false;
    try {
        ok = test();
    } catch { /* a missing module throws, which is the failure we're looking for */ }
    return { name, ok, detail: ok ? "working" : broken };
}

export function runHealthChecks(): Check[] {
    return [
        // what stopped working while it ran, and was switched off by itself
        ...faults().map(({ label, error }) => ({ name: label, ok: false, detail: `switched off by itself (${error}), tried again every ten minutes` })),
        probe("Network guard", "not attached, so locks are refused", isGuardAttached),
        probe("Voice gag", "Discord's mute controls weren't found", () =>
            typeof VoiceActions.toggleSelfMute === "function"
            && typeof VoiceActions.toggleSelfDeaf === "function"
            && typeof MediaEngineStore.isSelfMute === "function"),
        // only judged once some messages are on screen
        probe("Blindfold and earmuffs", "messages aren't marked as yours or not; is ThemeAttributes working?", () =>
            !document.querySelector('[id^="chat-messages-"]') || !!document.querySelector("[data-is-self]")),
        probe("Call ban", "Discord's call controls weren't found", () => typeof VoiceChannels.selectVoiceChannel === "function"),
        probe("Muffled ears, push-to-talk and no camera", "Discord's voice settings weren't found", () =>
            [MediaEngineStore.getOutputVolume, MediaEngineStore.getMode, MediaEngineStore.getModeOptions, MediaEngineStore.isVideoEnabled]
                .every(f => typeof f === "function")),
        probe("Status collar", "Discord's custom status setting wasn't found", () => {
            getUserSettingLazy("status", "customStatus")!.getSetting();
            return true;
        }),
        // the screen restraints hang on how Discord builds its page; each is judged only when a chat is open
        ...SCREEN.map(([name, selector]) => probe(name, `Discord's page changed: nothing matches ${selector}`, () =>
            !document.querySelector('[id^="chat-messages-"]') || !!document.querySelector(selector)))
    ];
}
