/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The wardrobe's figure: where each piece sits on it, on a 200 by 300 grid.

import { Restraint } from "./types";

export interface Spot {
    key: Restraint;
    /** left, top, width and height */
    box: [number, number, number, number];
}

export const SPOTS: Spot[] = [
    { key: "hood", box: [70, 4, 60, 18] },
    { key: "blindfold", box: [70, 32, 60, 14] },
    { key: "earmuffs", box: [50, 30, 16, 30] },
    { key: "sealed", box: [82, 56, 36, 14] },
    { key: "choker", box: [78, 80, 44, 12] },
    { key: "straitjacket", box: [70, 96, 60, 24] },
    { key: "corset", box: [70, 124, 60, 44] },
    { key: "armbinder", box: [38, 96, 24, 56] },
    { key: "cuffs", box: [34, 156, 32, 14] },
    { key: "mitts", box: [32, 174, 36, 30] },
    { key: "chastity", box: [72, 174, 56, 22] },
    { key: "hobble", box: [66, 206, 68, 18] },
    { key: "spreader", box: [62, 232, 76, 12] },
    { key: "shackles", box: [66, 258, 68, 12] }
];
