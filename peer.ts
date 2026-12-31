/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The link between two plugins: a keyholder's plugin asks a wearer's plugin what is worn, and the wearer's answers
// and keeps it up to date, so the collar is drawn on the right avatar even when it went on before the keyholder
// installed the plugin. Only ever in a direct chat, only between people already tied together here, in silent
// messages that are deleted again a few seconds later. What is in them is made in core/peer.ts.

import { Logger } from "@utils/Logger";
import { ChannelType } from "@vencord/discord-types/enums";
import { ChannelStore, RelationshipStore, RestAPI, showToast, UserStore } from "@webpack/common";

import {
    addLink, decodeFrame, fitFrame, groupTrusted, HELLO_BATCH, HELLO_EVERY_MS, isNews, LinkEntry, Look, lookOf, lookSummary, mayAnswer, mayAsk, needsAsk, newBook, noteAnswer, noteAsk, notePush, PeerMessage, pushTargets, SentLook, sentLookOf, ShareLevel, SILENT_LIMIT, SUB_MS, syncAllTargets, wearerRows
} from "./core/peer";
import { VERSION } from "./core/types";
import { cleanVersion } from "./core/update";
import { internalMarks, internalRequest } from "./guard";
import { saveHeldCollars, savePeerHello, savePeerSilent, savePeerVersions, saveWearers, settings } from "./settings";
import { getState, subscribe } from "./state";
import { redrawCollars } from "./ui/collar";

const logger = new Logger("Voicebox");

/** Discord's flag for a message that makes no sound and no notification */
const SILENT = 1 << 12;

/** the waits, in one place so a test can shorten them */
export const peerTuning = { askDelayMs: 1500, pushDelayMs: 20_000, deleteMs: 20_000, answerWaitMs: 60_000, helloDelayMs: 30_000, helloGapMs: 20_000, retryMs: 5000 };

let book = newBook();
/** asks sent and not yet answered, by their id */
const asks = new Map<string, { to: string; button: boolean; group?: boolean; sent?: Promise<string | undefined>; channelId: string; timer?: ReturnType<typeof setTimeout>; }>();
const timers = new Set<ReturnType<typeof setTimeout>>();
let stopWatching: (() => void) | undefined;
let pushTimer: ReturnType<typeof setTimeout> | undefined;
/** what each keyholder was last sent, so one who is up to date isn't sent it again */
const sentLook = new Map<string, SentLook>();
let opened: string | undefined;
let lastLevel: ShareLevel | undefined;
let count = 0;

/** timers the link has running (asks waiting, deletions, pushes), for the readout */
export const activeTimers = (): number => timers.size + asks.size + (pushTimer ? 1 : 0);

// ---- what the link did, for the panel ----

let linkLog: LinkEntry[] = [];
const logListeners = new Set<() => void>();
export const getLinkLog = (): readonly LinkEntry[] => linkLog;
export const subscribeLink = (listener: () => void) => {
    logListeners.add(listener);
    return () => void logListeners.delete(listener);
};
export function clearLinkLog() {
    linkLog = [];
    logListeners.forEach(listener => listener());
}
function note(dir: "sent" | "got", kind: string, who: string, why?: string) {
    linkLog = addLink(linkLog, { at: Date.now(), dir, kind, who, ...why ? { note: why } : {} });
    logListeners.forEach(listener => listener());
}

const level = (): ShareLevel => settings.store.peerShare as ShareLevel;
const me = () => UserStore.getCurrentUser()?.id;

function later(run: () => void, ms: number) {
    const timer = setTimeout(() => {
        timers.delete(timer);
        run();
    }, ms);
    timers.add(timer);
    return timer;
}

export function startPeer() {
    book = newBook();
    linkLog = [];
    sentLook.clear();
    opened = undefined;
    lastLevel = undefined;
    stopWatching = subscribe(schedulePush);
    // a little after starting, once the chats are loaded
    later(autoHello, peerTuning.helloDelayMs);
}

export function stopPeer() {
    stopWatching?.();
    stopWatching = undefined;
    clearTimeout(pushTimer);
    pushTimer = undefined;
    timers.forEach(clearTimeout);
    timers.clear();
    asks.forEach(ask => clearTimeout(ask.timer));
    asks.clear();
}

/** the other person in a direct chat */
function partnerOf(channelId: string): string | undefined {
    const channel = ChannelStore.getChannel(channelId);
    return channel?.type === ChannelType.DM ? channel.recipients?.[0] : undefined;
}

