/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Sound packs: the same little noises when something is put on or taken off, with a different feel. Pure.

export type Pack = "default" | "leather" | "metal" | "silk";
export type Tone = [from: number, to: number, seconds: number, cutoff: number];
export type Wave = "sawtooth" | "square" | "triangle" | "sine";

/** the sounds a pack changes: the ones that go with putting something on or taking it off */
export const PACK_SOUNDS: readonly string[] = ["cinch", "thud", "zip", "clink", "snap", "spring", "buckle", "unbuckle"];

/** pitch, length and brightness of each pack, and what the sound is made of */
const PACKS: Record<Exclude<Pack, "default">, { pitch: number; length: number; bright: number; wave: Wave; }> = {
    leather: { pitch: 0.7, length: 1.3, bright: 0.5, wave: "triangle" },
    metal: { pitch: 1.6, length: 1.2, bright: 1.8, wave: "square" },
    silk: { pitch: 1.2, length: 1.7, bright: 0.6, wave: "sine" }
};

export const isPack = (value: unknown): value is Pack => value === "default" || (typeof value === "string" && Object.hasOwn(PACKS, value));

/** the tone a pack gives a sound; any sound a pack does not cover stays as it was */
export function packTone(sound: string, tone: Tone, pack: unknown): { tone: Tone; wave: Wave; } {
    if (!isPack(pack) || pack === "default" || !PACK_SOUNDS.includes(sound)) return { tone, wave: "sawtooth" };
    const { pitch, length, bright, wave } = PACKS[pack];
    const [from, to, seconds, cutoff] = tone;
    return { tone: [from * pitch, to * pitch, seconds * length, Math.min(20_000, cutoff * bright)], wave };
}
