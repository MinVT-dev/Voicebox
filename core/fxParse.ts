/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Reads the commands of the effects: "!fx dust 20m", "!plan cuffs 5m-40m for 2m-10m warn", "!strength blindfold 8". Pure.

import { ladderFor } from "./conduct";
import { FX_LIST, FxCommand, FxName, Hit, ODDS, Odds, specOf, STRIKE_KINDS, StrikeKind, STRONG, Strong, Tell } from "./fx";
import { parseLadder } from "./penalties";
import { editDistance, parseDuration } from "./text";
import { Punishment, PUNISHMENTS, Restraint, RESTRAINTS, TOY_PATTERNS, ToyPattern } from "./types";

export interface FxArgs {
    name?: FxName;
    off?: boolean;
    times?: number[];
    count?: number;
    percent?: number;
    choice?: string;
    punishment?: Punishment;
    piece?: Restraint;
    strong?: Strong | "all";
    step?: 1 | -1;
    hits?: Hit[];
    when?: "every" | "chance" | "grow" | "called" | "word";
    range?: [number, number];
    lasts?: [number, number];
    tell?: Tell;
    anyone?: boolean;
    kind?: StrikeKind;
    ladder?: string;
    odds?: Odds;
    answer?: string;
    channelId?: string;
    here?: boolean;
    text?: string;
    pattern?: ToyPattern;
}
export type FxRead = { ok: true; args: FxArgs; } | { ok: false; reason: string; };

