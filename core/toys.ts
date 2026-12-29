/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Toys: what runs, how strong it is at this moment, and what it does to your words. What happens as time
// passes is in toyTick.ts.

import { holdsCollar } from "./events";
import { plainPhrase } from "./speech";
import { formatDuration, splitProtected } from "./text";
import {
    CLICK_LINE, CustomToy, GagState, noToys, Place, RUNNING_TOYS, RunningToy, RunningToyName, TOY_LIMIT, TOY_MS, TOY_STRENGTH,
    ToyEffect, ToyMark, ToyPattern, ToySound
} from "./types";

export { CLICK_LINE };

export interface ToyLook {
    sound: ToySound;
    effect: ToyEffect;
    words: string[];
    /** what it leaves on your collar's drawing */
    mark?: ToyMark["kind"];
    /** your words shiver as well as stutter */
    shiver?: boolean;
}

export const TOY_LOOKS: Record<RunningToyName, ToyLook> = {
    wand: { sound: "buzz", effect: "pulse", words: ["mmm", "nnh", "ahh"] },
    feather: { sound: "none", effect: "jitter", words: ["hehe", "heehee", "tee-hee"] },
    paddle: { sound: "smack", effect: "shake", words: ["ow", "eep", "ah"], mark: "paddle" },
    icecube: { sound: "chime", effect: "frost", words: ["brr", "c-cold"], shiver: true },
    candle: { sound: "none", effect: "glow", words: ["ah", "hot", "oh"], mark: "candle" }
};

export const isRunningToy = (name: string): name is RunningToyName => (RUNNING_TOYS as readonly string[]).includes(name);

export const customToy = (state: GagState, name: string): CustomToy | undefined => state.customToys?.find(t => t.name === name);

export const knownToy = (state: GagState, name: string) => isRunningToy(name) || !!customToy(state, name);

/** A toy's looks. One of your own that was deleted while running carries on as a wand. */
export const toyLook = (name: string, custom: CustomToy[] = []): ToyLook =>
    isRunningToy(name) ? TOY_LOOKS[name] : custom.find(t => t.name === name) ?? TOY_LOOKS.wand;

export const liveToys = (state: GagState, now: number) => (state.toys ?? []).filter(t => t.from <= now && t.until > now);

export const revealedName = (name: string) => name === "icecube" ? "ice cube" : name;

/** What a toy is called. A name a keyholder made up is only shown on your own screen, never sent. */
export function toyLabel(toy: Pick<RunningToy, "name" | "mystery">, local = false): string {
    if (toy.mystery) return "a mystery toy";
    return isRunningToy(toy.name) || local ? revealedName(toy.name) : "a custom toy";
}

const withToys = (state: GagState, toys: RunningToy[]): GagState => ({ ...state, toys: toys.length ? toys : undefined });

export interface ToyRequest {
    name: string;
    strength?: number;
    pattern?: ToyPattern;
    ms?: number;
    by: string;
    source: RunningToy["source"];
    mystery?: boolean;
}

/**
 * Starts a toy, replacing the same sender's one of that name. With every place taken, only the collar's holder and
 * what the rules themselves hand out push the oldest off; for anybody else it's null.
 */
export function startToy(state: GagState, request: ToyRequest, now: number): GagState | null {
    const live = liveToys(state, now);
    let others = live.filter(t => t.name !== request.name || t.by !== request.by);
    if (others.length >= TOY_LIMIT) {
        const holder = holdsCollar(state, request.by);
        if (request.source === "command" && !holder) return null;
        const oldest = others.find(t => !holdsCollar(state, t.by)) ?? others[0];
        others = others.filter(t => t !== oldest);
    }
    const ms = Math.min(TOY_MS.max, Math.max(TOY_MS.min, request.ms ?? TOY_MS.default));
    const toy: RunningToy = {
        name: request.name,
        strength: Math.min(TOY_STRENGTH.max, Math.max(1, request.strength ?? TOY_STRENGTH.default)),
        pattern: request.pattern ?? "steady",
        from: now,
        until: now + ms,
        by: request.by,
        source: request.source,
        ...request.mystery ? { mystery: true } : {}
    };
    // the meter fills from now on, not for the quiet before
    const next = !live.length && state.toyMeter ? { ...state, toyMeter: { ...state.toyMeter, at: now } } : state;
    return withToys(next, [...others, toy]);
}