/** a group chat, and the people in it other than you */
function groupOf(channelId: string): string[] | undefined {
    const channel = ChannelStore.getChannel(channelId);
    return channel?.type === ChannelType.GROUP_DM ? channel.recipients ?? [] : undefined;
}

/** A group chat where everybody is one of your keyholders (or your second account): the only kind a look is ever said in. */
function trustedGroup(channelId: string): boolean {
    const alt = settings.store.alertAccount;
    return groupTrusted(groupOf(channelId), Object.keys(settings.store.keyholders), alt ? [alt] : []);
}

/** remembers which version of the plugin somebody said they run, for people you are tied to here */
function noteVersion(userId: string, version: string | undefined) {
    const clean = cleanVersion(version);
    const { keyholders, wearers, heldCollars, peerVersions } = settings.store;
    if (!clean || peerVersions?.[userId] === clean) return;
    if (!(userId in keyholders || userId in wearers || userId in heldCollars)) return;
    savePeerVersions({ ...peerVersions, [userId]: clean });
}

function post(channelId: string, message: PeerMessage): Promise<string | undefined> {
    // every message says which version sent it, so the other side can tell when theirs is older
    if (message.t !== "bye") message = { ...message, ver: VERSION };
    const content = fitFrame(message, (UserStore.getCurrentUser()?.premiumType === 2 ? 4000 : 2000) - 100);
    if (!content) return Promise.resolve(undefined);
    // the plugin's own: no gag, rule or counting applies to it
    internalMarks.add(channelId, content, Date.now());
    note("sent", message.t, partnerOf(channelId) ?? channelId);
    const body = { content, flags: SILENT, nonce: `${Date.now()}${count = (count + 1) % 1000}`, allowed_mentions: { parse: [], replied_user: false } };
    return Promise.resolve((RestAPI as any).post(internalRequest({ url: `/channels/${channelId}/messages`, body })))
        .then(response => response?.body?.id as string | undefined)
        .catch(error => {
            logger.warn("Could not send a link message", error);
            note("sent", message.t, partnerOf(channelId) ?? channelId, "failed");
            return undefined;
        });
}

/** takes a link message of ours away again: nobody needs to see it after it has been read */
function remove(channelId: string, sent: Promise<string | undefined> | undefined, after = peerTuning.deleteMs) {
    if (!sent) return;
    later(() => void sent.then(id => id && take(channelId, id, 0)), after);
}

function take(channelId: string, id: string, tries: number) {
    Promise.resolve((RestAPI as any).del(internalRequest({ url: `/channels/${channelId}/messages/${id}` }))).catch(error => {
        // a busy moment: once more, then twice more, then it stays
        if (tries < 2) return void later(() => take(channelId, id, tries + 1), peerTuning.retryMs * (tries + 1));
        logger.warn(`Could not take a link message away (${error?.status ?? "no answer"}: ${error?.body?.message ?? "unknown"})`);
    });
}

const nameOf = (id: string) => settings.store.nicknames?.[id] || UserStore.getUser(id)?.username || id;

function currentLook(now: number): Look | null {
    return lookOf(getState(), now, level(), {
        pattern: settings.store.gagPattern, frame: settings.store.avatarFrame, material: settings.store.gearMaterial, font: settings.store.tagFont, flag: settings.store.collarFlag,
        fit: settings.store.gagFits?.[UserStore.getCurrentUser()?.avatar ?? "none"]
    });
}

/** keeps what somebody's plugin said they wear, or forgets it when nothing is */
function store(userId: string, look: Look | null, now: number) {
    const { [userId]: _, ...others } = settings.store.heldCollars;
    if (!look) {
        if (userId in settings.store.heldCollars) {
            saveHeldCollars(others);
            redrawCollars();
        }
        return;
    }
    const [collarLevel, style, colour, tight, , until] = look.c ?? [];
    saveHeldCollars({
        ...others,
        [userId]: {
            level: collarLevel ?? "leather", style: style || undefined, colour: colour || undefined, tight: tight || undefined,
            until: until ? until * 1000 : now + SUB_MS, look, at: now
        }
    });
    redrawCollars();
}

