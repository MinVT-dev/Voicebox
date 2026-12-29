/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import * as DataStore from "@api/DataStore";
import {
    addMessagePreEditListener, addMessagePreSendListener, MessageEditListener, MessageSendListener,
    removeMessagePreEditListener, removeMessagePreSendListener
} from "@api/MessageEvents";
import { showNotification } from "@api/Notifications";
import { Logger } from "@utils/Logger";
import { findStoreLazy } from "@webpack";
import { ChannelStore, MediaEngineStore, MessageStore, NavigationRouter, RestAPI, SelectedChannelStore, showToast, UserStore } from "@webpack/common";

import { addonHooks, chasterStatus, noteHolder, onAlert, pushesOn, pushEverywhere, runIntent, startAddons, stopAddons, testAddon, tickAddons } from "./addons";
import { Actor, CommandConfig, executeCommand, Outcome } from "./core/actions";
import { AdaptWay, dayGagDue, dayKey as gagDayKey, DayMode, pickDayGag, putDayGag, trackWear } from "./core/adapt";
import { alertKind, alertText, dayKey, drain, emptyOutbox, enqueue, inQuiet, isMuted, Outbox, pushLog, summaryDue, validAccount } from "./core/alerts";
import { changeRestraints, isWrapping, loosens, recordSend, shackleHop, startCorner } from "./core/binding";
import { allowanceNow, spend } from "./core/budget";
import { missed, pulled, report } from "./core/calls";
import { clockJump, jumpLine } from "./core/clock";
import { collarImage } from "./core/collarArt";
import { Command, parseCommand } from "./core/commands";
import { tickStickers, tidyCompanions } from "./core/companion";
import { tickConduct } from "./core/conduct";
import { DARK_KEPT, keptDark } from "./core/dark";
import { tickDare, tickDrills, tickObedience, wrapUp } from "./core/drills";
import { codeIn, setEmergency, useEmergency } from "./core/emergency";
import { effectiveRestraints, effectiveRules, holdsCollar, tickEvents, tickSchedule } from "./core/events";
import { tickAnniversary } from "./core/extras";
import { dress, plainText, setIconTheme, splitCard } from "./core/format";
import { chained, fxOn, reached, voiced } from "./core/fx";
import { calledFx, foughtFx, FxStep, keyClicks, pruneFx, saidFx, tickFx } from "./core/fxAct";
import { allGags, getGag, resolveLayers } from "./core/gags";
import { BOARD, statusCard, todayCard } from "./core/help";
import { dueReminders, jointAnniversary } from "./core/life";
import { activeGag, addEvent, cornered, createLock, isWearing, listsPlace, LockRequest, mirrorCall, plainTick, putSoftGag, releaseEverything, safewordWorks, tickState } from "./core/lock";
import { Decision, OutgoingConfig, OutgoingMessage, processOutgoing } from "./core/outgoing";
import { asTheirs, holderMaySet, OWN_SETTINGS, SAFEWORD, searchSettings, showValue } from "./core/ownSettings";
import { addPenalty, workOff } from "./core/penalties";
import { mysteryBreak, mysteryBroken, PET_KINDS } from "./core/pets";
import { chooseAnimation, newPieces, pieceImage, pieceOf, removedPieces, SOUND_OF } from "./core/pieces";
import { tickRace } from "./core/play";
import { readTests } from "./core/profile";
import { dueQueued, needsSecond, reachedQueued, TWO_PERSON_MS } from "./core/queue";
import { Beat, noBeat, noteBeat } from "./core/report";
import { dueScene } from "./core/scenes";
import { changeAllowed } from "./core/sealed";
import { spendClear } from "./core/speech";
import { expireExcludes, monthCard, noteLockLength, noteMonth, noteStrikes, startWeek, weeklyCard, weeklyDue } from "./core/stats";
import { collarLine, formatDuration, splitList } from "./core/text";
import {
    BLOCKERS, CustomGag, DAY, GagSetup, GagState, GEAR_PIECES, GearPiece, HOUR, LockLevel, MINUTE, noCollar, noRestraints, Padlock, PenaltyEffect, PenaltyKind, PERMISSION_NAMES, Permissions,
Place,
PROTOCOLS, Queued, Restraint, RESTRAINTS, REVIEW_LIMIT, REVIEW_MS, Rules, Scope, ScopeKind, SURPRISES, VERSION } from "./core/types";
import { whatsNewCard } from "./core/whatsnew";
import { whyBlocked, whyLines } from "./core/why";
import { ensureGuard, installGuard, internalMarks, internalRequest, isGuardAttached, marks, uninstallGuard } from "./guard";
import { clearParts, healHooks, part, wakeParts } from "./heal";
import { runHealthChecks } from "./health";
import { startHotkeys, stopHotkeys } from "./hotkeys";
import { postBoard, startIdentity, stopIdentity, syncIdentity } from "./identity";
import { loadPacks } from "./packs";
import { peerTick } from "./peer";
import { resetQueue } from "./phoneActions";
import { clearRestraints, dmPartner, hasTalkKey, isExcluded, isKeyholderDm, jolt, restraintHooks, showCeremony, showPiece, showPraise, showWheel, startRestraints, stopRestraints, syncRestraints } from "./restraints";
import { postOwn, postThroughGuard } from "./send";
import { BLOCKER_SETTINGS, defaultGag, PROTOCOL_SETTINGS, saveKeyholderColours, saveKeyholderNames, saveMacros, savePresets, settings, settingsHooks, SURPRISE_SETTINGS } from "./settings";
import { closeByClicks, playSound, turnKey } from "./sound";
import { droppedAtLoad, getState, loadState, setState, stateHooks, subscribe } from "./state";
import { dropHeld, holdBack } from "./thinkFirst";
import { deviceStatus, stopPattern } from "./toyDevice";
import { advanceToys, screenShared, startToyRunner, stopToyRunner, toyHooks } from "./toys";
import { measure } from "./usage";
import { hangWallpaper, loadWallpaper } from "./wallpaper";
import { hideWhy, offerWhy } from "./whyNote";

const SoundboardStore = findStoreLazy("SoundboardStore");

const logger = new Logger("Voicebox");
const TICK_MS = 10_000;
/** A longer silence than this means sleep or hibernation, which is not time worn. */
const MAX_ACTIVE_MS = 60_000;
/** The same offence only counts once in this long, so one mistake isn't five strikes. */
const PENALTY_GAP_MS = 30_000;
const MERCY_GAP_MS = 15 * MINUTE;
/** at most this many answers a minute, and this far apart in one chat */
const REPLY_LIMIT = 8;
const REPLY_GAP_MS = 3000;
/** IDs of messages we gagged, so their mark survives a restart. The words themselves are never saved. */
const MARKED_KEY = "Voicebox_marked";

export const engineHooks = {
    setRequired(_required: boolean) { },
    askToConfirm(_request: NonNullable<Outcome["confirm"]>, _place: Place) { },
    askCorner(_ms: number) { },
    /** a typed command of your own with words in it: true when it was run here instead of being sent */
    ownCommand(_channelId: string, _content: string): boolean { return false; },
    /** the day's bundle of settings goes on by itself, once a day */
    bundleTick(_now: number) { },
    /** the card that says what started, built where the addons and the watchdog can be asked */
    startCard(): Promise<string> { return Promise.resolve(""); }
};

/** counted since this start, for `!health live` */
export const session = { startedAt: Date.now(), commands: 0, replies: 0 };

let running = false;
let timer: ReturnType<typeof setInterval> | undefined;
let healthTimer: ReturnType<typeof setTimeout> | undefined;
let unsubscribe: (() => void) | undefined;
let lastTick = 0;
let lastSentAt: number | undefined;
const lastPenalty = new Map<PenaltyKind, number>();
const replyTimes: { at: number; channelId: string; }[] = [];
const waitingReplies = new Set<ReturnType<typeof setTimeout>>();
/** original text of messages gagged this session, for peeking; never saved */
const pendingOriginals = new Map<string, string>();
const originals = new Map<string, string>();
const marked = new Set<string>();

export function notify(text: string, variant: "default" | "success" | "critical" = "default") {
    showToast({ text: `Voicebox: ${text}`, variant });
    // a toast is for the screen in front of you; the second account only hears of it when it asked for everything
    sendAlert("Voicebox", text, "all");
}

/** what the plugin says about itself never comes from the collar */
const OWN_TITLES = new Set(["What's new", "Addons", "Settings", "Safeword", "Started"]);

export function alertUser(title: string, body: string) {
    const shown = title === "What's new" ? `V${VERSION} is on. Type !whatsnew in a chat to read what changed.` : plainText(body);
    // a collar with a voice speaks on this screen only; alerts and addons get the plain words
    const said = OWN_TITLES.has(title) ? { title, body: shown } : voiced(getState(), title, shown, Date.now());
    showNotification({ title: `Voicebox: ${said.title}`, body: said.body });
    sendAlert(title, body, "important");
    // what an addon says about itself is not an event for the addons
    if (title !== "Addons") onAlert(title, body);
}

/** alerts waiting to go to the second account, and the chat that is open with it */
let outbox: Outbox = emptyOutbox();
let alertLog: { at: number; text: string; }[] | undefined;
let alertChannel: { account: string; id: string; } | undefined;
let toldUnreachable = false;

/** Queues an alert for your second account as a message, when you set one up and it asked for this much. */
function sendAlert(title: string, body: string, level: "important" | "all", forced = false) {
    const { alertAccount, alertLevel } = settings.store;
    // alerts go to a second account, to a phone through ntfy, or both
    if (!validAccount(alertAccount) && !pushesOn()) return;
    if (!forced && (alertLevel === "off" || (alertLevel !== "all" && level === "all"))) return;
    if (!forced && isMuted(settings.store.alertMuted, alertKind(title, body))) return;
    outbox = enqueue(outbox, alertText(title, body));
    alertLog = pushLog(alertLog ?? getState().alertLog, Date.now(), body ? `${title}: ${body}` : title);
    flushAlerts();
}

/** Sends what is due: quiet hours hold alerts back, and a flood is merged. */
export function flushAlerts(now = Date.now()) {
    const step = drain(outbox, now, inQuiet(settings.store.alertQuiet, new Date(now)));
    outbox = step.box;
    for (const text of step.send) void deliverAlert(text);
}

/** The alert log is written down with the rest of your state, once in a while, so a burst never rewrites it again and again. */
export function syncAlertLog() {
    if (alertLog && alertLog !== getState().alertLog) setState({ ...getState(), alertLog });
}

/** The chat with your second account, opened if it isn't yet. Throws when it can't be. */
async function alertChat(): Promise<string | undefined> {
    const account = settings.store.alertAccount;
    if (!validAccount(account)) return undefined;
    let id = alertChannel?.account === account ? alertChannel.id : ChannelStore.getDMFromUserId(account);
    if (!id) {
        const response = await (RestAPI as any).post(internalRequest({ url: "/users/@me/channels", body: { recipient_id: account } }));
        id = response?.body?.id;
    }
    if (id) alertChannel = { account, id };
    return id;
}

/** The morning summary: what is going on, sent once a day in the hour you chose. */
export function sendSummaryIfDue(now = Date.now()) {
    if (!summaryDue(settings.store.alertSummaryHour, getState().summaryDay, now)) return;
    setState({ ...getState(), summaryDay: dayKey(now) });
    sendAlert("Good morning", todayCard(getState(), now), "important", true);
}

/** the live card: one message, posted without a buzz and then edited, at most once a minute and only when it changed */
const LIVE_MS = 60_000;
let liveCard: { channelId?: string; messageId?: string; at: number; content?: string; } | undefined;

