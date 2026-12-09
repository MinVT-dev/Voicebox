/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Words swapped for other words before a gag gets to them: a keyholder's swaps and pet speech.

import { matchCase, splitProtected } from "./text";
import { GagState, Restraints, SpeechPack } from "./types";

export type Swap = [from: string, to: string];

const plain = (text: string) => text.toLowerCase().replaceAll("’", "'");
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replaceAll("'", "['’]");

/** "I" is a capital whatever the sentence is doing, so it says nothing about the replacement */
const FIRST_PERSON = new Set(["i", "i am", "i'm", "i've", "i'll", "i'd"]);

/** Whole words only, all in one pass, so one swap never rewrites another's work. */
export function applySwaps(text: string, swaps: Swap[]): string {
    if (!swaps.length) return text;
    const table = new Map(swaps.map(([from, to]) => [plain(from), to]));
    // longest first, so "i am" wins over "i"
    const froms = [...table.keys()].sort((a, b) => b.length - a.length).map(escape);
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}'’])(?:${froms.join("|")})(?![\\p{L}\\p{N}'’])`, "giu");
    return splitProtected(text, true)
        .map(s => s.protected ? s.text : s.text.replace(pattern, found => {
            const to = table.get(plain(found))!;
            return FIRST_PERSON.has(plain(found)) ? to : matchCase(to, found);
        }))
        .join("");
}

export function petSwaps(name: string): Swap[] {
    return [
        ["i am", `${name} is`], ["i'm", `${name} is`], ["im", `${name} is`], ["i've", `${name} has`],
        ["i'll", `${name} will`], ["i'd", `${name} would`], ["i", name], ["me", name], ["myself", name],
        ["my", `${name}'s`], ["mine", `${name}'s`]
    ];
}

/** ready-made word swaps a keyholder can put on at once */
export const PACKS: Record<SpeechPack, Swap[]> = {
    kitten: [["yes", "nya yes"], ["no", "nyo"], ["hello", "mew"], ["hi", "mew"], ["please", "purrlease"], ["thanks", "purr, thanks"]],
    puppy: [["yes", "woof yes"], ["no", "ruff no"], ["hello", "woof"], ["hi", "arf"], ["please", "pwease"], ["thanks", "arf, thanks"]],
    butler: [["yes", "very good"], ["no", "regrettably not"], ["hello", "good day"], ["hi", "greetings"], ["please", "if you would"], ["thanks", "much obliged"]],
    bunny: [["yes", "hop yes"], ["no", "nuh-uh *thump*"], ["hello", "*nose twitch*"], ["hi", "squeak"], ["please", "pwetty please"], ["thanks", "*happy hop*"]],
    doll: [["yes", "yes, certainly"], ["no", "the doll may not"], ["hello", "greetings"], ["hi", "greetings"], ["please", "if it pleases"], ["thanks", "the doll is grateful"]],
    fox: [["yes", "yip yes"], ["no", "nuh *tail flick*"], ["hello", "*ears perk* yip"], ["hi", "yip"], ["please", "pwease *big eyes*"], ["thanks", "*happy yips*"]],
    wolf: [["yes", "awoo yes"], ["no", "grr no"], ["hello", "*sniffs* woof"], ["hi", "awoo"], ["please", "*soft whine* please"], ["thanks", "awooo, thanks"]],
    deer: [["yes", "mm-hm *ear flick*"], ["no", "*stamps* nuh"], ["hello", "*lifts head* hi"], ["hi", "*blinks* hi"], ["please", "*big doe eyes* please"], ["thanks", "*soft nuzzle* thanks"]],
    silly: [["yes", "yes, oh mighty one"], ["no", "nopety-nope"], ["hello", "howdy-doo"], ["hi", "hiya-ho"], ["please", "pretty please with sprinkles"], ["thanks", "thankity-thank"], ["okay", "okie-dokie"], ["ok", "okie-dokie"], ["bye", "toodle-oo"]],
    raccoon: [["yes", "chrr yes"], ["no", "*hisses* nuh"], ["hello", "*rubs paws* chrr"], ["hi", "chrr"], ["please", "*grabby paws* please"], ["thanks", "*happy chitter*"]]
};

/** Everything swapped in what the wearer says right now. A keyholder's word beats a pack, which beats pet speech. */
export function wornSwaps(state: GagState, on: Restraints): Swap[] {
    return [...on.petspeak ? petSwaps(state.petName ?? "this pet") : [], ...state.pack ? PACKS[state.pack] : [], ...state.swaps ?? []];
}
