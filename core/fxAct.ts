/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// What the effects do: the commands that set them, what a message, a mention, a strike or a fight sets off, and what time
// does to them. Nothing here ever sends a message. Pure.

import { notePut, setRestraint, wornOrder } from "./binding";
import { ladderFor } from "./conduct";
import { effectiveRestraints, holderOnlyCollar, holdsCollar } from "./events";
import { bullets } from "./format";
import {
    clampStrength, Cursed, dots, FITTING, Fx, FX_LIST, FxCommand, FxName, FxOn, fxOn, Hit, isStrong, KIND_OF, LIGHTENS, live, Odds, pathLeft, PLAIN_STRENGTH,
Plan, specOf, stepped, stepsOf, strengthOf, STRIKE_KINDS, StrikeKind, Strong, timeOf
} from "./fx";
import { FxArgs } from "./fxParse";
import { putSoftGag } from "./lock";
import { land, PUNISHMENT_LABELS } from "./penalties";
import { formatDuration, seededRandom } from "./text";
import { isRunningToy, liveToys } from "./toys";
import { GagState, MINUTE, PenaltyKind, Permissions, Place, Punishment, Restraint, RESTRAINT_NAMES, RESTRAINTS } from "./types";

/** something for the wearer's own screen. by: whose name goes under it */
export interface FxNotice { title: string; text: string; by?: string; zap?: boolean; }
export interface FxStep { state: GagState; notices: FxNotice[]; }

export interface FxContext {
    state: GagState;
    now: number;
    /** the keyholder, or "self" */
    id: string;
    self: boolean;
    perms?: Permissions;
    /** they hold the collar that is on */
    holds: boolean;
    /** the wearer may take off what they set themselves */
    free: boolean;
    /** your own typed commands may undo what your safeword could, held or not (the setting "ownCommands") */
    wide?: boolean;
    /** your setting that makes every collar its holder's alone */
    holderOnly?: boolean;
    args: FxArgs;
    place: Place;
    rng(): number;
}
type Holding = Pick<FxContext, "free" | "wide" | "holderOnly">;
export interface FxResult { state: GagState; reply: string; refused?: boolean; private?: string; notice?: string; run?: string; }

/** how long before a planned effect lands it is announced */
export const TELL_MS = 30_000;
/** how long what a ladder of one kind brings lasts */
const LADDER_MS = 10 * MINUTE;
const GUESS_WAIT_MS = MINUTE;
const RARE_ONE_IN = 1000;
/** how soon a cursed piece is back when no time was given */
const CURSED_MS = 10 * MINUTE;
/** what a curse may take with it: things you wear, none that shut you up or out completely */
const SPREADS: readonly Restraint[] = ["blindfold", "earmuffs", "mitts", "cuffs", "corset", "meek", "blinkers", "hood", "bell", "hobble", "shackles", "gloves", "eyesdown", "lights"];
const cursedLine = (key: Restraint, one: Cursed, now: number) => [
    `${RESTRAINT_NAMES[key]} comes back ${formatDuration(one.ms)} after it's taken off`,
    one.back !== undefined ? `on again in ${formatDuration(Math.max(0, one.back - now))}` : "", one.until !== undefined ? `for ${formatDuration(Math.max(0, one.until - now))}` : ""
].filter(Boolean).join(", ");

const withFx = (state: GagState, change: Partial<Fx>): GagState => ({ ...state, fx: { ...state.fx, ...change } });
const some = <T extends object>(all: T | undefined): T | undefined => all && Object.keys(all).length ? all : undefined;
const less = <T extends object>(all: T | undefined, key: string): T | undefined => some(Object.fromEntries(Object.entries(all ?? {}).filter(([name]) => name !== key)) as T);
const hitLabel = (hit: Hit) => hit === "gag" ? "a gag" : hit === "zap" ? "a zap" : PUNISHMENT_LABELS[hit];
/** a way of losing a random draw that also holds when the number is over 100 percent */
const hits = (percent: number, rng: () => number) => rng() * 100 < percent;

function hitNeeds(hit: Hit): keyof Permissions {
    if (hit !== "gag" && hit !== "zap" && isRunningToy(hit)) return "toys";
    if (["gag", "layer", "tighten", "whisper", "spoiler"].includes(hit)) return "gag";
    return (RESTRAINTS as readonly string[]).includes(hit) ? "restrain" : "punish";
}

// ---- knots ----

const KNOT_WORDS = ["velvet", "ribbon", "buckle", "collar", "cotton", "candle", "silver", "pillow", "button", "feather"];
/** the small task a knot comes loose with */
export function knotTask(knot: { left: number; seed: string; }): { ask: string; answer: string; } {
    const rng = seededRandom(`${knot.seed}:${knot.left}`);
    const word = KNOT_WORDS[Math.floor(rng() * KNOT_WORDS.length)];
    const [a, b] = [3 + Math.floor(rng() * 17), 3 + Math.floor(rng() * 17)];
    return [
        { ask: `what is ${a} + ${b}?`, answer: String(a + b) },
        { ask: `write "${word}" backwards`, answer: [...word].reverse().join("") },
        { ask: `how many letters are in "${word}"?`, answer: String(word.length) }
    ][Math.floor(rng() * 3)];
}

/** Whether something of theirs may loosen or lighten: your own only while nothing holds you, and under a holder's collar only the holder's. */
const mayLoosen = (state: GagState, by: string, { free, wide, holderOnly }: Holding) => by === "self" ? free && (!!wide || (!state.lock && !state.collar))
    : !holderOnlyCollar(state, holderOnly) || holdsCollar(state, by);

/** a piece whose last knot or buckle is open comes off, unless something else still holds it */
function opened(state: GagState, piece: Restraint, now: number, by: string, held: Holding): { state: GagState; reply: string; } {
    if (!mayLoosen(state, by, held)) return { state, reply: `${RESTRAINT_NAMES[piece]} stays on: somebody else holds it.` };
    const off = setRestraint(state, piece, false, now);
    return off.ok ? { state: off.value, reply: `${RESTRAINT_NAMES[piece]} came off.` } : { state, reply: `That was the last one, but ${off.reason}` };
}

// ---- strikes of each kind ----

/** A strike counted by its kind, onto that kind's ladder and the strike card. A keyholder's own starts toys only where they may. */
export function struck(state: GagState, kind: StrikeKind, now: number, rng: () => number, by: string | undefined, mayToys: boolean): { state: GagState; said: string[]; } {
    let next = state;
    const said: string[] = [];
    const { kinds, card } = state.fx ?? {};
    const allowed = (punishment: Punishment) => mayToys || !isRunningToy(punishment);
    if (kinds) {
        const count = (kinds.count[kind] ?? 0) + 1;
        next = withFx(next, { kinds: { ...kinds, count: { ...kinds.count, [kind]: count } } });
        const rung = (kinds.ladder[kind] ? ladderFor(kinds.ladder[kind]!, count) : []).filter(allowed);
        for (const punishment of rung) next = land(next, punishment, now + LADDER_MS, now, rng, by);
        said.push(`${kind} strike ${count}${rung.length ? `: ${rung.map(p => PUNISHMENT_LABELS[p]).join(" and ")}` : ""}`);
    }
    if (card) {
        const stamps = Math.min(card.size, card.stamps + 1);
        const full = stamps >= card.size && allowed(card.back);
        next = withFx(next, { card: { ...card, stamps: full ? 0 : stamps } });
        if (full) next = land(next, card.back, now + card.ms, now, rng, card.by);
        said.push(full ? `the strike card is full: ${PUNISHMENT_LABELS[card.back]} for ${formatDuration(card.ms)}` : `strike card ${dots(stamps, card.size)}`);
    }
    return { state: next, said };
}

