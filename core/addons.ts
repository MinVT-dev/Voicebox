/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The addon framework, all of it pure: which hosts a connector may reach, how often, what is written down about each
// call (never a secret, never a body), and what a keyholder may ask for. The runtime in addons.ts does the calling.

import { dayKey } from "./alerts";
import { isPattern, PATTERN_NAMES } from "./patterns";

export const CONNECTOR_IDS = ["ntfy", "telegram", "webhook", "mqtt", "emlalock", "chaster", "homeassistant", "openshock"] as const;
export type ConnectorId = typeof CONNECTOR_IDS[number];

export const CONNECTORS: Record<ConnectorId, { label: string; perMinute: number; }> = {
    ntfy: { label: "ntfy push", perMinute: 6 },
    telegram: { label: "Telegram", perMinute: 10 },
    webhook: { label: "Webhook", perMinute: 20 },
    mqtt: { label: "MQTT", perMinute: 30 },
    emlalock: { label: "EmlaLock", perMinute: 4 },
    chaster: { label: "Chaster", perMinute: 20 },
    homeassistant: { label: "Home Assistant", perMinute: 30 },
    openshock: { label: "OpenShock", perMinute: 4 }
};

// ---- where a connector may reach ----

/** a Tailscale address or name: reachable only while Tailscale is connected */
export function isTailscale(host: string): boolean {
    const name = host.toLowerCase();
    const ip = /^100\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(name);
    return name.endsWith(".ts.net") || (!!ip && Number(ip[1]) >= 64 && Number(ip[1]) <= 127);
}

/** a host that is on this computer or this network: a name with no dot, .local, loopback and the private ranges */
export function isPrivateHost(host: string): boolean {
    const name = host.toLowerCase().replace(/^\[|\]$/g, "");
    // .ts.net is a Tailscale name: its traffic is already encrypted end to end
    if (name === "localhost" || name === "::1" || name.endsWith(".local") || name.endsWith(".lan") || name.endsWith(".home.arpa") || name.endsWith(".ts.net")) return true;
    if (!name.includes(".") && !name.includes(":")) return true;
    const ip = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(name);
    if (!ip) return /^f[cd][0-9a-f]{2}:/.test(name) || name.startsWith("fe80:");
    const [a, b] = [Number(ip[1]), Number(ip[2])];
    return a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254)
        // Tailscale's own range, 100.64.0.0 to 100.127.255.255
        || (a === 100 && b >= 64 && b <= 127);
}

/** the only Home Assistant endpoints used: the check, the admin check, two light services and a notify service */
const HA_PATH = /^\/api\/(?:|error_log|services\/light\/turn_(?:on|off)|services\/scene\/turn_on|services\/notify\/[a-z0-9_]{1,60})$/;

/**
 * The address, if this connector may call it. The fixed services have one host and nothing else; the ones you run
 * yourself take any host over https, or a host of your own network over plain http. Never a login in the address.
 */
export function allowedUrl(id: ConnectorId, raw: string): URL | null {
    let url: URL;
    try {
        url = new URL(raw);
    } catch {
        return null;
    }
    if (url.username || url.password || (url.protocol !== "https:" && url.protocol !== "http:")) return null;
    const secure = url.protocol === "https:";
    switch (id) {
        case "chaster": return secure && url.hostname === "api.chaster.app" && !url.port ? url : null;
        case "emlalock": return secure && url.hostname === "api.emlalock.com" && !url.port && url.pathname === "/info" ? url : null;
        // your own bot, and only its check of itself and its messages
        case "telegram": return secure && url.hostname === "api.telegram.org" && !url.port && /^\/bot\d{5,15}:[\w-]{30,60}\/(?:getMe|sendMessage)$/.test(url.pathname) ? url : null;
        // whatever address you typed yourself
        case "webhook": return secure || isPrivateHost(url.hostname) ? url : null;
        // spoken to over its own kind of connection, never by a web request
        case "mqtt": return null;
        // your own servers: the address is the one you typed (nothing in a chat can change it), but only the few endpoints used are reachable
        case "ntfy": return (secure || isPrivateHost(url.hostname)) && url.pathname === "/" ? url : null;
        case "homeassistant": return (secure || isPrivateHost(url.hostname)) && HA_PATH.test(url.pathname) ? url : null;
        // OpenShock: its one host, the control call and the check of your own account, nothing else
        case "openshock": return secure && url.hostname === "api.openshock.app" && !url.port && /^\/(?:1\/users\/self|2\/shockers\/control)$/.test(url.pathname) ? url : null;
    }
}

// ---- how often ----

export interface Guard { at: number[]; blockedUntil: number; failures: number; }
export type Guards = Partial<Record<ConnectorId, Guard>>;

const BACKOFF_START_MS = 30_000;
const BACKOFF_MAX_MS = 15 * 60_000;
const MINUTE_MS = 60_000;

