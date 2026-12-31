/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { sendBotMessage } from "@api/Commands";
import { ChannelType } from "@vencord/discord-types/enums";
import { ApplicationStreamingStore, ChannelStore, MessageStore, PermissionsBits, PermissionStore, SelectedChannelStore, SnowflakeUtils, StreamerModeStore, UserStore } from "@webpack/common";

import { closeCollar } from "./core/actions";
import { phoneCommand, validAccount } from "./core/alerts";
import { spokenTo } from "./core/binding";
import { answers, dayOf, greetingOwed, greets, releaseLineDue, replied, vowDue } from "./core/calls";
import { closestCommand, Command, isOwnerName, parseCommand,Parsed } from "./core/commands";
import { learn, pickName } from "./core/companion";
import { counted, nextNumber } from "./core/drills";
import { armsBound, effectiveRestraints, holdsCollar, pinnedTo, speaksFreely, worksBound } from "./core/events";
import { dress, isPluginAnswer } from "./core/format";
import { fxOn } from "./core/fx";
import { BOARD, BOARD_TITLE, collarSummary, commandHelp, MENU_TITLE, ownHelp, readCollar } from "./core/help";
import { activeGag, addEvent, listsPlace, releaseLock, spoke } from "./core/lock";
import { nowHelp } from "./core/nowHelp";
import { processOutgoing } from "./core/outgoing";
import { pastYourGag } from "./core/pastGag";
import { isFrame } from "./core/peer";
import { raceWon } from "./core/play";
import { splitList } from "./core/text";
import { answerClick, clickDue, stopAllToys } from "./core/toys";
import { DAY, Place } from "./core/types";
import { alertUser, awaitConfirm, bindOriginal, calledBy, codedSafeword, confirmPending, engineHooks, leadTo, nameOf, notify, outgoingConfig, placeOf, pullTo, reply, runCommand, safeword, safewordAvailable, safewordResult } from "./engine";
import { internalMarks, marks, sawEdit, sawNonce } from "./guard";
import { hotkeyHooks } from "./hotkeys";
import { updateBoard } from "./identity";
import { runOwner } from "./owner";
import { handleFrame, onWearerSeen } from "./peer";
import { handleDevice, handleReaction } from "./phoneActions";
import { hearLate, hideMessage, syncRestraints } from "./restraints";
import { react } from "./send";
import { saveHeldCollars, saveWearers, settings } from "./settings";
import { playJingle, playSound } from "./sound";
import { getState, setState } from "./state";
import { stopPattern } from "./toyDevice";
import { hearWords, screenShared } from "./toys";
import { redrawCollars } from "./ui/collar";

interface RawMessage {
    id: string;
    channel_id: string;
    content?: string;
    type?: number;
    flags?: number;
    nonce?: string | number;
    author?: { id: string; bot?: boolean; };
    mentions?: { id: string; }[];
    guild_id?: string;
    attachments?: unknown[];
    sticker_items?: unknown[];
    poll?: unknown;
    message_reference?: { message_id?: string; type?: number; };
}

/** Dashboard: commands you sent as a keyholder, and what came back as replies to them. */
const sentCommands = new Map<string, string>();
export const wearerReplies = new Map<string, { text: string; at: number; }>();
const replyListeners = new Set<() => void>();
export const subscribeReplies = (listener: () => void) => {
    replyListeners.add(listener);
    return () => void replyListeners.delete(listener);
};

/** One reaction on one of your messages is one command. */
const REACTIONS: Record<string, string> = {
    "🤐": "!gag", "🔓": "!ungag", "🔒": "!lock 15m", "⏱": "!addtime 10m", "🙈": "!blindfold",
    "🔇": "!mute", "⬆": "!tighten", "⬇": "!loosen", "⚡": "!punish", "❓": "!status",
    // restraints switch on and off with each reaction
    "⛓": "!restrain cuffs", "👂": "!restrain earmuffs", "🧤": "!restrain mitts", "👁": "!restrain blinkers",
    "🎭": "!restrain hood", "🧥": "!restrain straitjacket", "💪": "!restrain armbinder", "📵": "!restrain callban",
    "🌑": "!restrain lights", "🐕": "!restrain bark", "🙋": "!restrain mayi", "📖": "!restrain phrasebook",
    "🤫": "!restrain silenced",
    // toys, for whoever holds the Toys permission: each runs three minutes, and the stop sign ends the sender's own
    "🪄": "!toy wand 3m", "🪶": "!toy feather 3m", "🏓": "!toy paddle 3m", "🧊": "!toy icecube 3m", "\u{1F56F}": "!toy candle 3m",
    "🛑": "!toy stop",
    // being rude to a holder: needs a jar or a tax set first
    "😠": "!rude"
};
const REACTION_GAP_MS = 5000;
const lastReaction = new Map<string, number>();
// the variation selector is not always sent
const plainEmoji = (name: string) => name.replace(/️/g, "");

