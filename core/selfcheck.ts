/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Tries each network block against requests made up for the purpose. Nothing is sent: the guard is
// only asked what it would do.

import { createLock } from "./lock";
import { guardRequest, Method } from "./network";
import { BLOCKERS, emptyState, GagState, HOUR, noRestraints } from "./types";

export interface Probe { name: string; method: Method; url: string; body?: object; }

export const PROBES: Probe[] = [
    { name: "reactions", method: "put", url: "/channels/1/messages/2/reactions/x/@me" },
    { name: "soundboard", method: "post", url: "/channels/1/send-soundboard-sound" },
    { name: "nickname", method: "patch", url: "/guilds/3/members/@me", body: { nick: "x" } },
    { name: "new DMs", method: "post", url: "/users/@me/channels", body: { recipient_id: "4" } },
    { name: "friend requests", method: "post", url: "/users/@me/relationships", body: { username: "x" } },
    { name: "joining servers", method: "post", url: "/invites/abc" },
    { name: "greeting stickers", method: "post", url: "/channels/1/greet" },
    { name: "voice status", method: "put", url: "/channels/1/voice-status", body: { status: "x" } },
    { name: "profile changes", method: "patch", url: "/users/@me/profile", body: { bio: "x" } },
    { name: "typing", method: "post", url: "/channels/1/typing" },
    { name: "deleting", method: "del", url: "/channels/1/messages/2" }
];

/** a lock with every block on, which exists only inside the check */
function trialState(now: number): GagState {
    const lock = createLock({
        level: "helpless", padlock: "timer", durationMs: HOUR, hardMs: HOUR, gag: { layers: ["muffled"], intensity: 1 },
        scope: { kind: "everywhere" }, excluded: [], blockers: [...BLOCKERS], confinement: [],
        rules: { forbidden: [], forbiddenAction: "block", ending: "", slowSeconds: 0, wordLimit: 0 },
        penalties: { ungagMin: 0, otherDeviceMin: 0, switchOffMin: 0, forbiddenMin: 0, capMin: 0 },
        peekAllowed: false, startedBy: "self", hasKeyholders: false, custom: { swaps: [], fillers: [] }, vocabulary: []
    }, now, "selfcheck");
    return { ...emptyState(), lock: lock.ok ? lock.value : null, restraints: { ...noRestraints(), notyping: true } };
}

/** The names of whatever would get through. Empty is what's wanted. */
export function guardDryRun(now: number): string[] {
    const state = trialState(now);
    return PROBES.filter(({ method, url, body }) => guardRequest(method, { url, body }, {
        state, now, place: channelId => ({ channelId }), isMarked: () => false, noTakeBacks: true, isOwn: () => true,
        process: () => ({ action: "pass", content: "" })
    }).allow).map(probe => probe.name);
}
