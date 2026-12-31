/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Addons: the part that calls outside services. Every call goes through call(), which keeps to each connector's pace,
// writes down what was called (never a key, never what was said), and leaves the address check to the main process.
// An addon that fails never stops anything else: it says so once and waits.

import { Logger } from "@utils/Logger";
import { PluginNative } from "@utils/types";

import {
    AddonTest, allowedUrl, CallEntry, callLines, chasterAllowance, ConnectorId, CONNECTORS, Guards, Intent, intentEnabled, isTailscale, logCall, mayCall, noteAnswer, noteCall, scrub, whereOf
} from "./core/addons";
import { ALERT_KINDS, alertKind } from "./core/alerts";
import {
    chasterAddTimeRequest, chasterGagLevel, chasterHistoryRequest, ChasterLock, chasterLocksRequest, emlaInfoRequest, EmlaSession, HaAccess, haAccess,
    haAdminRequest, haBase, haLightRequest, haNotifyRequest, haPingRequest, haSceneRequest, haTokenOk, LIGHT_COLOURS, LightState, lightState, ntfyLevel, ntfyRequest, ntfyTopicOk, openshockControlRequest, openshockPlan, openshockSelfRequest, OpenShockType, parseChasterHistory, parseChasterLocks, parseEmla, parseEntities, parseScenes,
    Req, telegramChatOk, telegramRequest, telegramSelfRequest, telegramTokenOk, webhookRequest
} from "./core/connectors";
import { effectiveRestraints } from "./core/events";
import { holderTag } from "./core/extras";
import { rel } from "./core/format";
import { MYSTERY } from "./core/gags";
import { oneLine } from "./core/help";
import { widgetLine } from "./core/life";
import { casualGags } from "./core/lock";
import { mqttAddress, MqttMessage, mqttTopicOk } from "./core/mqtt";
import { parsePatternMap, PatternName } from "./core/patterns";
import { formatDuration } from "./core/text";
import { GagState, HOUR, MAX_INTENSITY, MINUTE } from "./core/types";
import { defaultGag, saveTally, settings } from "./settings";
import { getState, setState, subscribe } from "./state";
import { playPattern, stopPattern } from "./toyDevice";

const logger = new Logger("Voicebox");

export interface Answer { status: number; text: string; retryAfter?: number; error?: string; }

async function nativeTransport(id: ConnectorId, req: Req, wantBody: boolean): Promise<Answer> {
    const native = (globalThis as any).VencordNative?.pluginHelpers?.Voicebox as PluginNative<typeof import("./native")> | undefined;
    if (!native?.addonRequest) return { status: 0, text: "", error: "not available here" };
    return native.addonRequest(id, req, wantBody);
}

/** whether Tailscale is connected on this PC, or nothing when it can't be looked at */
async function nativeTailscale(): Promise<boolean | undefined> {
    const native = (globalThis as any).VencordNative?.pluginHelpers?.Voicebox as PluginNative<typeof import("./native")> | undefined;
    try {
        return await native?.tailscaleUp?.();
    } catch {
        return undefined;
    }
}

export const addonHooks = {
    /** words for your own screen: a toast and a notification, and your second account when it asked for those */
    tell(_text: string) { },
    transport: nativeTransport as (id: ConnectorId, req: Req, wantBody: boolean) => Promise<Answer>,
    tailscale: nativeTailscale as () => Promise<boolean | undefined>,
    mqtt: ((...args) => nativeMqtt(...args)) as typeof nativeMqtt
};

// ---- what is known, kept in memory only ----

let guards: Guards = {};
let callLog: CallEntry[] = [];
const told = new Set<string>();
const lastRun = new Map<string, number>();
const inFlight = new Set<string>();

let chaster: { at: number; lock: ChasterLock | null; error?: string; } | undefined;
let emla: { at: number; session?: EmlaSession; error?: string; } | undefined;
let access: { at: number; value: HaAccess; } | undefined;
let lastLight: LightState | undefined;
/** how you were held when a scene was last chosen */
let lastScene: LightState | undefined;
let history: { lastAt: number; ready: boolean; } = { lastAt: 0, ready: false };
let unsubscribe: (() => void) | undefined;
let leasePausedUntil = 0;
let removingLease = false;

const POLL_MS = { chaster: MINUTE, history: 2 * MINUTE, emla: 5 * MINUTE, ha: 10 * MINUTE, tailscale: 20_000, status: MINUTE, mqtt: 15_000 };
/** Tailscale was seen off while Home Assistant couldn't be reached: worth another try when it comes back */
let tailscaleWasOff = false;
/** an admin check older than this no longer counts */
const ACCESS_FRESH_MS = 30 * MINUTE;
const LEASE_MS = 5 * MINUTE;

const secrets = () => [
    settings.store.addonNtfyTopic, settings.store.addonNtfyStatusTopic, settings.store.addonEmlaKey, settings.store.addonEmlaUser, settings.store.addonChasterToken, settings.store.addonHaToken, settings.store.webRemoteKey,
    settings.store.addonOpenShockToken, settings.store.addonOpenShockShocker,
    settings.store.addonTelegramToken, settings.store.addonTelegramChat, settings.store.addonWebhookUrl, settings.store.addonMqttPassword
];
const say = (text: string) => addonHooks.tell(scrub(text, secrets()));
/** a failure is told once until it works again, so a service that is down doesn't fill your screen */
function sayOnce(key: string, text: string) {
    if (told.has(key)) return;
    told.add(key);
    say(text);
}
const worked = (key: string) => told.delete(key);

