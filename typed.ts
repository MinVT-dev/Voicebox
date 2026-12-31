/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// What you type yourself: your own commands, answers and drills, before a message goes out.

import { MessageSendListener } from "@api/MessageEvents";

import { parseCommand } from "./core/commands";
import { effectiveRestraints } from "./core/events";
import { chained } from "./core/fx";
import { saidFx } from "./core/fxAct";
import { listsPlace } from "./core/lock";
import { OutgoingMessage } from "./core/outgoing";
import { mysteryBreak, mysteryBroken, PET_KINDS } from "./core/pets";
import { splitList } from "./core/text";
import { Place } from "./core/types";
import {
    applyFx, blocked, codedSafeword, engineHooks, isAnythingActive, logger, markBroken, penalize, pendingOriginals, PRESS_MS,
    processMessage, safeword
} from "./engine";
import { notify } from "./engineAlerts";
import { keyholderIds, placeOf } from "./engineConfig";
import { marks } from "./guard";
import { part } from "./heal";
import { settings } from "./settings";
import { playSound } from "./sound";
import { getState, setState } from "./state";
import { holdBack } from "./thinkFirst";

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
export function handleTyped(channelId: string, message: { content: string; }, extra: Partial<OutgoingMessage> & { reference?: unknown; }) {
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

export const sendListener: MessageSendListener = (channelId, message, options, props) =>
    handleTyped(channelId, message, {
        hasAttachments: !!props?.hasAttachments, hasStickers: !!options?.stickerIds?.length,
        reference: (options as { replyOptions?: { messageReference?: unknown; }; } | undefined)?.replyOptions?.messageReference
    });