/** a message that carries a frame, read by the plugin and nobody else */
export function handleFrame(message: { channel_id: string; content?: string; author?: { id: string; }; }) {
    const from = message.author?.id;
    if (!from || from === me()) return;
    const frame = decodeFrame(message.content);
    if (!frame) return;
    // only in a direct chat with that very person, or in a group chat they are in
    const direct = partnerOf(message.channel_id) === from;
    const inGroup = !direct && !!groupOf(message.channel_id)?.includes(from);
    if (!direct && !inGroup) return note("got", frame.t, from, "ignored: not in a direct chat with them");
    const now = Date.now();
    const { keyholders, wearers } = settings.store;
    heard(from);
    const version = "ver" in frame ? frame.ver : undefined;
    noteVersion(from, version);

    switch (frame.t) {
        case "ask": {
            // only a keyholder gets an answer, and only while sharing is on
            if (level() === "off") return note("got", "ask", from, "ignored: sharing is off");
            if (!(from in keyholders)) return note("got", "ask", from, "ignored: not a keyholder");
            // in a group, everybody in it reads the answer: so everybody in it has to be one of your keyholders
            if (inGroup && !trustedGroup(message.channel_id)) return note("got", "ask", from, "ignored: somebody in that group isn't a keyholder");
            if (!mayAnswer(book, from, now)) return note("got", "ask", from, "ignored: too often");
            note("got", "ask", from, inGroup ? "in a group" : undefined);
            noteAnswer(book, from, now);
            const look = currentLook(now);
            sentLook.set(from, sentLookOf(look, now));
            remove(message.channel_id, post(message.channel_id, { t: "look", id: frame.id, look }));
            return;
        }
        case "look": {
            const ask = frame.id ? asks.get(frame.id) : undefined;
            const answered = !!ask && (ask.to === from || (!!ask.group && ask.channelId === message.channel_id && from in wearers));
            // an answer to something asked, or an update from somebody whose key you hold or whose look you accepted
            if (!answered && !(from in wearers) && !(from in settings.store.heldCollars)) return note("got", "look", from, "ignored: nobody asked");
            // a question put to a group stays open for the others to answer, until it times out
            if (answered && !ask!.group) {
                clearTimeout(ask!.timer);
                asks.delete(frame.id);
                remove(ask!.channelId, ask!.sent, Math.min(2000, peerTuning.deleteMs));
            }
            store(from, frame.look, now);
            note("got", "look", from, frame.look ? "kept" : "nothing worn");
            // who you hold keys for changes only when you pressed the button yourself: nothing that arrives can do it
            if (answered && ask!.button && !(from in settings.store.wearers)) saveWearers({ ...settings.store.wearers, [from]: now });
            noteVersion(from, version);
            if (answered && ask!.button) showToast({ text: `Voicebox: synced with ${nameOf(from)}: ${lookSummary(frame.look, now)}.`, variant: "success" });
            return;
        }
        case "hello": {
            // an invitation from a friend or somebody already tied to you here
            if (!settings.store.peerAsk) return note("got", "hello", from, "ignored: asking is off");
            const known = from in wearers || from in keyholders || !!RelationshipStore?.isFriend?.(from);
            if (!known) return note("got", "hello", from, "ignored: not a friend");
            note("got", "hello", from, inGroup ? "in a group" : undefined);
            if (inGroup) askGroup(message.channel_id);
            else askLook(from, false);
            return;
        }
        case "bye": {
            note("got", "bye", from);
            if (from in settings.store.heldCollars) {
                const { [from]: _, ...rest } = settings.store.heldCollars;
                saveHeldCollars(rest);
                redrawCollars();
            }
            delete book.subs[from];
        }
    }
}

/** Somebody whose plugin says something is there after all, and may be asked on its own again. */
function heard(userId: string) {
    const { [userId]: silent, ...others } = settings.store.peerSilent ?? {};
    if (silent) savePeerSilent(others);
}

/** Whether somebody may still be asked without a press of a button: not when nothing ever answers there. */
const answersUs = (userId: string): boolean => (settings.store.peerSilent?.[userId] ?? 0) < SILENT_LIMIT;

