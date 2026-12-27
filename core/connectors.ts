/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// What each connector says to its service, and how it reads the answer. Pure: nothing here calls anything.
// Facts about each service were read from its own documentation on 2026-12-01 and 2026-12-02; the ones that couldn't be
// checked against a real account are marked in the README.

import type { AlertKind } from "./alerts";
import { anythingOn } from "./binding";
import { GagState } from "./types";

export interface Req { method: "GET" | "POST"; url: string; headers?: Record<string, string>; body?: string; }

const cut = (text: string, limit: number) => text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
const JSON_HEADERS = { "Content-Type": "application/json", Accept: "application/json" };
const asArray = (value: unknown): any[] => Array.isArray(value) ? value : [];

/** a time as milliseconds: services send seconds or milliseconds, as numbers or as text */
export function toMs(value: unknown): number | undefined {
    if (typeof value === "string") {
        const parsed = /^\d+(\.\d+)?$/.test(value.trim()) ? Number(value) : Date.parse(value);
        return toMs(Number.isFinite(parsed) ? parsed : undefined);
    }
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return undefined;
    return value < 1e11 ? Math.round(value * 1000) : Math.round(value);
}

// ---- ntfy: a push to your phone ----

export const NTFY_SERVER = "https://ntfy.sh";
/** long enough that nobody guesses it: anyone who knows a topic can read it */
export const ntfyTopicOk = (topic: string): boolean => /^[A-Za-z0-9_-]{8,64}$/.test(topic);

