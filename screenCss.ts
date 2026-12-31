/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The styles that follow what you wear: which parts of the window are covered, dimmed or turned.

import { ChannelStore, SelectedChannelStore, UserStore } from "@webpack/common";

import { borderCss } from "./core/companion";
import { effectiveRestraints, pinnedTo } from "./core/events";
import { bubbleCss, padlockCss } from "./core/extras";
import { fxCss, spiralCss } from "./core/fxLook";
import { casualGags } from "./core/lock";
import { cheaply } from "./core/screen";
import { packTheme } from "./packs";
import { hidden, isExcluded, late } from "./restraints";
import { screenCss } from "./screen";
import { light, settings, still } from "./settings";
import { getState } from "./state";

const HEAT_FULL = 50;
export const DIGITS = /^\d+$/;

/** each theme's accent and background */
const THEME_COLOURS = {
    rose: ["#ff6fb5", "#2a0f1c"], violet: ["#9b59ff", "#1a1030"], midnight: ["#3b82f6", "#0b1020"],
    emerald: ["#22c55e", "#0b1f14"], gold: ["#d4a017", "#221a05"], mono: ["#d0d0d0", "#151515"]
} as const;

/** The rules that name particular people or channels, which a fixed stylesheet can't. */
export function extraCss(): string {
    const { lock } = getState();
    const rules: string[] = [];

    if (settings.store.blindfoldShowKeyholders) {
        for (const id of Object.keys(settings.store.keyholders).filter(id => DIGITS.test(id))) {
            rules.push(`.vc-voicebox-blindfold [data-author-id="${id}"] :is([id^="message-content-"], [id^="message-accessories-"], img[class*="avatar"]) { filter: none !important; }`);
            rules.push(`.vc-voicebox-hood [data-author-id="${id}"] :is([id^="message-username-"], img[class*="avatar"]) { filter: none !important; }`);
            rules.push(`.vc-voicebox-blinkers [data-author-id="${id}"] [id^="message-accessories-"] :is(article, video, img) { filter: none !important; }`);
            rules.push(`.vc-voicebox-blinkers [data-author-id="${id}"] [id^="message-accessories-"] > * { filter: none !important; }`);
        }
    }
    const border = borderCss(settings.store.screenBorder);
    if (border) rules.push(border);
    if (settings.store.screenPadlock) rules.push(padlockCss(lock, Date.now()));
    // while you're locked or wearing a casual gag
    rules.push(bubbleCss(settings.store.gagBubbles && (!!lock || casualGags(getState(), Date.now()).length > 0)));
    const { collar, collarColour, ownColour } = getState();
    const real = (colour: string | undefined) => /^#[0-9a-f]{6}$/.test(colour ?? "") ? colour : undefined;
    // the holder's colour wins over your own
    const tint = real(collarColour) ?? real(ownColour);
    const rgb = (hex: string) => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16)).join(" ");
    const edged = (id: string, colour: string) =>
        `[data-author-id="${id}"] { box-shadow: inset 4px 0 0 ${colour}; background: rgb(${rgb(colour)} / 8%); }`;
    // each keyholder's messages edged in the colour they, or you, picked
    const colours = settings.store.keyholderColours ?? {};
    for (const id of Object.keys(settings.store.keyholders).filter(id => DIGITS.test(id))) {
        const colour = real(colours[id]);
        if (colour) rules.push(edged(id, colour));
    }
    // what your collar's holder says stands out, in gold unless a colour was chosen
    if (collar && DIGITS.test(collar)) rules.push(edged(collar, real(collarColour) ?? real(colours[collar]) ?? tint ?? "#d4a017"));
    const theme = packTheme() ?? THEME_COLOURS[settings.store.theme as keyof typeof THEME_COLOURS];
    if (theme) {
        const [accent, back] = theme;
        rules.push(`.vc-voicebox-banner { border-color: ${accent} !important; background: ${back} !important; color: #f5f5f5 !important; box-shadow: 0 0 14px rgb(${rgb(accent)} / 35%) !important; }`);
        rules.push(`.vc-voicebox-panel { border-left: 3px solid ${accent}; padding-left: 12px; } .vc-voicebox-panel :is(h2, h3, h5) { color: ${accent} !important; }`);
        // the screen's edges glow in the theme while anything holds you
        if ((lock || collar) && light() < 2) rules.push(`html::after { content: ""; position: fixed; inset: 0; z-index: 997; pointer-events: none; box-shadow: inset 0 0 36px rgb(${rgb(accent)} / 30%); }`);
    }
    // bars across the screen while kennelled
    if (pinnedTo(getState(), Date.now())?.pin === "kennel")
        rules.push('#app-mount::after { content: ""; position: fixed; inset: 0; z-index: 997; pointer-events: none; border-block: 12px solid #202226; background: repeating-linear-gradient(90deg, transparent 0 64px, rgb(24 26 30 / 78%) 64px 74px, rgb(210 214 220 / 55%) 74px 76px, transparent 76px 78px); }');
    // the collar's colour lies over the whole window
    if (collar && tint && light() < 2)
        rules.push(`body::before { content: ""; position: fixed; inset: 0; z-index: 998; pointer-events: none; background: rgb(${rgb(tint)} / 5%); box-shadow: inset 0 0 0 3px ${tint}, inset 0 0 70px rgb(${rgb(tint)} / 35%); }`);
    for (const id of hidden) rules.push(`[id="message-content-${id}"] { filter: blur(12px) !important; }`);
    const now = Date.now();
    const deaf = effectiveRestraints(getState(), now).latehearing;
    for (const [id, until] of late) {
        // taking the restraint off lets everything through at once
        if (!deaf || until <= now) late.delete(id);
        else rules.push(`[id="chat-messages-${id}"] { visibility: hidden !important; }`);
    }
    const { anchor } = getState();
    if (anchor && DIGITS.test(anchor) && effectiveRestraints(getState(), Date.now()).spreader) {
        // only dimmed, so a folder holding the server can still be opened
        rules.push('[data-list-item-id^="guildsnav___"] { opacity: 0.15; }');
        rules.push(`[data-list-item-id="guildsnav___home"], [data-list-item-id="guildsnav___${anchor}"] { opacity: 1 !important; }`);
    }
    if (settings.store.strikeHeat && lock?.strikes && light() < 2) {
        // the edges close in as strikes climb, as far as they go at fifty
        const heat = Math.min(1, lock.strikes / HEAT_FULL);
        rules.push(`body::after { content: ""; position: fixed; inset: 0; z-index: 999; pointer-events: none; box-shadow: inset 0 0 ${Math.round(40 + 160 * heat)}px ${Math.round(4 + 36 * heat)}px rgb(0 0 0 / ${(0.25 + 0.5 * heat).toFixed(2)}); }`);
    }
    if (lock?.tunnel && lock.confinement.length) {
        const channels = [...lock.confinement, ...lock.excluded].filter(id => DIGITS.test(id));
        const servers = channels.map(id => ChannelStore.getChannel(id)?.guild_id).filter(Boolean);
        rules.push('[data-list-item-id^="channels___"], [data-list-item-id^="private-channels"], [data-list-item-id^="guildsnav___"] { opacity: 0.06; pointer-events: none; }');
        // home stays reachable, or your DMs would be gone too
        for (const id of [...channels, ...servers, "home"])
            rules.push(`[data-list-item-id$="___${id}"] { opacity: 1 !important; pointer-events: auto !important; }`);
    }
    const channelId = SelectedChannelStore.getChannelId();
    // under a hood the edges of the window fog over
    if (settings.store.hoodFog && effectiveRestraints(getState(), now).hood && !isExcluded(channelId))
        rules.push('#app-mount::before { content: ""; position: fixed; inset: 0; z-index: 996; pointer-events: none; backdrop-filter: blur(4px); background: rgb(210 215 225 / 14%); mask-image: radial-gradient(ellipse at center, transparent 42%, #000 88%); }');
    rules.push(...fxCss(getState(), effectiveRestraints(getState(), now), UserStore.getCurrentUser()?.id, now, isExcluded(channelId)));
    if (!still() && !isExcluded(channelId)) rules.push(spiralCss(getState(), now));
    rules.push(...screenCss(getState(), effectiveRestraints(getState(), now), channelId, isExcluded(channelId)));
    return cheaply(rules.filter(Boolean).join("\n"), light());
}
