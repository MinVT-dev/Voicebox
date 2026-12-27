/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Hotkeys: a command of your own on a combination of keys. What counts as a combination, and which commands may sit on
// one. Pure.

import { parseCommand } from "./commands";

export const HOTKEY_LIMIT = 12;

export interface KeyDown {
    key: string;
    code?: string;
    ctrlKey?: boolean;
    altKey?: boolean;
    shiftKey?: boolean;
    metaKey?: boolean;
    getModifierState?(key: string): boolean;
}

/** what the system or typing needs: these stay what they are */
const TAKEN = new Set(["ctrl+a", "ctrl+c", "ctrl+v", "ctrl+x", "ctrl+y", "ctrl+z", "ctrl+shift+z", "ctrl+r", "ctrl+shift+i", "alt+f4", "f5", "f11", "f12"]);

/** the key itself, by where it is, so a layout or a held Alt can't change what it is called */
function keyName({ code = "", key }: KeyDown): string | undefined {
    const letter = /^Key([A-Z])$/.exec(code)?.[1] ?? /^Digit(\d)$/.exec(code)?.[1];
    if (letter) return letter.toLowerCase();
    const named = (code || key).toLowerCase();
    if (/^f(?:[1-9]|1\d|2[0-4])$/.test(named)) return named;
    return !code && /^[a-z\d]$/i.test(key) ? key.toLowerCase() : undefined;
}

/** "ctrl+alt+g", or nothing when the press isn't a combination a command can sit on. */
export function comboOf(press: KeyDown): string | undefined {
    const name = keyName(press);
    // AltGr types characters on many keyboards, and Windows reports it as Ctrl and Alt together
    if (!name || press.getModifierState?.("AltGraph")) return undefined;
    const held = [press.ctrlKey && "ctrl", press.altKey && "alt", press.shiftKey && "shift", press.metaKey && "meta"].filter(Boolean);
    // a letter by itself, or with only Shift, is typing
    if (!/^f\d/.test(name) && !press.ctrlKey && !press.altKey && !press.metaKey) return undefined;
    const combo = [...held, name].join("+");
    return TAKEN.has(combo) ? undefined : combo;
}

/** "Ctrl + Alt + G" */
export const comboLabel = (combo: string): string => combo.split("+").map(word => word[0].toUpperCase() + word.slice(1)).join(" + ");

/** Why a command can't sit on a key, or null. It has to be one of your own that works by itself. */
export function hotkeyProblem(line: string): string | null {
    const parsed = parseCommand(line);
    if (!parsed) return "That isn't a command. It starts with !, like !gag ball 10m or !macro bed.";
    if (!parsed.ok) return `${parsed.reason}.`;
    if (parsed.command.target) return "A hotkey runs your own commands, so it can't name somebody.";
    return null;
}

/** the ways out, which work whatever holds your hands */
export function isWayOut(line: string): boolean {
    const parsed = parseCommand(line);
    return !!parsed?.ok && (parsed.command.name === "safeword" || (parsed.command.name === "toy" && parsed.command.action === "stop"));
}

/** whatever was saved, made safe to use: known combinations with commands that still work */
export function readHotkeys(raw: unknown): Record<string, string> {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    return Object.fromEntries(Object.entries(raw as Record<string, unknown>)
        .filter((entry): entry is [string, string] => /^(?:(?:ctrl|alt|shift|meta)\+)*(?:[a-z\d]|f\d{1,2})$/.test(entry[0]) && !TAKEN.has(entry[0])
            && typeof entry[1] === "string" && entry[1].length <= 200 && !hotkeyProblem(entry[1]))
        .slice(0, HOTKEY_LIMIT));
}
