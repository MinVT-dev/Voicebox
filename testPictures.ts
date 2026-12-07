/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// A picture of a test result, chosen from your own files and kept on this computer under the test's name. It is shown
// to you in the panel and goes nowhere else: not into chat, not into a backup, and nothing is fetched from any site.

import * as DataStore from "@api/DataStore";

const KEY = "Voicebox_testPictures";
const MAX_BYTES = 8 * 1024 * 1024;
const PICTURES = /^image\/(?:png|jpeg|gif|webp|avif)$/;
const KEPT = /^data:image\/(?:png|jpeg|gif|webp|avif);base64,[A-Za-z0-9+/=]+$/;
/** a picture is turned into text in pieces, as a big one is too long to pass in one call */
const PIECE = 0x8000;

/** by test name in lower case */
export type Pictures = Record<string, string>;

export const pictureOf = (pictures: Pictures, name: string): string | undefined => pictures[name.toLowerCase()];

/** only what really is a picture comes back, whatever the store holds */
export async function loadPictures(): Promise<Pictures> {
    const saved = await DataStore.get<Record<string, unknown>>(KEY) ?? await DataStore.get<Record<string, unknown>>("GagSpeakMeV3_testPictures");
    return Object.fromEntries(Object.entries(saved ?? {}).filter((entry): entry is [string, string] => typeof entry[1] === "string" && KEPT.test(entry[1])));
}

/** Keeps a chosen file as this test's picture. Throws with something that can be shown if it won't do. */
export async function keepPicture(name: string, file: Blob): Promise<Pictures> {
    if (!PICTURES.test(file.type) || file.size > MAX_BYTES) throw new Error("It needs to be a picture of up to 8 MB (png, jpg, gif, webp or avif).");
    const bytes = new Uint8Array(await file.arrayBuffer());
    let binary = "";
    for (let at = 0; at < bytes.length; at += PIECE) binary += String.fromCharCode(...bytes.subarray(at, at + PIECE));
    const pictures = { ...await loadPictures(), [name.toLowerCase()]: `data:${file.type};base64,${btoa(binary)}` };
    await DataStore.set(KEY, pictures);
    return pictures;
}

export async function dropPicture(name: string): Promise<Pictures> {
    const { [name.toLowerCase()]: _, ...rest } = await loadPictures();
    await DataStore.set(KEY, rest);
    return rest;
}