export function onReactionAdd(event: {
    channelId: string; messageId: string; userId: string; emoji?: { name?: string; }; messageAuthorId?: string; optimistic?: boolean;
}) {
    const me = UserStore.getCurrentUser()?.id;
    // naming day: your reaction on their message picks the name
    if (event.userId === me && getState().naming?.messageId === event.messageId) {
        const picked = pickName(getState(), event.emoji?.name ?? "", Date.now());
        if (picked) {
            setState(picked);
            return notify(`Your name is ${picked.petName} now.`, "success");
        }
    }
    if (!event.optimistic && event.userId === me) return handleReaction(event.channelId, event.messageId, event.emoji ?? {});
    if (!settings.store.reactionControls || event.optimistic) return;
    const perms = settings.store.keyholders[event.userId];
    const emoji = plainEmoji(event.emoji?.name ?? "");
    if (!perms || !emoji) return;
    const target = MessageStore.getMessage(event.channelId, event.messageId);
    if ((event.messageAuthorId ?? target?.author.id) !== me) return;

    // what the reaction means depends on which of your messages it sits on
    const content: string = target?.content ?? "";
    const board = content.startsWith(BOARD_TITLE);
    const review = /^\[(?:Voicebox|GagSpeak) review (\d+)\]/.exec(content)?.[1];
    const line = review ? { "✅": `!ok ${review}`, "❌": `!deny ${review}` }[emoji]
        : board ? BOARD.find(([button]) => plainEmoji(button) === emoji)?.[1]
            : REACTIONS[emoji];
    if (!line) return;

    // a board and a review are made for reacting to, so they don't wait as long, and a stop sign needn't wait at all
    const gap = line === "!toy stop" ? 0 : board || review ? 1500 : REACTION_GAP_MS;
    if (Date.now() - (lastReaction.get(event.userId) ?? 0) < gap) return;
    lastReaction.set(event.userId, Date.now());

    const parsed = parseCommand(line);
    if (!parsed?.ok) return;
    const outcome = runCommand(parsed.command, { kind: "keyholder", id: event.userId, perms }, placeOf(event.channelId));
    if (parsed.command.name === "status") reply(event.channelId, outcome.reply, { id: event.messageId });
    else {
        alertUser(`${nameOf(event.userId)} reacted: ${parsed.command.name}`, outcome.reply);
        if (board && !outcome.refused) updateBoard(event.channelId, event.messageId);
        if (review && outcome.reply) reply(event.channelId, outcome.reply, { id: event.messageId });
    }
}

const USER_TYPES = new Set([0, 19]); // ordinary message, reply
const handled = new Set<string>();
/** nonces of messages this client started itself */
const localNonces = new Set<string>();
let startedAt = 0;
/** two keyholders can't bounce you between them faster than this */
const PULL_GAP_MS = 10_000;
let lastPull = 0;
let warnedGuardMiss = false;

const remember = (set: Set<string>, value: string) => {
    set.add(value);
    if (set.size > 300) set.delete(set.values().next().value!);
};

export function startRemote() {
    startedAt = Date.now();
    engineHooks.ownCommand = runTyped;
    hotkeyHooks.run = runLine;
    lastPull = 0;
    warnedGuardMiss = false;
    handled.clear();
    toldMutual.clear();
}

/** commands that are yours wherever they're typed, even in the DM of somebody you hold keys for */
const ALWAYS_MINE = new Set(["safeword", "code", "done", "confirm", "help"]);

/** questions, and words that are always yours: nothing can go wrong whichever of two people they were meant for */
const SAFE_BARE = new Set([...ALWAYS_MINE, "status", "log", "board", "today", "menu", "dash"]);

