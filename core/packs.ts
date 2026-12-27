/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Style packs: gags and colour themes in a file people can pass on. A pack is data and never code: letters that become
// other letters, words that become noises, two colours. Everything in it is checked when it is added and again each time
// it is read. The format is in PACKS.md. Pure.

import { Gag, GAGS, interjectNoises, MYSTERY, swapLetters, swapWords } from "./gags";
import { CustomGag, SPECIAL_PADLOCKS, THEMES } from "./types";

export const PACK_LIMIT = 8;
export const PACK_GAGS = 12;
export const PACK_THEMES = 6;
/** a pack is a page of text, never more */
export const PACK_BYTES = 64 * 1024;

export interface PackGag {
    id: string;
    label: string;
    about?: string;
    /** letters and what they become, like { "s": "th" } */
    swaps?: Record<string, string>;
    /** each word becomes one of these */
    words?: string[];
    /** dropped into some of the gaps between words */
    noises?: string[];
    /** put at the end of each message */
    ending?: string;
}
export interface PackTheme { id: string; label: string; accent: string; back: string; }
export interface StylePack { name: string; about?: string; gags: PackGag[]; themes: PackTheme[]; }

const NAME = /^[\p{L}\p{N}_-]{1,20}$/u;
const ID = /^[a-z]{3,16}$/;
const LABEL = /^[\p{L}\p{N} '’()/-]{1,30}$/u;
const ABOUT = /^[\p{L}\p{N} ,.'’!?~:;()/-]{1,120}$/u;
const COLOUR = /^#[0-9a-f]{6}$/i;
/** letters only on both sides, as in a keyholder's own gag, so nothing that comes out can be a command */
const FROM = /^\p{L}{1,3}$/u;
const TO = /^\p{L}{0,4}$/u;
/** a noise is letters with a little punctuation: no command, ping, link or formatting but the stars round it */
const NOISE = /^(?:\*[\p{L} '’~.…-]{1,20}\*|[\p{L} '’~.…-]{1,20})$/u;

/** what a gag of a pack can't be called: a built-in one, or a word a gag or lock command reads as something else */
const RESERVED = new Set<string>([...GAGS.map(gag => gag.id), MYSTERY, ...SPECIAL_PADLOCKS, "help", "off", "here", "all"]);

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const matches = (value: unknown, pattern: RegExp): value is string => typeof value === "string" && pattern.test(value);
const noiseList = (value: unknown, most = 12): string[] | null =>
    value === undefined ? [] : Array.isArray(value) && value.length <= most && value.every(noise => matches(noise, NOISE) && /\p{L}/u.test(noise)) ? value : null;

function readGag(raw: unknown): PackGag | string {
    if (!isRecord(raw)) return "a gag isn't written the way it should be";
    const { id, label, about, swaps, ending } = raw;
    if (!matches(id, ID)) return "a gag needs an id of 3 to 16 small letters";
    if (RESERVED.has(id)) return `"${id}" is already the name of something else`;
    if (!matches(label, LABEL)) return `${id} needs a label of up to 30 letters`;
    if (about !== undefined && !matches(about, ABOUT)) return `what ${id} says about itself has something in it that isn't allowed`;
    const pairs = swaps === undefined ? [] : isRecord(swaps) ? Object.entries(swaps) : null;
    if (!pairs || pairs.length > 40 || !pairs.every(([from, to]) => FROM.test(from) && matches(to, TO))) return `${id} has a swap that isn't up to 3 letters becoming up to 4`;
    const words = noiseList(raw.words);
    const noises = noiseList(raw.noises);
    if (!words || !noises || (ending !== undefined && !matches(ending, NOISE))) return `${id} has a noise that isn't up to 20 letters`;
    if (!pairs.length && !words.length) return `${id} changes nothing: it needs swaps or words`;
    return {
        id, label, ...about ? { about } : {}, ...pairs.length ? { swaps: Object.fromEntries(pairs) as Record<string, string> } : {},
        ...words.length ? { words } : {}, ...noises.length ? { noises } : {}, ...ending ? { ending } : {}
    };
}

/** how far two colours are apart, as the accessibility guidelines count it */
function contrast(a: string, b: string): number {
    const light = (hex: string) => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255)
        .map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
        .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
    const [high, low] = [light(a), light(b)].sort((x, y) => y - x);
    return (high + 0.05) / (low + 0.05);
}
/** the colour of a banner's words, and how far its background has to be from it to be read */
const WORDS = "#f5f5f5";
const READABLE = 4.5;

function readTheme(raw: unknown): PackTheme | string {
    if (!isRecord(raw)) return "a theme isn't written the way it should be";
    const { id, label, accent, back } = raw;
    if (!matches(id, ID) || (THEMES as readonly string[]).includes(id)) return "a theme needs an id of its own, 3 to 16 small letters";
    if (!matches(label, LABEL)) return `${id} needs a label of up to 30 letters`;
    if (!matches(accent, COLOUR) || !matches(back, COLOUR)) return `${id} needs two colours like #ff6fb5`;
    if (contrast(WORDS, back) < READABLE) return `${id} needs a darker background, or its words can't be read`;
    return { id, label, accent: accent.toLowerCase(), back: back.toLowerCase() };
}

/** A pack as it was read from a file or from what was saved, or why it won't do. All of it has to be right. */
export function readPack(raw: unknown): { pack: StylePack; } | { reason: string; } {
    if (!isRecord(raw) || raw.voicebox !== 1) return { reason: "That isn't a Voicebox style pack." };
    if (!matches(raw.name, NAME)) return { reason: "A pack needs a name of up to 20 letters or numbers, without spaces." };
    if (raw.about !== undefined && !matches(raw.about, ABOUT)) return { reason: "What the pack says about itself has something in it that isn't allowed." };
    const lists = [raw.gags ?? [], raw.themes ?? []];
    if (!lists.every(Array.isArray)) return { reason: "Gags and themes have to be lists." };
    const [gags, themes] = lists as unknown[][];
    if (gags.length > PACK_GAGS || themes.length > PACK_THEMES) return { reason: `A pack holds up to ${PACK_GAGS} gags and ${PACK_THEMES} themes.` };
    if (!gags.length && !themes.length) return { reason: "There is nothing in that pack." };
    const readGags = gags.map(readGag);
    const readThemes = themes.map(readTheme);
    const wrong = [...readGags, ...readThemes].find(item => typeof item === "string");
    if (wrong) return { reason: `That pack can't be added: ${wrong}.` };
    const ids = (items: unknown[]) => items.map(item => (item as { id: string; }).id);
    if ([ids(readGags), ids(readThemes)].some(list => new Set(list).size !== list.length)) return { reason: "Two things in that pack have the same id." };
    return { pack: { name: raw.name, ...raw.about ? { about: raw.about as string } : {}, gags: readGags as PackGag[], themes: readThemes as PackTheme[] } };
}

/** the packs that were saved, each read again: one that no longer fits is left out, as is one over another's names */
export function readPacks(raw: unknown): StylePack[] {
    const packs: StylePack[] = [];
    for (const each of Array.isArray(raw) ? raw : []) {
        const read = isRecord(each) ? readPack({ ...each, voicebox: 1 }) : null;
        if (read && "pack" in read && !packClash(read.pack, packs)) packs.push(read.pack);
    }
    return packs;
}

/** the text of a pack file */
export function parsePack(text: string): { pack: StylePack; } | { reason: string; } {
    if (text.length > PACK_BYTES) return { reason: "That file is too big for a style pack." };
    try {
        return readPack(JSON.parse(text));
    } catch {
        return { reason: "That file couldn't be read as a style pack." };
    }
}

export const packText = (pack: StylePack): string => JSON.stringify({ voicebox: 1, ...pack }, null, 4);

/** Why a pack can't go beside the ones there are, or null. */
export function packClash(pack: StylePack, others: StylePack[]): string | null {
    if (others.some(other => other.name.toLowerCase() === pack.name.toLowerCase())) return `You already have a pack called ${pack.name}.`;
    if (others.length >= PACK_LIMIT) return `There's room for ${PACK_LIMIT} packs: remove one first.`;
    const taken = others.flatMap(other => [...other.gags, ...other.themes].map(item => [item.id, other.name] as const));
    const clash = [...pack.gags, ...pack.themes].map(item => taken.find(([id]) => id === item.id)).find(Boolean);
    return clash ? `"${clash[0]}" is already in your pack ${clash[1]}.` : null;
}

/** a gag of a pack as one that can be worn */
export function gagFrom({ id, label, about, swaps, words, noises, ending }: PackGag): Gag {
    const pairs = Object.entries(swaps ?? {});
    return {
        id, label, description: about ?? "From a style pack",
        apply: (text, ctx) => {
            const said = words?.length ? swapWords(text, ctx, words) : swapLetters(text, ctx, pairs);
            return noises?.length ? interjectNoises(said, ctx, noises, 0.3) : said;
        },
        ...ending ? { finish: (text: string) => `${text} ${ending}` } : {}
    };
}

/** Your own custom gag as a pack, so it can be passed on. Null when nothing is set up for it. */
export function packFromCustom(name: string, label: string, custom: CustomGag): { pack: StylePack; } | { reason: string; } {
    const id = name.toLowerCase().replace(/[^a-z]/g, "").slice(0, 16);
    const swaps = Object.fromEntries(custom.swaps);
    return readPack({ voicebox: 1, name, gags: [{ id, label, ...custom.swaps.length ? { swaps } : {}, ...custom.fillers.length ? { noises: custom.fillers } : {} }] });
}
