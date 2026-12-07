/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// A real toy, through Intiface Central on this computer. It speaks whichever Buttplug protocol version the server does
// (3 first, then 4, 2 and 1). BETA: never tried on real hardware. Only an address on this computer, only vibration,
// never above your strength cap or past your longest run. Anything that could leave it running errs on the side of stopping.

import { handshake, nextVersion, ping, readToy, readToys, requestDevices, serverVersion, startScanning, stopAll, Toy, Version, VERSIONS, vibrate, Wire } from "./core/buttplug";
import { mayPlay, PATTERN_MAX_MS, patternLength, patternLevel, PatternName, PATTERNS, Step } from "./core/patterns";
import { RunningToy, TOY_STRENGTH } from "./core/types";
import { settings } from "./settings";

const LOCAL = /^ws:\/\/(?:127\.0\.0\.1|localhost)(?::\d{1,5})?\/?$/i;
const OPEN = 1;
/** how long to leave it before trying to connect again */
const RETRY_MS = 10_000;
/** commands go out no closer together than this */
const GAP_MS = 100;
/** this much quiet counts as a rest */
const REST_MS = 60_000;
const TEST_MS = 1500;
/** a pattern's own beat */
const PATTERN_BEAT_MS = 100;

/** The address, if it points at this computer. */
export const localAddress = (typed: string): string | null => LOCAL.test(typed.trim()) ? typed.trim() : null;

export const deviceHooks = {
    tell(_text: string) { },
    /** whether toys are held still just now (a shared screen) */
    blocked(): boolean { return false; }
};

export interface Driving { toy: RunningToy; level: number; }

let socket: WebSocket | undefined;
let ready = false;
let problem = "";
let nextId = 1;
let pinger: ReturnType<typeof setInterval> | undefined;
let testTimer: ReturnType<typeof setTimeout> | undefined;
let toys = new Map<number, Toy>();
/** what was last sent, from 0 to 1 */
let sentLevel = 0;
let sentAt = 0;
/** toys started before this don't move it: a restart, a lost connection, a rest it needed */
let since = Date.now();
let runStart: number | undefined;
let quietSince: number | undefined;
let triedAt = -Infinity;
/** the address last tried: a new one is tried, or switched to, at once */
let triedUrl = "";
/** the latest moment it was driven at */
let clock = 0;
/** the protocol version being tried, the one the server agreed to, and the last one that worked */
let asked: Version = VERSIONS[0];
let version: Version = VERSIONS[0];
let goodVersion: Version | undefined;
let opened = false;
let lastPlaying: Driving[] = [];
let pattern: { steps: Step[]; from: number; } | undefined;
let patternTimer: ReturnType<typeof setInterval> | undefined;
const patternsAt: number[] = [];

const percent = () => Math.min(100, Math.max(5, Number(settings.store.toyDeviceStrength) || 5));
const longestMs = () => Math.max(1, Number(settings.store.toyDeviceMinutes) || 1) * 60_000;
const ids = () => nextId++;

function post(...wires: Wire[]) {
    if (socket?.readyState === OPEN) for (const wire of wires) socket.send(JSON.stringify([wire]));
}

/** Stops every device. forced: say so even when nothing of ours should be running. */
function halt(forced = false) {
    clearTimeout(testTimer);
    if (sentLevel > 0 || forced) post(stopAll(version, ids()));
    sentLevel = 0;
}

function move(level: number, now: number) {
    if (level === sentLevel) return;
    if (level === 0) return halt();
    if (now - sentAt < GAP_MS) return;
    for (const [index, toy] of toys) post(...vibrate(version, index, toy, level, ids));
    sentLevel = level;
    sentAt = now;
}

function forget() {
    clearInterval(pinger);
    clearTimeout(testTimer);
    endPattern();
    socket = undefined;
    ready = false;
    opened = false;
    patternsAt.length = 0;
    toys.clear();
    sentLevel = 0;
    sentAt = 0;
    runStart = quietSince = undefined;
}

