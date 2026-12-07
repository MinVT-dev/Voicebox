/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Counting, lines, the daily draw and the summary a lock leaves behind.

import { changeRestraints } from "./binding";
import { parseCommand } from "./commands";
import { addEvent } from "./lock";
import { land, PUNISHMENT_LABELS } from "./penalties";
import { formatDuration } from "./text";
import { DEFAULT_DECK, DRAW_CARDS, DRAW_HOUR, GagState, HOUR, Lock, Place, Punishment, RESTRAINT_NAMES } from "./types";

/** The count going on in this chat: the DM of whoever asked for it. */
export function countingHere(state: GagState, place: Place, now: number): GagState["counting"] {
    const { counting } = state;
    return counting && now < counting.until && place.dmWith === counting.by ? counting : undefined;
}

/** Whether this message is the number a count is waiting for, so it goes out as typed. */
export function nextNumber(state: GagState, place: Place, content: string, now: number): boolean {
    const counting = countingHere(state, place, now);
    return !!counting && content.trim() === String(counting.next);
}

/** Moves a count along, or back to the start. Null when the message has nothing to do with it. */
export function counted(state: GagState, place: Place, content: string, now: number): { state: GagState; summary: string; } | null {
    const counting = countingHere(state, place, now);
    if (!counting || parseCommand(content)?.ok) return null;
    if (content.trim() !== String(counting.next))
        return { state: { ...state, counting: { ...counting, next: 1 } }, summary: counting.next > 1 ? "Counting: start again from 1." : "" };
    if (counting.next < counting.to) return { state: { ...state, counting: { ...counting, next: counting.next + 1 } }, summary: "" };
    const summary = `Counted to ${counting.to}.`;
    return { state: addEvent({ ...state, counting: undefined }, summary, now), summary };
}

/** One line typed in the panel. A wrong one starts the round again. */
export function writeLine(state: GagState, typed: string, now: number): { state: GagState; summary: string; } {
    const { penance } = state;
    if (!penance) return { state, summary: "You don't owe any lines." };
    if (typed.trim() !== penance.line)
        return { state: { ...state, penance: { ...penance, left: penance.total } }, summary: "That line was wrong. Start again." };
    if (penance.left > 1) return { state: { ...state, penance: { ...penance, left: penance.left - 1 } }, summary: "" };
    const summary = `Wrote all ${penance.total} lines.`;
    return { state: addEvent({ ...state, penance: undefined }, summary, now), summary };
}

/** The draw's own day starts at DRAW_HOUR, so the small hours belong to the day before. */
function drawDay(now: number) {
    const start = new Date(now - DRAW_HOUR * HOUR);
    const next = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1, DRAW_HOUR);
    return { day: start.toDateString(), until: next.getTime() };
}

function deal(state: GagState, now: number, until: number, rng: () => number): { state: GagState; cards: Punishment[]; } {
    const deck: Punishment[] = [...state.deck?.length ? state.deck : DEFAULT_DECK];
    const cards: Punishment[] = [];
    while (deck.length && cards.length < DRAW_CARDS) cards.push(...deck.splice(Math.floor(rng() * deck.length), 1));
    // "binding", so forgiving penalties leaves the day's cards alone
    return { state: cards.reduce((next, card) => land(next, card, until, now, rng, next.collar, "binding"), state), cards };
}

