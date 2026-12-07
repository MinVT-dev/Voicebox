/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Bundles: your own settings saved under a name ("weekday", "weekend") and put back with one word, by hand or by the day.
// Pure. What a bundle may change is checked again, setting by setting, when it is put back.

import { OWN_SETTINGS, SettingSpec } from "./ownSettings";

export type Bundle = Record<string, boolean | number | string>;
export const BUNDLE_LIMIT = 8;
export const BUNDLE_NAME = /^[\p{L}\p{N}_-]{1,20}$/u;

/** a copy of your own settings as they are now, nothing else */
export function snapshot(read: (key: string) => unknown): Bundle {
    const bundle: Bundle = {};
    for (const key of Object.keys(OWN_SETTINGS)) {
        const value = read(key);
        if (typeof value === "boolean" || typeof value === "number" || typeof value === "string") bundle[key] = value;
    }
    return bundle;
}

/** whether a saved value still fits what its setting takes; a hand-edited one is left out */
export function fits(spec: SettingSpec, value: unknown): boolean {
    switch (spec.kind) {
        case "switch": return typeof value === "boolean";
        case "number": return typeof value === "number" && Number.isFinite(value) && value >= spec.min && (spec.max === undefined || value <= spec.max);
        case "choice": return typeof value === "string" && spec.options.includes(value);
        case "words": return typeof value === "string" && value.length <= 2000;
    }
}

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/** "mon-fri", "sat", "sat+sun" as the days of the week they mean (0 is Sunday) */
function dayList(text: string): number[] {
    const days = new Set<number>();
    for (const part of text.toLowerCase().split("+")) {
        const [from, to = from] = part.trim().split("-").map(word => DAYS.indexOf(word.trim().slice(0, 3)));
        if (from < 0 || to < 0) continue;
        for (let day = from; ; day = (day + 1) % 7) {
            days.add(day);
            if (day === to) break;
        }
    }
    return [...days];
}

/** "weekday=mon-fri, weekend=sat-sun": which bundle belongs to which days */
export function parseModeSchedule(text: string | undefined): { name: string; days: number[]; }[] {
    return (text ?? "").split(/[,;\n]+/).flatMap(part => {
        const [name, days] = part.split("=").map(word => word.trim());
        const list = days ? dayList(days) : [];
        return name && BUNDLE_NAME.test(name) && list.length ? [{ name: name.toLowerCase(), days: list }] : [];
    });
}

/** the bundle that belongs to this day, if any: the first that names it */
export const bundleForDay = (text: string | undefined, date: Date): string | undefined =>
    parseModeSchedule(text).find(entry => entry.days.includes(date.getDay()))?.name;
