/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Round 18: pet stages and anniversaries, the pet bed, the captured hero, push icons per holder, the scrapbook, the
// dashboard card, and what the screen and taskbar draw from your timer. Pure. Cards name kinds and counts only.

import { plural, small } from "./format";
import { addEvent, shareUntold } from "./lock";
import { DAY, Effect, GagState, Lock } from "./types";

// ---- collar days: pet growth and anniversaries ----

const STAGES: [number, string][] = [[0, "New"], [7, "Settled"], [30, "Trusted"], [100, "Devoted"]];

export const growthStage = (days: number): string => STAGES.filter(([from]) => days >= from).at(-1)![1];

export const collarDayCount = (state: GagState): number => Math.floor((state.collarDays?.[state.collar ?? ""]?.ms ?? 0) / DAY);

/** a collared pet's stage */
export const petStage = (state: GagState): string | undefined => state.collar && state.petType ? growthStage(collarDayCount(state)) : undefined;

/** the colour a grown pet's tag takes; a new one keeps its brass */
export const STAGE_COLOURS: Record<string, string> = { Settled: "#d9dee8", Trusted: "#f2c14e", Devoted: "#ff9ac4" };

/** the next anniversary reached with this collar, recorded so it is said once; the same state when there is none */
export function tickAnniversary(state: GagState, now: number): { state: GagState; said?: string; } {
    const { collar } = state;
    if (!collar) return { state };
    const days = collarDayCount(state);
    const reached = STAGES.filter(([from]) => from > 0 && days >= from).at(-1)?.[0];
    const had = state.anniversary?.collar === collar ? state.anniversary.days : 0;
    if (!reached || reached <= had) return { state };
    const said = `🎉 ${reached} days in this collar!${state.petType ? ` Your tag says ${growthStage(reached)} now.` : ""}`;
    return { state: addEvent({ ...state, anniversary: { collar, days: reached, at: now } }, `${reached} days in this collar.`, now), said };
}

export const anniversaryLine = (state: GagState): string => state.anniversary
    ? `${state.anniversary.days} days in this collar (<t:${Math.round(state.anniversary.at / 1000)}:d>)` : "";

// ---- the pet bed ----

export const BED: Record<string, string> = {
    cushion: "🛋️", blanket: "🧣", plushie: "🧸", bone: "🦴", yarn: "🧶", lantern: "🏮", ribbon: "🎀", star: "⭐"
};

export const bedLine = (state: GagState): string => (state.bed ?? []).map(item => `${BED[item] ?? ""} ${item}`).join(" · ");

// ---- the captured hero ----

export const ESCAPE_TRIES = 3;
export const ESCAPE_CHANCE = 0.25;
export const CAPTURE_PIECES = ["cuffs", "stayput"] as const;

/** the pieces a capture put on: they come off with it */
export const isCaptured = (capture: { until: number; }) => (e: Effect): boolean =>
    e.type === "restraint" && e.until === capture.until && (CAPTURE_PIECES as readonly string[]).includes(e.restraint);

// ---- a push icon per keyholder ----

/** the emoji name listed for this keyholder in "id=crown, id=fox_face" */
export function holderTag(list: string | undefined, id: string): string | undefined {
    for (const part of (list ?? "").split(/[,;]+/)) {
        const [who, tag] = part.split("=").map(s => s.trim());
        if (who === id && /^[a-z0-9_+-]{1,32}$/i.test(tag ?? "")) return tag;
    }
    return undefined;
}

// ---- the dashboard ----

export function dashCard(state: GagState, headline: string, care: string[], strikes: number, menu: string): string {
    const task = state.lock?.task;
    const waiting = [
        task ? task.done ? "Task waiting for approval" : "Task open" : "",
        state.call ? "A call is waiting for their answer" : "",
        state.capture ? `Captured: ${plural(state.capture.tries, "escape try", "escape tries")} left` : "",
        care.length ? `Care: ${care.join(", ")}` : "",
        strikes ? plural(strikes, "strike") : ""
    ].filter(Boolean);
    return ["**Dashboard**", headline, ...waiting.map(line => `- ${line}`), small("Pick an action below."), menu].join("\n");
}