const json = (text: string): any => {
    try {
        return JSON.parse(text);
    } catch {
        return undefined;
    }
};
const ok = (answer: Answer) => answer.status >= 200 && answer.status < 300;
const minutes = (value: unknown) => Math.max(0, Number(value) || 0) * MINUTE;

// ---- the one road out ----

/** One call, kept to the connector's pace and written down. Status 0 means it didn't get an answer. */
async function call(id: ConnectorId, req: Req | null, wantBody = true): Promise<Answer> {
    if (!req) return { status: 0, text: "", error: "not set up right" };
    const now = Date.now();
    const may = mayCall(guards, id, now);
    if (!may.ok) return { status: 0, text: "", error: `held back: ${may.why}` };
    guards = noteCall(guards, id, now);
    let answer: Answer;
    try {
        answer = await addonHooks.transport(id, req, wantBody);
    } catch {
        answer = { status: 0, text: "", error: "couldn't be reached" };
    }
    const done = Date.now();
    guards = noteAnswer(guards, id, done, answer.status, answer.retryAfter);
    const { host, what } = whereOf(req.url);
    // a webhook's path is often its key
    callLog = logCall(callLog, { at: now, id, host, what: id === "webhook" ? "" : what, status: answer.status, ok: ok(answer) });
    return answer;
}

const why = (answer: Answer) => answer.error ?? (answer.status === 401 || answer.status === 403 ? "the key or token was refused" : answer.status === 429 ? "asked too often" : `answered ${answer.status}`);

// ---- ntfy: pushes to your phone ----

/** whose command a push is about: the keyholder whose command ran in the last few seconds */
let lastHolder: { id: string; at: number; } | undefined;
export const noteHolder = (id: string) => { lastHolder = { id, at: Date.now() }; };

/** Sends one push, for an alert that was due. Never throws. */
export async function pushNtfy(text: string, title = "Voicebox"): Promise<boolean> {
    const { addonNtfy, addonNtfyServer, addonNtfyTopic } = settings.store;
    if (!addonNtfy) return false;
    // each kind of alert has its own priority and icon
    const level = ntfyLevel(alertKind(title, text), settings.store.addonNtfyPriority, settings.store.addonNtfyTasker);
    // that keyholder's own icon instead of the kind's
    const mine = lastHolder && Date.now() - lastHolder.at < 5000 ? holderTag(settings.store.addonNtfyHolderTags, lastHolder.id) : undefined;
    if (mine) level.tags[0] = mine;
    const answer = await call("ntfy", ntfyRequest(addonNtfyServer, addonNtfyTopic, title, text, level));
    if (ok(answer)) {
        worked("ntfy");
        return true;
    }
    sayOnce("ntfy", `ntfy: no push went out (${why(answer)}).`);
    return false;
}

/** Your alert through your own Telegram bot. */
export async function pushTelegram(text: string): Promise<boolean> {
    const { addonTelegram, addonTelegramToken, addonTelegramChat } = settings.store;
    if (!addonTelegram) return false;
    const answer = await call("telegram", telegramRequest(addonTelegramToken, addonTelegramChat, text));
    if (ok(answer)) return worked("telegram"), true;
    sayOnce("telegram", `Telegram: no message went out (${telegramWhy(answer)}).`);
    return false;
}

/** The same alert to an address of your own. */
export async function pushWebhook(text: string, title = "Voicebox"): Promise<boolean> {
    if (!settings.store.addonWebhook) return false;
    const answer = await call("webhook", webhookRequest(settings.store.addonWebhookUrl, alertKind(title, text), title, text, Date.now()), false);
    if (ok(answer)) return worked("webhook"), true;
    sayOnce("webhook", `Webhook: it didn't arrive (${why(answer)}).`);
    return false;
}

const telegramWhy = (answer: Answer): string => {
    const said = json(answer.text)?.description;
    return answer.status === 401 || answer.status === 404 ? "the bot's token was refused" : /chat not found/i.test(said) ? "that chat id isn't known: write to your bot once first"
        : /blocked/i.test(said) ? "you blocked the bot" : why(answer);
};

async function nativeMqtt(broker: string, login: { user?: string; password?: string; }, messages: MqttMessage[]): Promise<{ ok: boolean; error?: string; }> {
    const native = (globalThis as any).VencordNative?.pluginHelpers?.Voicebox as PluginNative<typeof import("./native")> | undefined;
    return await native?.mqttPublish?.(broker, login, messages) ?? { ok: false, error: "not available here" };
}

/** Publishes under your topic, kept to the same pace and written down like every other call. */
async function publish(messages: MqttMessage[]): Promise<{ ok: boolean; error?: string; }> {
    const { addonMqttUrl, addonMqttUser, addonMqttPassword, addonMqttTopic } = settings.store;
    const to = mqttAddress(addonMqttUrl);
    if (!to) return { ok: false, error: "the broker's address isn't right" };
    if (!mqttTopicOk(addonMqttTopic)) return { ok: false, error: "the topic isn't right" };
    const now = Date.now();
    const may = mayCall(guards, "mqtt", now);
    if (!may.ok) return { ok: false, error: `held back: ${may.why}` };
    guards = noteCall(guards, "mqtt", now);
    const done = await addonHooks.mqtt(addonMqttUrl, { user: addonMqttUser, password: addonMqttPassword }, messages.map(m => ({ ...m, topic: `${addonMqttTopic}/${m.topic}` })))
        .catch(() => ({ ok: false, error: "couldn't be reached" }));
    guards = noteAnswer(guards, "mqtt", Date.now(), done.ok ? 200 : 0);
    callLog = logCall(callLog, { at: now, id: "mqtt", host: to.host, what: `/${messages.map(m => m.topic).join("+")}`, status: done.ok ? 200 : 0, ok: done.ok });
    return done;
}