/** Stops somebody's toys, click and surprises; with nobody named, everybody's. */
export function stopToys(state: GagState, by?: string): GagState {
    const theirs = (owner: string) => by === undefined || owner === by;
    return withToys({
        ...state,
        click: state.click && theirs(state.click.by) ? undefined : state.click,
        toySurprise: state.toySurprise && theirs(state.toySurprise.by) ? undefined : state.toySurprise
    }, (state.toys ?? []).filter(t => !theirs(t.by)));
}

/** Your own stop: everything to do with toys. */
export const stopAllToys = (state: GagState): GagState => ({ ...state, ...noToys() });

/** Penalty toys, which being forgiven ends. */
export const dropPenaltyToys = (state: GagState): GagState =>
    state.toys?.some(t => t.source === "punishment") ? withToys(state, state.toys.filter(t => t.source !== "punishment")) : state;

/** whether somebody still has a permission; your own commands count as you */
export type Allowed = (by: string, permission: "toys" | "punish") => boolean;

/**
 * Takes away what somebody set going who may no longer do it. A toy from your own penalty rules stays. noCards:
 * nobody may use toys on you any more, so they come off the wheel and out of the deck too.
 */
export function pruneToys(state: GagState, allowed: Allowed, noCards = false): GagState {
    const keep = (by: string) => !by || allowed(by, "toys");
    const toys = state.toys?.filter(t => (t.source === "punishment" && !t.given) || keep(t.by));
    const setups = ["click", "clickLine", "toySurprise", "toyReward", "toyJar"] as const;
    const gone: string[] = setups.filter(key => state[key] && !keep(state[key]!.by));
    // a meter that brings a punishment rests on that permission as well
    const meter = state.toyMeter;
    if (meter && !(keep(meter.by) && (meter.full === "stop" || !meter.by || allowed(meter.by, "punish")))) gone.push("toyMeter");
    const cards = noCards ? (["wheel", "deck"] as const).filter(key => state[key]?.some(isRunningToy)) : [];
    if (!gone.length && !cards.length && toys?.length === state.toys?.length) return state;

    const next: GagState = { ...state, ...Object.fromEntries(gone.map(key => [key, undefined])) };
    for (const key of cards) {
        const left = state[key]!.filter(card => !isRunningToy(card));
        next[key] = left.length ? left : undefined;
    }
    return toys ? withToys(next, toys) : next;
}

/** Marks as theirs the punishment toys a keyholder has just chosen and handed out, and no others. */
export function handedBy(before: GagState, after: GagState, by: string, chosen: readonly string[] = []): GagState {
    if (!after.toys || after.toys === before.toys) return after;
    return withToys(after, after.toys.map(t =>
        before.toys?.includes(t) || t.source !== "punishment" || !chosen.includes(t.name) ? t : { ...t, by, given: true }));
}

/** What follows "!toy" for what a keyholder picked on their remote. */
export function toyArgs(pick: string, { strength, pattern, time, words }: { strength: string; pattern: string; time: string; words: string; }): string {
    const typed = words.trim();
    const how = pattern === "steady" ? "" : pattern;
    const parts: Record<string, string[]> = {
        stop: ["stop"],
        clicker: ["clicker", time.trim()],
        mystery: ["mystery", strength, time.trim(), how],
        surprise: typed === "off" ? ["surprise", "off"] : ["surprise", time.trim(), typed],
        reward: ["reward", typed],
        jar: ["jar", typed]
    };
    return (parts[pick] ?? [pick === "custom" ? typed : pick, strength, time.trim(), how]).filter(Boolean).join(" ");
}

/** a number from any text, the same each time */
export function hashText(text: string): number {
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
    // spread the low bits, or neighbouring texts give neighbouring numbers
    hash ^= hash >>> 15;
    hash = Math.imul(hash, 2246822507);
    return (hash ^ (hash >>> 13)) >>> 0;
}

/** What a toy can follow: who is speaking in your call, and when you last typed. */
export interface ToySignals {
    speaking?: ReadonlySet<string>;
    me?: string;
    typedAt?: number;
    /** a keyholder's last message, and how many words it had */
    words?: { at: number; n: number; };
}

