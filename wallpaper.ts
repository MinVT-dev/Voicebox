/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// A keyholder's picture behind your chats. It is kept here as data, because Discord's own addresses
// for attachments stop working after a day.

import * as DataStore from "@api/DataStore";

const KEY = "Voicebox_wallpaper";
const MAX_BYTES = 8 * 1024 * 1024;
const PICTURES = /^image\/(?:png|jpeg|gif|webp|avif)$/;
/** a picture is turned into text in pieces, as a big one is too long to pass in one call */
const PIECE = 0x8000;

let data: string | undefined;

export const wallpaperData = () => data;

export async function loadWallpaper() {
    const saved = await DataStore.get(KEY) ?? await DataStore.get("GagSpeakMeV3_wallpaper");
    data = typeof saved === "string" ? saved : undefined;
}

/** Fetches the picture and keeps it. Throws with something that can be shown if it won't do. */
export async function hangWallpaper(url: string) {
    const response = await fetch(url);
    if (!response.ok) throw new Error("The picture couldn't be fetched.");
    const blob = await response.blob();
    if (!PICTURES.test(blob.type) || blob.size > MAX_BYTES) throw new Error("A wallpaper needs to be a picture of up to 8 MB.");
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = "";
    for (let at = 0; at < bytes.length; at += PIECE) binary += String.fromCharCode(...bytes.subarray(at, at + PIECE));
    data = `data:${blob.type};base64,${btoa(binary)}`;
    await DataStore.set(KEY, data);
}
