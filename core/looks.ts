/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Looks that are yours: which accessories each pet wears, your own title line, and the trail a leash leaves behind
// your pointer. Pure.

import { ACCESSORIES, Accessory, PetType } from "./types";

export const DEFAULT_ACCESSORIES: Accessory[] = ["ears", "tail"];

/** "kitten=ears,bell; puppy=tail": what this kind of pet wears, or ears and a tail when nothing readable says */
export function petAccessoriesFor(text: string | undefined, kind: PetType): Accessory[] {
    for (const part of (text ?? "").split(";")) {
        const [name, list = ""] = part.split("=").map(word => word.trim().toLowerCase());
        if (name !== kind) continue;
        const chosen = list.split(/[\s,+]+/).filter((word): word is Accessory => (ACCESSORIES as readonly string[]).includes(word));
        if (chosen.length) return [...new Set(chosen)];
    }
    return [...DEFAULT_ACCESSORIES];
}

/** your own title line as it goes into a card: words, numbers, emoji and plain punctuation, never a mention or markup */
export const cleanTitle = (text: string | undefined): string =>
    (text ?? "").normalize("NFKC").replace(/[^\p{L}\p{N}\p{Extended_Pictographic} _.,'!?-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 60);

export interface Point { x: number; y: number; at: number; }
export const TRAIL_LENGTH = 14;
const TRAIL_MS = 600;

/** where the pointer has just been: a short tail, and nothing older than a moment */
export function trail(points: Point[], next: Point): Point[] {
    return [...points.filter(point => next.at - point.at <= TRAIL_MS), next].slice(-TRAIL_LENGTH);
}
