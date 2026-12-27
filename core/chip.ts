/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Where the status chip goes. Pure: sizes in, a corner out. Your own place is kept as shares of the free room, so it
// stays put when the window is resized.

export interface Place { x: number; y: number; }
export interface Size { width: number; height: number; }
export interface Anchor { right: number; top: number; }

const EDGE = 8;
const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), Math.max(low, high));

/** a saved place, or nothing when it isn't one */
export const readPlace = (raw: unknown): Place | undefined => {
    const { x, y } = (raw ?? {}) as Partial<Place>;
    return typeof x === "number" && typeof y === "number" && x >= 0 && x <= 1 && y >= 0 && y <= 1 ? { x, y } : undefined;
};

/** Your own place if you dragged it; otherwise just above the right end of the message box, clear of Discord's buttons. */
export function chipSpot(place: Place | undefined, chip: Size, win: Size, box?: Anchor): { left: number; top: number; } {
    const [roomX, roomY] = [win.width - chip.width, win.height - chip.height];
    if (place) return { left: Math.round(clamp(place.x * roomX, 0, roomX)), top: Math.round(clamp(place.y * roomY, 0, roomY)) };
    const [right, bottom] = box ? [box.right - EDGE, box.top - EDGE] : [win.width - 16, win.height - 96];
    return { left: Math.round(clamp(right - chip.width, 0, roomX)), top: Math.round(clamp(bottom - chip.height, 0, roomY)) };
}

/** a corner the chip was dragged to, as shares of the free room */
export function placeOfDrag(left: number, top: number, chip: Size, win: Size): Place {
    const [roomX, roomY] = [Math.max(1, win.width - chip.width), Math.max(1, win.height - chip.height)];
    return { x: clamp(left, 0, roomX) / roomX, y: clamp(top, 0, roomY) / roomY };
}

export const covers = (spot: { left: number; top: number; }, chip: Size, x: number, y: number): boolean =>
    x >= spot.left && x <= spot.left + chip.width && y >= spot.top && y <= spot.top + chip.height;
