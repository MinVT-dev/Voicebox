/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Telling you when a newer Voicebox is out: where to look, how to read a version, how to compare two, and the line that
// says it. Pure; the one request is made by the main process, to this one address and nowhere else.

import { formatDuration } from "./text";

/** the plugin's own source on GitHub, where its version is written */
export const UPDATE_URL = "https://raw.githubusercontent.com/MinVT-dev/Voicebox/main/core/types.ts";
export const CHECK_EVERY_MS = 24 * 60 * 60_000;

/** The version written in the plugin's source, or nothing when it isn't there. */
export function readVersion(source: string): string | null {
    return /export const VERSION = "(\d+(?:\.\d+){0,2})"/.exec(source)?.[1] ?? null;
}

const parts = (version: string) => version.split(".").map(Number);

/** Whether the first is a later version than the second: 10.10 is later than 10.9. */
export function isNewer(latest: string, current: string): boolean {
    if (!/^\d+(?:\.\d+){0,2}$/.test(latest) || !/^\d+(?:\.\d+){0,2}$/.test(current)) return false;
    const [a, b] = [parts(latest), parts(current)];
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
        const [x, y] = [a[i] ?? 0, b[i] ?? 0];
        if (x !== y) return x > y;
    }
    return false;
}

/** a version as somebody's plugin says it: only digits and dots, or nothing */
export const cleanVersion = (value: unknown): string | undefined =>
    typeof value === "string" && /^\d+(?:\.\d+){0,2}$/.test(value) ? value : undefined;

/** What to say about somebody else's plugin next to yours: nothing when it is the same, or not known. */
export function versionNote(theirs: string | undefined, ours: string): string {
    const version = cleanVersion(theirs);
    if (!version) return "";
    if (isNewer(ours, version)) return `their plugin is older (V${version}), so some things may not sync`;
    if (isNewer(version, ours)) return `their plugin is newer (V${version})`;
    return "";
}

/** what is known about updates, as one line for the panel */
export function updateLine(current: string, latest: string | undefined, checkedAt: number | undefined, now: number): string {
    if (!latest || !checkedAt) return "Updates: not checked yet.";
    const ago = `checked ${formatDuration(now - checkedAt)} ago`;
    return isNewer(latest, current)
        ? `Updates: V${latest} is out, and you have V${current}. UPDATING.md in the repository shows how (${ago}).`
        : `Updates: you are up to date at V${current} (${ago}).`;
}
