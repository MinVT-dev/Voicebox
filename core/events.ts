/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { wearAdd } from "./adapt";
import { outOf, talkLeft } from "./budget";
import { fxRestraints, gagExtra, pastLeash, ropedOff } from "./fx";
import { GAG_IDS, resolveLayers } from "./gags";
import { activeGag, cornered, listsPlace, putSoftGag } from "./lock";
import { formatDuration } from "./text";
import {
    Blocker, CHOKER_LIMITS, CondRule, Effect, GagSetup, GagState, HOUR, INFLATE_EASE_MS, MAX_INTENSITY, MAX_STACK, MINUTE, MODE_PROTOCOL,
    MODE_RESTRAINTS, Place, Protocol, PUNISHED_BLOCKERS, PUNISHED_SLOW_SECONDS, PUNISHED_WORD_LIMIT, RESTRAINT_BLOCKERS,
    RESTRAINTS, Restraints, Rules, SHACKLE_HOPS, STEEL_CHOKER, SurpriseKind, WEEKEND_HOUR
} from "./types";

/** Gags that really do garble, for shuffles and effects. Mild ones would be a reward. */
export const STRONG_GAGS = [
    "muffled", "bubble", "muted", "gobble", "dildo", "reverse-dildo", "ball", "ring", "tape", "mask",
    "dog", "cow", "bunny", "duck", "redacted", "emoji", "panel", "latex", "muzzle", "cleave", "stuffed", "mime"
];

export function randomGags(count: number, rng: () => number, avoid: string[] = []): string[] {
    const pool = STRONG_GAGS.filter(id => !avoid.includes(id));
    return Array.from({ length: Math.min(count, pool.length) }, () => pool.splice(Math.floor(rng() * pool.length), 1)[0]);
}

// "from" delays an effect, which is how mummification wraps one item at a time
const live = (effects: Effect[] | undefined, now: number) => (effects ?? []).filter(e => e.until > now && (e.from ?? 0) <= now);

/** Everything temporary that is running, whether a lock carries it or not. */
export const allEffects = (state: GagState, now: number) => live([...state.lock?.effects ?? [], ...state.timed ?? []], now);

/** The gag as it is right now: crept up, and with whatever is temporarily stacked on it. */
export function effectiveGag(gag: GagSetup, effects: Effect[] | undefined, now: number): GagSetup {
    const layers = [...gag.layers];
    const { creep } = gag;
    // creeping gags start at 1 and climb; tightening still raises them further
    let intensity = creep ? Math.min(MAX_INTENSITY, gag.intensity + Math.floor(Math.max(0, now - creep.since) / creep.everyMs)) : gag.intensity;
    for (const effect of live(effects, now)) {
        if (effect.type === "intensity") intensity = Math.min(MAX_INTENSITY, intensity + effect.amount);
        if (effect.type !== "layer") continue;
        if (layers.length < MAX_STACK) layers.push(effect.layer);
        else layers[MAX_STACK - 1] = effect.layer;
    }
    return { ...gag, layers, intensity };
}

/** Levels on or off a gag: what loosening took off is given back before its own strength rises. */
export function tightenGag<G extends GagSetup>(gag: G, steps: number): G {
    const slack = gag.slack ?? 0;
    const taken = Math.min(slack, steps);
    return { ...gag, slack: slack - taken, intensity: Math.min(MAX_INTENSITY, gag.intensity + steps - taken) };
}

/** How swollen an inflatable gag is: one step a message, one back for each long enough silence. */
export function pressure(sent: number[] | undefined, now: number, easeMs = INFLATE_EASE_MS): number {
    const eased = (level: number, from: number, to: number) => Math.max(0, level - Math.floor((to - from) / easeMs));
    let level = 0;
    let last: number | undefined;
    for (const at of sent ?? []) {
        level = (last === undefined ? 0 : eased(level, last, at)) + 1;
        last = at;
    }
    return last === undefined ? 0 : eased(level, last, now);
}

/** The gag with everything that changes it right now. locked: whether the lock reaches this place. */
export function wornGag(state: GagState, gag: GagSetup, locked: boolean, now: number): GagSetup {
    const worn = effectiveGag(gag, [...locked ? state.lock?.effects ?? [] : [], ...state.timed ?? []], now);
    // a strike muffle gags a step harder for each strike, an inflatable one for each recent message
    const muffle = locked && effectiveRestraints(state, now).strikemuffle ? state.lock?.strikes ?? 0 : 0;
    const swell = worn.layers.includes("inflatable") ? pressure(state.sent, now) : 0;
    const full = Math.min(MAX_INTENSITY, worn.intensity + muffle + swell + wearAdd(state, locked) + gagExtra(state, worn.layers, now));
    const intensity = Math.max(1, full - (gag.slack ?? 0));
    return intensity === worn.intensity ? worn : { ...worn, intensity };
}

