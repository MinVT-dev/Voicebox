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

const LIGHT = "<defs><radialGradient id='pad' cx='0.38' cy='0.28' r='0.85'><stop offset='0' stop-color='#ffe9a8'/><stop offset='0.45' stop-color='#e2a92a'/><stop offset='1' stop-color='#8a5a08'/></radialGradient>"
    + "<linearGradient id='steel' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='#fff'/><stop offset='0.4' stop-color='#a9b2ba'/><stop offset='0.6' stop-color='#eef1f4'/><stop offset='1' stop-color='#6c757e'/></linearGradient></defs>";
const PAW = `<g fill='url(#pad)' stroke='#3a2400' stroke-width='1.4'><path d='M 16 14.5 C 20.5 14.5 25 19.5 24.4 24 C 24 27.6 20 27.4 16 27.4 C 12 27.4 8 27.6 7.6 24 C 7 19.5 11.5 14.5 16 14.5 Z'/>${
    [[5.4, 14.6, -28], [11.8, 7.4, -10], [20.2, 7.4, 10], [26.6, 14.6, 28]].map(([x, y, turn]) => `<ellipse cx='${x}' cy='${y}' rx='3.5' ry='4.6' transform='rotate(${turn} ${x} ${y})'/>`).join("")}</g>`;
const LINKS = ["<rect x='3.5' y='4' width='11' height='17' rx='5.5' transform='rotate(-45 9 12.5)'/>", "<rect x='16.5' y='13' width='11' height='17' rx='5.5' transform='rotate(-45 22 21.5)'/>"];
const CHAIN = `<g transform='translate(0.4 0) scale(0.93)'><g fill='none' stroke='#1c2025' stroke-width='5.6'>${LINKS.join("")}</g><g fill='none' stroke='url(#steel)' stroke-width='3.4'>${LINKS.join("")}</g></g>`;

/** The pointer as a CSS value. Its point is near the top left, like an arrow's. */
export function cursorValue(cursor: Cursor): string {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'>${LIGHT}${cursor === "chain" ? CHAIN : PAW}</svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 6 6, auto`;
}

/**
 * The same rules at less cost, for light mode. A blur is worked out again for every picture drawn; at the lightest what
 * it hid is see-through instead, which hides it just as well. A blur over the whole window goes at once.
 */
export function cheaply(css: string, level: 0 | 1 | 2): string {
    if (!level) return css;
    // the fog that lost its blur is drawn thicker, or it would hide less
    const flat = css.replace(/backdrop-filter: blur\([^)]*\)/g, "backdrop-filter: none").replace("rgb(210 215 225 / 14%)", "rgb(210 215 225 / 60%)");
    return level < 2 ? flat : flat.replace(/filter: blur\([^)]*\)/g, `filter: opacity(${COVERED})`);
}
/** what is left of something hidden at the lightest */
export const COVERED = 0.03;
