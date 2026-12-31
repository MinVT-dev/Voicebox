/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { effectiveRestraints, randomGags } from "./events";
import { fxOn } from "./fx";
import { fitted, strikeKindOf,struck } from "./fxAct";
import { addEvent, adjustTime, Result } from "./lock";
import { formatDuration } from "./text";
import { dropPenaltyToys, isRunningToy, startToy } from "./toys";
import {
    CORNER_MAX_MS, COUNT_DEFAULT, DRILL_MS, Effect, GagState, JAR_MS, JAR_RESTRAINTS, LINES_DEFAULT, MAX_INTENSITY, MINUTE, OVERTIME_MS,
    Penalties, PenaltyKind, Punishment, PUNISHMENTS, RunningToyName, WORD_POOL
} from "./types";

/** a toy the penalty jar sets off runs this long, at this strength */
const JAR_TOY = { ms: 2 * MINUTE, strength: 3 };
/** "random" never picks a toy: those are only ever chosen by name */
const RANDOM_PUNISHMENTS = PUNISHMENTS.filter(p => !isRunningToy(p));

const MINUTES: Record<Exclude<PenaltyKind, "keyholder">, keyof Penalties> = {
    ungag: "ungagMin",
    otherDevice: "otherDeviceMin",
    switchOff: "switchOffMin",
    forbidden: "forbiddenMin",
    blocked: "blockedMin",
    rule: "ruleMin",
    unmute: "unmuteMin",
    confinement: "confinementMin",
    // a missed call, or a message pulled back, is priced like any other broken rule
    attention: "ruleMin",
    pullback: "ruleMin",
    mystery: "ruleMin"
};

export const PENALTY_LABELS: Record<PenaltyKind, string> = {
    ungag: "trying to ungag",
    otherDevice: "another device",
    switchOff: "switching off",
    forbidden: "a forbidden word",
    blocked: "something blocked",
    rule: "breaking a rule",
    unmute: "unmuting",
    confinement: "leaving confinement",
    attention: "missing a call",
    pullback: "pulling a message back",
    mystery: "breaking the mystery rule",
    keyholder: "your keyholder"
};

export const PUNISHMENT_LABELS: Record<Punishment, string> = {
    tighten: "a tighter gag",
    layer: "an extra gag",
    whisper: "whispering",
    spoiler: "spoiler wrapping",
    blindfold: "a blindfold",
    earmuffs: "earmuffs",
    voice: "a voice gag",
    deafen: "deafening",
    mitts: "mitts",
    cuffs: "cuffs",
    sealed: "sealed lips",
    corset: "a corset",
    meek: "meekness",
    blankface: "a poker face",
    blinkers: "blinkers",
    hood: "a hood",
    choker: "a tighter choker",
    blinders: "blinders",
    spreader: "a spreader bar",
    chastity: "a chastity belt",
    bark: "a bark collar",
    hush: "voice permission",
    corner: "corner time",
    silenced: "silence",
    mayi: "asking permission to speak",
    spoken: "speaking only when spoken to",
    phrasebook: "a phrasebook",
    review: "speech review",
    nopings: "no pings",
    shrink: "a shrinking choker",
    straitjacket: "a straitjacket",
    armbinder: "an armbinder",
    callban: "a call ban",
    hobble: "a hobble",
    lights: "lights out",
    shortsight: "short sight",
    eyesdown: "eyes down",
    shackles: "shackles",
    petspeak: "pet speech",
    waxseal: "a wax seal",
    blindtype: "blind typing",
    heavycuffs: "heavy cuffs",
    isolation: "isolation",
    latehearing: "late hearing",
    cooldown: "cool-down lips",
    bell: "a collar bell",
    letterban: "a banned letter",
    vocabulary: "a shrinking vocabulary",
    notyping: "hidden typing",
    nosearch: "no searching",
    muffled: "muffled ears",
    ptt: "a push-to-talk lock",
    talkbudget: "a talk budget",
    nocamera: "no camera",
    strikemuffle: "a strike muffle",
    thinkfirst: "thinking first",
    noretype: "no retyping",
    muzzledmic: "a muzzled mic",
    soundonly: "a soundboard voice",
    faceless: "faceless crowds",
    narrow: "a narrow world",
    covered: "covered pictures",
    peephole: "a peephole",
    nameshuffle: "shuffled names",
    noreactions: "hidden reactions",
    heldbottom: "being held at the bottom",
    slowwalk: "a slow walk",
    spotlight: "a spotlight",
    gloves: "gloves",
    quietworld: "their sounds only",
    cursor: "a paw cursor",
    answerpull: "answering pulls",
    stayput: "staying put",
    sack: "a sack",
    slow: "slow mode",
    wordlimit: "a word limit",
    nomedia: "no attachments, GIFs, stickers or links",
    count: "counting",
    lines: "lines to write",
    wand: "the wand",
    feather: "the feather",
    paddle: "the paddle",
    icecube: "the ice cube",
    candle: "the candle"
};

