/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Times the plugin's own code where it runs, and asks Discord's main process what its processes use. For the Usage tab.

import { PluginNative } from "@utils/types";

import { newUsage, noteUse, ProcessSample, Usage, UsagePart } from "./core/usage";

let usage: Usage = newUsage();
let since = Date.now();
/** what ran inside the part being timed, so it is counted once */
const inside: number[] = [];

/** Runs something and notes how long it took. Whatever it throws or gives back passes through. */
export function measure<T>(part: UsagePart, run: () => T): T {
    const started = performance.now();
    inside.push(0);
    try {
        return run();
    } finally {
        const took = performance.now() - started;
        const nested = inside.pop()!;
        if (inside.length) inside[inside.length - 1] += took;
        noteUse(usage, part, Math.max(0, took - nested), Date.now());
    }
}

export const usageNow = () => ({ usage, since });
export function clearUsage() {
    usage = newUsage();
    since = Date.now();
}

/** What each of Discord's processes has used, or nothing where that can't be asked. */
export async function discordProcesses(): Promise<{ at: number; list: ProcessSample[]; } | undefined> {
    const native = (globalThis as any).VencordNative?.pluginHelpers?.Voicebox as PluginNative<typeof import("./native")> | undefined;
    try {
        const list = await native?.processUsage?.();
        return list?.length ? { at: Date.now(), list } : undefined;
    } catch {
        return undefined;
    }
}
