/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The effects on your own screen: dust to wipe away, a visor that fogs as you type, chains that make scrolling heavy, and
// ears that ring after earmuffs. Clicks and keys go through everything drawn here.

import { SelectedChannelStore } from "@webpack/common";

import { effectiveRestraints } from "./core/events";
import { fxOn, live, timeOf } from "./core/fx";
import { setTyping } from "./core/fxAct";
import { dustShare, fogAfterKey, fogAfterRest, HURRY_MS, scrollShare, stepWait } from "./core/fxLook";
import { GagState, Restraints } from "./core/types";
import { light } from "./settings";
import { playSound } from "./sound";
import { getState } from "./state";

/** how often a layer that changes is looked at */
const STEP_MS = 1000;
/** in light mode it is looked at half as often */
const stepMs = () => light() ? 2 * STEP_MS : STEP_MS;
/** typing speed is counted over this long */
const PACE_MS = 4000;
const WIPE = 60;

/** what the restraints side lends this one */
export const fxHooks = { excluded: (_channelId: string | null | undefined): boolean => false, resync: () => { } };

let running = false;
let beat: ReturnType<typeof setInterval> | undefined;

// ---- dust ----

let dust: HTMLCanvasElement | undefined;
let dusted = 0;
/** the plain layer of light mode, which one touch thins all over instead of wiping a spot */
let flatDust: HTMLElement | undefined;
let thinnedAt = 0;
const THIN_MS = 400;
const THIN_SHARE = 0.92;
let settledFrom = 0;

function clearDust() {
    dust?.remove();
    flatDust?.remove();
    dust = flatDust = undefined;
    dusted = settledFrom = 0;
}

/** Lays on what has gathered since the last look. Wiped places start clean and gather it anew. */
function layDust(state: GagState, now: number, hide: boolean) {
    if (!fxOn(state, "dust", now)) return clearDust();
    settledFrom ||= now;
    const wanted = dustShare(state, now - settledFrom, now);
    if (light()) {
        dust?.remove();
        dust = undefined;
        if (!flatDust) {
            flatDust = document.createElement("div");
            flatDust.className = "vc-voicebox-dust vc-voicebox-dust-flat";
            document.body.appendChild(flatDust);
        }
        flatDust.style.opacity = hide ? "0" : wanted.toFixed(2);
        return;
    }
    flatDust?.remove();
    flatDust = undefined;
    if (!dust) {
        dust = document.createElement("canvas");
        dust.className = "vc-voicebox-dust";
        dust.width = globalThis.innerWidth;
        dust.height = globalThis.innerHeight;
        document.body.appendChild(dust);
    }
    dust.style.display = hide ? "none" : "";
    const more = Math.max(wanted - dusted, wanted > 0 ? 0.0015 : 0);
    const paint = dust.getContext("2d");
    if (!paint || more <= 0) return;
    dusted = Math.max(dusted, wanted);
    // it never gets thicker than its strength allows, however long a place is left
    paint.globalCompositeOperation = "source-over";
    paint.fillStyle = `rgb(168 155 136 / ${more})`;
    paint.fillRect(0, 0, dust.width, dust.height);
    paint.fillStyle = `rgb(222 212 196 / ${Math.min(0.5, 0.1 + wanted)})`;
    for (let i = 0; i < Math.ceil(more * 400); i++) paint.fillRect(Math.random() * dust.width, Math.random() * dust.height, 1.6, 1.6);
}

/** The mouse wipes: how much of the dust under it goes. */
function wipe(event: MouseEvent) {
    const at = Date.now();
    if (flatDust && at - thinnedAt >= THIN_MS) {
        thinnedAt = at;
        // some of what has gathered goes: the rest is as old as it was
        settledFrom = at - (at - settledFrom) * THIN_SHARE;
    }
    const paint = dust?.getContext("2d");
    if (!dust || !paint) return;
    const x = event.clientX * dust.width / Math.max(1, globalThis.innerWidth), y = event.clientY * dust.height / Math.max(1, globalThis.innerHeight);
    paint.globalCompositeOperation = "destination-out";
    paint.fillStyle = "rgb(0 0 0 / 60%)";
    paint.beginPath();
    paint.arc(x, y, WIPE, 0, Math.PI * 2);
    paint.fill();
    // what gathers next starts from now
    settledFrom = Date.now();
    dusted = 0;
}

// ---- fog, and how fast you type ----

let fog: HTMLElement | undefined;
let fogged = 0;
let typedAt = 0;
let keys: number[] = [];

function drawFog(hide: boolean) {
    if (fogged <= 0 || hide) {
        fog?.remove();
        fog = undefined;
        return;
    }
    if (!fog) {
        fog = document.createElement("div");
        fog.className = "vc-voicebox-fog";
        document.body.appendChild(fog);
    }
    fog.style.opacity = fogged.toFixed(2);
}