/** punishments that are something to do, rather than something to wear for a while */
type Drill = "count" | "lines";

/** Starts a count in a keyholder's DM. */
export const startCount = (state: GagState, by: string, to: number, now: number): GagState =>
    ({ ...state, counting: { to, next: 1, by, until: now + DRILL_MS } });

/** Sets lines to be written in the panel. */
export const startLines = (state: GagState, line: string, count: number, by: string, now: number): GagState =>
    ({ ...state, penance: { line, total: count, left: count, by, until: now + DRILL_MS } });

/** Lines as a punishment: whoever still owes some gets these on top, so a short set never replaces a long one. */
const moreLines = (state: GagState, by: string, now: number): GagState => {
    const owed = state.penance;
    const { line, count } = LINES_DEFAULT;
    return owed && now < owed.until ? { ...state, penance: { ...owed, total: owed.total + count, left: owed.left + count } } : startLines(state, line, count, by, now);
};

/** A shrinking vocabulary takes the next word nobody has taken yet. */
export function loseWord(state: GagState): GagState {
    const lost = state.lostWords ?? [];
    const next = (state.wordPool?.length ? state.wordPool : WORD_POOL).find(word => !lost.includes(word));
    return next ? { ...state, lostWords: [...lost, next] } : state;
}

/** Who a count would be for: the collar's holder, or whoever else is behind this. */
function drill(state: GagState, punishment: Drill, now: number, by: string | undefined): GagState {
    if (punishment === "lines") return moreLines(state, by ?? "", now);
    return by ? startCount(state, by, COUNT_DEFAULT, now) : state;
}

const isDrill = (punishment: Punishment): punishment is Drill => punishment === "count" || punishment === "lines";

/** punishments that are worn, held or blocked for a while: neither a drill nor a toy */
type Worn = Exclude<Punishment, Drill | RunningToyName>;
const isWorn = (punishment: Punishment): punishment is Worn => !isDrill(punishment) && !isRunningToy(punishment);

const penaltyToy = (state: GagState, name: RunningToyName, ms: number, by: string | undefined, now: number): GagState =>
    startToy(state, { name, ms, by: by ?? "", source: "punishment" }, now) ?? state;

function makeEffect(punishment: Worn, until: number, rng: () => number, source: Effect["source"] = "penalty"): Effect {
    const base = { until, source };
    switch (punishment) {
        case "tighten": return { ...base, type: "intensity", amount: 1 };
        case "layer": return { ...base, type: "layer", layer: randomGags(1, rng)[0] };
        case "whisper":
        case "spoiler": return { ...base, type: "layer", layer: punishment };
        case "slow":
        case "wordlimit": return { ...base, type: "rule", rule: punishment };
        case "nomedia": return { ...base, type: "block" };
        case "corner": return { ...base, type: "corner" };
        default: return { ...base, type: "restraint", restraint: punishment };
    }
}

/** Extra gags, tightening and chokers pile up side by side; anything on-or-off gets longer instead. */
function stack(effects: Effect[], added: Effect, now: number): Effect[] {
    // however often it lands, the corner never reaches further than its maximum from now
    const capped = (e: Effect) => e.type === "corner" ? { ...e, until: Math.min(e.until, now + CORNER_MAX_MS) } : e;
    const same = effects.findIndex(e => e.until > now && e.source === "penalty" && (
        // each choker is a level of its own
        (e.type === "restraint" && added.type === "restraint" && e.restraint === added.restraint && e.restraint !== "choker")
        || (e.type === "rule" && added.type === "rule" && e.rule === added.rule)
        || (e.type === "block" && added.type === "block")
        || (e.type === "corner" && added.type === "corner")
        || (e.type === "layer" && added.type === "layer" && e.layer === added.layer)));
    if (same === -1) return [...effects, capped(added)];
    return effects.map((e, i) => i === same ? capped({ ...e, until: e.until + (added.until - now) }) : e);
}