/** The punishment that suits an offence, where penalties are made to fit. */
export const fitted = (state: GagState, kind: PenaltyKind, now: number): Punishment[] => fxOn(state, "fitting", now) ? [FITTING[kind]] : [];

/** A rude message costs its longest word, where penalties are made to fit. */
export function banLast(state: GagState, now: number): { state: GagState; word?: string; } {
    const word = state.fx?.last;
    if (!word || !fxOn(state, "fitting", now) || state.keyRules?.forbidden.includes(word)) return { state };
    return { state: { ...withFx(state, { last: undefined }), keyRules: { ...state.keyRules, forbidden: [...state.keyRules?.forbidden ?? [], word] } }, word };
}

export const strikeKindOf = (kind: PenaltyKind): StrikeKind => KIND_OF[kind];

// ---- plans ----

const ODDS_OF: Record<Odds, { often: number; long: number; }> = { light: { often: 2, long: 0.5 }, even: { often: 1, long: 1 }, strong: { often: 0.5, long: 2 } };
const between = ([low, high]: [number, number], rng: () => number) => Math.round(low + rng() * (high - low));
const oddsOf = (state: GagState) => ODDS_OF[state.fx?.odds ?? "even"];

/** One planned effect, landing now. */
function hit(state: GagState, what: Hit, ms: number, by: string, now: number, rng: () => number): { state: GagState; zap?: boolean; } {
    const until = now + ms;
    if (what === "zap") return { state, zap: true };
    if (what === "gag") {
        if (state.lock || state.soft.length) return { state: land(state, "layer", until, now, rng, by, "surprise") };
        return { state: putSoftGag(state, { scope: { kind: "everywhere" }, layers: ["ball"], intensity: PLAIN_STRENGTH, expiresAt: until }) };
    }
    return { state: land(state, what, until, now, rng, by, "surprise") };
}

/** A plan's moment: at once, or announced first. */
function fire(step: FxStep, plan: Plan, now: number, rng: () => number, holders: readonly string[]): FxStep {
    const what = plan.hits[Math.floor(rng() * plan.hits.length)];
    const ms = Math.max(1000, Math.round(between(plan.lasts, rng) * oddsOf(step.state).long));
    const signed = plan.anyone && holders.length ? holders[Math.floor(rng() * holders.length)] : plan.by === "self" ? undefined : plan.by;
    if (plan.tell === "none") return landed(step, { at: now, hit: what, ms, by: plan.by, signed }, now, rng);
    const text = plan.tell === "warn" ? `${hitLabel(what)} in ${formatDuration(TELL_MS)}.` : "Something is on its way.";
    return {
        state: withFx(step.state, { pending: [...step.state.fx?.pending ?? [], { at: now + TELL_MS, hit: what, ms, by: plan.by, signed }] }),
        notices: [...step.notices, { title: "Coming up", text, by: plan.tell === "warn" ? signed : undefined }]
    };
}

function landed(step: FxStep, due: NonNullable<Fx["pending"]>[number], now: number, rng: () => number): FxStep {
    const { state, zap } = hit(step.state, due.hit, due.ms, due.by, now, rng);
    const text = due.hit === "zap" ? "A zap." : `${hitLabel(due.hit)} for ${formatDuration(due.ms)}.`;
    return { state, notices: [...step.notices, { title: "Surprise", text, by: due.signed, ...zap ? { zap } : {} }] };
}

const replacePlan = (state: GagState, at: number, when: Plan["when"]) =>
    withFx(state, { plans: state.fx!.plans!.map((plan, i) => i === at ? { ...plan, when } : plan) });