export const isSteel = (state: GagState) => !!state.collar && state.collarLevel === "steel";

/** the rules of a custom collar, which only count while it's on */
const builtRules = (state: GagState) => state.collar && state.collarLevel === "custom" ? state.collarRules : undefined;

/** Whether everybody but the holder can only add: a steel collar, a built one that says so, or your own switch. */
/** whether this one owns the collar you're wearing: who put it on, or the other of your pair */
export const holdsCollar = (state: GagState, id: string | undefined) =>
    !!id && !!state.collar && (state.collar === id || state.collarCo === id || state.collarCo2 === id);

/** the other of your pair when `by` puts a collar on; a pair is two keyholders */
export function pairedOwner(pair: string | undefined, by: string, holders: string[] | undefined): string | undefined {
    const ids = [...new Set(pair?.match(/\d+/g))];
    const other = ids.length === 2 && ids.includes(by) ? ids.find(id => id !== by) : undefined;
    return other && holders?.includes(other) ? other : undefined;
}

export const holderOnlyCollar = (state: GagState, always = false) =>
    !!state.collar && (always || isSteel(state) || !!builtRules(state)?.hold);

/** Arms bound: your own commands don't work. */
export function armsBound(state: GagState, now: number): boolean {
    const on = effectiveRestraints(state, now);
    return on.straitjacket || on.armbinder;
}

/** What still works with your arms bound: the ways out and the questions. */
export const worksBound = (name: string, action?: string) =>
    ["safeword", "help", "status", "revoke", "why", "untie", "unbuckle", "fits", "pattern"].includes(name) || (name === "keyholder" && action !== "add") || (name === "toy" && action === "stop");

/** 0 when no choker is on, otherwise 1 to 3. Each choker punishment on top tightens it a level. */
export function chokerLevel(state: GagState, now: number): number {
    const own = Math.max(state.restraints.choker ? state.chokerLevel ?? 1 : 0, isSteel(state) ? STEEL_CHOKER : 0,
        state.collar ? state.collarTight ?? 0 : 0, builtRules(state)?.choker ?? 0);
    const added = allEffects(state, now).filter(e => e.type === "restraint" && e.restraint === "choker").length;
    return Math.min(CHOKER_LIMITS.length, own + added);
}

export const sentLastHour = (state: GagState, now: number) => (state.sent ?? []).filter(at => now - at < HOUR).length;

/** Voice permission holds the mic except inside a window a keyholder granted. */
export function micHeld(state: GagState, now: number): boolean {
    const restraints = effectiveRestraints(state, now);
    return restraints.voice || restraints.soundonly || (restraints.hush && !allEffects(state, now).some(e => e.type === "speak"))
        // a talk budget or the day's voice allowance used up
        || (restraints.talkbudget && talkLeft(state, now) <= 0) || outOf(state, now).voice;
}

export interface Hold { reason: string; penalty?: "confinement" | "blocked"; }

/** The kennel or leash holding you to one channel, if any. */
export function pinnedTo(state: GagState, now: number) {
    return allEffects(state, now).find((e): e is Effect & { type: "pin"; } => e.type === "pin");
}

/** The one channel left to you once the shackles' hourly channel changes are used up. */
export function shackled(state: GagState, now: number): string | undefined {
    if (!effectiveRestraints(state, now).shackles) return;
    return (state.hops ?? []).filter(at => now - at < HOUR).length >= SHACKLE_HOPS ? state.shackledAt : undefined;
}

/** Whether curfew hours, your own or a keyholder's, are running. */
export function curfewNow(state: GagState, now: number, own = ""): boolean {
    const { keyCurfew } = state;
    const texts = [own, keyCurfew && now < keyCurfew.until ? keyCurfew.text : ""].filter(Boolean);
    return texts.some(text => !!activeWindow(parseSchedule(text).windows, new Date(now)));
}

