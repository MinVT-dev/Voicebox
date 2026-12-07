/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Punishments for rudeness and for chance: the sass jar, the tax, the dice, curses and dares.
// Everything here works under a collar with no lock, and ends by itself.

import { bar } from "./format";
import { addEffect, DAYS_TOKEN, land, parseLadder, PUNISHMENT_LABELS, wornEffect } from "./penalties";
import { formatDuration } from "./text";
import { isRunningToy } from "./toys";
import {
    Conduct, CONDUCT_MS, CURSE_DEFAULT_MS, CURSE_MAX_MS, DAY, Effect, GagState, LastChaos, MINUTE, Punishment, REROLL_WINDOW_MS, RESTRAINT_NAMES, Sass,
    SASS_FULL_MS, Wager
} from "./types";

/** what the dice can pick from, by how heavy it is. Never a toy and never a drill */
export const CHAOS_CLASSES = {
    light: ["whisper", "spoiler", "tighten", "slow", "wordlimit", "nopings", "eyesdown", "petspeak", "nameshuffle", "noreactions", "cursor", "bell", "hush", "cooldown"],
    medium: ["earmuffs", "mitts", "blinkers", "voice", "vocabulary", "blindtype", "slowwalk", "latehearing", "muffled", "spotlight", "gloves", "shrink", "hood", "notyping", "mayi", "spoken", "thinkfirst"],
    heavy: ["sack", "blindfold", "armbinder", "straitjacket", "corner", "isolation", "lights", "sealed", "callban", "heavycuffs", "hobble", "narrow", "faceless", "muzzledmic", "blinders"]
} as const satisfies Record<string, readonly Punishment[]>;
type ChaosClass = keyof typeof CHAOS_CLASSES;
const CLASS_ORDER: ChaosClass[] = ["light", "medium", "heavy"];

/** how likely each class is, by severity 1 to 5 */
const WEIGHTS: Record<number, [number, number, number]> = { 1: [1, 0, 0], 2: [3, 1, 0], 3: [2, 2, 1], 4: [1, 2, 2], 5: [0, 1, 2] };
/** how many effects, and the minutes each lasts at least and at most */
const COUNTS = [1, 1, 2, 2, 3];
const MINUTES = [[5, 10], [10, 20], [20, 35], [30, 50], [40, 60]];

export const DARES = [
    "Stand on one leg for a full minute",
    "Hold your arms above your head for thirty seconds",
    "Say sorry out loud, three times, to an empty room",
    "Sit perfectly still for two minutes without touching your phone",
    "Walk across the room like a very polite cat",
    "Count backwards from fifty out loud, slowly"
];

const day = (now: number) => Math.floor(now / DAY);
const pick = <T,>(list: readonly T[], rng: () => number) => list[Math.min(list.length - 1, Math.floor(rng() * list.length))];

export interface Roll { punishment: Punishment; ms: number; }

/** One roll of the dice: distinct punishments, each with its own time. */
export function rollChaos(severity: number, rng: () => number): Roll[] {
    const level = Math.min(5, Math.max(1, Math.round(severity)));
    const weights = WEIGHTS[level];
    const [low, high] = MINUTES[level - 1];
    const rolls: Roll[] = [];
    const left = (from: ChaosClass): readonly Punishment[] => CHAOS_CLASSES[from].filter(p => !rolls.some(r => r.punishment === p));
    for (let i = 0; i < COUNTS[level - 1]; i++) {
        const total = weights.reduce((a, b) => a + b, 0);
        let want = rng() * total;
        const chosen = CLASS_ORDER.find((_, at) => (want -= weights[at]) < 0) ?? "light";
        // a class that ran dry gives way to the next
        const pool = [chosen, ...CLASS_ORDER].map(left).find(list => list.length) ?? CHAOS_CLASSES.light;
        rolls.push({ punishment: pick(pool, rng), ms: Math.round(low + rng() * (high - low)) * MINUTE });
    }
    return rolls;
}

const describe = (rolls: Roll[]) => rolls.map(r => `${PUNISHMENT_LABELS[r.punishment]} for ${formatDuration(r.ms)}`).join(" and ");

/** The dice: puts the roll on and remembers it for one re-roll. */
export function chaos(state: GagState, severity: number, now: number, rng: () => number, by: string): { state: GagState; reply: string; } {
    const level = Math.min(5, Math.max(1, Math.round(severity)));
    const rolls = rollChaos(level, rng);
    let next = state;
    const effects: Effect[] = [];
    for (const roll of rolls) {
        const effect = wornEffect(roll.punishment, now + roll.ms, rng);
        if (!effect) continue;
        next = addEffect(next, effect);
        effects.push(effect);
    }
    const lastChaos: LastChaos = { at: now, severity: level, by, effects };
    return { state: { ...next, lastChaos }, reply: `The dice say (severity ${level}): ${describe(rolls)}.` };
}