export async function refreshLiveCard(now = Date.now()) {
    if (!settings.store.alertLive || !validAccount(settings.store.alertAccount) || (liveCard && now - liveCard.at < LIVE_MS)) return;
    // marked first, so a slow answer can't start a second one
    liveCard = { ...liveCard, at: now };
    try {
        const channelId = await alertChat();
        if (!channelId) return;
        const toy = settings.store.alertLiveToy && settings.store.toyDevice ? `\n🧸 Toy device: ${deviceStatus()}` : "";
        const content = `📌 **Live status**\n${statusCard(getState(), placeOf(channelId), now)}${toy}`.slice(0, 1900);
        if (content === liveCard.content && liveCard.channelId === channelId) return;
        internalMarks.add(channelId, content, now);
        if (liveCard.messageId && liveCard.channelId === channelId) {
            await (RestAPI as any).patch(internalRequest({ url: `/channels/${channelId}/messages/${liveCard.messageId}`, body: { content } }));
            liveCard = { ...liveCard, content };
        } else {
            const response = await (RestAPI as any).post(internalRequest({
                url: `/channels/${channelId}/messages`,
                body: { content, flags: 4096, nonce: `${now}${Math.floor(Math.random() * 1000)}`, allowed_mentions: { parse: [], replied_user: false } }
            }));
            liveCard = { channelId, messageId: response?.body?.id, at: now, content };
        }
    } catch (error) {
        logger.warn("Could not update the live card", error);
    }
}

async function deliverAlert(text: string) {
    // the phone push never waits for the second account's chat, and neither one can stop the other
    pushEverywhere(text);
    if (!validAccount(settings.store.alertAccount)) return;
    try {
        const id = await alertChat();
        if (!id) return;
        postOwn(id, text);
    } catch (error) {
        logger.warn("Could not send an alert to your second account", error);
        // told on its own, not through notify(), which would try to send this alert there too
        if (!toldUnreachable) showToast({ text: "Voicebox: Your second account couldn't be reached. Open a chat with it once, then try /gag alerttest.", variant: "critical" });
        toldUnreachable = true;
    }
}

/** One test alert, so you can see it arrives. */
export function testAlert(): string {
    if (!validAccount(settings.store.alertAccount) && !pushesOn()) return "Put your second account's id in the plugin settings first (Alerts), or switch on the ntfy addon.";
    sendAlert("Test", "If you can read this, alerts reach this account.", "important", true);
    return settings.store.alertLevel === "off" ? "Test alert sent. Alerts are switched off, so only this one goes." : "Test alert sent.";
}

/** what stopped the last thing, for !why: kept until the next one, and never saved */
let lastWhy: string[] | undefined;

/** Keeps what an effect did and shows what it says, on this screen only. */
function applyFx({ state, notices }: FxStep) {
    if (state !== getState()) setState(state);
    for (const { title, text, by, zap } of notices) {
        alertUser(title, by && by !== "self" ? `${text} (${nameOf(by)})` : text);
        if (zap) jolt();
    }
}

/** The lock's own sound, after a key that turns longer for a longer lock when that is on. */
function lockSound(state: GagState, end: "lock" | "unlock") {
    if (!fxOn(state, "key", Date.now())) return playSound(end);
    turnKey(state.lock ? keyClicks(state.lock.remainingMs) : 2, end);
}

/** Somebody said your name, or answered you. */
export const calledBy = () => part("Effects", () => applyFx(calledFx(getState(), Date.now(), Math.random, keyholderIds())));

/** Says that something was stopped, and offers to explain which rule it was. */
export function blocked(reason: string, channelId?: string) {
    notify(reason, "critical");
    // an explanation that can't be worked out is no reason to let anything through
    lastWhy = part("Explaining what was blocked", () => {
        const state = getState();
        const safe = safewordAvailable();
        const place = placeOf(channelId ?? SelectedChannelStore.getChannelId() ?? "");
        const context = { state, place, now: Date.now(), curfew: settings.store.curfew, name: (id: string) => id === "self" || id === UserStore.getCurrentUser()?.id ? "you" : nameOf(id), safeword: safe };
        return whyLines(whyBlocked(reason, context), safe);
    });
    if (lastWhy) offerWhy(lastWhy);
    part("Effects", () => applyFx(foughtFx(getState(), reason, Date.now(), Math.random)));
}

export const whyCard = (): string => lastWhy ? ["**Why that was blocked**", ...lastWhy.map(line => `- ${line}`)].join("\n") : "Nothing has been blocked since Voicebox started.";

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** a keyholder as you call them: the nickname you gave them in the panel, else their name */
export const nameOf = (userId: string) => settings.store.nicknames?.[userId] || (UserStore.getUser(userId)?.username ?? userId);

export function placeOf(channelId: string): Place {
    const channel = ChannelStore.getChannel(channelId);
    const parentId = channel?.isThread?.() ? channel.parent_id : undefined;
    // a thread is as age-restricted as the channel it hangs from
    const nsfw = !!(channel?.nsfw || (parentId && ChannelStore.getChannel(parentId)?.nsfw));
    return { channelId, guildId: channel?.guild_id ?? null, parentId, nsfw, keyholderDm: isKeyholderDm(channelId), dmWith: dmPartner(channelId) };
}

export function scopeFor(kind: ScopeKind, place: Place): Scope {
    if (kind === "server" && place.guildId) return { kind, id: place.guildId };
    return kind === "everywhere" ? { kind } : { kind: "channel", id: place.channelId };
}

function rules(): Rules {
    const s = settings.store;
    return {
        forbidden: splitList(s.forbiddenWords),
        forbiddenAction: s.forbiddenAction as Rules["forbiddenAction"],
        ending: s.requiredEnding.trim(),
        opening: s.requiredOpening.trim() || undefined,
        slowSeconds: s.slowModeSeconds,
        wordLimit: s.wordLimit,
        ration: s.messageRation,
        letters: s.letterRation,
        protocol: PROTOCOLS.filter(p => s[PROTOCOL_SETTINGS[p]]),
        title: s.requiredTitle.trim() || undefined
    };
}

export function customGag(): CustomGag {
    return {
        swaps: splitList(settings.store.customSwaps)
            .map(pair => pair.split("=").map(p => p.trim()))
            .filter((pair): pair is [string, string] => pair.length === 2 && !!pair[0]),
        fillers: splitList(settings.store.customFillers)
    };
}

export function outgoingConfig(): OutgoingConfig {
    return {
        rules: rules(),
        custom: customGag(),
        speech: { numbers: settings.store.gagNumbers, punctuation: settings.store.gagPunctuation, reach: splitList(settings.store.gagReach).map(name => name.toLowerCase()) },
        tires: settings.store.tiredMouth,
        vocabulary: splitList(settings.store.vocabulary),
        limit: UserStore.getCurrentUser()?.premiumType === 2 ? 4000 : 2000,
        excluded: splitList(settings.store.excludedPlaces),
        phrases: splitList(settings.store.phrasebook),
        keyholders: keyholderIds(),
        tag: settings.store.collarTag && getState().collar ? collarLine(nameOf(getState().collar!)) : undefined,
        curfew: settings.store.curfew,
        noEdits: settings.store.noEdits,
        wearers: settings.store.ownCommands ? Object.keys(settings.store.wearers) : [],
        keep: keyholderNames(),
        toyWords: settings.store.toyWords,
        toyWordsNsfw: settings.store.toyWordsNsfw,
        toysPaused: screenShared(),
        careDrainHours: settings.store.careDrainHours
    };
}

/**
 * Your keyholders' names are never garbled. They stay the names first seen, so that nobody can
 * free a word by renaming themselves after it.
 */
function keyholderNames(): string[] {
    const known = settings.store.keyholderNames ?? {};
    const unseen = keyholderIds().filter(id => !known[id]).flatMap(id => {
        const user = UserStore.getUser(id) as { username?: string; globalName?: string; } | undefined;
        const names = [user?.username, user?.globalName].filter((name): name is string => !!name);
        return names.length ? [[id, names] as const] : [];
    });
    if (unseen.length) saveKeyholderNames({ ...known, ...Object.fromEntries(unseen) });
    return keyholderIds().flatMap(id => settings.store.keyholderNames?.[id] ?? []);
}

/**
 * A collar whose holder isn't your keyholder any more has nobody to take it off, so it goes with everything on it,
 * and so does a call they were waiting on. True if a collar came off.
 */
export function dropOrphanCollar(): boolean {
    const { collar, call } = getState();
    if (call && !(call.by in settings.store.keyholders)) setState({ ...getState(), call: undefined });
    // the other of your pair stops being an owner once they're no longer your keyholder
    const co = getState().collarCo;
    if (co && !(co in settings.store.keyholders)) setState({ ...getState(), collarCo: undefined });
    const co2 = getState().collarCo2;
    if (co2 && !(co2 in settings.store.keyholders)) setState({ ...getState(), collarCo2: undefined });
    // a collar of your own is yours to take off
    if (!collar || collar in settings.store.keyholders || collar === UserStore.getCurrentUser()?.id) return false;
    setState({ ...getState(), ...noCollar() });
    return true;
}

export const keyholderIds = () => Object.keys(settings.store.keyholders);

/** How many keys a lock takes: only as many as there are keyholders who can turn one. */
export function lockKeys(): { twoKeys: boolean; keys: number; } {
    const s = settings.store;
    const able = keyholderIds().filter(id => s.keyholders[id].release).length;
    return { twoKeys: (s.twoKeys || s.threeKeys) && able >= 2, keys: s.threeKeys && able >= 3 ? 3 : 2 };
}

export function lockDefaults(level: LockLevel, place: Place): ReturnType<CommandConfig["lockDefaults"]> {
    const s = settings.store;
    const usesBlockers = level === "helpless" || s.blockersInStrict;
    const blockers = BLOCKERS.filter(b => usesBlockers ? s[BLOCKER_SETTINGS[b]] : b === "links" && s.blockLinksInStrict);
    const phrase = s.workPhrase.trim();
    return {
        hardMs: s.hardReleaseHours * HOUR,
        scope: scopeFor(s.lockScope as ScopeKind, place),
        excluded: splitList(s.excludedPlaces),
        blockers,
        confinement: splitList(s.confinementChannels),
        rules: rules(),
        penalties: {
            ungagMin: s.penaltyUngagMinutes,
            otherDeviceMin: s.penaltyDeviceMinutes,
            switchOffMin: s.penaltySwitchOffMinutes,
            forbiddenMin: s.penaltyForbiddenMinutes,
            blockedMin: s.penaltyBlockedMinutes,
            ruleMin: s.penaltyRuleMinutes,
            unmuteMin: s.penaltyUnmuteMinutes,
            confinementMin: s.penaltyConfinementMinutes,
            capMin: s.penaltyCapMinutes,
            escalate: s.penaltyEscalate,
            effect: s.penaltyEffect as PenaltyEffect,
            effectMin: s.penaltyEffectMinutes,
            effectEvery: s.penaltyEffectEvery,
            ladder: s.penaltyLadder,
            phoneLeash: s.phoneLeash,
            burstSec: s.strikeBurstSeconds,
            fadeMin: s.strikeFadeMinutes
        },
        ...lockKeys(),
        creepMs: s.creepMinutes * MINUTE,
        tunnel: s.tunnelVision,
        noSafeword: !!getState().safewordOff,
        peekAllowed: level === "strict" || s.allowPeek,
        custom: customGag(),
        vocabulary: splitList(s.vocabulary),
        shuffleMs: s.shuffleMinutes * MINUTE,
        surprise: {
            everyMs: s.surpriseMinutes * MINUTE,
            durationMs: s.surpriseDurationMinutes * MINUTE,
            kinds: SURPRISES.filter(kind => s[SURPRISE_SETTINGS[kind]])
        },
        work: { phrase, lines: phrase ? s.workLines : 0, rewardMs: s.workRewardMinutes * MINUTE },
        hasKeyholders: keyholderIds().length > 0
    };
}

