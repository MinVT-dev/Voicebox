/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// What Discord may ring for: under "their sounds only" just your keyholders are heard, and your
// collar's holder has a chime of their own when they join your call.

import { FluxDispatcher, SelectedChannelStore, UserStore } from "@webpack/common";

import { effectiveRestraints, holdsCollar } from "./core/events";
import { isKeyholderDm } from "./restraints";
import { settings } from "./settings";
import { playSound } from "./sound";
import { getState } from "./state";

/** the sounds other people set off; your own clicks and calls are left alone */
const NOTICES = /^(?:message|mention)\d*$|^call_ringing|^ring/;

let watching = false;
/** whether the last thing that could ring came from a keyholder */
let theirs = false;

/** Runs before Discord's own handlers, so the answer is ready when the sound is played. */
function listen(action: any): boolean {
    try {
        if (action?.type === "MESSAGE_CREATE") {
            const author = action.message?.author?.id;
            if (author && author !== UserStore.getCurrentUser()?.id) theirs = author in settings.store.keyholders;
        } else if (action?.type === "CALL_CREATE" || action?.type === "CALL_UPDATE") {
            theirs = isKeyholderDm(action.channelId);
        }
    } catch {
        // an interceptor that throws would hold up all of Discord
    }
    return false;
}

export function startRinging() {
    if (watching) return;
    watching = true;
    theirs = false;
    FluxDispatcher.addInterceptor(listen);
}

export function stopRinging() {
    if (!watching) return;
    watching = false;
    const interceptors: unknown[] = (FluxDispatcher as any)._interceptors ?? [];
    const at = interceptors.indexOf(listen);
    if (at >= 0) interceptors.splice(at, 1);
}

/** How loud a sound may be, as a share of what it would have been. */
export function soundGate(name: string): number {
    if (!watching || theirs || !NOTICES.test(name ?? "")) return 1;
    return effectiveRestraints(getState(), Date.now()).quietworld ? 0 : 1;
}

export function onVoiceStates({ voiceStates }: { voiceStates?: { userId: string; channelId?: string | null; oldChannelId?: string | null; }[]; }) {
    const { collar } = getState();
    const mine = SelectedChannelStore.getVoiceChannelId();
    if (!settings.store.holderChime || !collar || !mine) return;
    if (voiceStates?.some(v => holdsCollar(getState(), v.userId) && v.channelId === mine && v.oldChannelId !== mine)) playSound("arrive");
}
