/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Putting things on and taking them off: layering, predicaments, the corner, the collar and orders.

import { allowanceNow, spend } from "./budget";
import { allEffects, effectiveRestraints, sentLastHour } from "./events";
import { fxOn, heldBy, isStrong, pieceMoved, stepped } from "./fx";
import { releaseLock, Result } from "./lock";
import { formatDuration } from "./text";
import {
    BARK, COOLDOWN, CORNER_MAX_MS, Effect, GagState, HOUR, KENNEL_MAX_MS, KNEEL_MAX_MS, LEASH_MS, MINUTE, MUMMY_MAX_MS,
    MUMMY_ORDER, ORDER_LIMIT, PREDICAMENT_MS, Restraint, RESTRAINT_NAMES, RESTRAINTS, SHACKLE_HOPS, SPEAK_MAX_MS,
    SPOKEN_ANSWERS, TRY_MS
} from "./types";

/** What a predicament puts on when you take something off. Never anything that touches calls. */
export const PARTNER: Record<Restraint, Restraint> = {
    voice: "sealed", deafen: "earmuffs", blindfold: "earmuffs", earmuffs: "blindfold", mitts: "corset", cuffs: "meek",
    sealed: "mitts", corset: "choker", meek: "cuffs", blankface: "mitts", blinkers: "hood", hood: "blinkers",
    choker: "corset", blinders: "hood", spreader: "blinders", chastity: "blinders", bark: "choker", hush: "meek",
    silenced: "meek", mayi: "corset", spoken: "corset", phrasebook: "meek", review: "meek", nopings: "meek",
    shrink: "corset", straitjacket: "cuffs", armbinder: "mitts", callban: "sealed", hobble: "blinders",
    lights: "shortsight", shortsight: "lights", eyesdown: "blinders", shackles: "blinders",
    petspeak: "meek", waxseal: "meek", blindtype: "heavycuffs", heavycuffs: "blindtype", isolation: "blinders",
    latehearing: "shortsight", cooldown: "meek", bell: "meek", letterban: "meek", vocabulary: "corset",
    notyping: "meek", nosearch: "blinders", muffled: "meek", ptt: "meek", talkbudget: "meek", nocamera: "blinders",
    strikemuffle: "meek", thinkfirst: "corset", noretype: "mitts", muzzledmic: "meek", soundonly: "meek", faceless: "blinkers",
    narrow: "blinders", covered: "blinkers", peephole: "blinkers", nameshuffle: "blinkers", noreactions: "blinkers",
    heldbottom: "blinders", slowwalk: "blinders", spotlight: "blinders", gloves: "mitts", quietworld: "earmuffs",
    cursor: "mitts", answerpull: "meek", stayput: "blinders", sack: "choker"
};

const addTimed = (state: GagState, effect: Effect): GagState => ({ ...state, timed: [...state.timed ?? [], effect] });

/** Restraints you put on yourself or were given, oldest first. Timed ones aren't layers. */
export function wornOrder(state: GagState): Restraint[] {
    const listed = (state.worn ?? []).filter(key => state.restraints[key]);
    return [...listed, ...RESTRAINTS.filter(key => state.restraints[key] && !listed.includes(key))];
}

export const anythingOn = (state: GagState, now: number) => Object.values(effectiveRestraints(state, now)).some(Boolean);

/** A predicament's price: the partner goes on for a while, or the gag tightens if it already is. */
export function tighten(state: GagState, partner: Restraint, now: number): GagState {
    const until = now + PREDICAMENT_MS;
    return addTimed(state, effectiveRestraints(state, now)[partner]
        ? { type: "intensity", amount: 1, until, source: "binding" }
        : { type: "restraint", restraint: partner, until, source: "binding" });
}

