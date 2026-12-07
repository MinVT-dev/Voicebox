/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// What `!health`, `!health live` and the report after each start say: the checks, the addons, the watchdog and the
// numbers of this session, as one card. Pure. Nothing here holds a key, an address or anything a keyholder wrote.

import { ICON, section, small } from "./format";
import { formatDuration } from "./text";

export interface Check { name: string; ok: boolean; detail: string; }

/** what the watchdog leaves behind: a heartbeat it touches every few seconds, a pause file, and the last line of its log */
export interface WatchdogInfo { ok: boolean; beatAt?: number; paused?: boolean; last?: string; lastRestart?: string; }

export const WATCHDOG_FRESH_MS = 45_000;

export function watchdogText(info: WatchdogInfo | undefined, now: number): string {
    if (!info?.ok) return "Can't be looked at from here.";
    const { beatAt, paused, last } = info;
    const tail = last ? ` · last: ${last.slice(0, 120)}` : "";
    if (paused) return `Paused${tail}`;
    if (beatAt === undefined) return last ? `Not running${tail}` : "Not set up: no heartbeat and no log yet.";
    return now - beatAt <= WATCHDOG_FRESH_MS ? `Running, seen ${formatDuration(Math.max(0, now - beatAt))} ago${tail}` : `Not running, last seen ${formatDuration(now - beatAt)} ago${tail}`;
}

/** for the panel: the line, the last time it restarted Discord, and how to start it when it isn't running */
export function watchdogDetails(info: WatchdogInfo | undefined, now: number): { line: string; lastRestart?: string; hint?: string; } {
    const running = !!info?.paused || (info?.beatAt !== undefined && now - info.beatAt <= WATCHDOG_FRESH_MS);
    return {
        line: watchdogText(info, now),
        lastRestart: info?.lastRestart,
        hint: info?.ok && !running ? "Start it from PowerShell: Start-ScheduledTask -TaskName \"Discord watchdog\"" : undefined
    };
}

export interface HealthInfo {
    version: string;
    checks: Check[];
    requests: number;
    /** the lock in a few words, or nothing when there is none */
    lock?: string;
    safeword: boolean;
    phone: string;
    /** one line per addon that is switched on */
    addons: string[];
    watchdog?: string;
    /** present for `!health live` */
    session?: { upMs: number; commands: number; replies: number; };
}

export function healthCard(info: HealthInfo): string {
    const failed = info.checks.filter(check => !check.ok);
    return [
        `**Voicebox ${info.version}** is running on your PC.`,
        failed.length ? "" : `${ICON.ok} Network guard and ${Math.max(0, info.checks.length - 1)} other checks (${info.requests} requests watched)`,
        ...failed.map(check => `${ICON.no} ${check.name}: ${check.detail}`),
        ...section(ICON.lock, "Lock", [info.lock ?? `No lock · safeword ${info.safeword ? "on" : "off"}`]),
        ...section(ICON.phone, "Phone", [info.phone]),
        ...section(ICON.addon, "Addons", info.addons),
        ...section("🐕", "Watchdog", [info.watchdog ?? ""]),
        ...section("📈", "This session", info.session ? [
            `Up ${formatDuration(info.session.upMs)}`, `${info.session.commands} command${info.session.commands === 1 ? "" : "s"} handled`,
            `${info.session.replies} repl${info.session.replies === 1 ? "y" : "ies"} sent`, `${info.requests} requests watched by the guard`
        ] : []),
        info.session ? "" : small("`!health live` adds this session's numbers.")
    ].filter(Boolean).join("\n");
}

/** the one card after each start: what started, what is wrong, which addons are on, and whether the watchdog is there */
export function startCard(info: Pick<HealthInfo, "version" | "checks" | "addons" | "watchdog">): string {
    const failed = info.checks.filter(check => !check.ok);
    return [
        `**Voicebox ${info.version}** started.`,
        ...section(failed.length ? ICON.no : ICON.ok, failed.length ? "Needs a look" : "All fine", failed.length ? failed.map(check => `${check.name}: ${check.detail}`) : [`${info.checks.length} checks passed`]),
        ...section(ICON.addon, "Addons", info.addons),
        ...section("🐕", "Watchdog", [info.watchdog ?? ""])
    ].join("\n");
}
