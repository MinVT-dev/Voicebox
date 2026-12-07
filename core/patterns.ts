/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Short patterns for a real device, played when something happens (a dare is done, a rule is broken, a lock closes).
// A level is a share of the strongest you allowed, never more than it.

export const PATTERN_NAMES = ["tick", "pulse", "wave", "heartbeat", "long"] as const;
export type PatternName = typeof PATTERN_NAMES[number];
export interface Step { level: number; ms: number; }

const beat: Step[] = [{ level: 0.7, ms: 150 }, { level: 0, ms: 100 }, { level: 0.9, ms: 200 }, { level: 0, ms: 500 }];
const up = [0.2, 0.4, 0.6, 0.8];

export const PATTERNS: Record<PatternName, Step[]> = {
    tick: [{ level: 0.8, ms: 250 }],
    pulse: [0, 1, 2].flatMap((i): Step[] => [{ level: 0.8, ms: 300 }, ...i < 2 ? [{ level: 0, ms: 200 }] : []]),
    wave: [...up, 1, ...[...up].reverse()].map(level => ({ level, ms: 300 })),
    heartbeat: [...beat, ...beat, ...beat],
    long: [{ level: 0.6, ms: 6000 }]
};

/** no pattern is longer than this, however it is made */
export const PATTERN_MAX_MS = 10_000;
/** one after another no closer than this, and no more than this many in ten minutes */
export const PATTERN_GAP_MS = 20_000;
export const PATTERN_PER_TEN_MINUTES = 6;

export const isPattern = (name: string): name is PatternName => (PATTERN_NAMES as readonly string[]).includes(name);
export const patternLength = (steps: Step[]): number => steps.reduce((sum, step) => sum + step.ms, 0);

/** the level at this many milliseconds into a pattern; nothing once it is over */
export function patternLevel(steps: Step[], elapsed: number): number {
    if (elapsed < 0) return 0;
    let at = 0;
    for (const step of steps) {
        at += step.ms;
        if (elapsed < at) return step.level;
    }
    return 0;
}

/** whether another may start, given when the last ones did */
export function mayPlay(playedAt: number[], now: number): boolean {
    const last = playedAt.at(-1);
    if (last !== undefined && now - last < PATTERN_GAP_MS) return false;
    return playedAt.filter(at => now - at < 600_000).length < PATTERN_PER_TEN_MINUTES;
}

/** "dare=pulse, rude=tick": which pattern each kind of event plays; unknown kinds and patterns are left out */
export function parsePatternMap(text: string | undefined, kinds: readonly string[]): Record<string, PatternName> {
    const map: Record<string, PatternName> = {};
    for (const part of (text ?? "").split(/[,;\n]+/)) {
        const [kind, name] = part.split("=").map(word => word.trim().toLowerCase());
        if (kind && name && kinds.includes(kind) && isPattern(name)) map[kind] = name;
    }
    return map;
}