let lastMqtt = "";
/** How you are held, as a few plain facts for a smart home: never a word anybody wrote, nor who. */
async function publishStatus(now: number) {
    const state = getState();
    const worn = effectiveRestraints(state, now);
    const left = state.lock?.remainingMs;
    const status = JSON.stringify({
        gagged: !!state.lock || casualGags(state, now).length > 0, locked: !!state.lock, collared: !!state.collar,
        gear: Object.values(worn).filter(Boolean).length, strikes: state.lock?.strikes ?? 0,
        minutes_left: typeof left === "number" && !state.lock?.hiddenTimer ? Math.ceil(left / MINUTE) : null
    });
    if (status === lastMqtt) return;
    const done = await publish([{ topic: "status", payload: status, retain: true }]);
    if (done.ok) {
        lastMqtt = status;
        worked("mqtt");
    } else sayOnce("mqtt", `MQTT: the status didn't go (${done.error}).`);
}

/** Whether any of your own channels wants alerts, and sending one to each that does. */
export const pushesOn = (): boolean => settings.store.addonNtfy || settings.store.addonTelegram || settings.store.addonWebhook || settings.store.addonMqtt;
export function pushEverywhere(text: string, title = "Voicebox") {
    if (settings.store.addonNtfy) void pushNtfy(text, title);
    void pushTelegram(text);
    void pushWebhook(text, title);
    if (settings.store.addonMqtt) void publish([{ topic: "alert", payload: JSON.stringify({ kind: alertKind(title, text), at: new Date().toISOString() }) }]);
}

/** what the status topic last got, with its times left out so a ticking clock isn't news */
let lastStatus = { shape: "", at: 0 };
/** how stale the times on the widget may grow while nothing else changes */
const STATUS_AGAIN_MS = 30 * MINUTE;

/** Your one-line status to its own topic, quietly, for a widget on your phone. */
async function pushStatus(now: number) {
    const { addonNtfyServer, addonNtfyStatusTopic } = settings.store;
    const state = getState();
    // the widget has no chat of its own, so a casual gag anywhere counts
    const elsewhere = !state.lock && casualGags(state, now).length;
    const base = oneLine(state, { channelId: "0" }, now).replace(/^not gagged/, elsewhere ? "🤐 gagged in a chat" : "not gagged");
    const line = settings.store.addonNtfyWidget ? `${base} · ${widgetLine(state, now)}` : base;
    const shape = line.replace(/\d+[dhms]\b/g, "");
    if (shape === lastStatus.shape && (shape === line || now - lastStatus.at < STATUS_AGAIN_MS)) return;
    const answer = await call("ntfy", ntfyRequest(addonNtfyServer, addonNtfyStatusTopic, "Status", line, { priority: 1, tags: ["voicebox-status"] }));
    if (ok(answer)) lastStatus = { shape, at: now };
    else sayOnce("ntfystatus", `ntfy: the status line didn't go (${why(answer)}).`);
}

// ---- EmlaLock: your session ----

async function pollEmla(): Promise<string> {
    const { addonEmlaUser, addonEmlaKey } = settings.store;
    const answer = await call("emlalock", emlaInfoRequest(addonEmlaUser, addonEmlaKey));
    if (!ok(answer)) {
        emla = { at: Date.now(), error: why(answer) };
        sayOnce("emla", `EmlaLock: couldn't read your session (${emla.error}).`);
        return `EmlaLock: couldn't read your session (${emla.error}).`;
    }
    worked("emla");
    const session = parseEmla(json(answer.text));
    if (session.error) {
        emla = { at: Date.now(), error: session.error };
        return `EmlaLock: ${session.error}`;
    }
    const was = emla?.session?.active;
    emla = { at: Date.now(), session };
    if (was && !session.active) say("EmlaLock: your session is over.");
    return emlaLine();
}

const when = (at: number) => new Date(at).toLocaleString();

function emlaLine(): string {
    if (!emla) return "Not checked yet.";
    if (emla.error) return `Couldn't read it: ${emla.error}`;
    const { session } = emla;
    if (!session?.active) return "No session running.";
    return session.endsAt ? `A session is running, ending ${when(session.endsAt)}.` : "A session is running.";
}

// ---- Chaster: your lock ----