/** Whether a call may go now: not while a refusal is being waited out, and not above its share a minute. */
export function mayCall(guards: Guards, id: ConnectorId, now: number): { ok: true; } | { ok: false; waitMs: number; why: string; } {
    const guard = guards[id];
    if (!guard) return { ok: true };
    if (now < guard.blockedUntil) return { ok: false, waitMs: guard.blockedUntil - now, why: "waiting after a refusal" };
    const recent = guard.at.filter(at => now - at < MINUTE_MS);
    if (recent.length >= CONNECTORS[id].perMinute) return { ok: false, waitMs: Math.max(0, recent[0] + MINUTE_MS - now), why: "too many calls this minute" };
    return { ok: true };
}

export function noteCall(guards: Guards, id: ConnectorId, now: number): Guards {
    const guard = guards[id] ?? { at: [], blockedUntil: 0, failures: 0 };
    return { ...guards, [id]: { ...guard, at: [...guard.at.filter(at => now - at < MINUTE_MS), now] } };
}

/** What an answer means for the next calls: "too many requests" is waited out as long as it asked, other trouble backs off. */
export function noteAnswer(guards: Guards, id: ConnectorId, now: number, status: number, retryAfterSeconds?: number): Guards {
    const guard = guards[id] ?? { at: [], blockedUntil: 0, failures: 0 };
    if (status >= 200 && status < 300) return { ...guards, [id]: { ...guard, failures: 0, blockedUntil: 0 } };
    // a plain refusal of what was asked (a wrong id, no permission) is not the connector being unwell
    if (status >= 400 && status < 500 && status !== 429 && status !== 408) return guards;
    const failures = guard.failures + 1;
    const own = BACKOFF_START_MS * 2 ** (failures - 1);
    const wait = Math.min(BACKOFF_MAX_MS, Math.max(own, status === 429 && retryAfterSeconds ? retryAfterSeconds * 1000 : 0));
    return { ...guards, [id]: { ...guard, failures, blockedUntil: now + wait } };
}

// ---- what is written down ----

export interface CallEntry { at: number; id: ConnectorId; host: string; what: string; status: number; ok: boolean; }
export const CALL_LOG_LIMIT = 40;

/** The host and path of an address, and never its query: some services take their key there. */
export function whereOf(raw: string): { host: string; what: string; } {
    try {
        const url = new URL(raw);
        // a bot's key is part of its address
        if (url.hostname === "api.telegram.org") return { host: url.hostname, what: `/…${url.pathname.slice(url.pathname.lastIndexOf("/"))}` };
        return { host: url.hostname, what: url.pathname.length > 40 ? `${url.pathname.slice(0, 39)}…` : url.pathname };
    } catch {
        return { host: "?", what: "?" };
    }
}

export const logCall = (log: CallEntry[] | undefined, entry: CallEntry): CallEntry[] => [...log ?? [], entry].slice(-CALL_LOG_LIMIT);

const ago = (at: number, now: number) => {
    const seconds = Math.max(0, Math.round((now - at) / 1000));
    return seconds < 90 ? `${seconds}s ago` : seconds < 5400 ? `${Math.round(seconds / 60)}m ago` : `${Math.round(seconds / 3600)}h ago`;
};

export const callLines = (log: CallEntry[] | undefined, now: number): string[] =>
    (log ?? []).slice().reverse().map(e => `${ago(e.at, now)} · ${CONNECTORS[e.id].label} · ${e.host}${e.what} · ${e.status || "no answer"}`);

// ---- secrets ----

/** a secret as the panel shows it: the last four characters only */
export const maskSecret = (secret: string | undefined): string => !secret ? "not set" : secret.length <= 8 ? "set" : `set (…${secret.slice(-4)})`;

/** text with every secret taken out, for a message that might name one */
export function scrub(text: string, secrets: (string | undefined)[]): string {
    return secrets.filter((s): s is string => !!s && s.length >= 4).reduce((out, secret) => out.split(secret).join("…"), text);
}

// ---- what a keyholder may ask for ----

/** A named thing a keyholder may ask an addon to do. Nothing else gets through, and each is allowed by you first. */
export interface Intent { connector: "ntfy" | "ha" | "chaster" | "toy" | "openshock"; what: string; durationMs?: number; }

export const INTENT_KEYS = ["ntfy.ping", "ha.flash", "ha.on", "ha.off", "chaster.addtime", "toy", "openshock.vibrate", "openshock.sound", "openshock.shock"] as const;
export const INTENT_LABELS: Record<typeof INTENT_KEYS[number], string> = {
    "ntfy.ping": "send a ping to my phone", "ha.flash": "flash my lights", "ha.on": "turn my status lights on", "ha.off": "turn my status lights off",
    "chaster.addtime": "add time to my Chaster lock", toy: "play a pattern on my device",
    "openshock.vibrate": "vibrate my OpenShock device", "openshock.sound": "sound my OpenShock device", "openshock.shock": "shock with my OpenShock device"
};

/** your own dry run of one addon: "!addon test chaster" */
export interface AddonTest { test: ConnectorId; }

const TEST_NAMES: Record<string, ConnectorId> = { ntfy: "ntfy", telegram: "telegram", webhook: "webhook", mqtt: "mqtt", emla: "emlalock", emlalock: "emlalock", chaster: "chaster", ha: "homeassistant", homeassistant: "homeassistant", openshock: "openshock" };

