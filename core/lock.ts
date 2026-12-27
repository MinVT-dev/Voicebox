/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { plural } from "./format";
import { formatDuration } from "./text";
import {
    Blocker, collarOf, CustomGag, DAY, GagSetup, GagState, HARD_MAX_MS, HISTORY_LIMIT, Lock, LockLevel, LONGEST_MS, MINUTE,
    noCollar, noToys, Padlock, Penalties, Place, ROULETTE_EVERY_MS, ROULETTE_STEP_MS, Rules, Scope, SoftGag, STILL_MS, Surprise, unbound,
    Work
} from "./types";

export interface LockRequest {
    level: LockLevel;
    padlock: Padlock;
    durationMs?: number;
    hardMs: number;
    gag: GagSetup;
    scope: Scope;
    excluded: string[];
    blockers: Blocker[];
    confinement: string[];
    rules: Rules;
    penalties: Penalties;
    peekAllowed: boolean;
    custom: CustomGag;
    vocabulary: string[];
    startedBy: string;
    hasKeyholders: boolean;
    shuffleMs?: number;
    surprise?: Surprise;
    work?: Work;
    creepMs?: number;
    tunnel?: boolean;
    noSafeword?: boolean;
    twoKeys?: boolean;
    keys?: number;
    /** combination padlock: the digits, which are only ever kept hashed */
    code?: string;
    /** quota padlock: messages to send */
    quota?: number;
}

/** Enough to keep the digits out of the settings file. Anyone determined can still try them all. */
export function hashCode(code: string, salt: string): string {
    let hash = 2166136261;
    for (const ch of `${salt}:${code}`) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
    return (hash >>> 0).toString(36);
}

/** What a lock has collected since it started. Also fills the gaps in locks saved before a field existed. */
const freshProgress = (now: number) => ({
    effects: [],
    strikes: 0,
    counts: {},
    workedMs: 0,
    work: { phrase: "", lines: 0, rewardMs: 0 },
    shuffleMs: 0,
    lastShuffleAt: now,
    surprise: { everyMs: 0, durationMs: 0, kinds: [] },
    lastSurpriseAt: now
});

export type Result<T> = { ok: true; value: T; } | { ok: false; reason: string; };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function createLock(request: LockRequest, now: number, id: string): Result<Lock> {
    const { padlock, durationMs, hardMs, hasKeyholders, creepMs, code, quota, ...rest } = request;
    const needsKeyholder = padlock === "keyholder" || padlock === "both" || padlock === "code";
    const needsTimer = padlock !== "keyholder" && padlock !== "code" && padlock !== "quota";

    if (needsKeyholder && !hasKeyholders)
        return { ok: false, reason: "Add a keyholder first (right-click a user), or use a timer lock." };
    if (needsTimer && !(durationMs && durationMs > 0))
        return { ok: false, reason: "This lock needs a time, like 30m or 2h." };
    if (padlock === "code" && !/^\d{3,8}$/.test(code ?? ""))
        return { ok: false, reason: "A code lock needs a code of 3 to 8 digits." };
    if (padlock === "quota" && !(quota! >= 1 && quota! <= 2000))
        return { ok: false, reason: "A quota lock needs a number of messages, from 1 to 2000." };

    const hard = clamp(hardMs, MINUTE, LONGEST_MS);
    const extra = padlock === "code" ? { codeHash: hashCode(code!, id), codeTries: 0 }
        : padlock === "quota" ? { quotaLeft: quota }
            : padlock === "ice" ? { totalMs: Math.min(durationMs!, hard) }
                : padlock === "roulette" ? { lastRouletteAt: now } : {};
    return {
        ok: true,
        value: {
            ...freshProgress(now),
            ...rest,
            ...extra,
            gag: creepMs ? { ...rest.gag, intensity: 1, creep: { since: now, everyMs: creepMs } } : rest.gag,
            id,
            padlock,
            startedAt: now,
            hardReleaseAt: now + hard,
            remainingMs: needsTimer ? Math.min(durationMs!, hard) : null,
            lastSeenAt: now,
            penaltyMs: 0,
            addedBy: {}
        }
    };
}