/** What stops anything at all being sent here, gag or no gag: corner, curfew, kennel, leash, shackles, spreader bar, belt. */
export function holdOn(state: GagState, place: Place, now: number, excluded: string[], curfew = ""): Hold | null {
    if (listsPlace([...excluded, ...state.lock?.excluded ?? []], place)) return null;
    if (curfewNow(state, now, curfew)) return { reason: "Curfew: you're silent until it ends." };
    if (state.bedtime && !place.keyholderDm && activeWindow(parseSchedule(state.bedtime).windows, new Date(now)))
        return { reason: "Bedtime: only your keyholders' DMs are open." };
    const { stay } = state;
    if (stay && now < stay.until && place.channelId !== stay.channelId && place.parentId !== stay.channelId)
        return { reason: "Stay put: reply where you were pulled first." };
    if (state.collar && state.presentDue && !holdsCollar(state, place.dmWith))
        return { reason: "Present yourself first: only your collar holder's DM is open until you write there." };
    if (outOf(state, now).screen && !place.keyholderDm)
        return { reason: "You're out of screen time for today: only your keyholders' DMs are open." };

    const until = cornered(state, now);
    if (until) return { reason: `You're in the corner for another ${formatDuration(until - now)}.` };

    const restraints = effectiveRestraints(state, now);
    const locked = !!state.lock;
    const elsewhere = (channelId: string) => place.channelId !== channelId && place.parentId !== channelId;
    const pin = pinnedTo(state, now);
    if (pin && elsewhere(pin.channelId))
        return { reason: pin.pin === "kennel" ? "Kennel: you can only talk where you're kept." : "Leash: you can only talk where you're tied.", penalty: locked ? "confinement" : undefined };
    const last = shackled(state, now);
    if (last && elsewhere(last)) return { reason: "Shackles: you've used your channel changes for this hour.", penalty: locked ? "confinement" : undefined };
    if (restraints.spreader && state.anchor && !state.pass && place.guildId && place.guildId !== state.anchor)
        return { reason: "Spreader bar: you can only talk in the server you're held in.", penalty: locked ? "confinement" : undefined };
    if (restraints.isolation && !place.keyholderDm)
        return { reason: "Isolation: only your keyholders' DMs are open.", penalty: locked ? "confinement" : undefined };
    if (restraints.chastity && place.nsfw)
        return { reason: "Chastity belt: age-restricted channels are locked.", penalty: locked ? "blocked" : undefined };
    if (!place.keyholderDm) {
        const rope = ropedOff(state, [place.channelId, place.parentId]);
        const sign = rope?.why ? ` The sign says: ${rope.why}` : "";
        if (rope) return { reason: `Velvet rope: this channel is roped off.${sign}` };
        const reach = pastLeash(state, place.channelId, now);
        if (reach !== undefined) return { reason: `Short leash: it only reaches the chats you already talked in, ${reach} of them.` };
    }
    return null;
}

/** Whether words of your own may go out here untouched. Commands carrying text are only built if so. */
export const speaksFreely = (state: GagState, place: Place, now: number, excluded: string[], curfew = "") =>
    !activeGag(state, place, now) && !holdOn(state, place, now, excluded, curfew);

const strictest = (...values: number[]) => Math.min(...values.filter(v => v > 0), Infinity);

/** The rules that only apply sometimes and do so here and now: every condition of one has to hold. */
export function condRulesHere(state: GagState, place: Place, now: number): CondRule[] {
    return (state.condRules ?? []).filter(({ by, where, dm, hours }) =>
        (!where || (where.kind === "server" ? place.guildId === where.id : [place.channelId, place.parentId].includes(where.id)))
        && (!dm || place.dmWith === by)
        && (!hours || !!activeWindow(parseSchedule(hours).windows, new Date(now))));
}

/**
 * The rules in force: the lock's own (or the casual ones), the keyholder's, and any punishment's. With a place, also the
 * ones that only apply there; of two that can't both hold, like two endings, the one for this place counts.
 */