/** two people who hold each other's keys */
const mutual = (id: string | undefined): boolean => !!id && id in settings.store.keyholders && id in settings.store.wearers;

/** in their own chat a command with nobody named could be for either of them */
const ambiguousIn = (name: string, place: { dmWith?: string; }): boolean =>
    mutual(place.dmWith) && !SAFE_BARE.has(name) && !isOwnerName(name);

const toldMutual = new Map<string, number>();
const MUTUAL_TELL_MS = 60 * 60_000;

/** In the DM of somebody you hold keys for, a command without a mention is meant for them. */
function meantForThem(name: string, place: { dmWith?: string; }): string | undefined {
    const other = place.dmWith;
    return settings.store.ownCommands && other && other in settings.store.wearers && !(other in settings.store.keyholders)
        && !ALWAYS_MINE.has(name) && !isOwnerName(name) ? other : undefined;
}

/** "!toy stop" that is meant for you */
function isToyStop(command: Command, place: { dmWith?: string; }): boolean {
    const { name, action, target } = command;
    return name === "toy" && action === "stop"
        && (target ? target === UserStore.getCurrentUser().id : !meantForThem(name, place));
}

/**
 * Whether a command's words are ones you may send: your own unless it would get them past what holds you, one for
 * somebody you hold keys for only where you could say them yourself.
 */
function allowedWords(command: Command, place: Place): boolean {
    const now = Date.now();
    const target = command.target ?? meantForThem(command.name, place);
    if (!target || target === UserStore.getCurrentUser().id) return !pastYourGag(getState(), command, now);
    return target in settings.store.wearers
        && speaksFreely(getState(), place, now, splitList(settings.store.excludedPlaces), settings.store.curfew);
}

/** Your own command. Typed on another device, it answers there, where you can see it. */
function runOwn(command: Command, message: RawMessage, away: boolean) {
    const { channel_id: channelId, id } = message;
    const place = placeOf(channelId);
    const answer = (text: string) => {
        if (!text) return;
        if (!away) return void sendBotMessage(channelId, { content: text });
        reply(channelId, text, { id, guildId: message.guild_id });
    };

    if (command.name === "confirm") {
        return answer(armsBound(getState(), Date.now()) ? "Your arms are bound: you can't confirm anything." : confirmPending());
    }
    // other bots use "!help" too, so another device only gets it in a DM
    if (command.name === "help") {
        if (!away || ChannelStore.getChannel(channelId)?.type === ChannelType.DM) answer(command.rightNow ? nowHelp(getState(), Date.now(), undefined, safewordAvailable()) : command.about ? commandHelp(command.about) : ownHelp(command.topic, command.value, getState().usage));
        return;
    }
    const worn = !!getState().lock;
    const attached = message.attachments?.[0] as { url?: string; content_type?: string; } | undefined;
    const picture = attached?.content_type?.startsWith("image/") ? attached.url : undefined;
    const outcome = runCommand(command, { kind: "self", typed: true, id: UserStore.getCurrentUser().id }, place, picture);
    if (command.name === "safeword") {
        if (away) answer(!safewordAvailable() ? "Your safeword is switched off." : worn || getState().collar ? safewordResult() : "Safeword: released.");
        return;
    }
    if (away && (outcome.confirm || outcome.confirmCorner) && awaitConfirm(outcome, place))
        return answer("Send `!confirm` within a minute to go ahead.");
    // other bots share these words, so a server isn't told about refusals
    if (away && outcome.refused && ChannelStore.getChannel(channelId)?.type !== ChannelType.DM) return;
    answer(dress(outcome.reply, outcome.refused));
}

/** Your own settings, keys and permissions. With your arms bound only taking a keyholder's reach away works. */
function runOwnerCommand(parsed: Parsed, message: { id: string; channel_id: string; guild_id?: string; }, away: boolean) {
    const name = parsed.ok ? parsed.command.name : parsed.name;
    const action = parsed.ok ? parsed.command.action : undefined;
    if (armsBound(getState(), Date.now()) && !worksBound(name, action))
        return notify("Your arms are bound: only !revoke and !keyholder remove of those work.", "critical");
    runOwner(parsed, message, away);
}

/**
 * A command of your own with words in it, typed here while something would gag or stop it: it runs on this
 * screen and is never sent, so nothing speaks past the gag.
 */
