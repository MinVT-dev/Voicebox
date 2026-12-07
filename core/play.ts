/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Games with what is worn: a look at it all, a wheel that picks an outfit, and a race against the clock.
// Everything here ends by itself, and works with or without a lock.

import { addEffect } from "./penalties";
import { formatDuration } from "./text";
import { Effect, GagState, HOUR, MINUTE, Restraint, RESTRAINT_NAMES } from "./types";

/** what the wheel picks from */
export const ROULETTE_POOL: Restraint[] = [
    "straitjacket", "armbinder", "hood", "blindfold", "earmuffs", "mitts", "cuffs", "sack", "shackles", "voice", "choker", "blinkers", "corset", "heavycuffs"
];
export const ROULETTE_DEFAULT_MS = 10 * MINUTE;
export const ROULETTE_MAX = 5;

/** what a race puts on, in this order, each for this long */
export const RACE_PIECES: Restraint[] = ["mitts", "cuffs", "hood", "armbinder", "blindfold", "straitjacket"];
export const RACE_PIECE_MS = 30 * MINUTE;

const SOURCES = { penalty: "a punishment", surprise: "a surprise", command: "a keyholder", binding: "a binding" } as const;

/** every piece on, and for how long: what the holder sees when inspecting */
export function inspectCard(state: GagState, now: number): string {
    const lines: string[] = [];
    for (const key of Object.keys(state.restraints) as Restraint[])
        if (state.restraints[key]) lines.push(`${RESTRAINT_NAMES[key]}: until it is taken off`);
    for (const effect of [...state.timed ?? [], ...state.lock?.effects ?? []]) {
        if (effect.type !== "restraint" || effect.until <= now || (effect.from !== undefined && effect.from > now)) continue;
        lines.push(`${RESTRAINT_NAMES[effect.restraint]}: ${formatDuration(effect.until - now)} left (${SOURCES[effect.source]})`);
    }
    return lines.length ? `**What you're wearing**\n${lines.map(line => `- ${line}`).join("\n")}` : "Nothing is on.";
}

/** The wheel: a few pieces nobody has on yet, for a time, whatever they are. */
export function roulette(state: GagState, amount: number, ms: number | undefined, now: number, rng: () => number): { state: GagState; reply: string; refused?: boolean; } {
    const worn = new Set<Restraint>(Object.keys(state.restraints).filter(key => state.restraints[key as Restraint]) as Restraint[]);
    for (const effect of [...state.timed ?? [], ...state.lock?.effects ?? []]) if (effect.type === "restraint" && effect.until > now) worn.add(effect.restraint);
    const pool = ROULETTE_POOL.filter(key => !worn.has(key));
    const count = Math.min(Math.max(1, amount), ROULETTE_MAX, pool.length);
    if (!count) return { state, reply: "There's nothing left to put on.", refused: true };
    const time = Math.min(HOUR, ms ?? ROULETTE_DEFAULT_MS);
    const picked: Restraint[] = [];
    for (let i = 0; i < count; i++) picked.push(pool.splice(Math.min(pool.length - 1, Math.floor(rng() * pool.length)), 1)[0]);
    let next = state;
    for (const restraint of picked) next = addEffect(next, { type: "restraint", restraint, until: now + time, source: "command" } satisfies Effect);
    return { state: next, reply: `The wheel stops: ${picked.map(key => RESTRAINT_NAMES[key].toLowerCase()).join(", ")} for ${formatDuration(time)}.` };
}

/** Starts a race: a piece goes on every so often until the line is typed. */
export const startRace = (state: GagState, line: string, everyMs: number, by: string, now: number): GagState =>
    ({ ...state, race: { line, everyMs, next: now + everyMs, left: [...RACE_PIECES], by } });

/** Puts on what is due, and ends the race when every piece is on. The same state when nothing is due. */
export function tickRace(state: GagState, now: number): { state: GagState; events: string[]; } {
    const { race } = state;
    if (!race || now < race.next) return { state, events: [] };
    let next = state;
    const events: string[] = [];
    let { left, next: at } = race;
    while (left.length && now >= at) {
        const [piece, ...rest] = left;
        next = addEffect(next, { type: "restraint", restraint: piece, until: now + RACE_PIECE_MS, source: "command" });
        events.push(`The race: ${RESTRAINT_NAMES[piece].toLowerCase()} goes on.`);
        left = rest;
        at += race.everyMs;
    }
    if (left.length) return { state: { ...next, race: { ...race, left, next: at } }, events };
    return { state: { ...next, race: undefined }, events: [...events, "The race is over: every piece is on."] };
}

/** whether what was typed is the line that stops the race */
export const raceWon = (state: GagState, typed: string): boolean =>
    !!state.race && typed.trim().toLowerCase() === state.race.line.toLowerCase();
