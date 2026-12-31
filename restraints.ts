/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { insertTextIntoChatInputBox } from "@utils/discord";
import { Logger } from "@utils/Logger";
import { ChannelType } from "@vencord/discord-types/enums";
import { findByPropsLazy } from "@webpack";
import {
    ApplicationStreamingStore, ChannelStore, FluxDispatcher, MediaEngineStore, NavigationRouter, SelectedChannelStore, UserStore
} from "@webpack/common";

import { placeChip, stopChip } from "./chip";
import { typingSound } from "./core/companion";
import { HEAVY_PERCENT, liveTorch, pruneDark, settleDark, strengthOf } from "./core/dark";
import { effectiveRestraints, holdOn, micHeld } from "./core/events";
import { timeLeftShare } from "./core/extras";
import { darkAt, factor, gauges, muffledAt, ringVolume } from "./core/fxLook";
import { badgeText, hints } from "./core/help";
import { createLag, LAG_MS, lagKey } from "./core/lag";
import { cornered, isWearing, listsPlace, timeUntold } from "./core/lock";
import { hushOf } from "./core/pets";
import { endText, formatDuration, splitList, TimeStyle } from "./core/text";
import { GagState, HOBBLE_MS, HOUR, MUFFLE_DEFAULT, MUZZLE_LEVEL, Noise, noRestraints, Restraints, SHACKLE_HOPS, ZAP_GAP_MS } from "./core/types";
import { aim, darkenPopups, showDark, showTaskbar, unwrapPopups, wrapPopups } from "./darkView";
import { clearFx, drawFx, fxHooks, ringing, startFx, stepTo, stopFx } from "./fxScreen";
import { part } from "./heal";
import { dragLeash, endCeremony, endPiece, endTrail, endUnlock, endWheel } from "./overlays";
import { startRinging, stopRinging } from "./ringing";
import { holdBottom, stopShortcut } from "./screen";
import { DIGITS, extraCss } from "./screenCss";
import { calm, light, settings, still } from "./settings";
import { playSound, rattle, setDarkSound, setHush } from "./sound";
import { getState } from "./state";
import { screenShared } from "./toys";
import { measure } from "./usage";

export { showCeremony, showPiece,showUnlock, showWheel } from "./overlays";
export { extraCss } from "./screenCss";

export const logger = new Logger("Voicebox");
const VoiceActions = findByPropsLazy("toggleSelfMute");
const VoiceChannels = findByPropsLazy("selectVoiceChannel", "selectChannel");
const StreamActions = findByPropsLazy("stopStream");
const SOCKET_ID = "Voicebox";
const TOGGLE_GAP_MS = 1500;

interface VoiceRestraint {
    toggle: "toggleSelfMute" | "toggleSelfDeaf";
    isOn(): boolean;
    /** we switched it on, so we switch it back off on release */
    ours: boolean;
    lastToggle: number;
    /** it was on while wanted, so finding it off means the wearer undid it */
    held: boolean;
    attempts: number;
}

const voiceRestraint = (toggle: VoiceRestraint["toggle"], isOn: () => boolean): VoiceRestraint =>
    ({ toggle, isOn, ours: false, lastToggle: 0, held: false, attempts: 0 });

const mute = voiceRestraint("toggleSelfMute", () => MediaEngineStore.isSelfMute());
const deafen = voiceRestraint("toggleSelfDeaf", () => MediaEngineStore.isSelfDeaf());
const MAX_ATTEMPTS = 3;

