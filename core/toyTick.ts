/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// What happens to toys as time passes: ending, the clicker, the tease meter, surprises and marks.

import { activeWindow, parseSchedule } from "./events";
import { land, PUNISHMENT_LABELS } from "./penalties";
import { liveToys, revealedName, startToy, toyLook } from "./toys";
import {
    GagState, MARK_EVERY_MS, MARK_LIMIT, MARK_MS, METER_FULL, MINUTE, RUNNING_TOYS, TOY_PATTERNS, ToySound, WHEEL_PUNISH_MS
} from "./types";

/** Something to tell you, on your own screen. */
export interface ToyEvent { text: string; sound?: ToySound; }

export interface ToyTickContext {
    rng(): number;
    /** your screen is shared: nothing new happens */
    paused?: boolean;
}

/** the meter is written down this often at most, and counts no more than this much at once */
const METER_STEP_MS = 5000;
const METER_CATCH_UP_MS = 15_000;
/** surprises stay gentle and short, and need nothing from you */
const SURPRISE_PATTERNS = TOY_PATTERNS.slice(0, 5);

const wait = (everyMs: number, rng: () => number) => Math.round(everyMs * (0.5 + rng()));

/** Returns the state it was given when nothing changed. */
export function tickToys(state: GagState, now: number, { rng, paused }: ToyTickContext): { state: GagState; events: ToyEvent[]; } {
    const events: ToyEvent[] = [];
    let next = state;

    const toys = next.toys ?? [];
    const ended = toys.filter(t => t.until <= now);

    // counted before anything ends, so a toy's last seconds count too
    const meter = next.toyMeter;
    if (meter && toys.length && (now - meter.at >= METER_STEP_MS || ended.length)) {
        const filled = paused ? 0 : toys.reduce((sum, t) =>
            sum + t.strength * Math.max(0, Math.min(METER_CATCH_UP_MS, Math.min(now, t.until) - Math.max(meter.at, t.from))), 0);
        const fill = meter.fill + filled;
        if (fill < METER_FULL) next = { ...next, toyMeter: { ...meter, fill, at: now } };
        else {
            next = { ...next, toyMeter: { ...meter, fill: 0, at: now } };
            if (meter.full === "stop") {
                // what's running ends; a click or planned surprises are left as they were
                next = { ...next, toys: undefined };
                events.push({ text: "The tease meter is full: every toy stops." });
            } else {
                next = land(next, meter.full, now + WHEEL_PUNISH_MS, now, rng, meter.by || undefined);
                events.push({ text: `The tease meter is full: ${PUNISHMENT_LABELS[meter.full]}.`, sound: "chime" });
            }
        }
    }

    if (ended.length && next.toys) {
        const left = next.toys.filter(t => t.until > now);
        next = { ...next, toys: left.length ? left : undefined };
    }
    for (const toy of ended) {
        if (toy.mystery) events.push({ text: `The mystery toy was the ${revealedName(toy.name)}.`, sound: "chime" });
    }

    if (next.click && now >= next.click.until) {
        next = { ...next, click: undefined, clickStreak: { now: 0, best: next.clickStreak?.best ?? 0 } };
        events.push({ text: "Clicker: too slow. Your streak is back to 0." });
    }

    const surprise = next.toySurprise;
    if (surprise && now >= surprise.next) {
        // due or not usable, the next one is picked afresh, so none pile up
        next = { ...next, toySurprise: { ...surprise, next: now + wait(surprise.everyMs, rng) } };
        const inHours = !surprise.hours || !!activeWindow(parseSchedule(surprise.hours).windows, new Date(now));
        if (next.lock && !paused && inHours && !liveToys(next, now).length) {
            const pick = <T,>(list: readonly T[]) => list[Math.min(list.length - 1, Math.floor(rng() * list.length))];
            const started = startToy(next, {
                name: pick(RUNNING_TOYS), strength: 1 + Math.floor(rng() * 3), pattern: pick(SURPRISE_PATTERNS),
                ms: MINUTE / 2 + Math.round(rng() * 1.5 * MINUTE), by: surprise.by, source: "surprise"
            }, now);
            if (started) {
                next = started;
                events.push({ text: "A surprise toy.", sound: "click" });
            }
        }
    }

    // paddle and candle leave marks, which fade
    let marks = next.toyMarks?.filter(m => now - m.at < MARK_MS) ?? [];
    const faded = marks.length !== (next.toyMarks?.length ?? 0);
    let added = false;
    for (const toy of paused ? [] : liveToys(next, now)) {
        const { mark } = toyLook(toy.name, next.customToys);
        if (!mark || marks.some(m => m.kind === mark && now - m.at < MARK_EVERY_MS)) continue;
        marks = [...marks, { kind: mark, at: now }].slice(-MARK_LIMIT);
        added = true;
    }
    if (added || faded) next = { ...next, toyMarks: marks.length ? marks : undefined };

    return { state: next, events };
}
