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

import { internalMarks, internalRequest } from "./guard";

const logger = new Logger("Voicebox");
let count = 0;

const request = (channelId: string, body: object) => ({
    url: `/channels/${channelId}/messages`,
    // the nonce is how this client knows the message again when Discord hands it back
    body: { ...body, nonce: `${Date.now()}${count = (count + 1) % 1000}` }
});

function post(data: object) {
    Promise.resolve((RestAPI as any).post(data)).catch(error => {
        logger.warn("Could not send a message", error);
        showToast({ text: "Voicebox: A message couldn't be sent.", variant: "critical" });
    });
}

/** One of the plugin's own messages: no gag, rule or confinement applies, and nobody is pinged. */
export function postOwn(channelId: string, content: string, to?: { id: string; guildId?: string | null; }, mention?: string[]) {
    internalMarks.add(channelId, content, Date.now());
    post(internalRequest(request(channelId, {
        content,
        allowed_mentions: mention?.length ? { parse: [], users: mention, replied_user: false } : { parse: [], replied_user: false },
        // answering the command itself shows which one this is about
        // it still goes out if that command has been deleted in the meantime
        message_reference: to && { channel_id: channelId, message_id: to.id, guild_id: to.guildId ?? undefined, fail_if_not_exists: false }
    })));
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
export function postThroughGuard(channelId: string, content: string, reference?: unknown) {
    post(request(channelId, { content, ...reference ? { message_reference: reference } : {} }));
}