/** Filled in by the engine, which imports this file. */
export const restraintHooks = {
    onUndone() { },
    onFailure(_text: string) { },
    /** the spreader bar took hold of a server, or let go */
    onAnchor(_guildId: string | undefined) { },
    /** a pass out of the spreader bar was used on a new server */
    onPass(_guildId: string) { },
    /** a channel change under shackles */
    onHop(_channelId: string) { },
    onBlocked(_text: string) { },
    /** what the gag would do with this, for the preview */
    preview(_channelId: string, _content: string) { return ""; },
    /** remembers a setting to give back, or forgets it */
    onKeep(_kept: Pick<GagState, "volumeBefore"> | Pick<GagState, "voiceModeBefore"> | Pick<GagState, "inputBefore">) { },
    /** the blindfold's record needed bringing up to date, or the blindfold came off */
    onDark(_next: GagState) { }
};
let expiryTimer: ReturnType<typeof setTimeout> | undefined;
let countdownTimer: ReturnType<typeof setInterval> | undefined;
let hobbleTimer: ReturnType<typeof setTimeout> | undefined;
let praiseTimer: ReturnType<typeof setTimeout> | undefined;
const PRAISE_MS = 8000;
let lastChannel: string | undefined;
let lastHangup = 0;
const banners = new Map<string, HTMLElement>();
/** messages hidden on this screen, like the one that set a combination */
export const hidden = new Set<string>();
const BODY_CLASSES = [
    "blindfold", "earmuffs", "noavatars", "blinkers", "hood", "blinders", "corner", "held", "straitjacket", "lights",
    "shortsight", "eyesdown", "hobbled", "themed", "blindtype", "collared", "nosearch", "jolt",
    "faceless", "narrow", "covered", "peephole", "noreactions", "spotlight", "walking", "dark", "sack", "armbinder", "calm", "light", "lightest"
];
/** the longest a timer here can wait: anything further off is looked at again by then */
const MAX_DELAY = 2_147_483_647;
const JOLT_MS = 700;
const PREVIEW_MS = 150;
/** in light mode what the gag will say is worked out less often */
const LIGHT_PREVIEW_MS = 500;
let previewTimer: ReturnType<typeof setTimeout> | undefined;
/** the message box keeps an invisible character in it, even when empty */
const INVISIBLE = String.fromCharCode(0xfeff);
const typedIn = (box: Element) => box.textContent?.replaceAll(INVISIBLE, "").trim() ?? "";
let lastJolt = 0;
let joltTimer: ReturnType<typeof setTimeout> | undefined;
const PUSH_TO_TALK = "PUSH_TO_TALK";
const CAMERA_TRIES = 2;
let cameraTries = 0;
let cameraTimer: ReturnType<typeof setTimeout> | undefined;
/** how often each voice setting has refused to change */
const tries = { volume: 0, mode: 0, input: 0 };
const RETURN_GAP_MS = 5000;
let lastReturn = 0;
const WALK_MS = 4000;
let walkTimer: ReturnType<typeof setTimeout> | undefined;
export const hasTalkKey = () => !!MediaEngineStore.getModeOptions()?.shortcut?.length;
/** messages not heard yet, by "channel-message", and until when */
export const late = new Map<string, number>();
const lateTimers = new Set<ReturnType<typeof setTimeout>>();
const lag = createLag(text => insertTextIntoChatInputBox(text), () => LAG_MS * factor(getState(), "heavycuffs", Date.now()));

/** Who a direct message is with, if it is one. */
export function dmPartner(channelId: string): string | undefined {
    const channel = ChannelStore.getChannel(channelId);
    return channel?.type === ChannelType.DM ? channel.recipients?.[0] : undefined;
}

export function isKeyholderDm(channelId: string): boolean {
    const other = dmPartner(channelId);
    return !!other && other in settings.store.keyholders;
}

/** Heavy cuffs: the message box gets its letters late. */
function holdKeys(event: KeyboardEvent) {
    if (!effectiveRestraints(getState(), Date.now()).heavycuffs || isExcluded(SelectedChannelStore.getChannelId())) return;
    if (!(event.target as Element | null)?.closest?.('[class*="channelTextArea"] [role="textbox"]')) return;
    const action = lagKey(event, lag.pending());
    if (action === "pass") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (action === "hold") lag.push(event.key);
    else if (action === "takeback") lag.takeBack();
    else restraintHooks.onBlocked("Heavy cuffs: your letters are still arriving.");
}

/** Late hearing: somebody else's new message stays out of sight for a while. */
export function hearLate(channelId: string, messageId: string, authorId: string) {
    if (!running || !effectiveRestraints(getState(), Date.now()).latehearing) return;
    // your keyholders reach you at once
    if (isExcluded(channelId) || authorId in settings.store.keyholders) return;
    const ms = settings.store.lateSeconds * 1000 * factor(getState(), "latehearing", Date.now());
    late.set(`${channelId}-${messageId}`, Date.now() + ms);
    syncRestraints();
    const timer = setTimeout(() => {
        lateTimers.delete(timer);
        syncRestraints();
    }, Math.min(ms + 50, MAX_DELAY));
    lateTimers.add(timer);
}

export function hideMessage(messageId: string) {
    if (DIGITS.test(messageId)) hidden.add(messageId);
    syncRestraints();
}