function endPattern() {
    clearInterval(patternTimer);
    patternTimer = undefined;
    pattern = undefined;
}

/**
 * The version to try when this one wasn't taken. One that worked before and no longer does means the server was
 * changed, so the whole list is tried again from the top.
 */
function fallback(): Version | null {
    if (goodVersion !== undefined) {
        const was = goodVersion;
        goodVersion = undefined;
        if (asked === was) return VERSIONS[0] === asked ? VERSIONS[1] : VERSIONS[0];
    }
    return nextVersion(asked);
}

/** a server that wouldn't take this version: the next one, at once, on a new connection */
function tryOlder() {
    const next = fallback();
    const closing = socket;
    forget();
    closing?.close();
    if (next) connect(Date.now(), next);
    else problem = "Intiface didn't accept any protocol version Voicebox speaks (3, 4, 2, 1).";
}

function hear(type: string, body: any) {
    if (type === "ServerInfo") {
        ready = true;
        problem = "";
        version = serverVersion(body) ?? asked;
        goodVersion = version;
        // nothing left over from before keeps running
        halt(true);
        post(requestDevices(ids()), startScanning(ids()));
        if (body.MaxPingTime > 0) pinger = setInterval(() => post(ping(ids())), Math.max(100, body.MaxPingTime / 2));
    } else if (type === "Error" && !ready) tryOlder();
    else if (type === "DeviceList") {
        // version 4 sends the whole list on every change; the older ones answer a request with the list as it is
        const list = readToys(version, body);
        if (version >= 4) toys = list; else list.forEach((toy, index) => toys.set(index, toy));
        sentLevel = 0;
    } else if (type === "DeviceAdded") {
        const toy = readToy(version, body);
        if (toy) toys.set(body.DeviceIndex, toy);
        // so the newcomer is told how strong things are now
        sentLevel = 0;
    } else if (type === "DeviceRemoved") toys.delete(body.DeviceIndex);
    else if (type === "Error") problem = String(body.ErrorMessage ?? "Intiface reported an error.");
}

function connect(now: number, tryVersion?: Version) {
    const typed = settings.store.toyDeviceUrl;
    if (socket && typed !== triedUrl) stopDevice(now);
    if (socket || (!tryVersion && typed === triedUrl && now - triedAt < RETRY_MS)) return;
    // another address may be another server, with other versions
    if (typed !== triedUrl) goodVersion = undefined;
    triedAt = now;
    triedUrl = typed;
    const url = localAddress(typed);
    if (!url) {
        problem = "The address has to be on this computer, like ws://127.0.0.1:12345.";
        return;
    }
    asked = tryVersion ?? goodVersion ?? VERSIONS[0];
    version = asked;
    try {
        const opening = new WebSocket(url);
        socket = opening;
        opening.onopen = () => {
            if (socket !== opening) return;
            opened = true;
            post(handshake(asked, ids()));
        };
        opening.onmessage = event => {
            if (socket !== opening) return;
            try {
                for (const message of JSON.parse(String(event.data)))
                    for (const [type, body] of Object.entries(message)) hear(type, body);
            } catch {
                problem = "Intiface sent something that couldn't be read.";
            }
        };
        opening.onerror = () => {
            if (socket === opening) problem = "Intiface Central didn't answer. Is its server started?";
        };
        opening.onclose = () => {
            if (socket !== opening) return;
            // dropped before it answered the handshake: it likely doesn't speak this version
            const unanswered = opened && !ready;
            forget();
            // what was running doesn't start up again by itself
            since = Math.max(Date.now(), clock);
            if (unanswered) {
                const next = fallback();
                if (next) connect(Date.now(), next);
            }
        };
    } catch {
        problem = "The connection couldn't be opened.";
        forget();
    }
}