export function effectiveRules(state: GagState, base: Rules, now: number, place?: Place): Rules {
    const key = state.keyRules;
    const here = place ? condRulesHere(state, place, now).map(rule => rule.rules) : [];
    const first = <K extends "ending" | "opening" | "emoji" | "signoff" | "title">(name: K) => here.find(rules => rules[name])?.[name];
    const effects = live(state.lock?.effects, now).filter(e => e.type === "rule");
    const has = (rule: "slow" | "wordlimit") => effects.some(e => e.type === "rule" && e.rule === rule);
    const words = strictest(base.wordLimit, key?.wordLimit ?? 0, ...here.map(rules => rules.wordLimit ?? 0), has("wordlimit") ? PUNISHED_WORD_LIMIT : 0);
    const ration = strictest(base.ration ?? 0, key?.ration ?? 0);
    const letters = strictest(base.letters ?? 0, key?.letters ?? 0);
    return {
        forbidden: [...base.forbidden, ...key?.forbidden ?? [], ...here.flatMap(rules => rules.forbidden)],
        forbiddenAction: base.forbiddenAction,
        ending: first("ending") ?? key?.ending ?? base.ending,
        opening: first("opening") ?? key?.opening ?? base.opening,
        slowSeconds: Math.max(base.slowSeconds, key?.slowSeconds ?? 0, ...here.map(rules => rules.slowSeconds ?? 0), has("slow") ? PUNISHED_SLOW_SECONDS : 0),
        wordLimit: words === Infinity ? 0 : words,
        ration: ration === Infinity ? 0 : ration,
        letters: letters === Infinity ? 0 : letters,
        protocol: [...new Set<Protocol>([...base.protocol ?? [], ...key?.protocol ?? [], ...here.flatMap(rules => rules.protocol ?? []), ...isSteel(state) ? ["thirdperson" as const] : [],
            ...modeOf(state) ? MODE_PROTOCOL[modeOf(state)!] : [], ...builtRules(state)?.protocol ?? []])],
        emoji: first("emoji") ?? key?.emoji ?? base.emoji,
        signoff: first("signoff") ?? key?.signoff ?? base.signoff,
        title: first("title") ?? state.dayTitle?.title ?? key?.title ?? base.title
    };
}

/** locked: whether the lock reaches the place being asked about. Restraints block either way. */
export function effectiveBlockers(state: GagState, now: number, locked = !!state.lock): Blocker[] {
    const restraints = effectiveRestraints(state, now);
    const worn = RESTRAINTS.flatMap(r => restraints[r] ? RESTRAINT_BLOCKERS[r] ?? [] : []);
    const lock = locked ? state.lock : null;
    const punished = live(lock?.effects, now).some(e => e.type === "block") ? PUNISHED_BLOCKERS : [];
    return [...new Set([...lock?.blockers ?? [], ...punished, ...worn])];
}

export function effectiveRestraints(state: GagState, now: number): Restraints {
    const restraints = { ...state.restraints };
    for (const effect of allEffects(state, now)) {
        if (effect.type === "restraint") restraints[effect.restraint] = true;
    }
    // what a steel collar holds you to
    if (isSteel(state)) restraints.meek = restraints.nopings = restraints.choker = true;
    // the weekend's outfit, while it is the weekend
    if (state.weekend && isWeekend(now)) for (const key of state.weekend) restraints[key] = true;
    // and what the holder's mode and a tightened collar add
    const mode = modeOf(state);
    if (mode) for (const key of MODE_RESTRAINTS[mode]) restraints[key] = true;
    if (state.collar && state.collarTight) restraints.choker = true;
    const built = builtRules(state);
    if (built) for (const key of built.restraints) restraints[key] = true;
    if (built?.choker) restraints.choker = true;
    if (state.fx || state.collarFx) for (const key of fxRestraints(state, restraints, now)) restraints[key] = true;
    // a sack is a hood, mitts and muffled ears in one, and comes off as one
    if (restraints.sack) restraints.hood = restraints.mitts = restraints.muffled = true;
    return restraints;
}

/** From Saturday morning to Monday morning, by the clock here. */
function isWeekend(now: number): boolean {
    const day = new Date(now - WEEKEND_HOUR * HOUR).getDay();
    return day === 6 || day === 0;
}

/** The holder's mode, which only counts while their collar is on. */
const modeOf = (state: GagState) => state.collar ? state.collarMode : undefined;

function surpriseEffect(kind: SurpriseKind, until: number, rng: () => number): Effect {
    return kind === "gag"
        ? { type: "layer", layer: randomGags(1, rng)[0], until, source: "surprise" }
        : { type: "restraint", restraint: kind, until, source: "surprise" };
}

