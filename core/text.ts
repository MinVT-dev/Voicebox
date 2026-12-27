/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { DAY, HOUR, MINUTE } from "./types";

const UNITS: Record<string, number> = {
    s: 1000, sec: 1000, secs: 1000, second: 1000, seconds: 1000,
    m: MINUTE, min: MINUTE, mins: MINUTE, minute: MINUTE, minutes: MINUTE,
    h: HOUR, hr: HOUR, hrs: HOUR, hour: HOUR, hours: HOUR,
    d: DAY, day: DAY, days: DAY
};

/** "10min", "1h30m". Returns null for anything else, including zero: a typo must never mean forever. */
export function parseDuration(input: string): number | null {
    const text = input.trim().toLowerCase();
    if (!/^(\d+[a-z]+)+$/.test(text)) return null;

    let total = 0;
    for (const [, amount, unit] of text.matchAll(/(\d+)([a-z]+)/g)) {
        if (!Object.hasOwn(UNITS, unit)) return null;
        total += Number(amount) * UNITS[unit];
    }
    return total > 0 && Number.isSafeInteger(total) ? total : null;
}

export function formatDuration(ms: number): string {
    let seconds = Math.max(0, Math.ceil(ms / 1000));
    const parts: string[] = [];
    for (const [unit, size] of [["d", 86400], ["h", 3600], ["m", 60], ["s", 1]] as const) {
        if (seconds >= size) {
            parts.push(`${Math.floor(seconds / size)}${unit}`);
            seconds %= size;
        }
    }
    return parts.slice(0, 2).join(" ") || "0s";
}

/** A long time in years and months, so nobody has to divide 1069 days. Up to two months it reads as before. */
export function formatLong(ms: number): string {
    const days = Math.floor(ms / DAY);
    if (days < 60) return formatDuration(ms);
    const years = Math.floor(days / 365);
    // a year of twelve thirties is five days short: those belong to the last month
    const months = Math.min(11, Math.floor(days % 365 / 30));
    if (!years) return `${months}mo${days % 30 && months < 11 ? ` ${days % 30}d` : ""}`;
    return months ? `${years}y ${months}mo` : `${years}y`;
}

export const TIME_STYLES = ["countdown", "date", "both"] as const;
export type TimeStyle = typeof TIME_STYLES[number];

/** When something ends, the way you chose to read it: "in 2y 11mo", "on 1 Dec 2029", or both. */
export function endText(until: number, now: number, style: TimeStyle | undefined): string {
    const left = `in ${formatLong(until - now)}`;
    const soon = until - now < 2 * DAY;
    const date = `on ${new Date(until).toLocaleString(undefined, { day: "numeric", month: "short", ...soon ? { hour: "2-digit", minute: "2-digit" } : { year: "numeric" } })}`;
    return style === "date" ? date : style === "both" ? `${left} (${date.slice(3)})` : left;
}

export function splitList(value: string): string[] {
    return value.split(",").map(s => s.trim()).filter(Boolean);
}

