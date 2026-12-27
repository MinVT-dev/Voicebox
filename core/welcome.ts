/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The welcome card: one message for a new keyholder, with what they may do and how to start. Sent only when the wearer
// asks for it. Fixed words, so it can't be a way past a gag. Pure.

import { plural, section, small } from "./format";
import { PERMISSION_NAMES, Permissions } from "./types";

/** what each permission lets them do, and one command to try it with */
const MAY: Record<keyof Permissions, [what: string, example?: string]> = {
    gag: ["put a gag on me", "`!gag ball 10m` gags me for ten minutes"],
    adjust: ["change how hard things are, and give tasks", "`!loosen` makes it easier, `!tighten` harder"],
    release: ["let me out", "`!unlock` ends a lock, `!ungag` takes a gag off"],
    lock: ["start a Strict lock", "`!lock 15m` locks it on for fifteen minutes"],
    helpless: ["start a Helpless lock, which blocks more"],
    punish: ["hand out punishments", "`!corner 5m` sends me to the corner"],
    rules: ["set rules for how I speak", "`!slow 30` lets me say something every 30 seconds"],
    restrain: ["put gear on me", "`!restrain mitts 10m` for ten minutes"],
    rename: ["pick a pet name and a status others see", "`!petname Bunny`"],
    toys: ["use toys on me", "`!toy feather 2m`"],
    settings: ["change some of my settings", "`!config` lists them"]
};
/** enough to start with: more would only be another manual */
const EXAMPLES = 4;

export interface WelcomeFacts { safeword: boolean; hardReleaseHours: number; }

export function welcomeCard(perms: Permissions, facts: WelcomeFacts): string {
    const may = PERMISSION_NAMES.filter(name => perms[name]);
    return [
        "**Welcome, keyholder**",
        "You hold a key to me in Voicebox. There is nothing to install: type a command here, and my plugin answers.",
        ...section("🔑", "What you may do", may.length ? may.map(name => MAY[name][0]) : ["nothing yet: I still have to choose"]),
        ...section("▶️", "Try one", ["`!status` shows how I am right now", ...may.flatMap(name => MAY[name][1] ?? []).slice(0, EXAMPLES), "`!help` lists everything you can send"]),
        ...section("🤝", "Good to know", [
            "In a server, mention me after the command",
            "Ask me about my limits before you try something new",
            facts.safeword ? "My safeword ends everything at once, whenever I need it" : "My safeword is off, so check on me: a lock ends by its timer, by a keyholder, or at its hard release",
            `Every lock ends after ${plural(facts.hardReleaseHours, "hour")} at the latest`
        ]),
        small("My plugin wrote this because I asked it to.")
    ].join("\n");
}