function runTyped(channelId: string, content: string): boolean {
    const parsed = parseCommand(content);
    // your stop for toys acts the moment you send it, whatever happens to the message
    if (parsed?.ok && isToyStop(parsed.command, placeOf(channelId))) {
        setState(stopAllToys(getState()));
        // a pattern the device is playing ends with them
        stopPattern();
    }
    if (!settings.store.ownCommands || !parsed?.ok || !parsed.command.text) return false;
    const { name, target } = parsed.command;
    const place = placeOf(channelId);
    if ((target && target !== UserStore.getCurrentUser().id) || (!target && meantForThem(name, place))) return false;
    if (processOutgoing(getState(), { place, content, now: Date.now() }, outgoingConfig()).action === "pass") return false;

    const message = { id: "", channel_id: channelId, content, guild_id: place.guildId ?? undefined };
    if (isOwnerName(name)) runOwnerCommand(parsed, message, false);
    else runOwn(parsed.command, message, false);
    return true;
}

/** A command of your own from a hotkey: run as one you typed here, and never sent. */
function runLine(channelId: string, line: string) {
    const parsed = parseCommand(line);
    if (!parsed?.ok || parsed.command.target) return;
    const { name, action } = parsed.command;
    if (name === "safeword") return safeword();
    // your stop for toys works whatever holds you
    if (name === "toy" && action === "stop") {
        setState(stopAllToys(getState()));
        stopPattern();
        return notify("Every toy is stopped.", "success");
    }
    const message = { id: "", channel_id: channelId, content: line, guild_id: placeOf(channelId).guildId ?? undefined };
    if (isOwnerName(name)) runOwnerCommand(parsed, message, false);
    else runOwn(parsed.command, message, false);
}

