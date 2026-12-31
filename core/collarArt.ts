/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The collar and anything else worn, drawn to sit over an avatar the way Discord's avatar decorations
// do: a square a fifth wider than the picture, so on a 240 grid the avatar is the circle of radius 100
// in the middle. Every part carries a data-part name.

import { effectiveRestraints, isSteel, pinnedTo } from "./events";
import { petStage, STAGE_COLOURS } from "./extras";
import { stripesOf } from "./flags";
import { curseMarks, strikeMarks } from "./fx";
import { buckleAt, DARK, line, lit, MATERIALS, metalRing, padlockShape, STITCH, stitches, strap, stud, tint, wire } from "./materials";
import { DAY, Fit, GagState, GearPiece, HOUR, MARK_EVERY_MS, MARK_MS, MILESTONE_DAYS, MINUTE, Restraints, TAG_FONTS } from "./types";

const LEATHER = "#7a2238";
const BRASS = "#d4a017";

/** what the picture needs that the state doesn't hold */
export interface View {
    now?: number;
    /** the holder's first letter, and their avatar as an embedded picture */
    initial?: string;
    charm?: string;
    motion?: boolean;
    /** pieces that have just gone on, which are drawn buckling on, and a number that makes the picture new */
    fresh?: ReadonlySet<string>;
    stamp?: number;
    /** a pattern on the gag, and a moving frame round the avatar: your own choices */
    pattern?: string;
    frame?: string;
    /** what the gear is made of, the tag's lettering, and where the gag sits on this picture */
    material?: string;
    font?: string;
    fit?: Fit;
    /** a pride flag whose stripes the band and the leash take */
    flag?: string;
}

/** what lies over a piece's own colour, by what it is made of */
const WEAVES: Record<string, string> = {
    leather: '<pattern id="weave" patternUnits="userSpaceOnUse" width="9" height="8"><path d="M 1 2 q 2 -2 4 0 M 5 6 q 2 -2 4 0" fill="none" stroke="#000" stroke-width="1" opacity="0.4"/><circle cx="7" cy="2" r="0.8" fill="#fff" opacity="0.35"/></pattern>',
    rubber: '<linearGradient id="weave" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="26" y2="34" spreadMethod="reflect"><stop offset="0" stop-color="#fff" stop-opacity="0.55"/><stop offset="0.35" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.3"/></linearGradient>',
    rope: '<pattern id="weave" patternUnits="userSpaceOnUse" width="10" height="10" patternTransform="rotate(28)"><rect width="5" height="10" fill="#000" opacity="0.28"/><rect x="5" width="2" height="10" fill="#fff" opacity="0.3"/></pattern>',
    velvet: '<radialGradient id="weave" gradientUnits="userSpaceOnUse" cx="120" cy="80" r="46" spreadMethod="reflect"><stop offset="0" stop-color="#fff" stop-opacity="0.26"/><stop offset="1" stop-color="#000" stop-opacity="0.26"/></radialGradient>',
    lace: '<pattern id="weave" patternUnits="userSpaceOnUse" width="12" height="12"><circle cx="6" cy="6" r="4.4" fill="none" stroke="#fff" stroke-width="1.6" opacity="0.75"/><circle cx="6" cy="6" r="1.4" fill="#fff" opacity="0.75"/><circle cx="0" cy="0" r="1.6" fill="#fff" opacity="0.6"/></pattern>'
};

/** a piece with its material laid over exactly its own shape */
const woven = (name: string, shape: string) =>
    `<mask id="cut-${name}" style="mask-type:alpha">${shape}</mask>${shape}<rect width="240" height="240" fill="url(#weave)" mask="url(#cut-${name})"/>`;

/** only sensible numbers move the gag */
export function readFit(raw: unknown): Fit | undefined {
    const { x, y, size, turn } = (raw ?? {}) as Partial<Fit>;
    const within = (value: unknown, low: number, high: number) => typeof value === "number" && value >= low && value <= high;
    return within(x, -80, 80) && within(y, -110, 60) && within(size, 40, 180) && within(turn, -60, 60) ? { x: x!, y: y!, size: size!, turn: turn! } : undefined;
}

/** what is printed on a gag's colour */
const PATTERNS: Record<string, string> = {
    dots: '<circle cx="7" cy="7" r="3" fill="#fff"/>',
    stripes: '<path d="M -2 16 L 16 -2 M -2 2 L 2 -2 M 12 16 L 16 12" stroke="#fff" stroke-width="4"/>',
    hearts: '<path d="M 7 12 C 0 7 3 1 7 5 C 11 1 14 7 7 12 Z" fill="#fff"/>'
};

const spin = (seconds: number) => `<animateTransform attributeName="transform" type="rotate" from="0 120 120" to="360 120 120" dur="${seconds}s" repeatCount="indefinite"/>`;
const ringOf = (stroke: string, width: number, dash: string, extra = "") =>
    `<circle cx="120" cy="120" r="111" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-dasharray="${dash}" stroke-linecap="round"${extra}/>`;

/** a star with four long points, and a soft glow behind it */
const sparkle = (size: number) =>
    `<circle r="${size * 1.1}" fill="#ffe066" opacity="0.22"/><path d="M 0 ${-size} Q ${size * 0.14} ${-size * 0.14} ${size} 0 Q ${size * 0.14} ${size * 0.14} 0 ${size} Q ${-size * 0.14} ${size * 0.14} ${-size} 0 Q ${-size * 0.14} ${-size * 0.14} 0 ${-size} Z" fill="#fff6c9" stroke="#f2b705" stroke-width="0.8"/>`;

/** the frames, drawn moving unless motion is off. The dashes go round a whole number of times: 111 is 697 about */
const FRAMES: Record<string, (motion: boolean) => string> = {
    // long links lying flat with an open middle, and the ones between them seen from the side
    chains: motion => `<g>${ringOf(DARK, 11, "14.4 20.45")}${ringOf("url(#metal)", 8, "14.4 20.45")}${ringOf(DARK, 2.6, "9 25.85", ' stroke-dashoffset="-2.7"')}`
        + `${ringOf(DARK, 6, "13 21.85", ' stroke-dashoffset="-18"')}${ringOf("url(#metal)", 3.6, "13 21.85", ' stroke-dashoffset="-18"')}${motion ? spin(40) : ""}</g>`,
    // a ribbon wound round, its light side and its shaded side in turn
    ribbons: motion => `<g>${ringOf("#7d1f4b", 11, "46 23.7")}${ringOf("#ff7ab8", 8.5, "46 23.7")}${ringOf("#ffd1e8", 2.4, "36 33.7", ' stroke-dashoffset="-3"')}`
        + `${ringOf("#7d1f4b", 6, "16 53.7", ' stroke-dashoffset="-50"')}${ringOf("#c94785", 4, "16 53.7", ' stroke-dashoffset="-50"')}${motion ? spin(24) : ""}</g>`,
    sparkles: motion => ([[32, 40, 11], [120, 13, 8], [208, 42, 12], [229, 124, 7], [206, 204, 11], [36, 206, 8], [11, 124, 10], [66, 20, 5], [222, 82, 5], [18, 170, 5]] as const).map(([x, y, size], i) =>
        `<g transform="translate(${x} ${y})"><g>${sparkle(size)}${motion ? `<animate attributeName="opacity" values="1;0.15;1" dur="${1.6 + (i % 3) * 0.5}s" begin="${(i * 0.25).toFixed(2)}s" repeatCount="indefinite"/>` : ""}</g></g>`).join("")
};

/** curled up under a blanket, asleep */
const NAPPING = lit('path d="M 28 190 Q 74 156 120 166 Q 166 156 212 190 Q 204 230 120 236 Q 36 230 28 190 Z"', "#6b5b95")
    + line("M 34 194 Q 76 166 120 176 Q 164 166 206 194", "#8d7cbd", 7) + stitches("M 36 199 Q 78 172 120 182 Q 162 172 204 199", "#e6dcff", 1.6)
    + line("M 82 188 Q 74 208 84 226 M 150 186 Q 160 206 150 228", "#3f3560", 2.4, ' opacity="0.55"')
    + ([[164, 68, 34], [190, 44, 25], [209, 26, 17]] as const).map(([x, y, size]) =>
        `<text x="${x}" y="${y}" font-family="sans-serif" font-weight="bold" font-size="${size}" fill="#e6f2ff" stroke="#22304a" stroke-width="4" stroke-linejoin="round" paint-order="stroke">z</text>`).join("");