/** Expires effects, shuffles the gag and rolls for surprises. */
export function tickEvents(state: GagState, now: number, rng: () => number): { state: GagState; notices: string[]; } {
    let { lock } = state;
    const notices: string[] = [];
    if (!lock) return { state, notices };

    lock = { ...lock, effects: live(lock.effects, now) };

    if (lock.shuffleMs > 0 && now - lock.lastShuffleAt >= lock.shuffleMs) {
        const layers = randomGags(lock.gag.layers.length, rng, lock.gag.layers);
        lock = { ...lock, gag: { ...lock.gag, layers }, lastShuffleAt: now };
        notices.push("Shuffle: your gag changed.");
    }

    const { surprise } = lock;
    if (surprise.everyMs > 0 && surprise.kinds.length) {
        // capped, so time spent closed never turns into a certain surprise
        const elapsed = Math.min(MINUTE, Math.max(0, now - lock.lastSurpriseAt));
        if (rng() < elapsed / surprise.everyMs) {
            const kind = surprise.kinds[Math.floor(rng() * surprise.kinds.length)];
            lock = { ...lock, effects: [...lock.effects, surpriseEffect(kind, now + surprise.durationMs, rng)] };
            notices.push(`Surprise: ${kind === "gag" ? "an extra gag" : kind} for ${formatDuration(surprise.durationMs)}.`);
        }
        lock = { ...lock, lastSurpriseAt: now };
    }

    return { state: { ...state, lock }, notices };
}

export interface ScheduleWindow {
    /** 0 is Sunday */
    days: number[];
    /** minutes after midnight */
    start: number;
    end: number;
    layers: string[];
}

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

function parseDays(text: string): number[] | null {
    const days: number[] = [];
    for (const part of text.toLowerCase().split(",")) {
        const [from, to = from] = part.split("-").map(name => DAYS.indexOf(name));
        if (from < 0 || to < 0) return null;
        for (let day = from; ; day = (day + 1) % 7) {
            days.push(day);
            if (day === to) break;
        }
    }
    return days;
}

/** "mon-fri 22:00-23:30 ball; sat,sun 10:00-12:00" */
export function parseSchedule(text: string): { windows: ScheduleWindow[]; errors: string[]; } {
    const windows: ScheduleWindow[] = [];
    const errors: string[] = [];

    for (const entry of text.split(/[;\n]/).map(e => e.trim()).filter(Boolean)) {
        const match = /^(?:([a-z,-]+)\s+)?(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})((?:\s+[\w-]+)*)$/i.exec(entry);
        const days = match?.[1] ? parseDays(match[1]) : [0, 1, 2, 3, 4, 5, 6];
        const [startHour, startMinute, endHour, endMinute] = match?.slice(2, 6).map(Number) ?? [];
        const layers = match?.[6]?.trim().toLowerCase().split(/\s+/).filter(Boolean) ?? [];
        const start = startHour * 60 + startMinute;
        const end = endHour * 60 + endMinute;
        const valid = match && days && startHour < 24 && endHour < 24 && startMinute < 60 && endMinute < 60
            && start !== end && layers.every(id => GAG_IDS.has(id));

        if (valid) windows.push({ days, start, end, layers });
        else errors.push(entry);
    }
    return { windows, errors };
}

export function activeWindow(windows: ScheduleWindow[], date: Date) {
    const minute = date.getHours() * 60 + date.getMinutes();
    const at = (dayOffset: number, minutes: number) =>
        new Date(date.getFullYear(), date.getMonth(), date.getDate() + dayOffset, 0, minutes);

    for (const window of windows) {
        const overnight = window.start > window.end;
        // days name the day a window starts on, so the early hours belong to yesterday
        for (const offset of overnight ? [0, -1] : [0]) {
            if (!window.days.includes(at(offset, 0).getDay())) continue;
            const startsAt = at(offset, window.start);
            const endsAt = at(offset + (overnight ? 1 : 0), window.end);
            if (date >= startsAt && date < endsAt && (offset === 0 ? minute >= window.start : true))
                return { key: `${startsAt.getTime()}/${endsAt.getTime()}`, endsAt: endsAt.getTime(), layers: window.layers };
        }
    }
    return null;
}

export interface ScheduleOptions {
    defaultGag: string;
    intensity: number;
    excluded: string[];
    rng: () => number;
}

/** Puts on the scheduled casual gag, once per window. Locks are never touched. */
export function tickSchedule(state: GagState, schedule: string, now: number, options: ScheduleOptions): GagState {
    if (state.lock) return state;
    const window = activeWindow(parseSchedule(schedule).windows, new Date(now));
    if (!window || state.scheduleKey === window.key) return state;

    const next = { ...state, scheduleKey: window.key };
    // a gag you put on everywhere yourself is not replaced
    if (state.soft.some(g => g.scope.kind === "everywhere" && !g.scheduled && (!g.expiresAt || g.expiresAt > now))) return next;

    return putSoftGag(next, {
        ...resolveLayers(window.layers, options.defaultGag, options.rng),
        intensity: options.intensity,
        scope: { kind: "everywhere" },
        expiresAt: window.endsAt,
        excluded: options.excluded,
        scheduled: true
    });
}