/** an alert as plain text: no formatting marks, nothing that pings */
export const ntfyText = (text: string): string => cut(text.replace(/\*\*|__|`/g, "").replace(/@(everyone|here)/g, "$1").trim(), 400);

export interface NtfyLevel { priority: number; tags: string[]; }

/** each kind of alert's own priority and icon: ntfy draws the tag as an emoji */
const NTFY_LEVELS: Record<AlertKind, [priority: number, tag: string]> = {
    dare: [4, "dart"], rude: [4, "anger"], dice: [3, "game_die"], toy: [2, "teddy_bear"], lock: [4, "lock"], other: [3, "bell"]
};

/** this kind's priority and icon, with your own priority from "dare=5, toy=1" when it is 1 to 5 */
export function ntfyLevel(kind: AlertKind, own: string | undefined, tasker = false): NtfyLevel {
    const [usual, tag] = NTFY_LEVELS[kind];
    const chosen = Number(new RegExp(`(?:^|[\\s,;])${kind}\\s*=\\s*(\\d+)`, "i").exec(own ?? "")?.[1]);
    // a tag of its own is what an automation on the phone can tell the kinds apart by
    return { priority: chosen >= 1 && chosen <= 5 ? chosen : usual, tags: tasker ? [tag, `voicebox-${kind}`] : [tag] };
}

/** Published as JSON to the server's root, so a title with an emoji in it survives (headers can't carry one). */
export function ntfyRequest(server: string | undefined, topic: string, title: string, message: string, level?: NtfyLevel): Req | null {
    if (!ntfyTopicOk(topic)) return null;
    const base = (server?.trim() || NTFY_SERVER).replace(/\/+$/, "");
    return {
        method: "POST", url: `${base}/`, headers: JSON_HEADERS,
        body: JSON.stringify({ topic, title: cut(title, 80), message: ntfyText(message) || "…", priority: 3, ...level })
    };
}

// ---- Telegram: your own bot writes to you ----

const BOT = /^\d{5,15}:[\w-]{30,60}$/;
export const telegramTokenOk = (token: string): boolean => BOT.test(token);
export const telegramChatOk = (chat: string): boolean => /^-?\d{3,20}$/.test(chat);

export const telegramSelfRequest = (token: string): Req | null =>
    telegramTokenOk(token) ? { method: "GET", url: `https://api.telegram.org/bot${token}/getMe`, headers: { Accept: "application/json" } } : null;
/** plain text, so nothing in it is read as markup */
export const telegramRequest = (token: string, chat: string, text: string): Req | null =>
    telegramTokenOk(token) && telegramChatOk(chat) ? {
        method: "POST", url: `https://api.telegram.org/bot${token}/sendMessage`, headers: JSON_HEADERS,
        body: JSON.stringify({ chat_id: chat, text: cut(ntfyText(text) || "…", 3500), disable_web_page_preview: true })
    } : null;

// ---- a webhook: the same alert, to an address of your own ----

export const webhookRequest = (url: string, kind: string, title: string, text: string, now: number): Req | null =>
    /^https?:\/\//i.test(url.trim()) ? {
        method: "POST", url: url.trim(), headers: JSON_HEADERS,
        body: JSON.stringify({ from: "voicebox", kind, title: cut(title, 80), text: cut(ntfyText(text), 3500), at: new Date(now).toISOString() })
    } : null;

// ---- EmlaLock: your session, read only ----

const EMLA_ID = /^[A-Za-z0-9]{1,64}$/;

/** The key travels in the address, which is how the service wants it; the call log never shows the address's query. */
export function emlaInfoRequest(userId: string, apiKey: string): Req | null {
    if (!EMLA_ID.test(userId) || !EMLA_ID.test(apiKey)) return null;
    return { method: "GET", url: `https://api.emlalock.com/info?${new URLSearchParams({ userid: userId, apikey: apiKey })}`, headers: { Accept: "application/json" } };
}

export interface EmlaSession { active: boolean; startedAt?: number; endsAt?: number; error?: string; }

export function parseEmla(json: any): EmlaSession {
    if (typeof json?.error === "string" && json.error) return { active: false, error: cut(json.error, 120) };
    const session = json?.chastitysession;
    if (!session || typeof session !== "object" || !session.chastitysessionid) return { active: false };
    const closed = toMs(session.closedate);
    return { active: !closed, startedAt: toMs(session.startdate), endsAt: toMs(session.enddate) };
}

// ---- Chaster: your lock ----

const CHASTER = "https://api.chaster.app";
const CHASTER_ID = /^[A-Za-z0-9_-]{6,64}$/;
/** the longest a single ask may add: a week */
export const CHASTER_MAX_SECONDS = 7 * 86_400;
const CHASTER_OVER = ["unlocked", "deleted", "archived", "expired", "cancelled", "canceled"];

const bearer = (token: string) => ({ Authorization: `Bearer ${token}`, Accept: "application/json" });
export const chasterTokenOk = (token: string): boolean => /^[\w.~+/=-]{16,4000}$/.test(token);

export function chasterLocksRequest(token: string): Req | null {
    return chasterTokenOk(token) ? { method: "GET", url: `${CHASTER}/locks?status=active`, headers: bearer(token) } : null;
}

export interface ChasterLock { id: string; frozen: boolean; endsAt?: number; title?: string; }

/** The lock you are in: the first one still going. Several are possible; the one ending last is the one that holds you. */
export function parseChasterLocks(json: any): ChasterLock | null {
    const list = asArray(json).length ? asArray(json) : asArray(json?.locks).length ? asArray(json.locks) : asArray(json?.results);
    const going = list.filter(lock => typeof lock?._id === "string" && CHASTER_ID.test(lock._id) && !CHASTER_OVER.includes(String(lock.status ?? "").toLowerCase()));
    const ends = (lock: any) => toMs(lock.endDate) ?? Infinity;
    const lock = going.sort((a, b) => ends(b) - ends(a))[0];
    return lock ? { id: lock._id, frozen: lock.isFrozen === true, endsAt: toMs(lock.endDate), title: typeof lock.title === "string" ? cut(lock.title, 60) : undefined } : null;
}

/** Adds time to a lock, in whole seconds. Only ever adds: a plain add is the one thing here that makes a lock longer. */
export function chasterAddTimeRequest(token: string, lockId: string, seconds: number): Req | null {
    if (!chasterTokenOk(token) || !CHASTER_ID.test(lockId) || !Number.isInteger(seconds) || seconds < 1 || seconds > CHASTER_MAX_SECONDS) return null;
    return { method: "POST", url: `${CHASTER}/locks/${lockId}/update-time`, headers: { ...bearer(token), ...JSON_HEADERS }, body: JSON.stringify({ duration: seconds }) };
}

export function chasterHistoryRequest(token: string, lockId: string): Req | null {
    if (!chasterTokenOk(token) || !CHASTER_ID.test(lockId)) return null;
    return { method: "POST", url: `${CHASTER}/locks/${lockId}/history`, headers: { ...bearer(token), ...JSON_HEADERS }, body: JSON.stringify({ limit: 20 }) };
}

export interface ChasterEvent { id: string; at: number; text: string; }

/** What happened on a lock, oldest first. Their words are Chaster's and other people's: they're shown to you only, never posted. */
export function parseChasterHistory(json: any): ChasterEvent[] {
    const list = asArray(json).length ? asArray(json) : asArray(json?.results);
    return list.flatMap((entry): ChasterEvent[] => {
        const at = toMs(entry?.createdAt);
        const id = typeof entry?._id === "string" ? entry._id : undefined;
        const title = typeof entry?.title === "string" ? entry.title : typeof entry?.type === "string" ? entry.type.replace(/_/g, " ") : "";
        if (!at || !id || !title) return [];
        const description = typeof entry.description === "string" && entry.description ? `: ${entry.description}` : "";
        return [{ id, at, text: cut(`${title}${description}`.replace(/\s+/g, " "), 160) }];
    }).sort((a, b) => a.at - b.at);
}

/**
 * How much tighter a gag gets for a Chaster lock: a step more while it is frozen, up to the top. Zero when no lock is going.
 */
export function chasterGagLevel(lock: ChasterLock | null | undefined, base: number, top: number): number {
    if (!lock) return 0;
    return Math.min(top, Math.max(1, base) + (lock.frozen ? 2 : 0));
}

// ---- Home Assistant: lights and a phone to tell ----

export const HA_LIGHT = /^light\.[a-z0-9_]{1,60}$/;
export const HA_NOTIFY = /^notify\.[a-z0-9_]{1,60}$/;
const HA_TOKEN = /^[\w.~+/=-]{20,4000}$/;
export const haTokenOk = (token: string): boolean => HA_TOKEN.test(token);

/** Your Home Assistant's address, as just the server: "http://homeassistant.local:8123". */
export function haBase(raw: string | undefined): string | null {
    try {
        const url = new URL((raw ?? "").trim());
        if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password) return null;
        return url.origin;
    } catch {
        return null;
    }
}