/** the words of a message, without links, mentions, emoji and code */
const wordsOf = (content: string): string[] => content.replace(/```[\s\S]*?```|`[^`]*`|<[^>]*>|https?:\/\/\S+/g, " ").toLowerCase().match(/\p{L}[\p{L}'’]*/gu) ?? [];
/** a word as a number, so what is said is never kept */
export const wordKey = (word: string) => Math.floor(seededRandom(`word:${word}`)() * 0xffffffff).toString(36);
/** how many different words are remembered; the rarest go first */
const HEARD_KEPT = 400;

/** A message you sent: everything that may come of one. */
export function saidFx(state: GagState, content: string, now: number, rng: () => number, holders: readonly string[]): FxStep {
    if (!state.fx) return { state, notices: [] };
    let step: FxStep = { state, notices: [] };
    const { fx } = state;
    const words = wordsOf(content);

    const back = fxOn(state, "back", now);
    if (back && fx.lastSaid !== undefined && now - fx.lastSaid >= timeOf("back", back)) {
        step = { state: strengthened(step.state, 1), notices: [{ title: "Welcome back", text: "You were away, so everything is a step stronger." }] };
    }
    if (back) step = { ...step, state: withFx(step.state, { lastSaid: now }) };
    if (fxOn(state, "fitting", now) && words.length) step = { ...step, state: withFx(step.state, { last: words.reduce((longest, word) => word.length > longest.length ? word : longest) }) };
    if (fxOn(state, "learn", now) && words.length) {
        const heard = { ...fx.heard };
        for (const word of words) if (word.length > 2) heard[wordKey(word)] = (heard[wordKey(word)] ?? 0) + 1;
        step = { ...step, state: withFx(step.state, { heard: Object.fromEntries(Object.entries(heard).sort((a, b) => b[1] - a[1]).slice(0, HEARD_KEPT)) }) };
    }
    const slip = fxOn(state, "gagslip", now);
    if (slip && !fx.slipped && (state.lock || state.soft.length) && hits(slip.percent ?? 10, rng)) {
        step = { state: withFx(step.state, { slipped: true }), notices: [...step.notices, { title: "Your gag slipped", text: "One word in a message gets through until it is pushed back in." }] };
    }

    const { often } = oddsOf(state);
    (fx.plans ?? []).forEach((plan, at) => {
        const { when } = plan;
        if (when.kind === "word") {
            if (words.includes(when.word)) step = fire(step, plan, now, rng, holders);
        } else if (when.kind === "chance") {
            if (hits(when.percent * often, rng)) step = fire(step, plan, now, rng, holders);
        } else if (when.kind === "grow") {
            const hitNow = hits(when.percent * (when.missed + 1) * often, rng);
            step = { ...step, state: replacePlan(step.state, at, { ...when, missed: hitNow ? 0 : when.missed + 1 }) };
            if (hitNow) step = fire(step, plan, now, rng, holders);
        }
    });
    const { rare } = fx;
    if (rare && rng() * rare.oneIn < 1) step = { ...step, notices: [...step.notices, { title: "A rare one", text: rare.text, by: rare.by }] };
    return step;
}

/** Somebody mentioned you. */
export function calledFx(state: GagState, now: number, rng: () => number, holders: readonly string[]): FxStep {
    let step: FxStep = { state, notices: [] };
    for (const plan of state.fx?.plans ?? []) {
        if (plan.when.kind === "called" && hits(plan.when.percent * oddsOf(state).often, rng)) step = fire(step, plan, now, rng, holders);
    }
    return step;
}

/** the worn piece a refusal is about, else the last one that went on */
export function pieceIn(state: GagState, reason: string): Restraint | undefined {
    const worn = RESTRAINTS.filter(key => state.restraints[key]);
    const said = reason.toLowerCase();
    return worn.find(key => said.startsWith(RESTRAINT_NAMES[key].toLowerCase())) ?? wornOrder(state).at(-1) ?? worn[0];
}

/** You tried something that is blocked. */
export function foughtFx(state: GagState, reason: string, now: number, rng: () => number): FxStep {
    let step: FxStep = { state, notices: [] };
    const strain = fxOn(state, "strain", now);
    const piece = strain && pieceIn(state, reason);
    if (piece) {
        const n = (state.fx?.strained?.[piece]?.n ?? 0) + 1;
        step = { ...step, state: withFx(step.state, { strained: { ...state.fx?.strained, [piece]: { n, at: now } } }) };
    }
    const fight = fxOn(state, "fight", now);
    if (fight) {
        const top = Math.max(1, fight.count ?? specOf("fight").count!);
        const fought = (state.fx?.fought ?? 0) + 1;
        step = { ...step, state: withFx(step.state, { fought: fought >= top ? 0 : fought }) };
        if (fought >= top) {
            const punishment = fight.punishment ?? specOf("fight").punishment!;
            const ms = timeOf("fight", fight);
            step = { state: land(step.state, punishment, now + ms, now, rng, fight.by), notices: [{ title: "You fought too hard", text: `${PUNISHMENT_LABELS[punishment]} for ${formatDuration(ms)}.`, by: fight.by === "self" ? undefined : fight.by }] };
        }
    }
    return step;
}

/** Cursed pieces that come back, those whose curse is over, and what a curse takes with it. */
function tickCurses(step: FxStep, now: number, rng: () => number): FxStep {
    const cursed = step.state.fx?.cursed;
    if (!cursed) return step;
    let { state } = step;
    const notices = [...step.notices];
    const over = Object.entries(cursed).filter(([, one]) => one.until !== undefined && now >= one.until).map(([key]) => key as Restraint);
    if (over.length) {
        state = withFx(state, { cursed: some(Object.fromEntries(Object.entries(cursed).filter(([key]) => !over.includes(key as Restraint)))) });
        notices.push({ title: "A curse is over", text: `${over.map(key => RESTRAINT_NAMES[key]).join(", ")}: it stays off when it's taken off.` });
    }
    for (const [key, one] of Object.entries(state.fx!.cursed ?? {}) as [Restraint, Cursed][]) {
        if (one.back === undefined || now < one.back) continue;
        const on = setRestraint(state, key, true, now);
        if (!on.ok) continue;
        state = notePut(state, on.value, one.by);
        notices.push({ title: "The curse", text: `${RESTRAINT_NAMES[key]} is back on.`, by: one.by === "self" ? undefined : one.by });
    }
    const spread = fxOn(state, "spread", now);
    const from = Object.entries(state.fx!.cursed ?? {})[0]?.[1];
    if (spread && from && now - spread.at >= timeOf("spread", spread)) {
        const left = SPREADS.filter(key => !state.restraints[key] && !state.fx!.cursed![key]);
        const key = left[Math.floor(rng() * left.length)];
        const on = key && setRestraint(state, key, true, now);
        if (on && on.ok) {
            const { until, ms } = from;
            state = withFx(notePut(state, on.value, spread.by), { cursed: { ...on.value.fx!.cursed, [key]: { by: spread.by, at: now, ms, ...until ? { until } : {} } } });
            notices.push({ title: "The curse spreads", text: `It took ${RESTRAINT_NAMES[key]} with it.`, by: spread.by === "self" ? undefined : spread.by });
        }
        state = withFx(state, { on: { ...state.fx!.on, spread: { ...spread, at: now } } });
    }
    return { state, notices };
}

/** What time does: plans that are due, knots of strain loosening, a pump leaking, a blindfold slipping. The same state when nothing changed. */
export function tickFx(state: GagState, now: number, rng: () => number, holders: readonly string[]): FxStep {
    let step: FxStep = { state, notices: [] };
    const path = state.collarFx?.path;
    if (path && state.collar) {
        const earned = pathLeft(state, "custom", now) === 0 ? 2 : pathLeft(state, "steel", now) === 0 ? 1 : 0;
        if (earned > (path.told ?? 0)) step = {
            state: { ...state, collarFx: { ...state.collarFx, path: { ...path, told: earned } } },
            notices: [{ title: "Your collar", text: `You earned a ${earned === 2 ? "custom" : "steel"} collar. Its holder can put it on.` }]
        };
    }
    if (!state.fx) return step;
    const put = (change: Partial<Fx>) => { step = { ...step, state: withFx(step.state, change) }; };
    const fx = () => step.state.fx!;

    // what ran out by itself
    const over = FX_LIST.filter(name => { const { until } = state.fx?.on?.[name] ?? {}; return until !== undefined && now >= until; });
    if (over.length) put({ on: some(Object.fromEntries(Object.entries(fx().on ?? {}).filter(([name]) => !over.includes(name as FxName)))) });

    const due = (fx().pending ?? []).filter(one => now >= one.at);
    if (due.length) {
        put({ pending: fx().pending!.filter(one => now < one.at) });
        for (const one of due) step = landed(step, one, now, rng);
    }
    (fx().plans ?? []).forEach((plan, at) => {
        const { when } = plan;
        if (when.kind !== "every" || now < when.next) return;
        step = { ...step, state: replacePlan(step.state, at, { ...when, next: now + Math.round(between(when.range, rng) / oddsOf(step.state).often) }) };
        step = fire(step, plan, now, rng, holders);
    });

    // since when each piece is on, which only numb fingers and a clumsy mouth ask
    const worn = effectiveRestraints(step.state, now);
    const gagged = !!step.state.lock || step.state.soft.some(gag => !gag.expiresAt || gag.expiresAt > now);
    const since = fx().since ?? {};
    const watched: (Restraint | "gag")[] = [...fxOn(state, "numb", now) ? (["mitts", "cuffs", "heavycuffs"] as const).filter(key => worn[key]) : [], ...fxOn(state, "clumsy", now) && gagged ? ["gag" as const] : []];
    if (watched.some(key => since[key] === undefined) || Object.keys(since).some(key => !watched.includes(key as Restraint))) {
        const clumsy = fxOn(state, "clumsy", now);
        if (clumsy && since.gag !== undefined && !gagged && now - since.gag >= timeOf("clumsy", clumsy)) put({ clumsyUntil: now + timeOf("clumsy", clumsy, 1) });
        put({ since: some(Object.fromEntries(watched.map(key => [key, since[key] ?? now]))) });
    }

    // a piece you leave alone loosens again, a step at a time
    const strain = fxOn(state, "strain", now);
    for (const [key, held] of Object.entries(fx().strained ?? {}) as [Restraint, { n: number; at: number; }][]) {
        if (now - held.at < timeOf("strain", strain ?? { by: "", at: 0 })) continue;
        put({ strained: held.n > 1 ? { ...fx().strained, [key]: { n: held.n - 1, at: now } } : less(fx().strained, key) });
    }
    const { pump } = fx();
    if (pump?.leakMs && now - pump.at >= pump.leakMs) {
        const n = pump.n - Math.floor((now - pump.at) / pump.leakMs);
        put({ pump: n > 0 ? { ...pump, n, at: now } : undefined });
    }
    step = tickCurses(step, now, rng);
    const slip = fxOn(state, "slip", now);
    if (slip && !fx().gap && worn.blindfold && now - slip.at >= timeOf("slip", slip)) {
        put({ gap: true });
        step.notices.push({ title: "Your blindfold slipped", text: "There's a gap at the bottom." });
    }
    // straight again the moment it is taken off, so the next one starts whole
    if (fx().gap && !worn.blindfold) put({ gap: undefined });
    return step;
}