/** your side of the collar contract, as your settings stand now */
function contractTerms(): CommandConfig["contract"] {
    const s = settings.store;
    const perms = s.keyholders[getState().collar ?? ""];
    return {
        may: perms ? PERMISSION_NAMES.filter(name => perms[name]) : [], holderOnly: s.collarHolderOnly, report: s.collarReport,
        maxDays: s.collarMaxDays, pingPull: s.pingPull, takeBacks: !s.noTakeBacks
    };
}

/** your looks for cards, and what an addon has to add to the status */
export function cardLooks() {
    const s = settings.store;
    setIconTheme(s.cardIcons);
    const chaster = chasterStatus();
    return { title: s.cardTitle, petName: s.petNameCards, extra: chaster ? [chaster] : [], careHours: s.careDrainHours };
}

/** how often you use each of your commands */
export function countUse(name: string) {
    const usage = getState().usage ?? {};
    setState({ ...getState(), usage: { ...usage, [name]: (usage[name] ?? 0) + 1 } });
}

export function commandConfig(place: Place): CommandConfig {
    const s = settings.store;
    const looks = cardLooks();
    return {
        cardTitle: looks.title,
        petNameCards: looks.petName,
        cardExtra: looks.extra,
        shortInServers: s.shortInServers,
        profileTests: s.profileShareScores ? readTests(s.profileTests) : [],
        contract: contractTerms(),
        petAccessories: s.petAccessories,
        petTreat: s.petTreat,
        careDrainHours: s.careDrainHours,
        defaultGag: defaultGag(),
        intensity: s.intensity,
        helplessDefaultMs: s.helplessDefaultMinutes * MINUTE,
        sharedCooldownMs: s.sharedCooldownMinutes * MINUTE,
        sharedCapMs: s.sharedCapMinutes * MINUTE,
        creepMs: s.creepMinutes * MINUTE,
        holderOnly: s.collarHolderOnly,
        collarPair: s.collarPair,
        collarMaxMs: s.collarMaxDays * DAY,
        addonIntents: s.addonIntents,
        shareMood: s.shareMood,
        holders: keyholderIds(),
        twoPerson: s.twoPerson,
        ownCommands: s.ownCommands,
        vow: s.collarVow?.trim() || undefined,
        presets: s.presets,
        lockDefaults: level => lockDefaults(level, place)
    };
}

/** Locks only start when the second net is in place; a silent half-lock is worse than none. */
export function lockBlocker(): string | null {
    if (!running) return "The plugin isn't running.";
    if (!isGuardAttached()) return "The network guard isn't attached, so a lock couldn't be enforced. Restart Discord; if it stays, Discord has changed.";
    return null;
}

/** the ways a piece comes off you by your own doing, each allowed by a keyholder beforehand */
const OPENS = new Set(["struggle", "untie", "unbuckle"]);
export const COLLAR_HELD = "Your collar: only your keyholders take things off you.";

/** a command waiting for a second keyholder's yes: who asked, and when */
let pendingTwo: { command: Command; actor: Extract<Actor, { kind: "keyholder"; }>; at: number; } | undefined;

/** The second yes some commands need, as the wearer listed them. Returns what to answer, or null when the command goes on as normal. */
function twoPersonGate(command: Command, actor: Extract<Actor, { kind: "keyholder"; }>, place: Place): Outcome | null {
    const now = Date.now();
    const none = (reply: string): Outcome => ({ state: getState(), reply, refused: true });
    if (command.name === "agree") {
        const held = pendingTwo;
        if (!held || now - held.at > TWO_PERSON_MS) {
            pendingTwo = undefined;
            return none("Nothing is waiting for a second keyholder.");
        }
        if (held.actor.id === actor.id) return none("A second keyholder has to agree, not the one who asked.");
        const first = settings.store.keyholders[held.actor.id];
        if (!first) {
            pendingTwo = undefined;
            return none("The one who asked is no longer a keyholder.");
        }
        // whoever agrees has to be allowed it too, or their yes is worth nothing
        const check = executeCommand({ state: getState(), command: held.command, actor, place, now, config: commandConfig(place), newId, rng: Math.random });
        if (check.refused) return none("You aren't allowed that yourself, so your yes doesn't count.");
        pendingTwo = undefined;
        return runCommand(held.command, { kind: "keyholder", id: held.actor.id, perms: first }, place, undefined, true);
    }
    // putting a riddle away, or asking after one, takes nothing off them
    if (command.name === "riddle" && !command.riddle) return null;
    if (!needsSecond(settings.store.twoPerson, command.name) || keyholderIds().length < 2) return null;
    pendingTwo = { command, actor, at: now };
    return { state: getState(), reply: `That needs a second keyholder: they send \`!agree\` within ${TWO_PERSON_MS / MINUTE} minutes.` };
}

/** a command a keyholder set to wait, run now as them with what they may do now */
function runQueued(waiting: Queued) {
    const perms = settings.store.keyholders[waiting.by];
    const parsed = parseCommand(waiting.line);
    if (!perms || !parsed?.ok) return;
    const outcome = runCommand(parsed.command, { kind: "keyholder", id: waiting.by, perms }, placeOf(ChannelStore.getDMFromUserId(waiting.by) ?? "0"));
    alertUser(`${nameOf(waiting.by)}'s !${parsed.command.name} ran`, outcome.reply);
}

const THEIR_PERMISSION: Partial<Record<string, keyof Permissions>> = { gags: "adjust", lock: "lock", rules: "rules", penalties: "punish" };

/** "!config": a keyholder changes one of your settings, if you let them. */
const GROUP_ABOUT: Record<string, string> = { gags: "which gag and how strong", lock: "locks, timers and keys", rules: "what they must or must not type", penalties: "what breaking a rule costs" };
const PERMISSION_LABEL: Partial<Record<string, string>> = { adjust: "Adjust", lock: "Lock", rules: "Rules", punish: "Punish" };
const theirKeys = (group: string) => Object.keys(OWN_SETTINGS).filter(k => OWN_SETTINGS[k].group === group && holderMaySet(k));
const aboutSetting = (key: string): string => asTheirs((settings as any).def?.[key]?.description ?? "");
const settingRow = (key: string) => `- \`${key}\` **${showValue(key, (settings.store as any)[key], false)}** · ${aboutSetting(key)}`;

/** "!config", "!config rules" and "!config find x": what there is to change, in words. */
function configList(command: Command, state: GagState, by: string): string | null {
    if (command.find) {
        const found = searchSettings(command.find).filter(holderMaySet).slice(0, 20);
        return found.length ? [`**Settings with "${command.find}"**`, ...found.map(settingRow)].join("\n") : `Nothing you can change has "${command.find}" in its name.`;
    }
    if (command.group) {
        if (!THEIR_PERMISSION[command.group]) return null;
        return [`**${command.group}**: ${GROUP_ABOUT[command.group]} (needs ${PERMISSION_LABEL[THEIR_PERMISSION[command.group]!]})`, ...theirKeys(command.group).map(settingRow),
            "-# `!config <name>` shows what one takes, `!config <name> <value>` changes it"].join("\n");
    }
    return [
        "**What you can change**",
        ...Object.keys(THEIR_PERMISSION).map(g => `- \`!config ${g}\`: ${GROUP_ABOUT[g]} (${theirKeys(g).length} settings, needs ${PERMISSION_LABEL[THEIR_PERMISSION[g]!]})`),
        `- \`!config safeword on|off\`: their safeword, now ${safewordWorks(state) ? "on" : "off"}; ${safewordRule(state, by)} (needs Lock)`,
        "- `!config find penalty` searches the names",
        "-# While they are locked or collared, only whoever holds it can make things easier"
    ].join("\n");
}

/** when this keyholder may switch the safeword, as things are now */
function safewordRule(state: GagState, id: string): string {
    if (state.collar) return !holdsCollar(state, id) ? "only an owner of their collar can now" : settings.store.ownerSafeword ? "at any time, as an owner of their collar" : "on at any time, off only while they are free";
    if (state.lock) return state.lock.startedBy === id ? "on now, off only while they are free" : "only whoever locked them can now";
    return "while they are free";
}

function configByHolder(command: Command, actor: Extract<Actor, { kind: "keyholder"; }>): Outcome {
    const state = getState();
    const refuse = (reply: string): Outcome => ({ state, reply, refused: true });
    if (!actor.perms.settings) return refuse("You don't have the \"settings\" permission.");
    const key = command.setting;
    if (!key) {
        const card = configList(command, state, actor.id);
        return card ? { state, reply: card } : refuse("!config takes gags, lock, rules or penalties.");
    }
    if (!holderMaySet(key)) return refuse(`\`${key}\` is theirs alone to change.`);
    const value = command.settingValue;
    const now = (key === SAFEWORD ? safewordWorks(state) : (settings.store as any)[key]);
    const show = (v: any) => key === SAFEWORD ? (v ? "on" : "off") : showValue(key, v, false);
    if (value === undefined) {
        if (key === SAFEWORD) return { state, reply: `\`safeword\` is ${show(now)}: on lets them release everything with !safeword. You can switch it: ${safewordRule(state, actor.id)}.` };
        const spec = OWN_SETTINGS[key];
        const takes = spec.kind === "switch" ? "on or off" : spec.kind === "choice" ? spec.options.join(", ")
            : spec.kind === "number" ? spec.max === undefined ? `a whole number of at least ${spec.min}` : `${spec.min} to ${spec.max}` : "text";
        return { state, reply: `\`${key}\` is **${show(now)}**. ${aboutSetting(key)}\nTakes ${takes}. Needs ${PERMISSION_LABEL[THEIR_PERMISSION[spec.group]!]}.` };
    }
    // a setting also needs the permission its group goes with
    const needed = THEIR_PERMISSION[key === SAFEWORD ? "lock" : OWN_SETTINGS[key].group]!;
    if (!actor.perms[needed]) return refuse(`You don't have the "${needed}" permission.`);
    // while a lock or collar is on, only whoever holds it makes things easier
    const held = !!state.lock || !!state.collar;
    const theirs = state.collar ? holdsCollar(state, actor.id) : state.lock?.startedBy === actor.id;
    if (held && !theirs && !changeAllowed(key, now, value)) {
        if (key === SAFEWORD) return refuse(`While they are ${state.collar ? "collared, only an owner of their collar" : "locked, only whoever locked them"} can switch their safeword.`);
        return refuse("Only whoever holds their lock or collar may ease that.");
    }
    if (key === SAFEWORD) {
        // an owner of the collar switches it whenever they like; whoever locked them can always give it back
        const anyTime = theirs && (value === true || (!!state.collar && settings.store.ownerSafeword));
        const problem = setSafeword(value as boolean, anyTime);
        if (problem) return refuse(state.collar && theirs
            ? "They chose that their safeword is only switched off while they are free. You can switch it on at any time."
            : "Their safeword can only be switched off while they aren't gagged, restrained or collared.");
    } else {
        (settings.store as any)[key] = value;
        syncRestraints();
        syncIdentity();
    }
    alertUser(key === SAFEWORD ? "Safeword" : "Settings", key === SAFEWORD ? `${nameOf(actor.id)} switched your safeword ${show(value)}. ${value ? "/safeword releases everything." : "Your keyholders, timers and the hard release still end things."}` : `A keyholder changed \`${key}\`.`);
    const done = key === SAFEWORD ? `Safeword ${show(value)}.` : `\`${key}\` is now ${show(value)}.`;
    return { state: getState(), reply: done };
}