// ---- the scrapbook ----

const html = (text: string) => text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

/** your collar history as one page, saved to your own computer: days, stickers and badges, never anyone's words */
export function scrapbookPage(state: GagState, now: number, name: string, holders: Record<string, string>, badges: string[] = []): string {
    const part = (title: string, lines: string[]) => lines.length
        ? `<h2>${title}</h2><ul>${lines.map(line => `<li>${html(line)}</li>`).join("")}</ul>` : "";
    const collars = Object.entries(state.collarDays ?? {}).flatMap(([id, days]) => days
        ? [`${holders[id] ?? "A keyholder"}: ${plural(Math.floor(days.ms / DAY), "day")}, since ${new Date(days.since).toLocaleDateString()}`] : []);
    return "<!doctype html><meta charset=\"utf-8\"><title>Scrapbook</title>"
        + "<style>body{font-family:sans-serif;background:#1e1f22;color:#e8e6ee;max-width:640px;margin:32px auto;padding:0 16px}</style>"
        + `<h1>${html(name)}'s scrapbook</h1><p>${new Date(now).toLocaleDateString()}</p>`
        + part("Collars", collars)
        + part("Stickers", state.stickers?.length ? [state.stickers.map(sticker => sticker.icon).join(" ")] : [])
        + part("Badges", badges)
        + part("Tricks", Object.entries(state.tricks ?? {}).map(([trick, times]) => `${trick}: ${plural(times as number, "time")}`))
        + part("Pet bed", state.bed?.length ? [bedLine(state)] : []);
}

// ---- what your timer draws ----

/** how much of the timer is left, 0 to 1; -1 when there is none to show or it is hidden */
export function timeLeftShare(lock: Lock | null | undefined, now: number): number {
    if (!lock || lock.remainingMs === null || shareUntold(lock)) return -1;
    const total = Math.max(0, now - lock.startedAt) + lock.remainingMs;
    return total > 0 ? Math.round(lock.remainingMs / total * 100) / 100 : 0;
}

/** a padlock in the corner of your screen that fills as the timer runs */
export function padlockCss(lock: Lock | null | undefined, now: number): string {
    const left = timeLeftShare(lock, now);
    if (left < 0) return "";
    const filled = Math.round(40 * (1 - left));
    const svg = "<svg xmlns='http://www.w3.org/2000/svg' width='56' height='76' viewBox='0 0 56 76'>"
        + "<path d='M14 32V20a14 14 0 0 1 28 0v12' fill='none' stroke='#cfd3dc' stroke-width='6'/>"
        + "<rect x='4' y='28' width='48' height='44' rx='8' fill='#2b2d31' stroke='#cfd3dc' stroke-width='3'/>"
        + `<rect x='8' y='${70 - filled}' width='40' height='${filled}' rx='3' fill='#f2c14e'/></svg>`;
    // its own element: every pseudo-element on the page is already taken by something worn
    return ".vc-voicebox-banner.vc-voicebox-banner-padlock { position: fixed; inset: 104px 18px auto auto; width: 56px; height: 76px; z-index: 996; "
        + "margin: 0; padding: 0; border: 0; box-shadow: none; transform: none; pointer-events: none; "
        + `background: url("data:image/svg+xml,${encodeURIComponent(svg)}") no-repeat; }`;
}

/** your own messages in gag-pink bubbles, on your screen only (data-is-self comes from ThemeAttributes) */
export const bubbleCss = (on: boolean): string => on
    // Discord keeps the text clear of the avatar with a wide padding pulled back by a margin: with the one replaced, the
    // other has to go too, or the text slides under the picture. A message of only a picture has nothing to go round.
    ? '[data-is-self="true"] [id^="message-content-"]:not([class*="repliedTextContent"]):not(:empty) { display: inline-block; '
    + "box-sizing: border-box; max-width: 100%; margin-left: 0 !important; margin-inline-start: 0 !important; text-indent: 0 !important; "
    + "background: rgb(214 51 108 / 0.12); border: 1px solid rgb(214 51 108 / 0.55); border-radius: 14px; padding: 3px 12px !important; }"
    : "";
