/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Your own side: how long since a strike, badges, a weekly report, how you felt, your private notes, places left
// alone for a while, and what is coming in the next days. Pure. Everything here is for you alone: the notes and the
// mood go nowhere unless you switch sharing the mood on.

import { mastered } from "./companion";
import { bar, bullets, day, ICON, section, small } from "./format";
import { getGag, MYSTERY } from "./gags";
import { timeUntold } from "./lock";
import { formatDuration } from "./text";
import { DAY, GagSetup, GagState, HOUR, MonthTally } from "./types";

export const NOTE_LIMIT = 30;
export const NOTE_CHARS = 300;
export const MOOD_LIMIT = 60;
export const WEEK_MS = 7 * DAY;

/** every strike there is: the lock's and the ladder's */
export const strikesOf = (state: GagState): number => (state.lock?.strikes ?? 0) + (state.conduct?.strikes ?? 0);

/** Remembers when a strike last came, and where counting began. */
export function noteStrikes(previous: GagState, next: GagState, now: number): GagState {
    if (strikesOf(next) > strikesOf(previous) && next.lock?.id === previous.lock?.id) return { ...next, strikeAt: now, streakFrom: next.streakFrom ?? now };
    return next.streakFrom ? next : { ...next, streakFrom: now };
}

/** whole days since the last strike, or since counting began */
export const streakDays = (state: GagState, now: number): number =>
    Math.max(0, Math.floor((now - (state.strikeAt ?? state.streakFrom ?? now)) / DAY));

const wornMs = (state: GagState) => Object.values(state.collarDays ?? {}).reduce((sum, d) => sum + (d?.ms ?? 0), 0);

/** Badges earned, from what the plugin already counts. Cosmetic: they open nothing. */
export function badgesOf(state: GagState, now: number): string[] {
    const hours = (state.log.gaggedMs ?? 0) / HOUR;
    const streak = streakDays(state, now);
    return [
        wornMs(state) >= 7 * DAY && "First week in a collar",
        hours >= 100 && "100 hours gagged",
        hours >= 24 && "A whole day gagged",
        streak >= 7 && "A week without a strike",
        streak >= 30 && "A month without a strike",
        (state.ringsFilled ?? 0) >= 1 && "Obedience ring filled",
        (state.clickStreak?.best ?? 0) >= 10 && "Ten clicks in a row",
        state.log.messages >= 100 && "100 messages gagged",
        ...mastered(state).map(trick => `Mastered ${trick}`)
    ].filter((b): b is string => !!b);
}

/** the small print under a status: the streak and the badges, when there is anything to say */
export function statusExtras(state: GagState, now: number, shareMood = false): string[] {
    const days = streakDays(state, now);
    const badges = badgesOf(state, now);
    const mood = shareMood ? moodAverage(state, now) : null;
    return [
        days >= 1 ? `${days} day${days === 1 ? "" : "s"} without a strike` : "",
        mood !== null ? `${ICON.mood} ${mood.toFixed(1)}/5 this week` : "",
        badges.length ? `${ICON.badge} ${badges.slice(0, 2).join(", ")}${badges.length > 2 ? ` +${badges.length - 2}` : ""}` : ""
    ].filter(Boolean);
}

// ---- mood ----

export function addMood(state: GagState, n: number, now: number): GagState {
    return { ...state, moods: [...state.moods ?? [], { at: now, n: Math.min(5, Math.max(1, Math.round(n))) }].slice(-MOOD_LIMIT) };
}

/** the average over the last week, or null when there's nothing in it */
export function moodAverage(state: GagState, now: number, withinMs = WEEK_MS): number | null {
    const recent = (state.moods ?? []).filter(m => now - m.at <= withinMs);
    return recent.length ? recent.reduce((sum, m) => sum + m.n, 0) / recent.length : null;
}

// ---- notes ----