/** The armbinder: nothing is pasted or dropped into a message. */
function blockInput(event: Event) {
    if (!effectiveRestraints(getState(), Date.now()).armbinder || isExcluded(SelectedChannelStore.getChannelId())) return;
    if (!(event.target as Element | null)?.closest?.('[class*="channelTextArea"], [role="textbox"]')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    restraintHooks.onBlocked(event.type === "paste" ? "Armbinder: no pasting." : "Armbinder: no dropping files.");
}
let lastActivity = "";
/** stops a delayed resync from putting restraints back after the plugin was switched off */
export let running = false;

/** A lock's excluded places are left alone by restraints too. */
export function isExcluded(channelId: string | null | undefined): boolean {
    const { lock } = getState();
    if (!lock || !channelId) return false;
    const channel = ChannelStore.getChannel(channelId);
    const parentId = channel?.isThread?.() ? channel.parent_id : undefined;
    return listsPlace(lock.excluded, { channelId, parentId, guildId: channel?.guild_id });
}

function enforceVoice(restraint: VoiceRestraint, wanted: boolean, active: boolean) {
    const failed = () => restraintHooks.onFailure(
        `The ${restraint === mute ? "voice gag couldn't mute your mic" : "deafen couldn't be applied"}.`);
    try {
        const on = restraint.isOn();
        if (wanted && !on && restraint.held) restraintHooks.onUndone();
        restraint.held = wanted && on;
        if (on || !wanted) restraint.attempts = 0;

        const shouldSwitchOn = wanted && !on && restraint.attempts < MAX_ATTEMPTS;
        const shouldRestore = !active && restraint.ours && on;
        // toggles invert, so give each one time to land before looking again
        if ((shouldSwitchOn || shouldRestore) && Date.now() - restraint.lastToggle >= TOGGLE_GAP_MS) {
            restraint.lastToggle = Date.now();
            VoiceActions[restraint.toggle]({ context: "default" });
            restraint.ours = shouldSwitchOn;
            if (shouldSwitchOn && ++restraint.attempts === MAX_ATTEMPTS) failed();
        }
        if (!active && !on) restraint.ours = false;
    } catch (error) {
        logger.error(`Could not ${restraint.toggle}`, error);
        if (wanted && !restraint.attempts) {
            restraint.attempts = MAX_ATTEMPTS;
            failed();
        }
    }
}

/** Muffled ears and the push-to-talk lock change a Discord setting, and give back what was there. */
function enforceSound(wanted: Restraints, state: GagState, ring?: number) {
    const volume = MediaEngineStore.getOutputVolume();
    const level = muffledAt(state, state.muffleLevel ?? MUFFLE_DEFAULT, Date.now());
    const setVolume = (value: number) => FluxDispatcher.dispatch({ type: "AUDIO_SET_OUTPUT_VOLUME", context: "default", volume: value } as any);
    // a cap: turning it down further yourself is left alone
    const loud = () => MediaEngineStore.getOutputVolume() > level + 1;
    if (wanted.muffled && volume > level + 1) {
        // remembered before anything changes, so a restart can still give it back
        if (state.volumeBefore === undefined) restraintHooks.onKeep({ volumeBefore: volume });
        insist("volume", () => setVolume(level), loud, "Muffled ears couldn't turn the volume down.");
    } else if (!wanted.muffled && ring !== undefined) {
        // ears still ringing: the rest comes back over a while, and the whole of it is remembered until it has
        if (state.volumeBefore === undefined) restraintHooks.onKeep({ volumeBefore: volume });
        setVolume(ringVolume(Math.min(level, state.volumeBefore ?? volume), state.volumeBefore ?? volume, ring));
    } else if (!wanted.muffled && state.volumeBefore !== undefined) {
        setVolume(state.volumeBefore);
        restraintHooks.onKeep({ volumeBefore: undefined });
    }
    if (!wanted.muffled) tries.volume = 0;

    // a muzzled mic: turned far down, rather than muted
    const mic = MediaEngineStore.getInputVolume();
    const setMic = (value: number) => FluxDispatcher.dispatch({ type: "AUDIO_SET_INPUT_VOLUME", context: "default", volume: value } as any);
    if (wanted.muzzledmic && mic > MUZZLE_LEVEL + 1) {
        if (state.inputBefore === undefined) restraintHooks.onKeep({ inputBefore: mic });
        insist("input", () => setMic(MUZZLE_LEVEL), () => MediaEngineStore.getInputVolume() > MUZZLE_LEVEL + 1, "The muzzled mic couldn't be turned down.");
    } else if (!wanted.muzzledmic && state.inputBefore !== undefined) {
        setMic(state.inputBefore);
        restraintHooks.onKeep({ inputBefore: undefined });
    }
    if (!wanted.muzzledmic) tries.input = 0;

    const mode = MediaEngineStore.getMode();
    const setMode = (value: string) => FluxDispatcher.dispatch({ type: "AUDIO_SET_MODE", context: "default", mode: value, options: MediaEngineStore.getModeOptions() } as any);
    if (!wanted.ptt) tries.mode = 0;
    if (wanted.ptt && mode !== PUSH_TO_TALK) {
        // forced without a key, you couldn't speak at all
        if (!hasTalkKey()) {
            if (!tries.mode++) restraintHooks.onFailure("The push-to-talk lock waits until you set a push-to-talk key.");
            return;
        }
        if (state.voiceModeBefore === undefined) restraintHooks.onKeep({ voiceModeBefore: mode });
        insist("mode", () => setMode(PUSH_TO_TALK), () => MediaEngineStore.getMode() !== PUSH_TO_TALK, "The push-to-talk lock couldn't be applied.");
    } else if (!wanted.ptt && state.voiceModeBefore !== undefined) {
        setMode(state.voiceModeBefore);
        restraintHooks.onKeep({ voiceModeBefore: undefined });
    }
}

/** Changing a setting fires an event that brings us back here, so one that won't stick is given up on. */
function insist(what: keyof typeof tries, change: () => void, failed: () => boolean, complaint: string) {
    if (tries[what] >= MAX_ATTEMPTS) return;
    change();
    if (!failed()) tries[what] = 0;
    else if (++tries[what] === MAX_ATTEMPTS) restraintHooks.onFailure(complaint);
}

/** No camera: video and screen share are switched off, and if they stay on, the call ends. */
function enforceCamera(wanted: boolean, inCall: boolean) {
    clearTimeout(cameraTimer);
    const video = wanted && inCall && MediaEngineStore.isVideoEnabled();
    const stream = wanted && inCall ? ApplicationStreamingStore?.getCurrentUserActiveStream() : null;
    if (!video && !stream) return void (cameraTries = 0);

    if (++cameraTries > CAMERA_TRIES) {
        cameraTries = 0;
        VoiceChannels.selectVoiceChannel(null);
        return restraintHooks.onBlocked("No camera: it couldn't be switched off, so you were taken out of the call.");
    }
    if (cameraTries === 1) restraintHooks.onBlocked("No camera: video and screen sharing are off.");
    try {
        if (video) FluxDispatcher.dispatch({ type: "MEDIA_ENGINE_SET_VIDEO_ENABLED", enabled: false } as any);
        if (stream) {
            const { streamType, guildId, channelId, ownerId } = stream;
            StreamActions.stopStream([streamType, ...streamType === "guild" ? [guildId] : [], channelId, ownerId].join(":"));
        }
    } catch (error) {
        logger.error("Could not switch the camera off", error);
    }
    cameraTimer = setTimeout(syncRestraints, 1000);
}

function setActivity(details: string) {
    if (details === lastActivity) return;
    lastActivity = details;
    FluxDispatcher.dispatch({
        type: "LOCAL_ACTIVITY_UPDATE",
        socketId: SOCKET_ID,
        activity: details ? { application_id: "0", name: "Gagged", details, type: 0, flags: 1 } : null
    });
}

function activityText(): string {
    const { lock, soft } = getState();
    if (!settings.store.showActivity || (!lock && !soft.length)) return "";
    if (!lock) return "Wearing a gag";
    if (lock.remainingMs === null || timeUntold(lock)) return "Locked";
    // whole minutes, so the status is not rewritten on every tick
    return `${formatDuration(Math.ceil(lock.remainingMs / 60000) * 60000)} left`;
}

/** No searching: the shortcuts for search, pins and the inbox do nothing. */
function swallowSearch(event: KeyboardEvent) {
    if (!(event.ctrlKey || event.metaKey) || !["f", "p", "i"].includes(event.key?.toLowerCase())) return;
    if (event.shiftKey || !effectiveRestraints(getState(), Date.now()).nosearch || isExcluded(SelectedChannelStore.getChannelId())) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    restraintHooks.onBlocked("No searching.");
}

const textBox = (event: Event) => (event.target as Element | null)?.closest?.('[role="textbox"]');

/** No retyping: deleting does nothing, unless it clears the whole box. */
function blockDelete(event: Event) {
    if (!(event as InputEvent).inputType?.startsWith("delete") || !effectiveRestraints(getState(), Date.now()).noretype) return;
    const box = textBox(event);
    if (!box || isExcluded(SelectedChannelStore.getChannelId())) return;
    const all = typedIn(box);
    if (all && (document.getSelection()?.toString().trim().length ?? 0) >= all.length) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    restraintHooks.onBlocked("No retyping: send it, or select it all and clear it.");
}

/** Shows what the gag will say, a moment after the typing pauses. */
function previewSoon(event: Event) {
    const box = textBox(event);
    if (!box) return;
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => {
        const channelId = SelectedChannelStore.getChannelId();
        const text = typedIn(box);
        setBanner("preview", running && settings.store.livePreview && text && channelId ? restraintHooks.preview(channelId, text) : "");
        // holding somebody's key, a command being typed gets suggestions
        setBanner("hints", running && Object.keys(settings.store.wearers).length ? hints(text).join("\n") : "");
    }, light() ? LIGHT_PREVIEW_MS : PREVIEW_MS);
}