const part = (name: string, ...shapes: string[]) => `<g data-part="${name}">${shapes.join("")}</g>`;

/** only a real colour ever reaches the picture */
const real = (colour: string | undefined) => /^#[0-9a-f]{6}$/.test(colour ?? "") ? colour : undefined;

/** a keyholder's colour for a piece, else your own */
const pieceColour = (state: GagState, piece: GearPiece) => real(state.gearColours?.[piece]) ?? real(state.ownGear?.[piece]);

/** a piece closing in from a little larger, once */
const buckledOn = (shape: string) =>
    '<g><animate attributeName="opacity" values="0;1" dur="0.3s" fill="freeze"/><g transform="translate(120 120)"><g>'
    + '<animateTransform attributeName="transform" type="scale" values="1.45;0.93;1" dur="0.6s" fill="freeze"/>'
    + `<g transform="translate(-120 -120)">${shape}</g></g></g></g>`;

/** the gag that is drawn: the first of these among the layers worn, else a ball */
const DRAWN_GAGS = ["muzzle", "latex", "mask", "panel", "tape", "cleave", "bit", "ring", "pacifier", "ball"] as const;
type DrawnGag = typeof DRAWN_GAGS[number];

const GAG_BASE: Record<DrawnGag, string> = {
    ball: "#d11f3f", tape: "#b9bec4", ring: "#6b727a", bit: "#6b3b2a", pacifier: "#7ec8ff",
    mask: "#dfe8f0", panel: "#2b2d31", cleave: "#e8e2d0", latex: "#121214", muzzle: "#4a3326"
};

/** what a gag is held on with */
const headStrap = (colour = "#33363c") => strap("M 28 134 C 60 150 90 152 120 152 C 150 152 180 150 212 134", 8, colour);

const GAG_ART: Record<DrawnGag, (colour: string) => string> = {
    ball: colour => headStrap() + metalRing(97, 151, 5, 3) + metalRing(143, 151, 5, 3) + lit('circle cx="120" cy="152" r="19"', colour, "round"),
    // the ends torn, a crease and the light on its folds
    tape: colour => `<g transform="rotate(-3 120 151)">${lit('path d="M 68 137 L 172 136 L 170 141 L 173 146 L 170 151 L 173 157 L 170 162 L 172 167 L 68 166 L 71 161 L 68 156 L 71 151 L 68 146 L 71 141 Z"', colour, "sheen", 1.6)}`
        + `${line("M 80 146 H 158 M 86 157 H 164", "#fff", 1.6, ' opacity="0.4"')}${line("M 104 138 L 99 165 M 142 137 L 145 165", "#000", 1.2, ' opacity="0.22"')}</g>`,
    ring: colour => `${headStrap()}<circle cx="120" cy="152" r="17" fill="#1d0a0e"/>${metalRing(120, 152, 18, 7, colour === GAG_BASE.ring ? undefined : colour)}`,
    bit: colour => headStrap() + lit('rect x="74" y="143" width="92" height="18" rx="9"', colour) + metalRing(72, 152, 9) + metalRing(168, 152, 9),
    pacifier: colour => wire("M 109 166 A 14 14 0 1 0 131 166", 5.5, colour) + lit('path d="M 90 150 Q 90 130 106 133 Q 120 138 134 133 Q 150 130 150 150 Q 150 170 134 167 Q 120 162 106 167 Q 90 170 90 150 Z"', colour)
        + lit('circle cx="120" cy="150" r="10"', tint(colour, 0.55), "round", 1.6),
    mask: colour => line("M 70 138 Q 46 130 28 116 M 170 138 Q 194 130 212 116 M 78 176 Q 48 168 30 142 M 162 176 Q 192 168 210 142", "#f4f7fa", 2.4)
        + lit('path d="M 68 135 Q 120 119 172 135 L 164 178 Q 120 198 76 178 Z"', colour) + line("M 76 144 Q 120 130 164 144", "#fff", 2.4, ' opacity="0.8"')
        + line("M 74 151 Q 120 140 166 151 M 76 162 Q 120 153 164 162 M 79 173 Q 120 167 161 173", tint(colour, -0.35), 1.6, ' opacity="0.7"'),
    panel: colour => headStrap() + lit('rect x="72" y="129" width="96" height="48" rx="13"', colour) + stitches("M 86 134 H 154 Q 163 134 163 143 V 163 Q 163 172 154 172 H 86 Q 77 172 77 163 V 143 Q 77 134 86 134 Z", STITCH, 1.4)
        + ([[86, 143], [154, 143], [86, 163], [154, 163]] as [number, number][]).map(at => stud(at, 3.6)).join(""),
    cleave: colour => lit('path d="M 206 144 L 230 130 Q 226 142 231 150 L 224 153 L 232 172 Q 216 172 204 162 Z"', colour) + lit('path d="M 28 140 C 70 133 170 133 212 140 L 210 164 C 170 173 70 173 30 164 Z"', colour)
        + line("M 34 148 C 80 142 150 146 206 148 M 36 157 C 90 162 140 154 204 158", tint(colour, -0.4), 1.8, ' opacity="0.6"') + lit('rect x="200" y="140" width="13" height="25" rx="5"', colour),
    latex: colour => lit('path d="M 44 128 Q 120 112 196 128 C 196 190 160 216 120 216 C 80 216 44 190 44 128 Z"', colour) + line("M 60 139 Q 92 129 128 131", "#fff", 5, ' opacity="0.5"') + line("M 62 168 Q 72 190 92 201", "#fff", 3, ' opacity="0.3"'),
    muzzle: colour => ["M 72 132 L 28 112 M 168 132 L 212 112", "M 120 124 V 197 M 78 160 H 162", "M 72 132 Q 120 118 168 132 L 156 188 Q 120 204 84 188 Z"].map(d => strap(d, 7, colour)).join("")
        + ([[72, 132], [168, 132], [120, 160], [80, 160], [160, 160], [120, 125], [120, 196]] as [number, number][]).map(at => stud(at, 3.4)).join("")
};