/** Seeded so the same message always garbles the same way, in the preview and in tests. */
export function seededRandom(seed: string): () => number {
    let state = 2166136261;
    for (let i = 0; i < seed.length; i++) state = Math.imul(state ^ seed.charCodeAt(i), 16777619);

    return () => {
        state = (state + 0x6d2b79f5) | 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export interface Segment { text: string; protected: boolean; }

// Things Discord parses. Garbling any of these breaks a link, a ping or an emoji.
const TOKENS = [
    /<?https?:\/\/[^\s<>|]+>?/,
    /<a?:\w+:\d+>/,
    /<@[!&]?\d+>/,
    /<#\d+>/,
    /<t:-?\d+(?::[a-zA-Z])?>/,
    /<\/[\w -]+:\d+>/,
    /<id:[\w-]+>/,
    /@(?:everyone|here)\b/
];
const CODE = [/```[\s\S]*?```/, /`[^`\n]+`/];

const join = (patterns: RegExp[]) => new RegExp(patterns.map(p => p.source).join("|"), "g");
const WITH_CODE = join([...CODE, ...TOKENS]);
const WITHOUT_CODE = join(TOKENS);

export function splitProtected(text: string, protectCode: boolean): Segment[] {
    const segments: Segment[] = [];
    let last = 0;
    for (const match of text.matchAll(protectCode ? WITH_CODE : WITHOUT_CODE)) {
        if (match.index > last) segments.push({ text: text.slice(last, match.index), protected: false });
        segments.push({ text: match[0], protected: true });
        last = match.index + match[0].length;
    }
    if (last < text.length) segments.push({ text: text.slice(last), protected: false });
    return segments;
}

/** The wax seal: a small line under a gagged message that everyone can see. */
export const SEAL = "-# 🔒 gagged";
/** The collar tag: the same kind of line, naming whose collar it is. A name can't format or ping. */
export const collarLine = (name: string) => `-# ⛓ collared by ${name.replace(/[\s*_`|~<>@#\\]+/g, " ").trim()}`;
export const withoutSeal = (text: string) => text.replace(/(?:\s*\n-# (?:🔒 gagged|⛓ collared by[^\n]*))+\s*$/u, "");
/** The message with a line under it, unless that would make it too long to send. */
export const sealed = (text: string, limit: number, line = SEAL) => text.length + line.length + 1 > limit ? text : `${text}\n${line}`;
/** Whatever belongs under a gagged message: the wax seal, then the collar tag. */
export function underline(text: string, limit: number, wax: boolean, tag?: string): string {
    const waxed = wax ? sealed(text, limit) : text;
    return tag ? sealed(waxed, limit, tag) : waxed;
}

export function containsLink(text: string): boolean {
    return /https?:\/\/\S/i.test(text);
}

export const GIF_LINK = /<?https?:\/\/\S*(?:tenor\.com|giphy\.com|klipy\.com|gfycat\.com|redgifs\.com|\.gifv?\b)\S*/i;

export function containsGifLink(text: string): boolean {
    return GIF_LINK.test(text);
}

// pictures, flags and keycaps; plain signs like © don't count
export const EMOJI = /\p{Emoji_Presentation}|\p{Extended_Pictographic}️|\p{Regional_Indicator}|⃣/u;

export const containsEmoji = (text: string) => EMOJI.test(text) || /<a?:\w+:\d+>/.test(text);

export const withoutEmoji = (text: string) => [...new Intl.Segmenter().segment(text.replace(/<a?:\w+:\d+>/g, ""))]
    .map(s => s.segment).filter(grapheme => !EMOJI.test(grapheme)).join("");

const SMALL_CAPS = "ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡʏᴢ";
const SMALL_CAPS_PLAIN = "abcdefghijklmnopqrstuvwyz";

// Cyrillic and Greek letters that read as Latin ones
const LOOKALIKES: Record<string, string> = {
    а: "a", е: "e", о: "o", р: "p", с: "c", х: "x", у: "y", і: "i", ј: "j", ѕ: "s", ԁ: "d", ո: "n", һ: "h", ԛ: "q", ԝ: "w",
    А: "A", В: "B", Е: "E", К: "K", М: "M", Н: "H", О: "O", Р: "P", С: "C", Т: "T", Х: "X", І: "I",
    α: "a", ο: "o", ν: "v", ρ: "p", τ: "t", ι: "i", κ: "k", υ: "u", Α: "A", Β: "B", Ε: "E", Η: "H", Ι: "I", Κ: "K", Μ: "M", Ν: "N", Ο: "O", Ρ: "P", Τ: "T", Χ: "X"
};

const LEET: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", $: "s" };

const LETTER_EMOJI_BASES = [0x1f1e6, 0x1f150, 0x1f170];

/**
 * Folds the usual ways of writing around a gag back into plain letters, so the gag applies to them.
 * Only run on text outside protected tokens.
 */
export function antiCheat(text: string): string {
    // regional indicator, negative circled and negative squared letters; NFKC leaves these alone
    let out = text.replace(/[\u{1F1E6}-\u{1F1FF}\u{1F150}-\u{1F169}\u{1F170}-\u{1F189}]/gu, ch => {
        const code = ch.codePointAt(0)!;
        const base = LETTER_EMOJI_BASES.find(b => code >= b && code < b + 26)!;
        return String.fromCharCode(97 + code - base);
    });

    out = out
        .normalize("NFKC")
        // U+034F is a combining mark, so it can't sit inside the character class
        .replace(/͏|[­ᅟᅠ᠎​‌‎‏‪-‮⁠-⁩ㅤ﻿ﾠ]/g, "")
        // a zero width joiner is part of many emoji, so only drop it next to letters
        .replace(/(?<=\p{L})‍|‍(?=\p{L})/gu, "")
        .normalize("NFD")
        .replace(/(\p{Script=Latin})\p{M}+/gu, "$1")
        .normalize("NFC");

    out = out.replace(/./gu, ch => {
        const small = SMALL_CAPS.indexOf(ch);
        return small === -1 ? ch : SMALL_CAPS_PLAIN[small];
    });

    out = out.replace(/\p{L}+/gu, word => {
        // a word mixing Latin and look-alikes is disguised Latin
        if (/\p{Script=Latin}/u.test(word)) word = [...word].map(ch => LOOKALIKES[ch] ?? ch).join("");
        // any other alphabet would slip past the vowel and consonant tables
        return word.replace(/(?!\p{Script=Latin})\p{L}/gu, "m");
    });

    return out.replace(/[\p{L}\d@$]{3,}/gu, word =>
        /\p{L}/u.test(word) && /[013457@$]/.test(word) ? word.replace(/[013457@$]/g, d => LEET[d]) : word);
}

/** What a reader would see, so disguised spellings count too. */
export const readable = (content: string) =>
    splitProtected(content, false).filter(s => !s.protected).map(s => antiCheat(s.text)).join(" ").toLowerCase();

/** One word, on its own rather than inside another. */
export function wordPattern(word: string, flags = "u"): RegExp {
    const needle = antiCheat(word).toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?<![\\p{L}\\d])${needle}(?![\\p{L}\\d])`, flags);
}

/** what can be slipped between the letters of a word without it reading as another */
const GAPS = "[\\s.,\\-_*~|`'’]*";

/** A word however it is stretched or spaced out: "hmph" also catches "hmphhh" and "h.m.p.h". */
function stretchedPattern(word: string): RegExp {
    const typed = [...antiCheat(word).toLowerCase()];
    // what can be a gap is never also matched as a letter, or the pattern could try every split between the two
    const gapped = new RegExp(`^${GAPS.slice(0, -1)}$`, "u");
    const bare = typed.filter(c => !gapped.test(c));
    const letters = bare.length ? bare : typed;
    // short words aren't spaced out: too much ordinary text would read as them
    const gap = !bare.length || typed.length < 3 ? "" : GAPS;
    const runs = letters.reduce<[string, number][]>((all, c) => {
        const last = all[all.length - 1];
        if (last?.[0] === c) last[1]++;
        else all.push([c, 1]);
        return all;
    }, []);
    const parts = runs.map(([c, n]) => {
        const one = c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        return `${one}(?:${gap}${one}){${n - 1},}`;
    });
    return new RegExp(`(?<![\\p{L}\\d])${parts.join(gap)}(?![\\p{L}\\d])`, "u");
}

/** The first of these words the message uses, if any. Code and spoilers count; links, mentions and emoji names don't. */
export function usedWord(content: string, words: string[]): string | undefined {
    const plain = antiCheat(content.replace(/<[^<>\s]*>|https?:\/\/\S+/g, " ")).toLowerCase();
    return words.find(word => !!word && stretchedPattern(word).test(plain));
}

export function isVowel(ch: string): boolean {
    // NFD splits "é" into "e" plus an accent, so accented vowels count too
    return "aeiouæøœ".includes(ch.normalize("NFD")[0].toLowerCase());
}

/** Gives the replacement the capitalisation of the letter or word it replaces. */
export function matchCase(replacement: string, source: string): string {
    const first = source[0] ?? "";
    if (first === first.toLowerCase()) return replacement;
    const allCaps = source.length > 1 && source === source.toUpperCase();
    return allCaps ? replacement.toUpperCase() : replacement.charAt(0).toUpperCase() + replacement.slice(1);
}

/** how many letters must be added, dropped, changed or swapped with a neighbour */
export function editDistance(a: string, b: string): number {
    const rows = [Array.from({ length: b.length + 1 }, (_, j) => j)];
    for (let i = 1; i <= a.length; i++) {
        rows.push([i]);
        for (let j = 1; j <= b.length; j++) {
            let cost = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cost = Math.min(cost, rows[i - 2][j - 2] + 1);
            rows[i].push(cost);
        }
    }
    return rows[a.length][b.length];
}