async function pollChaster(): Promise<string> {
    const answer = await call("chaster", chasterLocksRequest(settings.store.addonChasterToken));
    const now = Date.now();
    if (!ok(answer)) {
        chaster = { at: now, lock: chaster?.lock ?? null, error: why(answer) };
        sayOnce("chaster", `Chaster: couldn't read your lock (${chaster.error}).`);
        return `Chaster: couldn't read your lock (${chaster.error}).`;
    }
    worked("chaster");
    const lock = parseChasterLocks(json(answer.text));
    // the first look only learns where things stand; it never announces what was already so
    const looked = !!chaster && !chaster.error;
    const before = chaster?.lock;
    chaster = { at: now, lock };
    if (settings.store.addonChasterFeed && looked) {
        if (!before && lock) say("Chaster: a lock has started.");
        else if (before && !lock) say("Chaster: your lock has ended.");
        else if (before && lock && before.frozen !== lock.frozen) say(lock.frozen ? "Chaster: your lock is frozen." : "Chaster: your lock is not frozen any more.");
    }
    leaseGag(lock, now);
    return chasterLine();
}

function chasterLine(): string {
    if (!chaster) return "Not checked yet.";
    if (chaster.error) return `Couldn't read it: ${chaster.error}`;
    const { lock } = chaster;
    if (!lock) return "No lock running.";
    const name = lock.title ? `"${lock.title}" ` : "A lock ";
    if (!lock.frozen && lock.endsAt && lock.endsAt <= Date.now()) return `${name}has run out of time (${when(lock.endsAt)}): waiting to be unlocked.`;
    return `${name}is running${lock.frozen ? ", frozen" : ""}${lock.endsAt ? `, ending ${when(lock.endsAt)}` : ""}.`;
}

/** your Chaster lock's end for your status card: a time, never its title */
export function chasterStatus(): string | undefined {
    const lock = settings.store.addonChaster ? chaster?.lock : undefined;
    if (!lock) return undefined;
    if (lock.frozen) return "**Chaster** lock is frozen";
    if (!lock.endsAt) return "**Chaster** lock is running";
    // Chaster keeps a lock whose time has run out until you open it there
    return lock.endsAt > Date.now() ? `**Chaster** lock ends ${rel(lock.endsAt)}` : `**Chaster** time ran out ${rel(lock.endsAt)}, waiting to be unlocked`;
}

/** the address of Home Assistant is one that only works while Tailscale is connected */
const overTailscale = (): boolean => {
    const base = haBase(settings.store.addonHaUrl);
    return !!base && isTailscale(new URL(base).hostname);
};

/** what the panel says about Tailscale beside the Home Assistant test, for a Tailscale address only */
export async function tailscaleLine(): Promise<string | undefined> {
    if (!overTailscale()) return undefined;
    const up = await addonHooks.tailscale();
    return up === undefined ? "Tailscale: can't be looked at from here."
        : up ? "Tailscale: connected on this PC." : "Tailscale: not connected on this PC. Connect it, then test.";
}

/** Home Assistant couldn't be reached: once Tailscale comes back, it is tried again by itself */
async function watchTailscale() {
    const up = await addonHooks.tailscale();
    if (up === false) tailscaleWasOff = true;
    if (!up || !tailscaleWasOff) return;
    tailscaleWasOff = false;
    // the wait after the failures was for an address that couldn't answer then
    const { homeassistant: _, ...others } = guards;
    guards = others;
    await checkHa();
    if (haIsAdmin()) say("Home Assistant: back, now that Tailscale is connected.");
    showLights(Date.now());
}

/** What happened on the lock since last time: the first look only notes where things stand. */
async function pollHistory() {
    const lock = chaster?.lock;
    if (!lock) return;
    const answer = await call("chaster", chasterHistoryRequest(settings.store.addonChasterToken, lock.id));
    if (!ok(answer)) return;
    const events = parseChasterHistory(json(answer.text));
    const fresh = history.ready ? events.filter(event => event.at > history.lastAt) : [];
    history = { lastAt: Math.max(history.lastAt, ...events.map(event => event.at)), ready: true };
    fresh.slice(0, 3).forEach(event => say(`Chaster: ${event.text}`));
    if (fresh.length > 3) say(`Chaster: ${fresh.length - 3} more things happened on your lock.`);
}

/**
 * Adds time to your Chaster lock, within what you allowed: your cap for one ask and for a day. The day's tally
 * is only counted once Chaster has taken it. The answer says what happened, in words for your own screen.
 */
export async function addChasterTime(askedMs: number, reason: string): Promise<string> {
    const { addonChasterToken } = settings.store;
    const lock = chaster?.lock;
    if (!lock) return "Chaster: no lock is running, so no time was added.";
    const now = Date.now();
    const allowance = chasterAllowance(settings.store.addonTally ?? undefined, now, askedMs, minutes(settings.store.addonChasterMaxMinutes), minutes(settings.store.addonChasterDayMinutes));
    if (allowance.ms <= 0) return `Chaster: no time was added. ${allowance.why}`;
    // reserved before the call, in the same breath as it was worked out, so two asks at once can't both spend the same room
    saveTally(allowance.tally);
    const answer = await call("chaster", chasterAddTimeRequest(addonChasterToken, lock.id, Math.floor(allowance.ms / 1000)));
    if (!ok(answer)) {
        // given back: only what Chaster took counts
        const now = settings.store.addonTally;
        saveTally({ day: allowance.tally.day, chasterMs: Math.max(0, (now?.day === allowance.tally.day ? now.chasterMs : 0) - allowance.ms) });
        return `Chaster: time couldn't be added (${why(answer)}).`;
    }
    return `Chaster: ${formatDuration(allowance.ms)} was added to your lock${reason ? ` (${reason})` : ""}.`;
}