/** Ends the lock, remembers that it ended and drops the restraints that went with it. */
export function releaseLock(state: GagState, endedBy: string, now: number): GagState {
    const { lock } = state;
    if (!lock) return state;

    const entry = { at: now, level: lock.level, padlock: lock.padlock, durationMs: now - lock.startedAt, endedBy };
    return {
        ...state,
        ...unbound(),
        // the collar is its own bond: it has its own time limit and stays when a lock ends
        ...collarOf(state),
        lock: null,
        released: [...state.released, lock.id].slice(-100),
        log: { ...state.log, history: [entry, ...state.log.history].slice(0, HISTORY_LIMIT) }
    };
}

/**
 * Whether the collar on now stays through the safeword: a steel one, unless the wearer switched that off while free.
 * One put on before it was recorded counts too; a collar of your own never does.
 */
export const proofHolds = (state: GagState) =>
    !!state.collar && state.collarLevel === "steel" && (state.collarProof ?? state.proofSteel !== false);

/** What a safeword-proof steel collar keeps: itself, its steel rules and its looks. Everything else on it goes. */
const proofCollar = (state: GagState): Partial<GagState> => {
    if (!proofHolds(state)) return {};
    const { collar, collarUntil, collarStart, collarLevel, collarProof: proof, collarColour, collarName, collarStyle, bellTone, reportedAt, reportBase } = state;
    return { collar, collarUntil, collarStart, collarLevel, collarProof: proof, collarColour, collarName, collarStyle, bellTone, reportedAt, reportBase };
};

/**
 * The safeword: every gag, lock and restraint goes. Only the history stays, and a steel collar the wearer chose
 * to have outlast it. everything: the software broke, so that goes too.
 */
export function releaseEverything(state: GagState, now: number, everything = false): GagState {
    const kept = everything ? {} : proofCollar(state);
    return { ...releaseLock(state, "safeword", now), ...unbound(), ...kept, soft: [], letters: [] };
}

/** Whether the safeword works. A lock keeps whatever was set when it started. */
export function safewordWorks(state: GagState): boolean {
    return state.lock ? !state.lock.noSafeword : !state.safewordOff;
}

/** When corner time ends, or 0 when you aren't in the corner. */
export function cornered(state: GagState, now: number): number {
    const ends = [...state.lock?.effects ?? [], ...state.timed ?? []]
        .filter(e => e.type === "corner" && e.until > now).map(e => e.until);
    return ends.length ? Math.max(...ends) : 0;
}

/** Anything at all on you: a lock, a gag, a restraint, even one still being wrapped on, or a collar. */
export const isWearing = (state: GagState, now: number) =>
    !!state.lock || !!state.collar || !!cornered(state, now) || state.soft.some(g => !g.expiresAt || g.expiresAt > now)
    || Object.values(state.restraints).some(Boolean)
    // a window to speak in is the one temporary thing that holds nothing back
    || !!state.timed?.some(e => e.until > now && e.type !== "speak");

/**
 * Advances time. activeMs is how long the plugin was really running since the last tick, so a
 * closed or sleeping client does not count towards the timer. The hard release is wall clock.
 */