/** Asks somebody's plugin for its look. Returns why not, or nothing. A press of a button always says how it went. */
export function askLook(userId: string, button = false): string | undefined {
    const channelId = ChannelStore.getDMFromUserId(userId);
    if (!channelId) return "Open a direct chat with them first.";
    const now = Date.now();
    if (!mayAsk(book, userId, now, button)) return button ? "Asked a moment ago. Give it a few seconds." : undefined;
    noteAsk(book, userId, now);
    const id = Math.random().toString(36).slice(2, 10);
    const sent = post(channelId, { t: "ask", id });
    const ask = { to: userId, button, sent, channelId, timer: undefined as ReturnType<typeof setTimeout> | undefined };
    ask.timer = setTimeout(() => {
        asks.delete(id);
        remove(channelId, sent, 0);
        if (!button) savePeerSilent({ ...settings.store.peerSilent, [userId]: (settings.store.peerSilent?.[userId] ?? 0) + 1 });
        if (button) showToast({ text: `Voicebox: ${nameOf(userId)} didn't answer. They may be away, not running the plugin, or not sharing with you.`, variant: "critical" });
    }, peerTuning.answerWaitMs);
    asks.set(id, ask);
    return undefined;
}

/**
 * Asks in a group chat once, instead of in a direct chat with each of those you hold keys for who is in it. Whoever is
 * a wearer of yours and shares with you answers there; the rest of the group ignores it.
 */
export function askGroup(channelId: string): string | undefined {
    const members = groupOf(channelId);
    if (!members?.some(id => id in settings.store.wearers)) return "Nobody in that group is somebody you hold keys for.";
    const now = Date.now();
    if (!mayAsk(book, `group${channelId}`, now, false)) return "Asked a moment ago.";
    noteAsk(book, `group${channelId}`, now);
    const id = Math.random().toString(36).slice(2, 10);
    const sent = post(channelId, { t: "ask", id });
    const ask = { to: "", button: false, group: true, sent, channelId, timer: undefined as ReturnType<typeof setTimeout> | undefined };
    ask.timer = setTimeout(() => {
        asks.delete(id);
        remove(channelId, sent, 0);
    }, peerTuning.answerWaitMs);
    asks.set(id, ask);
    return undefined;
}

/** The wearer asks one of their keyholders' plugins to ask them, for a keyholder who hasn't done it yet. */
export function inviteLook(userId: string): string {
    if (!(userId in settings.store.keyholders)) return "They aren't one of your keyholders.";
    if (level() === "off") return "Sharing your look is switched off.";
    const channelId = ChannelStore.getDMFromUserId(userId);
    if (!channelId) return "Open a direct chat with them first.";
    const now = Date.now();
    if (!mayAsk(book, `invite${userId}`, now, true)) return "Invited a moment ago.";
    noteAsk(book, `invite${userId}`, now);
    remove(channelId, post(channelId, { t: "hello" }));
    return `Invited ${nameOf(userId)}'s plugin to ask for your look.`;
}