const keepAtBottom = (event: Event) => holdBottom(event, isExcluded);
function gloves(event: KeyboardEvent) {
    if (stopShortcut(event, isExcluded)) restraintHooks.onBlocked("Gloves: no shortcuts.");
}

/** at most one gear noise in this long, however fast the typing */
const GEAR_SOUND_MS = 220;
let lastGearSound = 0;
/** typing in a message box sounds like what you wear */
function gearSound(event: KeyboardEvent) {
    if (!settings.store.gearTyping || !settings.store.soundEffects || event.key.length !== 1 || event.ctrlKey || event.metaKey) return;
    const now = Date.now();
    if (now - lastGearSound < GEAR_SOUND_MS || !(event.target as Element | null)?.closest?.('[role="textbox"], textarea')) return;
    const state = getState();
    const sound = typingSound(effectiveRestraints(state, now), !!state.collar);
    if (!sound) return;
    lastGearSound = now;
    playSound(sound);
}

export function startRestraints() {
    running = true;
    for (const type of ["paste", "drop"]) document.addEventListener(type, blockInput, true);
    document.addEventListener("beforeinput", blockDelete, true);
    for (const type of ["input", "keyup"]) document.addEventListener(type, previewSoon, true);
    document.addEventListener("scroll", keepAtBottom, true);
    document.addEventListener("mousemove", aim, true);
    document.addEventListener("mousemove", dragLeash, true);
    for (const listener of [holdKeys, swallowSearch, gloves]) document.addEventListener("keydown", listener, true);
    document.addEventListener("keydown", gearSound, true);
    wrapPopups();
    startRinging();
    fxHooks.excluded = isExcluded;
    fxHooks.resync = () => syncRestraints();
    startFx();
}

