/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// What the effects do to your own words: bitten off, numb, clumsy, drooled, a gag that slips or learns. The same words
// always come out the same way, so a preview shows what will really be sent. Pure.

import { factorOf, fxOn, strengthOf, timeOf } from "./fx";
import { wordKey } from "./fxAct";
import { garble } from "./gags";
import { seededRandom, splitProtected } from "./text";
import { CORSET_WORDS, GagState, Restraints } from "./types";

/** gags that keep the mouth open */
const OPEN_MOUTH = ["ring", "bit", "pony", "loose", "pacifier", "stuffed"];
const WORD = /\p{L}[\p{L}'’]*/gu;

const onWords = (text: string, change: (word: string, at: number) => string) => {
    let at = 0;
    return splitProtected(text, true).map(part => part.protected ? part.text : part.text.replace(WORD, word => change(word, at++))).join("");
};

/** how long numb hands have been held, past the time it takes */
function numbFor(state: GagState, worn: Restraints, now: number): number {
    const numb = fxOn(state, "numb", now);
    const { since } = state.fx ?? {};
    if (!numb || !since) return 0;
    const from = Math.min(...(["mitts", "cuffs", "heavycuffs"] as const).filter(key => worn[key]).map(key => since[key] ?? Infinity));
    return Math.max(0, now - from - timeOf("numb", numb));
}

/** Words cut short by sending too soon, and letters numb fingers miss or hit twice. lastSentAt: undefined on an edit. */
export function handled(state: GagState, text: string, worn: Restraints, now: number, lastSentAt?: number): string {
    if (!state.fx) return text;
    let out = text;
    const bite = fxOn(state, "bite", now);
    if (bite && lastSentAt !== undefined && now - lastSentAt < timeOf("bite", bite)) {
        out = onWords(out, word => word.length > 3 ? `${word.slice(0, Math.ceil(word.length * 0.6))}-` : word);
    }
    if (numbFor(state, worn, now) > 0) {
        const rng = seededRandom(`numb:${text}`);
        const chance = 0.02 * strengthOf(state, "numb", now);
        out = onWords(out, word => word.replace(/\p{L}/gu, letter => rng() < chance ? rng() < 0.5 ? letter + letter : "" : letter) || word);
    }
    return out;
}

/** Speech right after a gag came off that was on for long. */
export const clumsied = (state: GagState, text: string, now: number): string => (state.fx?.clumsyUntil ?? 0) > now
    ? garble(text, { layers: ["muffled"], intensity: Math.max(1, Math.round(strengthOf(state, "clumsy", now) / 2)), strict: false }).trim() || text
    : text;

/** Words said often, muffled before the gag gets to them. */
export function learned(state: GagState, text: string, now: number): string {
    const learn = fxOn(state, "learn", now);
    const heard = state.fx?.heard;
    if (!learn || !heard) return text;
    const often = learn.count ?? 5;
    return onWords(text, word => (heard[wordKey(word.toLowerCase())] ?? 0) >= often
        ? garble(word, { layers: ["muffled"], intensity: strengthOf(state, "learn", now), strict: false }).trim() || word : word);
}

/** The one word a slipped gag lets through: which one is not up to the wearer. */
export function slippedWord(state: GagState, text: string, now: number): string[] {
    if (!state.fx?.slipped || !fxOn(state, "gagslip", now)) return [];
    const words = splitProtected(text, true).filter(part => !part.protected).flatMap(part => part.text.match(WORD) ?? []);
    return words.length < 4 ? [] : [words[Math.floor(seededRandom(`slip:${text}`)() * words.length)]];
}

/** The drops at the end of a long gagged message. */
export function droolTail(state: GagState, text: string, layers: readonly string[], now: number, noEmoji = false): string {
    const drool = fxOn(state, "drool", now);
    const from = drool?.count ?? 60;
    const { length } = [...text];
    if (!drool || length <= from) return "";
    const open = layers.some(layer => OPEN_MOUTH.includes(layer)) ? 1 : 0;
    const drops = Math.min(6, Math.max(1, Math.round(length / from * factorOf(state, "drool", now)) + open));
    return noEmoji ? "*drip*" : "💧".repeat(drops);
}

/** What the strength of mitts and a corset comes to; nothing where it was never set. */
export const wornStrength = (state: GagState, now: number) => state.fx ? {
    typos: 0.03 * strengthOf(state, "mitts", now),
    corsetWords: Math.max(1, Math.round(CORSET_WORDS * (2 - factorOf(state, "corset", now))))
} : {};