/** The effect a worn punishment makes, or nothing for a drill or a toy, which are no effect at all. */
export const wornEffect = (punishment: Punishment, until: number, rng: () => number, source: Effect["source"] = "penalty"): Effect | null =>
    isWorn(punishment) ? makeEffect(punishment, until, rng, source) : null;

/** Puts an effect on as it is, beside any like it: on the lock if there is one, otherwise by itself. */
export const addEffect = (state: GagState, effect: Effect): GagState => state.lock
    ? { ...state, lock: { ...state.lock, effects: [...state.lock.effects, effect] } }
    : { ...state, timed: [...state.timed ?? [], effect] };

/** Puts one punishment on without a strike: on the lock if there is one, otherwise by itself. */
export function land(state: GagState, punishment: Punishment, until: number, now: number, rng: () => number, by?: string, source: Effect["source"] = "penalty"): GagState {
    if (isDrill(punishment)) return drill(state, punishment, now, by);
    if (isRunningToy(punishment)) return penaltyToy(state, punishment, until - now, by, now);
    const effect = makeEffect(punishment, until, rng, source);
    return state.lock
        ? { ...state, lock: { ...state.lock, effects: stack(state.lock.effects, effect, now) } }
        : { ...state, timed: stack(state.timed ?? [], effect, now) };
}

/** a rung that adds days to the collar: "days2" */
export const DAYS_TOKEN = /^days(\d{1,3})$/;

/** "1: tighten; 3: blindfold, slow" means those land on that strike. With days on, "5: days2" adds two days to the collar (a holder's conduct ladder only). */
export function parseLadder(text: string, withDays = false) {
    const tiers: [number, Punishment[]][] = [];
    const errors: string[] = [];
    for (const entry of text.split(/[;\n]/).map(e => e.trim()).filter(Boolean)) {
        const match = /^(\d+)\s*:\s*(.+)$/.exec(entry);
        const names = match?.[2].toLowerCase().split(/[\s,+]+/).filter(Boolean) ?? [];
        if (match && Number(match[1]) > 0 && names.length && names.every(n => (PUNISHMENTS as readonly string[]).includes(n) || (withDays && DAYS_TOKEN.test(n))))
            tiers.push([Number(match[1]), names as Punishment[]]);
        else errors.push(entry);
    }
    return { tiers: tiers.sort((a, b) => a[0] - b[0]), errors };
}

/** What the wearer's settings hand out on this strike. */
/** Counts a strike into the jar. A full one lands corner time and gear at once, and starts again. */
function fillJar(state: GagState, now: number): { state: GagState; full: boolean; } {
    const { jar } = state;
    if (!jar) return { state, full: false };
    if (jar.count + 1 < jar.every) return { state: { ...state, jar: { ...jar, count: jar.count + 1 } }, full: false };
    const until = now + JAR_MS;
    const landed: Effect[] = [
        { type: "corner", until, source: "penalty" },
        ...JAR_RESTRAINTS.map((restraint): Effect => ({ type: "restraint", restraint, until, source: "penalty" }))
    ];
    const full: GagState = { ...state, jar: { ...jar, count: 0 }, timed: [...state.timed ?? [], ...landed] };
    const { toyJar } = state;
    const toyed = toyJar && startToy(full, { name: toyJar.name, by: toyJar.by, source: "jar", ...JAR_TOY }, now);
    return { state: toyed || full, full: true };
}

/** The next strikes that bring something, and what. Time added depends on the offence and isn't listed. */
export function strikeForecast(rules: Penalties, strikes: number, count = 10): { strike: number; brings: string; }[] {
    return Array.from({ length: count }, (_, i) => strikes + i + 1).flatMap(strike => {
        const brought = punishmentsFor(rules, strike, () => 0);
        if (!brought.length) return [];
        const brings = rules.effect === "random" ? "a random punishment" : brought.map(p => PUNISHMENT_LABELS[p]).join(" and ");
        return [{ strike, brings }];
    });
}

