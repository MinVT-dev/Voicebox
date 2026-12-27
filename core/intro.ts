/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// An example for each setting, for the small ⓘ beside it. Pure.

import { OWN_SETTINGS } from "./ownSettings";

/** settings where an example says more than their kind does */
const EXAMPLES: Record<string, string> = {
    intensity: "3 leaves you half readable; 10 is only \"mmm\"",
    schedule: "22:00-07:00 gags you every night",
    forbiddenWords: "please, sorry: using either is a strike or a block",
    requiredEnding: "Miss: every message has to end with it",
    messageRation: "20 lets you send twenty messages an hour; 0 is no limit",
    gagOfDayPool: "ball, tape, cat: one of those three each day",
    gagReach: "tape, ball: links and code are garbled too under those two",
    tiredMouth: "eight messages in two minutes are two levels worse",
    timeStyle: "in 2y 11mo, on 1 Dec 2029, or both together",
    ownerSafeword: "on: they can type !config safeword off while you wear their collar, not only on",
    chipFade: "the chip goes nearly clear while your pointer is over it",
    modeSchedule: "work=mon-fri, play=sat-sun puts those setups on by the day",
    alertQuiet: "23:00-08:00 holds alerts back at night",
    curfew: "23:00-07:00 closes the places outside your confinement"
};

export function exampleOf(key: string): string {
    const spec = OWN_SETTINGS[key];
    if (!spec) return "";
    const own = Object.hasOwn(EXAMPLES, key) ? `For example: ${EXAMPLES[key]}.\n` : "";
    const value = spec.kind === "switch" ? "on" : spec.kind === "number" ? String(Math.max(spec.min, Math.min(spec.max ?? 30, 30)))
        : spec.kind === "choice" ? spec.options.at(-1)! : "your words, or off";
    const takes = spec.kind === "switch" ? "on or off" : spec.kind === "choice" ? spec.options.join(", ")
        : spec.kind === "number" ? `a number from ${spec.min}${spec.max === undefined ? "" : ` to ${spec.max}`}` : "text, or off";
    return `${own}Takes ${takes}.\nFrom a chat: !set ${key} ${value}`;
}
