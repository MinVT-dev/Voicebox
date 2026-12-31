/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The put-on animations: which piece has just gone on, how it moves, and the drawing of it. A drawing
// is only ever made of fixed shapes and a real colour, so nothing a person wrote reaches it.

import { buckleAt, line, lit, MATERIALS, metalRing, padlockBody, padlockBow, STITCH, stitches, strap, stud, tint, wire } from "./materials";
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

const brassBuckle = (x: number, y: number, turn = 0, size = 0.8) => buckleAt(x, y, turn, size, "url(#brass)");
/** a chain down a line of points: open links, and between them one seen from the side */
const chain = (points: [number, number, number][]) => points.map(([x, y, turn], i) => `<g transform="rotate(${turn} ${x} ${y})">${i % 2
    ? wire(`M ${x - 8} ${y} H ${x + 8}`, 5)
    : wire(`M ${x - 6} ${y - 7} H ${x + 6} A 7 7 0 0 1 ${x + 6} ${y + 7} H ${x - 6} A 7 7 0 0 1 ${x - 6} ${y - 7} Z`, 4.5)}</g>`).join("");
/** a cuff: a thick band with a hinge and a bolt */
const cuff = (x: number, y: number, r: number, width: number, colour?: string) =>
    metalRing(x, y, r, width, colour) + stud([x, y - r], width * 0.36) + stud([x, y + r], width * 0.36);