export function runCommand(command: Command, actor: Actor, place: Place, picture?: string, skipGate = false): Outcome {
    session.commands++;
    // one road for the safeword, so the toggle and the keyholder notice always apply
    if (command.name === "safeword" && actor.kind === "self") {
        safeword();
        return { state: getState(), reply: "" };
    }
    if (actor.kind === "keyholder" && !skipGate) {
        const held = twoPersonGate(command, actor, place);
        if (held) return held;
    }
    if (actor.kind === "keyholder") noteHolder(actor.id);
    if (command.name === "config" && actor.kind === "keyholder") return configByHolder(command, actor);
    if (command.name === "alerts") syncAlertLog();
    if (actor.kind === "self" && actor.typed) countUse(command.name);
    const before = getState();
    // whose macros these are: a keyholder's, or your own typed ones
    const sender = actor.kind === "keyholder" || actor.typed ? actor.id : undefined;
    const macros = sender ? settings.store.macros?.[sender] : undefined;
    const outcome = executeCommand({
        state: before, command, actor, place, now: Date.now(),
        config: { ...commandConfig(place), macros: macros && { ...macros } }, newId, rng: Math.random, picture
    });
    if (outcome.macros && sender) saveMacros(sender, outcome.macros);
    // a macro given to another of your keyholders: theirs to run with what they may do
    if (outcome.macroCopy && actor.kind === "keyholder") {
        const { to, name, lines } = outcome.macroCopy;
        const theirs = settings.store.macros?.[to] ?? {};
        // never over one they already have, and never past their limit
        if (name in theirs) return { state: before, reply: "They already have a macro by that name.", refused: true };
        if (to in settings.store.keyholders && Object.keys(theirs).length < 20) saveMacros(to, { ...theirs, [name]: lines });
    }
    // a number from the menu answers as its command would by itself
    if (outcome.run) {
        return command.name === "menu" || command.name === "surprise" ? { ...runCommand(outcome.run[0], actor, place, picture), as: outcome.run[0].name }
            : runMacro(outcome.run, actor, place, picture);
    }

    if (!before.lock && outcome.state.lock) {
        const problem = lockBlocker();
        if (problem) return { state: before, reply: problem, refused: true };
    }
    // a struggle is the one way a piece comes off you under a collar, and only a keyholder allows it
    // (typed commands are judged where they run, when they're allowed to do more)
    if (actor.kind === "self" && !(actor.typed && settings.store.ownCommands) && !OPENS.has(command.name) && before.collar && loosens(before, outcome.state))
        return { state: before, reply: COLLAR_HELD, refused: true };
    if (outcome.state.restraints.ptt && !before.restraints.ptt && !hasTalkKey())
        return { state: before, reply: "A push-to-talk lock needs a push-to-talk key first (Voice settings).", refused: true };

    setState(outcome.state);
    // words a keyholder chose, shown to you here and never posted
    if (outcome.notice) alertUser("Your dare", outcome.notice);
    if (outcome.private) alertUser("A riddle", `${outcome.private}  (answer with !solve and your word)`);
    // the wheel spins on your own screen only, and holds still while it is shared
    if (outcome.wheel && settings.store.putOnMotion && !screenShared())
        showWheel(outcome.wheel.options.map(id => getGag(id)?.label ?? id), outcome.wheel.options.indexOf(outcome.wheel.picked));
    // your stop for toys also ends a pattern the device is playing
    if (command.name === "toy" && command.action === "stop" && !outcome.refused) stopPattern();
    // something an addon is to do, or a dry run of one; what comes back is for your own screen
    if (outcome.addon && !outcome.refused) {
        const asked = outcome.addon;
        void ("test" in asked ? testAddon(asked.test) : runIntent(asked)).then(text => addonHooks.tell(text));
    }
    // a struggle that failed: the piece shakes on your screen
    const shaken = outcome.struggled && pieceOf(outcome.struggled);
    if (shaken && settings.store.putOnMotion) {
        showPiece(pieceImage(shaken), "shake", 0);
        playSound(SOUND_OF.shake);
    }
    const offer = outcome.state.pendingCollar;
    // the vow is shown to you, here only
    if (offer && offer !== before.pendingCollar) alertUser("A collar is offered", `Type this, on its own, where it was offered: ${offer.line}`);
    if (outcome.myColour !== undefined && actor.kind === "keyholder") {
        const { [actor.id]: _, ...others } = settings.store.keyholderColours ?? {};
        saveKeyholderColours(outcome.myColour ? { ...others, [actor.id]: outcome.myColour } : others);
        syncRestraints();
    }
    if (outcome.confirm) engineHooks.askToConfirm(outcome.confirm, place);
    if (outcome.confirmCorner) engineHooks.askCorner(outcome.confirmCorner);
    if (outcome.tug) {
        const { channelId, guildId } = outcome.tug;
        tug(channelId, guildId);
        if (actor.kind === "keyholder") setState(pulled(getState(), channelId, actor.id, Date.now(), guildId));
    }
    if (outcome.preset) savePresets({ ...settings.store.presets, [outcome.preset[0]]: outcome.preset[1] });
    if (outcome.zap) jolt();
    if (outcome.wallpaper) {
        void hangWallpaper(outcome.wallpaper).then(syncRestraints).catch(error => {
            logger.warn("Could not hang a wallpaper", error);
            notify("Their wallpaper couldn't be fetched.", "critical");
        });
    }
    if (outcome.board) void postBoard(place.channelId, BOARD.map(([emoji]) => emoji));
    if (outcome.praise && actor.kind === "keyholder") {
        playSound(outcome.praise);
        showPraise(`${nameOf(actor.id)} ${outcome.praise === "pet" ? "pets" : "scolds"} you`);
    }
    if (outcome.review) outcome.reply = decideReview(outcome.review.n, outcome.review.ok);
    if (outcome.escapeAttempt) penalize("ungag");
    if (!!before.lock !== !!outcome.state.lock) outcome.state.lock ? lockSound(outcome.state, "lock") : lockSound(before, "unlock");
    if (outcome.taskDone) {
        const dm = ChannelStore.getDMFromUserId(outcome.taskDone);
        if (dm) reply(dm, "[Voicebox] I've done the task. Send !approve or !reject.");
        else notify("Open a DM with your keyholder so they can be told.", "critical");
    }
    return outcome;
}

/** A macro's commands, one after another, each as if the sender had sent it. */
function runMacro(commands: Command[], actor: Actor, place: Place, picture?: string): Outcome {
    const done = commands.map(command => runCommand(command, actor, place, picture));
    const replies = done.map(outcome => outcome.reply).filter(Boolean);
    return {
        state: getState(),
        reply: [`Macro: ${done.filter(o => !o.refused).length} of ${done.length} done.`, ...replies].join(" ").slice(0, 1900),
        refused: done.every(outcome => outcome.refused),
        hide: done.some(outcome => outcome.hide)
    };
}

export interface SelfLock {
    level: LockLevel;
    padlock: Padlock;
    durationMs?: number;
    gag: GagSetup;
    /** for a quota padlock */
    quota?: number;
    /** put on with the lock */
    restraints?: Restraint[];
}

/** The wearer's own lock, after they confirmed it. */
export function startSelfLock(lock: SelfLock, place: Place): string | null {
    const state = getState();
    if (state.lock) return "Already locked.";
    const problem = lockBlocker();
    if (problem) return problem;

    const { restraints = [], ...wanted } = lock;
    const request: LockRequest = { ...lockDefaults(lock.level, place), ...wanted, startedBy: "self" };
    const result = createLock(request, Date.now(), newId());
    if (!result.ok) return result.reason;

    const worn = changeRestraints(state, restraints.map(key => [key, true]), Date.now()).state;
    setState({ ...worn, lock: result.value });
    lockSound(getState(), "lock");
    notify(`Locked (${lock.level}). ${result.value.noSafeword ? "Your safeword is off." : "/safeword releases you."}`, "success");
    return null;
}

/** Takes the screen to a chat for a keyholder. Under shackles that isn't one of your own channel changes. */
function bring(channelId: string, guildId?: string, messageId?: string) {
    const state = getState();
    if (effectiveRestraints(state, Date.now()).shackles) setState({ ...state, shackledAt: channelId });
    playSound("tug");
    NavigationRouter.transitionTo(`/channels/${guildId ?? "@me"}/${channelId}${messageId ? `/${messageId}` : ""}`);
}

/** A keyholder pulls the wearer's client over to them. */
function tug(channelId: string, guildId?: string) {
    alertUser("You've been tugged", "Your keyholder pulled you over.");
    bring(channelId, guildId);
}

/** A keyholder reached out, so the screen goes to what they wrote. */
export function pullTo(channelId: string, guildId: string | undefined, messageId: string, by: string) {
    notify(`${nameOf(by)} pinged you.`);
    bring(channelId, guildId, messageId);
    setState(pulled(getState(), channelId, by, Date.now(), guildId));
}

// ---- speech review ----

/** Keeps the message back and asks a keyholder. Returns why it couldn't, or null. */
function holdForReview(channelId: string, content: string, now: number): string | null {
    const state = getState();
    const held = (state.held ?? []).filter(h => now - h.at < REVIEW_MS);
    if (held.length >= REVIEW_LIMIT) return "Too many messages are already waiting for review.";

    const holders = settings.store.keyholders;
    const reviewer = [state.lock?.startedBy ?? "", ...keyholderIds()]
        .find(id => holders[id]?.restrain && ChannelStore.getDMFromUserId(id));
    if (!reviewer) return "No keyholder who may review you has an open DM.";

    const n = (state.heldCount ?? 0) + 1;
    const quoted = content.replaceAll("||", "").slice(0, 1500);
    const question = `[Voicebox review ${n}] For <#${channelId}>:\n||${quoted}||\nReact ✅ or ❌, or send \`!ok ${n}\` / \`!deny ${n}\`.`;
    if (!reply(ChannelStore.getDMFromUserId(reviewer)!, question)) return "Couldn't ask just now. Try again in a moment.";

    setState({ ...getState(), heldCount: n, held: [...held, { n, channelId, content, at: now }] });
    return null;
}

/** Sends an approved message, gagged like any other, or drops a refused one. */
export function decideReview(n: number, ok: boolean): string {
    const state = getState();
    const waiting = state.held?.find(h => h.n === n);
    if (!waiting) return "Nothing is waiting under that number.";
    setState({ ...state, held: state.held!.filter(h => h.n !== n) });
    if (!ok) {
        alertUser("Refused", "Your keyholder refused a message.");
        return `Message ${n} refused.`;
    }

    const now = Date.now();
    const place = placeOf(waiting.channelId);
    const decision = measure("sending", () => processOutgoing(getState(), { place, content: waiting.content, now, reviewed: true }, outgoingConfig()));
    if (decision.action === "block" || decision.action === "hold") {
        alertUser("Approved, but not sent", decision.action === "block" ? decision.reason : "It needs approval again.");
        return `Message ${n} was approved, but another restriction stopped it.`;
    }
    marks.add(waiting.channelId, decision.content, now);
    postThroughGuard(waiting.channelId, decision.content);
    countMessage(place, now);
    if (decision.action === "gag") setState(spendClear(getState(), decision.clearUsed ?? 0, now));
    return `Message ${n} sent.`;
}

/** The chat all your keyholders are in, if you set one and it is there. */
function circleChannel(): string | undefined {
    const id = settings.store.circleChannel.trim();
    return /^\d{15,25}$/.test(id) && ChannelStore.getChannel(id) ? id : undefined;
}

