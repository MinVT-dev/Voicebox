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
import { DAY, Fit, GagState, GearPiece, MARK_EVERY_MS, MARK_MS, MILESTONE_DAYS, Restraints, TAG_FONTS } from "./types";

const LEATHER = "#7a2238";
const BRASS = "#d4a017";
const STITCH = "#f3dcc0";
const DARK = "#2b2f33";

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
const circle = (stroke: string, width: number, dash: string, move = "") =>
    `<circle cx="120" cy="120" r="111" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-dasharray="${dash}" stroke-linecap="round">${move}</circle>`;

/** the frames, drawn moving unless motion is off */
const FRAMES: Record<string, (motion: boolean) => string> = {
    chains: motion => circle("url(#metal)", 8, "12 8", motion ? spin(40) : ""),
    ribbons: motion => circle("#ff7ab8", 9, "52 18", motion ? spin(24) : "") + circle("#ffd1e8", 3, "20 30"),
    sparkles: motion => [[30, 40], [120, 8], [210, 40], [232, 124], [204, 206], [36, 206], [8, 124]].map(([x, y], i) =>
        `<path d="M ${x} ${y - 9} L ${x + 3} ${y - 3} L ${x + 9} ${y} L ${x + 3} ${y + 3} L ${x} ${y + 9} L ${x - 3} ${y + 3} L ${x - 9} ${y} L ${x - 3} ${y - 3} Z" fill="#ffe066">`
        + (motion ? `<animate attributeName="opacity" values="1;0.2;1" dur="1.8s" begin="${(i * 0.25).toFixed(2)}s" repeatCount="indefinite"/>` : "")
        + "</path>").join("")
};

/** curled up under a blanket, asleep */
const NAPPING = '<path d="M 30 190 Q 120 150 210 190 Q 200 232 120 236 Q 40 232 30 190 Z" fill="#6b5b95" opacity="0.92" stroke="#3f3560" stroke-width="3"/>'
    + '<text x="166" y="66" font-family="sans-serif" font-weight="bold" font-size="34" fill="#cfe6ff" stroke="#14080b" stroke-width="1">z</text>'
    + '<text x="192" y="42" font-family="sans-serif" font-weight="bold" font-size="24" fill="#cfe6ff" stroke="#14080b" stroke-width="1">z</text>';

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

const strap = (colour = "#1f2124") => `<path d="M 28 134 C 60 150 90 152 120 152 C 150 152 180 150 212 134" fill="none" stroke="${colour}" stroke-width="9" stroke-linecap="round"/>`;