/** A gag that follows the lock: held on a short lease, so it ends by itself if nothing renews it. */
function leaseGag(lock: ChasterLock | null, now: number) {
    const state = getState();
    const mine = state.soft.find(gag => gag.leased === "chaster");
    // switched off means off, and a link that is resting after somebody took the gag away stays out of it
    if (!settings.store.addonChasterGag) {
        if (mine) dropLease();
        return;
    }
    if (now < leasePausedUntil) return;
    if (!lock) {
        if (mine) dropLease();
        return;
    }
    // a real lock's gag is stronger, and so is one somebody else put on
    if (state.lock || state.soft.some(gag => gag.leased !== "chaster" && gag.scope.kind === "everywhere")) return;
    const intensity = chasterGagLevel(lock, Number(settings.store.addonChasterGagLevel) || 1, MAX_INTENSITY);
    if (mine && mine.intensity === intensity && (mine.expiresAt ?? 0) - now > LEASE_MS / 2) return;
    // "mystery" is a way of choosing a gag, not one that can be worn
    const layer = defaultGag() === MYSTERY ? "muffled" : defaultGag();
    setState({ ...state, soft: [...state.soft.filter(gag => gag.leased !== "chaster"), { scope: { kind: "everywhere" }, layers: [layer], intensity, expiresAt: now + LEASE_MS, leased: "chaster" }] });
}

function dropLease() {
    removingLease = true;
    try {
        const state = getState();
        setState({ ...state, soft: state.soft.filter(gag => gag.leased !== "chaster") });
    } finally {
        removingLease = false;
    }
}

// ---- Home Assistant: lights and a phone to tell, for admins only ----

const haReady = () => {
    const { addonHaUrl, addonHaToken } = settings.store;
    const base = haBase(addonHaUrl);
    return base && haTokenOk(addonHaToken) ? { base, token: addonHaToken } : null;
};

/** Whether this token belongs to an admin of your Home Assistant, as last checked: anything else is no. */
export const haIsAdmin = (now = Date.now()): boolean => access?.value === "admin" && now - access.at < ACCESS_FRESH_MS;

export async function checkHa(): Promise<string> {
    const ready = haReady();
    if (!ready) {
        access = undefined;
        return "Home Assistant: the address or the token isn't set.";
    }
    const ping = await call("homeassistant", haPingRequest(ready.base, ready.token), false);
    const admin = ok(ping) ? await call("homeassistant", haAdminRequest(ready.base, ready.token), false) : { status: 0, text: "" };
    const value = haAccess(ping.status, admin.status);
    access = { at: Date.now(), value };
    if (value === "admin") {
        worked("ha");
        lastLight = undefined;
        return "Home Assistant: connected, and this token belongs to an admin.";
    }
    const line = {
        "not-admin": "Home Assistant: this token is not an admin's, so the lights and reminders stay off. Use a token from an admin account.",
        "bad-token": "Home Assistant: the token was refused.",
        unreachable: `Home Assistant: ${ping.error ?? "couldn't be reached"}.${isTailscale(new URL(ready.base).hostname) ? " That's a Tailscale address: is Tailscale connected on this PC?" : ""}`
    }[value];
    sayOnce("ha", line);
    return line;
}

function showLights(now: number) {
    const { addonHaLights, addonHaLightsOff, addonHaEntities } = settings.store;
    const ready = haReady();
    const entities = parseEntities(addonHaEntities);
    if (!addonHaLights || !ready || !entities.length || !haIsAdmin(now)) return;
    const look = lightState(getState(), now);
    if (look === lastLight) return;
    lastLight = look;
    if (look === "free" && !addonHaLightsOff) return;
    const request = look === "free" ? haLightRequest(ready.base, ready.token, entities, "off")
        : haLightRequest(ready.base, ready.token, entities, "on", LIGHT_COLOURS[look]);
    void call("homeassistant", request, false);
}

/** A scene you named for how you are held is switched on when that changes. Scenes only, and only for an admin's token. */
function showScenes(now: number) {
    const ready = haReady();
    if (!settings.store.addonHa || !ready || !haIsAdmin(now)) return;
    const look = lightState(getState(), now);
    if (look === lastScene) return;
    lastScene = look;
    const scene = parseScenes(settings.store.addonHaScenes)[look];
    const request = scene ? haSceneRequest(ready.base, ready.token, scene) : null;
    if (request) void call("homeassistant", request, false);
}

/** a phone told through Home Assistant: for alerts about dares, and only for an admin's token */
function remind(title: string, body: string) {
    const { addonHaRemind, addonHaNotify } = settings.store;
    const ready = haReady();
    if (!addonHaRemind || !ready || !haIsAdmin()) return;
    void call("homeassistant", haNotifyRequest(ready.base, ready.token, addonHaNotify, "Voicebox", `${title}: ${body}`), false);
}

// ---- what happens when something does ----

/** An alert came up: the device plays what you chose for it, and a dare is told to your phone. */
export function onAlert(title: string, body: string) {
    const kind = alertKind(title, body);
    const name = parsePatternMap(settings.store.addonPatterns, ALERT_KINDS)[kind];
    if (name) playPattern(name);
    if (kind === "dare") remind(title, body);
}

const strikesOf = (state: GagState) => (state.lock?.strikes ?? 0) + (state.conduct?.strikes ?? 0);