/** A line to every keyholder at once in the circle, each one pinged but not your second account. False when there is no circle. */
export function sayToCircle(content: string, only?: string[]): boolean {
    const channelId = circleChannel();
    if (!channelId) return false;
    const ids = (only ?? keyholderIds()).filter(id => id in settings.store.keyholders && id !== settings.store.alertAccount).slice(0, 10);
    return reply(channelId, `${ids.map(id => `<@${id}>`).join(" ")} ${content}`.trim(), undefined, ids);
}

/** A line to one keyholder that doesn't use up the reply allowance. */
export function sendPlain(userId: string, content: string): boolean {
    // what you set yourself is nobody else's news
    if (userId === UserStore.getCurrentUser()?.id) return false;
    if (sayToCircle(content)) return true;
    const id = userId in settings.store.keyholders ? userId : keyholderIds()[0];
    const dm = id && ChannelStore.getDMFromUserId(id);
    if (!dm) return false;
    postOwn(dm, content);
    return true;
}

// ---- confirming from another device ----

let pending: { run(): string | null; at: number; } | undefined;

/** Something the wearer asked for that needs a yes. Only the latest one is kept, for a minute. */
export function awaitConfirm(outcome: Outcome, place: Place) {
    const { confirm, confirmCorner } = outcome;
    const run = confirmCorner ? () => startSelfCorner(confirmCorner)
        : confirm ? () => startSelfLock({
            level: confirm.level,
            padlock: confirm.padlock ?? "timer",
            durationMs: confirm.durationMs ?? (confirm.level === "helpless" ? settings.store.helplessDefaultMinutes : 30) * MINUTE,
            gag: defaultSetup(confirm.styles)
        }, place) : undefined;
    pending = run && { run, at: Date.now() };
    return !!pending;
}

export function confirmPending(): string {
    const wanted = pending;
    pending = undefined;
    if (!wanted || Date.now() - wanted.at > MINUTE) return "Nothing is waiting to be confirmed.";
    return wanted.run() ?? "Done.";
}

/** The wearer's own corner time, after they confirmed it. */
export function startSelfCorner(ms: number): string | null {
    const problem = lockBlocker();
    if (problem) return problem;
    setState(startCorner(getState(), ms, Date.now(), "command"));
    playSound("lock");
    return null;
}

/** The software broke, so the way out comes back whatever the toggle says. Forgotten on restart. */
let broken = false;

function markBroken(why: string) {
    if (!broken && getState().safewordOff) alertUser("Your safeword works again", why);
    broken = true;
}

export const safewordAvailable = () => broken || safewordWorks(getState());

export const SAFEWORD_HELD = "The safeword can only be switched when you aren't gagged, restrained or collared.";

/** The toggle only moves while nothing at all is on you, unless an owner of your collar moves it (anyTime). */
export function setSafeword(on: boolean, anyTime = false): string | null {
    const state = getState();
    if (!anyTime && isWearing(state, Date.now())) return SAFEWORD_HELD;
    // a lock remembers how it began, so one that is running has to be told as well
    setState({ ...state, safewordOff: !on, lock: state.lock && { ...state.lock, noSafeword: on ? undefined : true } });
    return null;
}

export const PROOF_HELD = "Whether a steel collar outlasts your safeword can only be switched when you aren't gagged, restrained or collared.";

/** Chosen ahead of time, like the safeword switch itself. On unless switched off. */
export function setProofSteel(on: boolean): string | null {
    const state = getState();
    if (isWearing(state, Date.now())) return PROOF_HELD;
    setState({ ...state, proofSteel: on ? undefined : false });
    return null;
}

export const COLLAR_LOCK_HELD = "The collar's lock can only be switched when you aren't gagged, restrained or collared.";

/** Whether your own commands are kept from taking a keyholder's collar off. On unless switched off. */
export function setCollarLock(on: boolean): string | null {
    const state = getState();
    if (isWearing(state, Date.now())) return COLLAR_LOCK_HELD;
    setState({ ...state, collarUnlocked: on ? undefined : true });
    return null;
}

export function defaultSetup(styles: string[] = []): GagSetup {
    return { ...resolveLayers(styles, defaultGag()), intensity: settings.store.intensity };
}

/** Works even while the plugin is switched off, when the stored lock has to be read first. */
export function safeword() {
    if (running) return tryRelease();
    loadState()
        .catch(error => logger.error("Could not read the lock before releasing it", error))
        .finally(tryRelease);
}

function tryRelease() {
    if (!safewordAvailable()) return notify("Your safeword is switched off.", "critical");
    const before = getState();
    releaseNow();
    if (settings.store.tellOnSafeword && isWearing(before, Date.now())) tellKeyholders(before.lock?.startedBy);
}

/** The keyholder who locked you first, then the others, in whichever DMs are open. */
function tellKeyholders(first = "self") {
    if (sayToCircle(`[Voicebox] I used my safeword.${getState().collar ? " My steel collar stays." : ""}`)) return;
    const ids = [...new Set([first, ...keyholderIds()])].filter(id => id in settings.store.keyholders);
    const channels = ids.map(id => ChannelStore.getDMFromUserId(id)).filter(Boolean).slice(0, 3);
    const stayed = getState().collar ? " My steel collar stays." : "";
    channels.forEach(channelId => reply(channelId!, `[Voicebox] I used my safeword.${stayed}`));
}

/** what a code typed after the safeword says when nothing needs ending */
const NOTHING_ON = "Nothing is on you, so your code is kept.";

/** Your emergency code: it ends everything once, whatever the safeword's switch says. Returns what happened. */
export function tryEmergency(code: string): string {
    const before = getState();
    const now = Date.now();
    if (!isWearing(before, now)) return NOTHING_ON;
    const result = useEmergency(before, code, now);
    if (!result.ok) {
        setState(result.state);
        return result.reason;
    }
    releaseNow(() => result.state);
    alertUser("Your emergency code is used up", "It ended everything and switched your safeword on. Set a new one in the panel, under Safety.");
    if (settings.store.tellOnSafeword) tellKeyholders(before.lock?.startedBy);
    return safewordResult();
}

/**
 * "!safeword blue-lantern": the safeword with something after it. With the safeword on that is still the safeword; with it
 * off, what follows is tried as the emergency code. Null when it is neither, like "!safeword off".
 */
export function codedSafeword(content: string): string | null {
    const word = /^\s*!safeword\s+(\S[^]*)$/i.exec(content)?.[1].trim();
    if (!word || /^(?:on|off|help)$/i.test(word)) return null;
    if (!safewordAvailable()) {
        try {
            return tryEmergency(codeIn(content) ?? "");
        } catch (e) {
            // a way out that fails gives the other one back
            logger.error("Trying the emergency code failed", e);
            markBroken("Your emergency code couldn't be checked.");
            return "Your code couldn't be checked, so your safeword is on again: type !safeword.";
        }
    }
    safeword();
    return safewordResult();
}

/** Sets your emergency code, or takes it away. Says what went wrong, if anything. */
export function setEmergencyCode(code: string | undefined): string | null {
    const result = setEmergency(getState(), code, newId(), Date.now());
    if (!result.reason) setState(result.state);
    return result.reason ?? null;
}

function releaseNow(release = () => releaseEverything(getState(), Date.now(), broken)) {
    // each step stands alone: nothing here may be able to stop the release
    const steps = [
        // whatever was left off gets another try, so what it holds can be given back
        () => wakeParts(),
        () => stopPattern(),
        () => setState(release()),
        () => dropHeld(),
        () => engineHooks.setRequired(false),
        () => clearRestraints(),
        () => marks.clear(),
        () => hideWhy()
    ];
    for (const step of steps) {
        try {
            step();
        } catch (error) {
            logger.error("A safeword step failed", error);
        }
    }
    notify(safewordResult(), "success");
}

/** What the safeword just did, said truthfully when a collar was chosen to outlast it. */
export const safewordResult = () => getState().collar
    ? "Safeword: everything is released except your steel collar. Removing its holder as keyholder takes it off."
    : "Safeword: everything is released.";

export function penalize(kind: PenaltyKind) {
    const now = Date.now();
    if (now - (lastPenalty.get(kind) ?? 0) < PENALTY_GAP_MS) return;
    const result = addPenalty(getState(), kind, now);
    // part of a burst: no strike, but remember the burst is still going
    if (!result.applied) return setState(result.state);

    lastPenalty.set(kind, now);
    setState(result.state);
    playSound("penalty");
    notify(result.summary, "critical");
}

export function writeOffLines(): string {
    const result = workOff(getState(), Date.now());
    if (!result.ok) return result.reason;
    setState(result.value.state);
    return `Worked off ${formatDuration(result.value.removedMs)}.`;
}

/**
 * The plugin's answers, slowly: one that follows closely on another in the same chat waits its turn.
 * Returns false when there were too many this minute to send it at all.
 */
export function reply(channelId: string, content: string, to?: { id: string; guildId?: string | null; refused?: boolean; }, mention?: string[]): boolean {
    const { refused, ...target } = to ?? { id: "" };
    // every answer in one look; a long card goes out in parts, cut at a header
    return splitCard(dress(content, refused)).map(part => replyPart(channelId, part, to ? target : undefined, mention)).every(Boolean);
}

function replyPart(channelId: string, content: string, to?: { id: string; guildId?: string | null; }, mention?: string[]): boolean {
    const now = Date.now();
    while (replyTimes.length && now - replyTimes[0].at > MINUTE) replyTimes.shift();
    if (replyTimes.length >= REPLY_LIMIT) {
        notify("A message to your keyholder was skipped: too many at once.", "critical");
        return false;
    }

    session.replies++;
    const previous = replyTimes.filter(r => r.channelId === channelId).pop();
    const at = previous ? Math.max(now, previous.at + REPLY_GAP_MS) : now;
    replyTimes.push({ at, channelId });
    if (at === now) postOwn(channelId, content, to, mention);
    else {
        const waiting = setTimeout(() => {
            waitingReplies.delete(waiting);
            postOwn(channelId, content, to, mention);
        }, at - now);
        waitingReplies.add(waiting);
    }
    return true;
}

/** The wearer asks to be let off. A message to the keyholder, at most once per quarter hour. */
export function askMercy(): string {
    const state = getState();
    const { lock } = state;
    if (!lock) return "Nothing is locked.";

    const holders = settings.store.keyholders;
    const target = holders[lock.startedBy]?.release ? lock.startedBy : keyholderIds().find(id => holders[id].release);
    if (!target) return "No keyholder can release you.";

    const now = Date.now();
    const wait = MERCY_GAP_MS - (now - (lock.lastMercyAt ?? 0));
    if (wait > 0) return `You can ask again in ${formatDuration(wait)}.`;
    const releasers = keyholderIds().filter(id => holders[id].release);
    const inCircle = circleChannel() ? sayToCircle("[Voicebox] I'm asking for mercy. Mention me and send !unlock to release me, or !forgive to ease off.", releasers) : false;
    const dm = ChannelStore.getDMFromUserId(target);
    if (!inCircle && !dm) return "Open a DM with your keyholder first, then ask again.";

    if (inCircle) {
        setState({ ...getState(), lock: { ...lock, lastMercyAt: now } });
        return "Asked your keyholders for mercy, in the circle.";
    }
    if (!reply(dm!, "[Voicebox] I'm asking for mercy. Reply !unlock to release me, or !forgive to ease off."))
        return "Not sent. Try again in a moment.";
    setState({ ...getState(), lock: { ...lock, lastMercyAt: now } });
    return `Asked ${nameOf(target)} for mercy.`;
}

/** quiet: the keyholder hears about it later, in a summary */
export function recordTamper(text: string, penalty?: PenaltyKind, quiet = false) {
    setState(addEvent(getState(), text, Date.now()));
    if (penalty) penalize(penalty);

    const { lock } = getState();
    if (quiet || !lock || lock.startedBy === "self" || !settings.store.tellKeyholder) return;
    const dm = ChannelStore.getDMFromUserId(lock.startedBy);
    if (dm) reply(dm, `[Voicebox] ${text}`);
}

