/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Two things worth a word: this computer's clock jumping, and other plugins that get in this one's way. Pure.

import { formatDuration } from "./text";

/** smaller differences are ordinary: a clock being set right, a busy moment */
const JUMP_MS = 2 * 60_000;

/** How far the clock moved more than the time that really passed between two looks; 0 when it kept pace. */
export function clockJump(before: { wall: number; steady: number; } | undefined, now: { wall: number; steady: number; }): number {
    if (!before) return 0;
    const extra = now.wall - before.wall - (now.steady - before.steady);
    return Math.abs(extra) >= JUMP_MS ? extra : 0;
}

export const jumpLine = (ms: number): string =>
    `This computer's clock went ${ms > 0 ? "forward" : "back"} by ${formatDuration(Math.abs(ms))}${ms > 0 ? " (or it was asleep)" : ""}. `
    + "A lock's timer counts running time, so it didn't move. Anything with a date (your collar, timed gags, reminders) follows the clock.";

/** Plugins that touch the same things, and what may be seen. None of them has to be switched off. */
export const CLASHES: Record<string, string> = {
    Decor: "also draws avatar decorations; your collar is shown over them",
    KeyboardSounds: "its sounds play over your gear's typing sounds, and some of its sound packs fail on every key",
    MessageClickActions: "can open an edit with a double click, which a lock then refuses",
    MessageLogger: "keeps messages the plugin deleted, so the link's small dots stay visible to you",
    SilentTyping: "hides your typing, which some rules and games look at",
    TextReplace: "changes your words before or after they are gagged",
    PreviewMessage: "shows your message as you typed it, not as it goes out"
};

export const clashesWith = (on: (name: string) => boolean): string[] =>
    Object.entries(CLASHES).filter(([name]) => on(name)).map(([name, what]) => `${name}: ${what}`);