function onState(next: GagState, previous: GagState) {
    const now = Date.now();
    // somebody took the gag off (a safeword, !ungag, a release): the link rests for an hour
    if (!removingLease && previous.soft.some(gag => gag.leased === "chaster") && !next.soft.some(gag => gag.leased === "chaster")) leasePausedUntil = now + HOUR;
    showLights(now);
    showScenes(now);
    // every new strike adds what you chose, when you chose it
    const gained = strikesOf(next) - strikesOf(previous);
    if (settings.store.addonChasterTime && gained > 0 && next.lock?.id === previous.lock?.id && !!chaster?.lock) {
        const each = minutes(settings.store.addonChasterStrikeMinutes);
        void addChasterTime(each * gained, `${gained} strike${gained === 1 ? "" : "s"}`).then(say);
    }
}

// ---- OpenShock: three named actions, inside your own limits ----

/** One action on your device, if you switched it on, set it up, and it has rested since the last one. */
async function runOpenShock(type: OpenShockType, now: number): Promise<string> {
    const s = settings.store;
    if (!s.addonOpenShock) return "OpenShock isn't switched on.";
    const plan = openshockPlan(type, { intensity: s.addonOpenShockIntensity, seconds: s.addonOpenShockSeconds, allowShock: !!s.addonOpenShockShock });
    if (typeof plan === "string") return plan;
    const rest = Math.max(5, Number(s.addonOpenShockCooldown) || 30) * 1000;
    const wait = rest - (now - (lastRun.get("openshock") ?? 0));
    if (wait > 0) return `OpenShock is resting for ${Math.ceil(wait / 1000)} more seconds.`;
    const req = openshockControlRequest(s.addonOpenShockToken, s.addonOpenShockShocker, plan);
    if (!req) return "OpenShock isn't set up right: it needs its token and its device id.";
    lastRun.set("openshock", now);
    const answer = await call("openshock", req, false);
    return ok(answer) ? "Your OpenShock device did it." : `Your OpenShock device didn't (${why(answer)}).`;
}

// ---- what a keyholder may ask for ----

/** Does what a keyholder asked, if you allowed it. The answer is for your own screen. */
export async function runIntent(intent: Intent): Promise<string> {
    if (!intentEnabled(settings.store.addonIntents, intent)) return "That isn't allowed in your addon settings.";
    const now = Date.now();
    switch (intent.connector) {
        case "ntfy":
            return await pushNtfy("Your keyholder is asking for you.") ? "A push was sent to your phone." : "The push didn't go out.";
        case "ha": {
            const ready = haReady();
            const entities = parseEntities(settings.store.addonHaEntities);
            if (!settings.store.addonHa || !ready || !entities.length) return "Home Assistant isn't set up for lights.";
            if (!haIsAdmin(now)) return "Home Assistant: only an admin's token may do this, and this one isn't confirmed as one.";
            const look = lightState(getState(), now);
            const colour = look === "free" ? [255, 255, 255] as [number, number, number] : LIGHT_COLOURS[look];
            const answer = await call("homeassistant", haLightRequest(ready.base, ready.token, entities, intent.what as "flash" | "on" | "off", intent.what === "on" ? colour : undefined), false);
            return ok(answer) ? "Your lights did it." : `Your lights didn't (${why(answer)}).`;
        }
        case "chaster": {
            if (!settings.store.addonChaster) return "Chaster isn't switched on.";
            return addChasterTime(intent.durationMs ?? 0, "a keyholder asked");
        }
        case "openshock": return runOpenShock(intent.what as OpenShockType, now);
        case "toy": {
            const reason = playPattern(intent.what as PatternName);
            return reason ? `The device didn't play it: ${reason}` : "Your device is playing it.";
        }
    }
}

// ---- looking and testing, for the panel and !addon test ----

const LABELS: Record<ConnectorId, string> = { ntfy: "ntfy", telegram: "Telegram", webhook: "Webhook", mqtt: "MQTT", emlalock: "EmlaLock", chaster: "Chaster", homeassistant: "Home Assistant", openshock: "OpenShock" };
/** the key each addon's one-time failure notice is kept under */
const TOLD: Record<ConnectorId, string> = { ntfy: "ntfy", telegram: "telegram", webhook: "webhook", mqtt: "mqtt", emlalock: "emla", chaster: "chaster", homeassistant: "ha", openshock: "openshock" };

/** A dry run: the safest call the service has, and what it saw. Works before an addon is switched on. */
export async function testAddon(id: ConnectorId): Promise<string> {
    switch (id) {
        case "ntfy": {
            const { addonNtfyServer, addonNtfyTopic } = settings.store;
            const answer = await call("ntfy", ntfyRequest(addonNtfyServer, addonNtfyTopic, "Voicebox", "Test: if this reaches your phone, pushes work."));
            return ok(answer) ? "ntfy: a test push was sent." : `ntfy: the test push didn't go (${why(answer)}).`;
        }
        case "telegram": {
            const { addonTelegramToken, addonTelegramChat } = settings.store;
            const self = await call("telegram", telegramSelfRequest(addonTelegramToken));
            if (!ok(self)) return `Telegram: the bot didn't answer (${telegramWhy(self)}).`;
            const answer = await call("telegram", telegramRequest(addonTelegramToken, addonTelegramChat, "Test from Voicebox: if you read this, it works."));
            return ok(answer) ? "Telegram: a test message was sent." : `Telegram: the bot is there, but no message went out (${telegramWhy(answer)}).`;
        }
        case "webhook": {
            const answer = await call("webhook", webhookRequest(settings.store.addonWebhookUrl, "test", "Voicebox", "Test from Voicebox.", Date.now()), false);
            return ok(answer) ? `Webhook: your address took it (${answer.status}).` : `Webhook: it didn't arrive (${why(answer)}).`;
        }
        case "mqtt": {
            const done = await publish([{ topic: "test", payload: "hello from voicebox" }]);
            return done.ok ? `MQTT: published to ${settings.store.addonMqttTopic}/test.` : `MQTT: it didn't go (${done.error}).`;
        }
        case "emlalock": return pollEmla();
        case "chaster": return pollChaster();
        case "homeassistant": return checkHa();
        case "openshock": {
            const answer = await call("openshock", openshockSelfRequest(settings.store.addonOpenShockToken));
            return ok(answer) ? "OpenShock: your account answered. Nothing was moved." : `OpenShock: the check didn't work (${why(answer)}).`;
        }
    }
}