function punishmentsFor(rules: Penalties, strikes: number, rng: () => number): Punishment[] {
    const { effect } = rules;
    if (!effect || effect === "none") return [];
    const every = Math.max(1, rules.effectEvery ?? 1);

    if (effect === "ladder") {
        const { tiers } = parseLadder(rules.ladder ?? "");
        const top = tiers[tiers.length - 1];
        if (!top) return [];
        // past the last rung, the last rung keeps landing
        if (strikes > top[0]) return (strikes - top[0]) % every === 0 ? top[1] : [];
        return tiers.filter(([at]) => at === strikes).flatMap(([, list]) => list);
    }
    if (strikes % every !== 0) return [];
    return [effect === "random" ? RANDOM_PUNISHMENTS[Math.floor(rng() * RANDOM_PUNISHMENTS.length)] : effect];
}

export interface PenaltyResult {
    state: GagState;
    /** false when this offence has no penalty set up */
    applied: boolean;
    appliedMs: number;
    summary: string;
}

/**
 * Gives a strike. Time is added up to the cap (a lock without a timer only collects strikes and
 * punishments), and the strike number decides what else lands. customMs and chosen are a
 * keyholder's own picks. The lock's own rules start their toys whoever strikes; mayToys is for the ladders and the card of !strikes.
 */
export function addPenalty(state: GagState, kind: PenaltyKind, now: number, rng: () => number = Math.random, customMs?: number, chosen: Punishment[] = [], mayToys = true): PenaltyResult {
    const nothing: PenaltyResult = { state, applied: false, appliedMs: 0, summary: "" };
    if (!state.lock) return nothing;

    const rules = state.lock.penalties;
    const lock = kind === "keyholder" ? state.lock : { ...state.lock, lastOffence: { ...state.lock.lastOffence, [kind]: now } };
    // the same offence again soon after the last is one burst, and a burst is one strike
    const last = state.lock.lastOffence?.[kind];
    if (kind !== "keyholder" && last !== undefined && now - last < (rules.burstSec ?? 0) * 1000)
        return { ...nothing, state: { ...state, lock } };
    // a phone leash pulls the gag tighter, and costs neither time nor a strike
    if (kind === "otherDevice" && rules.phoneLeash) {
        const lengthMs = Math.max(1, rules.effectMin ?? 5) * MINUTE;
        const tightened = lock.effects.filter(e => e.until > now && e.type === "intensity").length;
        const effects = tightened >= MAX_INTENSITY ? lock.effects
            : [...lock.effects, { type: "intensity", amount: 1, until: now + lengthMs, source: "penalty" } as Effect];
        const summary = `Phone leash: your gag tightened for ${formatDuration(lengthMs)}.`;
        return { state: addEvent({ ...state, lock: { ...lock, effects } }, summary, now), applied: true, appliedMs: 0, summary };
    }
    const base = customMs ?? Number(kind === "keyholder" ? 0 : rules[MINUTES[kind]] ?? 0) * MINUTE;
    // a missed call or a message pulled back is a strike even where no time is priced
    if (base <= 0 && kind !== "attention" && kind !== "pullback" && kind !== "mystery") return nothing;

    // under overtime, the lock's last minutes count each strike twice
    const weight = lock.overtime && lock.remainingMs !== null && lock.remainingMs <= OVERTIME_MS ? 2 : 1;
    const count = (lock.counts[kind] ?? 0) + 1;
    const wanted = (rules.escalate && kind !== "keyholder" ? base * count : base) * weight;
    const allowed = Math.max(0, Math.min(wanted, rules.capMin * MINUTE - lock.penaltyMs));
    const adjusted = allowed > 0 ? adjustTime(lock, allowed, now) : null;
    const appliedMs = adjusted?.ok ? Math.max(0, adjusted.value.appliedMs) : 0;

    const strikes = lock.strikes + weight;
    const lengthMs = Math.max(1, rules.effectMin ?? 5) * MINUTE;
    const punishments = [...chosen, ...chosen.length ? [] : fitted(state, kind, now), ...Array.from({ length: weight }, (_, i) => punishmentsFor(rules, lock.strikes + i + 1, rng)).flat()];
    const effects = punishments.filter(isWorn).reduce((all, p) => stack(all, makeEffect(p, now + lengthMs, rng), now), lock.effects);

    const summary = [
        `Strike ${strikes} for ${PENALTY_LABELS[kind]}`,
        appliedMs ? `${formatDuration(appliedMs)} added` : "",
        punishments.length ? `${punishments.map(p => PUNISHMENT_LABELS[p]).join(" and ")} for ${formatDuration(lengthMs)}` : ""
    ].filter(Boolean).join(", ") + ".";

    const next: GagState = {
        ...state,
        lock: {
            ...(adjusted?.ok ? adjusted.value.lock : lock),
            strikes,
            lastStrikeAt: now,
            lastOffence: lock.lastOffence,
            counts: { ...lock.counts, [kind]: count },
            penaltyMs: lock.penaltyMs + appliedMs,
            effects
        },
        log: { ...state.log, penalties: state.log.penalties + 1 },
        // a strike empties the obedience ring
        obedience: state.obedience && { ...state.obedience, doneMs: 0 }
    };
    const by = state.collar ?? (lock.startedBy !== "self" ? lock.startedBy : undefined);
    let after = punishments.filter(isDrill).reduce((all, p) => drill(all, p, now, by), next);
    after = punishments.filter(isRunningToy).reduce((all, p) => penaltyToy(all, p, lengthMs, by, now), after);
    // every strike costs a shrinking vocabulary one word, the one that puts it on included
    if (effectiveRestraints(after, now).vocabulary) after = loseWord(after);
    const counted = struck(after, strikeKindOf(kind), now, rng, by, mayToys);
    after = counted.state;
    let jarred = fillJar(after, now);
    if (weight > 1) {
        const second = fillJar(jarred.state, now);
        jarred = { state: second.state, full: jarred.full || second.full };
    }
    const more = counted.said.length ? `${summary} ${counted.said.join(", ").replace(/^./, c => c.toUpperCase())}.` : summary;
    const doubled = weight > 1 ? `${more} Overtime: it counts double.` : more;
    const told = jarred.full ? `${doubled} The penalty jar is full: corner time and gear.` : doubled;
    return { state: addEvent(jarred.state, told, now), applied: true, appliedMs, summary: told };
}