export function setRestraint(state: GagState, key: Restraint, on: boolean, now: number, withPartner = false): Result<GagState> {
    if (state.restraints[key] === on) return { ok: true, value: state };
    const left = (state.minimum?.[key] ?? 0) - now;
    if (!on && left > 0) return { ok: false, reason: `${RESTRAINT_NAMES[key]} stays on for another ${formatDuration(left)}.` };
    const partner = !on && !withPartner
        ? (state.pairs ?? []).filter(pair => pair.includes(key)).flat().find(other => other !== key && state.restraints[other])
        : undefined;
    // a pair that pulls lets one go, at the other's cost
    const pulls = !!partner && !!fxOn(state, "pull", now);
    if (partner && !pulls) return { ok: false, reason: `${RESTRAINT_NAMES[key]} only comes off together with ${RESTRAINT_NAMES[partner]}.` };
    const held = on ? undefined : heldBy(state, key, now);
    if (held) return { ok: false, reason: held };

    const order = wornOrder(state);
    if (!on && state.layering) {
        const above = order.slice(order.indexOf(key) + 1);
        if (above.length) {
            const names = above.map(k => RESTRAINT_NAMES[k]).reverse().join(", then ");
            return { ok: false, reason: `${RESTRAINT_NAMES[key]} is underneath: take off ${names} first.` };
        }
    }

    const changed: GagState = {
        ...state,
        restraints: { ...state.restraints, [key]: on },
        worn: on ? [...order, key] : order.filter(k => k !== key),
        anchor: key === "spreader" && !on ? undefined : state.anchor
    };
    const moved = pieceMoved(changed, key, on, now);
    const next = !pulls ? moved : isStrong(partner!) ? stepped(moved, partner!, 1) : tighten(moved, partner!, now);
    return { ok: true, value: !on && state.predicament ? tighten(next, PARTNER[key], now) : next };
}

/** Several at once: what comes off goes outermost first, then what goes on, in the order asked. */
export function changeRestraints(state: GagState, changes: [Restraint, boolean][], now: number) {
    const order = wornOrder(state);
    const depth = (key: Restraint) => order.indexOf(key);
    const sorted = [
        ...changes.filter(([, on]) => !on).sort(([a], [b]) => depth(b) - depth(a)),
        ...changes.filter(([, on]) => on)
    ];
    const going = new Set(changes.filter(([, on]) => !on).map(([key]) => key));
    // a pair comes off when both halves are asked for and neither is being held on
    const free = (key: Restraint) => going.has(key) && (state.minimum?.[key] ?? 0) <= now;
    const loosed = new Set((state.pairs ?? []).filter(pair => pair.every(key => free(key) || !state.restraints[key])).flat());

    let next = state;
    const changed: [Restraint, boolean][] = [];
    const refused: string[] = [];
    for (const [key, on] of sorted) {
        const result = setRestraint(next, key, on, now, !on && loosed.has(key));
        if (!result.ok) refused.push(result.reason);
        else {
            next = result.value;
            changed.push([key, on]);
        }
    }
    return { state: next, changed, refused };
}

/** Puts items on for half a minute, to see what they are like. */
export function tryOn(state: GagState, restraints: Restraint[], now: number): GagState {
    return restraints.reduce((next, restraint) => addTimed(next, { type: "restraint", restraint, until: now + TRY_MS, source: "command" }), state);
}

/** Whether a change takes anything off or eases it, which a collar leaves to your keyholders. */
export function loosens(before: GagState, after: GagState): boolean {
    const kept = new Set(after.soft.map(gag => JSON.stringify(gag)));
    return RESTRAINTS.some(key => before.restraints[key] && !after.restraints[key])
        || (before.restraints.choker && (after.chokerLevel ?? 1) < (before.chokerLevel ?? 1))
        // a gag swapped or turned down counts as taken off
        || before.soft.some(gag => !kept.has(JSON.stringify(gag)))
        || (!!before.layering && !after.layering) || (!!before.predicament && !after.predicament);
}

/** level 0 takes the choker off. Loosening it counts for a predicament. */
export function setChoker(state: GagState, level: number, now: number): Result<GagState> {
    if (level <= 0) return setRestraint(state, "choker", false, now);

    const loosened = state.restraints.choker && level < (state.chokerLevel ?? 1);
    const result = setRestraint({ ...state, chokerLevel: Math.min(3, level) }, "choker", true, now);
    if (!result.ok || !loosened || !state.predicament) return result;
    return { ok: true, value: tighten(result.value, PARTNER.choker, now) };
}