/** the shapes of each piece, on a 240 grid, drawn in a given colour */
const DRAWINGS: Record<Piece, (colour: string | undefined) => string> = {
    jacket: (c = "#e8e4da") => lit('path d="M 74 46 Q 120 30 166 46 L 176 92 L 188 210 Q 120 220 52 210 L 64 92 Z"', c)
        + line("M 78 100 Q 74 150 70 204 M 162 100 Q 166 150 170 204 M 100 186 Q 98 200 96 212 M 142 186 Q 143 200 146 212", tint(c, -0.45), 2, ' opacity="0.4"')
        + lit('path d="M 74 46 L 96 40 L 120 82 L 144 40 L 166 46 L 152 70 L 120 92 L 88 70 Z"', tint(c, -0.1)) + stitches("M 82 50 L 94 68 L 120 85 L 146 68 L 158 50", tint(c, -0.5), 1.6)
        + stitches("M 120 94 V 212", tint(c, -0.5), 2)
        // the long sleeves, crossed in front and buckled round the back
        + lit('path d="M 214 108 Q 196 104 182 116 Q 120 178 34 150 L 26 178 Q 124 214 206 148 Q 220 132 214 108 Z"', tint(c, -0.06))
        + lit('path d="M 26 108 Q 44 104 58 116 Q 120 178 206 150 L 214 178 Q 116 214 34 148 Q 20 132 26 108 Z"', c)
        + stitches("M 34 114 Q 50 112 62 126 Q 122 182 206 157", tint(c, -0.5), 1.6)
        + [[78, 158, 28], [120, 174, 6], [164, 168, -10]].map(([x, y, turn]) => brassBuckle(x, y, turn, 0.72)).join(""),
    binder: (c = LEATHER) => lit('path d="M 58 34 Q 120 46 182 34 L 156 200 Q 120 216 84 200 Z"', c, "barrel")
        + stitches("M 66 42 L 91 196") + stitches("M 174 42 L 149 196") + stitches("M 120 46 V 204", tint(c, 0.45), 1.8)
        + [70, 118, 164].map((y, i) => strap(`M ${64 + i * 7} ${y} Q 120 ${y + 9} ${176 - i * 7} ${y}`, 11, BLACK) + brassBuckle(120, y + 4, 0, 0.78)).join(""),
    bandage: (c = "#e9e2cf") => lit('path d="M 190 112 Q 224 116 232 172 L 224 168 L 218 175 L 211 168 Q 206 140 188 138 Z"', tint(c, -0.08))
        + lit('path d="M 40 82 Q 34 120 40 158 Q 120 176 200 158 Q 206 120 200 82 Q 120 64 40 82 Z"', c)
        + [94, 109, 124, 139, 154].map((y, i) => line(`M 38 ${y} Q 120 ${y + (i % 2 ? 14 : 8)} 202 ${y - 4}`, tint(c, -0.42), 2, ' opacity="0.7"') + line(`M 39 ${y + 3} Q 120 ${y + (i % 2 ? 17 : 11)} 201 ${y - 1}`, "#fff", 1.6, ' opacity="0.65"')).join("")
        // a small clip holds the end down
        + `<g transform="rotate(-6 150 118)">${lit('rect x="136" y="112" width="30" height="11" rx="3"', "#b9c0c7", "barrel", 1.8)}</g>`,
    hood: (c = BLACK) => lit('path d="M 54 210 Q 36 176 44 118 C 50 44 82 28 120 28 C 158 28 190 44 196 118 Q 204 176 186 210 Q 120 226 54 210 Z"', c)
        + line("M 60 120 C 64 72 82 48 108 42", "#fff", 9, ' opacity="0.16"') + line("M 196 128 Q 192 176 182 200 M 44 128 Q 48 176 58 200", tint(c, -0.6), 3, ' opacity="0.5"')
        + lit('path d="M 108 36 H 132 L 136 206 H 104 Z"', tint(c, -0.25), "barrel", 2)
        + [58, 82, 106, 130, 154, 178].map(y => line(`M 104 ${y - 8} L 136 ${y + 8} M 136 ${y - 8} L 104 ${y + 8}`, STITCH, 2.8) + stud([104, y], 2.8) + stud([136, y], 2.8)).join("")
        + strap("M 54 200 Q 120 218 186 200", 14, tint(c, -0.3)) + brassBuckle(168, 205, -8, 0.62),
    blindfold: (c = BLACK) => strap("M 34 112 Q 18 106 8 92 M 206 112 Q 222 106 232 92", 9, tint(c, -0.2))
        + lit('path d="M 24 102 Q 70 84 120 92 Q 170 84 216 102 Q 224 124 214 146 Q 174 170 138 152 Q 120 138 102 152 Q 66 170 26 146 Q 16 124 24 102 Z"', c)
        + stitches("M 31 107 Q 74 92 120 99 Q 166 92 209 107 Q 215 124 207 141 Q 172 161 141 145 Q 120 130 99 145 Q 68 161 33 141 Q 25 124 31 107 Z", tint(c, 0.5), 1.8)
        + line("M 48 108 Q 82 97 112 103", "#fff", 5, ' opacity="0.22"'),
    mitts: (c = LEATHER) => [[80, -9, 1], [160, 9, -1]].map(([x, turn, side]) => `<g transform="translate(${x} 122) rotate(${turn}) scale(${side} 1)">`
        + lit('path d="M -30 62 V 22 Q -56 24 -52 0 Q -46 -16 -28 -6 C -30 -72 32 -72 31 -8 V 62 Z"', c) + stitches("M -23 58 V -8 C -24 -58 25 -58 24 -8 V 58")
        + line("M -12 -36 Q 0 -46 12 -38", "#fff", 5, ' opacity="0.28"') + strap("M -32 58 H 33", 17, BLACK) + brassBuckle(0, 58, 0, 0.78) + metalRing(0, 84, 9, 4.5) + "</g>").join(""),
    cuffs: c => cuff(58, 104, 38, 16, c) + cuff(182, 104, 38, 16, c)
        + "<path d=\"M 34 86 A 30 30 0 0 1 50 76 M 158 86 A 30 30 0 0 1 174 76\" fill=\"none\" stroke=\"#fff\" stroke-width=\"2.5\" stroke-linecap=\"round\" opacity=\"0.6\"/>" + chain([[101, 124, 32], [111, 129, 18], [122, 131, 0], [133, 128, -18], [142, 123, -32]]),
    shackles: c => chain([[80, 98, 60], [87, 112, 60], [95, 125, 52], [104, 137, 60], [113, 148, 70]]) + chain([[160, 98, -60], [153, 112, -60], [145, 125, -52], [136, 137, -60], [127, 148, -70]])
        + cuff(54, 68, 29, 14, c) + cuff(186, 68, 29, 14, c) + metalRing(120, 160, 9, 5) + lit('circle cx="120" cy="196" r="31"', "#4a4f57", "round"),
    lock: (c = BRASS) => wire("M 80 112 V 74 C 80 22 160 22 160 74 V 112", 17)
        + lit('rect x="50" y="98" width="140" height="112" rx="19"', c, "barrel", 4) + `<rect x="58" y="106" width="124" height="96" rx="13" fill="none" stroke="${tint(c, -0.4)}" stroke-width="2" opacity="0.6"/>`
        + line("M 66 103 H 174", "#fff", 2.6, ' opacity="0.55"') + ([[68, 116], [172, 116], [68, 192], [172, 192]] as [number, number][]).map(at => stud(at, 4.6)).join("")
        + `<circle cx="120" cy="150" r="23" fill="${tint(c, -0.3)}"/><circle cx="120" cy="150" r="23" fill="url(#sheen)"/><circle cx="120" cy="150" r="18" fill="${tint(c, -0.62)}"/><circle cx="120" cy="145" r="8.5" fill="#0c0d0f"/><path d="M 116 148 H 124 L 127 163 H 113 Z" fill="#0c0d0f"/>`,
    choker: (c = BLACK) => lit('path d="M 28 96 Q 34 88 42 94 Q 120 168 198 94 Q 206 88 212 96 L 214 126 Q 212 136 204 140 Q 120 210 36 140 Q 28 136 26 126 Z"', c)
        + stitches("M 36 101 Q 120 178 204 101", STITCH, 2) + stitches("M 34 127 Q 120 202 206 127", STITCH, 2) + line("M 44 110 Q 78 140 112 148", "#fff", 5, ' opacity="0.2"')
        + ([[62, 131], [88, 147], [152, 147], [178, 131]] as [number, number][]).map(at => stud(at, 6)).join("") + metalRing(120, 178, 17, 7, "url(#brass)"),
    gag: (c = "#d6336c") => strap("M 12 120 H 228", 26, BLACK) + stitches("M 12 111 H 228") + stitches("M 12 129 H 228") + metalRing(66, 120, 15, 6) + metalRing(174, 120, 15, 6)
        + lit('circle cx="120" cy="120" r="46"', c, "round", 3.5),
    sack: (c = "#b79a6a") => lit('path d="M 84 62 Q 66 40 72 20 Q 88 30 100 18 Q 110 32 120 16 Q 130 32 140 18 Q 152 30 168 20 Q 174 40 156 62 Z"', c)
        + lit('path d="M 82 70 C 34 112 20 200 52 214 Q 120 226 188 214 C 220 200 206 112 158 70 Q 120 82 82 70 Z"', c)
        + line("M 98 84 Q 66 140 74 204 M 142 84 Q 174 140 166 204 M 112 88 Q 104 130 110 170 M 130 88 Q 140 130 132 176", tint(c, -0.45), 2.4, ' opacity="0.5"')
        + line("M 62 128 Q 46 160 50 190", "#fff", 7, ' opacity="0.2"') + strap("M 80 66 Q 120 80 160 66", 9, "#8a6b3c") + strap("M 122 72 Q 108 92 98 108 M 124 72 Q 134 92 148 102", 5, "#8a6b3c")
        + stitches("M 58 206 Q 120 218 182 206", tint(c, -0.5), 2.4)
};

/** a piece as a picture address, in its own colour if it has a real one */
export function pieceImage(piece: Piece, colour?: string): string {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240">${MATERIALS}<g data-piece="${piece}">${DRAWINGS[piece](real(colour))}</g></svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** half of a padlock as a picture address: its bow or its body, each where it sits in the whole */
export function padlockHalf(half: "bow" | "body"): string {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-24 -26 48 54">${MATERIALS}${half === "bow" ? padlockBow() : padlockBody("#d4a017")}</svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
