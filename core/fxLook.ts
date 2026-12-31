/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// How the effects look and how heavy they are, worked out from the state: the rules for the page, and the numbers the
// screen side draws with. Pure.

import { dots, factorOf, Fx, fxOn, metalWorn, specOf, strengthOf, Strong, timeOf } from "./fx";
import { meterLevel } from "./pets";
import { cssString } from "./screen";
import { GagState, MUFFLE_FLOOR, Restraints } from "./types";

/** chats switched within this long of each other are one hurry */
export const HURRY_MS = 10_000;
/** a visor is as clear again after this long without typing */
export const CLEARS_MS = 12_000;

/** an effect's share of its plain strength, with the attention bar counted in */
export const factor = (state: GagState, name: Strong, now: number) => factorOf(state, name, now, meterLevel(state, now));
const strength = (state: GagState, name: Strong, now: number) => strengthOf(state, name, now, meterLevel(state, now));

/** What is left of a turn of the wheel under chains, out of 1. */
export const scrollShare = (state: GagState, worn: Restraints, now: number) => fxOn(state, "chains", now)
    ? 1 / (1 + 0.5 * metalWorn(state, worn) * factor(state, "chains", now)) : 1;

/** How long a chat takes to appear when it is the nth quick one in a row. */
export function stepWait(state: GagState, quick: number, now: number): number {
    const steps = fxOn(state, "steps", now);
    return steps ? timeOf("steps", steps) * Math.max(0, quick) : 0;
}

/** how much dust the window has after this long, out of 1 */
export function dustShare(state: GagState, sinceMs: number, now: number): number {
    const dust = fxOn(state, "dust", now);
    return dust ? Math.min(1, Math.max(0, sinceMs / timeOf("dust", dust))) * Math.min(1, 0.6 * factor(state, "dust", now)) : 0;
}

/** the fog after a letter, and after some time without one */
export const fogAfterKey = (fog: number, state: GagState, now: number) => Math.min(1, fog + 0.02 * factor(state, "fog", now));
export const fogAfterRest = (fog: number, restMs: number) => Math.max(0, fog - restMs / CLEARS_MS);

/** how black a blindfold is at this strength */
export const darkAt = (state: GagState, percent: number, now: number) => state.fx && percent
    ? Math.min(100, Math.max(1, Math.round(percent * factor(state, "blindfold", now)))) : percent;
/** a lower volume for stronger muffled ears */
export const muffledAt = (state: GagState, level: number, now: number) => state.fx
    ? Math.max(MUFFLE_FLOOR, Math.round(level * (2 - factor(state, "muffled", now)))) : level;

/** How loud it is while ears ring, from what muffled ears left to all of it. */
export const ringVolume = (from: number, to: number, share: number) => Math.round(from + (to - from) * Math.min(1, Math.max(0, share)));

/** the bars under your eyes: a gag's gauge, and how close a struggle is to its end */
export function gauges(state: GagState, now: number): { gauge: string; struggle: string; } {
    const { pump, fought }: Fx = state.fx ?? {};
    const fight = fxOn(state, "fight", now);
    return {
        gauge: pump ? `Gag gauge ${dots(pump.n, 10)}` : "",
        struggle: fight && fought ? `Struggling ${dots(fought, fight.count ?? specOf("fight").count!)}` : ""
    };
}

/** A faint spiral turning behind the chat. Whoever draws it leaves it out where nothing may move. */
export function spiralCss(state: GagState, now: number): string {
    const held = fxOn(state, "spiral", now);
    if (!held) return "";
    // turns outward by the same step each time round, drawn as one line
    const points = Array.from({ length: 217 }, (_, i) => {
        const [angle, radius] = [i * Math.PI / 18, i * 0.225];
        return `${(50 + radius * Math.cos(angle)).toFixed(1)} ${(50 + radius * Math.sin(angle)).toFixed(1)}`;
    });
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><polyline points='${points.join(" ")}' fill='none' stroke='#b57edc' stroke-width='3' stroke-linecap='round'/></svg>`;
    // of its own layer, under what is written: only the picture turns, and nothing is worked out again for it
    return '[class*="chatContent"] { isolation: isolate; }\n'
        + `[class*="chatContent"]::before { content: ""; position: absolute; z-index: -1; top: 50%; left: 50%; width: min(80%, 70vh); aspect-ratio: 1; margin: calc(min(80%, 70vh) / -2) 0 0 calc(min(80%, 70vh) / -2); pointer-events: none; opacity: ${((held.percent ?? 6) / 100).toFixed(3)}; background: url("data:image/svg+xml,${encodeURIComponent(svg)}") center / contain no-repeat; animation: vc-voicebox-spiral ${Math.max(1, Math.round(timeOf("spiral", held) / 1000))}s linear infinite; }`;
}

/** The rules a strength or an effect adds to the page. here: somewhere left alone. */
export function fxCss(state: GagState, worn: Restraints, me: string | undefined, now: number, here: boolean): string[] {
    if (!state.fx || here) return [];
    const rules: string[] = [];
    const changed = (name: Strong) => strength(state, name, now) !== 5;
    const px = (plain: number, name: Strong) => `${(plain * factor(state, name, now)).toFixed(1)}px`;
    const others = 'body [data-is-self="false"] :is([id^="message-content-"], [id^="message-accessories-"])';
    if (worn.blindfold && changed("blindfold")) {
        for (const [level, plain, more] of [["", 7, ""], [".vc-voicebox-blind-light", 3, ""], [".vc-voicebox-blind-heavy", 14, " brightness(0.4)"]] as const)
            rules.push(`.vc-voicebox-blindfold${level} ${others.replace("body ", "")} { filter: blur(${px(plain, "blindfold")})${more}; }`);
    }
    // a slipped blindfold: the newest two messages are down in the gap
    if (worn.blindfold && state.fx.gap && fxOn(state, "slip", now))
        rules.push('.vc-voicebox-blindfold.vc-voicebox-blindfold [data-list-id="chat-messages"] > li:nth-last-of-type(-n+2) :is([id^="message-content-"], [id^="message-accessories-"]) { filter: none !important; }');
    if (worn.hood && changed("hood")) {
        rules.push(`.vc-voicebox-hood [data-is-self="false"] :is([id^="message-username-"], img[class*="avatar"]) { filter: blur(${px(8, "hood")}) grayscale(1); }`);
        rules.push(`#app-mount::before { backdrop-filter: blur(${px(4, "hood")}) !important; }`);
    }
    if (worn.shortsight && changed("shortsight")) rules.push(`.vc-voicebox-shortsight [data-list-id="chat-messages"] > li:nth-last-of-type(n+6) { filter: blur(${px(9, "shortsight")}); }`);
    const plate = fxOn(state, "number", now);
    if (plate && /^\d+$/.test(me ?? "")) {
        const name = '[id^="message-username-"] > span';
        rules.push(`[data-author-id="${me}"] ${name}, [class*="panels_"] [class*="nameTag"] [class*="title"] { font-size: 0 !important; }`);
        rules.push(`[data-author-id="${me}"] ${name}::after, [class*="panels_"] [class*="nameTag"] [class*="title"]::after { content: "${cssString(String(plate.count))}"; font-size: 1rem; }`);
    }
    return rules;
}
