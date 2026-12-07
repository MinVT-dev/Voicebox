/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { LockLevel, Padlock, PenaltyEffect, Restraint } from "./types";

export interface LockTemplate {
    level: LockLevel;
    padlock: Padlock;
    /** ignored by keyholder and mystery locks */
    minutes: number;
    layers: string[];
    /** put on with the lock, and taken off when it ends */
    restraints?: Restraint[];
}

export const BUILT_IN_TEMPLATES: Record<string, LockTemplate> = {
    "Bound 30 min": { level: "helpless", padlock: "timer", minutes: 30, layers: ["stuffed"], restraints: ["straitjacket", "armbinder", "cuffs", "hood"] },
    "Quiet pet": { level: "strict", padlock: "timer", minutes: 45, layers: ["muzzle"], restraints: ["bark", "meek", "shortsight"] },
    "Quick 15 min": { level: "strict", padlock: "timer", minutes: 15, layers: ["muffled"] },
    "Evening 2 h": { level: "helpless", padlock: "timer", minutes: 120, layers: ["ball"] },
    "Mystery": { level: "strict", padlock: "mystery", minutes: 30, layers: ["mystery"] },
    "Keyholder's own": { level: "helpless", padlock: "keyholder", minutes: 60, layers: ["tape"] }
};

/** Settings applied in one go. The keys are setting names. */
export interface PenaltyProfile {
    penaltyUngagMinutes: number;
    penaltyBlockedMinutes: number;
    penaltyRuleMinutes: number;
    penaltyForbiddenMinutes: number;
    penaltyConfinementMinutes: number;
    penaltyUnmuteMinutes: number;
    penaltyDeviceMinutes: number;
    penaltySwitchOffMinutes: number;
    penaltyCapMinutes: number;
    penaltyEscalate: boolean;
    penaltyEffect: PenaltyEffect;
    penaltyEffectEvery: number;
    penaltyEffectMinutes: number;
    penaltyLadder: string;
}

const profile = (base: number, cap: number, escalate: boolean, every: number, minutes: number, ladder: string): PenaltyProfile => ({
    penaltyUngagMinutes: base,
    penaltyBlockedMinutes: base,
    penaltyRuleMinutes: Math.ceil(base / 2),
    penaltyForbiddenMinutes: base,
    penaltyConfinementMinutes: base,
    penaltyUnmuteMinutes: base,
    penaltyDeviceMinutes: base * 2,
    penaltySwitchOffMinutes: base * 3,
    penaltyCapMinutes: cap,
    penaltyEscalate: escalate,
    penaltyEffect: "ladder",
    penaltyEffectEvery: every,
    penaltyEffectMinutes: minutes,
    penaltyLadder: ladder
});

export const PENALTY_PROFILES: Record<"Gentle" | "Firm" | "Harsh" | "Extreme", PenaltyProfile> = {
    Gentle: profile(2, 20, false, 3, 3, "2: tighten; 4: mitts; 6: blindfold"),
    Firm: profile(5, 90, false, 2, 5, "1: tighten; 2: mitts; 3: blindfold; 5: layer, slow; 7: voice"),
    Harsh: profile(10, 360, true, 1, 10, "1: tighten, mitts; 2: blindfold; 3: layer, slow; 4: voice, nomedia; 5: whisper, wordlimit; 6: earmuffs, deafen"),
    Extreme: profile(15, 1440, true, 1, 20, [
        "1: tighten, meek", "2: mitts, cuffs", "3: tighten, blindfold", "4: layer, blankface", "5: tighten, sealed, slow",
        "6: tighten, corset", "7: voice, nomedia", "8: tighten, hood, blinkers", "9: layer, wordlimit",
        "10: tighten, earmuffs, deafen", "11: tighten, whisper", "12: tighten, spoiler"
    ].join("; "))
};