export function processMessage(message: OutgoingMessage): Decision {
    const decision = measure("sending", () => processOutgoing(getState(), { ...message, lastSentAt }, outgoingConfig()));
    if (decision.action === "block" && decision.penalty) penalize(decision.penalty);
    if (decision.action === "hold") {
        const problem = holdForReview(message.place.channelId, message.content, message.now);
        return { action: "block", reason: problem ?? "Held for your keyholder to review." };
    }
    const typed = [...message.content].length;
    if (decision.action === "pass" && decision.counted) countMessage(message.place, message.now, typed);
    if (decision.action === "gag" && decision.tagOnly) {
        // nothing was gagged: only what it spends is counted
        if (decision.counted) countMessage(message.place, message.now, typed);
        if (decision.forbidden) penalize("forbidden");
    } else if (decision.action === "gag" && !message.isTitle) {
        lastSentAt = message.now;
        playSound("gag");
        if (!message.isEdit) countMessage(message.place, message.now, typed);
        const spent = spendClear(getState(), decision.clearUsed ?? 0, message.now);
        const worn = activeGag(spent, message.place, message.now);
        const state = worn ? noteMonth(spent, worn.gag, message.now) : spent;
        setState({ ...state, log: { ...state.log, messages: state.log.messages + 1 } });
        if (decision.forbidden) penalize("forbidden");
    }
    return decision;
}

/** For the ration, the inflatable gag, the bark collar and anything else a message uses up. */
export function countMessage(place: Place, now: number, length = 0) {
    const state = getState();
    const base = activeGag(state, place, now)?.lock?.rules ?? rules();
    const { state: next, barked } = recordSend(state, effectiveRules(state, base, now).ration ?? 0, now, place.channelId, length);
    // a new chat is one more on a collar's leash; a keyholder's DM is never counted
    const counted = place.keyholderDm || listsPlace(splitList(settings.store.excludedPlaces), place) ? next : reached(next, place.channelId, now);
    setState(counted);
    if (barked) {
        playSound("bark");
        notify("Bark collar: your gag tightened.", "critical");
    }
}

const isAnythingActive = () => !!getState().lock || getState().soft.length > 0 || !!cornered(getState(), Date.now());

/**
 * What goes with words you send: your pet's sound, and the mystery rule watching. Judged here and nowhere
 * else, so a message is only ever counted once.
 */
function asSpoken(content: string, place: Place, now: number) {
    if (/^\s*[!/]/.test(content) || listsPlace([...splitList(settings.store.excludedPlaces), ...getState().lock?.excluded ?? []], place)) return;
    part("Effects", () => applyFx(saidFx(getState(), content, now, Math.random, keyholderIds())));
    const { petType } = getState();
    if (petType) playSound(PET_KINDS[petType].sound);
    if (!mysteryBroken(getState(), content)) return;
    const { state, told } = mysteryBreak(getState(), now);
    setState(state);
    penalize("mystery");
    notify(told ?? "You broke the mystery rule.", "critical");
}

/** With collar and cuffs joined, the first press only gets your hand there. */
const PRESS_MS = 5000;
let pressed: { channelId: string; at: number; } | undefined;
function pressTwice(channelId: string, content: string, now: number): boolean {
    const state = getState();
    if (/^\s*[!/]/.test(content) || listsPlace([...splitList(settings.store.excludedPlaces), ...state.lock?.excluded ?? []], placeOf(channelId))
        || !chained(state, effectiveRestraints(state, now), now)) return false;
    const again = pressed?.channelId === channelId && now - pressed.at <= PRESS_MS;
    pressed = again ? undefined : { channelId, at: now };
    return !again;
}

/** Shared by the send and edit hooks. Returns { cancel: true } to stop the message. */
function handleTyped(channelId: string, message: { content: string; }, extra: Partial<OutgoingMessage> & { reference?: unknown; }) {
    if (message.content.trim().toLowerCase() === "!safeword") {
        safeword();
        return { cancel: true };
    }
    // a code is never sent, right or wrong
    const coded = codedSafeword(message.content);
    if (coded !== null) {
        notify(coded);
        return { cancel: true };
    }
    try {
        const original = message.content;
        const now = Date.now();
        // our own output coming past again; the network guard still checks the blockers
        if (marks.has(channelId, original, now)) return;
        if (!extra.isEdit && engineHooks.ownCommand(channelId, original)) return { cancel: true };

        if (!extra.isEdit && pressTwice(channelId, original, now)) {
            playSound("clink");
            notify("Joined cuffs: press send again to get it out.");
            return { cancel: true };
        }
        const decision = processMessage({ place: placeOf(channelId), content: original, now, ...extra });
        if (decision.action === "block") {
            playSound("denied");
            blocked(decision.reason, channelId);
            return { cancel: true };
        }
        // think first: plain messages wait, and leave later by themselves
        const place = placeOf(channelId);
        if (!extra.isEdit) asSpoken(original, place, now);
        if (!extra.isEdit && !extra.hasAttachments && !extra.hasStickers && decision.action !== "hold" && !parseCommand(original)?.ok
            && effectiveRestraints(getState(), now).thinkfirst && !listsPlace(splitList(settings.store.excludedPlaces), place)) {
            const leaving = decision.action === "gag" ? decision.content : original;
            if (decision.action === "gag" && !decision.tagOnly) pendingOriginals.set(`${channelId}\n${leaving.trim()}`, original);
            holdBack(channelId, leaving, extra.reference, () => penalize("pullback"));
            return { cancel: true };
        }
        // counted already, so the second net mustn't count it again
        if (decision.action === "pass" && decision.counted) marks.add(channelId, decision.content, now);
        if (decision.action === "gag") {
            message.content = decision.content;
            marks.add(channelId, decision.content, now);
            // an added action isn't a gag: there is nothing to peek at, and nothing to mark
            if (!decision.tagOnly) pendingOriginals.set(`${channelId}\n${decision.content.trim()}`, original);
            if (pendingOriginals.size > 100) pendingOriginals.delete(pendingOriginals.keys().next().value!);
        }
    } catch (error) {
        // Vencord would send the clear text if this threw, so stop it here instead
        logger.error("Could not gag a message", error);
        if (isAnythingActive()) {
            markBroken("A message couldn't be gagged.");
            blocked("This couldn't be gagged, so it wasn't sent.");
            return { cancel: true };
        }
    }
}

const sendListener: MessageSendListener = (channelId, message, options, props) =>
    handleTyped(channelId, message, {
        hasAttachments: !!props?.hasAttachments, hasStickers: !!options?.stickerIds?.length,
        reference: (options as { replyOptions?: { messageReference?: unknown; }; } | undefined)?.replyOptions?.messageReference
    });

const editListener: MessageEditListener = (channelId, messageId, message) =>
    handleTyped(channelId, message, { isEdit: true, previousContent: MessageStore.getMessage(channelId, messageId)?.content });

function stopListening() {
    removeMessagePreSendListener(sendListener);
    removeMessagePreEditListener(editListener);
}

/**
 * Listeners run in the order they were added. Gagging has to come after plugins that rewrite
 * text, such as TextReplace, or their changes get gagged a second time on the way out.
 */
function listenLast() {
    if (!running) return;
    stopListening();
    addMessagePreSendListener(sendListener);
    addMessagePreEditListener(editListener);
}

/** Ties the original text to the message Discord created from the gagged one. */
export function bindOriginal(messageId: string, channelId: string, content: string) {
    const key = `${channelId}\n${content.trim()}`;
    const original = pendingOriginals.get(key);
    if (original === undefined) return;
    pendingOriginals.delete(key);
    originals.set(messageId, original);
    if (originals.size > 500) originals.delete(originals.keys().next().value!);

    marked.add(messageId);
    if (marked.size > 500) marked.delete(marked.values().next().value!);
    DataStore.set(MARKED_KEY, [...marked]).catch(error => logger.warn("Could not save the message marks", error));
}

export const originalOf = (messageId: string) => originals.get(messageId);
export const wasGagged = (messageId: string) => marked.has(messageId);

export function savePreset(name: string) {
    const state = getState();
    const channelId = SelectedChannelStore.getChannelId();
    const worn = activeGag(state, placeOf(channelId), Date.now())?.gag ?? defaultSetup();
    savePresets({
        ...settings.store.presets,
        [name]: { layers: [...worn.layers], intensity: worn.intensity, restraints: { ...state.restraints } }
    });
}

export function applyPreset(name: string, place: Place): string {
    const preset = settings.store.presets[name];
    if (!preset) return `No preset called "${name}".`;
    const state = getState();
    if (state.lock) return "You're locked; presets can't change that.";

    const gag = { layers: [...preset.layers], intensity: preset.intensity, scope: scopeFor("channel", place) };
    // a preset saved before a restraint existed leaves that one off
    const wanted = { ...noRestraints(), ...preset.restraints };
    // one at a time, so layering and predicaments apply to a preset like to anything else
    const result = changeRestraints(putSoftGag(state, gag), RESTRAINTS.map(key => [key, wanted[key]]), Date.now());
    if (state.collar && loosens(state, result.state)) return COLLAR_HELD;
    if (keptDark(state, result.state)) return DARK_KEPT;
    setState(result.state);
    return [`Preset "${name}" applied here.`, ...result.refused].join(" ");
}

/** Counts time spent unmuted in calls, and with Discord in front, against any budget for them. */
export function meter(activeMs: number, now: number) {
    const state = getState();
    const allowed = allowanceNow(state, now);
    const talking = !!SelectedChannelStore.getVoiceChannelId() && !MediaEngineStore.isSelfMute()
        && (allowed?.voiceMin !== undefined || effectiveRestraints(state, now).talkbudget);
    const watching = allowed?.screenMin !== undefined && document.hasFocus();
    if (talking || watching) setState(spend(state, { voiceMs: talking ? activeMs : 0, screenMs: watching ? activeMs : 0 }, now));
    const call = SelectedChannelStore.getVoiceChannelId();
    if (call && !isExcluded(call)) setState(mirrorCall(getState(), activeMs, now));
}

