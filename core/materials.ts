/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// What the drawings are made of: leather, cloth, steel and brass, all under one light from the top left. Pure.

const HEX = /^#[0-9a-f]{6}$/i;
export const STITCH = "#f3dcc0";
export const DARK = "#23272c";

/** A colour nearer white (above 0) or black (below 0), by a share of the way. A printed pattern has only its edge darkened. */
export function tint(colour: string, by: number): string {
    if (!HEX.test(colour)) return by < 0 ? "#14080b" : colour;
    const to = by < 0 ? 0 : 255;
    return `#${[1, 3, 5].map(at => {
        const value = parseInt(colour.slice(at, at + 2), 16);
        return Math.round(value + (to - value) * Math.abs(by)).toString(16).padStart(2, "0");
    }).join("")}`;
}

const stops = (...list: [at: number, colour: string, opacity?: number][]) =>
    list.map(([at, colour, opacity]) => `<stop offset="${at}" stop-color="${colour}"${opacity === undefined ? "" : ` stop-opacity="${opacity}"`}/>`).join("");
/** in user space, because a straight line has no box of its own to spread a gradient over */
const metal = (id: string, ...colours: string[]) =>
    `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="150" x2="58" y2="212" spreadMethod="reflect">${stops(...colours.map((colour, i): [number, string] => [[0, 0.22, 0.4, 0.56, 0.78, 1][i], colour]))}</linearGradient>`;

/** steel and brass, and the light laid over a shape of any colour: flat, round, a barrel's, and along the collar */
export const MATERIALS = [
    "<defs>",
    metal("metal", "#fdfeff", "#c4cbd2", "#7b848d", "#e6eaee", "#9aa3ac", "#565f68"),
    metal("brass", "#fff3c4", "#e9bd45", "#a87513", "#f7da7c", "#c8922a", "#7d560c"),
    `<linearGradient id="sheen" x1="0.2" y1="0" x2="0.55" y2="1">${stops([0, "#fff", 0.42], [0.36, "#fff", 0.07], [0.55, "#000", 0], [1, "#000", 0.4])}</linearGradient>`,
    `<radialGradient id="round" cx="0.36" cy="0.28" r="0.78">${stops([0, "#fff", 0.72], [0.24, "#fff", 0.18], [0.5, "#000", 0], [1, "#000", 0.52])}</radialGradient>`,
    `<linearGradient id="barrel">${stops([0, "#000", 0.42], [0.13, "#fff", 0.06], [0.3, "#fff", 0.62], [0.46, "#fff", 0.04], [0.72, "#000", 0.1], [1, "#000", 0.48])}</linearGradient>`,
    `<linearGradient id="across" gradientUnits="userSpaceOnUse" x1="24" y1="0" x2="216" y2="0">${stops([0, "#fff", 0.28], [0.4, "#fff", 0], [0.6, "#000", 0], [1, "#000", 0.34])}</linearGradient>`,
    `<radialGradient id="dome" cx="0.35" cy="0.3" r="0.8">${stops([0, "#fff"], [0.3, "#d3d9de"], [0.68, "#89929b"], [1, "#40474f"])}</radialGradient>`,
    "</defs>"
].join("");

export type Light = "sheen" | "round" | "barrel";

/** A shape in one colour with light falling on it: its own colour and edge, then the light. "shape" is a tag with its size, like 'circle r="4"'. */
export const lit = (shape: string, colour: string, light: Light = "sheen", edge = 2.5) =>
    `<${shape} fill="${colour}" stroke="${tint(colour, -0.62)}" stroke-width="${edge}" stroke-linejoin="round"/><${shape} fill="url(#${light})"/>`;

export const line = (d: string, colour: string, width: number, extra = "") =>
    `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;

const raised = (width: number, shape: string) => `<g transform="translate(${(-width * 0.06).toFixed(1)} ${(-width * 0.2).toFixed(1)})">${shape}</g>`;

/** A strap or a cord along a line, lit along its upper side. */
export const strap = (d: string, width: number, colour: string) =>
    line(d, tint(colour, -0.65), width + 3.5) + line(d, colour, width) + raised(width, line(d, tint(colour, 0.5), width * 0.28, ' opacity="0.5"'));

/** Bent metal along a line, with the tight bright band polished metal has. */
export const wire = (d: string, width: number, colour = "url(#metal)") =>
    line(d, DARK, width + 3) + line(d, colour, width) + raised(width, line(d, "#fff", Math.max(1, width * 0.2), ' opacity="0.75"'));

/** Thread: short raised stitches, each with its own small shadow. */
export const stitches = (d: string, colour = STITCH, size = 2) =>
    `<g transform="translate(0.4 1)">${line(d, "#000", size, ` stroke-dasharray="${size * 2.2} ${size * 3}" opacity="0.45"`)}</g>`
    + line(d, colour, size, ` stroke-dasharray="${size * 2.2} ${size * 3}"`);

const SHINE = 0.2;
/** A ring of steel, brass or any colour. */
export function metalRing(x: number, y: number, r: number, width = 5, colour = "url(#metal)"): string {
    const at = `cx="${x}" cy="${y}" r="${r}" fill="none"`;
    const around = 2 * Math.PI * r;
    return `<circle ${at} stroke="${DARK}" stroke-width="${width + 3}"/><circle ${at} stroke="${colour}" stroke-width="${width}"/>`
        + `<circle ${at} stroke="#fff" stroke-width="${(width * 0.26).toFixed(1)}" stroke-linecap="round" opacity="0.8" stroke-dasharray="${(around * SHINE).toFixed(1)} ${around.toFixed(1)}" transform="rotate(-160 ${x} ${y})"/>`;
}

/** A domed rivet, sitting in the leather. */
export const stud = ([x, y]: [number, number], r = 5.6) =>
    `<circle cx="${x + 0.6}" cy="${y + 1.4}" r="${r + 1}" opacity="0.4"/><circle cx="${x}" cy="${y}" r="${r}" fill="url(#dome)" stroke="${DARK}" stroke-width="1.2"/>`;

/** A buckle, centred where it is put: a rounded frame with its pin across. */
export const buckleAt = (x: number, y: number, turn: number, size = 1, colour = "url(#metal)") =>
    `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${size})">${wire("M -7 -18 H 7 Q 13 -18 13 -12 V 12 Q 13 18 7 18 H -7 Q -13 18 -13 12 V -12 Q -13 -18 -7 -18 Z", 5, colour)}${wire("M -13 0 H 11", 3.6, colour)}</g>`;

/** A padlock hanging from its shackle: brass, or the colour it is given. */
export const padlockBow = () => wire("M -9 1 V -7 A 9 9 0 0 1 9 -7 V 1", 5);
export const padlockBody = (colour: string) => [
    lit('rect x="-17" y="-2" width="34" height="26" rx="5.5"', colour, "barrel"),
    "<path d=\"M -12.5 2.5 H 12.5\" stroke=\"#fff\" stroke-width=\"1.4\" stroke-linecap=\"round\" opacity=\"0.45\"/>",
    `<circle cx="0" cy="9" r="5.2" fill="${tint(colour, -0.35)}"/><circle cx="0" cy="8.2" r="2.8" fill="#15171a"/><path d="M -1.4 9 H 1.4 L 2.2 16 H -2.2 Z" fill="#15171a"/>`
].join("");
export const padlockShape = (colour: string) => padlockBow() + padlockBody(colour);