/** What a removed keyholder left running goes with them. */
export function pruneFx(state: GagState, stays: (id: string) => boolean): GagState {
    const kept = <T extends { by: string; }>(all: Record<string, T> | undefined) =>
        all && Object.values(all).every(one => one.by === "self" || stays(one.by)) ? all : some(Object.fromEntries(Object.entries(all ?? {}).filter(([, one]) => one.by === "self" || stays(one.by))));
    const list = <T extends { by: string; }>(all: T[] | undefined) => all?.every(one => one.by === "self" || stays(one.by)) ? all : all?.filter(one => one.by === "self" || stays(one.by));
    const one = <T extends { by: string; }>(it: T | undefined) => it && it.by !== "self" && !stays(it.by) ? undefined : it;
    let next = state;
    if (state.fx) {
        const { fx } = state;
        const change: Partial<Fx> = {
            on: kept(fx.on as Record<string, FxOn>), knots: kept(fx.knots as Record<string, NonNullable<Fx["knots"]>["cuffs"] & {}>) as Fx["knots"],
            buckles: kept(fx.buckles as Record<string, NonNullable<Fx["buckles"]>["cuffs"] & {}>) as Fx["buckles"], cursed: kept(fx.cursed as Record<string, Cursed>), plans: list(fx.plans), pending: list(fx.pending),
            ropes: list(fx.ropes), pump: one(fx.pump), rare: one(fx.rare), kinds: one(fx.kinds), card: one(fx.card), fit: one(fx.fit)
        };
        const gone = fx.strengthBy && fx.strengthBy !== "self" && !stays(fx.strengthBy) ? { strength: undefined, strengthBy: undefined } : {};
        if (Object.entries({ ...change, ...gone }).some(([key, value]) => fx[key as keyof Fx] !== value)) next = withFx(next, { ...change, ...gone });
    }
    const { collarFx } = state;
    if (collarFx) {
        const on = kept(collarFx.on as Record<string, FxOn>), path = one(collarFx.path);
        if (on !== collarFx.on || path !== collarFx.path) next = { ...next, collarFx: { ...collarFx, on, path } };
    }
    return next;
}

// ---- strength ----

/** Every strength a number of steps up or down, those with one of their own too. */
function strengthened(state: GagState, step: number, only: Strong | "all" = "all"): GagState {
    const now = state.fx?.strength ?? {};
    const from = now[only] ?? now.all ?? PLAIN_STRENGTH;
    const moved = only === "all"
        ? { ...Object.fromEntries(Object.entries(now).map(([name, value]) => [name, clampStrength(value + step)])), all: clampStrength(from + step) }
        : { ...now, [only]: clampStrength(from + step) };
    return withFx(state, { strength: moved });
}

// ---- what suits them now ----

/** Commands that suit what is on now, as they would be typed, each with what it needs. */
export function suited(state: GagState, now: number): [line: string, needs: keyof Permissions][] {
    const on = effectiveRestraints(state, now);
    const gagged = !!state.lock || state.soft.length > 0;
    const { lock } = state;
    const fits: [boolean, string, keyof Permissions][] = [
        [!gagged, "!gag ball 15m", "gag"], [!gagged, "!gag cat 10m", "gag"],
        [gagged, "!tighten", "adjust"], [gagged && !on.mitts, "!restrain mitts 15m on", "restrain"],
        [on.blindfold, "!darktimer troll 3h", "adjust"], [on.blindfold && !on.earmuffs, "!restrain earmuffs 10m on", "restrain"],
        [!on.blindfold, "!blindfold 5m", "adjust"],
        [on.cuffs && !on.hobble, "!restrain hobble 15m on", "restrain"], [!on.cuffs, "!restrain cuffs 20m on", "restrain"],
        [!!lock && lock.remainingMs !== null, "!addtime 10m", "adjust"], [!!lock && lock.strikes > 0, "!punish corner 5m", "punish"],
        [!!lock && !lock.strikes, "!roll", "adjust"], [!lock, "!lock 20m", "lock"],
        [!!state.collar && (state.collarTight ?? 0) < 3, `!collar tight ${Math.min(3, (state.collarTight ?? 0) + 1)}`, "restrain"],
        [!liveToys(state, now).length, "!toy feather 3m wave", "toys"], [!liveToys(state, now).length, "!toy wand 2m tease", "toys"],
        [true, "!corner 3m", "punish"], [strengthOf(state, "blindfold", now) < 8 && RESTRAINTS.some(key => on[key] && isStrong(key)), "!strength all up", "adjust"]
    ];
    return fits.filter(([suits]) => suits).map(([, line, needs]) => [line, needs]);
}

function pickThree(state: GagState, now: number, perms: Permissions | undefined, rng: () => number): string[] {
    const left = suited(state, now).filter(([, needs]) => !perms || perms[needs]).map(([line]) => line);
    const picked: string[] = [];
    while (picked.length < 3 && left.length) picked.push(...left.splice(Math.floor(rng() * left.length), 1));
    return picked;
}

// ---- the commands ----

/** what goes when an effect is switched off, besides itself */
const LEFT_BY: Partial<Record<FxName, Partial<Fx>>> = {
    strain: { strained: undefined }, fight: { fought: undefined }, slip: { gap: undefined }, learn: { heard: undefined }, gagslip: { slipped: undefined },
    clumsy: { clumsyUntil: undefined }, fitting: { last: undefined }, memory: { wears: undefined }, tangled: { tangled: undefined }, back: { lastSaid: undefined }
};

/** what an effect was given, in words */
function given(name: FxName, held: FxOn, now: number): string {
    return [
        held.choice, held.count !== undefined && String(held.count), held.percent !== undefined && `${held.percent}%`, held.punishment && PUNISHMENT_LABELS[held.punishment],
        held.until !== undefined ? `${formatDuration(held.until - now)} left` : held.times?.map(formatDuration).join(", ")
    ].filter(Boolean).join(", ");
}