/** One finished round of lines takes some penalty time back off. Time you started with stays. */
export function workOff(state: GagState, now: number): Result<{ state: GagState; removedMs: number; }> {
    const { lock } = state;
    if (!lock) return { ok: false, reason: "Nothing is locked." };
    if (lock.remainingMs === null || !lock.work.lines) return { ok: false, reason: "This lock has no lines to write." };

    const removedMs = Math.min(lock.work.rewardMs, lock.penaltyMs - lock.workedMs, lock.remainingMs);
    if (removedMs <= 0) return { ok: false, reason: "There's no penalty time left to work off." };

    // where strikes are marked on the collar, a finished round takes one off
    const strikes = fxOn(state, "notches", now) ? Math.max(0, lock.strikes - 1) : lock.strikes;
    const next = { ...state, lock: { ...lock, strikes, remainingMs: lock.remainingMs - removedMs, workedMs: lock.workedMs + removedMs } };
    return { ok: true, value: { state: addEvent(next, `Worked off ${formatDuration(removedMs)}.`, now), removedMs } };
}

/** A keyholder wipes strikes, penalty effects and penalty time. It never ends the lock by itself. */
export function forgive(state: GagState, ms: number | undefined, now: number): Result<{ state: GagState; removedMs: number; }> {
    const { lock } = state;
    if (!lock) return { ok: false, reason: "Nothing is locked." };

    const owed = lock.penaltyMs - lock.workedMs;
    const spare = lock.remainingMs === null ? 0 : Math.max(0, lock.remainingMs - 1000);
    const removedMs = Math.max(0, Math.min(ms ?? owed, owed, spare));
    const next = {
        ...state,
        lock: {
            ...lock,
            remainingMs: lock.remainingMs === null ? null : lock.remainingMs - removedMs,
            workedMs: lock.workedMs + removedMs,
            strikes: 0,
            counts: {},
            effects: lock.effects.filter(e => e.source !== "penalty")
        },
        ...state.fx ? { fx: { ...state.fx, kinds: state.fx.kinds && { ...state.fx.kinds, count: {} }, card: state.fx.card && { ...state.fx.card, stamps: 0 } } } : {}
    };
    return { ok: true, value: { state: addEvent(dropPenaltyToys(next), "Your keyholder forgave you.", now), removedMs } };
}