function onOwnMessage(message: RawMessage) {
    const { channel_id: channelId, content = "", id } = message;
    const place = placeOf(channelId);
    const nonce = message.nonce == null ? "" : String(message.nonce);
    const viaGuard = !!nonce && sawNonce(nonce);
    const fromPlugin = !!content && internalMarks.has(channelId, content, Date.now());
    const gagMade = !!content && marks.has(channelId, content, Date.now());
    // some posts made here carry no nonce, but their words are ones gagged or written on this client
    const fromHere = viaGuard || fromPlugin || gagMade || (!!nonce && localNonces.has(nonce));
    // the safeword with an emergency code, from your phone: typed here it never leaves
    const coded = fromHere ? null : codedSafeword(content);
    if (coded !== null) return reply(channelId, coded, { id, guildId: message.guild_id });
    const parsed = parseCommand(content);
    if (!parsed && fromHere) explainOwnTypo(channelId, content);
    // an exact command with no words of its own is not talking, wherever it was typed
    const isCommand = !!parsed?.ok && !parsed.command.text;
    const isOwners = !!parsed && isOwnerName(parsed.ok ? parsed.command.name : parsed.name);
    // words in a command of your own, or in one to somebody you hold keys for, are part of the command, as long as
    // it's one that works: a refused one counts like anything else you say
    const works = !!parsed?.ok && allowedWords(parsed.command, place);
    const ownWords = settings.store.ownCommands && works && !armsBound(getState(), Date.now());

    // what a holder is waiting to hear: an answer to a call, or today's greeting
    const numbered = !fromPlugin && nextNumber(getState(), place, content, Date.now());
    const answered = !fromPlugin && answers(getState(), place, content, Date.now());
    const owed = fromPlugin ? null : greetingOwed(getState(), place, Date.now());
    const greeted = !!owed && greets(content, owed);
    const freed = !fromPlugin && releaseLineDue(getState(), content);
    const vowed = !fromPlugin && vowDue(getState(), place, content, Date.now());
    const clicked = !fromPlugin && clickDue(getState(), place, content, Date.now());

    if (USER_TYPES.has(message.type ?? 0)) {
        // changing your own setup is never an offence; any words in it are still hidden
        // for your own settings and keys, a mention names a keyholder rather than somebody being spoken to
        const ownSetup = isOwners && !!parsed?.ok && !pastYourGag(getState(), parsed.command, Date.now());
        if (!fromHere && !isCommand) handleDevice(message, false, answered || numbered || freed || vowed || clicked || ownWords || ownSetup);
        else if (fromHere && !viaGuard && !fromPlugin && !warnedGuardMiss && !!activeGag(getState(), place, Date.now())?.lock) {
            // the proof that matters: a message left without the second net seeing it
            warnedGuardMiss = true;
            notify("A message went out without passing the network guard. Enforcement may be incomplete.", "critical");
        }
    }

    if (answered) {
        const { call } = getState();
        const trick = call?.kind === "trick";
        const next = trick ? learn(getState(), call!.phrase) : getState();
        setState(addEvent({ ...next, call: undefined }, trick ? "Did a trick." : "Answered a call in time.", Date.now()));
    }
    if (greeted) setState({ ...getState(), greetedOn: dayOf(Date.now()) });
    if (clicked) {
        setState(answerClick(getState()));
        notify(`Click answered: ${getState().clickStreak!.now} in a row.`, "success");
    }
    if (vowed) {
        setState(closeCollar(getState(), Date.now(), settings.store.collarMaxDays * DAY));
        // how their plugin learns the collar is on
        reply(channelId, `Collar on.\n${collarSummary(getState())}`);
    }
    // the line that stops a race: what is on stays, but no more goes on
    if (!fromPlugin && raceWon(getState(), content)) {
        setState({ ...getState(), race: undefined });
        notify("You typed the line: the race is over.", "success");
    }
    if (freed) {
        setState(releaseLock(getState(), "release line", Date.now()));
        playSound("unlock");
        notify("Your release line: you're unlocked.", "success");
    }
    // writing where a pull holds you lets you go
    if (USER_TYPES.has(message.type ?? 0) && !fromPlugin && (gagMade || !isCommand)) setState(replied(getState(), place));
    const step = fromPlugin ? null : counted(getState(), place, content, Date.now());
    if (step) {
        setState(step.state);
        if (step.summary) notify(step.summary);
    }
    if (USER_TYPES.has(message.type ?? 0) && !fromPlugin) {
        const now = getState();
        if (effectiveRestraints(now, Date.now()).bell) playSound(now.bellTone ?? "bell");
        // writing to your holder is what presenting yourself means
        if (now.presentDue && holdsCollar(now, place.dmWith))
            setState(addEvent({ ...now, presentDue: false }, "Presented yourself.", Date.now()));
    }
    bindOriginal(id, channelId, content);
    // anything you say, from anywhere, breaks the quiet a stillness padlock waits for
    if (USER_TYPES.has(message.type ?? 0) && !fromPlugin && (gagMade || !isCommand)) setState(spoke(getState(), place, Date.now()));
    // what a gag turned your words into is never a command: a keyholder's swap or opening could spell one
    if (gagMade) return;

    if (isOwners) {
        // never from the plugin's own words, only from yours
        if (!fromPlugin) runOwnerCommand(parsed!, message, !fromHere);
        return;
    }

    const me = UserStore.getCurrentUser().id;
    // a command naming somebody else is you, as their keyholder, talking to them
    const target = parsed && ((parsed.ok ? parsed.command.target : parsed.target)
        ?? meantForThem(parsed.ok ? parsed.command.name : parsed.name, place));
    if (parsed && !target && settings.store.ownCommands && ambiguousIn(parsed.ok ? parsed.command.name : parsed.name, place)) {
        const name = parsed.ok ? parsed.command.name : parsed.name;
        return notify(`You and ${nameOf(place.dmWith!)} hold each other's keys, so say who !${name} is for: !${name} @them, or !${name} @me.`, "critical");
    }
    if (target && target !== me) {
        sentCommands.set(id, target);
        if (sentCommands.size > 100) sentCommands.delete(sentCommands.keys().next().value!);
        // other bots share these words, so a command alone makes nobody a wearer of yours: their plugin's answer does
        if (target in settings.store.wearers) saveWearers({ ...settings.store.wearers, [target]: Date.now() });
        return;
    }
    if (!parsed) return;

    if (!parsed.ok) return notify(parsed.reason, "critical");
    runOwn(parsed.command, message, !fromHere);
}

const seenEdits = new Set<string>();

