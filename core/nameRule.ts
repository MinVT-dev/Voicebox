/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The name rule: under it you are only ever the name your keyholder gave you. Either your own words for yourself become
// that name as you send, or a message with one in it is held back. Also what is still heard under earmuffs. Pure.

import { fxOn } from "./fx";
import { cleanNickname } from "./stats";
import { seededRandom, splitProtected } from "./text";
import { GagState } from "./types";

/** words for yourself, with those that lean on one: "I am", "I've" */
const ME = /(?<![\p{L}\p{N}'’])(?:am i|i am|i['’]m|im|i have|i['’]ve|ive|i['’]ll|i will|i['’]d|i do not|i don['’]?t|i do|(?:i|1) (?:want|need|like|love|think|know|feel|hope|miss|hate|guess|mean|see|get|say)|i|me|my|mine|myself)(?![\p{L}\p{N}'’])/giu;
/** "1'm" is "i'm" in disguise */
const undisguised = (text: string) => text.replace(/(?<![\p{L}\p{N}])1(?=['’](?:m|ve|ll|d)(?!\p{L}))/gu, "I");

function said(found: string, name: string): string {
    const plain = found.toLowerCase().replaceAll("’", "'");
    if (plain === "am i") return `is ${name}`;
    if (["i am", "i'm", "im"].includes(plain)) return `${name} is`;
    if (["i have", "i've", "ive"].includes(plain)) return `${name} has`;
    if (plain === "i'll" || plain === "i will") return `${name} will`;
    if (plain === "i'd") return `${name} would`;
    if (plain === "i do") return `${name} does`;
    if (/^i do ?n/.test(plain)) return `${name} doesn't`;
    if (plain === "my" || plain === "mine") return `${name}'s`;
    const verb = /^[i1] (\w+)$/.exec(plain)?.[1];
    return verb ? `${name} ${verb === "miss" ? "misses" : `${verb}s`}` : name;
}

const literal = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** your own names, other than the one you were given */
const othersIn = (names: readonly string[], given: string) => {
    const others = names.map(name => name.trim()).filter(name => [...name].length > 1 && name.toLowerCase() !== given.toLowerCase());
    return others.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${others.map(literal).join("|")})(?![\\p{L}\\p{N}])`, "giu") : undefined;
};

/** The rule while it counts: the name, and whether words change into it or are held back. */
export function nameRule(state: GagState, now: number): { name: string; strict: boolean; } | undefined {
    const held = fxOn(state, "name", now);
    const name = held && state.petName ? cleanNickname(state.petName) : "";
    return name ? { name, strict: held!.choice === "strict" } : undefined;
}

/** A message with every word for yourself turned into the name you were given. Links, mentions and code stay whole. */
export function byName(text: string, name: string, own: readonly string[] = []): string {
    const others = othersIn(own, name);
    return splitProtected(text, true).map(part => {
        if (part.protected) return part.text;
        const swapped = undisguised(part.text).replace(ME, found => said(found, name));
        return others ? swapped.replace(others, name) : swapped;
    }).join("");
}

/** Whether a message calls you anything but that name. */
export const callsSelf = (text: string, name: string, own: readonly string[] = []): boolean =>
    byName(text, name, own) !== splitProtected(text, true).map(part => part.text).join("");

/** how many words from your name everything is still clear, and from where nothing is any more */
const CLOSE = 2;
const FAR = 8;

/**
 * What gets through earmuffs: some words come clear and the rest is muffled, more of them the closer they are to your
 * name. The same message always sounds the same.
 */
export function halfHeard(text: string, percent: number, names: readonly string[], seed: string, muffle: (text: string) => string): string {
    const words = text.split(/(\s+)/);
    const calls = names.map(name => name.toLowerCase()).filter(Boolean);
    const at = words.flatMap((word, i) => calls.some(name => word.toLowerCase().replace(/[^\p{L}\p{N}_.<@!>]/gu, "").includes(name)) ? [i / 2] : []);
    const rng = seededRandom(`heard:${seed}`);
    const clear = words.map((word, i) => {
        const roll = rng() * 100;
        if (i % 2) return undefined;
        const away = Math.min(...at.map(place => Math.abs(place - i / 2)), Infinity);
        const near = away <= CLOSE ? 100 : away >= FAR ? 0 : 100 * (FAR - away) / (FAR - CLOSE);
        return roll < Math.max(percent, near);
    });
    // what is muffled goes through in one piece, so a gag that works on whole phrases still can
    let out = "", muffled = "";
    const flush = () => {
        const [, before, middle, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(muffled)!;
        out += before + (middle && muffle(middle)) + after;
        muffled = "";
    };
    words.forEach((word, i) => {
        if (clear[i]) { flush(); out += word; } else muffled += word;
    });
    flush();
    return out;
}
