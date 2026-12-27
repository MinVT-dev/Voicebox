/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// What to do about something sent from another device, which has already gone out. It can only be
// edited or deleted, so unlike a typed message it is never simply "blocked" and left as it was.

import { answers, greetingOwed, greets, releaseLineDue, vowDue } from "./calls";
import { nextNumber } from "./drills";
import { chokerLevel, effectiveBlockers, effectiveRestraints, effectiveRules, holdOn, sentLastHour, wornGag } from "./events";
import { garble, textRestraints } from "./gags";
import { activeGag, listsPlace } from "./lock";
import { OutgoingConfig, OutgoingMessage } from "./outgoing";
import { shrinkLimit, speechVerdict, spendsSpeech } from "./speech";
import { containsEmoji, containsGifLink, containsLink, GIF_LINK, underline, withoutEmoji, withoutSeal } from "./text";
import { Blocker, CHOKER_LIMITS, GagState, HOUR, Place } from "./types";
import { applySwaps, wornSwaps } from "./words";

export interface PhoneMessage extends Pick<OutgoingMessage, "place" | "content" | "now" | "isEdit" | "hasAttachments"> {
    stickers?: boolean;
    poll?: boolean;
    forward?: boolean;
}

export type PhoneConfig = OutgoingConfig & {
    /** delete what can't be gagged */
    lockdown?: boolean;
};

export type PhoneVerdict =
    /** nothing worn reaches this message */
    | { action: "ignore"; }
    | { action: "keep"; }
    | { action: "edit"; content: string; dropAttachments: boolean; why: string; }
    | { action: "delete"; why: string; };

const MUFFLED = "mmph";

/** Whether a reaction made here is one your gag doesn't allow, so one from elsewhere should be taken back. */
export function reactionBlocked(state: GagState, place: Place, now: number, excluded: string[]): boolean {
    if (listsPlace([...excluded, ...state.lock?.excluded ?? []], place)) return false;
    const active = activeGag(state, place, now);
    return !!active && effectiveBlockers(state, now, !!active.lock).includes("reactions");
}

export function phoneVerdict(state: GagState, message: PhoneMessage, config: PhoneConfig): PhoneVerdict {
    const { place, content, now, isEdit } = message;
    if (listsPlace([...config.excluded ?? [], ...state.lock?.excluded ?? []], place)) return { action: "ignore" };
    // the answer a holder is waiting for is left as it is
    if (!isEdit && (answers(state, place, content, now) || nextNumber(state, place, content, now)
        || releaseLineDue(state, content) || vowDue(state, place, content, now))) return { action: "keep" };
    const owed = isEdit ? null : greetingOwed(state, place, now);
    if (owed && greets(content, owed)) return { action: "keep" };

    const active = activeGag(state, place, now);
    const on = effectiveRestraints(state, now);
    const blockers = effectiveBlockers(state, now, !!active?.lock);
    const rules = active ? effectiveRules(state, active.lock?.rules ?? config.rules, now, place) : undefined;

    const speech = speechVerdict(state, content, place, now, config);
    const confined = !!state.lock?.confinement.length && !listsPlace(state.lock.confinement, place);
    const letters = (state.letters ?? []).reduce((sum, [at, n]) => now - at < HOUR ? sum + n : sum, 0);
    const rationed = !isEdit && ((!!rules?.ration && sentLastHour(state, now) >= rules.ration && !state.granted)
        || (!!rules?.letters && letters + [...content].length > rules.letters));
    const held = holdOn(state, place, now, config.excluded ?? [], config.curfew)?.reason
        ?? (greetingOwed(state, place, now) && !greets(content, state.greeting!) ? "Your holder wasn't greeted first." : undefined)
        ?? (speech?.verdict === "block" ? speech.reason : undefined)
        // there is no reviewing a message that is already out
        ?? (on.review ? "Speech review: it went out without approval." : undefined)
        ?? (confined ? "Sent outside your confinement." : undefined)
        ?? (rationed ? "Past your message ration." : undefined);

    if (!active && !held && !spendsSpeech(state, now) && speech?.verdict !== "asIs") return { action: "ignore" };

    // an edit is never deleted: that would destroy a message that may be much older than the restriction
    const mayDelete = !!config.lockdown && !isEdit;
    const blocked = (blocker: Blocker, present: boolean | undefined) => !!present && blockers.includes(blocker);
    const files = blocked("attachments", message.hasAttachments);

    const edit = (text: string, why: string, dropAttachments = files): PhoneVerdict =>
        text === content && !dropAttachments ? { action: "keep" } : { action: "edit", content: text, dropAttachments, why };

    if (held) {
        if (mayDelete) return { action: "delete", why: held };
        // nothing but a sticker or a poll: there is no text to replace
        if (!content && !message.hasAttachments) return { action: "keep" };
        return edit(MUFFLED, held, !!message.hasAttachments);
    }

    const uneditable = blocked("stickers", message.stickers) || blocked("forwarding", message.forward)
        || (!!message.poll && !!active?.lock);
    if (mayDelete && (uneditable || files || blocked("gifs", containsGifLink(content)))) {
        return { action: "delete", why: "Something your restrictions block, which can't be gagged." };
    }

    if (speech?.verdict === "asIs" || !active) return { action: "keep" };
    if (!content.trim()) return files ? edit(MUFFLED, "A blocked attachment.") : { action: "keep" };

    // take out what is blocked, then fit what is left inside every limit, then gag it
    let body = withoutSeal(content);
    if (blockers.includes("gifs")) body = body.replace(new RegExp(GIF_LINK.source, "gi"), "");
    if (blockers.includes("links") && containsLink(body)) body = body.replace(/<?https?:\/\/\S+/gi, "");
    if (blockers.includes("emoji") && containsEmoji(body)) body = withoutEmoji(body);
    if (rules!.wordLimit > 0) body = body.trim().split(/\s+/).slice(0, rules!.wordLimit).join(" ");

    const worn = wornGag(state, active.gag, !!active.lock, now);
    let gagged = body.trim() && garble(applySwaps(body.trim(), wornSwaps(state, on)), {
        layers: worn.layers,
        intensity: worn.intensity,
        strict: !!active.lock,
        ...textRestraints(on),
        droneLines: state.droneLines,
        letterRules: state.gagRules,
        keep: [...config.keep ?? [], ...state.keep ?? []],
        custom: active.lock?.custom ?? config.custom,
        vocabulary: active.lock?.vocabulary ?? config.vocabulary
    }).trim();

    const choker = chokerLevel(state, now);
    const limit = Math.min(config.limit, choker ? CHOKER_LIMITS[choker - 1] : Infinity, on.shrink ? shrinkLimit(state, now) : Infinity);
    gagged = [...gagged].slice(0, limit).join("").trim() || MUFFLED;

    return edit(underline(gagged, config.limit, on.waxseal, config.tag), "Sent from another device.");
}