export function stopRestraints() {
    running = false;
    for (const type of ["paste", "drop"]) document.removeEventListener(type, blockInput, true);
    document.removeEventListener("beforeinput", blockDelete, true);
    for (const type of ["input", "keyup"]) document.removeEventListener(type, previewSoon, true);
    document.removeEventListener("scroll", keepAtBottom, true);
    document.removeEventListener("mousemove", aim, true);
    document.removeEventListener("mousemove", dragLeash, true);
    for (const listener of [holdKeys, swallowSearch, gloves]) document.removeEventListener("keydown", listener, true);
    document.removeEventListener("keydown", gearSound, true);
    stopRinging();
    stopFx();
    lastChannel = undefined;
    clearRestraints();
    unwrapPopups();
    hidden.clear();
}
let extraStyle: HTMLStyleElement | undefined;

function setExtraCss(css: string) {
    if (!css) {
        extraStyle?.remove();
        extraStyle = undefined;
        return;
    }
    if (!extraStyle) {
        extraStyle = document.createElement("style");
        document.head.appendChild(extraStyle);
    }
    if (extraStyle.textContent !== css) extraStyle.textContent = css;
}

/** A small note on top of Discord. Plain text only, and clicks pass through it. Empty removes it. */
function setBanner(name: "corner" | "orders" | "praise" | "badge" | "call" | "preview" | "hints" | "padlock" | "gauge" | "struggle", text: string) {
    let banner = banners.get(name);
    if (!text) {
        banner?.remove();
        banners.delete(name);
        return;
    }
    if (!banner) {
        banner = document.createElement("div");
        banner.className = `vc-voicebox-banner vc-voicebox-banner-${name}`;
        document.body.appendChild(banner);
        banners.set(name, banner);
    }
    if (banner.textContent !== text) banner.textContent = text;
}

