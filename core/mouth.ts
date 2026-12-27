/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Small touches on how a gag sounds: numbers said as words so they garble too, punctuation that suits the gag, a mouth
// that tires, and your own gag as a code to share. Pure.

import { CustomGag } from "./types";

const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

function said(digits: string): string {
    const value = Number(digits);
    if (digits.length > 2 || (digits.length > 1 && digits[0] === "0")) return [...digits].map(digit => ONES[Number(digit)]).join(" ");
    return value < 20 ? ONES[value] : TENS[Math.floor(value / 10)] + (value % 10 ? `-${ONES[value % 10]}` : "");
}

/** "at 9, room 204" as "at nine, room two zero four". Digits that are part of a word (b4) are left to the gag. */
export const spellNumbers = (text: string): string => text.replace(/(?<![\p{L}\d])\d{1,12}(?![\p{L}\d])/gu, said);

/** gags that change no letters of their own: numbers under them stay numbers */
export const QUIET_GAGS = new Set(["spoiler", "whisper", "parrot", "echo", "vocabulary", "emoji", "redacted"]);

type Tone = Partial<Record<"." | "!" | "?", string>>;
const SHUT: Tone = { ".": "...", "!": "!", "?": "...?" };
const OPEN: Tone = { ".": "~", "!": "!!", "?": "??" };
const PET: Tone = { ".": "~", "!": "!~", "?": "?~" };
const FLAT: Tone = { ".": ".", "!": ".", "?": "." };
const SLEEPY: Tone = { ".": "...", "!": "...", "?": "..?" };
const TONES: Record<string, Tone> = Object.fromEntries([
    ...["muffled", "muted", "tape", "mask", "panel", "latex", "stuffed", "bubble", "hum", "inflatable"].map(id => [id, SHUT]),
    ...["ball", "ring", "bit", "dildo", "reverse-dildo", "gobble", "cleave", "loose", "pacifier"].map(id => [id, OPEN]),
    ...["cat", "dog", "pony", "bunny", "uwu"].map(id => [id, PET]),
    ...["drone", "robot", "doll"].map(id => [id, FLAT]),
    ...["drowsy", "yawn", "breathless"].map(id => [id, SLEEPY])
]);

/** The marks that end a sentence, as they sound through this gag. */
export function punctuate(text: string, gag: string): string {
    const tone = Object.hasOwn(TONES, gag) ? TONES[gag] : undefined;
    return tone ? text.replace(/(?<=[\p{L}\p{N}])([.!?])(?=\s|$)/gu, mark => tone[mark as "."] ?? mark) : text;
}

const TIRING_MS = 2 * 60_000;

/** How many levels worse a tired mouth is: one for every fourth message in the last two minutes, three at most. */
export const tiredness = (sent: readonly number[] | undefined, now: number): number =>
    Math.min(3, Math.floor((sent ?? []).filter(at => at <= now && now - at < TIRING_MS).length / 4));

// ---- your own gag as a code ----

export const GAG_PREFIX = "VG1.";
const SWAP = /^[^=,]{1,20}$/;

const pack = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unpack = (text: string) => new TextDecoder().decode(Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), char => char.charCodeAt(0)));

export const encodeGag = ({ swaps, fillers }: CustomGag): string => GAG_PREFIX + pack(JSON.stringify({ s: swaps, f: fillers }));

/** What a pasted gag code holds, as the two settings it fills; nothing when it isn't one. */
export function decodeGag(code: string): { swaps: string; fillers: string; } | null {
    const clean = code.replace(/\s+/g, "");
    if (!clean.startsWith(GAG_PREFIX) || clean.length > 6000) return null;
    try {
        const { s, f } = JSON.parse(unpack(clean.slice(GAG_PREFIX.length)));
        const swaps = (Array.isArray(s) ? s : []).filter((pair): pair is [string, string] =>
            Array.isArray(pair) && pair.length === 2 && typeof pair[0] === "string" && typeof pair[1] === "string" && SWAP.test(pair[0]) && /^[^=,]{0,20}$/.test(pair[1])).slice(0, 60);
        const fillers = (Array.isArray(f) ? f : []).filter((word): word is string => typeof word === "string" && SWAP.test(word)).slice(0, 40);
        return swaps.length || fillers.length ? { swaps: swaps.map(pair => pair.join("=")).join(", "), fillers: fillers.join(", ") } : null;
    } catch {
        return null;
    }
}
