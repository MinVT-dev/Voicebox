/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Pet life: what plays under earmuffs, the attention bar, the mystery rule and what gets added to the
// end of a message.

import { addEvent } from "./lock";
import { Cursor, GagState, HOUR, Noise, PetType, Restraints } from "./types";

/** What should be playing: nothing without earmuffs, else a keyholder's choice before your own. */
export const hushOf = (state: GagState, on: Restraints, choice: Noise): Noise => on.earmuffs ? state.noise ?? choice : "off";

/** how long a full attention bar takes to drain, and how much one pet fills it */
export const METER_DRAIN_MS = 2 * HOUR;
export const PET_FILL = 25;
const NEEDY = ["...pet me?", "...please pet me?", "...can this pet have pets?"];

/** 0 to 100, or undefined without a meter */
export const meterLevel = (state: GagState, now: number): number | undefined =>
    state.meter && Math.max(0, Math.round(state.meter.level - Math.max(0, now - state.meter.at) / METER_DRAIN_MS * 100));

export const fed = (state: GagState, now: number): GagState =>
    state.meter ? { ...state, meter: { level: Math.min(100, meterLevel(state, now)! + PET_FILL), at: now } } : state;

const some = <T>(list: T[], now: number) => list[Math.floor(now / 1000) % list.length];

/**
 * What goes on the end of a message: one of the actions, and a plea once the bar is empty. Actions you chose
 * yourself never ride on a gagged one.
 */
export function tailFor(state: GagState, now: number, gagged = false): string {
    return [
        state.actions?.length && !(gagged && state.ownActions) ? `*${some(state.actions, now)}*` : "",
        meterLevel(state, now) === 0 ? some(NEEDY, now) : ""
    ].filter(Boolean).join(" ");
}

interface MysteryRule { label: string; broken(text: string): boolean; }

export const MYSTERY_RULES: Record<string, MysteryRule> = {
    noquestions: { label: "no question marks", broken: text => text.includes("?") },
    noshouting: { label: "no exclamation marks", broken: text => text.includes("!") },
    punctuation: { label: "end every message with punctuation", broken: text => !/[.!?~…]$/.test(text) },
    short: { label: "eight words at most", broken: text => text.split(/\s+/).length > 8 },
    lowercase: { label: "no capital letters", broken: text => /\p{Lu}/u.test(text) },
    noi: { label: "never the word I", broken: text => /(?<![\p{L}\p{N}])i(?![\p{L}\p{N}])/iu.test(text) },
    nono: { label: "never the word no", broken: text => /(?<![\p{L}\p{N}])no(?![\p{L}\p{N}])/iu.test(text) },
    nonumbers: { label: "no numbers", broken: text => /\d/.test(text) }
};
/** how many breaks it takes before the rule is shown */
export const REVEAL_AFTER = 3;

export function newMystery(rng: () => number): NonNullable<GagState["mystery"]> {
    const ids = Object.keys(MYSTERY_RULES);
    return { rule: ids[Math.floor(rng() * ids.length)], breaks: 0 };
}

/** Whether these words break the hidden rule. Links, mentions and custom emoji aren't words. */
export function mysteryBroken(state: GagState, content: string): boolean {
    const rule = MYSTERY_RULES[state.mystery?.rule ?? ""];
    const text = content.replace(/https?:\/\/\S+|<[^<>\s]+>/g, "").trim();
    return !!rule && /\p{L}/u.test(text) && rule.broken(text);
}

/** Counts a break. told is the rule, the moment it is first shown. */
export function mysteryBreak(state: GagState, now: number): { state: GagState; told: string | null; } {
    const { mystery } = state;
    if (!mystery) return { state, told: null };
    const breaks = mystery.breaks + 1;
    const shown = mystery.shown || breaks >= REVEAL_AFTER;
    const told = shown && !mystery.shown ? `The mystery rule was: ${MYSTERY_RULES[mystery.rule]?.label}.` : null;
    const next = { ...state, mystery: { ...mystery, breaks, shown } };
    return { state: told ? addEvent(next, told, now) : next, told };
}

/** What each kind of pet brings: its pointer, and the sound it makes as you speak. Its speech is the pack of the same name. */
export const PET_KINDS: Record<PetType, { cursor: Cursor; sound: "meow" | "woof" | "squeak" | "click"; }> = {
    kitten: { cursor: "paw", sound: "meow" },
    puppy: { cursor: "paw", sound: "woof" },
    bunny: { cursor: "paw", sound: "squeak" },
    doll: { cursor: "chain", sound: "click" },
    fox: { cursor: "paw", sound: "squeak" },
    wolf: { cursor: "paw", sound: "woof" },
    deer: { cursor: "paw", sound: "squeak" },
    raccoon: { cursor: "paw", sound: "squeak" }
};
