/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Two small things about how a gag changes by itself: wearing one in (the longer it stays on without a change, the
// clearer or the tighter it gets) and the gag of the day (a random gag, within limits you set, once a day or at each
// start). Pure. Neither ever loosens what a lock holds, and neither replaces a gag somebody chose.

import { GagState, HOUR, MAX_INTENSITY, SoftGag } from "./types";

export type AdaptWay = "off" | "clearer" | "tighter";
export const ADAPT_WAYS: readonly AdaptWay[] = ["off", "clearer", "tighter"];

/** The gags that are worn, by their layers: a different one starts the wearing in again. */
export const gagSignature = (state: GagState): string =>
    [state.lock?.gag, ...state.soft].filter(gag => !!gag).map(gag => gag!.layers.join("+")).join("|");

/** How many levels the wearing in has come to: negative is clearer, positive is tighter. */
export function wearSteps(way: AdaptWay, hoursPerStep: number, since: number | undefined, now: number): number {
    if (way === "off" || !since || !(hoursPerStep > 0)) return 0;
    const steps = Math.min(MAX_INTENSITY, Math.floor(Math.max(0, now - since) / (hoursPerStep * HOUR)));
    return way === "clearer" ? -steps : steps;
}

/** Keeps the clock the wearing in counts from, and what it has come to. The same state when nothing changed. */
export function trackWear(state: GagState, way: AdaptWay, hoursPerStep: number, now: number): GagState {
    const signature = gagSignature(state) || undefined;
    const since = !signature ? undefined : state.gagSig === signature && state.gagSince ? state.gagSince : now;
    const steps = wearSteps(way, hoursPerStep, since, now) || undefined;
    if (state.gagSig === signature && state.gagSince === since && state.wearSteps === steps) return state;
    return { ...state, gagSig: signature, gagSince: since, wearSteps: steps };
}

/** What the wearing in adds to a gag. A lock is never made looser by it: only your own casual gag gets clearer. */
export const wearAdd = (state: GagState, locked: boolean): number => {
    const steps = state.wearSteps ?? 0;
    return locked && steps < 0 ? 0 : steps;
};

// ---- the gag of the day ----

export type DayMode = "off" | "daily" | "start";
export const DAY_MODES: readonly DayMode[] = ["off", "daily", "start"];

const pad = (n: number) => String(n).padStart(2, "0");

/** what a gag of the day belongs to: today's date, or this start of the plugin */
export function dayKey(mode: DayMode, now: number, started: number): string {
    const date = new Date(now);
    return mode === "start" ? `s${started}` : `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** the next midnight by the clock on this computer */
export function nextMidnight(now: number): number {
    const date = new Date(now);
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
}

const level = (value: number) => Math.min(MAX_INTENSITY, Math.max(1, Math.round(Number.isFinite(value) ? value : 1)));

/** One gag from the list (or from all there are when it is empty), at a strength between the two limits. */
export function pickDayGag(rng: () => number, pool: readonly string[], known: readonly string[], min: number, max: number): { layers: string[]; intensity: number; } | null {
    const allowed = pool.filter(id => known.includes(id));
    const choices = allowed.length ? allowed : known;
    if (!choices.length) return null;
    const low = level(min);
    const span = Math.max(low, level(max)) - low + 1;
    return { layers: [choices[Math.floor(rng() * choices.length) % choices.length]], intensity: low + Math.floor(rng() * span) % span };
}

/**
 * Whether a gag of the day is due: switched on, not yet given for this key, no lock, and nothing but an earlier gag of
 * the day worn casually. It never replaces a gag somebody chose, so it can only add.
 */
export const dayGagDue = (state: GagState, mode: DayMode, key: string): boolean =>
    mode !== "off" && state.gagDay !== key && !state.lock && state.soft.every(gag => gag.daily);

/** The state with today's gag on everywhere, in place of yesterday's. It ends at midnight when it is a daily one. */
export function putDayGag(state: GagState, gag: { layers: string[]; intensity: number; }, mode: DayMode, key: string, now: number): GagState {
    const soft: SoftGag = { ...gag, scope: { kind: "everywhere" }, daily: true, expiresAt: mode === "daily" ? nextMidnight(now) : undefined };
    return { ...state, soft: [...state.soft.filter(old => !old.daily), soft], gagDay: key };
}