/** A keyholder's zap: the screen shakes with a buzz. Nothing more than that, and not twice in a breath. */
export function jolt() {
    const now = Date.now();
    if (!running || now - lastJolt < ZAP_GAP_MS) return;
    lastJolt = now;
    playSound("zap");
    // felt all the same, without the shake
    if (still()) return showPraise("⚡ Zap");
    document.body.classList.toggle("vc-voicebox-jolt", true);
    joltTimer = setTimeout(() => document.body.classList.toggle("vc-voicebox-jolt", false), JOLT_MS);
}

/** A keyholder's pat or telling off, on screen for a few seconds. */
export function showPraise(text: string) {
    if (!running) return;
    clearTimeout(praiseTimer);
    setBanner("praise", text);
    praiseTimer = setTimeout(() => setBanner("praise", ""), PRAISE_MS);
}

function showCorner() {
    const left = cornered(getState(), Date.now()) - Date.now();
    setBanner("corner", left > 0 ? `Corner time: ${formatDuration(left)}` : "");
}

/** a keyholder who could lift a blindfold, or hand one out as a punishment */
const mayBlindfold = (id: string) => {
    const perms = settings.store.keyholders[id];
    return !!(perms?.adjust || perms?.restrain || perms?.punish);
};

/** Looks again the moment something temporary runs out, rather than at the next tick. */
function watchExpiry(now: number) {
    clearTimeout(expiryTimer);
    const { lock, timed } = getState();
    // a delayed effect changes things when it starts as well as when it ends
    const { shownUntil = 0, peekUntil = 0, dark } = getState();
    const moments = [...[...lock?.effects ?? [], ...timed ?? []].flatMap(e => [e.from ?? 0, e.until]), shownUntil, peekUntil, dark?.torch?.until ?? 0]
        .filter(at => at > now);
    if (moments.length) expiryTimer = setTimeout(syncRestraints, Math.min(Math.min(...moments) - now + 50, MAX_DELAY));

    clearInterval(countdownTimer);
    if (cornered(getState(), now)) countdownTimer = setInterval(showCorner, 1000);
}

export const syncRestraints = () => measure("screen", syncNow);

/**
 * Brings the screen and the call in line with what is worn. If that fails while nothing is worn, whatever was drawn
 * comes off all the same.
 */
function syncNow() {
    if (!running) return;
    const done = part("Restraints on your screen", () => {
        applyRestraints();
        return true;
    }, true);
    if (!done && !isWearing(getState(), Date.now())) clearRestraints();
}