export function tickState(state: GagState, now: number, activeMs: number, rng: () => number = Math.random): GagState {
    const soft = state.soft.filter(g => !g.expiresAt || g.expiresAt > now);
    let next = soft.length === state.soft.length ? state : { ...state, soft };
    const timed = next.timed?.filter(e => e.until > now);
    if (timed && timed.length !== next.timed!.length) next = { ...next, timed };
    next = countCollar(next, now);
    if (next.collar) {
        // like a lock, a collar always ends; one put on before it had a limit gets a day
        if (next.collarUntil === undefined) next = { ...next, collarUntil: now + DAY };
        else if (now >= next.collarUntil) next = addEvent({ ...next, ...noCollar(), ...noToys() }, "The collar fell off: its time was up.", now);
    }
    // one from before this was kept counts as having gone on as early as it could have
    if (next.collar && next.collarStart === undefined) next = { ...next, collarStart: next.collarUntil! - HARD_MAX_MS };
    // and every one has an end that can be told, whatever was written
    if (next.collar && next.collarUntil! > next.collarStart! + LONGEST_MS) next = { ...next, collarUntil: next.collarStart! + LONGEST_MS };
    // strikes fade with quiet
    const fadeMs = (next.lock?.penalties.fadeMin ?? 0) * MINUTE;
    if (next.lock && fadeMs && next.lock.strikes > 0 && now - (next.lock.lastStrikeAt ?? next.lock.startedAt) >= fadeMs)
        next = { ...next, lock: { ...next.lock, strikes: next.lock.strikes - 1, lastStrikeAt: now } };

    const { lock } = next;
    if (lock) {
        // a stillness padlock stands still itself while you are talking
        const counts = lock.padlock !== "still" || now - (lock.lastSpokeAt ?? -Infinity) >= STILL_MS;
        let remainingMs = lock.remainingMs === null ? null : lock.remainingMs - (counts ? Math.max(0, activeMs) : 0);
        if (now >= lock.hardReleaseAt) return releaseLock(next, "hard release", now);
        if (remainingMs !== null && remainingMs <= 0) {
            // with a release line, the lock waits at zero for it; the hard release still ends it
            if (!lock.releaseLine) return releaseLock(next, "timer", now);
            remainingMs = 0;
        }
        next = { ...next, lock: { ...lock, remainingMs, lastSeenAt: now } };

        // roulette: every so often the time jumps, up or down, never past the hard release or under a minute
        if (lock.padlock === "roulette" && remainingMs !== null && now - (lock.lastRouletteAt ?? 0) >= ROULETTE_EVERY_MS) {
            const jump = (rng() < 0.5 ? -1 : 1) * Math.max(MINUTE, Math.round(rng() * ROULETTE_STEP_MS));
            const spun = clamp(remainingMs + jump, MINUTE, Math.max(MINUTE, lock.hardReleaseAt - now));
            next = { ...next, lock: { ...next.lock!, remainingMs: spun, lastRouletteAt: now } };
        }
    }

    if (!next.lock && !next.soft.length) return next;
    return { ...next, log: { ...next.log, gaggedMs: next.log.gaggedMs + Math.max(0, activeMs) } };
}

/** A mirror padlock gains the time spent in a call, never past the hard release. */
export function mirrorCall(state: GagState, activeMs: number, now: number): GagState {
    const { lock } = state;
    if (lock?.padlock !== "mirror" || activeMs <= 0) return state;
    const result = adjustTime(lock, activeMs, now);
    return result.ok ? { ...state, lock: result.value.lock } : state;
}

/**
 * Adds up the time a holder's collar has been on you, by the clock, closed Discord included.
 * Time between one wearing and the next isn't counted.
 */
export function countCollar(state: GagState, now: number): GagState {
    const { collar, collarStart, collarUntil } = state;
    if (!collar || collarStart === undefined) return state;
    const until = Math.min(now, collarUntil ?? now);
    // both of your pair are owners, so the days count for each
    const collarDays = { ...state.collarDays };
    for (const id of [collar, state.collarCo, state.collarCo2].filter(Boolean) as string[]) {
        const known = collarDays[id];
        const from = Math.max(known?.at ?? collarStart, collarStart);
        collarDays[id] = { ms: (known?.ms ?? 0) + Math.max(0, until - from), since: known?.since ?? collarStart, at: until };
    }
    return { ...state, collarDays };
}