/** Your own edit made somewhere else goes through the same judgement as a new message. */
export function onMessageUpdate({ message }: { message: RawMessage & { edited_timestamp?: string | null; }; }) {
    const me = UserStore.getCurrentUser()?.id;
    if (!me || !message?.id || message.author?.id !== me || !message.edited_timestamp) return;
    if (typeof message.content !== "string" || !USER_TYPES.has(message.type ?? 0)) return;
    // link previews arrive as further updates with the same edit time
    const key = `${message.id}:${message.edited_timestamp}`;
    if (seenEdits.has(key)) return;
    remember(seenEdits, key);

    const now = Date.now();
    // an old edit comes round again when its preview refreshes, and must never be rewritten
    if (!(now - Date.parse(message.edited_timestamp) < 60_000)) return;
    // edits this client made, whether yours or the plugin's own
    if (sawEdit(message.id) || marks.has(message.channel_id, message.content, now) || internalMarks.has(message.channel_id, message.content, now)) return;
    const edited = parseCommand(message.content);
    // a command carrying words of its own is judged like any other edit
    if (message.content.startsWith(BOARD_TITLE) || (edited?.ok && !edited.command.text)) return;
    handleDevice(message, true);
}

const isForMe = (message: RawMessage, me: string) =>
    ChannelStore.getChannel(message.channel_id)?.type === ChannelType.DM || !!message.mentions?.some(m => m.id === me);

/** Notes the collar you hold on somebody from what their plugin says, so yours can draw it on them. */
function learnCollar(userId: string, content: string, me: string) {
    const read = readCollar(content, me);
    if (!read) return;
    const { [userId]: before, ...others } = settings.store.heldCollars;
    if (read === "off" && !before) return;
    // what their plugin sent over the link says more than a line of text does: only an end to the collar changes it
    if (read !== "off" && before?.look) return;
    saveHeldCollars(read === "off" ? others : { ...others, [userId]: read });
    redrawCollars();
}

/** A keyholder who pings or messages you brings your screen to them, unless others may be watching it. */
function pull(message: RawMessage, userId: string) {
    const { channel_id: channelId, guild_id: guildId } = message;
    const now = Date.now();
    if (!settings.store.pingPull || now - lastPull < PULL_GAP_MS || channelId === SelectedChannelStore.getChannelId()) return;
    if (StreamerModeStore?.enabled || ApplicationStreamingStore?.getCurrentUserActiveStream()) return;
    if (listsPlace([...splitList(settings.store.excludedPlaces), ...getState().lock?.excluded ?? []], placeOf(channelId))) return;
    lastPull = now;
    pullTo(channelId, guildId, message.id, userId);
}

/**
 * On a leash that follows, the channel your collar's holder goes to opens here as well. They write or type in it, or
 * join its call: that is all a client is told. A kennel keeps you where it stands.
 */
export function followLeash(userId: string, channelId: string | null | undefined) {
    const now = Date.now();
    const state = getState();
    if (!channelId || !fxOn(state, "follow", now) || !holdsCollar(state, userId)) return;
    if (now - lastPull < PULL_GAP_MS || channelId === SelectedChannelStore.getChannelId() || pinnedTo(state, now)?.pin === "kennel") return;
    const channel = ChannelStore.getChannel(channelId);
    // a call can be seen from outside a channel you may not open
    if (!channel || channel.guild_id && !PermissionStore.can(PermissionsBits.VIEW_CHANNEL, channel)) return;
    if (StreamerModeStore?.enabled || screenShared()) return;
    if (listsPlace([...splitList(settings.store.excludedPlaces), ...state.lock?.excluded ?? []], placeOf(channelId))) return;
    lastPull = now;
    leadTo(channelId, channel.guild_id || undefined, userId);
}

/** A bare number sent as a reply to your menu is that item of it. */
function menuAnswer(message: RawMessage): string | null {
    const number = /^\s*(\d{1,2})\s*$/.exec(message.content ?? "")?.[1];
    const answered = message.message_reference?.message_id;
    if (!number || !answered) return null;
    const menu = MessageStore.getMessage(message.channel_id, answered);
    return menu?.author?.id === UserStore.getCurrentUser().id && menu.content.startsWith(MENU_TITLE) ? `!menu ${number}` : null;
}

