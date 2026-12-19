/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// What the plugin can say about itself: how much it is holding and how long its beat takes (a readout you can check
// for yourself), and a problem report to paste into an issue, with every account, chat and server number replaced.
// Pure.

/** Discord's IDs are long numbers; nothing else in a report is */
const ID = /\d{16,22}/g;

/** Replaces each long number with a short name, the same one every time, so a report shows who without saying who. */
export function maskIds(text: string): string {
    const names = new Map<string, string>();
    return text.replace(ID, id => {
        if (!names.has(id)) names.set(id, `#${names.size + 1}`);
        return names.get(id)!;
    });
}

export function formatBytes(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes < 0) return "unknown";
    if (bytes < 1024) return `${Math.round(bytes)} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
    return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

/** how long the plugin's regular beat takes: how many, the total, and the longest */
export interface Beat { n: number; total: number; max: number; }
export const noBeat = (): Beat => ({ n: 0, total: 0, max: 0 });
export const noteBeat = (beat: Beat, ms: number): Beat => ({ n: beat.n + 1, total: beat.total + ms, max: Math.max(beat.max, ms) });

export interface PerfSample {
    /** what the whole Discord window holds in memory, when the window says */
    heapUsed?: number;
    heapLimit?: number;
    /** what the plugin keeps: its saved state and its settings, as text */
    stateBytes: number;
    settingsBytes: number;
    beat: Beat;
    /** timers and listeners the plugin has running right now */
    timers: number;
    uptimeMs: number;
}

/** The readout, a line each. It says what it measures: only the window's own memory can be seen from inside it. */
export function perfLines(sample: PerfSample): string[] {
    const lines = [
        `Saved state ${formatBytes(sample.stateBytes)}, settings ${formatBytes(sample.settingsBytes)}.`,
        sample.beat.n
            ? `Regular beat: ${sample.beat.n} so far, ${(sample.beat.total / sample.beat.n).toFixed(1)} ms on average, ${sample.beat.max.toFixed(1)} ms at most.`
            : "Regular beat: none yet.",
        `Timers running: ${sample.timers}.`
    ];
    if (sample.heapUsed !== undefined) {
        lines.push(`Discord's window holds ${formatBytes(sample.heapUsed)} of script memory${sample.heapLimit ? ` (limit ${formatBytes(sample.heapLimit)})` : ""}. That is the whole window, not the plugin alone: for the whole program, look in Windows' Task Manager.`);
    }
    return lines;
}

export interface ReportInput {
    version: string;
    platform: string;
    now: number;
    /** names of settings that differ from their defaults, never their values */
    changed: string[];
    checks: { name: string; ok: boolean; detail: string; }[];
    link: string[];
    perf: string[];
}

/** A report to paste into an issue: versions, which settings were changed (names only), checks, the link log and the readout. */
export function buildReport(input: ReportInput): string {
    const lines = [
        `Voicebox V${input.version} problem report, ${new Date(input.now).toISOString()}`,
        `Platform: ${input.platform}`,
        "",
        "Settings changed from their defaults (names only):",
        input.changed.length ? input.changed.join(", ") : "none",
        "",
        "Checks:",
        ...input.checks.map(check => `${check.ok ? "ok" : "FAIL"} ${check.name}: ${check.detail}`),
        "",
        "Link log (newest last):",
        ...(input.link.length ? input.link : ["nothing"]),
        "",
        "Readout:",
        ...input.perf,
        "",
        "Account, chat and server numbers are replaced by #1, #2 and so on. Nothing you typed is in here."
    ];
    return maskIds(lines.join("\n"));
}