/** ears and a tail, drawn as the pet's kind */
function accessories(state: GagState, colour: string, wrap: (name: string, shape: string) => string): string {
    const worn = state.accessories ?? [];
    const kind = state.petType ?? "kitten";
    /** both sides: the second is the first in a mirror, which only the light would give away */
    const pair = (shape: string) => `${shape}<g transform="translate(240 0) scale(-1 1)">${shape}</g>`;
    const oval = (x: number, y: number, rx: number, ry: number, turn: number, fill: string, edge?: number) => lit(`ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" transform="rotate(${turn} ${x} ${y})"`, fill, "sheen", edge);
    const pink = "#ffa9cc";
    /** a pointed ear with a soft inside and a tuft of fur at its foot */
    const pointed = (tip: [number, number], inside: string) => {
        const [x, y] = tip;
        const [ix, iy] = [x + (66 - x) * 0.3, y + (48 - y) * 0.32];
        return lit(`path d="M 38 62 Q ${x - 8} ${y + 26} ${x} ${y} Q ${x + 24} ${y + 8} 94 34 Q 62 40 38 62 Z"`, colour)
            + `<path d="M 50 50 Q ${ix - 5} ${iy + 18} ${ix} ${iy} Q ${ix + 17} ${iy + 6} 80 35 Q 62 39 50 50 Z" fill="${inside}"/>`
            + line("M 52 49 L 59 33 M 60 44 L 66 30 M 69 40 L 73 30", tint(inside, 0.6), 2.2);
    };
    const bowShape = (x: number, y: number, size: number) => `<g transform="translate(${x} ${y}) scale(${size})">`
        + lit('path d="M -3 5 L -17 27 L -8 25 L -3 32 L 4 8 Z M 3 5 L 17 27 L 8 25 L 3 32 L -4 8 Z"', tint(colour, -0.18))
        + lit('path d="M 0 0 C -10 -20 -34 -20 -31 0 C -34 18 -10 16 0 2 Z"', colour) + lit('path d="M 0 0 C 10 -20 34 -20 31 0 C 34 18 10 16 0 2 Z"', colour)
        + line("M -8 0 Q -17 -4 -24 -3 M 8 0 Q 17 -4 24 -3", tint(colour, -0.5), 1.8, ' opacity="0.6"') + lit('rect x="-7" y="-7" width="14" height="15" rx="5"', colour, "round") + "</g>";
    const ears = kind === "puppy"
        ? pair(lit('path d="M 62 22 C 34 14 14 34 12 62 C 10 86 28 98 40 88 C 52 78 50 52 74 36 Z"', colour) + line("M 30 44 Q 22 62 28 78", tint(colour, 0.4), 3, ' opacity="0.5"'))
        // a deer's long leaf ears with little antlers
        : kind === "deer"
            ? pair(oval(36, 46, 14, 34, -48, colour) + oval(37, 47, 7, 23, -48, "#f3d3bd", 0.8) + strap("M 92 36 Q 90 18 82 5 M 87 20 Q 78 17 69 8", 6, "#9c6a37"))
        // a raccoon's are round, dark inside
        : kind === "raccoon"
            ? pair(lit('circle cx="56" cy="38" r="25"', colour) + lit('circle cx="57" cy="41" r="13"', "#33363b", "round", 0.8))
        // tall and tipped: a fox's wide with white insides, a wolf's narrower and grey
        : kind === "fox" ? pair(pointed([28, 4], "#fff1dd"))
        : kind === "wolf" ? pair(pointed([48, 3], "#a9afb7"))
        : kind === "bunny"
            ? pair(oval(82, 39, 15, 37, -14, colour) + oval(83, 41, 7, 26, -14, pink, 0.8))
            : kind === "doll" ? bowShape(120, 24, 1.05)
                : pair(pointed([42, 5], pink));
    const tail = kind === "bunny" ? lit('path d="M 214 170 Q 224 166 228 175 Q 238 178 235 188 Q 240 198 230 202 Q 226 212 215 208 Q 204 213 200 203 Q 190 199 195 189 Q 191 178 202 176 Q 205 168 214 170 Z"', "#f7f4f1", "round", 1.8)
        : kind === "doll" ? lit('path d="M 204 186 C 236 190 226 214 236 232 L 220 224 L 214 236 C 212 214 200 206 204 186 Z"', colour)
            : kind === "puppy" ? strap("M 200 192 C 224 190 232 170 230 154", 14, colour)
                // a brush: thick in the middle, with a pale or dark tip
                : kind === "fox" || kind === "wolf" ? lit('path d="M 194 200 C 214 214 238 204 237 176 C 237 158 230 142 214 134 C 219 148 208 158 209 172 C 210 184 204 192 194 200 Z"', colour)
                    + `<path d="M 214 134 C 230 142 237 158 237 170 L 230 163 L 226 170 L 219 160 L 212 164 C 212 154 218 146 214 134 Z" fill="${kind === "fox" ? "#fff1dd" : "#454a52"}" opacity="0.95"/>`
                    + line("M 206 198 Q 222 196 226 180", tint(colour, 0.4), 2.4, ' opacity="0.5"')
                    : kind === "raccoon" ? strap("M 200 196 C 226 200 232 176 222 154", 20, colour) + line("M 211 190 L 218 204 M 222 180 L 234 186 M 218 163 L 233 160", "#33363b", 6)
                        : kind === "deer" ? lit('path d="M 206 204 C 194 180 210 160 230 152 C 240 172 236 196 216 208 Z"', colour) + lit('path d="M 211 203 C 206 186 216 172 229 163 C 233 180 229 195 216 205 Z"', "#fff7ee", "sheen", 0.8)
                            : strap("M 198 196 C 236 204 236 162 222 150 C 210 140 214 122 230 124", 12, colour);
    // a bow, clear of the ears, and a little bell under the chin
    const bow = !worn.includes("ears") ? bowShape(178, 40, 1) : kind === "doll" ? bowShape(42, 58, 0.85) : bowShape(120, 17, 0.9);
    const bell = metalRing(120, 199, 4, 3, "url(#brass)") + lit('circle cx="120" cy="215" r="14.5"', "#e8b923", "round") + line("M 106 213 H 134", "#7d560c", 2) + line("M 120 219 V 228", "#3a2600", 3) + '<circle cx="120" cy="218" r="3" fill="#3a2600"/>';
    return [
        worn.includes("ears") ? wrap("ears", part("ears", ears)) : "",
        worn.includes("tail") ? wrap("tail", part("tail", tail)) : "",
        worn.includes("bow") ? wrap("bow", part("bow", bow)) : "",
        worn.includes("bell") ? wrap("bell", part("bell", bell)) : ""
    ].join("");
}

const DRAWN_GEAR = ["blindfold", "earmuffs", "hood", "mitts", "cuffs", "corset"] as const;

function gagOf(state: GagState, now: number): DrawnGag | undefined {
    const layers = state.lock?.gag.layers ?? state.soft.find(g => !g.expiresAt || g.expiresAt > now)?.layers;
    return layers && (DRAWN_GAGS.find(kind => layers.includes(kind)) ?? "ball");
}

/** What the picture shows as worn, by name: the new ones among them buckle on. */
export function wornParts(state: GagState, now: number): string[] {
    const worn = effectiveRestraints(state, now);
    return [
        ...state.collar ? ["collar"] : [],
        ...gagOf(state, now) ? ["gag"] : [],
        ...DRAWN_GEAR.filter(key => worn[key]),
        ...worn.straitjacket ? ["jacket"] : [],
        ...worn.armbinder ? ["binder"] : [],
        ...worn.sack ? ["sack"] : [],
        ...state.accessories ?? []
    ];
}