function onKeyholderMessage(message: RawMessage, userId: string) {
    const perms = settings.store.keyholders[userId];
    if (!perms) return;
    const forMe = isForMe(message, UserStore.getCurrentUser().id);
    // being written to earns a few answers
    if (forMe && effectiveRestraints(getState(), Date.now()).spoken) setState(spokenTo(getState(), message.channel_id));
    const parsed = parseCommand(menuAnswer(message) ?? message.content ?? "");
    // a toy set to follow words pulses once for each of theirs
    if (forMe && !parsed) hearWords(message.content ?? "");
    // their own jingle, if they picked one, in place of your holder's bell
    const jingle = getState().jingles?.[userId];
    if (forMe && jingle && settings.store.soundEffects) playJingle(jingle);
    else if (forMe && holdsCollar(getState(), userId) && settings.store.summonBell) playSound("summon");
    // "!tug" brings you over by itself
    const tugs = !!parsed?.ok && parsed.command.name === "tug" && perms.restrain;
    if (!tugs && USER_TYPES.has(message.type ?? 0)) followLeash(userId, message.channel_id);
    if (forMe && !tugs && USER_TYPES.has(message.type ?? 0)) pull(message, userId);
    if (!parsed) return explainTypo(message);
    // the wearer's own commands. A keyholder using these words is changing their own, so no answer.
    if (isOwnerName(parsed.ok ? parsed.command.name : parsed.name)) return;

    const me = UserStore.getCurrentUser().id;
    const channelId = message.channel_id;
    const target = parsed.ok ? parsed.command.target : parsed.target;
    // in servers a keyholder has to mention you, so commands meant for others pass you by
    if (target ? target !== me : !isForMe(message, me)) return;
    // two people who hold each other's keys: with nobody named, it could be for either
    if (!target && ambiguousIn(parsed.ok ? parsed.command.name : parsed.name, placeOf(channelId))) {
        const now = Date.now();
        if (now - (toldMutual.get(userId) ?? 0) < MUTUAL_TELL_MS) return;
        toldMutual.set(userId, now);
        return void reply(channelId, "We hold each other's keys, so I can't tell who a command is for. Name me: mention me after it, like !gag @me.", { id: message.id, guildId: message.guild_id });
    }

    const who = nameOf(userId);
    const to = { id: message.id, guildId: message.guild_id };
    const quiet = () => !!getState().quiet?.includes(userId);
    if (!parsed.ok) {
        // none of their words: echoing them would let them make your account say anything
        notify(`${who}: ${parsed.reason}`, "critical");
        if (quiet()) return react(channelId, message.id, "❌");
        return void reply(channelId, `I couldn't read that: ${parsed.safe ?? `!${parsed.name} needs something else`}. Send !help for the list.`, to);
    }
    const { name, text } = parsed.command;
    const attached = message.attachments?.[0] as { url?: string; content_type?: string; } | undefined;
    const picture = attached?.content_type?.startsWith("image/") ? attached.url : undefined;
    const outcome = runCommand(parsed.command, { kind: "keyholder", id: userId, perms }, placeOf(channelId), picture);
    // the message a naming day is picked on
    const { naming } = getState();
    if (name === "naming" && !outcome.refused && naming) setState({ ...getState(), naming: { ...naming, messageId: message.id } });
    if (outcome.hide) {
        hideMessage(message.id);
        notify(`${who} set a code. Ask them to delete that message: your phone still shows it.`);
    }
    // a menu number counts as the command it ran
    const did = outcome.as ?? name;
    if (!outcome.refused && !ASKS.has(did)) {
        // their words are shown to you here, and only here
        const words = outcome.hide ? "" : text && `"${text}"`;
        alertUser(`${who} used !${did}`, [outcome.reply, words, safewordAvailable() ? "/safeword releases you." : ""].filter(Boolean).join(" "));
    }
    // questions are still answered in words
    if (quiet() && !ASKS.has(did)) return react(channelId, message.id, outcome.refused ? "❌" : "✅");
    if (outcome.reply) reply(channelId, outcome.reply, to && { ...to, refused: outcome.refused });
}

/** questions: answered in words even when quiet, and no alert */
const ASKS = new Set(["suggest", "status", "help", "log", "board", "today", "menu", "dash"]);

/** Your own mistyped command, pointed out on your screen only. */
function explainOwnTypo(channelId: string, content: string) {
    const [head = ""] = content.trim().split(/\s+/);
    const meant = /^!\p{L}{2,20}$/u.test(head) ? closestCommand(head, true) : undefined;
    if (meant) sendBotMessage(channelId, { content: `That isn't a command. Did you mean \`!${meant}\`?` });
}