/** Sends you to the corner. A longer stay already running is kept. */
export function startCorner(state: GagState, ms: number, now: number, source: Effect["source"]): GagState {
    const asked = now + Math.max(MINUTE, Math.min(ms, CORNER_MAX_MS));
    const running = (state.timed ?? []).filter(e => e.type === "corner").map(e => e.until);
    const others = (state.timed ?? []).filter(e => e.type !== "corner");
    return { ...state, timed: [...others, { type: "corner", until: Math.max(asked, ...running), source }] };
}

/** Lets you out, whether the corner came from a command or from the punishment ladder. */
export function endCorner(state: GagState): GagState {
    const out = (effects: Effect[]) => effects.filter(e => e.type !== "corner");
    return {
        ...state,
        timed: out(state.timed ?? []),
        lock: state.lock && { ...state.lock, effects: out(state.lock.effects) }
    };
}

export const allowSpeech = (state: GagState, ms: number, now: number): GagState =>
    addTimed(state, { type: "speak", until: now + Math.max(1000, Math.min(ms, SPEAK_MAX_MS)), source: "command" });

/**
 * Counts a message: it uses up a granted one past the ration, a permission or an owed answer, moves
 * a quota padlock along (releasing it when done), counts its letters and may set off a bark collar or
 * cool-down lips.
 */
export function recordSend(state: GagState, ration: number, now: number, channelId = "", length = 0): { state: GagState; barked: boolean; } {
    const spare = ration > 0 && sentLastHour(state, now) >= ration && !!state.granted;
    const on = effectiveRestraints(state, now);
    let next: GagState = {
        ...state,
        sent: [...(state.sent ?? []).filter(at => now - at < HOUR), now].slice(-500),
        granted: spare ? state.granted! - 1 : state.granted,
        allowed: on.mayi && state.allowed ? state.allowed - 1 : state.allowed,
        spoken: on.spoken && state.spoken?.channelId === channelId
            ? { channelId, left: state.spoken.left - 1 } : state.spoken,
        letters: length ? [...(state.letters ?? []).filter(([at]) => now - at < HOUR), [now, length] as [number, number]].slice(-500) : state.letters
    };
    if (allowanceNow(next, now)) next = spend(next, { messages: 1 }, now);
    if (next.lock) next = { ...next, lock: { ...next.lock, messages: (next.lock.messages ?? 0) + 1 } };
    if (on.cooldown && !on.silenced) {
        // only what was sent since the last silence ran out counts towards the next
        const since = Math.max(now - COOLDOWN.withinMs, next.cooledAt ?? 0);
        if (next.sent!.filter(at => at > since).length >= COOLDOWN.sends) {
            next = addTimed({ ...next, cooledAt: now }, { type: "restraint", restraint: "silenced", until: now + COOLDOWN.lastsMs, source: "binding" });
        }
    }
    if (next.lock?.quotaLeft !== undefined) {
        const quotaLeft = next.lock.quotaLeft - 1;
        next = quotaLeft > 0 ? { ...next, lock: { ...next.lock, quotaLeft } } : releaseLock(next, "quota", now);
    }

    const since = Math.max(now - BARK.withinMs, next.barkedAt ?? 0);
    const barked = effectiveRestraints(next, now).bark && next.sent!.filter(at => at > since).length >= BARK.sends;
    if (barked) {
        // five at a time is as far as it can usefully tighten
        const tightened = allEffects(next, now).filter(e => e.type === "intensity").length;
        next = { ...next, barkedAt: now };
        if (tightened < 5) next = addTimed(next, { type: "intensity", amount: 1, until: now + BARK.lastsMs, source: "binding" });
    }
    return { state: next, barked };
}

export function addOrder(state: GagState, text: string, by: string, now: number): GagState {
    return { ...state, orders: [...state.orders ?? [], { text, by, at: now }].slice(-ORDER_LIMIT) };
}

