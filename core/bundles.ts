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

// ---- built-in starting points ----

export interface Preset { label: string; about: string; values: Bundle; }

/** Starting points that come with the plugin. They go on like any bundle: setting by setting, with the same checks. */
export const PRESETS: Record<string, Preset> = {
    "starter-wearer": {
        label: "New wearer",
        about: "A gentle start: a light gag, a live preview of what you write, the what's new card, a weekly report, and your look shared with your keyholders.",
        values: { intensity: 3, livePreview: true, showWhatsNew: true, weeklyReport: true, peerShare: "everything", peerAsk: true, updateCheck: true }
    },
    "starter-keyholder": {
        label: "Keyholder",
        about: "For holding keys: ask other plugins for their look, chime when a wearer needs you, and tell you about new versions.",
        values: { peerAsk: true, holderChime: true, updateCheck: true, showWhatsNew: true }
    },
    "quiet": {
        label: "Quiet",
        about: "No sounds, no speech bubbles and no activity line: for streaming or a shared screen.",
        values: { soundEffects: false, gearTyping: false, gagBubbles: false, showActivity: false }
    }
};

/** a bundle by its name: yours first, then the ones that come with the plugin */
export const bundleNamed = (saved: Record<string, Bundle> | undefined, name: string): Bundle | undefined =>
    saved && Object.hasOwn(saved, name) ? saved[name] : Object.hasOwn(PRESETS, name) ? PRESETS[name].values : undefined;

// ---- sharing a setup as a short code ----

export const CODE_PREFIX = "VB1.";
/** what is yours alone, so it never goes in a code: chats, servers and addresses, and the schedule that puts a bundle on by itself */
export const PRIVATE_KEYS: readonly string[] = ["excludedPlaces", "confinementChannels", "circleChannel", "toyDeviceUrl", "petNameServers", "modeSchedule", "ownerSafeword"];
const LONG_NUMBER = /\d{16,}/;
const CODE_LIMIT = 30_000;

/**
 * a bundle as it may be shared: without the private settings, without anything that looks like an account number, and
 * without what is still at its default (so a code is short, and puts on only what the sender really changed)
 */
export function shareable(bundle: Bundle, defaults: Record<string, unknown> = {}): Bundle {
    const out: Bundle = {};
    for (const [key, value] of Object.entries(bundle)) {
        if (PRIVATE_KEYS.includes(key) || (typeof value === "string" && LONG_NUMBER.test(value)) || defaults[key] === value) continue;
        out[key] = value;
    }
    return out;
}

const toUrl = (text: string) => {
    const bytes = new TextEncoder().encode(text);
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const fromUrl = (text: string) => {
    const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
    return new TextDecoder().decode(Uint8Array.from(binary, char => char.charCodeAt(0)));
};

/** A setup as one line of text a friend can paste in. */
export const encodeSetup = (name: string, bundle: Bundle, defaults: Record<string, unknown> = {}): string =>
    CODE_PREFIX + toUrl(JSON.stringify({ n: name, s: shareable(bundle, defaults) }));

/**
 * What a pasted code holds: its name and the settings that fit. Anything unknown, private or out of range is left out
 * (and counted); text that isn't a code at all gives nothing. It never changes a setting: putting it on is a separate step.
 */
export function decodeSetup(text: string): { name: string; bundle: Bundle; dropped: number; } | null {
    const code = text.trim().replace(/\s+/g, "");
    if (!code.startsWith(CODE_PREFIX) || code.length > CODE_LIMIT) return null;
    try {
        const parsed = JSON.parse(fromUrl(code.slice(CODE_PREFIX.length)));
        if (!parsed || typeof parsed !== "object" || !parsed.s || typeof parsed.s !== "object" || Array.isArray(parsed.s)) return null;
        const bundle: Bundle = {};
        let dropped = 0;
        for (const [key, value] of Object.entries(parsed.s as Record<string, unknown>)) {
            const spec = Object.hasOwn(OWN_SETTINGS, key) ? OWN_SETTINGS[key] : undefined;
            if (!spec || PRIVATE_KEYS.includes(key) || !fits(spec, value) || (typeof value === "string" && LONG_NUMBER.test(value))) dropped++;
            else bundle[key] = value as Bundle[string];
        }
        const name = typeof parsed.n === "string" && BUNDLE_NAME.test(parsed.n) ? parsed.n : "shared";
        return { name, bundle, dropped };
    } catch {
        return null;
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