/** A message went out: it stirs a stillness padlock, unless it was somewhere the lock leaves alone. */
export function spoke(state: GagState, place: Place, now: number): GagState {
    const { lock } = state;
    if (lock?.padlock !== "still" || listsPlace(lock.excluded, place)) return state;
    return { ...state, lock: { ...lock, lastSpokeAt: now } };
}

/** Moves the timer. Never past the hard release, and zero means the lock is due. */
export function adjustTime(lock: Lock, deltaMs: number, now: number): Result<{ lock: Lock; appliedMs: number; }> {
    if (lock.remainingMs === null) return { ok: false, reason: "This lock has no timer." };

    const remainingMs = clamp(lock.remainingMs + deltaMs, 0, Math.max(0, lock.hardReleaseAt - now));
    return { ok: true, value: { lock: { ...lock, remainingMs }, appliedMs: remainingMs - lock.remainingMs } };
}

/** Several keyholders may add time, each with their own cooldown and ceiling. */
export function sharedAdd(lock: Lock, userId: string, ms: number, now: number, cooldownMs: number, capMs: number): Result<{ lock: Lock; appliedMs: number; }> {
    const used = lock.addedBy[userId] ?? { ms: 0, lastAt: -Infinity };
    if (now - used.lastAt < cooldownMs)
        return { ok: false, reason: `Wait ${formatDuration(cooldownMs - (now - used.lastAt))} before adding more.` };

    const allowed = Math.min(ms, capMs - used.ms);
    if (allowed <= 0) return { ok: false, reason: "You've added as much as you can to this lock." };

    const result = adjustTime(lock, allowed, now);
    if (!result.ok) return result;
    const { appliedMs } = result.value;
    const addedBy = { ...lock.addedBy, [userId]: { ms: used.ms + appliedMs, lastAt: now } };
    return { ok: true, value: { lock: { ...result.value.lock, addedBy }, appliedMs } };
}

export function addEvent(state: GagState, text: string, now: number): GagState {
    return { ...state, log: { ...state.log, events: [{ at: now, text }, ...state.log.events].slice(0, HISTORY_LIMIT) } };
}

/**
 * The least a beat has to do when the full one fails: the timer counts down, and the lock ends when it is due. It reads
 * nothing but the lock's own times, so nothing else that is wrong can keep it from ending.
 */
export function plainTick(state: GagState, now: number, activeMs: number): GagState {
    const { lock } = state;
    if (!lock) return state;
    const remainingMs = typeof lock.remainingMs === "number" ? Math.max(0, lock.remainingMs - Math.max(0, activeMs)) : null;
    if (now < lock.hardReleaseAt && (remainingMs !== 0 || lock.releaseLine)) return { ...state, lock: { ...lock, remainingMs, lastSeenAt: now } };
    return { ...state, ...unbound(), ...collarOf(state), lock: null, released: [...state.released, lock.id].slice(-100) };
}

const wholeRules = (rules: Partial<Rules>): Rules => ({
    forbiddenAction: "block", ending: "", slowSeconds: 0, wordLimit: 0, ...rules,
    forbidden: Array.isArray(rules.forbidden) ? rules.forbidden : []
});

/**
 * Checks a stored lock and pulls its deadlines back inside the allowed range, so neither a bad
 * write nor a hand edit can create a lock that outlives the hard maximum.
 */
export function sanitizeLock(value: unknown, now: number): Lock | null {
    const lock = value as Lock | null | undefined;
    if (!lock || typeof lock !== "object") return null;
    if (typeof lock.id !== "string" || (lock.level !== "strict" && lock.level !== "helpless")) return null;
    if (!Number.isFinite(lock.startedAt) || !Number.isFinite(lock.hardReleaseAt)) return null;
    if (lock.remainingMs !== null && !Number.isFinite(lock.remainingMs)) return null;
    if (!Array.isArray(lock.gag?.layers) || !lock.scope || !Array.isArray(lock.excluded) || !Array.isArray(lock.blockers)) return null;
    if (!Array.isArray(lock.confinement) || !lock.rules || !lock.penalties || !lock.addedBy) return null;

    const startedAt = Math.min(lock.startedAt, now);
    const hardReleaseAt = Math.min(lock.hardReleaseAt, startedAt + LONGEST_MS);
    const expired = now >= hardReleaseAt || (lock.remainingMs !== null && lock.remainingMs <= 0 && !lock.releaseLine);
    return expired ? null : { ...freshProgress(now), ...lock, rules: wholeRules(lock.rules), startedAt, hardReleaseAt };
}

