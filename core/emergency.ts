/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The emergency code: a way out you set up beforehand, for when the safeword is switched off. It works once, ends
// everything, a steel collar included, and never costs a penalty. Pure.

import { hashCode, isWearing, releaseEverything } from "./lock";
import { formatDuration } from "./text";
import { GagState, MINUTE } from "./types";

/** what is kept of a code: never the code itself */
export interface Emergency { hash: string; salt: string; tries?: number; waitUntil?: number; }

export const CODE_HINT = "6 to 32 letters and numbers, without spaces";
const CODE = /^[\p{L}\p{N}-]{6,32}$/u;
/** wrong codes in a row before a short wait. Short on purpose: somebody in a hurry mistypes */
const TRIES = 5;
export const WAIT_MS = MINUTE / 2;

const hashOf = (code: string, salt: string) => {
    const plain = code.normalize("NFKC").toLowerCase();
    return hashCode(plain, salt) + hashCode(plain, `${salt}/2`);
};

/** "!safeword blue-lantern-7": the code in it, when it has the shape of one */
export function codeIn(content: string): string | undefined {
    const code = /^!safeword\s+(\S+)$/i.exec(content.trim())?.[1];
    return code && CODE.test(code) ? code : undefined;
}

export const EMERGENCY_HELD = "The emergency code can only be changed when you aren't gagged, restrained or collared.";

/** Sets a code, or takes it away without one. Like the safeword switch, only while nothing is on you. */
export function setEmergency(state: GagState, code: string | undefined, salt: string, now: number): { state: GagState; reason?: string; } {
    if (isWearing(state, now)) return { state, reason: EMERGENCY_HELD };
    if (!code) return { state: { ...state, emergency: undefined } };
    if (!CODE.test(code)) return { state, reason: `A code is ${CODE_HINT}.` };
    return { state: { ...state, emergency: { hash: hashOf(code, salt), salt } } };
}

export type EmergencyResult = { ok: true; state: GagState; } | { ok: false; state: GagState; reason: string; };

/** Tries a code. The right one ends everything, is used up, and leaves the safeword on. */
export function useEmergency(state: GagState, code: string, now: number): EmergencyResult {
    const { emergency } = state;
    if (!emergency) return { ok: false, state, reason: "You haven't set an emergency code." };
    if (now < (emergency.waitUntil ?? 0)) return { ok: false, state, reason: `Too many wrong codes. Try again in ${formatDuration(emergency.waitUntil! - now)}.` };
    if (hashOf(code, emergency.salt) === emergency.hash)
        return { ok: true, state: { ...releaseEverything(state, now, true), emergency: undefined, safewordOff: undefined } };
    const tries = (emergency.tries ?? 0) + 1;
    const next: Emergency = tries >= TRIES ? { ...emergency, tries: 0, waitUntil: now + WAIT_MS } : { ...emergency, tries };
    return { ok: false, state: { ...state, emergency: next }, reason: "That isn't your emergency code." };
}