/** nothing that came from a person reaches the picture as markup */
const escaped = (text: string) => text.replace(/[^\p{L}\p{N} '-]/gu, "").slice(0, 12).replace(/'/g, "&#39;");

/** the band round the bottom of the picture, at a given radius */
const arc = (radius: number) => {
    const x = Math.round(radius * Math.cos(25 * Math.PI / 180));
    const y = Math.round(120 + radius * Math.sin(25 * Math.PI / 180));
    return `M ${120 - x} ${y} A ${radius} ${radius} 0 0 0 ${120 + x} ${y}`;
};

const stroke = (radius: number, colour: string, width: number, extra = "") => line(arc(radius), colour, width, extra);

/** where a flag's stripes go, filled in once the band is drawn: each style knows only where its own strap runs */
const flagAt = (r: number, width: number) => `<g data-flag="${r} ${width}"/>`;

/** a flag along the band, its first stripe on the outside of the upper edge; without one the places are left empty */
const flagged = (shape: string, stripes: readonly string[]) => shape.replace(/<g data-flag="([\d.]+) ([\d.]+)"\/>/g, (_, r: string, width: string) => {
    const each = Number(width) / stripes.length;
    return stripes.map((colour, i) =>
        `<path d="${arc(Number((Number(r) - Number(width) / 2 + each * (i + 0.5)).toFixed(2)))}" fill="none" stroke="${colour}" stroke-width="${(each + 0.4).toFixed(2)}"/>`).join("");
});

/** the band's body: its shadow, its dark edge, itself, and the light on its upper side and across it */
const band = (r: number, colour: string, width: number) => [
    `<g transform="translate(0 2.5)">${stroke(r, "#000", width + 4, ' opacity="0.3"')}</g>`,
    stroke(r, tint(colour, -0.66), width + 4), stroke(r, tint(colour, -0.2), width), stroke(r, colour, width * 0.78), flagAt(r, width),
    stroke(r - width * 0.2, tint(colour, 0.45), width * 0.22, ' opacity="0.42"'), stroke(r, "url(#across)", width)
].join("");

/** short marks across the band, with flat ends so they stay apart */
const marks = (radius: number, colour: string, width: number, dash: string, opacity: number) =>
    `<path d="${arc(radius)}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-dasharray="${dash}" opacity="${opacity}"/>`;

/** a point on the band, by angle from the right, going clockwise */
const on = (radius: number, degrees: number): [number, number] =>
    [Math.round(120 + radius * Math.cos(degrees * Math.PI / 180)), Math.round(120 + radius * Math.sin(degrees * Math.PI / 180))];

/** The buckle, with four holes in the strap beside it: the filled one is how tight it sits. */
const buckle = (radius: number, tight = 0) => {
    const [x, y] = on(radius, 140);
    const holes = [0, 1, 2, 3].map(i => {
        const [hx, hy] = on(radius, 124 - i * 6.5);
        return `<circle cx="${hx}" cy="${hy}" r="${i === tight ? 3.4 : 2.2}" fill="${i === tight ? BRASS : "#14080b"}" stroke="#14080b" stroke-width="1"/>`;
    }).join("");
    return holes + buckleAt(x, y, 50);
};

/** a chain along a line: open links lying flat, and between them one seen from the side */
const links = (points: [number, number, number][], stripes: readonly string[] = []) => points.map(([x, y, turn], i) => {
    const [rx, ry, width] = i % 2 ? [7, 2, 3.4] : [10.5, 6.5, 3.8];
    const shape = `<rect x="${-rx}" y="${-ry}" width="${rx * 2}" height="${ry * 2}" rx="${ry}" fill="none"`;
    return `<g transform="translate(${x} ${y}) rotate(${turn})">${shape} stroke="${DARK}" stroke-width="${width + 2.6}"/>${shape} stroke="${stripes.length ? stripes[i % stripes.length] : "url(#metal)"}" stroke-width="${width}"/></g>`;
}).join("");

/** the band itself, by style. Radius shrinks as the collar tightens. */
const BANDS: Record<string, (radius: number, colour: string, tight?: number, clock?: string) => string> = {
    /** tall and stiff, its lower edge curved out to hold the chin up */
    posture: (r, colour, tight) => [
        `<g transform="translate(0 2.5)">${stroke(r, "#000", 44, ' opacity="0.3"')}</g>`,
        `<path d="M ${on(r + 14, 60).join(" ")} Q 120 ${r + 162} ${on(r + 14, 120).join(" ")} Z" fill="${tint(colour, -0.2)}" stroke="${tint(colour, -0.66)}" stroke-width="3"/>`,
        stroke(r, tint(colour, -0.66), 42), stroke(r, colour, 37), flagAt(r, 37), stroke(r - 11, tint(colour, 0.45), 5, ' opacity="0.4"'), stroke(r, "url(#across)", 37),
        marks(r, "#000", 34, "2 26", 0.35), stitches(arc(r + 15)), stitches(arc(r - 15)), buckle(r, tight)
    ].join(""),
    /** a thin band with one big ring in front */
    oring: (r, colour) => [
        band(r, colour, 11), ...[80, 100].map(angle => stud(on(r, angle))), metalRing(120, r + 126, 17, 6.5)
    ].join(""),
    /** panels, a status light, and a small screen with the lock's time */
    tech: (r, colour, _, clock = "--") => {
        const [x, y] = on(r, 66);
        const [lx, ly] = on(r, 112);
        return [
            `<g transform="translate(0 2.5)">${stroke(r, "#000", 32, ' opacity="0.3"')}</g>`,
            stroke(r, "#11161d", 32), stroke(r, "#2c3642", 27), flagAt(r, 12), marks(r, "#0b0f14", 27, "2 20", 0.9), stroke(r + 10, colour, 2.4), stroke(r - 10, "#6f8194", 1.6),
            `<g transform="translate(${x} ${y}) rotate(-24)"><rect x="-19" y="-9.5" width="38" height="19" rx="3.5" fill="#04110d" stroke="#6f8194" stroke-width="1.8"/><text y="5" text-anchor="middle" font-family="Consolas, monospace" font-size="13" font-weight="bold" fill="#5dffb0">${clock}</text></g>`,
            `<circle cx="${lx}" cy="${ly}" r="7" fill="${clock === "--" ? "#5dffb0" : "#ff4646"}" opacity="0.35"/><circle cx="${lx}" cy="${ly}" r="3.8" fill="${clock === "--" ? "#5dffb0" : "#ff4646"}" stroke="#04110d" stroke-width="1.2"/>`
        ].join("");
    },
    /** a white frill along a band, and a bow in front */
    maid: (r, colour) => [
        ...Array.from({ length: 15 }, (_, i) => { const [x, y] = on(r + 8, 27 + i * 9); return `<ellipse cx="${x}" cy="${y}" rx="9" ry="7.5" transform="rotate(${27 + i * 9 - 90} ${x} ${y})" fill="#fff" stroke="#b9b4c4" stroke-width="1.6"/>`; }),
        band(r - 3, colour, 14), stroke(r + 5, "#fff", 2.4, ' stroke-dasharray="3 5"'),
        `<g transform="translate(120 ${r + 116}) scale(0.72)">`,
        lit('path d="M 0 2 C -12 -20 -40 -16 -36 3 C -38 22 -12 16 0 4 Z"', "#fdfbff"), lit('path d="M 0 2 C 12 -20 40 -16 36 3 C 38 22 12 16 0 4 Z"', "#fdfbff"),
        lit('rect x="-7" y="-7" width="14" height="17" rx="5"', colour, "round"), "</g>"
    ].join(""),
    /** a soft strap with one round bell */
    cat: (r, colour) => [
        band(r, colour, 17), stitches(arc(r - 5), "#fff", 1.4),
        `<g transform="translate(120 ${r + 128})">`, lit('circle r="13"', "#f5c542", "round", 2.4),
        '<path d="M -12 2 H 12" stroke="#7a5200" stroke-width="2.6"/><circle cy="6" r="2.6" fill="#4a3000"/><path d="M 0 7 V 12" stroke="#4a3000" stroke-width="2.2"/><circle cx="-4.5" cy="-5.5" r="2.6" fill="#fff" opacity="0.8"/></g>'
    ].join(""),
    /** tall, laced up the front: the tighter it is, the closer the two sides */
    corset: (r, colour, tight = 0) => {
        const half = 11 - tight * 2.6;
        const rows = [-14, -5, 4, 13].map(row => [on(r + row, 90 + half), on(r + row, 90 - half)]);
        return [
            `<g transform="translate(0 2.5)">${stroke(r, "#000", 42, ' opacity="0.3"')}</g>`,
            stroke(r, tint(colour, -0.66), 41), stroke(r, colour, 36), flagAt(r, 36), stroke(r, "url(#across)", 36), marks(r, tint(colour, -0.5), 34, "1.8 15", 0.6),
            `<path d="M ${on(r - 18, 90 + half).join(" ")} L ${on(r + 18, 90 + half).join(" ")} L ${on(r + 18, 90 - half).join(" ")} L ${on(r - 18, 90 - half).join(" ")} Z" fill="#1a1014"/>`,
            ...rows.slice(1).flatMap(([left, right], i) => [line(`M ${rows[i][0].join(" ")} L ${right.join(" ")}`, "#f6eadf", 2.2), line(`M ${rows[i][1].join(" ")} L ${left.join(" ")}`, "#f6eadf", 2.2)]),
            ...rows.flat().map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.6" fill="url(#metal)" stroke="${DARK}" stroke-width="1"/>`)
        ].join("");
    },
    /** a band with straps running down from it */
    harness: (r, colour, tight) => {
        const straps = [58, 122].map(angle => { const [x, y] = on(r, angle); const end = angle < 90 ? x + 10 : x - 10; return line(`M ${x} ${y} L ${end} 242`, tint(colour, -0.66), 15) + line(`M ${x} ${y} L ${end} 242`, colour, 11); });
        return [...straps, line(`M 120 ${r + 120} V 242`, tint(colour, -0.66), 15), line(`M 120 ${r + 120} V 242`, colour, 11),
            band(r, colour, 21), stitches(arc(r + 7)), ...[58, 122].map(angle => { const [x, y] = on(r, angle); return metalRing(x, y, 8, 4); }), buckle(r, tight)].join("");
    },
    /** one smooth band, with no opening to be seen */
    band: (r, colour) => [
        `<g transform="translate(0 2.5)">${stroke(r, "#000", 24, ' opacity="0.3"')}</g>`,
        stroke(r, tint(colour, -0.7), 23), stroke(r, colour, 19), flagAt(r, 19), stroke(r - 5, "#fff", 3.4, ' opacity="0.55"'), stroke(r + 5.5, "#000", 4, ' opacity="0.22"')
    ].join(""),
    /** thick and fluffy all the way round */
    fur: (r, colour) => {
        const tufts = (ring: number, size: number, fill: string, turn: number) => Array.from({ length: 21 }, (_, i) => { const [x, y] = on(ring + (i % 2 ? 2 : -2), 26 + turn + i * 6.2); return `<circle cx="${x}" cy="${y}" r="${size}" fill="${fill}"/>`; });
        return [stroke(r, tint(colour, -0.6), 40, ' stroke-dasharray="0.1 9"'), ...tufts(r + 7, 9, tint(colour, -0.12), 0), ...tufts(r - 6, 9, colour, 3), ...tufts(r - 9, 4.5, tint(colour, 0.5), 1), flagAt(r, 11)].join("");
    },
    /** a strap with stitching, studs and a buckle */
    leather: (r, colour, tight) => [
        band(r, colour, 27), stitches(arc(r + 9)), stitches(arc(r - 9)),
        ...[45, 65].map(angle => stud(on(r, angle))), buckle(r, tight)
    ].join(""),
    /** a solid band with rivets, and an inlay in its colour */
    steel: (r, colour) => [
        `<g transform="translate(0 2.5)">${stroke(r, "#000", 30, ' opacity="0.3"')}</g>`,
        stroke(r, DARK, 30), stroke(r, "url(#metal)", 26), stroke(r - 10, "#fff", 1.8, ' opacity="0.85"'), stroke(r + 10.5, "#3d454d", 1.8, ' opacity="0.7"'),
        stroke(r, tint(colour, -0.55), 8), stroke(r, colour, 5.5), stroke(r - 1.4, tint(colour, 0.6), 1.2, ' opacity="0.7"'), flagAt(r, 11),
        ...[45, 65, 115, 135].map(angle => stud(on(r, angle)))
    ].join(""),
    /** a soft narrow band, its nap catching the light */
    velvet: (r, colour) => [
        band(r, colour, 19), stroke(r - 5, tint(colour, 0.6), 2.6, ' opacity="0.5" stroke-dasharray="0.6 4"'), stroke(r + 5, "#000", 2.6, ' opacity="0.3" stroke-dasharray="0.6 4"')
    ].join(""),
    /** a ribbon tied in a bow at one side */
    ribbon: (r, colour) => {
        const [x, y] = on(r, 135);
        return [
            band(r, colour, 15), stroke(r + 4.5, tint(colour, 0.5), 1, ' opacity="0.6"'),
            `<g transform="translate(${x} ${y}) rotate(40)">`,
            lit('path d="M -3 4 L -20 31 L -10 29 L -6 39 L 4 8 Z M 3 4 L 22 27 L 12 27 L 10 38 L -2 8 Z"', tint(colour, -0.18)),
            lit('path d="M 0 2 C -12 -22 -38 -18 -33 2 C -36 20 -12 18 0 4 Z"', colour), lit('path d="M 0 2 C 12 -22 38 -18 33 2 C 36 20 12 18 0 4 Z"', colour),
            line("M -9 1 Q -18 -3 -25 -1 M 9 1 Q 18 -3 25 -1", tint(colour, -0.5), 1.8, ' opacity="0.6"'),
            lit('rect x="-7" y="-6" width="14" height="16" rx="5"', colour, "round"), "</g>"
        ].join("");
    },
    /** a strap bristling with spikes: cones, bright on one side and dark on the other */
    spiked: (r, colour) => [
        ...[32, 52, 72, 108, 128, 148].map(angle => {
            const [[ax, ay], [bx, by], [tx, ty], [mx, my]] = [on(r + 8, angle - 7), on(r + 8, angle + 7), on(r + 23, angle), on(r + 8, angle)];
            return `<path d="M ${ax} ${ay} L ${tx} ${ty} L ${bx} ${by} Z" fill="#f4f7f9" stroke="${DARK}" stroke-width="2.4" stroke-linejoin="round"/><path d="M ${mx} ${my} L ${tx} ${ty} L ${ax} ${ay} Z" fill="#7d868f"/>`;
        }),
        band(r, colour, 24), stitches(arc(r - 8), STITCH, 1.6), ...[45, 65, 115, 135].map(angle => stud(on(r, angle)))
    ].join(""),
    /** polished gold, earned */
    gold: (r, colour) => [
        `<g transform="translate(0 2.5)">${stroke(r, "#000", 29, ' opacity="0.3"')}</g>`,
        stroke(r, "#5c4300", 29), stroke(r, BRASS, 25), stroke(r, "url(#brass)", 25), stroke(r - 9.5, "#fff7d1", 2, ' opacity="0.9"'), stroke(r + 9.5, "#6e4c06", 2, ' opacity="0.8"'),
        stitches(arc(r + 5.5), "#fff0b0", 1.6), stroke(r, tint(colour, -0.4), 5), stroke(r, colour, 3), flagAt(r, 10), ...[50, 70, 90, 110, 130].map(angle => stud(on(r, angle)))
    ].join(""),
    /** a band set with cut stones, earned */
    crystal: (r, colour) => [
        `<g transform="translate(0 2.5)">${stroke(r, "#000", 25, ' opacity="0.3"')}</g>`,
        stroke(r, "#20324a", 25), stroke(r, "url(#metal)", 21), stroke(r, tint(colour, -0.4), 6), stroke(r, colour, 3.5), flagAt(r, 14),
        ...[36, 54, 72, 108, 126, 144].map(angle => `<g transform="translate(${on(r, angle).join(" ")}) rotate(${angle - 90})">${gem("#bfe6ff", 1.15)}</g>`)
    ].join(""),
    /** a ribbon of hearts, earned */
    heart: (r, colour) => [
        band(r, colour, 13),
        ...[36, 56, 76, 104, 124, 144].map(angle => {
            const [x, y] = on(r, angle);
            return `<g transform="translate(${x} ${y}) rotate(${angle - 90}) scale(1.15)">${lit('path d="M 0 9 C -16 -3 -8 -14 0 -5 C 8 -14 16 -3 0 9 Z"', "#ff4f86", "round", 1.8)}<path d="M -6 -5 Q -4 -8 -1.5 -6.5" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity="0.85"/></g>`;
        })
    ].join(""),
    /** two strands of rope, twisted, with a knot */
    rope: (r, colour) => {
        const [x, y] = on(r, 128);
        return [
            stroke(r, "#3a2a14", 20), stroke(r, colour === LEATHER ? "#c9a36a" : colour, 15), flagAt(r, 15), marks(r + 3, "#3a2a14", 9, "2.5 7", 0.6), marks(r - 4, "#3a2a14", 7, "2.5 6.5", 0.45),
            `<g transform="translate(${x} ${y}) rotate(35)"><ellipse rx="13" ry="10" fill="${colour === LEATHER ? "#c9a36a" : colour}" stroke="#3a2a14" stroke-width="3"/><path d="M -4 9 L -10 30 M 5 9 L 8 32" stroke="#3a2a14" stroke-width="9" stroke-linecap="round"/><path d="M -4 9 L -10 30 M 5 9 L 8 32" stroke="${colour === LEATHER ? "#c9a36a" : colour}" stroke-width="5" stroke-linecap="round"/></g>`
        ].join("");
    },
    /** a band of lace with a scalloped edge */
    lace: (r, colour) => [
        ...Array.from({ length: 17 }, (_, i) => { const [x, y] = on(r + 9, 26 + i * 8); return `<circle cx="${x}" cy="${y}" r="7" fill="#fff" stroke="${colour}" stroke-width="1.5"/>`; }),
        stroke(r, "#fff", 18), flagAt(r, 14), stroke(r, colour, 5, ' stroke-dasharray="1 9"'), stroke(r - 7, colour, 1.6)
    ].join(""),
    /** a string of pearls */
    pearl: (r, colour) => [
        stroke(r, colour, 2), flagAt(r, 9),
        ...Array.from({ length: 15 }, (_, i) => { const [x, y] = on(r, 27 + i * 9); return `<circle cx="${x}" cy="${y}" r="8" fill="#f6f1ea" stroke="#a89a88" stroke-width="1.5"/><circle cx="${x - 2.5}" cy="${y - 2.5}" r="2.4" fill="#fff"/>`; })
    ].join(""),
    /** thick and soft, with a rolled edge */
    padded: (r, colour) => [
        stroke(r, "#14080b", 38), stroke(r, colour, 32), flagAt(r, 32), stroke(r + 12, "#ffffff", 5, ' opacity="0.22"'), stroke(r - 12, "#000000", 5, ' opacity="0.25"'),
        marks(r, "#000000", 28, "1.8 17", 0.4)
    ].join(""),
    /** two rows of small studs */
    studded: (r, colour) => [
        stroke(r, "#14080b", 30), stroke(r, colour, 25), flagAt(r, 25),
        ...[r + 6, r - 6].flatMap((ring, row) => Array.from({ length: 12 }, (_, i) => { const [x, y] = on(ring, 30 + row * 5 + i * 10.5); return `<circle cx="${x}" cy="${y}" r="3.4" fill="url(#metal)" stroke="${DARK}" stroke-width="1"/>`; }))
    ].join(""),
    /** a stem with leaves and small flowers */
    vine: (r, colour) => [
        stroke(r, "#1f3d1c", 8), stroke(r, "#4f8a3c", 5), flagAt(r, 7),
        ...Array.from({ length: 11 }, (_, i) => { const angle = 28 + i * 12.4; const [x, y] = on(r + (i % 2 ? 9 : -9), angle); return i % 3 === 1
            ? `<g transform="translate(${x} ${y})" fill="${colour}" stroke="#14080b" stroke-width="1">${[0, 72, 144, 216, 288].map(turn => `<ellipse cx="0" cy="-5" rx="3.4" ry="5" transform="rotate(${turn})"/>`).join("")}<circle r="2.6" fill="#ffe066"/></g>`
            : `<ellipse cx="${x}" cy="${y}" rx="5" ry="10" transform="rotate(${angle + (i % 2 ? 50 : -50)} ${x} ${y})" fill="#5fa348" stroke="#1f3d1c" stroke-width="1.5"/>`; })
    ].join(""),
    /** a glowing tube */
    neon: (r, colour) => [
        stroke(r, colour, 26, ' opacity="0.18"'), stroke(r, colour, 17, ' opacity="0.35"'), stroke(r, colour, 9), stroke(r, "#ffffff", 3), flagAt(r, 9)
    ].join(""),
    /** heavy links all the way round, over a cord in its colour */
    chain: (r, colour) => [
        stroke(r, tint(colour, -0.5), 5), stroke(r, colour, 3), flagAt(r, 10),
        links(Array.from({ length: 13 }, (_, i) => { const angle = 28 + i * 10.4; return [...on(r, angle), angle + 90] as [number, number, number]; }))
    ].join("")
};

/** a cut stone: its table, its lit side and its shaded side */
function gem(colour: string, size = 1): string {
    return `<g transform="scale(${size})"><path d="M 0 -10 L 8 0 L 0 10 L -8 0 Z" fill="${colour}" stroke="${tint(colour, -0.7)}" stroke-width="1.8" stroke-linejoin="round"/>`
        + `<path d="M 0 -10 L -3.6 -1 L -8 0 Z M 0 -10 L 3.6 -1 L -3.6 -1 Z" fill="#fff" opacity="0.75"/><path d="M 8 0 L 3.6 -1 L 0 10 Z" fill="${tint(colour, -0.45)}" opacity="0.8"/><path d="M -8 0 L -3.6 -1 L 0 10 Z" fill="${tint(colour, -0.2)}"/></g>`;
}

/** locked on at the buckle, at the left of the band */
const padlock = ([x, y]: [number, number], colour: string) => part("padlock", `<g transform="translate(${x} ${y})">${padlockShape(colour)}</g>`);

/** the tag in front: a disc for one letter, a plate for a word, engraved */
function tag(text: string, motion: boolean, fill = BRASS, font = "plain"): string {
    const wide = [...text].length > 2;
    const shape = wide ? 'rect x="82" y="207" width="76" height="31" rx="9"' : 'rect x="101" y="202" width="38" height="38" rx="19"';
    const rim = wide ? 'x="85.5" y="210.5" width="69" height="24" rx="6.5"' : 'x="104.5" y="205.5" width="31" height="31" rx="15.5"';
    const fit = [...text].length > 4 ? ' textLength="62" lengthAdjust="spacingAndGlyphs"' : "";
    const said = (y: number, colour: string) => `<text x="120" y="${y}" font-family="${Object.hasOwn(TAG_FONTS, font) ? TAG_FONTS[font] : TAG_FONTS.plain}" font-weight="bold" font-size="${wide ? 18 : 21}" text-anchor="middle" fill="${colour}"${fit}>${text}</text>`;
    return part("tag",
        metalRing(120, 203, 4.5, 3), lit(shape, fill), `<rect ${rim} fill="none" stroke="${tint(fill, -0.45)}" stroke-width="1.2" opacity="0.7"/>`,
        motion ? `<${shape} fill="#ffffff" opacity="0"><animate attributeName="opacity" values="0;0;0.75;0;0" keyTimes="0;0.7;0.78;0.86;1" dur="4s" repeatCount="indefinite"/></rect>` : "",
        // a light line under each letter makes it look cut into the metal
        said(230, tint(fill, 0.6)), said(229, "#2c1f00"));
}

/** their avatar, or initial, in a little frame hanging at one side */
function charm(view: View): string {
    const face = view.charm?.startsWith("data:image/") ? view.charm.replace(/["<>]/g, "") : undefined;
    if (!face && !view.initial) return "";
    const inside = face
        ? `<clipPath id="charm"><circle cx="190" cy="212" r="19"/></clipPath><image href="${face}" x="171" y="193" width="38" height="38" clip-path="url(#charm)"/>`
        : `<circle cx="190" cy="212" r="19" fill="#313338"/><circle cx="190" cy="212" r="19" fill="url(#sheen)"/><text x="190" y="220" font-family="sans-serif" font-weight="bold" font-size="22" text-anchor="middle" fill="#fff">${escaped(view.initial!)}</text>`;
    return part("charm", metalRing(190, 187, 5, 4), inside, metalRing(190, 212, 20, 4), '<path d="M 177 206 A 14 14 0 0 1 188 198" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity="0.45"/>');
}

function bell(motion: boolean): string {
    const swing = motion ? '<animateTransform attributeName="transform" type="rotate" values="-14 62 202;14 62 202;-14 62 202" dur="1.6s" repeatCount="indefinite"/>' : "";
    return part("bell", `<g>${swing}`, metalRing(62, 203, 4, 3.5, "url(#brass)"), lit('circle cx="62" cy="236" r="4.5"', "#8a5f0d", "round", 1.4),
        lit('path d="M 45 233 Q 50 228 50 218 C 50 201 74 201 74 218 Q 74 228 79 233 Q 62 239 45 233 Z"', "#e8b923", "barrel"),
        line("M 49 229 Q 62 234 75 229", "#7d560c", 1.6), "</g>");
}

/** three holes on a gag's strap: the further along the filled one, the stronger the gag */
function strapHoles(state: GagState, gag: DrawnGag): string {
    if (gag === "tape" || gag === "latex" || gag === "pacifier" || gag === "cleave") return "";
    const strength = state.lock?.gag.intensity ?? state.soft[0]?.intensity ?? 1;
    const at = strength >= 7 ? 2 : strength >= 4 ? 1 : 0;
    return [[176, 148], [188, 144], [200, 140]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i === at ? 3 : 1.8}" fill="${i === at ? BRASS : "#000"}"/>`).join("");
}

/** a blindfold, earmuffs and a gag, over the picture itself */
function gear(state: GagState, worn: Restraints, gag: DrawnGag | undefined, wrap: (name: string, shape: string) => string, pattern = ""): string {
    const colour = (piece: GearPiece) => pieceColour(state, piece);
    // a printed gag takes its fill from a pattern laid over its own colour
    const print = gag && Object.hasOwn(PATTERNS, pattern)
        ? `<defs><pattern id="gagpattern" patternUnits="userSpaceOnUse" width="14" height="14"><rect width="14" height="14" fill="${colour("ball") ?? GAG_BASE[gag]}"/>${PATTERNS[pattern]}</pattern></defs>` : "";
    return [
        worn.earmuffs ? wrap("earmuffs", part("earmuffs",
            strap("M 20 112 C 22 -18 218 -18 220 112", 11, "#3a3d44"),
            ...[4, 200].map(x => lit(`rect x="${x}" y="90" width="36" height="62" rx="17"`, colour("earmuffs") ?? "#e0245e", "barrel") + `<rect x="${x + 9}" y="100" width="18" height="42" rx="9" fill="none" stroke="#000" stroke-width="1.6" opacity="0.3"/>`))) : "",
        worn.blindfold || worn.hood ? wrap("blindfold", part("blindfold",
            lit('path d="M 20 84 C 70 73 170 73 220 84 L 221 110 C 172 126 130 113 120 108 C 110 113 68 126 19 110 Z"', colour("blindfold") ?? "#24262c"),
            line("M 34 89 C 80 81 150 80 204 89", "#fff", 2.4, ' opacity="0.28"'),
            stitches("M 28 107 C 72 117 108 108 120 103 C 132 108 168 117 212 107", tint(colour("blindfold") ?? "#24262c", 0.4), 1.4))) : "",
        gag ? wrap("gag", `<g data-part="gag" data-gag="${gag}">${print}${GAG_ART[gag](print ? "url(#gagpattern)" : colour("ball") ?? GAG_BASE[gag])}${strapHoles(state, gag)}</g>`) : ""
    ].join("");
}

/** the gear that sits round the picture: a hood over the head, a corset's lacing, cuffs and mitts in the top corners */
function outfit(state: GagState, worn: Restraints, wrap: (name: string, shape: string) => string): string {
    const colour = (piece: GearPiece) => pieceColour(state, piece);
    const cuffColour = colour("cuffs");
    const cuff = (x: number, y: number) => metalRing(x, y, 14, 6.5, cuffColour);
    const jacket = colour("jacket") ?? "#e8e4da";
    const binder = colour("binder") ?? LEATHER;
    const cloth = colour("sack") ?? "#b79a6a";
    const laced = colour("corset") ?? LEATHER;
    const hood = colour("hood") ?? "#26282e";
    return [
        worn.hood ? wrap("hood", part("hood",
            lit('path d="M 20 104 C 20 -8 220 -8 220 104 C 200 88 178 78 120 78 C 62 78 40 88 20 104 Z"', hood),
            line("M 46 62 Q 64 24 104 15", "#fff", 5, ' opacity="0.16"'), stitches("M 117 9 V 74", tint(hood, 0.45), 1.5), stitches("M 123 9 V 74", tint(hood, 0.45), 1.5))) : "",
        // straps across the lower part of the picture: a jacket's crossed, a binder's laid flat
        worn.straitjacket ? wrap("jacket", part("jacket",
            strap("M 36 218 L 204 166", 13, jacket), strap("M 36 166 L 204 218", 13, jacket),
            stitches("M 37 161.5 L 205 213.5 M 35 170.5 L 203 222.5", tint(jacket, -0.45), 1.2), buckleAt(120, 192, 17, 0.7, "url(#brass)"))) : "",
        worn.armbinder ? wrap("binder", part("binder",
            strap("M 28 150 H 212", 15, binder), stitches("M 30 145 H 210"), stitches("M 30 155.5 H 210"), buckleAt(120, 150, 0, 0.72, "url(#brass)"))) : "",
        worn.sack ? wrap("sack", part("sack",
            lit('path d="M 98 14 Q 92 6 104 3 Q 112 9 120 2 Q 128 9 136 3 Q 148 6 142 14 Z"', cloth),
            lit('path d="M 24 112 C 22 16 88 12 120 12 C 152 12 218 16 216 112 C 190 96 160 90 120 90 C 80 90 50 96 24 112 Z"', cloth),
            line("M 60 88 Q 66 44 104 18 M 180 88 Q 174 44 136 18 M 120 84 V 20", tint(cloth, -0.4), 1.8, ' opacity="0.45"'),
            strap("M 96 14 H 144", 4, "#7a5f36"), stitches("M 36 101 C 88 82 152 82 204 101", tint(cloth, -0.5), 2.4))) : "",
        worn.corset ? wrap("corset", part("corset",
            lit('path d="M 208 140 H 234 Q 228 164 235 189 H 207 Q 214 164 208 140 Z"', laced, "barrel"),
            line("M 214 148 L 228 158 M 228 148 L 214 158 M 215 160 L 227 170 M 227 160 L 215 170 M 214 172 L 228 182 M 228 172 L 214 182", STITCH, 2.2))) : "",
        worn.cuffs ? wrap("cuffs", part("cuffs", cuff(20, 40), cuff(46, 18), links([[33, 29, -40]]))) : "",
        worn.mitts ? wrap("mitts", part("mitts",
            ...[[188, 24, -35], [221, 56, -10]].map(([x, y, turn]) => {
                const mitt = colour("mitts") ?? LEATHER;
                return `<g transform="translate(${x} ${y}) rotate(${turn}) scale(1.12)">`
                    + lit('path d="M -10 12 V 6 Q -20 7 -19 -2 Q -17 -9 -10 -5 C -10 -21 11 -21 11 -4 V 12 Z"', mitt) + lit('rect x="-12" y="10" width="25" height="9" rx="3"', tint(mitt, 0.25)) + "</g>";
            }))) : ""
    ].join("");
}

/** a small gem for each milestone of days in this collar, along the top of the picture */
function milestones(state: GagState): string {
    const days = (state.collarDays?.[state.collar ?? ""]?.ms ?? 0) / DAY;
    const reached = MILESTONE_DAYS.filter(mark => days >= mark).length;
    return reached ? part("milestones", ...Array.from({ length: reached }, (_, i) => {
        const [x, y] = on(112, 270 + (i - (reached - 1) / 2) * 11);
        return `<g transform="translate(${x} ${y})">${gem("#ffc933", 0.72)}</g>`;
    })) : "";
}

/** how full the obedience ring is, from the top */
function ring(done: number): string {
    const around = Math.round(2 * Math.PI * 114);
    return part("ring",
        '<circle cx="120" cy="120" r="114" fill="none" stroke="#000" stroke-width="7" opacity="0.35"/>',
        `<circle cx="120" cy="120" r="114" fill="none" stroke="#0b5f43" stroke-width="7" stroke-linecap="round" stroke-dasharray="${Math.round(done * around)} ${around}" transform="rotate(-90 120 120)"/>`,
        `<circle cx="120" cy="120" r="114" fill="none" stroke="#34d399" stroke-width="5" stroke-linecap="round" stroke-dasharray="${Math.round(done * around)} ${around}" transform="rotate(-90 120 120)"/>`,
        `<circle cx="120" cy="120" r="115" fill="none" stroke="#c9ffe9" stroke-width="1.4" stroke-linecap="round" opacity="0.7" stroke-dasharray="${Math.round(done * around)} ${around + 8}" transform="rotate(-90 120 120)"/>`);
}

/** where marks land: cheeks and brow, clear of the band */
const MARK_SPOTS: [x: number, y: number, turn: number][] =
    [[78, 88, -20], [162, 92, 25], [92, 58, -35], [150, 56, 30], [64, 122, -8], [176, 126, 12]];

/** a paddle's red patches and a candle's drops of wax, each fading with its age */
function toyMarks(state: GagState, now: number): string {
    return (state.toyMarks ?? []).map(mark => {
        const left = 1 - (now - mark.at) / MARK_MS;
        if (left <= 0) return "";
        const [x, y, turn] = MARK_SPOTS[Math.floor(mark.at / MARK_EVERY_MS) % MARK_SPOTS.length];
        const shape = mark.kind === "paddle"
            ? '<ellipse rx="22" ry="14" fill="#e0245e" opacity="0.55"/><ellipse rx="12" ry="7" fill="#ff5d8f" opacity="0.6"/>'
            : '<path d="M 0 -17 C 7 -6 11 0 11 5 A 11 11 0 0 1 -11 5 C -11 0 -7 -6 0 -17 Z" fill="#fff3d6" stroke="#c9a227" stroke-width="1.5"/><path d="M -5 4 Q -5 -2 -1 -8" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity="0.9"/>';
        // in tenths, so the picture is only drawn again once it has visibly faded
        const opacity = (Math.ceil(left * 10) / 10).toFixed(1);
        return `<g data-part="mark-${mark.kind}" transform="translate(${x} ${y}) rotate(${turn})" opacity="${opacity}">${shape}</g>`;
    }).join("");
}

/** the pieces a material is laid over */
const GEAR_PARTS = new Set(["earmuffs", "blindfold", "gag", "hood", "jacket", "binder", "sack", "corset", "cuffs", "mitts"]);

const drawn = new Map<string, string>();

/** the lock's time as a small screen has room for: its biggest unit only, so it isn't drawn again every second */
function clockOf(state: GagState): string {
    const { lock } = state;
    if (!lock) return "--";
    if (lock.remainingMs === null || lock.hiddenTimer) return "??";
    const [ms, unit] = lock.remainingMs >= DAY ? [DAY, "d"] : lock.remainingMs >= HOUR ? [HOUR, "h"] : [MINUTE, "m"];
    return `${Math.min(999, Math.ceil(lock.remainingMs / (ms as number)))}${unit}`;
}

/** a notch in the collar's lower edge for each strike; past twelve, the last one stands for the rest */
function notched(strikes: number, radius: number): string {
    if (!strikes) return "";
    const drawn = Math.min(12, strikes);
    return part("notches", ...Array.from({ length: drawn }, (_, i) => {
        const [[ax, ay], [bx, by]] = [on(radius + 7, 38 + i * 9.4), on(radius + 17, 38 + i * 9.4)];
        return line(`M ${ax} ${ay} L ${bx} ${by}`, "#14080b", 5) + line(`M ${ax} ${ay} L ${bx} ${by}`, "#ff5a5a", 2.4);
    }));
}

/** A small moon on the band for each curse that runs. One that is nearly over glows. */
function cursed(marks: boolean[], radius: number, motion: boolean): string {
    if (!marks.length) return "";
    const shown = marks.slice(0, 5);
    return part("curses", ...shown.map((glows, i) => {
        const [x, y] = on(radius, 34 + i * 10.5);
        const glow = glows ? `<circle r="11" fill="#c04bff" opacity="0.55">${motion ? '<animate attributeName="opacity" values="0.25;0.8;0.25" dur="2.4s" repeatCount="indefinite"/>' : ""}</circle>` : "";
        return `<g data-part="${glows ? "curse-glow" : "curse"}" transform="translate(${x} ${y})">${glow}<circle r="7" fill="#1b0b2b" stroke="#7a3fb0" stroke-width="1.4"/>`
            + `<path d="M 1.6 -4.6 A 4.8 4.8 0 1 0 1.6 4.6 A 3.8 3.8 0 1 1 1.6 -4.6 Z" fill="${glows ? "#f3d9ff" : "#b57edc"}"/></g>`;
    }));
}

/** The picture to lay over your avatar, or null when there's nothing to show. */
export function collarImage(state: GagState, view: View = {}): string | null {
    const now = view.now ?? Date.now();
    const worn = effectiveRestraints(state, now);
    const gag = gagOf(state, now);
    const collared = !!state.collar;
    const toyed = toyMarks(state, now);
    const frame = view.frame && Object.hasOwn(FRAMES, view.frame) ? view.frame : "";
    const napping = !!state.nap && now < state.nap.until;
    if (!collared && !gag && !toyed && !frame && !napping && !state.accessories && !DRAWN_GEAR.some(key => worn[key]) && !worn.straitjacket && !worn.armbinder && !worn.sack) return null;

    const motion = view.motion ?? true;
    const hard = isSteel(state);
    // the holder's colour wins over your own
    const chosen = real(state.collarColour) ?? real(state.ownColour);
    const weave = view.material && Object.hasOwn(WEAVES, view.material) ? WEAVES[view.material] : "";
    const fit = readFit(view.fit);
    const wrap = (name: string, shape: string) => {
        // ears and tails are fur, and a collar has a style of its own
        const made = weave && GEAR_PARTS.has(name) ? woven(name, shape) : shape;
        const worn = view.fresh?.has(name) ? buckledOn(made) : made;
        return name === "gag" && fit ? `<g transform="translate(${120 + fit.x} ${152 + fit.y}) rotate(${fit.turn}) scale(${fit.size / 100}) translate(-120 -152)">${worn}</g>` : worn;
    };
    const look = state.collarStyle ?? (hard ? "steel" : "leather");
    const colour = chosen ?? (hard && !state.collarStyle ? BRASS : LEATHER);
    const radius = 98 - 5 * (state.collarTight ?? 0);
    const strikes = state.lock?.strikes ?? 0;
    // without their picture the initial goes on the charm, so it isn't engraved twice
    const text = escaped(state.collarName ?? state.petName ?? (view.charm ? view.initial ?? "" : ""));
    const { obedience } = state;
    const stripes = stripesOf(view.flag);

    const layers = [
        weave ? `<defs>${weave}</defs>` : "",
        collared && strikes ? part("glow", `<circle cx="120" cy="120" r="104" fill="none" stroke="#ff2d2d" stroke-width="${6 + Math.min(strikes, 10)}" opacity="${(0.25 + Math.min(strikes, 10) * 0.06).toFixed(2)}"/>`) : "",
        collared && obedience ? ring(Math.round(20 * Math.min(1, obedience.doneMs / obedience.goalMs)) / 20) : "",
        accessories(state, chosen ?? LEATHER, wrap),
        outfit(state, worn, wrap),
        toyed,
        gear(state, worn, gag, wrap, view.pattern),
        napping ? part("nap", NAPPING) : "",
        frame ? part(`frame-${frame}`, FRAMES[frame](motion)) : "",
        collared ? milestones(state) : "",
        collared ? wrap("collar", part(look, flagged(BANDS[look](radius, colour, Math.min(3, state.collarTight ?? 0), clockOf(state)), stripes))) : "",
        collared ? notched(strikeMarks(state, now), radius) : "",
        collared && pinnedTo(state, now) ? part("leash", links([[140, 232, 0], [156, 232, -10], [171, 228, -25], [213, 190, -55], [224, 172, -70], [231, 152, -78]], stripes)) : "",
        collared ? cursed(curseMarks(state, now), radius, motion) : "",
        collared && worn.bell ? bell(motion) : "",
        collared ? charm(view) : "",
        collared && text ? tag(text, motion, STAGE_COLOURS[petStage(state) ?? ""], view.font) : collared ? metalRing(120, radius + 126, 11, 5.5) : "",
        collared && (state.lock || hard) ? padlock(on(radius, 143), chosen ?? BRASS) : "",
        // a new number, so a picture seen before still plays its closing
        view.fresh?.size ? `<desc>${Number(view.stamp) || 0}</desc>` : ""
    ].join("");

    let image = drawn.get(layers);
    if (!image) {
        const svg = [
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240">',
            MATERIALS,
            layers,
            "</svg>"
        ].join("");
        image = `data:image/svg+xml,${encodeURIComponent(svg)}`;
        if (drawn.size > 40) drawn.clear();
        drawn.set(layers, image);
    }
    return image;
}
