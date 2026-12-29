/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Heavy cuffs: each letter you type reaches the box a moment late.

export const LAG_MS = 700;
export const LAG_GAP_MS = 150;

export interface Key { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; isComposing?: boolean; }

/**
 * What to do with a key press while this many letters are still on their way.
 * takeback: Backspace removes the last one waiting. wait: Enter would send an unfinished message.
 */
export function lagKey({ key, ctrlKey, metaKey, altKey, isComposing }: Key, waiting: number): "hold" | "takeback" | "wait" | "pass" {
    if (isComposing || metaKey) return "pass";
    // AltGr arrives as Ctrl and Alt together, and types a character
    if (ctrlKey && !altKey) return "pass";
    if ([...key].length === 1) return "hold";
    if (!waiting) return "pass";
    return key === "Backspace" ? "takeback" : key === "Enter" ? "wait" : "pass";
}

/** Delivers letters in order, each at least delayMs after it was typed. */
export function createLag(insert: (text: string) => void, delayMs: number | (() => number) = LAG_MS, gapMs = LAG_GAP_MS) {
    const waiting: ReturnType<typeof setTimeout>[] = [];
    let lastDue = 0;
    return {
        push(text: string) {
            const now = Date.now();
            lastDue = Math.max(now + (typeof delayMs === "function" ? delayMs() : delayMs), waiting.length ? lastDue + gapMs : 0);
            waiting.push(setTimeout(() => {
                waiting.shift();
                insert(text);
            }, lastDue - now));
        },
        /** Drops the newest letter still on its way. False when there is none. */
        takeBack() {
            const timer = waiting.pop();
            if (timer !== undefined) clearTimeout(timer);
            return timer !== undefined;
        },
        pending: () => waiting.length,
        clear() {
            waiting.splice(0).forEach(clearTimeout);
        }
    };
}