const same = (a: Effect, b: Effect) => JSON.stringify(a) === JSON.stringify(b);

/** takes these exact effects off, wherever they sit */
function dropEffects(state: GagState, gone: Effect[]): GagState {
    const without = (list: Effect[]) => {
        const kept = [...list];
        for (const effect of gone) {
            const at = kept.findIndex(e => same(e, effect));
            if (at !== -1) kept.splice(at, 1);
        }
        return kept;
    };
    return { ...state, timed: without(state.timed ?? []), ...state.lock ? { lock: { ...state.lock, effects: without(state.lock.effects) } } : {} };
}

/** Swaps the last roll for a new one of the same weight: once a day, soon after. */
export function reroll(state: GagState, now: number, rng: () => number): { state: GagState; reply: string; refused?: boolean; } {
    const last = state.lastChaos;
    if (!last) return { state, reply: "There's no roll to swap.", refused: true };
    if (now - last.at > REROLL_WINDOW_MS) return { state, reply: `A roll can only be swapped within ${formatDuration(REROLL_WINDOW_MS)}.`, refused: true };
    if (state.rerollDay === day(now)) return { state, reply: "You've used today's re-roll.", refused: true };
    const rolled = chaos(dropEffects(state, last.effects), last.severity, now, rng, last.by);
    return { state: { ...rolled.state, rerollDay: day(now) }, reply: rolled.reply };
}

// ---- the sass jar and the tax ----

/** the jar with what has drained out of it by now */
export function drainSass(sass: Sass, now: number): Sass {
    const units = Math.floor((now - sass.at) / sass.drainMs);
    if (units <= 0 || sass.fill === 0) return sass;
    const fill = Math.max(0, sass.fill - units);
    return { ...sass, fill, at: fill === 0 ? now : sass.at + units * sass.drainMs };
}

export const sassBar = (sass: Sass) => bar(Math.min(sass.fill, sass.every), sass.every);

/** Adds the tax to the collar: never past the collar's own limit, nor the day's cap. */
export function chargeTax(state: GagState, now: number, limitEnd: number): { state: GagState; added: number; why?: string; } {
    const { tax, collar, collarUntil } = state;
    if (!tax || !collar || collarUntil === undefined) return { state, added: 0 };
    const today = day(now);
    const taken = tax.day === today ? tax.taken ?? 0 : 0;
    const room = limitEnd - collarUntil;
    const dayLeft = tax.capMs === undefined ? Infinity : tax.capMs - taken;
    const added = Math.max(0, Math.min(tax.ms, room, dayLeft));
    const why = added ? undefined : dayLeft <= 0 ? "no more today" : "no more time fits on the collar";
    return { state: { ...state, collarUntil: collarUntil + added, tax: { ...tax, day: today, taken: taken + added } }, added, why };
}

// ---- conduct strikes ----

/** what a strike brings on this number: that rung exactly, or past the top rung the top one again */
export function ladderFor(ladder: string, strikes: number): Punishment[] {
    const { tiers } = parseLadder(ladder, true);
    const top = tiers[tiers.length - 1];
    if (!top) return [];
    return strikes > top[0] ? top[1] : tiers.filter(([at]) => at === strikes).flatMap(([, list]) => list);
}

/** the strikes with what has faded by now: one per fadeMs of quiet since the last. The same object when nothing has. */
export function fadeConduct(conduct: Conduct, now: number): Conduct {
    const units = Math.floor((now - conduct.lastAt) / conduct.fadeMs);
    if (units <= 0 || conduct.strikes === 0) return conduct;
    const strikes = Math.max(0, conduct.strikes - units);
    return { ...conduct, strikes, lastAt: strikes === 0 ? now : conduct.lastAt + units * conduct.fadeMs };
}