const GAG_ART: Record<DrawnGag, (colour?: string) => string> = {
    ball: colour => strap() + `<circle cx="120" cy="152" r="19" fill="${colour ?? "#d11f3f"}" stroke="#5a0b19" stroke-width="3"/><circle cx="113" cy="145" r="5" fill="#fff" opacity="0.7"/>`,
    tape: colour => `<rect x="68" y="136" width="104" height="30" rx="4" transform="rotate(-3 120 151)" fill="${colour ?? "#b9bec4"}" stroke="#6b727a" stroke-width="2"/>`,
    ring: colour => strap() + `<circle cx="120" cy="152" r="18" fill="#2a0d12" stroke="#2b3036" stroke-width="10"/><circle cx="120" cy="152" r="18" fill="none" stroke="${colour ?? "url(#metal)"}" stroke-width="6"/>`,
    bit: colour => strap() + `<rect x="74" y="144" width="92" height="16" rx="8" fill="${colour ?? "#6b3b2a"}" stroke="#2c150d" stroke-width="3"/>${metalRing(72, 152, 8)}${metalRing(168, 152, 8)}`,
    pacifier: colour => `<ellipse cx="120" cy="150" rx="30" ry="21" fill="${colour ?? "#7ec8ff"}" stroke="#2b5f8a" stroke-width="3"/><circle cx="120" cy="150" r="8" fill="#fff" opacity="0.8"/>`
        + `<circle cx="120" cy="177" r="13" fill="none" stroke="${colour ?? "#7ec8ff"}" stroke-width="6"/>`,
    mask: colour => `<path d="M 68 134 Q 120 118 172 134 L 164 178 Q 120 198 76 178 Z" fill="${colour ?? "#dfe8f0"}" stroke="#7b8894" stroke-width="3"/>`
        + '<path d="M 68 136 L 30 118 M 172 136 L 210 118" stroke="#7b8894" stroke-width="3"/><path d="M 80 150 H 160 M 84 164 H 156" stroke="#7b8894" stroke-width="2" opacity="0.6"/>',
    panel: colour => strap() + `<rect x="74" y="130" width="92" height="46" rx="12" fill="${colour ?? "#2b2d31"}" stroke="#08090a" stroke-width="3"/>`
        + [[86, 142], [154, 142], [86, 164], [154, 164]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.5" fill="url(#metal)"/>`).join(""),
    cleave: colour => `<path d="M 30 140 C 70 134 170 134 210 140 L 208 164 C 170 172 70 172 32 164 Z" fill="${colour ?? "#e8e2d0"}" stroke="#8a8270" stroke-width="3"/>`
        + `<path d="M 208 142 L 228 132 L 224 150 L 230 170 L 206 162 Z" fill="${colour ?? "#e8e2d0"}" stroke="#8a8270" stroke-width="3" stroke-linejoin="round"/>`,
    latex: colour => `<path d="M 44 128 Q 120 112 196 128 C 196 190 160 216 120 216 C 80 216 44 190 44 128 Z" fill="${colour ?? "#121214"}" stroke="#000" stroke-width="3"/>`
        + '<path d="M 62 140 Q 100 130 130 133" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity="0.35"/>',
    muzzle: colour => `<g fill="none" stroke="${colour ?? "#4a3326"}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">`
        + '<path d="M 72 132 Q 120 118 168 132 L 156 188 Q 120 204 84 188 Z"/><path d="M 120 124 V 197 M 78 160 H 162 M 72 132 L 28 112 M 168 132 L 212 112"/></g>'
};

/** ears and a tail, drawn as the pet's kind */
function accessories(state: GagState, colour: string, wrap: (name: string, shape: string) => string): string {
    const worn = state.accessories ?? [];
    const kind = state.petType ?? "kitten";
    const edge = ' stroke="#14080b" stroke-width="3" stroke-linejoin="round"';
    const ears = kind === "puppy"
        ? `<g fill="${colour}"${edge}><ellipse cx="34" cy="52" rx="18" ry="36" transform="rotate(28 34 52)"/><ellipse cx="206" cy="52" rx="18" ry="36" transform="rotate(-28 206 52)"/></g>`
        // a deer's long leaf ears with little antlers
        : kind === "deer"
            ? `<g fill="${colour}"${edge}><ellipse cx="36" cy="46" rx="13" ry="34" transform="rotate(-48 36 46)"/><ellipse cx="204" cy="46" rx="13" ry="34" transform="rotate(48 204 46)"/></g>`
                + '<path d="M 92 36 L 84 4 M 87 18 L 70 8 M 148 36 L 156 4 M 153 18 L 170 8" fill="none" stroke="#8a5a2b" stroke-width="7" stroke-linecap="round"/>'
        // a raccoon's are round, dark inside
        : kind === "raccoon"
            ? `<g fill="${colour}"${edge}><circle cx="56" cy="40" r="26"/><circle cx="184" cy="40" r="26"/></g>`
                + '<g fill="#2b2d31"><circle cx="56" cy="40" r="11"/><circle cx="184" cy="40" r="11"/></g>'
        // tall and tipped: a fox's wide with white insides, a wolf's narrower and grey
        : kind === "fox" || kind === "wolf"
            ? `<g fill="${colour}"${edge}><path d="M 40 60 L ${kind === "fox" ? 28 : 50} 0 L 94 34 Z"/><path d="M 200 60 L ${kind === "fox" ? 212 : 190} 0 L 146 34 Z"/></g>`
                + `<path d="M 54 46 L ${kind === "fox" ? 42 : 58} 16 L 78 34 Z M 186 46 L ${kind === "fox" ? 198 : 182} 16 L 162 34 Z" fill="${kind === "fox" ? "#fff4e6" : "#9aa0a8"}"/>`
        : kind === "bunny"
            ? `<g fill="${colour}"${edge}><ellipse cx="82" cy="40" rx="14" ry="36" transform="rotate(-14 82 40)"/><ellipse cx="158" cy="40" rx="14" ry="36" transform="rotate(14 158 40)"/></g>`
            : kind === "doll"
                ? `<g fill="${colour}"${edge}><path d="M 120 22 C 90 -6 76 24 90 36 C 100 40 112 30 120 24 C 128 30 140 40 150 36 C 164 24 150 -6 120 22 Z"/><circle cx="120" cy="24" r="8"/></g>`
                : `<g fill="${colour}"${edge}><path d="M 44 58 L 46 4 L 92 32 Z"/><path d="M 196 58 L 194 4 L 148 32 Z"/></g>`
                    + '<path d="M 55 44 L 56 20 L 76 33 Z M 185 44 L 184 20 L 164 33 Z" fill="#ff9ac4"/>';
    const curl = (d: string, width: number) => `<path d="${d}" fill="none" stroke="#14080b" stroke-width="${width + 6}" stroke-linecap="round"/>`
        + `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round"/>`;
    const tail = kind === "bunny" ? `<circle cx="214" cy="190" r="20" fill="#f5f5f5"${edge}/>`
        : kind === "doll" ? `<path d="M 204 186 C 236 190 226 214 236 232 L 220 224 L 214 236 C 212 214 200 206 204 186 Z" fill="${colour}"${edge}/>`
            : kind === "puppy" ? curl("M 200 192 C 224 190 232 170 234 154", 14)
                // a brush: thick, with a pale or dark tip
                : kind === "fox" || kind === "wolf" ? curl("M 198 200 C 236 204 240 172 224 150", 24)
                    + `<path d="M 232 164 C 236 150 228 138 216 138 C 214 150 218 160 232 164 Z" fill="${kind === "fox" ? "#fff4e6" : "#4b5058"}"${edge}/>`
                : curl("M 198 196 C 240 204 238 160 222 148 C 210 140 214 120 232 122", 12);
    // a bow by one ear, and a little bell under the chin
    const bow = `<g fill="${colour}"${edge}><path d="M 176 42 L 148 24 L 150 60 Z"/><path d="M 176 42 L 204 24 L 202 60 Z"/><circle cx="176" cy="42" r="8"/></g>`;
    const bell = `<g${edge} fill="#e8b923"><circle cx="120" cy="214" r="14"/><path d="M 110 218 H 130" fill="none"/><circle cx="120" cy="223" r="3" fill="#14080b"/></g>`;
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

const stroke = (radius: number, colour: string, width: number, extra = "") =>
    `<path d="${arc(radius)}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round"${extra}/>`;

/** short marks across the band, with flat ends so they stay apart */
const marks = (radius: number, colour: string, width: number, dash: string, opacity: number) =>
    `<path d="${arc(radius)}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-dasharray="${dash}" opacity="${opacity}"/>`;

/** a point on the band, by angle from the right, going clockwise */
const on = (radius: number, degrees: number): [number, number] =>
    [Math.round(120 + radius * Math.cos(degrees * Math.PI / 180)), Math.round(120 + radius * Math.sin(degrees * Math.PI / 180))];

const stud = ([x, y]: [number, number]) =>
    `<circle cx="${x}" cy="${y}" r="6.5" fill="url(#metal)" stroke="${DARK}" stroke-width="1.5"/><circle cx="${x - 2}" cy="${y - 2}" r="1.8" fill="#fff"/>`;

const metalRing = (x: number, y: number, r: number) =>
    `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${DARK}" stroke-width="8"/><circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="url(#metal)" stroke-width="5"/>`;

/** The buckle, with four holes in the strap beside it: the filled one is how tight it sits. */
const buckle = (radius: number, tight = 0) => {
    const [x, y] = on(radius, 140);
    const holes = [0, 1, 2, 3].map(i => {
        const [hx, hy] = on(radius, 124 - i * 6.5);
        return `<circle cx="${hx}" cy="${hy}" r="${i === tight ? 3.4 : 2.2}" fill="${i === tight ? BRASS : "#14080b"}" stroke="#14080b" stroke-width="1"/>`;
    }).join("");
    return `${holes}<g transform="translate(${x} ${y}) rotate(50)"><rect x="-13" y="-20" width="26" height="40" rx="6" fill="none" stroke="${DARK}" stroke-width="8"/>`
        + '<rect x="-13" y="-20" width="26" height="40" rx="6" fill="none" stroke="url(#metal)" stroke-width="5"/>'
        + '<path d="M -13 0 H 9" stroke="url(#metal)" stroke-width="4" stroke-linecap="round"/></g>';
};

/** a chain link along a line, turned every other one */
const links = (points: [number, number, number][]) => points.map(([x, y, turn], i) =>
    `<ellipse cx="${x}" cy="${y}" rx="${i % 2 ? 5 : 11}" ry="${i % 2 ? 4 : 7}" transform="rotate(${turn} ${x} ${y})" fill="none" stroke="${DARK}" stroke-width="6"/>`
    + `<ellipse cx="${x}" cy="${y}" rx="${i % 2 ? 5 : 11}" ry="${i % 2 ? 4 : 7}" transform="rotate(${turn} ${x} ${y})" fill="none" stroke="url(#metal)" stroke-width="3.5"/>`).join("");

/** the band itself, by style. Radius shrinks as the collar tightens. */
const BANDS: Record<string, (radius: number, colour: string, tight?: number) => string> = {
    /** a strap with stitching, studs and a buckle */
    leather: (r, colour, tight) => [
        stroke(r, "#14080b", 32), stroke(r, colour, 26),
        stroke(r + 8, STITCH, 1.8, ' stroke-dasharray="5 6"'), stroke(r - 8, STITCH, 1.8, ' stroke-dasharray="5 6"'),
        ...[45, 65].map(angle => stud(on(r, angle))), buckle(r, tight)
    ].join(""),
    /** a solid band with rivets */
    steel: (r, colour) => [
        stroke(r, "#2b3036", 31), stroke(r, "url(#metal)", 25), stroke(r + 9, "#ffffff", 1.6, ' opacity="0.8"'),
        stroke(r - 9, "#59626b", 2), stroke(r, colour, 5), ...[45, 65, 115, 135].map(angle => stud(on(r, angle)))
    ].join(""),
    /** a soft narrow band */
    velvet: (r, colour) => [
        stroke(r, "#0d0508", 22), stroke(r, colour, 18), stroke(r - 4, "#ffffff", 3, ' opacity="0.18"')
    ].join(""),
    /** a ribbon tied in a bow at one side */
    ribbon: (r, colour) => {
        const [x, y] = on(r, 135);
        return [
            stroke(r, "#14080b", 18), stroke(r, colour, 14), stroke(r, "#ffffff", 1.5, ' opacity="0.45"'),
            `<g transform="translate(${x} ${y}) rotate(40)" fill="${colour}" stroke="#14080b" stroke-width="2.5" stroke-linejoin="round">`,
            '<path d="M -4 2 L -20 30 L -9 28 L -6 38 L 4 6 Z"/><path d="M 4 2 L 22 26 L 11 26 L 10 37 L -2 6 Z"/>',
            '<path d="M 0 0 C -34 -30 -40 22 0 4 C 40 22 34 -30 0 0 Z"/><circle cx="0" cy="2" r="7"/></g>'
        ].join("");
    },
    /** a strap bristling with spikes */
    spiked: (r, colour) => [
        ...[32, 52, 72, 108, 128, 148].map(angle => {
            const [[ax, ay], [bx, by], [tx, ty]] = [on(r + 8, angle - 8), on(r + 8, angle + 8), on(r + 23, angle)];
            return `<path d="M ${ax} ${ay} L ${tx} ${ty} L ${bx} ${by} Z" fill="#dfe4ea" stroke="${DARK}" stroke-width="2.5" stroke-linejoin="round"/>`;
        }),
        stroke(r, "#14080b", 28), stroke(r, colour, 22), ...[45, 65, 115, 135].map(angle => stud(on(r, angle)))
    ].join(""),
    /** polished gold, earned */
    gold: (r, colour) => [
        stroke(r, "#5c4300", 30), stroke(r, BRASS, 24), stroke(r + 6, "#fff3b0", 4, ' opacity="0.85"'), stroke(r - 8, "#8a6a00", 3),
        stroke(r, colour, 3), ...[50, 70, 90, 110, 130].map(angle => stud(on(r, angle)))
    ].join(""),
    /** a band set with stones, earned */
    crystal: (r, colour) => [
        stroke(r, "#20324a", 26), stroke(r, "#bfe6ff", 20), stroke(r, colour, 3),
        ...[38, 56, 74, 106, 124, 142].map(angle => {
            const [x, y] = on(r, angle);
            return `<path d="M ${x} ${y - 10} L ${x + 8} ${y} L ${x} ${y + 10} L ${x - 8} ${y} Z" fill="#e8f7ff" stroke="#3b6c99" stroke-width="2"/>`;
        })
    ].join(""),
    /** a ribbon of hearts, earned */
    heart: (r, colour) => [
        stroke(r, "#14080b", 16), stroke(r, colour, 12),
        ...[36, 56, 76, 104, 124, 144].map(angle => {
            const [x, y] = on(r, angle);
            return `<path transform="translate(${x} ${y})" d="M 0 9 C -16 -3 -8 -14 0 -5 C 8 -14 16 -3 0 9 Z" fill="#ff5d8f" stroke="#6d0f2b" stroke-width="2"/>`;
        })
    ].join(""),
    /** two strands of rope, twisted, with a knot */
    rope: (r, colour) => {
        const [x, y] = on(r, 128);
        return [
            stroke(r, "#3a2a14", 20), stroke(r, colour === LEATHER ? "#c9a36a" : colour, 15), marks(r + 3, "#3a2a14", 9, "2.5 7", 0.6), marks(r - 4, "#3a2a14", 7, "2.5 6.5", 0.45),
            `<g transform="translate(${x} ${y}) rotate(35)"><ellipse rx="13" ry="10" fill="${colour === LEATHER ? "#c9a36a" : colour}" stroke="#3a2a14" stroke-width="3"/><path d="M -4 9 L -10 30 M 5 9 L 8 32" stroke="#3a2a14" stroke-width="9" stroke-linecap="round"/><path d="M -4 9 L -10 30 M 5 9 L 8 32" stroke="${colour === LEATHER ? "#c9a36a" : colour}" stroke-width="5" stroke-linecap="round"/></g>`
        ].join("");
    },
    /** a band of lace with a scalloped edge */
    lace: (r, colour) => [
        ...Array.from({ length: 17 }, (_, i) => { const [x, y] = on(r + 9, 26 + i * 8); return `<circle cx="${x}" cy="${y}" r="7" fill="#fff" stroke="${colour}" stroke-width="1.5"/>`; }),
        stroke(r, "#fff", 18), stroke(r, colour, 5, ' stroke-dasharray="1 9"'), stroke(r - 7, colour, 1.6)
    ].join(""),
    /** a string of pearls */
    pearl: (r, colour) => [
        stroke(r, colour, 2),
        ...Array.from({ length: 15 }, (_, i) => { const [x, y] = on(r, 27 + i * 9); return `<circle cx="${x}" cy="${y}" r="8" fill="#f6f1ea" stroke="#a89a88" stroke-width="1.5"/><circle cx="${x - 2.5}" cy="${y - 2.5}" r="2.4" fill="#fff"/>`; })
    ].join(""),
    /** thick and soft, with a rolled edge */
    padded: (r, colour) => [
        stroke(r, "#14080b", 38), stroke(r, colour, 32), stroke(r + 12, "#ffffff", 5, ' opacity="0.22"'), stroke(r - 12, "#000000", 5, ' opacity="0.25"'),
        marks(r, "#000000", 28, "1.8 17", 0.4)
    ].join(""),
    /** two rows of small studs */
    studded: (r, colour) => [
        stroke(r, "#14080b", 30), stroke(r, colour, 25),
        ...[r + 6, r - 6].flatMap((ring, row) => Array.from({ length: 12 }, (_, i) => { const [x, y] = on(ring, 30 + row * 5 + i * 10.5); return `<circle cx="${x}" cy="${y}" r="3.4" fill="url(#metal)" stroke="${DARK}" stroke-width="1"/>`; }))
    ].join(""),
    /** a stem with leaves and small flowers */
    vine: (r, colour) => [
        stroke(r, "#1f3d1c", 8), stroke(r, "#4f8a3c", 5),
        ...Array.from({ length: 11 }, (_, i) => { const angle = 28 + i * 12.4; const [x, y] = on(r + (i % 2 ? 9 : -9), angle); return i % 3 === 1
            ? `<g transform="translate(${x} ${y})" fill="${colour}" stroke="#14080b" stroke-width="1">${[0, 72, 144, 216, 288].map(turn => `<ellipse cx="0" cy="-5" rx="3.4" ry="5" transform="rotate(${turn})"/>`).join("")}<circle r="2.6" fill="#ffe066"/></g>`
            : `<ellipse cx="${x}" cy="${y}" rx="5" ry="10" transform="rotate(${angle + (i % 2 ? 50 : -50)} ${x} ${y})" fill="#5fa348" stroke="#1f3d1c" stroke-width="1.5"/>`; })
    ].join(""),
    /** a glowing tube */
    neon: (r, colour) => [
        stroke(r, colour, 26, ' opacity="0.18"'), stroke(r, colour, 17, ' opacity="0.35"'), stroke(r, colour, 9), stroke(r, "#ffffff", 3)
    ].join(""),
    /** heavy links all the way round */
    chain: (r, colour) => [
        stroke(r, colour, 3, ' opacity="0.6"'),
        links(Array.from({ length: 13 }, (_, i) => { const angle = 28 + i * 10.4; return [...on(r, angle), angle + 90] as [number, number, number]; }))
    ].join("")
};

/** locked on at the buckle, at the left of the band */
const padlock = ([x, y]: [number, number], colour: string) => part("padlock",
    `<g transform="translate(${x} ${y}) scale(0.9)"><path d="M -9 0 v -7 a 9 9 0 0 1 18 0 v 7" fill="none" stroke="#2b3036" stroke-width="8"/>`,
    '<path d="M -9 0 v -7 a 9 9 0 0 1 18 0 v 7" fill="none" stroke="url(#metal)" stroke-width="4.5"/>',
    `<rect x="-17" y="-3" width="34" height="25" rx="5" fill="${colour}" stroke="#2b3036" stroke-width="2.5"/>`,
    '<circle cx="0" cy="7" r="3.5" fill="#1b1d20"/><rect x="-1.5" y="7" width="3" height="8" fill="#1b1d20"/></g>');

/** the tag in front: a disc for one letter, a plate for a word */
function tag(text: string, motion: boolean, fill = BRASS, font = "plain"): string {
    const wide = [...text].length > 2;
    const shape = wide ? 'x="84" y="208" width="72" height="30" rx="9"' : 'x="102" y="203" width="36" height="36" rx="18"';
    const fit = [...text].length > 4 ? ' textLength="62" lengthAdjust="spacingAndGlyphs"' : "";
    return part("tag",
        `<rect x="114" y="198" width="12" height="12" rx="4" fill="url(#metal)" stroke="${DARK}" stroke-width="2"/>`,
        `<rect ${shape} fill="${fill}" stroke="#5c4300" stroke-width="3"/>`,
        motion ? `<rect ${shape} fill="#ffffff" opacity="0"><animate attributeName="opacity" values="0;0;0.75;0;0" keyTimes="0;0.7;0.78;0.86;1" dur="4s" repeatCount="indefinite"/></rect>` : "",
        `<text x="120" y="229" font-family="${Object.hasOwn(TAG_FONTS, font) ? TAG_FONTS[font] : TAG_FONTS.plain}" font-weight="bold" font-size="${wide ? 18 : 20}" text-anchor="middle" fill="#2c1f00"${fit}>${text}</text>`);
}

/** their avatar, or initial, in a little frame hanging at one side */
function charm(view: View): string {
    const face = view.charm?.startsWith("data:image/") ? view.charm.replace(/["<>]/g, "") : undefined;
    if (!face && !view.initial) return "";
    const inside = face
        ? `<clipPath id="charm"><circle cx="190" cy="212" r="19"/></clipPath><image href="${face}" x="171" y="193" width="38" height="38" clip-path="url(#charm)"/>`
        : `<circle cx="190" cy="212" r="19" fill="#313338"/><text x="190" y="220" font-family="sans-serif" font-weight="bold" font-size="22" text-anchor="middle" fill="#fff">${escaped(view.initial!)}</text>`;
    return part("charm", metalRing(190, 187, 5), inside, '<circle cx="190" cy="212" r="20" fill="none" stroke="url(#metal)" stroke-width="4"/>');
}

function bell(motion: boolean): string {
    const swing = motion ? '<animateTransform attributeName="transform" type="rotate" values="-14 62 202;14 62 202;-14 62 202" dur="1.6s" repeatCount="indefinite"/>' : "";
    return part("bell", `<g>${swing}`, metalRing(62, 203, 4),
        '<path d="M 47 232 C 47 201 77 201 77 232 Z" fill="#e8b923" stroke="#5c4300" stroke-width="3" stroke-linejoin="round"/>',
        '<circle cx="62" cy="234" r="5" fill="#5c4300"/><path d="M 54 227 C 54 217 58 212 63 212" fill="none" stroke="#fff6c8" stroke-width="3" stroke-linecap="round"/></g>');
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
            '<path d="M 20 112 C 22 -18 218 -18 220 112" fill="none" stroke="#1f2124" stroke-width="12" stroke-linecap="round"/>',
            ...[6, 202].map(x => `<rect x="${x}" y="92" width="32" height="58" rx="15" fill="${colour("earmuffs") ?? "#e0245e"}" stroke="#1f2124" stroke-width="4"/>`))) : "",
        worn.blindfold || worn.hood ? wrap("blindfold", part("blindfold",
            `<path d="M 22 84 C 70 74 170 74 218 84 L 220 110 C 170 124 130 112 120 108 C 110 112 70 124 20 110 Z" fill="${colour("blindfold") ?? "#17181b"}" stroke="#000" stroke-width="2"/>`,
            '<path d="M 40 90 C 80 83 160 83 200 90" fill="none" stroke="#ffffff" stroke-width="2.5" opacity="0.2"/>')) : "",
        gag ? wrap("gag", `<g data-part="gag" data-gag="${gag}">${print}${GAG_ART[gag](print ? "url(#gagpattern)" : colour("ball"))}${strapHoles(state, gag)}</g>`) : ""
    ].join("");
}

/** the gear that sits round the picture: a hood over the head, a corset's lacing, cuffs and mitts in the top corners */
function outfit(state: GagState, worn: Restraints, wrap: (name: string, shape: string) => string): string {
    const colour = (piece: GearPiece) => pieceColour(state, piece);
    const cuffColour = colour("cuffs");
    const cuff = (x: number, y: number) => cuffColour
        ? `<circle cx="${x}" cy="${y}" r="14" fill="none" stroke="${DARK}" stroke-width="8"/><circle cx="${x}" cy="${y}" r="14" fill="none" stroke="${cuffColour}" stroke-width="5"/>`
        : metalRing(x, y, 14);
    return [
        worn.hood ? wrap("hood", part("hood",
            `<path d="M 20 104 C 20 -8 220 -8 220 104 C 200 88 178 78 120 78 C 62 78 40 88 20 104 Z" fill="${colour("hood") ?? "#1c1d21"}" stroke="#000" stroke-width="3"/>`,
            '<path d="M 120 6 V 76" stroke="#ffffff" stroke-width="2" stroke-dasharray="4 5" opacity="0.35"/>')) : "",
        // straps across the lower part of the picture: a jacket's crossed, a binder's laid flat
        worn.straitjacket ? wrap("jacket", part("jacket",
            `<path d="M 36 166 L 204 218 M 36 218 L 204 166" stroke="#000" stroke-width="15" stroke-linecap="round"/><path d="M 36 166 L 204 218 M 36 218 L 204 166" stroke="${colour("jacket") ?? "#e8e4da"}" stroke-width="10" stroke-linecap="round"/>`,
            `<rect x="113" y="184" width="14" height="16" rx="3" fill="none" stroke="${BRASS}" stroke-width="3.5"/>`)) : "",
        worn.armbinder ? wrap("binder", part("binder",
            `<path d="M 28 150 H 212" stroke="#000" stroke-width="16" stroke-linecap="round"/><path d="M 28 150 H 212" stroke="${colour("binder") ?? LEATHER}" stroke-width="11" stroke-linecap="round"/>`,
            `<rect x="113" y="141" width="14" height="18" rx="3" fill="none" stroke="${BRASS}" stroke-width="3.5"/>`)) : "",
        worn.sack ? wrap("sack", part("sack",
            `<path d="M 24 112 C 20 -14 220 -14 216 112 C 190 96 160 90 120 90 C 80 90 50 96 24 112 Z" fill="${colour("sack") ?? "#b79a6a"}" stroke="#000" stroke-width="3"/>`,
            '<path d="M 96 4 Q 120 -22 144 4" fill="#b79a6a" stroke="#000" stroke-width="3"/><path d="M 40 100 C 90 92 150 92 200 100" fill="none" stroke="#7a5f36" stroke-width="4" stroke-dasharray="7 4"/>')) : "",
        worn.corset ? wrap("corset", part("corset",
            `<rect x="206" y="140" width="30" height="48" rx="9" fill="${colour("corset") ?? LEATHER}" stroke="#14080b" stroke-width="3"/>`,
            `<path d="M 212 148 L 230 160 M 230 148 L 212 160 M 212 164 L 230 176 M 230 164 L 212 176" stroke="${STITCH}" stroke-width="2.5" stroke-linecap="round"/>`)) : "",
        worn.cuffs ? wrap("cuffs", part("cuffs", cuff(20, 40), cuff(46, 18), links([[33, 29, -40]]))) : "",
        worn.mitts ? wrap("mitts", part("mitts",
            ...[[190, 20, -35], [223, 53, -10]].map(([x, y, turn]) =>
                `<g transform="translate(${x} ${y}) rotate(${turn})" fill="${colour("mitts") ?? LEATHER}" stroke="#14080b" stroke-width="3">`
                + '<path d="M -10 12 V -4 C -10 -20 10 -20 10 -4 V 12 Z"/><circle cx="-13" cy="0" r="5"/><rect x="-11" y="10" width="22" height="8" rx="2"/></g>'))) : ""
    ].join("");
}

/** a small gem for each milestone of days in this collar, along the top of the picture */
function milestones(state: GagState): string {
    const days = (state.collarDays?.[state.collar ?? ""]?.ms ?? 0) / DAY;
    const reached = MILESTONE_DAYS.filter(mark => days >= mark).length;
    return reached ? part("milestones", ...Array.from({ length: reached }, (_, i) => {
        const [x, y] = on(112, 270 + (i - (reached - 1) / 2) * 11);
        return `<path d="M ${x} ${y - 6} L ${x + 5} ${y} L ${x} ${y + 6} L ${x - 5} ${y} Z" fill="${BRASS}" stroke="#5c4300" stroke-width="1.5"/>`;
    })) : "";
}

/** how full the obedience ring is, from the top */
function ring(done: number): string {
    const around = Math.round(2 * Math.PI * 114);
    return part("ring",
        '<circle cx="120" cy="120" r="114" fill="none" stroke="#000" stroke-width="7" opacity="0.35"/>',
        `<circle cx="120" cy="120" r="114" fill="none" stroke="#34d399" stroke-width="5" stroke-linecap="round" stroke-dasharray="${Math.round(done * around)} ${around}" transform="rotate(-90 120 120)"/>`);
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
            : '<path d="M 0 -17 C 7 -6 11 0 11 5 A 11 11 0 0 1 -11 5 C -11 0 -7 -6 0 -17 Z" fill="#fff3d6" stroke="#c9a227" stroke-width="1.5"/>';
        // in tenths, so the picture is only drawn again once it has visibly faded
        const opacity = (Math.ceil(left * 10) / 10).toFixed(1);
        return `<g data-part="mark-${mark.kind}" transform="translate(${x} ${y}) rotate(${turn})" opacity="${opacity}">${shape}</g>`;
    }).join("");
}

