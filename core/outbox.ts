/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// What to do when a message of the plugin's own doesn't go out: try again a few times, further apart each time, or say
// why not. Each try carries the same nonce with Discord's own check for doubles, which holds for a few minutes, so all
// tries fall inside two. Pure.

export const RETRY_GAPS = [2000, 5000, 12_000, 30_000, 60_000] as const;
export const SEND_LOG_LIMIT = 30;

export interface SendEntry { id: number; at: number; channelId: string; tries: number; state: "waiting" | "sent" | "failed"; why?: string; nextAt?: number; }

interface SendError { status?: number; message?: string; body?: { message?: unknown; retry_after?: unknown; }; }

/** no answer at all, as the client words it: only these are worth another try without a status */
const NO_ANSWER = /terminated|network|offline|timed? ?out|failed to fetch|econn|enotfound/i;

/** Whether a failure may pass by itself, how long Discord asked to wait, and a plain reason. */
export function readFailure(error: unknown): { again: boolean; waitMs?: number; why: string; } {
    const { status, message, body } = (error ?? {}) as SendError;
    if (!status) return NO_ANSWER.test(String(message ?? "")) ? { again: true, why: "no connection" } : { again: false, why: "it was stopped before it left" };
    if (status === 429) {
        const seconds = Number(body?.retry_after);
        return { again: true, waitMs: seconds > 0 ? Math.ceil(seconds * 1000) : undefined, why: "Discord asked to slow down" };
    }
    if (status >= 500 || status === 408) return { again: true, why: `Discord had trouble (${status})` };
    if (status === 403) return { again: false, why: "you can't write there" };
    if (status === 404) return { again: false, why: "that chat is gone" };
    return { again: false, why: `Discord refused it (${status})` };
}

/** How long to wait before the next try, or nothing when it has had them all. */
export function nextGap(tries: number, waitMs = 0): number | undefined {
    const gap = RETRY_GAPS[tries - 1];
    return gap === undefined || waitMs > RETRY_GAPS.at(-1)! ? undefined : Math.max(gap, waitMs);
}

/** The list with one entry new or changed, the newest last. What is still waiting is never pushed out. */
export function putSend(list: readonly SendEntry[], entry: SendEntry): SendEntry[] {
    const next = list.some(old => old.id === entry.id) ? list.map(old => old.id === entry.id ? entry : old) : [...list, entry];
    const spare = next.length - SEND_LOG_LIMIT;
    let dropped = 0;
    return spare <= 0 ? next : next.filter(old => old.state === "waiting" || dropped >= spare || !++dropped);
}

export const openSends = (list: readonly SendEntry[]) => ({
    waiting: list.filter(entry => entry.state === "waiting"), failed: list.filter(entry => entry.state === "failed")
});
