/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Much of the plugin rests on Discord's insides, and a Discord update can break any of it. Each part runs on its own
// here, so one that fails never takes the others with it: after a few failures in a row it is left off, tried again
// later, and you are told once. Pure: what is said, and where, is decided by whoever makes the healer.

import { MINUTE } from "./types";

/** failures in a row before a part is left off */
export const FAIL_LIMIT = 3;
/** how long it is left off before it is tried again */
export const RETRY_MS = 10 * MINUTE;

interface PartState { fails: number; error: string; offUntil?: number; told?: boolean; }

export interface Fault { label: string; error: string; retryAt: number; }

export interface HealerHooks {
    /** each failure while the part still runs, for the log */
    onError(label: string, error: unknown): void;
    /** left off, the first time only */
    onOff(label: string): void;
    /** worked again after being left off */
    onBack(label: string): void;
}

/**
 * What went wrong, short enough for a line. Only the messages JavaScript writes itself are repeated: others can quote
 * something you typed, and this ends up in a problem report.
 */
export function errorLine(error: unknown): string {
    const { name = "Error", message = "" } = (error ?? {}) as { name?: string; message?: string; };
    return name === "TypeError" || name === "ReferenceError" ? `${name}: ${message}`.slice(0, 100) : String(name).slice(0, 40);
}

export function createHealer(hooks: HealerHooks) {
    const parts = new Map<string, PartState>();
    return {
        /**
         * Runs one part and hands back what it gave, or nothing when it failed or is off. keep: never left off, for what
         * has to be tried every time, like the lock's own clock.
         */
        run<T>(label: string, work: () => T, now: number, keep = false): T | undefined {
            const known = parts.get(label);
            if (!keep && known?.offUntil !== undefined && now < known.offUntil) return undefined;
            try {
                const result = work();
                if (known) {
                    parts.delete(label);
                    if (known.told) hooks.onBack(label);
                }
                return result;
            } catch (error) {
                // written down before anybody is told, since telling can bring us straight back here
                const next: PartState = { fails: (known?.fails ?? 0) + 1, error: errorLine(error), told: known?.told };
                if (next.fails >= FAIL_LIMIT) next.offUntil = now + RETRY_MS;
                parts.set(label, next);
                if (next.fails <= FAIL_LIMIT) hooks.onError(label, error);
                if (next.offUntil !== undefined && !next.told) {
                    next.told = true;
                    hooks.onOff(label);
                }
                return undefined;
            }
        },
        /** what is off, or failing every time, right now */
        faults: (): Fault[] => [...parts].filter(([, part]) => part.offUntil !== undefined)
            .map(([label, part]) => ({ label, error: part.error, retryAt: part.offUntil! })),
        /** every part gets another try at once, like after a release */
        wake() {
            for (const part of parts.values()) if (part.offUntil !== undefined) part.offUntil = 0;
        },
        clear: () => parts.clear()
    };
}