export function addNote(state: GagState, text: string, now: number): { state: GagState; reason?: string; } {
    const clean = text.replace(/\s+/g, " ").trim().slice(0, NOTE_CHARS);
    if (!clean) return { state, reason: "A note needs some words." };
    return { state: { ...state, notes: [...state.notes ?? [], { at: now, text: clean }].slice(-NOTE_LIMIT) } };
}

export const dropNote = (state: GagState, at: number): GagState => ({ ...state, notes: (state.notes ?? []).filter(n => n.at !== at) });

/** your notes, numbered, for your own screen only */
export const notesCard = (state: GagState): string =>
    ["**Your notes**", ...(state.notes?.length
        ? state.notes.map((n, i) => `${i + 1}. <t:${Math.round(n.at / 1000)}:d> ${n.text}`)
        : bullets(["Nothing written yet: `/gag note words`."])), small("Only you see these. Remove one with `/gag notes 2`.")].join("\n");

/** a name for a keyholder in your alerts: plain letters and numbers, no mention, no markup */
export const cleanNickname = (text: string): string =>
    text.normalize("NFKC").replace(/[^\p{L}\p{N} _.'-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 24);

// ---- the week ----

/** counting starts the first time it's looked at, and a report is due once a week has passed */
export function startWeek(state: GagState, now: number): GagState {
    return { ...state, weekly: { at: now, messages: state.log.messages, penalties: state.log.penalties, gaggedMs: state.log.gaggedMs } };
}

export const weeklyDue = (state: GagState, now: number): boolean => !!state.weekly && now - state.weekly.at >= WEEK_MS;

/** your week, for your own screen: the numbers, the streak and badges, and how you felt */
export function weeklyCard(state: GagState, now: number): string {
    const base = state.weekly;
    const since = base?.at ?? now - WEEK_MS;
    const messages = Math.max(0, state.log.messages - (base?.messages ?? 0));
    const penalties = Math.max(0, state.log.penalties - (base?.penalties ?? 0));
    const gagged = Math.max(0, state.log.gaggedMs - (base?.gaggedMs ?? 0));
    const mood = moodAverage(state, now);
    const days = streakDays(state, now);
    const badges = badgesOf(state, now);
    return [
        `**Your week** · since ${day(since)}`,
        ...section("📊", "Numbers", [`Time gagged: ${formatDuration(gagged)}`, `Messages gagged: ${messages}`, `Penalties: ${penalties}`]),
        ...section(ICON.badge, "Good", [days ? `${days} day${days === 1 ? "" : "s"} without a strike` : "A strike this week", badges.length ? badges.join(", ") : ""]),
        ...section(ICON.mood, "Mood", mood === null ? [] : [`${mood.toFixed(1)} of 5 on average ${bar(Math.round(mood), 5)}`]),
        small("Only you see this, unless you chose to share your mood.")
    ].join("\n");
}

// ---- the month ----

/** the month by your own clock, like 2026-07 */
const monthKey = (now: number) => `${new Date(now).getFullYear()}-${String(new Date(now).getMonth() + 1).padStart(2, "0")}`;

const since = (state: GagState, month: MonthTally): MonthTally => ({
    ...month,
    penalties: Math.max(0, state.log.penalties - month.penalties),
    gaggedMs: Math.max(0, state.log.gaggedMs - month.gaggedMs)
});

/** Starts a new month's count when the month has turned, keeping what the last one came to. */
export function rollMonth(state: GagState, now: number): GagState {
    const key = monthKey(now);
    if (state.month?.key === key) return state;
    return {
        ...state,
        lastMonth: state.month ? since(state, state.month) : state.lastMonth,
        month: { key, messages: 0, penalties: state.log.penalties, gaggedMs: state.log.gaggedMs, gags: {}, longestLockMs: 0 }
    };
}

/** one gagged message, and what was worn for it */
export function noteMonth(state: GagState, gag: GagSetup, now: number): GagState {
    const next = rollMonth(state, now);
    const month = next.month!;
    const gags = { ...month.gags };
    for (const id of gag.hidden ? [MYSTERY] : gag.layers) gags[id] = (gags[id] ?? 0) + 1;
    return { ...next, month: { ...month, messages: month.messages + 1, gags } };
}

export function noteLockLength(state: GagState, now: number): GagState {
    const next = rollMonth(state, now);
    const length = next.lock ? now - next.lock.startedAt : 0;
    return length > next.month!.longestLockMs ? { ...next, month: { ...next.month!, longestLockMs: length } } : next;
}

/** the month's numbers, never anybody's words */
export function monthCard(state: GagState, now: number, last = false): string {
    const current = rollMonth(state, now);
    const month = last ? current.lastMonth : since(current, current.month!);
    if (!month) return "No earlier month has been counted yet.";
    const [favourite] = Object.entries(month.gags).sort((a, b) => b[1] - a[1])[0] ?? [];
    const label = favourite === MYSTERY ? "A mystery gag" : favourite && (getGag(favourite)?.label ?? favourite);
    return [
        `**${last ? "The month before" : "This month"}** · ${month.key}`,
        ...section("📊", "Numbers", [
            `Time gagged: ${formatDuration(month.gaggedMs)}`, `Messages gagged: ${month.messages}`, `Penalties: ${month.penalties}`,
            month.longestLockMs ? `Longest lock: ${formatDuration(month.longestLockMs)}` : "No lock",
            label ? `Favourite gag: ${label}` : ""
        ])
    ].join("\n");
}

// ---- places left alone for a while ----

export function addExclude(state: GagState, id: string, ms: number, now: number): GagState {
    return { ...state, excludes: [...(state.excludes ?? []).filter(e => e.id !== id), { id, until: now + ms }] };
}

/** the ones whose time is up, and what is left */
export function expireExcludes(state: GagState, now: number): { state: GagState; expired: string[]; } {
    const list = state.excludes ?? [];
    const expired = list.filter(e => e.until <= now).map(e => e.id);
    if (!expired.length) return { state, expired };
    const left = list.filter(e => e.until > now);
    return { state: { ...state, excludes: left.length ? left : undefined }, expired };
}

// ---- the next days ----

/** What is dated in the next days, soonest first: for the calendar in the panel. */
export function upcoming(state: GagState, now: number, withinMs = WEEK_MS): { at: number; text: string; }[] {
    const { lock } = state;
    const items: { at: number; text: string; }[] = [
        lock && lock.remainingMs !== null && !timeUntold(lock) ? { at: now + lock.remainingMs, text: "Your lock's timer ends" } : null,
        lock ? { at: lock.hardReleaseAt, text: "Hard release" } : null,
        state.collar && state.collarUntil ? { at: state.collarUntil, text: "Your collar comes off" } : null,
        state.box ? { at: state.box.at, text: "A box opens" } : null,
        state.keyCurfew ? { at: state.keyCurfew.until, text: "A curfew ends" } : null,
        ...(state.excludes ?? []).map(e => ({ at: e.until, text: "A place stops being left alone" })),
        ...(state.queued ?? []).filter(q => q.at).map(q => ({ at: q.at!, text: `A keyholder's ${q.line.split(" ")[0]} runs` })),
        state.curse ? { at: state.curse.until, text: "A curse ends" } : null,
        state.renewal ? { at: now, text: "A collar renewal waits for your answer" } : null
    ].filter((i): i is { at: number; text: string; } => !!i);
    return items.filter(i => i.at - now <= withinMs).sort((a, b) => a.at - b.at);
}

/** one calendar line: when, and what */
export const calendarLine = (item: { at: number; text: string; }, now: number): string =>
    `<t:${Math.round(item.at / 1000)}:f> · ${item.at <= now ? "now" : formatDuration(item.at - now)} · ${item.text}`;

export const calendarCard = (items: { at: number; text: string; }[], now: number): string =>
    ["**Next seven days**", ...bullets(items.length ? items.map(i => calendarLine(i, now)) : ["Nothing dated is coming."])].join("\n");