/** the pieces a material is laid over */
const GEAR_PARTS = new Set(["earmuffs", "blindfold", "gag", "hood", "jacket", "binder", "sack", "corset", "cuffs", "mitts"]);

const drawn = new Map<string, string>();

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
        collared ? wrap("collar", part(look, BANDS[look](radius, colour, Math.min(3, state.collarTight ?? 0)))) : "",
        collared && pinnedTo(state, now) ? part("leash", links([[140, 232, 0], [156, 232, -10], [171, 228, -25], [213, 190, -55], [224, 172, -70], [231, 152, -78]])) : "",
        collared && worn.bell ? bell(motion) : "",
        collared ? charm(view) : "",
        collared && text ? tag(text, motion, STAGE_COLOURS[petStage(state) ?? ""], view.font) : collared ? metalRing(120, radius + 126, 12) : "",
        collared && (state.lock || hard) ? padlock(on(radius, 143), chosen ?? BRASS) : "",
        // a new number, so a picture seen before still plays its closing
        view.fresh?.size ? `<desc>${Number(view.stamp) || 0}</desc>` : ""
    ].join("");

    let image = drawn.get(layers);
    if (!image) {
        const svg = [
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240">',
            // user space, because a straight line has no box of its own to spread a gradient over
            '<defs><linearGradient id="metal" gradientUnits="userSpaceOnUse" x1="0" y1="150" x2="90" y2="250" spreadMethod="reflect">',
            '<stop offset="0" stop-color="#f8fafc"/><stop offset="0.5" stop-color="#aeb7c0"/><stop offset="1" stop-color="#6b747d"/>',
            "</linearGradient></defs>",
            layers,
            "</svg>"
        ].join("");
        image = `data:image/svg+xml,${encodeURIComponent(svg)}`;
        if (drawn.size > 40) drawn.clear();
        drawn.set(layers, image);
    }
    return image;
}
