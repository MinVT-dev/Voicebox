/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Your style packs as the running plugin has them: added from a file, taken away again, and the theme that is on.

import { setPackGags } from "./core/gags";
import { gagFrom, packClash, packFromCustom, packText, parsePack, readPacks, StylePack } from "./core/packs";
import { GagState } from "./core/types";
import { saveStylePacks, settings } from "./settings";
import { getState } from "./state";

/** settings are only ever replaced whole, so what they were read into lasts until then */
let packs: StylePack[] = [];
export const stylePacks = (): readonly StylePack[] => packs;

/** Reads the saved packs, and makes their gags ones that can be worn. */
export function loadPacks() {
    packs = readPacks(settings.store.stylePacks);
    setPackGags(packs.flatMap(pack => pack.gags.map(gagFrom)));
}

function save(next: StylePack[]) {
    saveStylePacks(next);
    loadPacks();
}

/** Adds the pack in a file, once all of it has been checked. */
export function addPack(text: string): { ok: boolean; text: string; } {
    const read = parsePack(text);
    if ("reason" in read) return { ok: false, text: read.reason };
    const clash = packClash(read.pack, packs);
    if (clash) return { ok: false, text: clash };
    save([...packs, read.pack]);
    const { gags, themes } = read.pack;
    const names = gags.map(gag => gag.id).join(", ");
    return { ok: true, text: `${read.pack.name} added${names ? `. New gags: ${names}` : ""}${themes.length ? `. New themes: ${themes.map(theme => theme.label).join(", ")}` : ""}.` };
}

/** whether any gag that is on, now or as part of something temporary, is one of these */
function worn({ soft, lock, timed }: GagState, ids: string[]): boolean {
    const effects = [...lock?.effects ?? [], ...timed ?? []].flatMap(effect => effect.type === "layer" ? [effect.layer] : []);
    return [...soft.flatMap(gag => gag.layers), ...lock?.gag.layers ?? [], ...effects].some(layer => ids.includes(layer));
}

/** Takes a pack away. Not while one of its gags is on: that would change what you wear. */
export function removePack(name: string): { ok: boolean; text: string; } {
    const pack = packs.find(each => each.name === name);
    if (!pack) return { ok: false, text: "That pack is already gone." };
    if (worn(getState(), pack.gags.map(gag => gag.id))) return { ok: false, text: "You're wearing a gag from that pack. Take it off first." };
    if (pack.themes.some(theme => theme.id === settings.store.packTheme)) settings.store.packTheme = "";
    save(packs.filter(each => each !== pack));
    return { ok: true, text: `${name} removed.` };
}

/** The accent and background of the pack theme that is on, if one is. */
export function packTheme(): readonly [accent: string, back: string] | undefined {
    const id = settings.store.packTheme;
    const theme = id ? packs.flatMap(pack => pack.themes).find(each => each.id === id) : undefined;
    return theme && [theme.accent, theme.back];
}

/** Your custom gag as the text of a pack file. */
export function exportCustom(name: string, custom: Parameters<typeof packFromCustom>[2]): { file: string; } | { reason: string; } {
    const made = packFromCustom(name, name, custom);
    return "pack" in made ? { file: packText(made.pack) } : made;
}
