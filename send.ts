/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Everything the plugin sends goes through here. Discord's send queue holds a message until its chat
// has been opened on this computer, which may be never while you're on another device, so these are
// posted straight away instead.

import { Logger } from "@utils/Logger";
import { RestAPI, showToast } from "@webpack/common";

import { nextGap, openSends, putSend, readFailure, SendEntry } from "./core/outbox";
import { internalMarks, internalRequest, marks } from "./guard";
import { getState } from "./state";

const logger = new Logger("Voicebox");
let count = 0;

/** the waits, in one place so a test can shorten them */
export const sendTuning = { scale: 1 };

// ---- what became of each message ----

let sends: SendEntry[] = [];
const listeners = new Set<() => void>();
/** how to try each open message again */
const jobs = new Map<number, () => void>();
const timers = new Set<ReturnType<typeof setTimeout>>();

export const sendList = (): readonly SendEntry[] => sends;
export function subscribeSends(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
}
function note(entry: SendEntry) {
    sends = putSend(sends, entry);
    listeners.forEach(listener => listener());
}

/** Tries one that failed again, by hand. It keeps its nonce, so Discord drops a double made within a few minutes. */
export function retrySend(id: number) {
    const entry = sends.find(e => e.id === id);
    if (entry?.state !== "failed" || !jobs.has(id)) return;
    note({ ...entry, state: "waiting", tries: 0 });
    jobs.get(id)!();
}

export function forgetSends() {
    for (const { id } of openSends(sends).failed) jobs.delete(id);
    sends = sends.filter(entry => entry.state === "waiting");
    listeners.forEach(listener => listener());
}

export function stopSends() {
    timers.forEach(clearTimeout);
    timers.clear();
    jobs.clear();
    sends = [];
}

/** what gags and holds you, as one text to compare: words made for one state are never sent in another */
export function holdNow(): string {
    const s = getState();
    const { lock } = s;
    return JSON.stringify([
        lock && [lock.id, lock.gag, lock.effects, lock.rules, lock.confinement, lock.blockers], s.soft, s.timed, s.restraints, s.gagRules, s.keep, s.clearWords,
        s.keyRules, s.condRules, s.collar, s.collarLevel, s.collarRules, s.droneLines
    ]);
}

/** Posts a message, and tries again when it didn't get through. mark: said before every try, so the guard knows it. */
function deliver(channelId: string, body: object, own: boolean, mark?: () => void, holds = () => "", since = holds()) {
    const id = ++lastId;
    // the nonce is how this client knows the message again when Discord hands it back, and how Discord knows a double
    const whole = { ...body, nonce: `${Date.now()}${count = (count + 1) % 1000}`, enforce_nonce: true };
    const attempt = () => {
        const entry = sends.find(e => e.id === id) ?? { id, at: Date.now(), channelId, tries: 0, state: "waiting" as const };
        if (holds() !== since) {
            jobs.delete(id);
            return note({ ...entry, state: "failed", why: "what holds you has changed since: type it again", nextAt: undefined });
        }
        const tries = entry.tries + 1;
        note({ ...entry, tries, state: "waiting", nextAt: undefined });
        mark?.();
        const data = { url: `/channels/${channelId}/messages`, body: { ...whole } };
        Promise.resolve((RestAPI as any).post(own ? internalRequest(data) : data)).then(() => {
            jobs.delete(id);
            note({ ...entry, tries, state: "sent", why: undefined, nextAt: undefined });
        }, error => {
            const { again, waitMs, why } = readFailure(error);
            const gap = again ? nextGap(tries, waitMs) : undefined;
            logger.warn(`Could not send a message (${why}), try ${tries}`, error);
            if (gap === undefined) {
                note({ ...entry, tries, state: "failed", why, nextAt: undefined });
                showToast({ text: `Voicebox: A message couldn't be sent: ${why}. The Health tab can try again.`, variant: "critical" });
                return;
            }
            note({ ...entry, tries, state: "waiting", why, nextAt: Date.now() + gap });
            const timer = setTimeout(() => {
                timers.delete(timer);
                attempt();
            }, gap * sendTuning.scale);
            timers.add(timer);
        });
    };
    jobs.set(id, attempt);
    attempt();
}
let lastId = 0;

/** Whether Discord answers, and what is still open. Nothing is sent to anybody. */
export async function checkSending(): Promise<string> {
    const { waiting, failed } = openSends(sends);
    const open = `${waiting.length} waiting, ${failed.length} failed`;
    const started = performance.now();
    try {
        await (RestAPI as any).get({ url: "/gateway" });
        return `Sending works: Discord answered in ${Math.round(performance.now() - started)} ms. ${open}.`;
    } catch (error) {
        return `Discord didn't answer: ${readFailure(error).why}. ${open}.`;
    }
}

/** One of the plugin's own messages: no gag, rule or confinement applies, and nobody is pinged. */
export function postOwn(channelId: string, content: string, to?: { id: string; guildId?: string | null; }, mention?: string[]) {
    deliver(channelId, {
        content,
        allowed_mentions: mention?.length ? { parse: [], users: mention, replied_user: false } : { parse: [], replied_user: false },
        // answering the command itself shows which one this is about
        // it still goes out if that command has been deleted in the meantime
        message_reference: to && { channel_id: channelId, message_id: to.id, guild_id: to.guildId ?? undefined, fail_if_not_exists: false }
    }, true, () => internalMarks.add(channelId, content, Date.now()));
}

export const ownReactions = new Set<string>();

/** The plugin's own reaction, which no blocker stops: an answer without a message. */
export function react(channelId: string, messageId: string, emoji: string) {
    // remembered, so it isn't taken for a reaction of yours from another device
    ownReactions.add(`${messageId}\n${emoji}`);
    if (ownReactions.size > 100) ownReactions.delete(ownReactions.values().next().value!);
    const url = `/channels/${channelId}/messages/${messageId}/reactions/${encodeURIComponent(emoji)}/@me`;
    Promise.resolve((RestAPI as any).put(internalRequest({ url }))).catch(error => logger.warn("Could not react", error));
}

/** A message that goes past the guard like anything typed, mentions and all. Mark it first. */
export function postThroughGuard(channelId: string, content: string, reference?: unknown, held?: string) {
    let first = true;
    deliver(channelId, { content, ...reference ? { message_reference: reference } : {} }, false, () => {
        // whoever sends it has marked the first try; a later one has to be known again
        if (!first) marks.add(channelId, content, Date.now());
        first = false;
    }, holdNow, held);
}
