/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// How much of the processor the plugin's own code uses, by part. Every part is timed where it runs, and time spent in a
// part inside another counts once. What drawing its styles costs Discord isn't in it, and the panel says so. Pure.

export const USAGE_PARTS = ["beat", "screen", "messages", "sending", "saving", "drawing"] as const;
export type UsagePart = typeof USAGE_PARTS[number];
export const PART_LABELS: Record<UsagePart, string> = {
    beat: "Regular beat", screen: "Screen effects and chips", messages: "Messages coming in", sending: "Your messages going out",
    saving: "Saving", drawing: "Collar and gear pictures"
};

interface Bucket { at: number; ms: Partial<Record<UsagePart, number>>; }
export interface Usage { buckets: Bucket[]; parts: Partial<Record<UsagePart, { n: number; total: number; max: number; }>>; }

const BUCKET_MS = 5000;
/** ten minutes of buckets */
const KEEP = 120;

export const newUsage = (): Usage => ({ buckets: [], parts: {} });

/** Notes one run. It changes what it is given: this is called often, and must cost next to nothing itself. */
export function noteUse(usage: Usage, part: UsagePart, ms: number, now: number) {
    const at = Math.floor(now / BUCKET_MS) * BUCKET_MS;
    let last = usage.buckets.at(-1);
    if (last?.at !== at) {
        usage.buckets.push(last = { at, ms: {} });
        if (usage.buckets.length > KEEP) usage.buckets.shift();
    }
    last.ms[part] = (last.ms[part] ?? 0) + ms;
    const known = usage.parts[part] ??= { n: 0, total: 0, max: 0 };
    known.n++;
    known.total += ms;
    known.max = Math.max(known.max, ms);
}

export interface UsageRow { part: UsagePart; share: number; n: number; average: number; max: number; }

/** Each part's share of one processor core over the last while, the busiest first. */
export function usageRows(usage: Usage, now: number, since: number, spanMs = 60_000): UsageRow[] {
    const span = Math.max(BUCKET_MS, Math.min(spanMs, now - since));
    const recent = usage.buckets.filter(bucket => bucket.at > now - span - BUCKET_MS);
    return USAGE_PARTS.map(part => {
        const { n = 0, total = 0, max = 0 } = usage.parts[part] ?? {};
        return { part, share: recent.reduce((sum, bucket) => sum + (bucket.ms[part] ?? 0), 0) / span * 100, n, average: n ? total / n : 0, max };
    }).sort((a, b) => b.share - a.share);
}

/** the plugin's share of a core for each half minute, oldest first, for a small graph */
export function usageGraph(usage: Usage, now: number, points = 20, stepMs = 30_000): number[] {
    const out = Array.from({ length: points }, () => 0);
    for (const bucket of usage.buckets) {
        const slot = points - 1 - Math.floor((now - bucket.at) / stepMs);
        if (slot >= 0 && slot < points) out[slot] += Object.values(bucket.ms).reduce((sum, ms) => sum + ms, 0) / stepMs * 100;
    }
    return out;
}

export const percent = (share: number): string => share < 0.01 ? "under 0.01%" : `${share.toFixed(share < 1 ? 2 : 1)}%`;

// ---- Discord's own processes, as its main process counts them ----

export interface ProcessSample { pid: number; kind: string; cpuSeconds?: number; memoryKb: number; }
export interface ProcessRow { pid: number; label: string; share?: number; memoryMb: number; }

const KINDS: Record<string, string> = { Browser: "Discord itself", Tab: "The window (all plugins and Discord's own code)", GPU: "Graphics", Utility: "Helper" };

/** Two counts a few seconds apart as shares of one core. A process that is new has no share yet. */
export function processRows(before: { at: number; list: ProcessSample[]; } | undefined, now: { at: number; list: ProcessSample[]; }): ProcessRow[] {
    const seconds = before ? (now.at - before.at) / 1000 : 0;
    return now.list.map(({ pid, kind, cpuSeconds, memoryKb }) => {
        const old = before?.list.find(sample => sample.pid === pid)?.cpuSeconds;
        const share = seconds > 0 && old !== undefined && cpuSeconds !== undefined ? Math.max(0, (cpuSeconds - old) / seconds * 100) : undefined;
        return { pid, label: KINDS[kind] ?? kind, share, memoryMb: memoryKb / 1024 };
    }).sort((a, b) => (b.share ?? 0) - (a.share ?? 0) || b.memoryMb - a.memoryMb);
}