/** A strike: counted, and whatever the ladder brings on that number lands, with or without a lock. */
export function strike(state: GagState, now: number, rng: () => number, by: string, mayToys = false, mayCollar = false, limitEnd = Infinity): { state: GagState; reply: string; refused?: boolean; } {
    const { conduct } = state;
    if (!conduct) return { state, reply: "Set a ladder first, like !conduct 1: whisper; 3: corner.", refused: true };
    const strikes = fadeConduct(conduct, now).strikes + 1;
    let next: GagState = { ...state, conduct: { ...conduct, strikes, lastAt: now } };
    // a toy on the ladder is the holder's choice, but it only starts for somebody who holds Toys
    const rung = ladderFor(conduct.ladder, strikes);
    const brought = rung.filter(punishment => !DAYS_TOKEN.test(punishment) && (mayToys || !isRunningToy(punishment)));
    for (const punishment of brought) next = land(next, punishment, now + CONDUCT_MS, now, rng, by);
    // days on the collar: only the collar's holder may ask for them, only on a collar that is on, and never past the collar's own limit
    const days = rung.reduce((sum, p) => sum + Number(DAYS_TOKEN.exec(p)?.[1] ?? 0), 0);
    let gained = "";
    if (days) {
        if (!mayCollar || !next.collar || next.collarUntil === undefined) gained = " The collar's days stayed as they were.";
        else {
            const added = Math.max(0, Math.min(days * DAY, limitEnd - next.collarUntil));
            next = { ...next, collarUntil: next.collarUntil + added };
            gained = added ? ` The collar gained ${formatDuration(added)}.` : " The collar couldn't take more days.";
        }
    }
    // what lands is plain on their screen; the holder's own list is never repeated
    return { state: next, reply: `Strike ${strikes}.${brought.length ? ` ${brought.length} punishment${brought.length === 1 ? "" : "s"} landed.` : ""}${gained}` };
}

/** A good mark: one strike back, and one unit out of the jar. */
export function goodMark(state: GagState, now: number, mine: (by: string) => boolean = () => true): { state: GagState; reply: string; refused?: boolean; } {
    // only what the giver set up themselves, or what is theirs as the collar's holder, is theirs to take back
    const conduct = state.conduct && mine(state.conduct.by) ? state.conduct : undefined;
    const sass = state.sass && mine(state.sass.by) ? state.sass : undefined;
    if (!conduct && !sass?.fill) return { state, reply: state.conduct || state.sass ? "Only whoever set that up, or the collar's holder, gives good marks." : "There's nothing to take back.", refused: true };
    const strikes = conduct ? Math.max(0, fadeConduct(conduct, now).strikes - 1) : 0;
    const next: GagState = {
        ...state,
        ...conduct ? { conduct: { ...conduct, strikes, lastAt: now } } : {},
        ...sass ? { sass: { ...drainSass(sass, now), fill: Math.max(0, drainSass(sass, now).fill - 1) } } : {}
    };
    return { state: next, reply: conduct ? `A good mark. ${strikes} strike${strikes === 1 ? "" : "s"} left.` : "A good mark." };
}

/** One rude strike: it fills the jar, and the tax is charged. */
export function rude(state: GagState, now: number, rng: () => number, by: string, limitEnd: number, mayToys = false): { state: GagState; reply: string; } {
    let next = state;
    const parts: string[] = [];
    const { sass } = state;
    if (sass) {
        const live = sass.fill === 0 ? { ...sass, at: now } : drainSass(sass, now);
        const fill = live.fill + 1;
        if (fill < live.every) {
            next = { ...next, sass: { ...live, fill, at: now } };
            parts.push(`Jar ${sassBar({ ...live, fill })}.`);
        } else {
            next = { ...next, sass: { ...live, fill: 0, at: now } };
            if (live.full === "chaos") {
                const rolled = chaos(next, 3, now, rng, by);
                next = rolled.state;
                parts.push(`The jar is full. ${rolled.reply}`);
            } else {
                next = land(next, live.full, now + SASS_FULL_MS, now, rng, by);
                parts.push(`The jar is full: ${PUNISHMENT_LABELS[live.full]} for ${formatDuration(SASS_FULL_MS)}.`);
            }
        }
    }
    if (state.tax) {
        const charged = chargeTax(next, now, limitEnd);
        next = charged.state;
        parts.push(charged.added ? `Tax: +${formatDuration(charged.added)} on the collar.` : `Tax: ${charged.why ?? "nothing to add"}.`);
    }
    // with a ladder set, being rude is a strike too
    if (state.conduct) {
        const struck = strike(next, now, rng, by, mayToys);
        next = struck.state;
        parts.push(struck.reply);
    }
    return { state: next, reply: parts.join(" ") };
}

// ---- curses ----

const gap = (rng: () => number) => 3 * MINUTE + Math.round(rng() * 3) * MINUTE;

