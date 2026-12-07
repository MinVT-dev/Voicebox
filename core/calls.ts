/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// What a holder asks of you: calls to answer in time, the daily greeting and the daily report.

import { startCorner } from "./binding";
import { effectiveRestraints, holdsCollar } from "./events";
import { addEvent } from "./lock";
import { addPenalty, startCount } from "./penalties";
import { plainPhrase } from "./speech";
import { COUNT_DEFAULT, GagState, MISSED_CORNER_MS, Place, PULL_ANSWER_MS, REPORT_MS, STAY_MS } from "./types";

/** Whether this message is the answer a running call is waiting for. */
export function answers(state: GagState, place: Place, content: string, now: number): boolean {
    const { call } = state;
    if (!call || now >= call.until || place.channelId !== call.channelId) return false;
    // a pull is answered by saying anything at all there
    return call.kind === "pull" ? /^\s*[^!\s]/.test(content) : plainPhrase(content) === plainPhrase(call.phrase);
}

/** Whether this message is the line a lock whose timer has ended is waiting for. */
export function releaseLineDue(state: GagState, content: string): boolean {
    const { lock } = state;
    return !!lock?.releaseLine && lock.remainingMs !== null && lock.remainingMs <= 0 && plainPhrase(content) === plainPhrase(lock.releaseLine);
}

/** Whether this message is the vow an offered collar is waiting for, typed where it was offered. */
export function vowDue(state: GagState, place: Place, content: string, now: number): boolean {
    const offer = state.pendingCollar;
    return !!offer && !state.collar && now < offer.until && place.channelId === offer.channelId && plainPhrase(content) === plainPhrase(offer.line);
}

/** What a keyholder's pull asks of you, by what you're wearing. */
export function pulled(state: GagState, channelId: string, by: string, now: number, guildId?: string): GagState {
    const restraints = effectiveRestraints(state, now);
    let next = state;
    if (restraints.answerpull && !state.call)
        next = { ...next, call: { kind: "pull", phrase: "", by, channelId, until: now + PULL_ANSWER_MS } };
    if (restraints.stayput) next = { ...next, stay: { channelId, ...guildId ? { guildId } : {}, until: now + STAY_MS } };
    return next;
}

/** Writing where a pull holds you lets you go. */
export function replied(state: GagState, place: Place): GagState {
    return state.stay && (place.channelId === state.stay.channelId || place.parentId === state.stay.channelId)
        ? { ...state, stay: undefined } : state;
}

/** A call nobody answered: a strike under a lock, otherwise a spell in the corner. Null while there is still time. */
export function missed(state: GagState, now: number): { state: GagState; summary: string; } | null {
    const { call } = state;
    if (!call || now < call.until) return null;
    // a trick is training: missing one costs nothing
    if (call.kind === "trick") return { state: addEvent({ ...state, call: undefined }, "Missed a trick.", now), summary: "Missed a trick." };
    const what = call.kind === "repeat" ? "a line to repeat" : call.kind === "pull" ? "a pull" : "a call for attention";
    // a miss also leaves a count owed to whoever was waiting
    const cleared = startCount(addEvent({ ...state, call: undefined }, `Missed ${what}.`, now), call.by, COUNT_DEFAULT, now);

    if (cleared.lock) {
        // a miss is never part of a burst
        const result = addPenalty({ ...cleared, lock: { ...cleared.lock, lastOffence: undefined } }, "attention", now);
        if (result.applied) return { state: result.state, summary: result.summary };
    }
    return { state: startCorner(cleared, MISSED_CORNER_MS, now, "binding"), summary: `Missed ${what}: corner time.` };
}

export const dayOf = (now: number) => new Date(now).toDateString();

/** The greeting still owed in this chat, or null. */
export function greetingOwed(state: GagState, place: Place, now: number): string | null {
    const { greeting, greetedOn } = state;
    return greeting && holdsCollar(state, place.dmWith) && greetedOn !== dayOf(now) ? greeting : null;
}

/** Only the greeting by itself: it goes out as typed, so nothing may ride along with it. */
export const greets = (content: string, greeting: string) => plainPhrase(content) === plainPhrase(greeting);

/** The holder's daily report, once a day while the collar is on. */
export function report(state: GagState, now: number): { state: GagState; text: string; } | null {
    const { collar, reportedAt, reportBase, collarUntil, log, lock } = state;
    if (!collar || reportedAt === undefined || now - reportedAt < REPORT_MS) return null;
    const base = reportBase ?? { messages: log.messages, penalties: log.penalties };
    const text = [
        `[Voicebox] Daily report: ${log.messages - base.messages} messages gagged, ${log.penalties - base.penalties} penalties.`,
        lock?.strikes ? `Strikes now: ${lock.strikes}.` : "",
        collarUntil ? `Your collar falls off <t:${Math.round(collarUntil / 1000)}:R>.` : ""
    ].filter(Boolean).join(" ");
    return { state: { ...state, reportedAt: now, reportBase: { messages: log.messages, penalties: log.penalties } }, text };
}