/**
 * The lock is stored twice. The newer copy wins; if one has vanished without being released, the
 * other restores it. When neither can be read, there is no lock.
 */
export function reconcileLock(primary: unknown, mirror: unknown, released: string[], now: number) {
    const [a, b] = [primary, mirror].map(copy => {
        const lock = sanitizeLock(copy, now);
        return lock && !released.includes(lock.id) ? lock : null;
    });

    let lock = a ?? b;
    if (a && b && (b.lastSeenAt > a.lastSeenAt || (b.lastSeenAt === a.lastSeenAt && (b.remainingMs ?? 0) > (a.remainingMs ?? 0))))
        lock = b;

    return { lock, restored: !a && !!b };
}

/** Whether a list of channel and server IDs covers this place. */
export function listsPlace(ids: string[], place: Place): boolean {
    return [place.channelId, place.parentId, place.guildId].some(id => !!id && ids.includes(id));
}

export function appliesTo(scope: Scope, excluded: string[], place: Place): boolean {
    if (listsPlace(excluded, place)) return false;
    if (scope.kind === "channel") return scope.id === place.channelId || (!!scope.id && scope.id === place.parentId);
    if (scope.kind === "server") return !!place.guildId && scope.id === place.guildId;
    return true;
}

const SPECIFICITY = { channel: 0, server: 1, everywhere: 2 };
const isLive = (gag: SoftGag, now: number) => !gag.expiresAt || gag.expiresAt > now;

/** Every casual gag still running, in whichever chat it was put on. */
export const casualGags = (state: GagState, now: number) => state.soft.filter(g => isLive(g, now));

export function softGagFor(soft: SoftGag[], place: Place, now: number): SoftGag | undefined {
    return soft
        .filter(g => isLive(g, now) && appliesTo(g.scope, g.excluded ?? [], place))
        .sort((a, b) => SPECIFICITY[a.scope.kind] - SPECIFICITY[b.scope.kind])[0];
}

/** A new gag replaces whatever sat on the same scope, timer included. */
export function putSoftGag(state: GagState, gag: SoftGag): GagState {
    const others = state.soft.filter(g => g.scope.kind !== gag.scope.kind || g.scope.id !== gag.scope.id);
    return { ...state, soft: [...others, gag] };
}

export function removeSoftGags(state: GagState, place: Place): GagState {
    return { ...state, soft: state.soft.filter(g => !appliesTo(g.scope, [], place)) };
}

export interface ActiveGag {
    gag: GagSetup;
    lock: Lock | null;
}

/** What is being worn in this place right now. A lock outranks a casual gag. */
export function activeGag(state: GagState, place: Place, now: number): ActiveGag | null {
    const { lock } = state;
    if (lock && now < lock.hardReleaseAt && appliesTo(lock.scope, lock.excluded, place))
        return { gag: lock.gag, lock };

    const soft = softGagFor(state.soft, place, now);
    return soft ? { gag: soft, lock: null } : null;
}

/** Discord shows this as a countdown that keeps running for whoever reads it. */
const countdown = (at: number) => `<t:${Math.round(at / 1000)}:R>`;