/** Your own side, once every beat: where the streak starts, the weekly report, places left alone for a while, and what keyholders set to wait. */
function tickMySide(now: number) {
    const before = getState();
    const counted = noteLockLength(before, now);
    if (counted !== before) {
        setState(counted);
        if (before.month && counted.month!.key !== before.month.key && settings.store.weeklyReport) alertUser("Your month", monthCard(counted, now, true));
    }
    if (!getState().streakFrom) setState({ ...getState(), streakFrom: now });
    const week = getState();
    if (!week.weekly) setState(startWeek(week, now));
    else if (weeklyDue(week, now)) {
        if (settings.store.weeklyReport) alertUser("Your week", weeklyCard(week, now));
        setState(startWeek(getState(), now));
    }
    const left = expireExcludes(getState(), now);
    if (left.expired.length) {
        setState(left.state);
        settings.store.excludedPlaces = splitList(settings.store.excludedPlaces).filter(place => !left.expired.includes(place)).join(", ");
    }
    const mine = pruneFx(getState(), id => id in settings.store.keyholders);
    if (mine !== getState()) setState(mine);
    // a riddle goes with the lock it was for, and with the keyholder who set it
    const { riddle, lock } = getState();
    if (riddle && (!lock || !(riddle.by in settings.store.keyholders))) setState({ ...getState(), riddle: undefined });
    const companions = tidyCompanions(getState(), Object.keys(settings.store.keyholders), now);
    if (companions !== getState()) setState(companions);
    const stickered = tickStickers(getState(), now);
    if (stickered !== getState()) setState(stickered);
    // said on your screen only: nothing is posted or sent
    const marked = tickAnniversary(getState(), now);
    if (marked.state !== getState()) setState(marked.state);
    if (marked.said) showNotification({ title: "Voicebox: Anniversary", body: marked.said });
    // reminders and the joint anniversary show on your screen only
    const reminded = dueReminders(getState(), now);
    if (reminded.due.length) {
        setState(reminded.state);
        reminded.due.forEach(text => showNotification({ title: "Voicebox: Reminder", body: text }));
    }
    const sceneEnd = dueScene(getState(), now);
    if (sceneEnd) {
        setState(sceneEnd.state);
        showNotification({ title: "Voicebox: Scene", body: sceneEnd.text });
    }
    const joint = jointAnniversary(getState(), now);
    if (joint) {
        setState(joint.state);
        showNotification({ title: "Voicebox: Anniversary", body: joint.text });
    }
    // what somebody queued is theirs alone: once they are no longer a keyholder, it goes with them
    const waiting = getState().queued;
    if (waiting?.some(q => !(q.by in settings.store.keyholders))) {
        const kept = waiting.filter(q => q.by in settings.store.keyholders);
        setState({ ...getState(), queued: kept.length ? kept : undefined });
    }
    // so does a rule for some places or times
    const rulesHere = getState().condRules;
    if (rulesHere?.some(rule => rule.by !== UserStore.getCurrentUser()?.id && !(rule.by in settings.store.keyholders))) {
        const kept = rulesHere.filter(rule => rule.by === UserStore.getCurrentUser()?.id || rule.by in settings.store.keyholders);
        setState({ ...getState(), condRules: kept.length ? kept : undefined });
    }
    // a game a keyholder started goes with them
    const games = getState().life;
    if ((games?.rps && !(games.rps.by in settings.store.keyholders)) || (games?.memory && !(games.memory.by in settings.store.keyholders))) {
        setState({ ...getState(), life: { ...games, rps: games.rps && games.rps.by in settings.store.keyholders ? games.rps : undefined, memory: games.memory && games.memory.by in settings.store.keyholders ? games.memory : undefined } });
    }
    const due = dueQueued(getState(), now);
    if (due.state !== getState()) setState(due.state);
    due.run.forEach(runQueued);
    engineHooks.bundleTick(now);
}

/** how long the regular beat takes, for the readout in the Health tab */
let beat = noBeat();
export const beatStats = (): Beat => beat;

/** Wearing a gag in, and the gag of the day. Both only ever add to what you wear, or make your own casual gag clearer. */
function tickGagChange(now: number) {
    const s = settings.store;
    const worn = trackWear(getState(), s.gagAdapt as AdaptWay, s.gagAdaptHours, now);
    if (worn !== getState()) setState(worn);
    const mode = s.gagOfDay as DayMode;
    const key = gagDayKey(mode, now, session.startedAt);
    if (!dayGagDue(getState(), mode, key)) return;
    const chosen = pickDayGag(Math.random, splitList(s.gagOfDayPool).map(name => name.toLowerCase()), allGags().map(gag => gag.id), s.gagOfDayMin, s.gagOfDayMax);
    if (!chosen) return;
    setState(putDayGag(getState(), chosen, mode, key, now));
    showNotification({ title: "Voicebox: Gag of the day", body: `${chosen.layers.join(" + ")}, strength ${chosen.intensity}${mode === "daily" ? ", until midnight" : ""}.` });
}

function tick() {
    const started = performance.now();
    try {
        measure("beat", tickBeat);
    } finally {
        beat = noteBeat(beat, performance.now() - started);
    }
}

let lastClock: { wall: number; steady: number; } | undefined;

/** the lock's own clock: the one part that is tried every time, and has a plain one to fall back on */
const CLOCK = "Your lock's timer";

/**
 * Everything the regular beat does, each part by itself (see heal.ts): one that Discord has broken is left off and told,
 * and never keeps the lock from counting down or ending.
 */
function tickBeat() {
    const now = Date.now();
    const pace = { wall: now, steady: performance.now() };
    const jump = clockJump(lastClock, pace);
    lastClock = pace;
    if (jump) part("The notice about your clock", () => alertUser("Clock", jumpLine(jump)));
    const active = Math.min(now - lastTick, MAX_ACTIVE_MS);
    lastTick = now;
    part("Gagging what you type", listenLast, true);
    part("Voice and screen time", () => meter(active, now));
    part("The daily draw and counting", () => {
        const drilled = tickDrills(getState(), now, Math.random);
        setState(drilled.state);
        drilled.notices.forEach(notice => alertUser("Daily draw", notice));
    });
    part("Curses, dares and the jar", () => {
        const conducted = tickConduct(getState(), now, Math.random);
        if (conducted.state !== getState()) setState(conducted.state);
        conducted.events.forEach(event => alertUser(/dare/i.test(event) ? "Dare" : "Curse", event));
    });
    part("Effects", () => applyFx(tickFx(getState(), now, Math.random, keyholderIds())));
    part("Races", () => {
        const raced = tickRace(getState(), now);
        if (raced.state !== getState()) setState(raced.state);
        raced.events.forEach(event => alertUser("Race", event));
    });
    part("Alerts to your phone", () => {
        syncAlertLog();
        sendSummaryIfDue(now);
        flushAlerts(now);
        void refreshLiveCard(now);
    });
    part("Addons", () => tickAddons(now));
    part("The link between plugins", peerTick);
    part("Wearing in and the gag of the day", () => tickGagChange(now));
    part("Your own side", () => tickMySide(now));
    part("Sealed switches", holdSeal);
    part("Dares you accepted", () => checkDare(now));
    part("The obedience ring", () => {
        const ringBy = getState().obedience?.by;
        const ringed = tickObedience(getState(), active, now, !!ringBy && !!settings.store.keyholders[ringBy]?.adjust);
        setState(ringed.state);
        if (ringed.notice) {
            alertUser("Obedience ring", ringed.notice);
            sendPlain(ringed.state.obedience!.by, "[Voicebox] The obedience ring filled.");
        }
    });

    let ticked = part(CLOCK, () => tickState(getState(), now, active), true);
    if (!ticked) {
        ticked = plainTick(getState(), now, active);
        markBroken("Your lock's timer stopped working, so a plain one counts instead.");
    }
    const clock = ticked;
    const events = part("Shuffles and surprises", () => tickEvents(clock, now, Math.random)) ?? { state: clock, notices: [] };
    setState(part("Scheduled gags", () => tickSchedule(events.state, settings.store.schedule, now, {
        defaultGag: defaultGag(),
        intensity: settings.store.intensity,
        excluded: splitList(settings.store.excludedPlaces),
        rng: Math.random
    })) ?? events.state);
    events.notices.forEach(notice => alertUser("Your lock", notice));
    part("Toys", () => advanceToys(now));
    part("Calls, reports and the release line", () => {
        tellReleaseLine();
        dropOrphanCollar();
        checkCall(now);
        const due = report(getState(), now);
        if (due && settings.store.collarReport && sendPlain(getState().collar!, due.text)) setState(due.state);
    });

    part("The network guard", () => {
        if (!ensureGuard() && getState().lock) {
            alertUser("Enforcement was interrupted", "The network guard came off during your lock and was put back.");
            recordTamper("The network guard came off during a lock.");
        }
    }, true);
    // reviews nobody answered are forgotten, words and all
    const { held } = getState();
    if (held?.some(h => now - h.at >= REVIEW_MS)) setState({ ...getState(), held: held.filter(h => now - h.at < REVIEW_MS) });
    syncRestraints();
    part("Your nickname, status and bio", syncIdentity);
}

/** which lock has already been told its time is up */
let toldDue = "";

/** The line that lets you out is shown to you, here only, once the timer ends. */
function tellReleaseLine() {
    const { lock } = getState();
    if (!lock?.releaseLine || lock.remainingMs === null || lock.remainingMs > 0 || toldDue === lock.id) return;
    toldDue = lock.id;
    alertUser("Your time is up", `Send your release line, on its own, to get out: ${lock.releaseLine}`);
}

/** A dare won or lost is told to you and to whoever set it. */
function checkDare(now: number) {
    const by = getState().dare?.by;
    const result = tickDare(getState(), now, !!by && !!settings.store.keyholders[by]?.adjust);
    if (!result.notice) return;
    setState(result.state);
    alertUser("Dare", result.notice);
    sendPlain(by!, `[Voicebox] ${result.notice}`);
}

/** Whether sealed switches are holding your settings right now. */
export const sealedNow = () => !!getState().sealed;

/**
 * Sealed switches: remembers your settings from the moment you're bound with the switch on, and puts
 * back any that have been loosened since. Tighter ones become the new mark. Free again, it forgets.
 */
export function holdSeal() {
    const state = getState();
    const bound = !!state.lock || !!state.collar;
    const store = settings.store as unknown as Record<string, boolean | number | string>;
    const sealed = state.sealed ?? (bound && settings.store.sealedSwitches ? snapshot(store) : undefined);
    if (!bound || !sealed) {
        if (state.sealed) setState({ ...state, sealed: undefined });
        return;
    }
    const next = { ...sealed };
    const undone: string[] = [];
    for (const key of Object.keys(next)) {
        const now = store[key];
        if (now === next[key]) continue;
        if (changeAllowed(key, next[key], now)) next[key] = now;
        else {
            store[key] = next[key];
            undone.push(key);
        }
    }
    setState({ ...getState(), sealed: next });
    if (undone.length) notify(`Sealed switches put back: ${undone.join(", ")}.`, "critical");
}

const snapshot = (store: Record<string, boolean | number | string>) =>
    Object.fromEntries(Object.keys(OWN_SETTINGS).filter(key => store[key] !== undefined).map(key => [key, store[key]]));

/** A call nobody answered costs a strike or corner time, and the holder is told. */
function checkCall(now: number) {
    const { call } = getState();
    const lapsed = missed(getState(), now);
    if (!lapsed) return;
    setState(lapsed.state);
    playSound("penalty");
    notify(lapsed.summary, "critical");
    reply(call!.channelId, "[Voicebox] No answer in time.");
}

function checkHealth() {
    const broken = runHealthChecks().filter(check => !check.ok);
    if (broken.length) alertUser("Something stopped working", broken.map(c => `${c.name}: ${c.detail}`).join(". "));
    // once after an update, what changed
    if (settings.store.showWhatsNew && getState().seenVersion !== VERSION) {
        setState({ ...getState(), seenVersion: VERSION });
        alertUser("What's new", whatsNewCard());
    }
    // one card for what started, when you asked for it
    if (settings.store.startReport) {
        engineHooks.startCard().then(card => card && alertUser("Started", card), error => logger.error("The start card failed", error));
    }
}

/** Presentation: each start takes you to your holder first. Without a DM with them there's nowhere to go. */
function present() {
    const { collar, presentation } = getState();
    const dm = collar && presentation ? ChannelStore.getDMFromUserId(collar) : undefined;
    if (!dm) return;
    setState({ ...getState(), presentDue: true });
    notify("Present yourself: write to your collar's holder first.");
    bring(dm);
}

/** What went on between two states plays its animation, in the colour its holder chose for it. */
function playPutOn(previous: GagState, next: GagState) {
    if (!settings.store.putOnMotion) return;
    const now = Date.now();
    const before = effectiveRestraints(previous, now);
    const after = effectiveRestraints(next, now);
    const wrapping = (state: GagState) => [...state.timed ?? [], ...state.lock?.effects ?? []].some(isWrapping);
    // what went on plays its own move; when nothing did, what came off plays the short release
    const went = chooseAnimation(newPieces(before, after,
        { lock: !previous.lock && !!next.lock, gag: next.soft.length > previous.soft.length, wrap: wrapping(next) && !wrapping(previous) }))
        ?? chooseAnimation(removedPieces(before, after, { lock: !!previous.lock && !next.lock }), "release");
    if (!went) return;
    const gear = (GEAR_PIECES as readonly string[]).includes(went.piece) ? went.piece as GearPiece : undefined;
    showPiece(pieceImage(went.piece, gear && (next.gearColours?.[gear] ?? next.ownGear?.[gear])), went.move, went.more);
    playSound(SOUND_OF[went.move]);
}

