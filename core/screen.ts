/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// What the screen restraints decide, kept apart from the page they act on.

import { Cursor } from "./types";

export interface KeyPress {
    key: string;
    ctrlKey?: boolean;
    altKey?: boolean;
    metaKey?: boolean;
    getModifierState?(key: string): boolean;
}

/** what typing itself needs: selecting, copying, undoing and moving about */
const TYPING_KEYS = new Set(["a", "c", "x", "v", "z", "y", "backspace", "delete", "arrowleft", "arrowright", "arrowup", "arrowdown", "home", "end", "enter"]);
const MODIFIERS = new Set(["Alt", "AltGraph", "Control", "Meta", "Shift"]);

/** Gloves: whether a key press is one of Discord's shortcuts rather than part of typing. */
export function isShortcut(press: KeyPress): boolean {
    const { key = "", ctrlKey, altKey, metaKey } = press;
    if (MODIFIERS.has(key) || press.getModifierState?.("AltGraph")) return false;
    // closing the window is never taken from you
    if (altKey && key === "F4") return false;
    // Windows reports AltGr, which types characters, as Ctrl and Alt together
    if (ctrlKey && altKey && key.length === 1) return false;
    if (altKey) return true;
    return !!(ctrlKey || metaKey) && !TYPING_KEYS.has(key.toLowerCase());
}

/** Text as it may stand between the quotes of a CSS string. */
export const cssString = (text: string) => [...text].map(c => c < " " ? " " : c === '"' || c === "\\" ? `\\${c}` : c).join("");

/** Each author is shown under the next one's name. With only one, there is nobody to swap with. */
export const shuffled = <T,>(authors: T[], names: string[]): [T, string][] =>
    authors.length < 2 ? [] : authors.map((author, at) => [author, names[(at + 1) % names.length]]);

const PAW = "<g fill='#d4a017' stroke='#3a2400' stroke-width='1.5'><ellipse cx='16' cy='21' rx='8' ry='7'/><circle cx='5' cy='13' r='4'/><circle cx='12' cy='6' r='4'/><circle cx='21' cy='6' r='4'/><circle cx='27' cy='13' r='4'/></g>";
const CHAIN = "<g fill='none' stroke='#b9bec9' stroke-width='3.5'><rect x='3' y='3' width='13' height='19' rx='6.5' transform='rotate(-45 9 12)'/><rect x='15' y='12' width='13' height='19' rx='6.5' transform='rotate(-45 21 21)'/></g>";

/** The pointer as a CSS value. Its point is near the top left, like an arrow's. */
export function cursorValue(cursor: Cursor): string {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'>${cursor === "chain" ? CHAIN : PAW}</svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 6 6, auto`;
}