export const startCurse = (state: GagState, ms: number | undefined, now: number, rng: () => number, by: string): GagState =>
    ({ ...state, curse: { until: now + Math.min(CURSE_MAX_MS, ms ?? CURSE_DEFAULT_MS), by, next: now + gap(rng) } });

// ---- dares ----

const effectsOf = (state: GagState) => [...state.timed ?? [], ...state.lock?.effects ?? []];

export function effectLabel(effect: Effect): string {
    switch (effect.type) {
        case "restraint": return RESTRAINT_NAMES[effect.restraint];
        case "corner": return "corner time";
        case "layer": return "an extra gag";
        case "intensity": return "a tighter gag";
        case "rule": return effect.rule === "slow" ? "slow mode" : "a word limit";
        case "block": return "no attachments";
        default: return "the punishment";
    }
}

/** the punishments a dare could halve: the ones handed out as punishments, with time left to spare */
const dareable = (effect: Effect, now: number) =>
    effect.source === "penalty" && effect.until - now >= 2 * MINUTE && !["speak", "pin", "kneel"].includes(effect.type);

/** Takes a dare: the longest running punishment is halved now, and comes back whole if the dare isn't reported in time. */
export function takeDare(state: GagState, now: number, rng: () => number): { state: GagState; reply: string; notice?: string; refused?: boolean; } {
    const { dares } = state;
    if (!dares) return { state, reply: "Nobody has offered you dares.", refused: true };
    if (state.wager) return { state, reply: "You're already on a dare.", refused: true };
    const target = effectsOf(state).filter(e => dareable(e, now)).sort((a, b) => b.until - a.until)[0];
    if (!target) return { state, reply: "Nothing running is long enough to take a dare for.", refused: true };

    const ms = target.until - now;
    const halved: Effect = { ...target, until: now + Math.ceil(ms / 2) };
    const swap = (list: Effect[]) => list.map(e => e === target ? halved : e);
    const text = pick(dares.texts.length ? dares.texts : DARES, rng);
    const wager: Wager = { text, endsAt: target.until, effect: halved, ms };
    const next: GagState = { ...state, timed: swap(state.timed ?? []), ...state.lock ? { lock: { ...state.lock, effects: swap(state.lock.effects) } } : {}, wager };
    return {
        state: next, notice: text,
        reply: `Dare taken: ${effectLabel(target)} is halved to ${formatDuration(halved.until - now)}. Your dare is on your screen. Report !dared within ${formatDuration(ms)}, or it comes back at full length.`
    };
}

export function reportDare(state: GagState, now: number): { state: GagState; reply: string; refused?: boolean; } {
    const { wager } = state;
    if (!wager) return { state, reply: "You haven't taken a dare.", refused: true };
    if (now >= wager.endsAt) return { state, reply: "Too late: the punishment is back.", refused: true };
    return { state: { ...state, wager: undefined }, reply: "Dare done. Half the punishment is forgiven for good." };
}

// ---- time passing ----

/** Returns the state it was given when nothing changed. */
export function tickConduct(state: GagState, now: number, rng: () => number): { state: GagState; events: string[]; } {
    const events: string[] = [];
    let next = state;

    if (next.sass) {
        const drained = drainSass(next.sass, now);
        if (drained !== next.sass) next = { ...next, sass: drained };
    }
    if (next.conduct) {
        const faded = fadeConduct(next.conduct, now);
        if (faded !== next.conduct) next = { ...next, conduct: faded };
    }

    const { curse } = next;
    if (curse) {
        if (now >= curse.until) {
            next = { ...next, curse: undefined };
            events.push("The curse lifts.");
        } else if (now >= curse.next) {
            const wait = gap(rng);
            const punishment = pick([...CHAOS_CLASSES.light, ...CHAOS_CLASSES.medium], rng);
            const effect = wornEffect(punishment, Math.min(curse.until, now + wait), rng);
            next = { ...next, curse: { ...curse, next: now + wait } };
            if (effect) next = addEffect(next, effect);
            events.push(`The curse stirs: ${PUNISHMENT_LABELS[punishment]}.`);
        }
    }

    const { wager } = next;
    if (wager && now < wager.effect.until && !effectsOf(next).some(e => same(e, wager.effect))) {
        // somebody forgave the punishment while the dare ran: there is nothing left to bring back
        next = { ...next, wager: undefined };
    } else if (wager && now >= wager.endsAt) {
        next = addEffect({ ...next, wager: undefined }, { ...wager.effect, from: undefined, until: now + wager.ms });
        events.push(`Dare lost: ${effectLabel(wager.effect)} is back at full length.`);
    }
    return { state: next, events };
}