export const parseEntities = (text: string | undefined): string[] =>
    [...new Set((text ?? "").toLowerCase().split(/[\s,;]+/).filter(word => HA_LIGHT.test(word)))].slice(0, 6);

export const HA_SCENE = /^scene\.[a-z0-9_]{1,60}$/;

/** "locked=scene.red_room, free=scene.normal": a scene for each way you can be held, and nothing that isn't a scene */
export function parseScenes(text: string | undefined): Partial<Record<LightState, string>> {
    const found: Partial<Record<LightState, string>> = {};
    for (const part of (text ?? "").toLowerCase().split(/[,;\n]+/)) {
        const [look, scene] = part.split("=").map(piece => piece.trim());
        if ((["locked", "collared", "bound", "gagged", "free"] as string[]).includes(look) && HA_SCENE.test(scene ?? "")) found[look as LightState] = scene;
    }
    return found;
}

export function haSceneRequest(base: string, token: string, scene: string): Req | null {
    if (!haTokenOk(token) || !HA_SCENE.test(scene)) return null;
    return { method: "POST", url: `${base}/api/services/scene/turn_on`, headers: haAuth(token), body: JSON.stringify({ entity_id: scene }) };
}

const haAuth = (token: string) => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" });

/** the plain "is the token good" call: any valid token is answered */
export const haPingRequest = (base: string, token: string): Req => ({ method: "GET", url: `${base}/api/`, headers: haAuth(token) });
/** the log is for admins only, so a good token that can't read it belongs to someone who isn't one; only the status is looked at */
export const haAdminRequest = (base: string, token: string): Req => ({ method: "GET", url: `${base}/api/error_log`, headers: haAuth(token) });

export type HaAccess = "admin" | "not-admin" | "bad-token" | "unreachable";

export function haAccess(pingStatus: number, adminStatus: number): HaAccess {
    if (!pingStatus) return "unreachable";
    if (pingStatus === 401 || pingStatus === 403) return "bad-token";
    if (pingStatus < 200 || pingStatus >= 300) return "unreachable";
    if (adminStatus >= 200 && adminStatus < 300) return "admin";
    return adminStatus === 401 || adminStatus === 403 ? "not-admin" : "unreachable";
}

export type LightState = "locked" | "collared" | "bound" | "gagged" | "free";
export const LIGHT_COLOURS: Record<Exclude<LightState, "free">, [number, number, number]> = {
    locked: [255, 0, 0], collared: [170, 70, 255], bound: [255, 140, 0], gagged: [255, 200, 40]
};