function applyRestraints() {
    const now = Date.now();
    // the blindfold's record is brought up to date before anything is drawn from it
    const settled = settleDark(pruneDark(getState(), mayBlindfold), now, settings.store.blindfoldStrength, settings.store.blindfoldHeavyPercent);
    if (settled !== getState()) restraintHooks.onDark(settled);
    const state = getState();
    const restraints = effectiveRestraints(state, now);
    const channelId = SelectedChannelStore.getChannelId();
    const channel = channelId ? ChannelStore.getChannel(channelId) : undefined;

    // the spreader bar holds the first server it finds you in, and lets go when it comes off
    if (restraints.spreader && !state.anchor && channel?.guild_id) return restraintHooks.onAnchor(channel.guild_id);
    if (!restraints.spreader && state.anchor) return restraintHooks.onAnchor(undefined);
    // a pass is used up by the first other server you step into, which then holds you
    if (restraints.spreader && state.pass && channel?.guild_id && channel.guild_id !== state.anchor)
        return restraintHooks.onPass(channel.guild_id);

    const here = isExcluded(channelId);
    // the corner, spreader bar and belt work without a lock, so they honour your own excluded places too
    const parent = channel?.isThread?.() ? ChannelStore.getChannel(channel.parent_id) : undefined;
    const excluded = splitList(settings.store.excludedPlaces);
    const place = {
        channelId: channelId ?? "", parentId: parent?.id, guildId: channel?.guild_id, nsfw: !!(channel?.nsfw || parent?.nsfw),
        keyholderDm: !!channelId && isKeyholderDm(channelId)
    };
    const spared = here || (!!channelId && listsPlace(excluded, place));
    const toggle = (name: string, on: boolean) => document.body.classList.toggle(`vc-voicebox-${name}`, on);

    const changed = !!channelId && channelId !== lastChannel;
    if (changed && lastChannel && state.collar && state.rattle && !spared) rattle();
    // a slow walk: a chat you move to takes a moment to appear
    if (changed && lastChannel && !spared) {
        const wait = (restraints.slowwalk ? WALK_MS * factor(state, "slowwalk", now) : 0) + stepTo(state, now);
        if (wait) {
            toggle("walking", true);
            clearTimeout(walkTimer);
            walkTimer = setTimeout(() => toggle("walking", false), Math.min(wait, MAX_DELAY));
        }
    }
    lastChannel = channelId ?? undefined;
    // letters on their way belong to the chat they were typed in
    if (changed || !restraints.heavycuffs) lag.clear();
    if (changed && restraints.hobble && !spared) {
        toggle("hobbled", true);
        clearTimeout(hobbleTimer);
        hobbleTimer = setTimeout(() => toggle("hobbled", false), HOBBLE_MS * factor(state, "hobble", now));
    }
    // stay put: wandering off before you've replied brings you back
    const { stay } = state;
    // asked again only on a new chat or after a while, so a chat that won't open can't loop
    if (stay && now < stay.until && channelId && channelId !== stay.channelId && parent?.id !== stay.channelId && !spared
        && (changed || now - lastReturn > RETURN_GAP_MS)) {
        lastReturn = now;
        NavigationRouter.transitionTo(`/channels/${stay.guildId ?? ChannelStore.getChannel(stay.channelId)?.guild_id ?? "@me"}/${stay.channelId}`);
    }
    const hops = (state.hops ?? []).filter(at => now - at < HOUR).length;
    if (restraints.shackles && channelId && !spared && state.shackledAt !== channelId && hops < SHACKLE_HOPS)
        return restraintHooks.onHop(channelId);

    const peeking = (state.peekUntil ?? 0) > now;
    const percent = restraints.blindfold ? state.dark?.percent ?? 0 : 0;
    const blacked = here || peeking ? 0 : darkAt(state, percent, now);
    // a torch lights a circle, so the blur is lifted with it: only that circle can be read
    const torch = blacked >= HEAVY_PERCENT.min ? liveTorch(state, now) : undefined;
    // the blur goes by the darkest it has been, so it can't be lightened while it stays on
    const strength = percent ? strengthOf(percent) : settings.store.blindfoldStrength ?? "medium";
    for (const level of ["light", "heavy"]) toggle(`blind-${level}`, strength === level);
    toggle("noavatars", restraints.blindfold && settings.store.blindfoldHideAvatars && !here && !peeking);
    part("Looks that name people and channels", () => setExtraCss(extraCss()));
    for (const key of ["blindfold", "earmuffs", "blinkers", "hood", "blinders", "straitjacket", "lights", "shortsight", "eyesdown", "blindtype", "nosearch",
        "faceless", "narrow", "peephole", "noreactions", "spotlight", "sack", "armbinder"] as const)
        toggle(key, restraints[key] && !here && !(key === "blindfold" && (peeking || torch)));
    showDark(state, blacked, torch);
    toggle("dark", blacked > 0);
    toggle("calm", calm());
    toggle("light", light() > 0);
    toggle("lightest", light() === 2);
    // switched on halfway, it also ends what was still moving
    if (still()) [endCeremony, endPiece, endWheel, endTrail].forEach(end => end());
    // a heartbeat, rain or a clock, while the screen is black; not while it is shared, and your switch silences it
    part("Sounds in the dark", () => setDarkSound(blacked >= HEAVY_PERCENT.min && settings.store.blindfoldSounds && !screenShared() ? state.dark?.sound?.kind ?? "off" : "off"));
    part("Pop-ups under a blindfold", () => darkenPopups(restraints.blindfold && !peeking));
    // covered pictures can be shown for a while
    toggle("covered", restraints.covered && !here && !(state.shownUntil && state.shownUntil > now));
    const inCorner = !!cornered(state, now);
    toggle("corner", inCorner && !spared);
    // anywhere you're held out of is blacked out too
    toggle("held", !inCorner && !!channelId && !!holdOn(state, place, now, excluded, settings.store.curfew));
    const asked = state.call;
    const wanted = asked?.kind === "pull" ? "Answer where you were pulled" : `Say "${asked?.phrase}" where you were asked`;
    setBanner("call", asked && now < asked.until ? `${wanted}\n${formatDuration(asked.until - now)} left` : "");
    toggle("themed", !!state.lock && settings.store.lockedTheme);

    showCorner();
    setBanner("padlock", settings.store.screenPadlock && !spared && timeLeftShare(state.lock, now) >= 0 ? " " : "");
    part("The bar on the taskbar", () => showTaskbar(settings.store.taskbarTime ? timeLeftShare(state.lock, now) : -1));
    toggle("collared", !!state.collar);
    const holder = state.collar && ([state.collar, state.collarCo, state.collarCo2].filter(Boolean) as string[])
        .map(id => UserStore.getUser(id)?.username ?? "your keyholder").join(" and ");
    const collarLines = (style: TimeStyle) => holder && !spared
        ? `⛓ Collared by ${holder}${state.collarUntil ? `\nFalls off ${endText(state.collarUntil, now, style)}` : ""}` : "";
    // one chip says it all: what you wear, then whose collar
    const status = settings.store.statusBadge ? badgeText(state, now, false) : "";
    const chipText = (style: TimeStyle) => [status, collarLines(style)].filter(Boolean).join("\n");
    setBanner("badge", chipText(settings.store.timeStyle as TimeStyle));
    placeChip(banners.get("badge"), chipText("both"));
    const orders = (state.orders ?? []).map(order => `• ${order.text}`);
    setBanner("orders", orders.length && !spared ? ["Standing orders", ...orders].join("\n") : "");
    watchExpiry(now);
    const bars = gauges(state, now);
    setBanner("gauge", spared ? "" : bars.gauge);
    setBanner("struggle", spared ? "" : bars.struggle);
    const ring = ringing(state, restraints, now);
    part("Dust, fog and ringing ears", () => drawFx(state, now, spared));

    const call = SelectedChannelStore.getVoiceChannelId();
    const inCall = !!call && !isExcluded(call);
    // what plays under the earmuffs, unless you're somewhere left alone
    part("Noise under earmuffs", () => setHush(here ? "off" : hushOf(state, restraints, (settings.store.hushNoise ?? "off") as Noise)));
    // a call somewhere the lock leaves alone gets your own volume and voice mode
    part("Muffled ears, muzzled mic and push-to-talk", () => enforceSound(call && !inCall ? noRestraints() : restraints, state, call && !inCall ? undefined : ring));
    part("No camera", () => enforceCamera(restraints.nocamera, inCall));
    part("Call ban", () => {
        if (!restraints.callban || !inCall || now - lastHangup <= 3000) return;
        lastHangup = now;
        VoiceChannels.selectVoiceChannel(null);
        restraintHooks.onBlocked("Call ban: you can't join calls.");
    });
    const held = micHeld(state, now);
    enforceVoice(mute, held && inCall, held);
    enforceVoice(deafen, restraints.deafen && inCall, restraints.deafen);
    part("The activity line", () => setActivity(activityText()));
}

