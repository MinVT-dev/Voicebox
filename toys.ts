/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// What a running toy does on this computer: effects over the screen, sounds, and following your call and your
// typing. Nothing here is sent anywhere.

import { ApplicationStreamingStore, ChannelStore, SelectedChannelStore, StreamerModeStore, UserStore } from "@webpack/common";

import { listsPlace } from "./core/lock";
import { splitList } from "./core/text";
import { Allowed, liveToys, pruneToys, toyLevel, ToyLook, toyLook } from "./core/toys";
import { tickToys } from "./core/toyTick";
import { RunningToy, ToyEffect } from "./core/types";
import { settings, settingsHooks, still } from "./settings";
import { playToySound, setToyHum } from "./sound";
import { getState, setState, subscribe } from "./state";
import { deviceHooks, driveDevice, keepDevice, stopDevice } from "./toyDevice";

const FRAME_MS = 200;
/** the clock, the meter and the rest are moved on this often while something runs */
const ADVANCE_MS = 1000;
const SHAKE_MS = 400;
/** drawn over the screen; jitter and shake move the screen itself */
const OVERLAYS: ToyEffect[] = ["pulse", "frost", "glow"];

export const toyHooks = {
    tell(_text: string) { }
};

interface Playing { toy: RunningToy; level: number; look: ToyLook; }

let running = false;
let timer: ReturnType<typeof setInterval> | undefined;
let shakeTimer: ReturnType<typeof setTimeout> | undefined;
let unsubscribe: (() => void) | undefined;
let advancedAt = 0;
let typedAt: number | undefined;
let clickHeard = "";
const speaking = new Set<string>();
const overlays = new Map<ToyEffect, HTMLElement>();
/** when each toy last made its one-off noise */
const struck = new Map<string, number>();

export const screenShared = () => !!StreamerModeStore?.enabled || !!ApplicationStreamingStore?.getCurrentUserActiveStream();

/** whether the chat you're looking at is one you told the plugin to leave alone */
function leftAlone(): boolean {
    const channelId = SelectedChannelStore.getChannelId();
    if (!channelId) return false;
    const channel = ChannelStore.getChannel(channelId);
    const parentId = channel?.isThread?.() ? channel.parent_id : undefined;
    return listsPlace([...splitList(settings.store.excludedPlaces), ...getState().lock?.excluded ?? []],
        { channelId, parentId, guildId: channel?.guild_id });
}

const mayStill: Allowed = (by, permission) =>
    by === "self" || by === UserStore.getCurrentUser()?.id || !!settings.store.keyholders[by]?.[permission];

/** Drops what somebody set going who may no longer do it. lostToys: somebody just lost the permission. */
export function dropRevokedToys(lostToys = false) {
    const before = getState();
    const nobody = lostToys && !Object.values(settings.store.keyholders).some(perms => perms.toys);
    const next = pruneToys(before, mayStill, nobody);
    if (next !== before) setState(next);
}

/** Moves toys on: endings, the clicker, the meter, surprises and marks. */
export function advanceToys(now = Date.now()) {
    keepDevice(now);
    dropRevokedToys();
    const before = getState();
    const { state, events } = tickToys(before, now, { rng: Math.random, paused: screenShared() });
    if (state !== before) setState(state);
    for (const event of events) {
        toyHooks.tell(event.text);
        if (event.sound && settings.store.toySounds) playToySound(event.sound);
    }
}

function show(playing: Playing[]) {
    const using = (effect: ToyEffect) => settings.store.toyEffects && !still() ? playing.filter(p => p.look.effect === effect) : [];

    for (const effect of OVERLAYS) {
        const mine = using(effect);
        let overlay = overlays.get(effect);
        if (!mine.length) {
            overlay?.remove();
            overlays.delete(effect);
            continue;
        }
        if (!overlay) {
            overlay = document.createElement("div");
            overlay.className = `vc-voicebox-toy vc-voicebox-toy-${effect}`;
            overlays.set(effect, overlay);
            document.body.appendChild(overlay);
        }
        // between its moments it only turns see-through, and the stylesheet eases it, so nothing flashes
        const level = Math.max(...mine.map(p => p.level));
        overlay.style.opacity = level ? (0.2 + 0.16 * level).toFixed(2) : "0";
        if (effect !== "pulse") continue;
        // the beat follows the strength a toy was set to: faster with it, and never under 0.8 seconds
        const beat = `${(2.2 - 0.28 * Math.max(...mine.map(p => p.toy.strength))).toFixed(2)}s`;
        if (overlay.style.animationDuration !== beat) overlay.style.animationDuration = beat;
    }
    document.body.classList.toggle("vc-voicebox-toy-jitter", using("jitter").some(p => p.level > 0));
}

function shake() {
    document.body.classList.toggle("vc-voicebox-toy-shake", true);
    clearTimeout(shakeTimer);
    shakeTimer = setTimeout(() => document.body.classList.toggle("vc-voicebox-toy-shake", false), SHAKE_MS);
}

