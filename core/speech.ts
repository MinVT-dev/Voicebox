/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Restrictions on whether and what you may say, apart from how the gag garbles it.

import { allowanceNow, outOf } from "./budget";
import { allEffects, effectiveRestraints, pressure } from "./events";
import { listsPlace } from "./lock";
import { formatDuration, readable, usedWord } from "./text";
import { DEFAULT_LETTER, Effect, GagState, HOUR, Place, SHRINK } from "./types";

export interface SpeechConfig {
    excluded?: string[];
    /** the wearer's own phrasebook, from their settings */
    phrases?: string[];
    keyholders?: string[];
}

export type SpeechVerdict =
    | { verdict: "block"; reason: string; free?: boolean; }
    /** sent exactly as typed: an allowed phrase */
    | { verdict: "asIs"; }
    | null;

/** Phrases match however they are capitalised or punctuated. */
export const plainPhrase = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export const kneeling = (state: GagState, now: number) =>
    allEffects(state, now).find((e): e is Effect & { type: "kneel"; } => e.type === "kneel");

/** Characters left under a shrinking choker: each message takes some, silence gives it back. */
export const shrinkLimit = (state: GagState, now: number) =>
    Math.max(SHRINK.floor, SHRINK.start - SHRINK.step * pressure(state.sent, now, SHRINK.easeMs));

export function speechVerdict(state: GagState, content: string, place: Place, now: number, config: SpeechConfig): SpeechVerdict {
    if (listsPlace([...config.excluded ?? [], ...state.lock?.excluded ?? []], place)) return null;
    const on = effectiveRestraints(state, now);
    const block = (reason: string): SpeechVerdict => ({ verdict: "block", reason });
    /** blocked, but not held against you */
    const refuse = (reason: string): SpeechVerdict => ({ verdict: "block", reason, free: true });

    if (on.silenced) return block("Silenced: reactions only.");

    const kneel = kneeling(state, now);
    if (kneel) {
        return plainPhrase(content) === plainPhrase(kneel.phrase) ? { verdict: "asIs" }
            : block(`Kneeling for ${formatDuration(kneel.until - now)}: you may only say "${kneel.phrase}".`);
    }

    // your keyholders can always be reached while lines or a spent allowance hold you
    if (!place.keyholderDm) {
        if (state.penance && now < state.penance.until)
            return refuse("You owe lines: write them in the panel. Until then only your keyholders' DMs are open.");
        if (outOf(state, now).messages) return refuse("You're out of messages for today.");
    }

    if (on.mayi && !(state.allowed! > 0)) return block("Permission to speak: wait until you're allowed.");
    if (on.spoken && !(state.spoken?.channelId === place.channelId && state.spoken.left > 0))
        return block("Speak only when spoken to.");
    if (on.nopings) {
        const keyholders = config.keyholders ?? [];
        const others = [...content.matchAll(/<@!?(\d+)>/g)].some(m => !keyholders.includes(m[1]));
        if (others || /<@&\d+>|@(?:everyone|here)\b/.test(content)) return block("No pings: only your keyholders may be mentioned.");
    }
    if (on.shrink) {
        const limit = shrinkLimit(state, now);
        const { length } = [...content.trim()];
        if (length > limit) return block(`Shrinking choker: ${length} of ${limit} characters.`);
    }
    if (on.letterban) {
        const letter = state.letter ?? DEFAULT_LETTER;
        if (readable(content).includes(letter)) return block(`Banned letter: no "${letter}" for you.`);
    }
    // blocked without a strike, or one slip would take the next word, and the next
    if (on.vocabulary) {
        const lost = usedWord(content, state.lostWords ?? []);
        if (lost) return refuse(`You've lost the word "${lost}".`);
    }
    if (on.phrasebook) {
        const phrases = [...config.phrases ?? [], ...state.phrases ?? []].map(plainPhrase).filter(Boolean);
        return phrases.includes(plainPhrase(content)) ? { verdict: "asIs" } : block("Phrasebook: only an approved phrase, as a whole message.");
    }
    return null;
}

/** How many marked words they may still say clearly this hour. */
export function clearLeft(state: GagState, now: number): number {
    const grant = state.clearWords;
    if (!grant) return 0;
    return Math.max(0, grant.perHour - (grant.used ?? []).reduce((sum, [at, n]) => now - at < HOUR ? sum + n : sum, 0));
}

export function spendClear(state: GagState, n: number, now: number): GagState {
    const grant = state.clearWords;
    return !grant || !n ? state : { ...state, clearWords: { ...grant, used: [...(grant.used ?? []).filter(([at]) => now - at < HOUR), [now, n]] } };
}

/** Whether each message uses something up, so every one has to be counted, gagged or not. */
export function spendsSpeech(state: GagState, now: number) {
    const on = effectiveRestraints(state, now);
    return on.mayi || on.spoken || on.shrink || state.lock?.quotaLeft !== undefined || allowanceNow(state, now)?.messages !== undefined;
}
