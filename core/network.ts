/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { effectiveBlockers, effectiveRestraints, holdOn } from "./events";
import { fxOn } from "./fx";
import { activeGag, listsPlace } from "./lock";
import { blockedBy, Decision, OutgoingMessage } from "./outgoing";
import { Blocker, GagState, Place } from "./types";

export type Method = "post" | "patch" | "put" | "del";

// Renaming an existing channel or thread is deliberately left alone: saving a channel's settings
// sends its name back, and gagging that would rename it for everyone.
export type RequestKind =
    "send" | "edit" | "forum" | "thread" | "reaction" | "soundboard" | "nickname" | "interaction"
    | "greet" | "voiceStatus" | "profile" | "delete" | "newDm" | "friend" | "join" | "typing";

/** about people and servers rather than any one chat */
const CONTACT_KINDS: RequestKind[] = ["newDm", "friend", "join"];

export interface Route {
    kind: RequestKind;
    channelId: string;
    guildId?: string;
    messageId?: string;
}

const ROUTES: [Method, RegExp, RequestKind][] = [
    ["post", /^\/channels\/(\d+)\/messages$/, "send"],
    ["patch", /^\/channels\/(\d+)\/messages\/(\d+)$/, "edit"],
    ["post", /^\/channels\/(\d+)\/threads$/, "forum"],
    ["post", /^\/channels\/(\d+)\/messages\/(\d+)\/threads$/, "thread"],
    ["put", /^\/channels\/(\d+)\/messages\/(\d+)\/reactions\//, "reaction"],
    ["post", /^\/channels\/(\d+)\/(?:send-soundboard-sound|voice-channel-effects)$/, "soundboard"],
    ["patch", /^\/guilds\/(\d+)\/members\/@me(?:\/nick)?$/, "nickname"],
    ["post", /^\/interactions$/, "interaction"],
    ["post", /^\/channels\/(\d+)\/greet$/, "greet"],
    ["put", /^\/channels\/(\d+)\/voice-status$/, "voiceStatus"],
    ["patch", /^\/users\/(?:@me|%40me)(?:\/profile)?$/i, "profile"],
    ["patch", /^\/guilds\/(\d+)\/profile\/(?:@me|%40me)$/i, "profile"],
    ["del", /^\/channels\/(\d+)\/messages\/(\d+)$/, "delete"],
    ["post", /^\/channels\/(\d+)\/typing$/, "typing"],
    // new contacts. Removing, blocking and leaving are never listed here, so they always work.
    ["post", /^\/users\/(?:@me|%40me)\/channels$/i, "newDm"],
    ["post", /^\/users\/(?:@me|%40me)\/relationships$/i, "friend"],
    ["put", /^\/users\/(?:@me|%40me)\/relationships\/\d+$/i, "friend"],
    ["post", /^\/invites\/[\w-]+$/, "join"]
];

/** The profile fields that carry words. Everything else, passwords included, is never touched. */
const PROFILE_WORDS = ["bio", "pronouns", "global_name", "nick"];

/** and what shows of you, which only a display stand keeps as it is */
const PROFILE_LOOKS = [...PROFILE_WORDS, "avatar", "banner", "accent_color", "avatar_decoration_id", "avatar_decoration_sku_id"];

export function classify(method: Method, url: string): Route | null {
    const path = url.replace(/^https?:\/\/[^/]+/, "").replace(/^\/api\/v\d+/, "").split("?")[0];
    for (const [verb, pattern, kind] of ROUTES) {
        const match = verb === method && pattern.exec(path);
        if (!match) continue;
        if (kind === "nickname" || kind === "profile") return { kind, channelId: "", guildId: match[1] };
        if (CONTACT_KINDS.includes(kind)) return { kind, channelId: "" };
        return { kind, channelId: match[1] ?? "", messageId: match[2] };
    }
    return null;
}

/**
 * Remembers text this plugin produced, so the second net does not gag it again. Only the plugin
 * adds entries; nothing typed in a message can create one.
 */
export function createMarks(ttlMs = 10 * 60_000, limit = 200) {
    const marks = new Map<string, number>();
    const key = (channelId: string, content: string) => `${channelId}\n${content.trim()}`;
    return {
        add(channelId: string, content: string, now: number) {
            marks.delete(key(channelId, content));
            marks.set(key(channelId, content), now + ttlMs);
            if (marks.size > limit) marks.delete(marks.keys().next().value!);
        },
        has: (channelId: string, content: string, now: number) => (marks.get(key(channelId, content)) ?? 0) > now,
        clear: () => marks.clear()
    };
}

export interface GuardDeps {
    state: GagState;
    now: number;
    place(channelId: string): Place;
    isMarked(channelId: string, content: string): boolean;
    /** places the wearer excluded */
    excluded?: string[];
    /** whether your own messages may not be deleted while locked or collared */
    noTakeBacks?: boolean;
    isOwn?(channelId: string, messageId: string): boolean;
    keyholders?: string[];
    /** whether there already is a DM with someone */
    hasDm?(userId: string): boolean;
    curfew?: string;
    /** what a soundboard sound is called */
    soundName?(soundId: string): string | undefined;
    /** the shared pipeline, with its side effects (logging, penalties) */
    process(message: OutgoingMessage): Decision;
}

/** penalty is only set for blocks the message pipeline never saw, so nothing is counted twice */
export type Verdict = { allow: true; data: any; }
    /** silent: dropped without a word, as if it had worked */
    | { allow: false; reason: string; penalty?: "blocked"; silent?: boolean; };

/** Discord puts the body in `body`, or as JSON inside a multipart field when files go along. */
function readPayload(data: any) {
    const field = data.fields?.find((f: any) => f.name === "payload_json");
    if (!field) {
        return { payload: data.body ?? {}, write: (payload: any) => ({ ...data, body: payload }) };
    }
    return {
        payload: JSON.parse(field.value),
        write: (payload: any) => ({
            ...data,
            fields: data.fields.map((f: any) => f === field ? { ...f, value: JSON.stringify(payload) } : f)
        })
    };
}

const hasTypedText = (options: any[] | undefined): boolean =>
    !!options?.some(o => (o.type === 3 && String(o.value ?? "").trim()) || hasTypedText(o.options));

export function guardRequest(method: Method, data: any, deps: GuardDeps): Verdict {
    const allow: Verdict = { allow: true, data };
    if (!data || typeof data !== "object" || typeof data.url !== "string") return allow;
    const route = classify(method, data.url);
    if (!route) return allow;

    const { state, now } = deps;
    const gagBlocks = (place: Place, blocker: Blocker): Verdict | null => {
        const active = activeGag(state, place, now);
        if (!active || !effectiveBlockers(state, now, !!active.lock).includes(blocker)) return null;
        const decision = blockedBy(blocker, !!active.lock);
        return { allow: false, reason: decision.action === "block" ? decision.reason : "", penalty: active.lock ? "blocked" : undefined };
    };

    // on show, how you look stays as it is. Nothing is lost over trying
    const onDisplay: Verdict | null = fxOn(state, "display", now) ? { allow: false, reason: "Display stand: your status, name and picture stay as they are." } : null;
    if (route.kind === "typing") {
        const hidden = effectiveRestraints(state, now).notyping && !listsPlace([...deps.excluded ?? [], ...state.lock?.excluded ?? []], deps.place(route.channelId));
        return hidden ? { allow: false, reason: "Hidden typing.", silent: true } : allow;
    }
    if (route.kind === "reaction") return gagBlocks(deps.place(route.channelId), "reactions") ?? allow;
    if (route.kind === "soundboard") {
        const place = deps.place(route.channelId);
        const blocked = gagBlocks(place, "soundboard");
        if (blocked) return blocked;
        const soundId = data.body?.sound_id;
        if (soundId === undefined || !state.sounds?.length || !effectiveRestraints(state, now).soundonly
            || listsPlace([...deps.excluded ?? [], ...state.lock?.excluded ?? []], place)) return allow;
        const name = deps.soundName?.(String(soundId))?.toLowerCase();
        return name && state.sounds.includes(name) ? allow
            : { allow: false, reason: "Soundboard voice: only the sounds they allow." };
    }
    if (route.kind === "nickname" && onDisplay) return onDisplay;
    if (route.kind === "nickname") return gagBlocks({ channelId: "", guildId: route.guildId }, "nickname") ?? allow;
    if (route.kind === "greet") return gagBlocks(deps.place(route.channelId), "stickers") ?? allow;
    if (route.kind === "voiceStatus") return gagBlocks(deps.place(route.channelId), "voiceStatus") ?? allow;

    if (route.kind === "delete") {
        const place = deps.place(route.channelId);
        const bound = !!state.collar || !!activeGag(state, place, now)?.lock;
        if (!deps.noTakeBacks || !bound || listsPlace([...deps.excluded ?? [], ...state.lock?.excluded ?? []], place)
            || !deps.isOwn?.(route.channelId, route.messageId!)) return allow;
        return { allow: false, reason: "No take-backs: your messages stay.", penalty: state.lock ? "blocked" : undefined };
    }

    if (CONTACT_KINDS.includes(route.kind)) {
        if (!state.lock || !effectiveBlockers(state, now, true).includes("newContacts")) return allow;
        const body = data.body ?? {};
        // blocking someone is never stopped
        if (route.kind === "friend" && method === "put" && body.type === 2) return allow;
        if (route.kind === "newDm") {
            const ids: string[] = body.recipients ?? (body.recipient_id ? [body.recipient_id] : []);
            if (ids.every(id => deps.keyholders?.includes(id) || deps.hasDm?.(id))) return allow;
        }
        return { allow: false, reason: "Your lock blocks new DMs, friends and servers.", penalty: "blocked" };
    }

    const { payload, write } = readPayload(data);

    if (route.kind === "profile") {
        // your profile isn't in any one place, so a lock's say counts wherever it is worn
        const words = PROFILE_WORDS.some(field => payload[field] !== undefined);
        if (onDisplay && PROFILE_LOOKS.some(field => payload[field] !== undefined)) return onDisplay;
        if (!words || !state.lock || !effectiveBlockers(state, now, true).includes("profile")) return allow;
        return { allow: false, reason: "Your lock blocks status and profile changes.", penalty: "blocked" };
    }

    if (route.kind === "interaction") {
        // 2 is a slash command, 5 a submitted form; both can carry typed text to a bot
        const typed = (payload.type === 2 && hasTypedText(payload.data?.options)) || payload.type === 5;
        const place = { channelId: payload.channel_id, guildId: payload.guild_id };
        if (!typed) return allow;
        // typed text for a bot is still talking
        const hold = holdOn(state, { ...deps.place(payload.channel_id), ...place }, now, deps.excluded ?? [], deps.curfew);
        if (hold) return { allow: false, reason: hold.reason };
        return gagBlocks(place, "botCommands") ?? allow;
    }

    const place = deps.place(route.channelId);
    let changed = false;
    let blocked = "";

    const run = (content: string, extra: Partial<OutgoingMessage> = {}): string => {
        if (blocked) return content;
        const decision = deps.process({ place, content, now, alreadyGagged: deps.isMarked(route.channelId, content), ...extra });
        if (decision.action === "block") blocked = decision.reason;
        else if (decision.content !== content) changed = true;
        return decision.action === "block" ? content : decision.content;
    };
    const title = (value: string) => run(value, { isTitle: true });

    const message = (body: any): any => {
        const next = { ...body };
        const extra = {
            isEdit: route.kind === "edit",
            hasAttachments: !!(body.attachments?.length || data.attachments?.length),
            hasStickers: !!body.sticker_ids?.length,
            isForward: body.message_reference?.type === 1
        };
        // an edit that only removes an embed or attachment carries no text at all
        if (route.kind !== "edit" || typeof body.content === "string") next.content = run(body.content ?? "", extra);
        if (body.poll) {
            next.poll = {
                ...body.poll,
                question: { ...body.poll.question, text: title(body.poll.question?.text ?? "") },
                answers: body.poll.answers?.map((a: any) => ({ ...a, poll_media: { ...a.poll_media, text: title(a.poll_media?.text ?? "") } }))
            };
        }
        return next;
    };

    let result = payload;
    if (route.kind === "send" || route.kind === "edit") result = message(payload);
    else {
        result = { ...payload };
        if (typeof payload.name === "string") result.name = title(payload.name);
        if (route.kind === "forum" && payload.message) result.message = message(payload.message);
    }

    if (blocked) return { allow: false, reason: blocked };
    return changed ? { allow: true, data: write(result) } : allow;
}