/** A collar that reacts moves for an order, a strike, a pull and a task done. */
function react(previous: GagState, next: GagState) {
    if (!next.collar || next.collar !== previous.collar || !fxOn(next, "react", Date.now()) || !settings.store.collarMotion || screenShared()) return;
    const strikes = (state: GagState) => (state.lock?.strikes ?? 0) + (state.conduct?.strikes ?? 0);
    const move = strikes(next) > strikes(previous) ? "shake"
        : next.call !== previous.call && next.call?.kind === "pull" ? "cinch"
            : (next.orders?.length ?? 0) > (previous.orders?.length ?? 0) ? "clasp"
                : next.lock?.task?.done && !previous.lock?.task?.done ? "buckle" : undefined;
    const image = move && collarImage(next, { stamp: Date.now() });
    if (move && image) showPiece(image, move, 0);
}

export async function startEngine() {
    running = true;
    lastTick = Date.now();
    // before the saved state is read, since a gag that is on may come from one
    part("Style packs", loadPacks);
    startHotkeys();
    startRestraints();
    restraintHooks.onUndone = () => penalize("unmute");
    restraintHooks.onFailure = text => notify(text, "critical");
    restraintHooks.onAnchor = anchor => setState({ ...getState(), anchor });
    restraintHooks.onPass = anchor => setState({ ...getState(), anchor, pass: undefined });
    restraintHooks.onHop = channelId => setState(shackleHop(getState(), channelId, Date.now()));
    restraintHooks.onKeep = kept => setState({ ...getState(), ...kept });
    restraintHooks.onDark = next => setState(next);
    settingsHooks.recheckWorn = () => syncRestraints();
    restraintHooks.onBlocked = text => blocked(text);
    restraintHooks.preview = (channelId, content) => {
        const now = Date.now();
        const decision = measure("sending", () => processOutgoing(getState(), { place: placeOf(channelId), content, now, lastSentAt }, outgoingConfig()));
        if (decision.action === "gag") return `Will say: ${decision.content}`;
        return decision.action === "block" ? `Won't send: ${decision.reason}` : "";
    };
    startIdentity();
    broken = false;
    clearParts();
    healHooks.tell = alertUser;
    stateHooks.onSaveFailed = () => {
        notify("Your gag state couldn't be saved. Restart Discord.", "critical");
        markBroken("Your gag state couldn't be saved.");
    };
    listenLast();
    // again once every other plugin has started
    setTimeout(listenLast, 0);

    unsubscribe = subscribe((next, previous) => {
        engineHooks.setRequired(next.lock?.level === "helpless");
        // a new strike restarts the streak, and a command set to wait for this many strikes runs
        const marked = noteStrikes(previous, next, Date.now());
        const reached = reachedQueued(previous, marked);
        if (marked.strikeAt !== next.strikeAt || marked.streakFrom !== next.streakFrom || reached.run.length) {
            queueMicrotask(() => {
                const left = getState().queued?.filter(q => !reached.run.some(r => r.id === q.id));
                setState({ ...getState(), strikeAt: marked.strikeAt, streakFrom: marked.streakFrom, queued: left?.length ? left : undefined });
            });
            reached.run.forEach(waiting => queueMicrotask(() => runQueued(waiting)));
        }
        if (previous.lock && !next.lock) {
            // a part that was left off may be holding something of yours: it is tried again now that you're free
            wakeParts();
            // what it came to, shown once and kept in the log
            const ended = next.log.history[0]?.endedBy;
            if (ended) {
                const summary = wrapUp(previous.lock, ended, Date.now());
                queueMicrotask(() => setState(addEvent(getState(), summary, Date.now())));
                alertUser("Unlocked", summary);
            }
        }
        if (next.restraints !== previous.restraints || !!next.lock !== !!previous.lock
            || next.lock?.effects.length !== previous.lock?.effects.length || next.timed !== previous.timed
            || next.orders !== previous.orders || next.anchor !== previous.anchor || next.collar !== previous.collar
            || next.hops !== previous.hops || next.soft !== previous.soft || next.lock?.strikes !== previous.lock?.strikes
            || next.call !== previous.call || next.pass !== previous.pass || next.collarLevel !== previous.collarLevel
            || next.keyCurfew !== previous.keyCurfew || next.muffleLevel !== previous.muffleLevel || next.penance !== previous.penance
            || next.shownUntil !== previous.shownUntil || next.cursor !== previous.cursor || next.wallpaper !== previous.wallpaper
            || next.dark !== previous.dark || next.peekUntil !== previous.peekUntil
            || next.stay !== previous.stay || next.bedtime !== previous.bedtime || next.weekend !== previous.weekend
            || next.counting !== previous.counting || next.used !== previous.used || next.collarColour !== previous.collarColour
            || next.collarMode !== previous.collarMode || next.collarTight !== previous.collarTight || next.presentDue !== previous.presentDue
            || next.ownColour !== previous.ownColour || next.collarRules !== previous.collarRules || next.noise !== previous.noise
            || next.meter !== previous.meter || next.toys !== previous.toys || next.click !== previous.click
            || next.fx !== previous.fx || next.collarFx !== previous.collarFx
            || next.toyMeter !== previous.toyMeter || next.clickStreak !== previous.clickStreak)
            syncRestraints();
        if (next.collarCo !== previous.collarCo || next.collarCo2 !== previous.collarCo2) syncRestraints();
        if (next.petName !== previous.petName || next.statusText !== previous.statusText || next.collar !== previous.collar
            || next.collarCo !== previous.collarCo || next.collarCo2 !== previous.collarCo2 || next.presence !== previous.presence || next.bioText !== previous.bioText || !!next.lock !== !!previous.lock
            || next.owned !== previous.owned || next.fx?.on?.display !== previous.fx?.on?.display) syncIdentity();
        if (next.restraints !== previous.restraints) {
            const count = (r: typeof next.restraints) => Object.values(r).filter(Boolean).length;
            const change = count(next.restraints) - count(previous.restraints);
            if (change) playSound(change > 0 ? "buckle" : "unbuckle");
        }
        part("Put-on animations", () => playPutOn(previous, next));
        part("A collar that reacts", () => react(previous, next));
        // a tighter collar closes a notch at a time
        if (next.collar && next.collar === previous.collar && (next.collarTight ?? 0) > (previous.collarTight ?? 0) && fxOn(next, "clicks", Date.now()))
            closeByClicks(1);
        const until = cornered(next, Date.now());
        if (until && until !== cornered(previous, Date.now())) playSound("corner");
        // a collar is felt when it goes on and when it comes off, however that happens
        if (next.collar !== previous.collar) {
            if (next.collar) fxOn(next, "clicks", Date.now()) ? closeByClicks(3) : playSound("lock");
            const mine = next.collar === UserStore.getCurrentUser()?.id;
            showPraise(!next.collar ? "⛓ Your collar came off" : mine ? "⛓ Your own collar is on" : `⛓ ${nameOf(next.collar)} put their collar on you`);
            if (next.collar && settings.store.collarMotion) showCeremony(collarImage(next, { fresh: new Set(["collar"]), stamp: Date.now() }));
        }
    });

    installGuard({
        deps: () => ({
            state: getState(), now: Date.now(), place: placeOf, process: processMessage,
            excluded: splitList(settings.store.excludedPlaces),
            noTakeBacks: settings.store.noTakeBacks,
            // a message that can't be looked up counts as yours
            isOwn: (channelId: string, messageId: string) => {
                const message = MessageStore.getMessage(channelId, messageId);
                return !message || message.author.id === UserStore.getCurrentUser().id;
            },
            keyholders: keyholderIds(),
            hasDm: (userId: string) => !!ChannelStore.getDMFromUserId(userId),
            curfew: settings.store.curfew,
            soundName: (soundId: string) => (SoundboardStore as any)?.getSoundById?.(soundId)?.name
        }),
        isAnythingActive,
        onFailed: () => markBroken("A message couldn't be checked."),
        onBlocked: (reason, penalty) => {
            blocked(reason);
            if (penalty) penalize(penalty);
        }
    });

    DataStore.get<string[]>(MARKED_KEY).then(ids => ids ?? DataStore.get<string[]>("GagSpeakMeV3_marked"))
        .then(ids => ids?.forEach(id => marked.add(id)))
        .catch(error => logger.warn("Could not read the message marks", error));
    loadWallpaper().then(syncRestraints).catch(error => logger.warn("Could not read the wallpaper", error));

    const restored = await loadState().catch(error => {
        logger.error("Could not read your saved state", error);
        markBroken("Your saved state couldn't be read.");
        return false;
    });
    if (!running) return;
    const lost = droppedAtLoad();
    if (lost.length) alertUser("Saved data repaired", `Part of what was saved was damaged and has been left out: ${lost.join(", ")}. Everything else is as it was.`);

    const { lock } = getState();
    engineHooks.setRequired(lock?.level === "helpless");
    if (lock) {
        const now = Date.now();
        if (restored) {
            recordTamper("The lock was missing from the settings and has been restored from the backup copy.");
            alertUser("Lock restored", "The lock was missing from your settings, so the backup copy brought it back.");
        }
        if (lock.stoppedAt) {
            setState({ ...getState(), lock: { ...getState().lock!, stoppedAt: undefined, lastSeenAt: now } });
            recordTamper(`The plugin was switched off for ${formatDuration(now - lock.stoppedAt)} while locked.`, "switchOff");
        } else if (now - lock.lastSeenAt > 2 * MINUTE) {
            recordTamper(`Discord was closed for ${formatDuration(now - lock.lastSeenAt)} while locked.`);
        }
    }

    lastTick = Date.now();
    // first of all, so nothing that fails to start can leave a lock without its clock
    timer = setInterval(tick, TICK_MS);
    toyHooks.tell = text => alertUser("Toys", text);
    addonHooks.tell = text => alertUser("Addons", text);
    part("Presenting yourself", present);
    part("Addons", startAddons);
    part("Toys", startToyRunner);
    lastTick = Date.now();
    healthTimer = setTimeout(checkHealth, 20_000);
    tick();
}

export function stopEngine() {
    running = false;
    clearInterval(timer);
    clearTimeout(healthTimer);
    unsubscribe?.();
    // the two nets come off together, before anything that could fail
    stopListening();
    dropHeld();
    uninstallGuard();
    stopToyRunner();
    stopAddons();
    // switched off, no toy runs on, now or when it's switched on again
    if (getState().toys || getState().click) setState({ ...getState(), toys: undefined, click: undefined });
    const state = getState();
    // only reached when the plugin is switched off; closing Discord never calls this
    if (state.lock) setState({ ...state, lock: { ...state.lock, stoppedAt: Date.now() } });
    engineHooks.setRequired(false);
    stopHotkeys();
    hideWhy();
    lastWhy = undefined;
    stopRestraints();
    stopIdentity();
    resetQueue();
    pending = undefined;
    lastPenalty.clear();
    waitingReplies.forEach(clearTimeout);
    waitingReplies.clear();
    replyTimes.length = 0;
    pendingOriginals.clear();
    originals.clear();
    outbox = emptyOutbox();
    alertChannel = undefined;
    alertLog = undefined;
    toldUnreachable = false;
    liveCard = undefined;
}
