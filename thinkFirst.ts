/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Think first: a message waits before it leaves, and can be pulled back by clicking its note.

import { marks } from "./guard";
import { holdNow, postThroughGuard } from "./send";

export const thinking = { delayMs: 30_000 };

interface Held { timer: ReturnType<typeof setTimeout>; note: HTMLElement; }
const held = new Set<Held>();

function forget(entry: Held) {
    clearTimeout(entry.timer);
    entry.note.remove();
    held.delete(entry);
}

/** Keeps a message back, then sends it as it is: already gagged and counted. */
export function holdBack(channelId: string, content: string, reference: unknown, onPulled: () => void) {
    // what held you when this was gagged: if that changes while it waits, these words no longer fit
    const gaggedAs = holdNow();
    const note = document.createElement("div");
    note.className = "vc-voicebox-banner vc-voicebox-held";
    const shown = content.length > 80 ? `${content.slice(0, 80)}…` : content;
    note.textContent = `Sending in ${Math.round(thinking.delayMs / 1000)}s. Click to pull back (costs a strike): ${shown}`;
    const entry: Held = {
        note,
        timer: setTimeout(() => {
            forget(entry);
            marks.add(channelId, content, Date.now());
            postThroughGuard(channelId, content, reference, gaggedAs);
        }, thinking.delayMs)
    };
    note.onclick = () => {
        if (!held.has(entry)) return;
        forget(entry);
        onPulled();
    };
    // stacked so each one can be clicked
    if (note.style) note.style.bottom = `${130 + held.size * 56}px`;
    held.add(entry);
    document.body.appendChild(note);
}

/** Everything still waiting is dropped, unsent. */
export const dropHeld = () => [...held].forEach(forget);