const planLine = ({ hits: list, when, lasts, tell, anyone }: Plan): string => [
    list.map(hitLabel).join(" or "),
    when.kind === "every" ? `every ${formatDuration(when.range[0])} to ${formatDuration(when.range[1])}` : when.kind === "word" ? "on a secret word"
        : when.kind === "called" ? `${when.percent}% when mentioned` : when.kind === "grow" ? `${when.percent}% a message, growing` : `${when.percent}% a message`,
    `for ${lasts[0] === lasts[1] ? formatDuration(lasts[0]) : `${formatDuration(lasts[0])} to ${formatDuration(lasts[1])}`}`,
    tell === "warn" ? "with a warning" : tell === "hint" ? "with a hint" : "", anyone ? "signed by anyone" : ""
].filter(Boolean).join(", ");

/** what is on, for a card */
export function fxLines(state: GagState, now: number): string[] {
    const on = FX_LIST.flatMap(name => {
        const held = fxOn(state, name, now);
        const more = held && given(name, held, now);
        return held ? [`**${specOf(name).label}**${more ? ` ${more}` : ""}`] : [];
    });
    const { strength, plans, kinds, card, pump, knots, buckles, ropes, cursed } = state.fx ?? {};
    return [
        ...on,
        some(strength) ? `**Strength** ${Object.entries(strength!).map(([name, value]) => `${name} ${value}`).join(", ")}` : "",
        plans?.length ? `**Plans** ${plans.length}` : "",
        kinds ? `**Strikes by kind** ${STRIKE_KINDS.map(kind => `${kind} ${kinds.count[kind] ?? 0}`).join(", ")}` : "",
        card ? `**Strike card** ${dots(card.stamps, card.size)}` : "",
        pump ? `**Gag pump** ${dots(pump.n, 10)}` : "",
        ...Object.entries(knots ?? {}).map(([key, knot]) => `**Knots** ${RESTRAINT_NAMES[key as Restraint]} ${knot!.left} of ${knot!.of}`),
        ...Object.entries(buckles ?? {}).map(([key, one]) => `**Buckles** ${RESTRAINT_NAMES[key as Restraint]} ${one!.left} of ${one!.of}`),
        ...Object.entries(cursed ?? {}).map(([key, one]) => `**Cursed** ${cursedLine(key as Restraint, one!, now)}`),
        ropes?.length ? `**Roped off** ${ropes.length} channel${ropes.length > 1 ? "s" : ""}` : ""
    ].filter(Boolean);
}

/** what only a keyholder sends, and what is only the wearer's to use */
const THEIRS = new Set<FxCommand>(["rare", "straighten", "fitcheck", "suggest", "surprise", "strikecard", "strikes"]);
const MINE = new Set<FxCommand>(["untie", "unbuckle", "fits", "pattern", "odds"]);
/** what can be asked for by anybody, since it only shows how things are */
const asksOnly = (name: FxCommand, args: FxArgs) => ["fx", "strength", "plan", "strikes", "strikecard", "path", "cursed"].includes(name) && !Object.values(args).some(value => value !== undefined);

/** Whether a command only ever adds: what a keyholder who doesn't hold a steel collar may still send. */
export function fxAdds(state: GagState, name: FxCommand, args: FxArgs, now: number): boolean {
    if (args.off) return false;
    if (asksOnly(name, args)) return true;
    if (name === "strength") return args.step === 1 || (!!args.count && args.count >= (state.fx?.strength?.[args.strong ?? "all"] ?? state.fx?.strength?.all ?? PLAIN_STRENGTH));
    if (name === "dial") return !!args.count && args.count >= (state.fx?.strength?.all ?? PLAIN_STRENGTH);
    if (name === "cursed") return !state.fx?.cursed?.[args.piece!];
    if (name === "fx") return !!args.name && !fxOn(state, args.name, now) && !LIGHTENS.includes(args.name);
    if (name === "knots" || name === "buckles") return !state.fx?.[name]?.[args.piece!];
    return ["plan", "rare", "velvet", "straighten", "pump", "pushin", "fitcheck", "suggest", "surprise"].includes(name) || (name === "strikes" && args.choice === "add");
}