function typed(event: KeyboardEvent) {
    if (event.key.length !== 1 || event.ctrlKey || event.metaKey || !(event.target as Element | null)?.closest?.('[role="textbox"], textarea')) return;
    const now = Date.now();
    const state = getState();
    if (fxOn(state, "typing", now)) {
        keys.push(now);
        pace(now);
    }
    if (!fxOn(state, "fog", now) || fxHooks.excluded(SelectedChannelStore.getChannelId())) return;
    typedAt = now;
    fogged = fogAfterKey(fogged, state, now);
    drawFog(false);
    // it has to be looked at again, or it would never clear
    beat ??= setInterval(step, stepMs());
}

/** Keeps the typing speed up to date, and what goes by it when it changes. */
function pace(now: number) {
    keys = keys.filter(at => now - at < PACE_MS);
    const before = live.typing;
    // two letters say nothing about a speed
    setTyping(keys.length < 3 ? 0 : keys.length * 1000 / Math.max(1000, now - keys[0]));
    if (live.typing !== before) fxHooks.resync();
}

// ---- chains and slow steps ----

const scrolls = (element: Element) => element.scrollHeight > element.clientHeight + 1 && /auto|scroll|overlay/.test(getComputedStyle(element).overflowY);

/** Under chains a turn of the wheel gets you less far. */
function drag(event: WheelEvent) {
    if (event.ctrlKey || !event.deltaY) return;
    const now = Date.now();
    const state = getState();
    if (!fxOn(state, "chains", now) || fxHooks.excluded(SelectedChannelStore.getChannelId())) return;
    const share = scrollShare(state, effectiveRestraints(state, now), now);
    if (share >= 1) return;
    let element = event.target as Element | null;
    while (element && !scrolls(element)) element = element.parentElement;
    if (!element) return;
    event.preventDefault();
    // a wheel can count in lines instead of pixels
    element.scrollTop += event.deltaY * (event.deltaMode === 1 ? 40 : 1) * share;
}

let weighed = false;
function weigh(on: boolean) {
    if (on === weighed) return;
    weighed = on;
    if (on) document.addEventListener("wheel", drag, { capture: true, passive: false });
    else document.removeEventListener("wheel", drag, true);
}

let quick = 0;
let movedAt = -Infinity;
/** You moved to another chat: how long it takes to appear, longer for each one in a hurry. */
export function stepTo(state: GagState, now: number): number {
    quick = now - movedAt < HURRY_MS ? quick + 1 : 0;
    movedAt = now;
    return stepWait(state, quick, now);
}

// ---- ears ----

let covered = false;
let rang: { at: number; ms: number; } | undefined;

/** How far the sound is back after earmuffs, out of 1; nothing while no ears ring. */
export function ringing(state: GagState, worn: Restraints, now: number): number | undefined {
    const on = fxOn(state, "ringing", now);
    const muffs = worn.earmuffs || worn.muffled;
    if (muffs || !on) rang = undefined;
    else if (covered) {
        rang = { at: now, ms: timeOf("ringing", on) };
        playSound("ringing");
    }
    covered = muffs;
    if (rang && now - rang.at >= rang.ms) rang = undefined;
    return rang && (now - rang.at) / rang.ms;
}

// ---- together ----

/** Draws what is on, and keeps looking only while something changes by itself. */
export function drawFx(state: GagState, now: number, hide: boolean) {
    if (!running) return;
    layDust(state, now, hide);
    // a listener that may hold the wheel back costs smoothness, so it is there only while chains are
    weigh(!!fxOn(state, "chains", now));
    if (!fxOn(state, "fog", now)) fogged = 0;
    drawFog(hide);
    const wanted = !!dust || !!flatDust || fogged > 0 || !!rang || !!fxOn(state, "typing", now);
    if (wanted && !beat) beat = setInterval(step, stepMs());
    if (!wanted) stopBeat();
}

function stopBeat() {
    clearInterval(beat);
    beat = undefined;
}

function step() {
    const now = Date.now();
    const state = getState();
    const hide = fxHooks.excluded(SelectedChannelStore.getChannelId());
    if (now - typedAt >= STEP_MS) fogged = fogAfterRest(fogged, stepMs());
    if (fxOn(state, "typing", now)) pace(now);
    else if (live.typing) setTyping(0);
    // the volume comes back a little at a time
    if (rang) fxHooks.resync();
    drawFx(state, now, hide);
}

export function startFx() {
    running = true;
    document.addEventListener("mousemove", wipe, true);
    document.addEventListener("keydown", typed, true);
}

export function clearFx() {
    weigh(false);
    stopBeat();
    clearDust();
    fogged = quick = 0;
    drawFog(true);
    movedAt = -Infinity;
    keys = [];
    setTyping(0);
    covered = false;
    rang = undefined;
}

export function stopFx() {
    running = false;
    document.removeEventListener("mousemove", wipe, true);
    document.removeEventListener("keydown", typed, true);
    clearFx();
}
