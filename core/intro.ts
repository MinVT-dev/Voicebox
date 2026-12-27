/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Small words of help: an example for each setting, and a card that introduces somebody to holding your keys. Pure.

import { OWN_SETTINGS } from "./ownSettings";
import { Permissions } from "./types";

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

const FIRST: [permission: keyof Permissions, line: string][] = [
    ["gag", "`!gag ball 30m` gags me for half an hour, `!ungag` takes it off"],
    ["lock", "`!lock 1h` locks it on for an hour of my time online"],
    ["adjust", "`!tighten`, `!loosen` and `!addtime 10m` change what is running"],
    ["release", "`!unlock` lets me out"],
    ["restrain", "`!restrain cuffs on` puts gear on, `!collar 7d` a collar"],
    ["rules", "`!rules` shows my rules; you can set new ones"],
    ["punish", "`!punish` gives a punishment"]
];

/** For somebody who has just become a keyholder: what they can type here, by what they may do. */
export function introCard(perms: Permissions): string {
    const may = FIRST.filter(([permission]) => perms[permission]).slice(0, 5).map(([, line]) => `- ${line}`);
    return [
        "**You hold my keys now**",
        "I use Voicebox, a plugin that garbles what I write and lets the people I chose decide how. You need nothing: just type here.",
        ...may.length ? may : ["- You can look, for now: I haven't let you change anything yet"],
        "- `!status` how I am right now, `!help` everything you can do",
        "-# Ask me what I like first. I can always take your keys back."
    ].join("\n");
}