/** Stops everything and lets go of the connection. */
export function stopDevice(now = Date.now()) {
    const closing = socket;
    if (closing) {
        halt(true);
        forget();
        closing.close();
    }
    endPattern();
    since = Math.max(now, clock);
    triedAt = -Infinity;
}

/** Connects while it's switched on, and lets go once it's switched off. */
export function keepDevice(now = Date.now()) {
    if (!settings.store.toyDevice) {
        if (socket) stopDevice(now);
    } else connect(now);
}

/** What is playing right now, nothing at all while toys hold still. */
export function driveDevice(playing: Driving[], now = Date.now()) {
    clock = Math.max(clock, now);
    lastPlaying = playing;
    if (!settings.store.toyDevice) return stopDevice(now);
    if (!socket) {
        if (playing.length) connect(now);
        return;
    }
    if (!ready) return;

    const strongest = Math.max(0, ...playing.filter(p => p.toy.from > since).map(p => p.level));
    const toyShare = Math.min(TOY_STRENGTH.max, strongest) / TOY_STRENGTH.max;
    // a pattern is a share of the same cap, and only while nothing holds toys still
    if (pattern && now - pattern.from >= patternLength(pattern.steps)) endPattern();
    const patternShare = pattern && !deviceHooks.blocked() ? patternLevel(pattern.steps, now - pattern.from) : 0;
    const level = Math.round(Math.max(toyShare, patternShare) * percent()) / 100;
    if (level > 0) {
        if (quietSince !== undefined && now - quietSince >= REST_MS) runStart = undefined;
        quietSince = undefined;
        runStart ??= now;
        if (now - runStart >= longestMs()) {
            since = now;
            runStart = undefined;
            endPattern();
            halt(true);
            return deviceHooks.tell("The device has run its longest. It stays still until the next toy.");
        }
    } else if (runStart !== undefined) quietSince ??= now;
    move(level, now);
}

/** Plays a pattern on the device. Says why not when it can't; an empty answer means it started. */
export function playPattern(name: PatternName, now = Date.now()): string {
    if (!settings.store.toyDevice) return "The device is off.";
    if (!ready || !toys.size) return "The device isn't connected.";
    if (deviceHooks.blocked()) return "Toys are held still just now.";
    if (!mayPlay(patternsAt, now)) return "Too soon after the last pattern.";
    const steps = PATTERNS[name];
    if (!steps || patternLength(steps) > PATTERN_MAX_MS) return "That pattern isn't known.";
    patternsAt.push(now);
    patternsAt.splice(0, Math.max(0, patternsAt.length - 12));
    pattern = { steps, from: now };
    clearInterval(patternTimer);
    patternTimer = setInterval(() => driveDevice(lastPlaying, Date.now()), PATTERN_BEAT_MS);
    driveDevice(lastPlaying, now);
    return "";
}

/** Ends a pattern at once, and the device with it unless a toy is running. */
export function stopPattern() {
    if (!pattern) return;
    endPattern();
    if (socket && ready) driveDevice(lastPlaying, Date.now());
}

/** Your own button: a short, gentle try. */
export function testDevice(): string {
    if (!settings.store.toyDevice) return "Switch the device on first.";
    triedAt = -Infinity;
    connect(Date.now());
    if (!ready || !toys.size) return deviceStatus();
    sentAt = 0;
    move(Math.round(percent() / 2) / 100, Date.now());
    testTimer = setTimeout(() => halt(true), TEST_MS);
    return "Testing for a second and a half.";
}

/** The protocol version in use, when connected. */
export const deviceVersion = (): Version | null => ready ? version : null;

export function deviceStatus(): string {
    if (!settings.store.toyDevice) return "Off.";
    if (!ready) return problem ? `Not connected. ${problem}` : "Not connected yet.";
    return toys.size ? `Connected: ${[...toys.values()].map(d => d.name).join(", ")}. Protocol ${version}.` : `Connected to Intiface (protocol ${version}). No toy found yet.`;
}
