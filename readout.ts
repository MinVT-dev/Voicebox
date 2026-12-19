/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// What the Health tab says about the plugin itself: a readout of what it holds and how long its beat takes, and a
// problem report to paste into an issue. Everything is gathered here and put into words in core/report.ts.

import { linkLine } from "./core/peer";
import { buildReport, perfLines } from "./core/report";
import { VERSION } from "./core/types";
import { beatStats, session } from "./engine";
import { runHealthChecks } from "./health";
import { activeTimers, getLinkLog } from "./peer";
import { settings } from "./settings";
import { getState } from "./state";

/** the size of something as it is saved, in characters */
function size(value: unknown): number {
    try {
        return JSON.stringify(value)?.length ?? 0;
    } catch {
        return 0;
    }
}

export function readout(now = Date.now()): string[] {
    const { memory } = (performance as unknown as { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number; }; });
    return perfLines({
        heapUsed: memory?.usedJSHeapSize,
        heapLimit: memory?.jsHeapSizeLimit,
        stateBytes: size(getState()),
        settingsBytes: size(settings.store),
        beat: beatStats(),
        timers: activeTimers(),
        uptimeMs: now - session.startedAt
    });
}

/** the names of the settings that are not at their defaults: never what they are set to */
export function changedSettings(): string[] {
    const defs = settings.def as unknown as Record<string, { default?: unknown; options?: { value: unknown; default?: boolean; }[]; }>;
    const store = settings.store as unknown as Record<string, unknown>;
    return Object.entries(defs)
        .filter(([key, def]) => JSON.stringify(store[key]) !== JSON.stringify(def.default ?? def.options?.find(option => option.default)?.value))
        .map(([key]) => key)
        .sort();
}

/** A report for an issue: what runs, what is changed (names only), the checks, the link log and the readout. */
export function problemReport(now = Date.now()): string {
    return buildReport({
        version: VERSION,
        platform: typeof navigator === "undefined" ? "unknown" : navigator.userAgent.slice(0, 200),
        now,
        changed: changedSettings(),
        checks: runHealthChecks(),
        link: getLinkLog().map(entry => `${new Date(entry.at).toISOString().slice(11, 19)} ${linkLine(entry, id => id)}`),
        perf: readout(now)
    });
}
