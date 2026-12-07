/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Acts on what the wearer did from another device: one edit or delete at a time, and one summary
// to the keyholder rather than a notice for every message.

import { Logger } from "@utils/Logger";
import { RestAPI } from "@webpack/common";

import { activeGag } from "./core/lock";
import { phoneVerdict, reactionBlocked } from "./core/phone";
import { splitList } from "./core/text";
import { Place } from "./core/types";
import { countMessage, notify, outgoingConfig, placeOf, recordTamper, sendPlain } from "./engine";
import { internalRequest, marks } from "./guard";
import { ownReactions } from "./send";
import { settings } from "./settings";
import { getState } from "./state";

const logger = new Logger("Voicebox");
/** between two automatic edits or deletes */
const GAP_MS = 2000;
const QUEUE_LIMIT = 50;
const DIGEST_WAIT_MS = 30_000;
const DIGEST_GAP_MS = 5 * 60_000;

export interface DeviceMessage {
    id: string;
    channel_id: string;
    content?: string;
    type?: number;
    attachments?: unknown[];
    sticker_items?: unknown[];
    poll?: unknown;
    message_reference?: { type?: number; };
}

/** an edit, a delete when there's no content, or with an emoji a reaction to take back */
interface Job { channelId: string; id: string; content?: string; dropAttachments?: boolean; emoji?: string; }

const queue: Job[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let lastRun = 0;
const tally = { messages: 0, gagged: 0, deleted: 0, missed: 0 };
let digestTimer: ReturnType<typeof setTimeout> | undefined;
let lastDigest = 0;

const clearTally = () => void Object.assign(tally, { messages: 0, gagged: 0, deleted: 0, missed: 0 });

/** Forgets everything queued. Used when the plugin stops. */
export function resetQueue() {
    queue.length = 0;
    clearTimeout(timer);
    clearTimeout(digestTimer);
    timer = digestTimer = undefined;
    lastRun = lastDigest = 0;
    clearTally();
}

function schedule() {
    if (timer || !queue.length) return;
    const wait = Math.max(0, lastRun + GAP_MS - Date.now());
    if (wait) timer = setTimeout(runNext, wait);
    else runNext();
}

function runNext() {
    timer = undefined;
    const job = queue.shift();
    if (!job) return;
    lastRun = Date.now();

    const url = `/channels/${job.channelId}/messages/${job.id}`;
    const failed = (error: unknown) => {
        tally.missed++;
        logger.warn("Could not deal with a message from another device", error);
        notify("A message from another device couldn't be changed.", "critical");
    };
    try {
        let request: Promise<unknown>;
        if (job.emoji !== undefined) {
            request = (RestAPI as any).del(internalRequest({ url: `${url}/reactions/${encodeURIComponent(job.emoji)}/@me` }));
        } else if (job.content === undefined) {
            // the plugin's own delete, which "no take-backs" is not about
            request = (RestAPI as any).del(internalRequest({ url }));
            tally.deleted++;
        } else {
            // so the edit isn't taken for another one from outside when it comes back
            marks.add(job.channelId, job.content, Date.now());
            const body = { content: job.content, ...job.dropAttachments && { attachments: [] } };
            request = (RestAPI as any).patch(internalRequest({ url, body }));
            tally.gagged++;
        }
        Promise.resolve(request).catch(failed);
    } catch (error) {
        failed(error);
    }
    schedule();
}

/**
 * Judges one message, or one edit, that did not come from this client. quiet: hide what it says
 * where something is worn, but count nothing against the wearer.
 */
export function handleDevice(message: DeviceMessage, isEdit: boolean, quiet = false) {
    const { channel_id: channelId, id, content = "" } = message;
    const place: Place = placeOf(channelId);
    const now = Date.now();
    const verdict = phoneVerdict(getState(), {
        place, content, now, isEdit,
        hasAttachments: !!message.attachments?.length,
        stickers: !!message.sticker_items?.length,
        poll: !!message.poll,
        forward: message.message_reference?.type === 1
    }, { ...outgoingConfig(), lockdown: settings.store.phoneLockdown });

    const locked = !!activeGag(getState(), place, now)?.lock;
    if (!isEdit && locked && !quiet) {
        tally.messages++;
        recordTamper("A message was sent from another device during a lock.", "otherDevice", true);
        scheduleDigest();
    }
    if (verdict.action === "ignore") return;
    if (!isEdit && !quiet && verdict.action !== "delete") countMessage(place, now, [...content].length);
    if (verdict.action === "keep" || !settings.store.regagOtherDevice) return;

    if (queue.length >= QUEUE_LIMIT) {
        tally.missed++;
        return notify("Too many messages from another device at once: one was left as it was.", "critical");
    }
    queue.push(verdict.action === "delete" ? { channelId, id }
        : { channelId, id, content: verdict.content, dropAttachments: verdict.dropAttachments });
    schedule();
}

/**
 * A reaction of yours that this client didn't stop, because it was made elsewhere. While reactions
 * are blocked it is taken back.
 */
export function handleReaction(channelId: string, messageId: string, emoji: { name?: string; id?: string | null; }) {
    const name = emoji.id ? `${emoji.name}:${emoji.id}` : emoji.name;
    if (!name || !settings.store.phoneReactions || ownReactions.has(`${messageId}\n${name}`)) return;
    if (!reactionBlocked(getState(), placeOf(channelId), Date.now(), splitList(settings.store.excludedPlaces))) return;
    if (queue.length >= QUEUE_LIMIT) return;
    queue.push({ channelId, id: messageId, emoji: name });
    schedule();
}

function scheduleDigest() {
    if (digestTimer || !settings.store.tellKeyholder) return;
    digestTimer = setTimeout(flushDigest, Math.max(DIGEST_WAIT_MS, lastDigest + DIGEST_GAP_MS - Date.now()));
}

/** Tells the keyholder what happened since the last summary. */
export function flushDigest() {
    clearTimeout(digestTimer);
    digestTimer = undefined;
    const { lock } = getState();
    if (!tally.messages || !settings.store.tellKeyholder || !lock) return;

    const parts = [
        `${tally.gagged} gagged`,
        tally.deleted ? `${tally.deleted} deleted` : "",
        tally.missed ? `${tally.missed} left as they were` : ""
    ].filter(Boolean);
    if (sendPlain(lock.startedBy, `[Voicebox] ${tally.messages} messages from another device during the lock (${parts.join(", ")}).`)) {
        lastDigest = Date.now();
        clearTally();
    }
}
