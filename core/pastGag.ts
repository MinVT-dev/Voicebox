/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Your own commands never hand your words a way past what holds you.

import { Command, CommandName, parseCommand } from "./commands";
import { effectiveRestraints } from "./events";
import { cornered } from "./lock";
import { kneeling } from "./speech";
import { GagState } from "./types";

/** Whether anything holds your words right now: a gag, a lock, the corner or a restraint on speaking. */
export function wordsHeld(state: GagState, now: number): boolean {
    const on = effectiveRestraints(state, now);
    return !!state.lock || state.soft.some(g => !g.expiresAt || g.expiresAt > now) || !!cornered(state, now) || !!kneeling(state, now)
        || on.silenced || on.mayi || on.spoken || on.phrasebook;
}

/** these choose words that come out clear, which is all they do, so only your keyholders send them */
const CLEAR_WORDS = new Set<CommandName>(["ending", "opening", "keep", "gagrule", "phrase", "kneel", "releaseline"]);
/** these put words where others read them (a blindfold's line goes out as typed from a phone), so they wait while you're held */
const SPOKEN = new Set<CommandName>(["actions", "petname", "statustext", "bio", "blindfold", "deprive", "ootd"]);
/** word settings a lock takes its own copy of when it starts, so changing them only reaches a casual gag */
const COPIED = new Set(["requiredEnding", "requiredOpening", "vocabulary", "customSwaps", "customFillers"]);
/** and those that act at once, whatever holds you */
const LIVE = new Set(["phrasebook", "statusCollarText", "collarVow", "excludedPlaces", "blindfoldLine", "cardTitle", "profileShareScores", "petTreat"]);

/** Whether giving a setting this value would let words past what holds you now. Emptying one never does. */
export function settingReaches(state: GagState, setting: string, value: unknown, now: number): boolean {
    if (!value) return false;
    if (COPIED.has(setting)) return state.soft.some(g => !g.expiresAt || g.expiresAt > now);
    return LIVE.has(setting) && wordsHeld(state, now);
}

/** Why this command of your own would let your words past what holds you, or null. Taking something away never does. */
export function pastYourGag(state: GagState, command: Command, now: number): string | null {
    const { name } = command;
    const adds = command.text !== undefined || !!command.pairs;
    // a rule for some places is judged by the rule in it
    if (name === "onlyif" && command.queue) {
        const inner = parseCommand(command.queue.line);
        return inner?.ok ? pastYourGag(state, inner.command, now) : null;
    }
    if (CLEAR_WORDS.has(name) && adds) return `!${name} chooses words that get past a gag, so only your keyholders send it.`;
    if (name === "set" && command.setting && settingReaches(state, command.setting, command.settingValue, now))
        return `\`${command.setting}\` could let your words past what holds you. Change it once you're free.`;
    // answering is only for a riddle somebody set: with none open, those words would just be talking
    if (name === "solve" && !state.riddle && wordsHeld(state, now)) return "There's no riddle to answer.";
    return SPOKEN.has(name) && adds && wordsHeld(state, now) ? `!${name} would let your own words out while you're held.` : null;
}