/** a sign or a rare note: plain words, never a link, a ping or a command */
export const FX_TEXT = /^(?!!)[\p{L}\p{N} ,.'’!?:()-]{1,120}$/u;
const isPiece = (word: string): word is Restraint => (RESTRAINTS as readonly string[]).includes(word);
const isPunishment = (word: string): word is Punishment => (PUNISHMENTS as readonly string[]).includes(word);
const isHit = (word: string): word is Hit => word === "gag" || word === "zap" || isPunishment(word);

/** "5m-40m", or one time for both ends */
export function readRange(word: string): [number, number] | null {
    const [low, high = low, ...more] = word.split("-").map(part => parseDuration(part));
    return more.length || !low || !high ? null : [Math.min(low, high), Math.max(low, high)];
}

const whole = (word: string | undefined) => word && /^\d{1,9}$/.test(word) ? Number(word) : undefined;
const share = (word: string | undefined) => {
    const found = /^(\d{1,3}(?:\.\d{1,3})?)%$/.exec(word ?? "");
    return found && Number(found[1]) > 0 && Number(found[1]) <= 100 ? Number(found[1]) : undefined;
};

function readSwitch(words: string[]): FxRead {
    const [first, ...rest] = words;
    if (!first) return { ok: true, args: {} };
    if (first === "off" && !rest.length) return { ok: true, args: { off: true } };
    const found = nearest(first, FX_LIST);
    if (!found) return { ok: false, reason: `!fx knows ${FX_LIST.join(", ")}` };
    if (!found.sure) return { ok: false, reason: `!fx doesn't know that one. Did you mean \`!fx ${found.name}\`?` };
    const { name } = found;
    const spec = specOf(name);
    const args: FxArgs = { name };
    for (const word of rest) {
        const time = parseDuration(word);
        if (word === "off" && rest.length === 1) args.off = true;
        else if (word === "on" && rest.length === 1) continue;
        else if (time !== null && spec.times && (args.times?.length ?? 0) < spec.times.length) args.times = [...args.times ?? [], time];
        else if (spec.percent !== undefined && args.percent === undefined && share(word) !== undefined) args.percent = share(word);
        else if (spec.counts && Object.hasOwn(spec.counts, word)) args.count = spec.counts[word];
        else if (spec.count !== undefined && args.count === undefined && whole(word)) args.count = whole(word);
        else if (spec.choices?.includes(word)) args.choice = word;
        else if (spec.punishment && isPunishment(word)) args.punishment = word;
        else return { ok: false, reason: `!fx ${name} takes ${takes(name)}` };
    }
    if (spec.choices && !args.choice && !args.off) return { ok: false, reason: `!fx ${name} takes ${takes(name)}` };
    return { ok: true, args };
}

/** the fewest letters that stand for a longer name */
const SHORT = 3;
/** The name that was meant: written out, its first letters when only one starts that way, or the closest one with a typing mistake. */
export function nearest<N extends string>(word: string, names: readonly N[]): { name: N; sure: boolean; } | undefined {
    const exact = names.find(name => name === word);
    if (exact) return { name: exact, sure: true };
    const starts = word.length >= SHORT ? names.filter(name => name.startsWith(word)) : [];
    if (starts.length === 1) return { name: starts[0], sure: true };
    const limit = word.length <= 4 ? 1 : 2;
    const close = names.map(name => ({ name, away: editDistance(word, name) })).filter(({ away }) => away <= limit).sort((a, b) => a.away - b.away)[0];
    return close && { name: close.name, sure: false };
}

/** what "!fx name" can be followed by, in words */
export function takes(name: FxName): string {
    const spec = specOf(name);
    return [
        spec.choices?.join(", "), spec.counts && Object.keys(spec.counts).join(", "), spec.count !== undefined && "a number", spec.percent !== undefined && "a percentage like 10%",
        spec.punishment && "a punishment", spec.times && (spec.times.length > 1 ? "two times like 30s 5m" : "a time like 10m"), "on or off"
    ].filter(Boolean).join(", ");
}

function readPlan(words: string[]): FxRead {
    const usage = "!plan takes what happens, then when: 5m-40m, 10%, grow 2%, called 10% or word please. Then for 2m-10m, warn or hint, and anyone";
    const fail: FxRead = { ok: false, reason: usage };
    if (!words.length) return { ok: true, args: {} };
    if (words[0] === "off") {
        const n = whole(words[1]);
        return words.length === 1 || (words.length === 2 && n) ? { ok: true, args: { off: true, count: n } } : fail;
    }
    const args: FxArgs = { hits: [] };
    for (let i = 0; i < words.length; i++) {
        const word = words[i];
        const range = readRange(word);
        if (word === "for" && !args.lasts) {
            const lasts = readRange(words[++i] ?? "");
            if (!lasts) return fail;
            args.lasts = lasts;
        } else if ((word === "grow" || word === "called") && !args.when) {
            const percent = share(words[++i]);
            if (!percent) return fail;
            Object.assign(args, { when: word, percent });
        } else if (word === "word" && !args.when) {
            const secret = words[++i] ?? "";
            if (!/^\p{L}[\p{L}'’]{1,30}$/u.test(secret)) return fail;
            Object.assign(args, { when: "word", answer: secret });
        } else if (share(word) && !args.when) Object.assign(args, { when: "chance", percent: share(word) });
        else if (range && !args.when) Object.assign(args, { when: "every", range });
        else if (word === "warn" || word === "hint") args.tell = word;
        else if (word === "anyone") args.anyone = true;
        else if (isHit(word)) args.hits!.push(word);
        else return fail;
    }
    return args.when && args.hits!.length ? { ok: true, args } : fail;
}

function readStrikes(words: string[]): FxRead {
    const fail: FxRead = { ok: false, reason: `!strikes takes on, off, add and a kind, or a kind (${STRIKE_KINDS.join(", ")}) and its ladder like 1: whisper; 3: corner` };
    const [first, ...rest] = words;
    const kind = (word: string | undefined) => STRIKE_KINDS.find(k => k === word);
    if (!first) return { ok: true, args: {} };
    if ((first === "on" || first === "off") && !rest.length) return { ok: true, args: { choice: first, off: first === "off" } };
    if (first === "add" && kind(rest[0]) && rest.length === 1) return { ok: true, args: { choice: "add", kind: kind(rest[0]) } };
    if (!kind(first) || !rest.length) return fail;
    if (rest[0] === "off" && rest.length === 1) return { ok: true, args: { choice: "ladder", kind: kind(first), off: true } };
    const ladder = rest.join(" ");
    const { tiers, errors } = parseLadder(ladder);
    return tiers.length && !errors.length && tiers.every(([at]) => ladderFor(ladder, at).length) ? { ok: true, args: { choice: "ladder", kind: kind(first), ladder } } : fail;
}

/** One of the effects' commands, without its mention. */
export function readFx(name: FxCommand, raw: string[]): FxRead {
    const words = raw.map(word => word.toLowerCase());
    const [first, second, third] = words;
    const fail = (reason: string): FxRead => ({ ok: false, reason });
    const plain = (most: number) => words.length <= most;
    switch (name) {
        case "fx": return readSwitch(words);
        case "plan": return readPlan(words);
        case "strikes": return readStrikes(words);
        case "strength": {
            const usage = `!strength takes a number from 1 to 10, up or down, for one of ${STRONG.join(", ")} or all of them`;
            const step = (word: string | undefined) => word === "up" ? 1 : word === "down" ? -1 : undefined;
            if (!first) return { ok: true, args: {} };
            const found = /^\p{L}/u.test(first) && !step(first) && first !== "off" ? nearest(first, [...STRONG, "all" as const]) : undefined;
            if (found && !found.sure) return fail(`!strength doesn't know that one. Did you mean \`!strength ${found.name}\`?`);
            const named = !!found;
            const [strong, value] = found ? [found.name as Strong | "all", second] : ["all" as const, first];
            const level = whole(value);
            if (!plain(named ? 2 : 1) || !(value === "off" || step(value) || (level && level <= 10))) return fail(usage);
            return { ok: true, args: { strong, off: value === "off", step: step(value), count: level } };
        }
        case "rare": {
            if (first === "off" && plain(1)) return { ok: true, args: { off: true } };
            const oneIn = whole(first);
            const text = (oneIn ? raw.slice(1) : raw).join(" ");
            return FX_TEXT.test(text) ? { ok: true, args: { count: oneIn, text } } : fail("!rare takes plain words, with how rare before them if you like: !rare 1000 You found it");
        }
        case "odds": return ODDS.includes(first as Odds) && plain(1) ? { ok: true, args: { odds: first as Odds } } : fail(`!odds takes ${ODDS.join(", ")}`);
        case "knots":
        case "buckles": {
            const count = whole(second);
            const wait = third ? parseDuration(third) : undefined;
            const ok = isPiece(first ?? "") && (second === "off" ? plain(2) : !!count && (name === "knots" ? plain(2) : plain(3) && wait !== null));
            return ok ? { ok: true, args: { piece: first as Restraint, off: second === "off", count, times: wait ? [wait] : undefined } }
                : fail(name === "knots" ? "!knots takes a piece and how many, like !knots cuffs 4, or off" : "!buckles takes a piece, how many and the wait between them, like !buckles hood 3 2m, or off");
        }
        case "untie": return !first ? { ok: true, args: {} } : plain(1) && /^[\p{L}\d]{1,20}$/u.test(first) ? { ok: true, args: { answer: first } } : fail("!untie takes one word or number");
        case "unbuckle":
        case "fitcheck": return isPiece(first ?? "") && plain(1) ? { ok: true, args: { piece: first as Restraint } } : fail(`!${name} takes one piece, like !${name} hood`);
        case "fits": return ["loose", "good", "tight"].includes(first) && plain(1) ? { ok: true, args: { choice: first } } : fail("!fits takes loose, good or tight");
        case "velvet": {
            const channel = /^<#(\d+)>$/.exec(first === "off" ? second ?? "" : first ?? "")?.[1];
            if (first === "off") return words.length === 1 || (plain(2) && (channel || second === "here")) ? { ok: true, args: { off: true, channelId: channel, here: second === "here" } } : fail("!velvet off takes a channel, here, or nothing for all");
            const why = raw.slice(1).join(" ");
            return (channel || first === "here") && (!why || FX_TEXT.test(why)) ? { ok: true, args: { channelId: channel, here: !channel, text: why } }
                : fail("!velvet takes here or a channel, then the words on the sign: !velvet here not before your chores");
        }
        case "pump": {
            const leak = second ? parseDuration(second) : undefined;
            if (first === "off" && plain(1)) return { ok: true, args: { off: true } };
            const count = first === undefined ? 1 : whole(first);
            return count && count <= 10 && plain(2) && leak !== null ? { ok: true, args: { count, times: leak ? [leak] : undefined } } : fail("!pump takes how many pumps (1 to 10) and how fast it leaks, like !pump 2 10m, or off");
        }
        case "strikecard": {
            if (!first) return { ok: true, args: {} };
            if (first === "off" && plain(1)) return { ok: true, args: { off: true } };
            const size = whole(first);
            const lasts = third ? parseDuration(third) : undefined;
            return size && isPunishment(second ?? "") && plain(3) && lasts !== null ? { ok: true, args: { count: size, punishment: second as Punishment, times: lasts ? [lasts] : undefined } }
                : fail("!strikecard takes how many holes and what's on the back, like !strikecard 10 corner 10m, or off");
        }
        case "path": {
            if (!first) return { ok: true, args: {} };
            if (first === "off" && plain(1)) return { ok: true, args: { off: true } };
            const [steel, custom] = [parseDuration(first), parseDuration(second ?? "")];
            return steel && custom && custom > steel && plain(2) ? { ok: true, args: { times: [steel, custom] } } : fail("!path takes how long until steel and until custom, like !path 7d 30d, or off");
        }
        case "notch": {
            const notch = whole(first);
            return notch && notch <= 3 && plain(2) && (second === "off" || isPiece(second ?? "")) ? { ok: true, args: { count: notch, off: second === "off", piece: second === "off" ? undefined : second as Restraint } }
                : fail("!notch takes a notch from 1 to 3 and a piece, like !notch 2 meek, or off");
        }
        case "surprise": {
            const pick = whole(first);
            return !first || (pick && pick <= 3 && plain(1)) ? { ok: true, args: { count: pick } } : fail("!surprise takes nothing, or 1, 2 or 3 from !suggest");
        }
        case "cursed": {
            if (!first) return { ok: true, args: {} };
            if (first === "off" && plain(1)) return { ok: true, args: { off: true } };
            const [wait, lasts] = [second && second !== "off" ? parseDuration(second) : undefined, third ? parseDuration(third) : undefined];
            return isPiece(first) && plain(3) && (second !== "off" || plain(2)) && wait !== null && lasts !== null
                ? { ok: true, args: { piece: first, off: second === "off", times: [wait, lasts].filter(time => time !== undefined) as number[] } }
                : fail("!cursed takes a piece, how soon it comes back and how long the curse lasts, like !cursed hood 10m 3d, or off");
        }
        case "dial": {
            const level = whole(first);
            return level && level <= 10 && (plain(1) || (plain(2) && second === "gear")) ? { ok: true, args: { count: level, choice: second } }
                : fail("!dial takes a number from 1 to 10 for everything at once, toys too; !dial 7 gear leaves the toys");
        }
        case "pattern": return (TOY_PATTERNS as readonly string[]).includes(first) && plain(1) ? { ok: true, args: { pattern: first as ToyPattern } } : fail(`!pattern takes ${TOY_PATTERNS.join(", ")}`);
        default: return words.length ? fail(`!${name} takes nothing after it`) : { ok: true, args: {} };
    }
}