/** A keyholder wrote: under "speak when spoken to", a few answers are owed there. */
export const spokenTo = (state: GagState, channelId: string): GagState =>
    ({ ...state, spoken: { channelId, left: SPOKEN_ANSWERS } });

export function startKneeling(state: GagState, phrase: string, ms: number, now: number): GagState {
    const until = now + Math.max(MINUTE, Math.min(ms, KNEEL_MAX_MS));
    const others = (state.timed ?? []).filter(e => e.type !== "kneel");
    return { ...state, timed: [...others, { type: "kneel", phrase, until, source: "command" }] };
}

/** Notes who put on what is new, and forgets what came off. */
export function notePut(before: GagState, after: GagState, by: string): GagState {
    const pinOf = (state: GagState) => state.timed?.find(e => e.type === "pin");
    const putBy: NonNullable<GagState["putBy"]> = {};
    for (const key of Object.keys(after.restraints) as Restraint[]) {
        if (!after.restraints[key]) continue;
        const who = before.restraints[key] ? after.putBy?.[key] : by;
        if (who) putBy[key] = who;
    }
    const gag = !after.soft.length ? undefined : after.soft.some(each => !before.soft.includes(each)) && !before.soft.length ? by : after.putBy?.gag;
    if (gag) putBy.gag = gag;
    const pinned = pinOf(after);
    const pinBy = !pinned ? undefined : pinned === pinOf(before) ? after.putBy?.pin : by;
    if (pinBy) putBy.pin = pinBy;
    const was = after.putBy ?? {};
    const same = Object.keys(was).length === Object.keys(putBy).length && Object.entries(putBy).every(([key, who]) => was[key as Restraint] === who);
    return same ? after : { ...after, putBy: Object.keys(putBy).length ? putBy : undefined };
}

/** The leash tied in another channel, for as long as it had left. */
export const tieLeash = (state: GagState, channelId: string): GagState =>
    ({ ...state, timed: state.timed?.map(e => e.type === "pin" && e.pin === "leash" ? { ...e, channelId } : e) });

export function pin(state: GagState, kind: "kennel" | "leash", channelId: string, ms: number, now: number): GagState {
    const max = kind === "kennel" ? KENNEL_MAX_MS : LEASH_MS;
    const others = (state.timed ?? []).filter(e => e.type !== "pin");
    return { ...state, timed: [...others, { type: "pin", pin: kind, channelId, until: now + Math.max(MINUTE, Math.min(ms, max)), source: "command" }] };
}

/** Takes off one kind of temporary thing: a kneel, a pin or a mummy's wrappings. */
export const dropTimed = (state: GagState, drop: (effect: Effect) => boolean): GagState =>
    ({ ...state, timed: (state.timed ?? []).filter(e => !drop(e)) });

export const isWrapping = (e: Effect) => e.type === "restraint" && e.from !== undefined;

/** One more item every `everyMs`; they all stay until half an hour after the last, and never past a day. */
export function mummify(state: GagState, everyMs: number, now: number): GagState {
    const every = Math.max(MINUTE, everyMs);
    const until = now + Math.min(MUMMY_MAX_MS, every * (MUMMY_ORDER.length - 1) + 30 * MINUTE);
    const wraps = MUMMY_ORDER.map((restraint, i): Effect => ({ type: "restraint", restraint, from: now + i * every, until, source: "binding" }))
        .filter(e => e.from! < until);
    const bare = dropTimed(state, isWrapping);
    return { ...bare, timed: [...bare.timed!, ...wraps] };
}

/** Called on every channel change. Once the hour's changes are used up, the last channel is all that's left. */
export function shackleHop(state: GagState, channelId: string, now: number): GagState {
    if (!effectiveRestraints(state, now).shackles || state.shackledAt === channelId) return state;
    const hops = (state.hops ?? []).filter(at => now - at < HOUR);
    if (hops.length >= SHACKLE_HOPS) return state;
    return { ...state, hops: [...hops, now], shackledAt: channelId };
}