/** Takes everything off the screen and the call. Each step stands alone: one that Discord has broken keeps nothing else on. */
export function clearRestraints() {
    [expiryTimer, hobbleTimer, praiseTimer, cameraTimer, joltTimer, previewTimer, walkTimer].forEach(clearTimeout);
    clearInterval(countdownTimer);
    lastJolt = lastReturn = cameraTries = 0;
    const steps = [
        () => document.body.classList.remove(...BODY_CLASSES.map(name => `vc-voicebox-${name}`)),
        () => showDark(getState(), 0),
        () => setExtraCss(""),
        ...(["preview", "hints", "praise", "corner", "orders", "badge", "call", "padlock", "gauge", "struggle"] as const).map(name => () => setBanner(name, "")),
        stopChip,
        clearFx,
        endCeremony, endPiece, endWheel, endTrail, endUnlock,
        () => setHush("off"),
        () => setDarkSound("off"),
        () => darkenPopups(false),
        () => showTaskbar(-1),
        () => {
            lag.clear();
            lateTimers.forEach(clearTimeout);
            lateTimers.clear();
            late.clear();
        },
        // switching the plugin off hands back the volume and voice mode too
        () => enforceSound(noRestraints(), getState()),
        () => {
            mute.lastToggle = deafen.lastToggle = 0;
            mute.held = deafen.held = false;
            enforceVoice(mute, false, false);
            enforceVoice(deafen, false, false);
        },
        () => setActivity("")
    ];
    for (const step of steps) {
        try {
            step();
        } catch (error) {
            logger.error("Something that was on couldn't be taken off", error);
        }
    }
}
