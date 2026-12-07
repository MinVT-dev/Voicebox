/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Commands that wait: "!at 21:00 !gag ball 1h" and "!when strikes 3 !corner 10m", set by a keyholder and run as them
// when their time comes, with whatever they may do then. And the second yes some commands need. All pure; the engine runs them.

import { strikesOf } from "./stats";
import { GagState, MINUTE, QUEUE_LIMIT, QUEUE_MAX_MS, Queued } from "./types";

/** how long a second keyholder has to agree */
export const TWO_PERSON_MS = 5 * MINUTE;

/** the next time the clock reads this (or now plus a delay) */
export function nextAt(clock: string | undefined, delayMs: number | undefined, now: number): number {
    if (!clock) return now + (delayMs ?? 0);
    const [h, m] = clock.split(":").map(Number);
    const date = new Date(now);
    date.setHours(h, m, 0, 0);
    return date.getTime() <= now ? date.getTime() + 24 * 60 * MINUTE : date.getTime();
}

/** A keyholder's command queued: no more than a few each, none further off than a day. */
export function enqueue(state: GagState, queued: Omit<Queued, "id">, newId: string): { state: GagState; reason?: string; } {
    const mine = (state.queued ?? []).filter(q => q.by === queued.by);
    if (mine.length >= QUEUE_LIMIT) return { state, reason: `${QUEUE_LIMIT} is the most waiting at once. \`!at cancel\` or \`!when cancel\` clears yours.` };
    return { state: { ...state, queued: [...state.queued ?? [], { ...queued, id: newId }] } };
}

export const clearQueued = (state: GagState, by: string, kind: "at" | "when"): GagState => {
    const left = (state.queued ?? []).filter(q => q.by !== by || (kind === "at" ? q.at === undefined : q.strikes === undefined));
    return { ...state, queued: left.length ? left : undefined };
};

/** the ones whose time has come, and what is still waiting; one late by more than a day is dropped rather than run */
export function dueQueued(state: GagState, now: number): { state: GagState; run: Queued[]; } {
    const list = state.queued ?? [];
    const run = list.filter(q => q.at !== undefined && q.at <= now && now - q.at <= QUEUE_MAX_MS);
    const gone = new Set(list.filter(q => q.at !== undefined && q.at <= now).map(q => q.id));
    if (!gone.size) return { state, run };
    const left = list.filter(q => !gone.has(q.id));
    return { state: { ...state, queued: left.length ? left : undefined }, run };
}

/** the ones whose number of strikes has been reached, each once */
export function reachedQueued(previous: GagState, next: GagState): { state: GagState; run: Queued[]; } {
    const list = next.queued ?? [];
    const before = strikesOf(previous);
    const after = strikesOf(next);
    const run = after > before ? list.filter(q => q.strikes !== undefined && q.strikes > before && q.strikes <= after) : [];
    if (!run.length) return { state: next, run };
    const left = list.filter(q => !run.includes(q));
    return { state: { ...next, queued: left.length ? left : undefined }, run };
}

/** what is waiting, as the wearer sees it: when, or at how many strikes, and which command, never its words */
export function describeQueued(queued: Queued[]): string[] {
    return queued.map(q => `${q.line.split(" ")[0]} ${q.at !== undefined ? `at <t:${Math.round(q.at / 1000)}:t>` : `at ${q.strikes} strike${q.strikes === 1 ? "" : "s"}`}`);
}

/** commands that do what another does: listing that one covers these too, so neither is a way round the second yes */
const ACTS_LIKE: Record<string, string[]> = {
    riddle: ["removetime"], gagwheel: ["gag"], mysterybox: ["box"], hilo: ["removetime", "addtime"], guessgame: ["removetime", "hidetimer"],
    statue: ["restrain"], naming: ["petname"], double: ["removetime"], capture: ["restrain"], coowner: ["collar"]
};

/** whether a command needs a second keyholder, by the wearer's list like "release, unlock" */
export function needsSecond(list: string | undefined, commandName: string): boolean {
    if (commandName === "agree") return false;
    const listed = (list ?? "").toLowerCase().split(/[\s,]+/);
    const name = commandName.toLowerCase();
    return listed.includes(name) || (Object.hasOwn(ACTS_LIKE, name) && ACTS_LIKE[name].some(like => listed.includes(like)));
}