/** A word that is nearly a command gets the one it was probably meant to be. */
function explainTypo(message: RawMessage) {
    const me = UserStore.getCurrentUser().id;
    const [head = ""] = (message.content ?? "").trim().split(/\s+/);
    if (!/^!\p{L}{2,20}$/u.test(head) || !isForMe(message, me)) return;
    const meant = closestCommand(head);
    if (meant) reply(message.channel_id, `I don't know that command. Did you mean !${meant}?`, { id: message.id, guildId: message.guild_id });
}

/** Your name in somebody's message: a mention, or the word itself. Places you left out don't count. */
function namesMe(message: RawMessage, me: string): boolean {
    if (listsPlace(splitList(settings.store.excludedPlaces), placeOf(message.channel_id))) return false;
    if (message.mentions?.some(one => (typeof one === "string" ? one : one.id) === me)) return true;
    const user = UserStore.getCurrentUser() as { username?: string; globalName?: string; };
    const words = (message.content ?? "").toLowerCase().split(/[^\p{L}\p{N}_.]+/u);
    return [user.username, user.globalName, getState().petName].some(name => name && words.includes(name.toLowerCase()));
}

export function onMessageCreate({ message, optimistic }: { message: RawMessage; optimistic?: boolean; }) {
    const me = UserStore.getCurrentUser()?.id;
    if (!me || !message?.id || !message.author) return;

    const isOwn = message.author.id === me;
    if (optimistic) {
        if (isOwn) remember(localNonces, String(message.nonce ?? message.id));
        return;
    }
    // ephemeral messages (64) exist only on this screen, like command replies and message previews
    if ((message.flags ?? 0) & 64) return;
    if (handled.has(message.id) || SnowflakeUtils.extractTimestamp(message.id) < startedAt - 5000) return;
    remember(handled, message.id);

    // a link message is for the plugin alone: it is never something said, nor a keyholder calling you over
    if (isFrame(message.content)) {
        if (!isOwn) handleFrame(message);
        return;
    }

    if (!isOwn && !message.author.bot && namesMe(message, me)) calledBy();
    if (isOwn) onOwnMessage(message);
    else hearLate(message.channel_id, message.id, message.author.id);
    // somebody new in the chat you're reading joins the name shuffle at once
    if (!isOwn && message.channel_id === SelectedChannelStore.getChannelId() && effectiveRestraints(getState(), Date.now()).nameshuffle) syncRestraints();
    if (!isOwn && !message.author.bot && message.author.id in settings.store.wearers) {
        learnCollar(message.author.id, message.content ?? "", me);
        onWearerSeen(message.author.id);
    }
    if (!isOwn && !message.author.bot) {
        const answered = message.message_reference?.message_id;
        if (answered && sentCommands.get(answered) === message.author.id) {
            if (isPluginAnswer(message.content)) saveWearers({ ...settings.store.wearers, [message.author.id]: Date.now() });
            wearerReplies.set(message.author.id, { text: (message.content ?? "").slice(0, 500), at: Date.now() });
            replyListeners.forEach(listener => listener());
        }
        if (!answerPhone(message)) onKeyholderMessage(message, message.author.id);
    }
}

/**
 * Your second account asking, in the chat alerts go to, for a card that only reads. Nothing else it writes does
 * anything, and an account that is also one of your keyholders is treated as that, as before.
 */
function answerPhone(message: RawMessage): boolean {
    const account = settings.store.alertAccount;
    if (!validAccount(account) || message.author?.id !== account || account in settings.store.keyholders) return false;
    if (ChannelStore.getChannel(message.channel_id)?.type !== ChannelType.DM) return false;
    const asked = phoneCommand(message.content ?? "");
    if (!asked) return true;
    // a yes to something you asked for on the computer, like a lock you started
    if (asked === "confirm") {
        reply(message.channel_id, armsBound(getState(), Date.now()) ? "Your arms are bound: you can't confirm anything." : confirmPending(), { id: message.id });
        return true;
    }
    const outcome = runCommand({ name: asked, styles: [] }, { kind: "self" }, placeOf(message.channel_id));
    if (outcome.reply) reply(message.channel_id, outcome.reply, { id: message.id });
    return true;
}