/** three clicks and the lock, a fifth of a second a step: what a closing collar sounds like, as strengths */
const CLOSING_TUNE = [0.5, 0, 0, 0.5, 0, 0, 0.5, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0];
const WORD_MS = 400;

/** How strong a toy is at this moment, from 0 to its strength. */
export function toyLevel(toy: RunningToy, now: number, signals: ToySignals = {}): number {
    if (now < toy.from || now >= toy.until) return 0;
    const { strength: top } = toy;
    const age = now - toy.from;
    const quiet = now - (signals.typedAt ?? -Infinity);
    switch (toy.pattern) {
        case "steady": return top;
        case "pulse": return age % 2000 < 1200 ? top : 0;
        case "wave": return top * (0.35 + 0.65 * (1 - Math.cos(2 * Math.PI * age / 8000)) / 2);
        // it climbs, and just before you'd get used to it, it's gone
        case "tease": return age % 18_000 < 12_000 ? top * (0.2 + 0.8 * (age % 18_000) / 12_000) : 0;
        case "random": return 1 + hashText(`${toy.from}:${toy.name}:${Math.floor(age / 3000)}`) % top;
        case "voice": return signals.speaking?.has(toy.by) ? top : 0;
        case "mic": return signals.me && signals.speaking?.has(signals.me) ? top : 0;
        case "typing": return quiet < 1500 ? top : 0;
        case "still": return quiet >= 3000 ? top : 0;
        case "words": {
            const since = now - (signals.words?.at ?? Infinity);
            return since >= 0 && since < (signals.words?.n ?? 0) * WORD_MS && since % WORD_MS < WORD_MS * 0.6 ? top : 0;
        }
        case "tune": return top * CLOSING_TUNE[Math.floor(age / 200) % CLOSING_TUNE.length];
    }
}

/** the same words always buzz the same way, so what you're shown is what goes out */
function dice(seed: number) {
    let value = seed || 1;
    return () => {
        value ^= value << 13;
        value ^= value >>> 17;
        value ^= value << 5;
        return (value >>> 0) / 4294967296;
    };
}

/** Words stutter and pick up little sounds while a toy runs. Links, mentions, emoji and code are left alone. */
export function buzzSpeech(content: string, toys: RunningToy[], custom: CustomToy[] = []): string {
    if (!toys.length || !content.trim()) return content;
    const rng = dice(hashText(content));
    const strength = Math.max(...toys.map(t => t.strength));
    const looks = toys.map(t => toyLook(t.name, custom));
    const shiver = looks.some(look => look.shiver);
    const sounds = looks.flatMap(look => look.words);
    const gasp = () => sounds[Math.floor(rng() * sounds.length)];
    let changed = false;

    const buzzed = splitProtected(content, true).map(segment => segment.protected ? segment.text
        : segment.text.replace(/\p{L}[\p{L}'’]*/gu, word => {
            let out = word;
            if (rng() < 0.07 * strength) out = `${word[0]}-${shiver ? `${word[0]}-` : ""}${word}`;
            if (rng() < 0.035 * strength) out = `${out} ${gasp()}~`;
            changed ||= out !== word;
            return out;
        })).join("");

    return changed ? buzzed : `${buzzed} ${gasp()}~`;
}

/** Whether this message is the line a click is waiting for, typed where the click was. */
export function clickDue(state: GagState, place: Place, content: string, now: number): boolean {
    const { click } = state;
    return !!click && now < click.until && place.channelId === click.channelId
        && plainPhrase(content) === plainPhrase(state.clickLine?.text ?? CLICK_LINE);
}

export function answerClick(state: GagState): GagState {
    const now = (state.clickStreak?.now ?? 0) + 1;
    return { ...state, click: undefined, clickStreak: { now, best: Math.max(now, state.clickStreak?.best ?? 0) } };
}

/** What is running, for a status or a list. local: shown only on your own screen. */
export function describeToys(state: GagState, now: number, local = false): string {
    const running = liveToys(state, now).map(t => {
        const how = t.mystery ? "" : ` ${t.strength}${t.pattern === "steady" ? "" : ` ${t.pattern}`}`;
        return `${toyLabel(t, local)}${how} (${formatDuration(t.until - now)} left)`;
    });
    if (state.click && now < state.click.until) running.push("a click waiting for its line");
    return running.join(", ");
}