function sound(playing: Playing[], now: number) {
    // a hum stays through a toy's quiet moments, turned right down
    const audible = settings.store.toySounds ? playing : [];
    const hum = (["buzz", "purr"] as const).find(kind => audible.some(p => p.look.sound === kind));
    setToyHum(hum ?? "off", hum ? Math.max(...audible.filter(p => p.look.sound === hum).map(p => p.level)) : 0);

    // smacks, clicks and chimes come now and then, closer together the stronger it is
    for (const { toy, level, look } of playing) {
        if (!level) continue;
        const key = `${toy.name} ${toy.by} ${toy.from}`;
        const gap = (7 - Math.ceil(level)) * (look.sound === "chime" ? 3000 : 1000);
        if (now - (struck.get(key) ?? -Infinity) < gap) continue;
        struck.set(key, now);
        if (settings.store.toyEffects && !still() && look.effect === "shake") shake();
        if (settings.store.toySounds && (look.sound === "smack" || look.sound === "click" || look.sound === "chime"))
            playToySound(look.sound);
    }
}

/** Everything goes quiet, and the clock stops being watched until something starts. */
function rest() {
    clearInterval(timer);
    timer = undefined;
    clearTimeout(shakeTimer);
    show([]);
    document.body.classList.toggle("vc-voicebox-toy-shake", false);
    setToyHum("off");
    struck.clear();
    driveDevice([]);
    keepBeat(false);
}

const busy = (now: number) => !!liveToys(getState(), now).length || !!getState().click;

const closeDevice = () => stopDevice();

/**
 * A hidden window's own timers can be held back a whole minute, far too long for something that moves. A background
 * worker's beat isn't, so one runs while a real device may be moving.
 */
let beat: { worker: Worker; url: string; } | undefined;

function keepBeat(wanted: boolean) {
    if (wanted === !!beat) return;
    if (beat) {
        beat.worker.terminate();
        URL.revokeObjectURL(beat.url);
        beat = undefined;
        return;
    }
    if (typeof Worker === "undefined") return;
    try {
        const url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${FRAME_MS});`], { type: "text/javascript" }));
        const worker = new Worker(url);
        worker.onmessage = () => frame();
        beat = { worker, url };
    } catch {
        // without it the window's own timer still runs
    }
}

function frame() {
    if (!running) return;
    const now = Date.now();
    if (now - advancedAt >= ADVANCE_MS) {
        advancedAt = now;
        advanceToys(now);
    }
    if (!busy(now)) return rest();

    const state = getState();
    const click = state.click ? `${state.click.by} ${state.click.until}` : "";
    const paused = screenShared() || leftAlone();
    if (click && click !== clickHeard && !paused) {
        clickHeard = click;
        if (settings.store.toySounds) playToySound("click");
    }
    if (!SelectedChannelStore.getVoiceChannelId()) speaking.clear();
    const signals = { speaking, typedAt, words: heardWords, me: UserStore.getCurrentUser()?.id };
    const playing = paused ? [] : liveToys(state, now)
        .map(toy => ({ toy, level: toyLevel(toy, now, signals), look: toyLook(toy.name, state.customToys) }));
    show(playing);
    sound(playing, now);
    driveDevice(playing);
}

let heardWords: { at: number; n: number; } | undefined;
/** A keyholder wrote: a toy on the "words" pattern gives a pulse for each. */
export const hearWords = (content: string) => { heardWords = { at: Date.now(), n: content.split(/\s+/).filter(Boolean).length }; };

/** Starts watching the clock if something is running, and puts everything away if nothing is. */
function wake() {
    if (!running) return;
    if (!busy(Date.now())) {
        if (timer) rest();
        return;
    }
    timer ??= setInterval(frame, FRAME_MS);
    keepBeat(!!settings.store.toyDevice);
    frame();
}

/** Who is speaking in your call, as Discord says it: the voice and priority bits mean they are. */
export function onSpeaking({ userId, speakingFlags = 0, context }: { userId?: string; speakingFlags?: number; context?: string; }) {
    if (!userId || (context && context !== "default")) return;
    if (speakingFlags & 0b101) speaking.add(userId);
    else speaking.delete(userId);
    if (timer) frame();
}

/** Only that you typed, and when: never what. */
function noteTyping(event: KeyboardEvent) {
    if (event.key !== "Backspace" && event.key?.length !== 1) return;
    if ((event.target as Element | null)?.closest?.('[role="textbox"], textarea, input')) typedAt = Date.now();
}

export function startToyRunner() {
    running = true;
    advancedAt = 0;
    document.addEventListener("keydown", noteTyping, true);
    settingsHooks.keyholdersChanged = dropRevokedToys;
    deviceHooks.tell = text => toyHooks.tell(text);
    deviceHooks.blocked = () => screenShared() || leftAlone();
    // Discord closing or reloading stops the device
    globalThis.addEventListener?.("beforeunload", closeDevice);
    // after the change that woke it is done with
    unsubscribe = subscribe(() => queueMicrotask(wake));
    wake();
}

export function stopToyRunner() {
    running = false;
    unsubscribe?.();
    document.removeEventListener("keydown", noteTyping, true);
    settingsHooks.keyholdersChanged = () => { };
    globalThis.removeEventListener?.("beforeunload", closeDevice);
    rest();
    stopDevice();
    speaking.clear();
    typedAt = undefined;
    clickHeard = "";
}