/** "ntfy ping", "ha flash", "chaster addtime 10m", "toy pulse", and your own "test chaster" */
export function parseIntent(words: string[], parseDuration: (word: string) => number | null): Intent | AddonTest | string {
    const [connector, what, extra, ...more] = words.map(word => word.toLowerCase());
    if (more.length) return "That has too many parts.";
    if (connector === "test") return what && !extra && TEST_NAMES[what] ? { test: TEST_NAMES[what] } : "!addon test needs ntfy, telegram, webhook, mqtt, emlalock, chaster, homeassistant or openshock.";
    if (connector === "ntfy" && what === "ping" && !extra) return { connector, what };
    if (connector === "ha" && (what === "flash" || what === "on" || what === "off") && !extra) return { connector, what };
    if (connector === "chaster" && what === "addtime") {
        const durationMs = extra ? parseDuration(extra) : null;
        return durationMs && durationMs > 0 ? { connector, what, durationMs } : "!addon chaster addtime needs a time, like 10m.";
    }
    if (connector === "toy" && what && isPattern(what) && !extra) return { connector, what };
    if (connector === "openshock" && (what === "vibrate" || what === "sound" || what === "shock") && !extra) return { connector, what };
    return `!addon takes: ntfy ping, ha flash|on|off, chaster addtime <time>, toy ${PATTERN_NAMES.join("|")}, or openshock vibrate|sound|shock.`;
}

export const intentKey = (intent: Intent): typeof INTENT_KEYS[number] =>
    intent.connector === "toy" ? "toy" : `${intent.connector}.${intent.what}` as typeof INTENT_KEYS[number];

/** whether you allowed this one, by a list like "ntfy.ping, toy" */
export const intentEnabled = (list: string | undefined, intent: Intent): boolean =>
    (list ?? "").toLowerCase().split(/[\s,]+/).includes(intentKey(intent));

export const enabledIntents = (list: string | undefined): string[] =>
    INTENT_KEYS.filter(key => (list ?? "").toLowerCase().split(/[\s,]+/).includes(key));

/** the keyholder permission an intent needs: toys for the device, adjusting for the rest */
export const intentPermission = (intent: Intent): "toys" | "adjust" => intent.connector === "toy" || intent.connector === "openshock" ? "toys" : "adjust";

// ---- your own list of APIs worth looking at ----

/** a note about a service you like or want, for planning only: nothing is ever called from it */
export interface ApiNote { name: string; link?: string; about?: string; }
export const API_NOTE_LIMIT = 20;

export function putApiNote(list: ApiNote[], name: string, link: string, about: string): { list: ApiNote[]; reason?: string; } {
    const clean = name.trim().replace(/\s+/g, " ");
    if (!/^[\p{L}\p{N} '’._+&-]{1,40}$/u.test(clean)) return { list, reason: "Give it a name of up to 40 letters." };
    let url: string | undefined;
    if (link.trim()) {
        try {
            const parsed = new URL(link.trim());
            if (parsed.protocol !== "https:" || parsed.username || parsed.password || link.trim().length > 200) throw new Error("no");
            url = parsed.href;
        } catch {
            return { list, reason: "The link has to start with https:// and be a real address." };
        }
    }
    const note = about.trim().replace(/\s+/g, " ").slice(0, 200);
    const others = list.filter(old => old.name.toLowerCase() !== clean.toLowerCase());
    if (others.length >= API_NOTE_LIMIT) return { list, reason: `There's room for ${API_NOTE_LIMIT} notes: remove one first.` };
    return { list: [...others, { name: clean, ...url ? { link: url } : {}, ...note ? { about: note } : {} }] };
}

export const dropApiNote = (list: ApiNote[], name: string): ApiNote[] => list.filter(note => note.name !== name);

/** whatever was saved, made safe to read */
export const readApiNotes = (raw: unknown): ApiNote[] =>
    (Array.isArray(raw) ? raw : []).reduce<ApiNote[]>((list, item) =>
        item && typeof item === "object" ? putApiNote(list, String(item.name ?? ""), String(item.link ?? ""), String(item.about ?? "")).list : list, []);

// ---- real time on a real lock ----

export interface Tally { day: number; chasterMs: number; }

/**
 * How much time may be added to your Chaster lock now: at most your per-ask cap, and at most what is left of the day's.
 * Zero for the day means nothing at all. The tally comes back with what was used.
 */
export function chasterAllowance(tally: Tally | undefined, now: number, askedMs: number, perAskMs: number, perDayMs: number): { ms: number; tally: Tally; why?: string; } {
    const today = dayKey(now);
    const used = tally?.day === today ? tally.chasterMs : 0;
    const base: Tally = { day: today, chasterMs: used };
    if (perDayMs <= 0 || perAskMs <= 0) return { ms: 0, tally: base, why: "Adding time through addons is set to nothing." };
    if (askedMs <= 0) return { ms: 0, tally: base, why: "No time was asked for." };
    const ms = Math.min(askedMs, perAskMs, perDayMs - used);
    if (ms <= 0) return { ms: 0, tally: base, why: "The day's limit for added time is used up." };
    return { ms, tally: { day: today, chasterMs: used + ms } };
}