/** Counts and kinds only: a reply must never repeat the words somebody else chose. */
function describeKeyRules({ keyRules }: GagState): string {
    if (!keyRules) return "";
    const parts = [
        keyRules.forbidden.length ? plural(keyRules.forbidden.length, "forbidden word") : "",
        keyRules.opening ? "a required opening" : "",
        keyRules.ending ? "a required ending" : "",
        keyRules.slowSeconds ? `slow mode ${keyRules.slowSeconds}s` : "",
        keyRules.wordLimit ? `${keyRules.wordLimit} words a message` : "",
        keyRules.ration ? `${keyRules.ration} messages an hour` : "",
        keyRules.letters ? `${keyRules.letters} letters an hour` : "",
        keyRules.protocol?.length ? plural(keyRules.protocol.length, "protocol rule") : "",
        keyRules.title ? "a required title" : ""
    ].filter(Boolean);
    return parts.length ? ` Keyholder rules: ${parts.join(", ")}.` : "";
}

/** live: for chat, with running countdowns. Otherwise plain text for tooltips and the panel. */
export function describeState(state: GagState, place: Place, now: number, live = false): string {
    const until = cornered(state, now);
    const corner = !until ? "" : live ? ` In the corner until ${countdown(until)}.` : ` In the corner for ${formatDuration(until - now)}.`;
    return describeWorn(state, place, now, live) + corner;
}

/** Whether how far a lock has come stays untold: a hidden timer, or a mystery padlock. */
export const shareUntold = (lock: Lock): boolean => !!lock.hiddenTimer || lock.padlock === "mystery";
/** Whether the time left stays untold: the same, and an ice padlock, which only shows how much has melted. */
export const timeUntold = (lock: Lock): boolean => shareUntold(lock) || lock.padlock === "ice";

/** How the lock ends, saying no more than its padlock lets on. */
export function describeEnd(lock: Lock, now: number, live: boolean): string {
    const left = lock.remainingMs;
    if (lock.padlock === "code") return "until the code is entered";
    if (lock.padlock === "quota") return `until ${plural(lock.quotaLeft!, "more message")} ${lock.quotaLeft === 1 ? "is" : "are"} sent`;
    if (left === null) return "until a keyholder releases it";
    if (lock.releaseLine && left <= 0) return "until the release line is typed";
    if (lock.hiddenTimer) return "for a hidden length of time";
    if (lock.padlock === "still") return `after ${formatDuration(left)} more of quiet`;
    if (lock.padlock === "mirror") return `in ${formatDuration(left)}, plus any time you spend in calls`;
    if (lock.padlock === "mystery") return "for a mystery length of time";
    if (lock.padlock === "ice") return `frozen in ice, ${Math.max(0, Math.floor(100 * (1 - left / (lock.totalMs || left || 1))))}% melted`;
    return live ? `ending ${countdown(now + left)} (paused while Discord is closed)` : `with ${formatDuration(left)} left`;
}

function describeWorn(state: GagState, place: Place, now: number, live: boolean): string {
    const { lock } = state;
    if (lock) {
        const time = describeEnd(lock, now, live);
        const hard = live ? countdown(lock.hardReleaseAt) : `in ${formatDuration(lock.hardReleaseAt - now)}`;
        const extra = [
            lock.strikes ? ` Strikes: ${lock.strikes}.` : "",
            lock.task ? ` Task: ${lock.task.done ? "waiting for approval" : "open"}.` : "",
            lock.noSafeword ? " Safeword off." : ""
        ].join("");
        return `Locked (${lock.level}) ${time}. Hard release ${hard}.${extra}${describeKeyRules(state)}`;
    }

    const soft = softGagFor(state.soft, place, now);
    if (!soft) return "Not gagged here.";
    const name = soft.hidden ? "a mystery gag" : soft.layers.join(" + ");
    const time = !soft.expiresAt ? "" : live ? `, ends ${countdown(soft.expiresAt)}` : `, ${formatDuration(soft.expiresAt - now)} left`;
    return `Gagged here with ${name} (intensity ${soft.intensity}${time}).${describeKeyRules(state)}`;
}