/** What has to be there before a test can work, each with whether it is: the first that isn't is what to mend. */
export function addonSteps(id: ConnectorId): [what: string, ok: boolean][] {
    const s = settings.store;
    switch (id) {
        case "ntfy": return [["a topic is saved", !!s.addonNtfyTopic], ["the topic is long enough, with only letters, digits, - and _", ntfyTopicOk(s.addonNtfyTopic)]];
        case "telegram": return [["a bot token is saved", !!s.addonTelegramToken], ["it looks like a bot token (digits, a colon, letters)", telegramTokenOk(s.addonTelegramToken)], ["a chat id is saved, in digits", telegramChatOk(s.addonTelegramChat)]];
        case "webhook": return [["an address is saved", !!s.addonWebhookUrl], ["it is https, or on your own network", !!allowedUrl("webhook", s.addonWebhookUrl)]];
        case "mqtt": return [["a broker is saved", !!s.addonMqttUrl], ["its address is mqtts://…, or mqtt://… on your own network", !!mqttAddress(s.addonMqttUrl)], ["the topic is plain words with slashes", mqttTopicOk(s.addonMqttTopic)]];
        case "emlalock": return [["a user id is saved", !!s.addonEmlaUser], ["an API key is saved", !!s.addonEmlaKey]];
        case "chaster": return [["a developer token is saved", !!s.addonChasterToken]];
        case "homeassistant": return [["an address is saved", !!s.addonHaUrl], ["it is https, or on your own network", !!haBase(s.addonHaUrl)], ["a long-lived token is saved", haTokenOk(s.addonHaToken)]];
        case "openshock": return [["a token is saved", !!s.addonOpenShockToken], ["a device id is saved", !!s.addonOpenShockShocker]];
    }
}

/** The test, with exactly where it stops: a missing piece is named before anything is called. */
export async function diagnoseAddon(id: ConnectorId): Promise<string[]> {
    const steps = addonSteps(id);
    const stuck = steps.findIndex(([, fine]) => !fine);
    if (stuck >= 0) return [...steps.slice(0, stuck).map(([what]) => `✔ ${what}`), `✖ Not yet: ${steps[stuck][0]}`];
    return [...steps.map(([what]) => `✔ ${what}`), await testAddon(id)];
}

/** Whatever the panel shows about one addon. */
export function addonLine(id: ConnectorId): string {
    switch (id) {
        case "ntfy": return settings.store.addonNtfyTopic ? "A topic is set." : "No topic yet.";
        case "telegram": return settings.store.addonTelegramToken && settings.store.addonTelegramChat ? "A bot and a chat are set." : "A bot token and a chat id are needed.";
        case "webhook": return settings.store.addonWebhookUrl ? "An address is set." : "No address yet.";
        case "mqtt": return settings.store.addonMqttUrl ? `A broker is set; everything goes under ${settings.store.addonMqttTopic}/.` : "No broker yet.";
        case "emlalock": return emlaLine();
        case "chaster": return chasterLine();
        case "openshock": return settings.store.addonOpenShockToken && settings.store.addonOpenShockShocker ? "A token and a device are set." : "A token and a device id are needed.";
        case "homeassistant": return !access ? "Not checked yet." : { admin: "Connected as an admin.", "not-admin": "Connected, but not as an admin: lights and reminders are off.", "bad-token": "The token was refused.", unreachable: "Couldn't be reached." }[access.value];
    }
}

/** One row for each add-on, for the Health tab: whether it is on, and what it last had to say. No keys or addresses. */
export function addonHealth(now = Date.now()): { name: string; on: boolean; ok: boolean; line: string; }[] {
    const s = settings.store;
    const known: Record<ConnectorId, [on: boolean, set: boolean]> = {
        ntfy: [s.addonNtfy, !!s.addonNtfyTopic],
        telegram: [s.addonTelegram, !!s.addonTelegramToken && !!s.addonTelegramChat],
        webhook: [s.addonWebhook, !!s.addonWebhookUrl],
        mqtt: [s.addonMqtt, !!s.addonMqttUrl],
        emlalock: [s.addonEmla, !!s.addonEmlaUser && !!s.addonEmlaKey],
        chaster: [s.addonChaster, !!s.addonChasterToken],
        homeassistant: [s.addonHa, access?.value === "admin"],
        openshock: [s.addonOpenShock, !!s.addonOpenShockToken && !!s.addonOpenShockShocker]
    };
    return (Object.keys(known) as ConnectorId[]).map(id => {
        const [on, set] = known[id];
        const may = mayCall(guards, id, now);
        return { name: LABELS[id], on, ok: on && set && may.ok, line: !on ? "Off." : may.ok ? addonLine(id) : guardLine(id, now) };
    });
}

