/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The logo: a padlock whose body is a speech bubble, with a voice wave where the keyhole would be. Pure.

/** on a 24 grid, the size Discord draws its own icons for */
export const SHACKLE = "M 7.5 10 V 6.75 A 4.5 4.5 0 0 1 16.5 6.75 V 10";
/** lifted and swung open: only its left leg is still in */
export const SHACKLE_OPEN = "M 7.5 10 V 5.75 A 4.5 4.5 0 0 1 16.2 4.2";
export const BUBBLE = "M 6.5 9 H 17.5 A 3.5 3.5 0 0 1 21 12.5 V 16.5 A 3.5 3.5 0 0 1 17.5 20 H 10.2 L 6.9 22.6 A 0.75 0.75 0 0 1 5.7 22 V 19.9 A 3.5 3.5 0 0 1 3 16.5 V 12.5 A 3.5 3.5 0 0 1 6.5 9 Z";
/** the wave: how far left each bar starts, and how tall it is, around the bubble's middle */
const BARS = [[7.55, 3.2], [10.15, 6.4], [12.75, 4.2], [15.35, 7], [17.95, 3.2]] as const;
const BAR = 1.5;
const MIDDLE = 14.5;

/** the bars as one shape, so they can be cut out of the bubble */
export const WAVE = BARS.map(([x, height]) =>
    `M ${x - BAR} ${(MIDDLE - height / 2 + BAR / 2).toFixed(2)} a ${BAR / 2} ${BAR / 2} 0 0 1 ${BAR} 0 v ${(height - BAR).toFixed(2)} a ${BAR / 2} ${BAR / 2} 0 0 1 ${-BAR} 0 Z`).join(" ");

/** The logo in colour, for a place of a given size. Without a tile only the lock is drawn. */
export const logoSvg = (size: number, tile = true) => [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">`,
    "<defs>",
    '<linearGradient id="tile" x1="0" y1="0" x2="0.6" y2="1"><stop offset="0" stop-color="#2b2340"/><stop offset="1" stop-color="#120e1c"/></linearGradient>',
    '<linearGradient id="enamel" x1="0.15" y1="0" x2="0.6" y2="1"><stop offset="0" stop-color="#b98cff"/><stop offset="0.45" stop-color="#8a4bf0"/><stop offset="1" stop-color="#4f1fa8"/></linearGradient>',
    '<linearGradient id="gold" x1="0" x2="1"><stop offset="0" stop-color="#8a5f0d"/><stop offset="0.12" stop-color="#fff0b8"/><stop offset="0.24" stop-color="#e3b03a"/><stop offset="0.5" stop-color="#ffe9a3"/><stop offset="0.74" stop-color="#d49a22"/><stop offset="0.87" stop-color="#fbe08c"/><stop offset="1" stop-color="#7a5208"/></linearGradient>',
    '<linearGradient id="cream" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffaf0"/><stop offset="1" stop-color="#f3dcc0"/></linearGradient>',
    '<radialGradient id="glow" cx="0.5" cy="0.55" r="0.5"><stop offset="0" stop-color="#9b59ff" stop-opacity="0.55"/><stop offset="1" stop-color="#9b59ff" stop-opacity="0"/></radialGradient>',
    "</defs>",
    tile ? '<rect width="512" height="512" rx="116" fill="url(#tile)"/><rect x="5" y="5" width="502" height="502" rx="111" fill="none" stroke="#fff" stroke-width="4" opacity="0.09"/><circle cx="256" cy="286" r="230" fill="url(#glow)"/>' : "",
    // the grid is 24: sixteen and a half to one, set in the middle of the tile
    `<g transform="translate(${tile ? "58 50" : "10 0"}) scale(${tile ? 16.5 : 20.5})">`,
    `<path d="${SHACKLE}" fill="none" stroke="#2a1a02" stroke-width="3.5" stroke-linecap="butt"/><path d="${SHACKLE}" fill="none" stroke="url(#gold)" stroke-width="2.7"/>`,
    '<path d="M 8.5 6.6 A 3.6 3.6 0 0 1 11.2 3.3" fill="none" stroke="#fffbe6" stroke-width="0.55" stroke-linecap="round" opacity="0.9"/>',
    `<path d="${BUBBLE}" fill="url(#enamel)" stroke="#2a0f5e" stroke-width="0.55" stroke-linejoin="round"/>`,
    // light on the upper rim, and shade gathering underneath
    '<path d="M 4.1 13 A 2.9 2.9 0 0 1 7 10 H 17" fill="none" stroke="#fff" stroke-width="0.6" stroke-linecap="round" opacity="0.6"/>',
    '<path d="M 19.9 15 V 16.4 A 2.6 2.6 0 0 1 17.3 19 H 10.4" fill="none" stroke="#2a0f5e" stroke-width="0.7" stroke-linecap="round" opacity="0.45"/>',
    `<path d="${WAVE}" transform="translate(0 0.3)" fill="#2a0f5e" opacity="0.55"/><path d="${WAVE}" fill="url(#cream)"/>`,
    "</g></svg>"
].join("");
