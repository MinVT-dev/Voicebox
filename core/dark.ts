/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The blindfold: how black, whose it is, how it ends and what its timer says.

import { effectiveRestraints } from "./events";
import { safewordWorks } from "./lock";
import { formatDuration } from "./text";
import { Dark, DarkTimer, Effect, GagState } from "./types";

/** how much of the window goes black; heavy is the wearer's own figure, inside its range */
const PERCENT = { light: 20, medium: 50 };
export const HEAVY_PERCENT = { min: 80, max: 100 };

export function darkPercent(strength: string | undefined, heavy: number): number {
    if (strength === "light") return PERCENT.light;
    if (strength !== "heavy") return PERCENT.medium;
    return Number.isFinite(heavy) ? Math.min(HEAVY_PERCENT.max, Math.max(HEAVY_PERCENT.min, heavy)) : HEAVY_PERCENT.max;
}

/** the strength that goes with a darkness, for the blur on other people's messages */
export const strengthOf = (percent: number) => percent >= HEAVY_PERCENT.min ? "heavy" : percent >= PERCENT.medium ? "medium" : "light";

/** What a Windows pop-up says instead of the message while the blindfold is on. */
export const DARK_TOAST = '<toast><visual><binding template="ToastGeneric"><text>Discord</text><text>You&apos;re blindfolded.</text></binding></visual><audio silent="true"/></toast>';

export const blindfolded = (state: GagState, now: number) => effectiveRestraints(state, now).blindfold;

export const isBlindfoldEffect = (effect: Effect) => effect.type === "restraint" && effect.restraint === "blindfold";

/** When it lifts by itself, or undefined while nothing says it will. */
export function blindfoldEnds(state: GagState, now: number): number | undefined {
    if (state.restraints.blindfold) return undefined;
    const ends = [...state.lock?.effects ?? [], ...state.timed ?? []].filter(e => isBlindfoldEffect(e) && e.until > now).map(e => e.until);
    return ends.length ? Math.max(...ends) : undefined;
}

/** a keyholder's, rather than your own or something that happened by itself */
const someones = (by: string | undefined) => !!by && by !== "self" && by !== "system";

/**
 * Keeps the record of the blindfold that is on in step: it gets one if it came by itself, it only ever gets
 * darker while it stays on, and the record goes with it. The same state comes back when nothing changed.
 */
export function settleDark(state: GagState, now: number, strength: string | undefined, heavy: number): GagState {
    if (!blindfolded(state, now))
        return state.dark || state.peekUntil ? { ...state, dark: undefined, peekUntil: undefined } : state;
    const dark = state.dark ?? { by: "system", since: now };
    const percent = Math.max(dark.percent ?? 0, darkPercent(strength, heavy));
    return state.dark && percent === state.dark.percent ? state : { ...state, dark: { ...dark, percent } };
}

/**
 * Whose blindfold it is after a command. asked: the command put it on, or put it on again. A keyholder takes over
 * by doing so; your own commands never take theirs from them. The line, when given, replaces the one showing.
 */
export function claimDark(before: GagState, after: GagState, by: string, now: number, asked: boolean, line?: string): GagState {
    if (!blindfolded(after, now)) return after;
    const was = blindfolded(before, now);
    if (was && !asked) return after;
    // a record left over from an earlier blindfold doesn't carry over
    const kept = was || after.dark !== before.dark ? after.dark : undefined;
    const holder = by === "self" && someones(kept?.by) ? kept!.by : by;
    // the words a keyholder put there stay in front of your eyes, whatever you ask for yourself
    const words = line && !(by === "self" && kept?.line && someones(kept.by)) ? { line } : {};
    return { ...after, dark: { ...kept, since: kept?.since ?? now, by: holder, ...words } };
}

/** Takes it off altogether: put on, timed or carried by a lock. */
export function liftDark(state: GagState): GagState {
    const bare = (effects: Effect[]) => effects.filter(effect => !isBlindfoldEffect(effect));
    return {
        ...state,
        restraints: { ...state.restraints, blindfold: false },
        worn: state.worn?.filter(key => key !== "blindfold"),
        timed: state.timed && bare(state.timed),
        lock: state.lock && { ...state.lock, effects: bare(state.lock.effects) },
        dark: undefined,
        peekUntil: undefined
    };
}

export const DARK_KEPT = "Your keyholder's blindfold comes off when they lift it, or when its time is up.";

/** Whether a change of your own would take off a blindfold a keyholder put on you, with no safeword to allow it. */
export function keptDark(before: GagState, after: GagState, now: number = Date.now()): boolean {
    // a lock ending takes everything that went with it, as it always has
    if (before.lock && !after.lock) return false;
    return someones(before.dark?.by) && blindfolded(before, now) && !blindfolded(after, now) && !safewordWorks(before);
}

/** A blindfold whose keyholder can no longer take it off comes off, and so does whatever somebody gone added to it. */
export function pruneDark(state: GagState, mayHold: (id: string) => boolean): GagState {
    const { dark } = state;
    if (!dark) return state;
    if (someones(dark.by) && !mayHold(dark.by)) return liftDark(state);
    const kept = <T extends { by: string; } | undefined>(added: T): T | undefined => added && !mayHold(added.by) ? undefined : added;
    const [timer, torch, sound] = [kept(dark.timer), kept(dark.torch), kept(dark.sound)];
    return timer === dark.timer && torch === dark.torch && sound === dark.sound ? state : { ...state, dark: { ...dark, timer, torch, sound } };
}

/** The torch that is lit now, if one is. */
export function liveTorch(state: GagState, now: number): NonNullable<Dark["torch"]> | undefined {
    const torch = state.dark?.torch;
    return torch && (!torch.until || torch.until > now) ? torch : undefined;
}

/** Whether a blindfold is known to be lighter than heavy, where a torch or a sound would mean nothing. */
export const lighterThanHeavy = (state: GagState) => state.dark?.percent !== undefined && state.dark.percent < HEAVY_PERCENT.min;

/** a troll timer jumps once in every span this long, at a moment somewhere in its first part */
const SPAN_MS = 40_000;
const WOBBLE_MS = 30_000;

/** the same number for the same input, scattered enough to look like chance */
function scatter(n: number): number {
    let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
    x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
    return (x ^ (x >>> 16)) >>> 0;
}

/** What a troll timer shows: it counts down, jumps to somewhere else now and then, and never gets to nothing. */
export function trollLeft({ at, ms, seed }: Extract<DarkTimer, { kind: "troll"; }>, now: number): number {
    const elapsed = Math.max(0, now - at);
    const jumpAt = (jump: number) => jump ? jump * SPAN_MS + scatter(seed + jump) % WOBBLE_MS : 0;
    let jump = Math.floor(elapsed / SPAN_MS);
    if (jump && elapsed < jumpAt(jump)) jump--;
    // first what was asked for, then somewhere between half and double of it
    const shown = jump ? Math.max(2 * SPAN_MS, ms * (0.5 + (scatter(seed * 31 + jump) % 1500) / 1000)) : ms;
    return Math.max(1000, shown - (elapsed - jumpAt(jump)));
}

/** The timer under the line, or nothing when no keyholder set one. */
export function darkTimerText(state: GagState, now: number): string {
    const { dark } = state;
    if (!dark?.timer) return "";
    if (dark.timer.kind === "troll") return `${formatDuration(trollLeft(dark.timer, now))} left`;
    const ends = blindfoldEnds(state, now);
    return ends ? `${formatDuration(ends - now)} left` : `${formatDuration(now - dark.since)} in the dark`;
}
