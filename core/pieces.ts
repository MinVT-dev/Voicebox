/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The put-on animations: which piece has just gone on, how it moves, and the drawing of it. A drawing
// is only ever made of fixed shapes and a real colour, so nothing a person wrote reaches it.

import { Restraint, Restraints } from "./types";

/** heaviest first: when several go on at once, the first of them is the one shown */
export const PIECES = ["sack", "jacket", "binder", "bandage", "hood", "blindfold", "shackles", "cuffs", "mitts", "lock", "choker", "gag"] as const;
export type Piece = typeof PIECES[number];

/**
 * how a piece arrives: cinched tight, dropped over, wrapped round, clasped shut, covered over, buckled; and the two
 * that aren't arriving: coming off, and a failed struggle against it
 */
export type Move = "cinch" | "drop" | "wrap" | "clasp" | "cover" | "buckle" | "release" | "shake";

export const MOVES: Record<Piece, Move> = {
    sack: "cover", jacket: "cinch", binder: "cinch", bandage: "wrap", hood: "drop", blindfold: "wrap", shackles: "clasp", cuffs: "clasp",
    mitts: "clasp", lock: "buckle", choker: "buckle", gag: "buckle"
};

/** the sound each move makes, by the name sound.ts knows it by */
export type PieceSound = "cinch" | "thud" | "zip" | "clink" | "snap" | "spring";
export const SOUND_OF: Record<Move, PieceSound> = {
    cinch: "cinch", drop: "thud", wrap: "zip", clasp: "clink", cover: "thud", buckle: "snap", release: "spring", shake: "clink"
};

const PIECE_OF: Partial<Record<Restraint, Piece>> = {
    sack: "sack", straitjacket: "jacket", armbinder: "binder", hood: "hood", blindfold: "blindfold", shackles: "shackles",
    cuffs: "cuffs", heavycuffs: "cuffs", mitts: "mitts", choker: "choker", voice: "gag"
};

/**
 * What went on between two states, heaviest first. A sack brings its hood and mitts with it, which are not
 * shown again beside it.
 */
export function newPieces(before: Restraints, after: Restraints, extra: { lock?: boolean; gag?: boolean; wrap?: boolean; } = {}): Piece[] {
    const found = new Set<Piece>();
    for (const [key, piece] of Object.entries(PIECE_OF) as [Restraint, Piece][])
        if (after[key] && !before[key]) found.add(piece);
    if (extra.lock) found.add("lock");
    if (extra.gag) found.add("gag");
    if (extra.wrap) found.add("bandage");
    if (found.has("sack")) {
        found.delete("hood");
        found.delete("mitts");
    }
    return PIECES.filter(piece => found.has(piece));
}

/** the piece a restraint is drawn as, if it has a drawing */
export const pieceOf = (restraint: Restraint): Piece | undefined => PIECE_OF[restraint];

/** What came off between two states, found the way what went on is. */
export const removedPieces = (before: Restraints, after: Restraints, extra: { lock?: boolean; gag?: boolean; wrap?: boolean; } = {}): Piece[] =>
    newPieces(after, before, extra);

/** the one to play, with how many others went with it; coming off plays the short release instead of the piece's own move */
export function chooseAnimation(list: Piece[], how?: "release"): { piece: Piece; move: Move; more: number; } | null {
    return list.length ? { piece: list[0], move: how === "release" ? "release" : MOVES[list[0]], more: list.length - 1 } : null;
}

const real = (colour: string | undefined) => /^#[0-9a-f]{6}$/.test(colour ?? "") ? colour : undefined;

const LEATHER = "#7a2238";
/** dark, but light enough to be seen against a dark window */
const BLACK = "#3a3e48";
const BRASS = "#d4a017";
const STITCH = "#f3dcc0";

const buckle = (x: number, y: number) =>
    `<rect x="${x - 7}" y="${y - 9}" width="14" height="18" rx="3" fill="none" stroke="${BRASS}" stroke-width="4"/><rect x="${x - 1.5}" y="${y - 9}" width="3" height="18" fill="${BRASS}"/>`;

