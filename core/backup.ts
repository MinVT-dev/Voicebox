/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// A backup of the wearer's setup: settings, keyholders, presets and templates. Never the lock or
// anything being worn, so restoring one can't undo what is on.

import { BUNDLE_LIMIT, BUNDLE_NAME, fits } from "./bundles";
import { readHotkeys } from "./hotkeys";
import { OWN_SETTINGS, SettingValue } from "./ownSettings";
import { readPacks } from "./packs";
import { cleanNickname } from "./stats";
import { DEFAULT_PERMISSIONS, PERMISSION_NAMES, Permissions } from "./types";

const OBJECTS = ["keyholders", "presets", "lockTemplates", "wearers", "modes", "nicknames", "hotkeys", "stylePacks"] as const;

export interface Backup {
    version: 1;
    at: number;
    data: Record<string, unknown>;
}

/** source: the settings as plain data */
export function makeBackup(source: Record<string, unknown>, now: number): Backup {
    const keys = [...Object.keys(OWN_SETTINGS), ...OBJECTS].filter(key => source[key] !== undefined);
    return { version: 1, at: now, data: JSON.parse(JSON.stringify(Object.fromEntries(keys.map(key => [key, source[key]])))) };
}

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);

function checked(key: string, value: unknown): SettingValue | undefined {
    const spec = OWN_SETTINGS[key];
    if (spec.kind === "switch") return typeof value === "boolean" ? value : undefined;
    if (spec.kind === "number")
        return typeof value === "number" && Number.isFinite(value)
            ? Math.min(spec.max ?? Number.MAX_SAFE_INTEGER, Math.max(spec.min, Math.round(value))) : undefined;
    if (typeof value !== "string") return undefined;
    return spec.kind === "words" || spec.options.includes(value) ? value : undefined;
}

/** What a backup may put back: only known names holding sensible values. Null when it isn't a backup. */
export function readBackup(backup: unknown): Record<string, unknown> | null {
    if (!isRecord(backup) || backup.version !== 1 || !isRecord(backup.data)) return null;
    const { data } = backup;
    const result: Record<string, unknown> = {};

    for (const key of Object.keys(OWN_SETTINGS)) {
        const value = checked(key, data[key]);
        if (value !== undefined) result[key] = value;
    }
    if (isRecord(data.keyholders)) {
        result.keyholders = Object.fromEntries(Object.entries(data.keyholders)
            .filter(([id, perms]) => /^\d+$/.test(id) && isRecord(perms))
            // a permission added since the backup keeps its default
            .map(([id, perms]) => [id, Object.fromEntries(PERMISSION_NAMES.map(name =>
                [name, typeof (perms as Permissions)[name] === "boolean" ? (perms as Permissions)[name] : DEFAULT_PERMISSIONS[name]]))]));
    }
    for (const key of ["presets", "lockTemplates", "wearers"] as const) {
        if (isRecord(data[key])) result[key] = data[key];
    }
    // bundles keep only names and values that still fit their setting; nicknames only ids and plain names
    if (isRecord(data.modes)) {
        result.modes = Object.fromEntries(Object.entries(data.modes)
            .filter(([name, values]) => BUNDLE_NAME.test(name) && isRecord(values))
            .slice(0, BUNDLE_LIMIT)
            .map(([name, values]) => [name, Object.fromEntries(Object.entries(values as Record<string, unknown>)
                .filter(([key, value]) => key in OWN_SETTINGS && fits(OWN_SETTINGS[key], value)))]));
    }
    // both are read the way they are when they are added, so nothing gets in here that couldn't there
    if (isRecord(data.hotkeys)) result.hotkeys = readHotkeys(data.hotkeys);
    if (Array.isArray(data.stylePacks)) result.stylePacks = readPacks(data.stylePacks);
    if (isRecord(data.nicknames)) {
        result.nicknames = Object.fromEntries(Object.entries(data.nicknames)
            .filter(([id, name]) => /^\d+$/.test(id) && typeof name === "string" && cleanNickname(name))
            .map(([id, name]) => [id, cleanNickname(name as string)]));
    }
    return result;
}