/** Ends what has run out and deals the day's cards. The same state comes back when nothing is due. */
export function tickDrills(state: GagState, now: number, rng: () => number): { state: GagState; notices: string[]; } {
    let next = state;
    const notices: string[] = [];
    for (const key of ["counting", "penance", "allowance", "draw"] as const) {
        const running = next[key];
        if (running && now >= running.until) next = { ...next, [key]: undefined };
    }

    const { box } = next;
    if (box && now >= box.at) {
        const opened = changeRestraints(next, box.restraints.map(key => [key, true]), now);
        const summary = box.mystery ? `Your ${box.mystery} box opened: ${box.restraints.map(key => RESTRAINT_NAMES[key]).join(", ")}.` : "Your mystery box opened.";
        next = addEvent({ ...opened.state, box: undefined }, summary, now);
        notices.push(summary);
    }

    const pool = next.titlePool;
    const { day: today } = drawDay(now);
    if (pool?.length && next.dayTitle?.day !== today) {
        const title = pool[Math.floor(rng() * pool.length)];
        next = { ...next, dayTitle: { day: today, title } };
        notices.push(`Today's title: ${title}.`);
    } else if (!pool?.length && next.dayTitle) next = { ...next, dayTitle: undefined };

    const { draw } = next;
    if (draw) {
        const { day, until } = drawDay(now);
        if (draw.drawnOn !== day) {
            const dealt = deal(next, now, Math.min(until, draw.until), rng);
            const summary = `Today's draw: ${dealt.cards.map(card => PUNISHMENT_LABELS[card]).join(", ")}.`;
            next = addEvent({ ...dealt.state, draw: { ...draw, drawnOn: day } }, summary, now);
            notices.push(summary);
        }
    }
    return { state: next, notices };
}

/**
 * Fills the obedience ring with time spent without a strike. Full, it pays out and starts again.
 * mayAdjust: whether whoever set it may still take time off.
 */
export function tickObedience(state: GagState, activeMs: number, now: number, mayAdjust = false): { state: GagState; notice?: string; } {
    const { obedience, lock } = state;
    if (!obedience || !state.collar || activeMs <= 0) return { state };
    const doneMs = obedience.doneMs + activeMs;
    if (doneMs < obedience.goalMs) return { state: { ...state, obedience: { ...obedience, doneMs } } };

    // time off never ends a lock by itself, and a lock under two keys keeps all of it
    const left = lock?.remainingMs ?? null;
    const takes = mayAdjust && !lock?.twoKeys ? obedience.offMs ?? 0 : 0;
    const remainingMs = left === null || !takes ? left : Math.max(Math.min(left, 1000), left - takes);
    const notice = [
        "Your obedience ring is full.",
        left !== null && remainingMs !== left ? `${formatDuration(left - remainingMs!)} off your lock.` : "",
        obedience.text ?? ""
    ].filter(Boolean).join(" ");
    // full rings are what finer collars are earned with
    const next = { ...state, ringsFilled: (state.ringsFilled ?? 0) + 1, obedience: { ...obedience, doneMs: 0 }, lock: lock && { ...lock, remainingMs } };
    return { state: addEvent(next, "The obedience ring filled.", now), notice };
}

/**
 * A dare is lost by a strike or by the gag coming off, and won by lasting its time.
 * mayAdjust: whether whoever set it may still take time off.
 */
export function tickDare(state: GagState, now: number, mayAdjust = false): { state: GagState; notice?: string; } {
    const { dare, lock } = state;
    if (!dare) return { state };
    const over = (next: GagState, notice: string) => ({ state: addEvent({ ...next, dare: undefined }, notice, now), notice });
    const gagged = !!lock || state.soft.some(g => !g.expiresAt || g.expiresAt > now);
    if (!gagged) return over(state, "Dare lost: the gag came off.");
    if ((lock?.strikes ?? 0) > dare.strikes) return over(state, "Dare lost: you got a strike.");
    if (now < dare.until) return { state };

    // like the ring's time off, it never ends a lock by itself, and two keys keep all of it
    const left = lock?.remainingMs ?? null;
    const takes = mayAdjust && !lock?.twoKeys ? dare.offMs ?? 0 : 0;
    const remainingMs = left === null || !takes ? left : Math.max(Math.min(left, 1000), left - takes);
    const off = left !== null && remainingMs !== left ? ` ${formatDuration(left - remainingMs!)} off your lock.` : "";
    return over({ ...state, lock: lock && { ...lock, remainingMs } }, `Dare won.${off}`);
}

/** What a lock came to, for when it ends. */
export function wrapUp(lock: Lock, endedBy: string, now: number): string {
    return [
        `Your lock ended (${endedBy}) after ${formatDuration(now - lock.startedAt)}:`,
        `${lock.strikes} strike${lock.strikes === 1 ? "" : "s"},`,
        `${formatDuration(lock.penaltyMs)} of penalty time added,`,
        `${lock.messages ?? 0} messages sent.`
    ].join(" ");
}