export function fxAct(name: FxCommand, c: FxContext): FxResult {
    const { state, now, id, args, rng } = c;
    const fx = state.fx ?? {};
    const done = (next: GagState, reply: string): FxResult => ({ state: next, reply });
    const refuse = (reply: string): FxResult => ({ state, reply, refused: true });
    const need = (permission: keyof Permissions) => !c.self && !c.perms?.[permission] ? refuse(`You don't have the "${permission}" permission.`) : null;
    /** nothing of your own gets lighter while you're held */
    const adding = () => !c.self || mayLoosen(state, "self", c) ? null
        : refuse(c.free ? "You're held, so your own commands only add." : "Your safeword is switched off, so your own commands only add.");
    /** whose something is decides who changes or ends it */
    const locked = (by: string | undefined) => {
        if (by === undefined || c.holds) return null;
        // what you set yourself never stands in a keyholder's way
        if (by === "self") return adding();
        return by === id && !c.self ? null : refuse(c.self ? "A keyholder set that, so it is theirs to change." : "Only whoever set that, or the collar's holder, changes it.");
    };
    const collared = () => !state.collar ? refuse("That belongs to a collar, and none is on.") : c.holds ? null : refuse("Only the collar's holder sets that.");
    if (c.self && THEIRS.has(name) && !asksOnly(name, args)) return refuse(`!${name} is something your keyholders send you.`);
    if (!c.self && MINE.has(name)) return refuse(`!${name} is for them to use.`);

    switch (name) {
        case "fx": {
            if (!args.name && !args.off) {
                const lines = fxLines(state, now);
                return done(state, lines.length ? ["**Effects**", ...bullets(lines)].join("\n") : "No effects are on. `!help effects` lists them.");
            }
            if (!args.name) {
                const on = FX_LIST.map(each => [each, (specOf(each).collar ? state.collarFx : state.fx)?.on?.[each]] as const).filter(([, held]) => held);
                // each asks what switching it off by its name would
                const mine = on.filter(([each, held]) => !(need(specOf(each).needs) ?? (specOf(each).collar && !c.self ? collared() : null) ?? locked(held!.by)));
                if (!mine.length) return refuse(on.length ? "None of those are yours to switch off." : "No effects are on.");
                return done(mine.reduce((next, [each]) => switched(next, each, undefined), state), mine.length === 1 ? "One effect switched off." : `${mine.length} effects switched off.`);
            }
            const spec = specOf(args.name);
            const denied = need(spec.needs) ?? (spec.collar && !c.self ? collared() : spec.collar && !state.collar ? collared() : null)
                ?? locked((spec.collar ? state.collarFx : state.fx)?.on?.[args.name]?.by);
            if (denied) return denied;
            if (args.off) return done(switched(state, args.name, undefined), `${spec.label} is off.`);
            if (args.name === "name" && !state.petName) return refuse("They need a name first: `!petname Pip`.");
            if (args.name === "spread" && !some(fx.cursed)) return refuse("Nothing is cursed yet: `!cursed hood 10m` first.");
            const lighter = LIGHTENS.includes(args.name) ? adding() : null;
            if (lighter) return lighter;
            const toy = args.punishment && isRunningToy(args.punishment) ? need("toys") : null;
            if (toy) return toy;
            // all that wasn't given falls back to its usual number, and a plate without one gets its own
            const times = spec.times?.map((usual, i) => args.times?.[i] ?? usual);
            const held: FxOn = {
                by: id, at: now, times: spec.ends ? undefined : times, count: args.count ?? (args.name === "number" ? 100 + Math.floor(rng() * 900) : spec.count),
                percent: args.percent ?? spec.percent, choice: args.choice, punishment: args.punishment ?? spec.punishment, until: spec.ends ? now + times![0] : undefined
            };
            const more = given(args.name, held, now);
            return done(switched(state, args.name, held), `${spec.label} is on${more ? `: ${more}` : ""}.`);
        }
        case "strength": {
            if (!args.strong) return done(state, `Strength: ${some(fx.strength) ? Object.entries(fx.strength!).map(([each, value]) => `${each} ${value}`).join(", ") : "5 for everything"}.`);
            const denied = need("adjust");
            if (denied) return denied;
            const from = fx.strength?.[args.strong] ?? fx.strength?.all ?? PLAIN_STRENGTH;
            const to = args.off ? args.strong === "all" ? PLAIN_STRENGTH : fx.strength?.all ?? PLAIN_STRENGTH : args.step ? clampStrength(from + args.step) : clampStrength(args.count!);
            const dial = fxOn(state, "dial", now);
            // clearing "all" would also lower whatever stood above it
            const lowers = to < from || (args.off && args.strong === "all" && Object.values(fx.strength ?? {}).some(value => value > PLAIN_STRENGTH));
            if (lowers && dial) return refuse(`The dial is locked: strength only goes up for another ${formatDuration(dial.until! - now)}.`);
            const held = lowers || args.off ? adding() ?? locked(fx.strengthBy) : null;
            if (held) return held;
            const strength = args.off ? args.strong === "all" ? undefined : less(fx.strength, args.strong)
                : args.step ? strengthened(state, args.step, args.strong).fx!.strength : { ...fx.strength, [args.strong]: to };
            // adding to somebody's doesn't make it yours to lower
            const strengthBy = fx.strengthBy && locked(fx.strengthBy) ? fx.strengthBy : id;
            return done(withFx(state, { strength, strengthBy: strength && strengthBy }), args.off ? `Strength of ${args.strong} is back to ${to}.` : `Strength of ${args.strong}: ${to} of 10.`);
        }
        case "dial": {
            // one move for everything: what stood higher or lower than the rest keeps its distance
            const by = args.count! - (fx.strength?.all ?? PLAIN_STRENGTH);
            const denied = need("adjust") ?? (args.choice === "gear" || c.self ? null : need("toys"));
            if (denied) return denied;
            const dial = fxOn(state, "dial", now);
            if (by < 0 && dial) return refuse(`The dial is locked: strength only goes up for another ${formatDuration(dial.until! - now)}.`);
            const held = by < 0 ? adding() ?? locked(fx.strengthBy) : null;
            if (held) return held;
            const moved = strengthened(state, by).fx!.strength!;
            const toys = fx.strength?.toys ?? fx.strength?.all ?? PLAIN_STRENGTH;
            const strengthBy = fx.strengthBy && locked(fx.strengthBy) ? fx.strengthBy : id;
            return done(withFx(state, { strength: args.choice === "gear" ? { ...moved, toys } : moved, strengthBy }),
                `Everything is at ${args.count} of 10${args.choice === "gear" ? `, and toys stay at ${toys}` : ", toys too"}.`);
        }
        case "cursed": {
            const cursed = fx.cursed ?? {};
            const keys = Object.keys(cursed) as Restraint[];
            if (!args.piece && !args.off) return done(state, keys.length ? ["**Cursed**", ...bullets(keys.map(key => cursedLine(key, cursed[key]!, now)))].join("\n") : "Nothing is cursed.");
            const denied = need("restrain");
            if (denied) return denied;
            if (args.off) {
                const asked = args.piece ? keys.filter(key => key === args.piece) : keys;
                if (!asked.length) return refuse("That isn't cursed.");
                const mine = asked.filter(key => !locked(cursed[key]!.by));
                if (!mine.length) return locked(cursed[asked[0]]!.by)!;
                const left = some(Object.fromEntries(Object.entries(cursed).filter(([key]) => !mine.includes(key as Restraint))));
                return done(withFx(state, { cursed: left }), `${mine.map(key => RESTRAINT_NAMES[key]).join(", ")}: the curse is lifted.`);
            }
            const piece = args.piece!;
            const theirs = locked(cursed[piece]?.by);
            if (theirs) return theirs;
            const on = setRestraint(state, piece, true, now);
            if (!on.ok) return refuse(on.reason);
            const [ms, lasts] = [args.times?.[0] ?? CURSED_MS, args.times?.[1]];
            const one: Cursed = { by: id, at: now, ms, ...lasts ? { until: now + lasts } : {} };
            return done(withFx(on.value, { cursed: { ...cursed, [piece]: one } }), `${cursedLine(piece, one, now)}.`);
        }
        case "plan": {
            const plans = fx.plans ?? [];
            if (!args.hits && !args.off) return done(state, plans.length ? ["**Plans**", ...plans.map((plan, i) => `${i + 1}. ${planLine(plan)}`)].join("\n") : "Nothing is planned.");
            if (args.off) {
                const picked = plans.filter((_, i) => args.count === undefined || i + 1 === args.count);
                if (!picked.length) return refuse(args.count ? "There's no plan with that number." : "Nothing is planned.");
                // somebody else's takes the permissions that making it took
                const denied = (plan: Plan) => locked(plan.by) ?? (plan.by === id ? null : plan.hits.map(each => need(hitNeeds(each))).find(Boolean) ?? null);
                const mine = picked.filter(plan => !denied(plan));
                if (!mine.length) return denied(picked[0])!;
                const left = plans.filter(plan => !mine.includes(plan));
                return done(withFx(state, { plans: left.length ? left : undefined }), mine.length === 1 ? "Plan dropped." : `${mine.length} plans dropped.`);
            }
            for (const each of args.hits!) {
                const denied = need(hitNeeds(each));
                if (denied) return denied;
            }
            const when: Plan["when"] = args.when === "every" ? { kind: "every", range: args.range!, next: now + Math.round(between(args.range!, rng) / oddsOf(state).often) }
                : args.when === "word" ? { kind: "word", word: args.answer! } : args.when === "grow" ? { kind: "grow", percent: args.percent!, missed: 0 }
                    : { kind: args.when as "chance" | "called", percent: args.percent! };
            const plan: Plan = { by: id, hits: args.hits!, when, lasts: args.lasts ?? [5 * MINUTE, 5 * MINUTE], tell: args.tell ?? "none", ...args.anyone ? { anyone: true } : {} };
            return done(withFx(state, { plans: [...plans, plan] }), `Planned: ${planLine(plan)}.`);
        }
        case "rare": {
            const denied = need("rules") ?? locked(fx.rare?.by);
            if (denied) return denied;
            if (args.off) return done(withFx(state, { rare: undefined }), "No more rare note.");
            // their words are kept for the wearer's screen and never repeated here
            const oneIn = args.count ?? RARE_ONE_IN;
            return done(withFx(state, { rare: { by: id, text: args.text!, oneIn } }), `A rare note is hidden: one message in ${oneIn}.`);
        }
        case "odds": return done(withFx(state, { odds: args.odds === "even" ? undefined : args.odds }),
            args.odds === "light" ? "More surprises, and lighter ones." : args.odds === "strong" ? "Fewer surprises, and stronger ones." : "Surprises as they were planned.");
        case "knots":
        case "buckles": {
            const piece = args.piece!;
            const denied = need("restrain") ?? locked(fx[name]?.[piece]?.by);
            if (denied) return denied;
            const what = name === "knots" ? "knot" : "buckle";
            if (args.off) return fx[name]?.[piece] ? done(withFx(state, { [name]: less(fx[name], piece) }), `No more ${what}s on ${RESTRAINT_NAMES[piece]}.`) : refuse(`There are no ${what}s on that.`);
            if (c.self && !mayLoosen(state, id, c)) return refuse(`You're held already, so ${what}s are for a keyholder to add.`);
            if (!state.restraints[piece]) return refuse(`${RESTRAINT_NAMES[piece]} has to be on first, without a time.`);
            const count = args.count!;
            const set = name === "knots" ? { left: count, of: count, by: id, seed: `${now}:${Math.floor(rng() * 1e6)}` }
                : { left: count, of: count, by: id, waitMs: args.times?.[0] ?? MINUTE, next: now };
            return done(withFx(state, { [name]: { ...fx[name], [piece]: set } }), `${RESTRAINT_NAMES[piece]} has ${count} ${what}${count === 1 ? "" : "s"} now.`);
        }
        case "untie": {
            const [piece, knot] = (Object.entries(fx.knots ?? {}) as [Restraint, NonNullable<Fx["knots"]>["cuffs"] & {}][]).find(([, each]) => each.left > 0) ?? [];
            if (!piece || !knot) return refuse("There are no knots to untie.");
            const { ask, answer } = knotTask(knot);
            if (!args.answer) return done(state, `${RESTRAINT_NAMES[piece]}, knot ${knot.of - knot.left + 1} of ${knot.of}: ${ask} Answer with \`!untie\` and your answer.`);
            if (args.answer !== answer) return refuse("The knot holds. That isn't it.");
            const next = withFx(state, { knots: { ...fx.knots, [piece]: { ...knot, left: knot.left - 1 } } });
            if (knot.left > 1) return done(next, `A knot comes loose: ${knot.left - 1} left. Next: ${knotTask({ ...knot, left: knot.left - 1 }).ask}`);
            const off = opened(next, piece, now, knot.by, c);
            return done(off.state, `The last knot is loose. ${off.reply}`);
        }
        case "unbuckle": {
            const piece = args.piece!;
            const row = fx.buckles?.[piece];
            if (!row || row.left < 1) return refuse("There are no buckles on that.");
            if (now < row.next) return refuse(`The next buckle opens in ${formatDuration(row.next - now)}.`);
            const next = withFx(state, { buckles: { ...fx.buckles, [piece]: { ...row, left: row.left - 1, next: now + row.waitMs } } });
            if (row.left > 1) return done(next, `One buckle open: ${row.left - 1} left. The next one in ${formatDuration(row.waitMs)}.`);
            const off = opened(next, piece, now, row.by, c);
            return done(off.state, `The last buckle is open. ${off.reply}`);
        }
        case "fitcheck": {
            const denied = need("restrain");
            if (denied) return denied;
            if (!effectiveRestraints(state, now)[args.piece!]) return refuse("They aren't wearing that.");
            return { ...done(withFx(state, { fit: { piece: args.piece!, by: id } }), `Asked how ${RESTRAINT_NAMES[args.piece!]} sits. They answer with \`!fits loose\`, good or tight.`) };
        }
        case "fits": {
            const { fit } = fx;
            if (!fit) return refuse("Nobody asked how anything fits.");
            const step = args.choice === "loose" ? 1 : args.choice === "tight" && mayLoosen(state, fit.by, c) ? -1 : 0;
            const next = withFx(step ? stepped(state, fit.piece, step) : state, { fit: undefined });
            const piece = RESTRAINT_NAMES[fit.piece];
            return done(next, step > 0 ? `${piece} goes a step tighter.` : step < 0 ? stepsOf(state, fit.piece) ? `${piece} goes a step looser.` : `${piece} is as loose as it goes.` : `${piece} stays as it is.`);
        }
        case "velvet": {
            const denied = need("rules");
            if (denied) return denied;
            const ropes = fx.ropes ?? [];
            const channel = args.channelId ?? (args.here ? c.place.channelId : undefined);
            if (args.off) {
                const picked = ropes.filter(rope => !channel || rope.id === channel);
                const mine = picked.filter(rope => !locked(rope.by));
                if (!mine.length) return refuse(picked.length ? "Only whoever put that rope up, or the collar's holder, takes it down." : "There's no rope there.");
                const left = ropes.filter(rope => !mine.includes(rope));
                return done(withFx(state, { ropes: left.length ? left : undefined }), mine.length === 1 ? "Rope taken down." : `${mine.length} ropes taken down.`);
            }
            const old = ropes.find(rope => rope.id === channel);
            const held = old && locked(old.by);
            if (held) return held;
            return done(withFx(state, { ropes: [...ropes.filter(rope => rope !== old), { id: channel!, why: args.text ?? "", by: id }] }), `<#${channel}> is roped off.`);
        }
        case "straighten": {
            const denied = need("adjust");
            if (denied) return denied;
            if (!fx.gap) return refuse("The blindfold sits straight.");
            // it can slip again after the same time
            const slip = fx.on?.slip;
            return done(withFx(state, { gap: undefined, ...slip ? { on: { ...fx.on, slip: { ...slip, at: now } } } : {} }), "Blindfold pulled straight.");
        }
        case "pump": {
            const denied = need("adjust") ?? (args.off ? locked(fx.pump?.by) : null);
            if (denied) return denied;
            if (args.off) return fx.pump ? done(withFx(state, { pump: undefined }), "The air is let out.") : refuse("There's no air in it.");
            const layers = [...state.lock?.gag.layers ?? [], ...state.soft.flatMap(gag => gag.layers)];
            if (!layers.includes("inflatable")) return refuse("That needs an inflatable gag: !gag inflatable.");
            const n = Math.min(10, (fx.pump?.n ?? 0) + args.count!);
            // more air in somebody else's pump leaves it theirs, and leaking as they set it
            const theirs = fx.pump && locked(fx.pump.by) ? fx.pump : undefined;
            const leakMs = theirs ? theirs.leakMs : args.times?.[0] ?? (fx.pump?.by === "self" && !c.self ? undefined : fx.pump?.leakMs);
            return done(withFx(state, { pump: { n, at: now, by: theirs?.by ?? id, leakMs } }), `Gauge ${dots(n, 10)}`);
        }
        case "pushin": {
            const denied = need("adjust");
            return denied ?? (fx.slipped ? done(withFx(state, { slipped: undefined }), "The gag is pushed back in.") : refuse("The gag sits where it should."));
        }
        case "strikes": {
            const { kinds } = fx;
            if (!args.choice) return done(state, kinds ? `Strikes: ${STRIKE_KINDS.map(kind => `${kind} ${kinds.count[kind] ?? 0}`).join(", ")}.` : "Strikes aren't counted by kind. `!strikes on` starts it.");
            const denied = need("punish");
            if (denied) return denied;
            if (args.choice === "add") {
                const next = struck(state, args.kind!, now, rng, id, !!c.perms?.toys);
                return next.said.length ? done(next.state, `Strike for ${args.kind}. ${next.said.join(", ")}.`) : refuse("Strikes aren't counted by kind. `!strikes on` starts it.");
            }
            const held = locked(kinds?.by);
            if (held) return held;
            if (args.choice === "off") return done(withFx(state, { kinds: undefined }), "Strikes aren't counted by kind now.");
            const base = kinds ?? { by: id, count: {}, ladder: {} };
            if (args.choice === "on") return done(withFx(state, { kinds: base }), `Strikes are counted by kind: ${STRIKE_KINDS.join(", ")}.`);
            if (args.ladder && /\b(?:wand|feather|paddle|icecube|candle)\b/.test(args.ladder)) {
                const toys = need("toys");
                if (toys) return toys;
            }
            const ladder = args.off ? less(base.ladder, args.kind!) ?? {} : { ...base.ladder, [args.kind!]: args.ladder };
            return done(withFx(state, { kinds: { ...base, ladder } }), args.off ? `No more ladder for ${args.kind}.` : `Ladder set for ${args.kind}.`);
        }
        case "strikecard": {
            const { card } = fx;
            if (!args.count && !args.off) return done(state, card ? `Strike card ${dots(card.stamps, card.size)}` : "There's no strike card.");
            const denied = need("punish") ?? locked(card?.by) ?? (args.punishment && isRunningToy(args.punishment) ? need("toys") : null);
            if (denied) return denied;
            if (args.off) return card ? done(withFx(state, { card: undefined }), "The strike card is torn up.") : refuse("There's no strike card.");
            const next = { by: id, size: args.count!, stamps: Math.min(card?.stamps ?? 0, args.count! - 1), back: args.punishment!, ms: args.times?.[0] ?? 5 * MINUTE };
            return done(withFx(state, { card: next }), `A strike card with ${next.size} holes: ${PUNISHMENT_LABELS[next.back]} for ${formatDuration(next.ms)} when it is full.`);
        }
        case "path": {
            const path = state.collarFx?.path;
            if (!args.times && !args.off) {
                if (!path || !state.collar) return done(state, "This collar has no path.");
                const left = (level: string) => { const ms = pathLeft(state, level, now); return ms ? `${formatDuration(Math.max(MINUTE, ms))} to go` : "earned"; };
                return done(state, `Collar path: leather, steel (${left("steel")}), custom (${left("custom")}).`);
            }
            const denied = collared();
            if (denied) return denied;
            if (args.off) return done({ ...state, collarFx: { ...state.collarFx, path: undefined } }, "The collar has no path now.");
            const [steelMs, customMs] = args.times!;
            return done({ ...state, collarFx: { ...state.collarFx, path: { by: id, steelMs, customMs } } }, `Collar path: steel after ${formatDuration(steelMs)} in this collar, custom after ${formatDuration(customMs)}.`);
        }
        case "notch": {
            const denied = need("restrain") ?? collared();
            if (denied) return denied;
            const notch = args.count as 1 | 2 | 3;
            const notches = args.off ? less(state.collarFx?.notches, String(notch)) : { ...state.collarFx?.notches, [notch]: args.piece };
            return done({ ...state, collarFx: { ...state.collarFx, notches } }, args.off ? `Notch ${notch} does nothing extra.` : `Notch ${notch} also puts on ${RESTRAINT_NAMES[args.piece!]}. \`!collar tight ${notch}\` reaches it.`);
        }
        case "suggest": {
            const offered = pickThree(state, now, c.perms, rng);
            if (!offered.length) return refuse("You aren't allowed anything I could suggest.");
            return done(withFx(state, { offered }), ["**Three that suit them now**", ...offered.map((line, i) => `${i + 1}. \`${line}\``), "`!surprise 1` sends one, `!surprise` picks for you."].join("\n"));
        }
        case "surprise": {
            const line = args.count ? fx.offered?.[args.count - 1] : pickThree(state, now, c.perms, rng)[0];
            if (!line) return refuse(args.count ? "Send `!suggest` first." : "You aren't allowed anything I could pick.");
            return { ...done(state, ""), run: line };
        }
        case "pattern": {
            if (!fxOn(state, "patterns", now)) return refuse("Nobody is playing that. `!fx patterns on` starts it.");
            const running = liveToys(state, now);
            if (!running.length) return refuse("No toy is running.");
            const wait = (fx.guessedAt ?? -Infinity) + GUESS_WAIT_MS - now;
            if (wait > 0) return refuse(`You guessed already. Again in ${formatDuration(wait)}.`);
            const found = running.find(toy => toy.pattern === args.pattern);
            if (!found) return done(withFx(state, { guessedAt: now }), "That isn't it.");
            return done({ ...state, toys: state.toys!.filter(toy => toy !== found) }, "That's it: it stops early.");
        }
    }
}

function switched(state: GagState, name: FxName, held: FxOn | undefined): GagState {
    if (specOf(name).collar) {
        const on = held ? { ...state.collarFx?.on, [name]: held } : less(state.collarFx?.on, name);
        return { ...state, collarFx: { ...state.collarFx, on, ...name === "leash" ? { reach: undefined } : {} } };
    }
    const on = held ? { ...state.fx?.on, [name]: held } : less(state.fx?.on, name);
    // a plain replacement keeps what it had counted
    return withFx(state, { on, ...held ? {} : LEFT_BY[name] });
}

/** how fast you typed lately, as steps of strength: slow and careful is lighter, fast is stronger */
export function typingStep(perSecond: number): number {
    if (perSecond <= 0) return 0;
    return perSecond < 1.5 ? -2 : perSecond < 3 ? -1 : perSecond < 5 ? 0 : perSecond < 7 ? 1 : perSecond < 9 ? 2 : 3;
}
export const setTyping = (perSecond: number) => { live.typing = typingStep(perSecond); };

/** how long a key turns, in clicks: one more each time the lock is twice as long */
export const keyClicks = (ms: number | null) => ms === null ? 10 : 2 + Math.max(0, Math.round(Math.log2(Math.max(1, ms / (5 * MINUTE)))));