export const haAccessNow = (): HaAccess | undefined => access?.value;
export const recentCalls = (now = Date.now()): string[] => callLines(callLog, now);
export const guardLine = (id: ConnectorId, now = Date.now()): string => {
    const may = mayCall(guards, id, now);
    return may.ok ? `${LABELS[id]}: ready, up to ${CONNECTORS[id].perMinute} calls a minute.` : `${LABELS[id]}: ${may.why}, for ${Math.ceil(may.waitMs / 1000)}s.`;
};

/** Takes an addon's keys away and forgets what was learned from it. */
export function forgetAddon(id: ConnectorId) {
    const s = settings.store;
    if (id === "ntfy") Object.assign(s, { addonNtfy: false, addonNtfyTopic: "", addonNtfyServer: "https://ntfy.sh", addonNtfyStatus: false, addonNtfyStatusTopic: "" });
    if (id === "telegram") Object.assign(s, { addonTelegram: false, addonTelegramToken: "", addonTelegramChat: "" });
    if (id === "webhook") Object.assign(s, { addonWebhook: false, addonWebhookUrl: "" });
    if (id === "mqtt") {
        Object.assign(s, { addonMqtt: false, addonMqttUrl: "", addonMqttUser: "", addonMqttPassword: "", addonMqttTopic: "voicebox" });
        lastMqtt = "";
    }
    if (id === "emlalock") Object.assign(s, { addonEmla: false, addonEmlaUser: "", addonEmlaKey: "" });
    if (id === "chaster") {
        Object.assign(s, { addonChaster: false, addonChasterGag: false, addonChasterFeed: false, addonChasterTime: false, addonChasterToken: "" });
        chaster = undefined;
        history = { lastAt: 0, ready: false };
        if (getState().soft.some(gag => gag.leased === "chaster")) dropLease();
    }
    if (id === "homeassistant") {
        Object.assign(s, { addonHa: false, addonHaLights: false, addonHaRemind: false, addonHaUrl: "", addonHaToken: "", addonHaEntities: "", addonHaNotify: "" });
        access = undefined;
        lastLight = undefined;
    }
    if (id === "openshock") {
        Object.assign(s, { addonOpenShock: false, addonOpenShockShock: false, addonOpenShockToken: "", addonOpenShockShocker: "" });
        lastRun.delete("openshock");
    }
    if (id === "emlalock") emla = undefined;
    delete guards[id];
    told.delete(TOLD[id]);
}

/** Some address or key changed: what was learned from the old ones no longer counts. */
export function addonChanged(id: ConnectorId) {
    if (id === "homeassistant") {
        access = undefined;
        lastLight = undefined;
        lastRun.delete("ha");
    }
    if (id === "chaster") lastRun.delete("chaster");
    if (id === "emlalock") lastRun.delete("emla");
    if (id === "mqtt") lastMqtt = "";
    delete guards[id];
    told.clear();
}

// ---- keeping time ----

function due(key: keyof typeof POLL_MS, now: number, task: () => Promise<unknown>) {
    if (inFlight.has(key) || now - (lastRun.get(key) ?? 0) < POLL_MS[key]) return;
    lastRun.set(key, now);
    inFlight.add(key);
    void task().catch(error => logger.warn("An addon failed", error)).finally(() => inFlight.delete(key));
}

/** Called on the plugin's beat: each addon looks at its own clock. */
export function tickAddons(now = Date.now()) {
    const s = settings.store;
    if (s.addonNtfy && s.addonNtfyStatus && s.addonNtfyStatusTopic) due("status", now, () => pushStatus(Date.now()));
    if (s.addonMqtt && s.addonMqttUrl) due("mqtt", now, () => publishStatus(Date.now()));
    if (s.addonChaster && s.addonChasterToken) {
        due("chaster", now, pollChaster);
        if (s.addonChasterFeed) due("history", now, pollHistory);
    }
    if (s.addonEmla && s.addonEmlaKey) due("emla", now, pollEmla);
    if (s.addonHa && s.addonHaToken) {
        // checked again every ten minutes; the lights only change when what they show does
        due("ha", now, async () => { await checkHa(); showLights(Date.now()); });
        showLights(now);
        if (access?.value === "unreachable" && overTailscale()) due("tailscale", now, watchTailscale);
    }
}

export function startAddons() {
    unsubscribe = subscribe(onState);
    // how you are held now is where it starts: only a change after it chooses a scene
    lastScene = lightState(getState(), Date.now());
}

export function stopAddons() {
    unsubscribe?.();
    unsubscribe = undefined;
    stopPattern();
    guards = {};
    callLog = [];
    told.clear();
    lastRun.clear();
    inFlight.clear();
    chaster = emla = access = lastLight = lastScene = undefined;
    lastStatus = { shape: "", at: 0 };
    lastMqtt = "";
    tailscaleWasOff = false;
    history = { lastAt: 0, ready: false };
    leasePausedUntil = 0;
    removingLease = false;
}

export type { AddonTest };
