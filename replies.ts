/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// What the plugin says in a chat for you: in turn, in parts, and never too many at once.

import { dress, splitCard } from "./core/format";
import { MINUTE } from "./core/types";
import { session } from "./engine";
import { notify } from "./engineAlerts";
import { postOwn } from "./send";

/** at most this many answers a minute, and this far apart in one chat */
const REPLY_LIMIT = 8;
const REPLY_GAP_MS = 3000;
export const replyTimes: { at: number; channelId: string; }[] = [];
export const waitingReplies = new Set<ReturnType<typeof setTimeout>>();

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
