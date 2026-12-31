/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// What is drawn over the window for a moment: a collar closing, a padlock opening, the wheel, a piece going on, and the leash's trail.

import { pinnedTo } from "./core/events";
import { leashStripe, stripesOf } from "./core/flags";
import { Point, trail, wheelFace } from "./core/looks";
import { Move, padlockHalf } from "./core/pieces";
import { running } from "./restraints";
import { settings, still } from "./settings";
import { getState } from "./state";
import { screenShared } from "./toys";

const CEREMONY_MS = 2600;
let ceremony: HTMLElement | undefined;
let ceremonyTimer: ReturnType<typeof setTimeout> | undefined;

/** A collar closing, shown large in the middle of the screen for a moment. Clicks pass through it. */
export function showCeremony(image: string | null) {
    if (!running || !image || still()) return;
    endCeremony();
    ceremony = document.createElement("div");
    ceremony.className = "vc-voicebox-ceremony";
    // only our own drawing, which is a picture address with nothing in it that could close the quotes
    ceremony.style.backgroundImage = `url("${image}")`;
    document.body.appendChild(ceremony);
    ceremonyTimer = setTimeout(endCeremony, CEREMONY_MS);
}

export function endCeremony() {
    clearTimeout(ceremonyTimer);
    ceremony?.remove();
    ceremony = undefined;
}

const UNLOCK_MS = 2200;
let opening: HTMLElement | undefined;
let openingTimer: ReturnType<typeof setTimeout> | undefined;

/** A padlock springing open in the middle of the screen, when a lock ends. Clicks pass through it. */
export function showUnlock() {
    if (!running || still() || screenShared()) return;
    endUnlock();
    opening = document.createElement("div");
    opening.className = "vc-voicebox-unlock";
    // the bow swings up on its own, so it is a picture apart from the body
    for (const half of ["bow", "body"] as const) {
        const piece = document.createElement("div");
        piece.className = `vc-voicebox-unlock-${half}`;
        piece.style.backgroundImage = `url("${padlockHalf(half)}")`;
        opening.appendChild(piece);
    }
    document.body.appendChild(opening);
    openingTimer = setTimeout(endUnlock, UNLOCK_MS);
}

export function endUnlock() {
    clearTimeout(openingTimer);
    opening?.remove();
    opening = undefined;
}

const WHEEL_SPIN_MS = 3000;
const WHEEL_STAYS_MS = 1800;
const WHEEL_COLOURS = ["#9b59ff", "#ff6fb5", "#3b82f6", "#22c55e", "#d4a017", "#ef4444"];
let wheel: HTMLElement | undefined;
let wheelTimers: ReturnType<typeof setTimeout>[] = [];

/** The gag wheel spinning in the middle of your screen, then naming where it stopped. Clicks pass through it. */
export function showWheel(labels: string[], picked: number) {
    if (!running || !labels.length || still()) return;
    endWheel();
    const slice = 360 / labels.length;
    wheel = document.createElement("div");
    wheel.className = "vc-voicebox-wheel";
    const disc = document.createElement("div");
    disc.className = "vc-voicebox-wheel-disc";
    disc.style.background = wheelFace(labels.map((_, i) => WHEEL_COLOURS[i % WHEEL_COLOURS.length]));
    const said = document.createElement("div");
    said.className = "vc-voicebox-wheel-said";
    said.textContent = "…";
    wheel.appendChild(disc);
    wheel.appendChild(said);
    document.body.appendChild(wheel);
    // four whole turns, then the middle of the picked slice comes to rest at the top
    const turn = 4 * 360 + 360 - (picked + 0.5) * slice;
    wheelTimers = [
        setTimeout(() => disc.style.transform = `rotate(${turn}deg)`, 50),
        setTimeout(() => said.textContent = labels[picked], WHEEL_SPIN_MS),
        setTimeout(endWheel, WHEEL_SPIN_MS + WHEEL_STAYS_MS)
    ];
}

export function endWheel() {
    wheelTimers.forEach(clearTimeout);
    wheelTimers = [];
    wheel?.remove();
    wheel = undefined;
}

let leash: SVGSVGElement | undefined;
let leashPoints: Point[] = [];
let leashTimer: ReturnType<typeof setTimeout> | undefined;

export function endTrail() {
    clearTimeout(leashTimer);
    leash?.remove();
    leash = undefined;
    leashPoints = [];
}

/** On a leash, a chain trails your pointer for a moment. Nothing is drawn while your screen is shared. */
export function dragLeash(event: MouseEvent) {
    if (!settings.store.leashTrail || still() || pinnedTo(getState(), Date.now())?.pin !== "leash" || screenShared()) {
        if (leash) endTrail();
        return;
    }
    leashPoints = trail(leashPoints, { x: event.clientX, y: event.clientY, at: Date.now() });
    if (!leash) {
        leash = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        leash.setAttribute("class", "vc-voicebox-leash");
        const stripes = stripesOf(settings.store.collarFlag);
        // in a flag's colours it is a line for each stripe, every one drawing its own links of the same chain
        (stripes.length ? stripes : [""]).forEach((colour, at) => {
            const line = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
            if (colour) {
                const { dash, offset } = leashStripe(at, stripes.length);
                line.setAttribute("style", `stroke: ${colour}; stroke-dasharray: ${dash}; stroke-dashoffset: ${offset}`);
            }
            leash!.appendChild(line);
        });
        document.body.appendChild(leash);
    }
    const points = leashPoints.map(point => `${point.x},${point.y}`).join(" ");
    for (const line of leash.children) line.setAttribute("points", points);
    clearTimeout(leashTimer);
    leashTimer = setTimeout(endTrail, 700);
}

const PIECE_MS = 2400;

/** a piece coming off, or shaking against a struggle, is over quicker */
const SHORT_MOVES: Partial<Record<Move, number>> = { release: 1200, shake: 900 };
let piece: HTMLElement | undefined;
let sweep: HTMLElement | undefined;
let pieceTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * A piece going on: its drawing arrives the way that kind of piece does, over a sweep across the window.
 * One at a time, and the next replaces it. Clicks pass through both.
 */
export function showPiece(image: string, move: Move, more: number) {
    if (!running || still()) return;
    endPiece();
    sweep = document.createElement("div");
    sweep.className = `vc-voicebox-sweep vc-voicebox-sweep-${move}`;
    piece = document.createElement("div");
    piece.className = `vc-voicebox-piece vc-voicebox-move-${move}`;
    // only our own drawing, which is a picture address with nothing in it that could close the quotes
    piece.style.backgroundImage = `url("${image}")`;
    // what else went on with it
    if (more) piece.textContent = `+${more}`;
    document.body.appendChild(sweep);
    document.body.appendChild(piece);
    pieceTimer = setTimeout(endPiece, SHORT_MOVES[move] ?? PIECE_MS);
}

export function endPiece() {
    clearTimeout(pieceTimer);
    piece?.remove();
    sweep?.remove();
    piece = sweep = undefined;
}