/** the shapes of each piece, on a 240 grid, drawn in a given colour */
const DRAWINGS: Record<Piece, (colour: string | undefined) => string> = {
    jacket: c => `<path d="M 72 52 Q 120 34 168 52 L 190 206 L 50 206 Z" fill="${c ?? "#e8e4da"}" stroke="#000" stroke-width="4"/>`
        + `<path d="M 34 118 Q 120 176 206 118 L 214 150 Q 120 214 26 150 Z" fill="${c ?? "#d9d4c6"}" stroke="#000" stroke-width="4"/>`
        + '<path d="M 104 52 L 120 84 L 136 52" fill="none" stroke="#000" stroke-width="4"/>'
        + [64, 100, 140, 176].map(x => buckle(x, 134 + Math.abs(x - 120) / 8)).join("")
        + `<path d="M 120 84 V 206" stroke="${STITCH}" stroke-width="3" stroke-dasharray="6 6"/>`,
    binder: c => `<path d="M 60 40 L 180 40 L 150 200 L 90 200 Z" fill="${c ?? LEATHER}" stroke="#000" stroke-width="4"/>`
        + `<path d="M 120 46 V 196" stroke="${STITCH}" stroke-width="3" stroke-dasharray="6 6"/>`
        + [76, 120, 164].map(y => `<path d="M 66 ${y} H 174" stroke="#000" stroke-width="10"/><path d="M 66 ${y} H 174" stroke="${BLACK}" stroke-width="6"/>${buckle(120, y)}`).join(""),
    bandage: c => `<rect x="40" y="76" width="160" height="88" rx="44" fill="${c ?? "#e9e2cf"}" stroke="#000" stroke-width="4"/>`
        + [92, 108, 124, 140, 156].map(y => `<path d="M 46 ${y} Q 120 ${y + 14} 194 ${y}" fill="none" stroke="#b8ae92" stroke-width="3"/>`).join("")
        + `<path d="M 200 120 Q 226 126 230 170 L 212 168 Q 206 144 196 142 Z" fill="${c ?? "#e9e2cf"}" stroke="#000" stroke-width="4"/>`,
    hood: c => `<path d="M 50 206 C 28 30 212 30 190 206 Z" fill="${c ?? BLACK}" stroke="#000" stroke-width="4"/>`
        + '<path d="M 120 36 V 204" stroke="#ffffff" stroke-width="3" stroke-dasharray="6 7" opacity="0.4"/>'
        + '<path d="M 104 70 L 136 82 M 136 70 L 104 82 M 104 100 L 136 112 M 136 100 L 104 112" stroke="#ffffff" stroke-width="3" opacity="0.5" stroke-linecap="round"/>',
    blindfold: c => `<path d="M 20 96 Q 120 120 220 96 L 220 142 Q 120 166 20 142 Z" fill="${c ?? BLACK}" stroke="#000" stroke-width="4"/>`
        + `<path d="M 20 100 Q 120 124 220 100" fill="none" stroke="${STITCH}" stroke-width="2" stroke-dasharray="5 5" opacity="0.6"/>`
        + `<circle cx="120" cy="131" r="14" fill="${c ?? BLACK}" stroke="#000" stroke-width="4"/>`,
    mitts: c => [[84, -8], [156, 8]].map(([x, turn]) =>
        `<g transform="translate(${x} 130) rotate(${turn})" fill="${c ?? LEATHER}" stroke="#000" stroke-width="4">`
        + '<path d="M -28 70 V -10 C -28 -62 28 -62 28 -10 V 70 Z"/><circle cx="-34" cy="20" r="14"/>'
        + `<rect x="-30" y="56" width="60" height="22" rx="5" fill="${BLACK}"/></g>`).join(""),
    cuffs: c => [[62, 104], [178, 104]].map(([x, y]) =>
        `<circle cx="${x}" cy="${y}" r="38" fill="none" stroke="#000" stroke-width="22"/><circle cx="${x}" cy="${y}" r="38" fill="none" stroke="${c ?? "#b8bcc2"}" stroke-width="15"/>`).join("")
        + '<path d="M 98 112 Q 120 150 142 112" fill="none" stroke="#000" stroke-width="9"/><path d="M 98 112 Q 120 150 142 112" fill="none" stroke="#b8bcc2" stroke-width="5" stroke-dasharray="9 5"/>',
    shackles: c => [[56, 78], [184, 78]].map(([x, y]) =>
        `<circle cx="${x}" cy="${y}" r="30" fill="none" stroke="#000" stroke-width="20"/><circle cx="${x}" cy="${y}" r="30" fill="none" stroke="${c ?? "#8a8f96"}" stroke-width="13"/>`).join("")
        + '<path d="M 82 100 Q 120 200 158 100" fill="none" stroke="#000" stroke-width="9"/><path d="M 82 100 Q 120 200 158 100" fill="none" stroke="#8a8f96" stroke-width="5" stroke-dasharray="10 5"/>'
        + '<circle cx="120" cy="196" r="22" fill="#3a3d42" stroke="#000" stroke-width="4"/>',
    lock: c => '<path d="M 78 104 V 74 C 78 20 162 20 162 74 V 104" fill="none" stroke="#000" stroke-width="22"/><path d="M 78 104 V 74 C 78 20 162 20 162 74 V 104" fill="none" stroke="#b8bcc2" stroke-width="14"/>'
        + `<rect x="52" y="100" width="136" height="104" rx="14" fill="${c ?? BRASS}" stroke="#000" stroke-width="4"/>`
        + '<circle cx="120" cy="140" r="14" fill="#000"/><path d="M 120 146 V 178" stroke="#000" stroke-width="10" stroke-linecap="round"/>',
    choker: c => `<path d="M 30 100 Q 120 176 210 100 L 210 140 Q 120 216 30 140 Z" fill="${c ?? BLACK}" stroke="#000" stroke-width="4"/>`
        + `<path d="M 36 112 Q 120 186 204 112" fill="none" stroke="${STITCH}" stroke-width="2" stroke-dasharray="5 5" opacity="0.6"/>`
        + `<circle cx="120" cy="170" r="16" fill="none" stroke="#000" stroke-width="10"/><circle cx="120" cy="170" r="16" fill="none" stroke="${BRASS}" stroke-width="6"/>`,
    gag: c => `<path d="M 10 106 H 230 V 134 H 10 Z" fill="${BLACK}" stroke="#000" stroke-width="4"/>`
        + `<circle cx="120" cy="120" r="48" fill="${c ?? "#d6336c"}" stroke="#000" stroke-width="5"/>`
        + '<ellipse cx="104" cy="104" rx="14" ry="9" fill="#ffffff" opacity="0.35"/>',
    sack: c => `<path d="M 74 70 C 30 120 22 200 56 216 L 184 216 C 218 200 210 120 166 70 Z" fill="${c ?? "#b79a6a"}" stroke="#000" stroke-width="4"/>`
        + '<path d="M 70 88 L 170 88" stroke="#000" stroke-width="10"/><path d="M 70 88 L 170 88" stroke="#7a5f36" stroke-width="6" stroke-dasharray="8 4"/>'
        + '<path d="M 74 70 L 86 24 Q 96 12 108 36 M 166 70 L 154 24 Q 144 12 132 36" fill="#b79a6a" stroke="#000" stroke-width="4"/>'
        + '<path d="M 120 88 Q 100 124 120 150 M 140 100 L 148 192 M 92 110 L 84 190" fill="none" stroke="#7a5f36" stroke-width="3" opacity="0.6"/>'
};

/** a piece as a picture address, in its own colour if it has a real one */
export function pieceImage(piece: Piece, colour?: string): string {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><g data-piece="${piece}">${DRAWINGS[piece](real(colour))}</g></svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