/** What the lights show: the strongest thing you are in. */
export function lightState(state: GagState, now: number): LightState {
    if (state.lock) return "locked";
    if (state.collar) return "collared";
    if (anythingOn(state, now)) return "bound";
    return state.soft.length ? "gagged" : "free";
}

export function haLightRequest(base: string, token: string, entities: string[], action: "on" | "off" | "flash", colour?: [number, number, number]): Req | null {
    if (!haTokenOk(token) || !entities.length || !entities.every(entity => HA_LIGHT.test(entity))) return null;
    const service = action === "off" ? "turn_off" : "turn_on";
    const data: Record<string, unknown> = { entity_id: entities };
    if (action === "flash") data.flash = "short";
    else if (action === "on") Object.assign(data, { brightness: 200, ...colour ? { rgb_color: colour } : {} });
    return { method: "POST", url: `${base}/api/services/light/${service}`, headers: haAuth(token), body: JSON.stringify(data) };
}

export function haNotifyRequest(base: string, token: string, service: string, title: string, message: string): Req | null {
    if (!haTokenOk(token) || !HA_NOTIFY.test(service)) return null;
    return { method: "POST", url: `${base}/api/services/notify/${service.slice("notify.".length)}`, headers: haAuth(token), body: JSON.stringify({ title: cut(title, 80), message: ntfyText(message) || "…" }) };
}

// ---- OpenShock: a device of yours, only ever by three named actions ----
// Checked against stand-ins only: no real account was available, so the address and the body follow the service's public notes.

const OPENSHOCK = "https://api.openshock.app";
const OPENSHOCK_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const OPENSHOCK_TYPES = ["vibrate", "sound", "shock"] as const;
export type OpenShockType = typeof OPENSHOCK_TYPES[number];
const OPENSHOCK_NAME: Record<OpenShockType, string> = { vibrate: "Vibrate", sound: "Sound", shock: "Shock" };
/** the service itself takes 300 ms to 30 s for one action */
export const OPENSHOCK_MIN_MS = 300;
export const OPENSHOCK_MAX_MS = 30_000;

export const openshockTokenOk = (token: string): boolean => /^[\w-]{16,128}$/.test(token);
export const openshockShockerOk = (id: string): boolean => OPENSHOCK_UUID.test(id);

const openshockHeaders = (token: string) => ({ ...JSON_HEADERS, "Open-Shock-Token": token, "User-Agent": "Voicebox/1" });

/** Your own account, the safest call there is: a dry run that moves nothing. */
export function openshockSelfRequest(token: string): Req | null {
    return openshockTokenOk(token) ? { method: "GET", url: `${OPENSHOCK}/1/users/self`, headers: openshockHeaders(token) } : null;
}

/**
 * What one action may be, after your own limits: the strength never above yours, the time within yours and the service's,
 * and the shock only when you switched it on. A reason comes back instead when it may not go.
 */
export function openshockPlan(type: OpenShockType, own: { intensity: number; seconds: number; allowShock: boolean; }): { type: OpenShockType; intensity: number; durationMs: number; } | string {
    if (type === "shock" && !own.allowShock) return "The shock action isn't switched on in your addon settings.";
    const intensity = Math.min(100, Math.max(1, Math.round(Number(own.intensity) || 0)));
    if (!Number(own.intensity) || Number(own.intensity) < 1) return "Set a strength for OpenShock first.";
    const durationMs = Math.min(OPENSHOCK_MAX_MS, Math.max(OPENSHOCK_MIN_MS, Math.round((Number(own.seconds) || 1) * 1000)));
    return { type, intensity, durationMs };
}

export function openshockControlRequest(token: string, shocker: string, plan: { type: OpenShockType; intensity: number; durationMs: number; }): Req | null {
    if (!openshockTokenOk(token) || !openshockShockerOk(shocker) || !OPENSHOCK_TYPES.includes(plan.type)) return null;
    if (!Number.isInteger(plan.intensity) || plan.intensity < 1 || plan.intensity > 100) return null;
    if (!Number.isInteger(plan.durationMs) || plan.durationMs < OPENSHOCK_MIN_MS || plan.durationMs > OPENSHOCK_MAX_MS) return null;
    return {
        method: "POST", url: `${OPENSHOCK}/2/shockers/control`, headers: openshockHeaders(token),
        body: JSON.stringify({ shocks: [{ id: shocker, type: OPENSHOCK_NAME[plan.type], intensity: plan.intensity, duration: plan.durationMs, exclusive: true }], customName: "Voicebox" })
    };
}