/** for a button: asks, and says at once if it can't */
export function syncButton(userId: string) {
    const why = askLook(userId, true);
    showToast({ text: `Voicebox: ${why ?? `asking ${nameOf(userId)}'s plugin…`}`, variant: why ? "critical" : "default" });
}

export function inviteButton(userId: string) {
    showToast({ text: `Voicebox: ${inviteLook(userId)}`, variant: "default" });
}

/** Asks the plugins of those you hold keys for, a few at a time and one after the other. Returns how many will be asked. */
export function syncAll(): number {
    const rows = wearerRows(settings.store.wearers, settings.store.heldCollars, Object.keys(settings.store.keyholders), Date.now());
    const targets = syncAllTargets(rows, HELLO_BATCH, false).filter(id => !!ChannelStore.getDMFromUserId(id));
    targets.forEach((id, i) => later(() => void askLook(id, true), i * peerTuning.helloGapMs));
    return targets.length;
}

/** Somebody you hold keys for spoke somewhere: their look is asked for again if what you know of it is old. */
export function onWearerSeen(userId: string) {
    if (!settings.store.peerAsk || !(userId in settings.store.wearers) || !answersUs(userId) || !needsAsk(settings.store.heldCollars[userId], Date.now())) return;
    later(() => void askLook(userId, false), peerTuning.askDelayMs);
}

/** Opening the chat with somebody whose key you hold asks for their look, if what you know of it is old. */
export function onChannelOpen(channelId: string | undefined) {
    if (!channelId || channelId === opened) return;
    opened = channelId;
    // a group with somebody in it whose key you hold, and whose look is old: asked once for all of them
    const members = groupOf(channelId);
    if (members) {
        if (!settings.store.peerAsk) return;
        const stale = members.some(id => id in settings.store.wearers && needsAsk(settings.store.heldCollars[id], Date.now()));
        if (stale) later(() => { if (opened === channelId) askGroup(channelId); }, peerTuning.askDelayMs);
        return;
    }
    const partner = partnerOf(channelId);
    if (!partner || !settings.store.peerAsk || !(partner in settings.store.wearers) || !answersUs(partner)) return;
    if (!needsAsk(settings.store.heldCollars[partner], Date.now())) return;
    later(() => {
        // still looking at that chat
        if (opened === channelId) askLook(partner, false);
    }, peerTuning.askDelayMs);
}

/**
 * Starting while collared or locked: the plugins of your keyholders are invited to ask for your look, which is how the
 * ones who have only just installed it get to see you. Once a week for each, never to anybody who asked lately.
 */
export function autoHello() {
    const state = getState();
    if (level() === "off" || !settings.store.peerHello || (!state.collar && !state.lock)) return;
    const now = Date.now();
    const done = { ...settings.store.peerHelloAt };
    const alt = settings.store.alertAccount;
    // those not invited this week
    const owed = Object.keys(settings.store.keyholders)
        .filter(id => id !== alt && now - (done[id] ?? 0) >= HELLO_EVERY_MS && (book.subs[id] ?? 0) <= now);
    // one invitation in the circle covers every keyholder in it, when everybody in it is one of yours
    const circle = settings.store.circleChannel;
    const covered = circle && trustedGroup(circle) ? groupOf(circle)! : [];
    const inCircle = owed.filter(id => covered.includes(id));
    // the others, whose chat was used most lately first
    const direct = owed.filter(id => !covered.includes(id))
        .map(id => ({ ids: [id], channelId: ChannelStore.getDMFromUserId(id) }))
        .filter((chat): chat is { ids: string[]; channelId: string; } => !!chat.channelId)
        .sort((a, b) => lastUsed(b.channelId) - lastUsed(a.channelId));
    const due = [...inCircle.length ? [{ ids: inCircle, channelId: circle }] : [], ...direct].slice(0, HELLO_BATCH);
    due.forEach(({ ids, channelId }, i) => {
        // marked when it is sent, so being interrupted doesn't lose the others' turn
        later(() => {
            const at = Date.now();
            savePeerHello({ ...settings.store.peerHelloAt, ...Object.fromEntries(ids.map(id => [id, at])) });
            remove(channelId, post(channelId, { t: "hello" }));
        }, i * peerTuning.helloGapMs);
    });
}

/** when a chat last had a message, as a number to compare */
function lastUsed(channelId: string): number {
    try {
        return Number(BigInt(ChannelStore.getChannel(channelId)?.lastMessageId ?? 0) >> 22n);
    } catch {
        return 0;
    }
}

/** Called now and then: sharing switched off, or a key taken away, is told to those who were being sent the look. */
export function peerTick() {
    const now = level();
    const gone = Object.keys(book.subs).some(id => !(id in settings.store.keyholders));
    if ((lastLevel !== undefined && now !== lastLevel) || gone) schedulePush();
    lastLevel = now;
}

// ---- pushing changes ----

function schedulePush() {
    if (pushTimer || (level() === "off" && !Object.keys(book.subs).length)) return;
    pushTimer = setTimeout(push, peerTuning.pushDelayMs);
}

/** What changed is sent to the keyholders who asked lately; those who no longer hold a key are told it is over. */
function push() {
    pushTimer = undefined;
    const now = Date.now();
    const { keyholders } = settings.store;
    for (const id of Object.keys(book.subs)) {
        if (id in keyholders && level() !== "off") continue;
        delete book.subs[id];
        sentLook.delete(id);
        const channelId = ChannelStore.getDMFromUserId(id);
        if (channelId) remove(channelId, post(channelId, { t: "bye" }));
    }
    if (level() === "off") return;
    const look = currentLook(now);
    const news = sentLookOf(look, now);
    // those who asked lately and don't have this yet
    const due = Object.keys(keyholders).filter(id => id !== settings.store.alertAccount && (book.subs[id] ?? 0) > now && isNews(sentLook.get(id), news));
    const targets = pushTargets(book, due, now);
    for (const id of targets) {
        const channelId = ChannelStore.getDMFromUserId(id);
        if (!channelId) continue;
        notePush(book, id, now);
        sentLook.set(id, news);
        remove(channelId, post(channelId, { t: "look", id: "", look }));
    }
    // somebody had to wait their turn: look again when it comes
    if (targets.length < due.length) pushTimer = setTimeout(push, peerTuning.pushDelayMs + 61_000);
}
