/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// A day's allowance of messages, voice and screen time, and the hourly talk budget.

import { GagState, HOUR, MINUTE, TALK_DEFAULT_MIN } from "./types";

type Used = NonNullable<GagState["used"]>;

const today = (now: number) => new Date(now).toDateString();

export function usedToday(state: GagState, now: number): Used {
    const day = today(now);
    return state.used?.day === day ? state.used : { day, messages: 0, voiceMs: 0, screenMs: 0 };
}

/** The allowance while it lasts: like a keyholder's curfew, it stops by itself. */
export const allowanceNow = (state: GagState, now: number) =>
    state.allowance && now < state.allowance.until ? state.allowance : undefined;

export function outOf(state: GagState, now: number) {
    const allowed = allowanceNow(state, now);
    const used = usedToday(state, now);
    const over = (limit: number | undefined, spent: number, unit = 1) => limit !== undefined && spent >= limit * unit;
    return {
        messages: over(allowed?.messages, used.messages),
        voice: over(allowed?.voiceMin, used.voiceMs, MINUTE),
        screen: over(allowed?.screenMin, used.screenMs, MINUTE)
    };
}

/** What is left of the talk budget for this hour. */
export function talkLeft(state: GagState, now: number): number {
    const spent = (state.talked ?? []).reduce((sum, [at, ms]) => now - at < HOUR ? sum + ms : sum, 0);
    return Math.max(0, (state.talkMinutes ?? TALK_DEFAULT_MIN) * MINUTE - spent);
}

export interface Spent { messages?: number; voiceMs?: number; screenMs?: number; }

/** Notes what was just used. Voice also counts towards the hour. */
export function spend(state: GagState, { messages = 0, voiceMs = 0, screenMs = 0 }: Spent, now: number): GagState {
    const used = usedToday(state, now);
    const talked = voiceMs ? [...(state.talked ?? []).filter(([at]) => now - at < HOUR), [now, voiceMs] as [number, number]] : state.talked;
    return {
        ...state,
        talked,
        used: { day: used.day, messages: used.messages + messages, voiceMs: used.voiceMs + voiceMs, screenMs: used.screenMs + screenMs }
    };
}
