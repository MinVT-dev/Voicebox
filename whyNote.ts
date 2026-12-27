/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The small note beside something that was blocked: press it, and it says which rule it was, who set it and when it ends.

/** how long it waits to be pressed, and how long what it says stays */
export const whyTuning = { offerMs: 10_000, readMs: 30_000 };

let note: HTMLElement | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;

export function hideWhy() {
    clearTimeout(timer);
    note?.remove();
    note = undefined;
}

export function offerWhy(lines: string[]) {
    hideWhy();
    const mine = document.createElement("div");
    mine.className = "vc-voicebox-banner vc-voicebox-why";
    // read out once it is filled in
    mine.setAttribute("role", "status");
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Why was that blocked?";
    button.onclick = () => {
        clearTimeout(timer);
        // plain text only, in place of the button
        mine.textContent = lines.join("\n");
        timer = setTimeout(hideWhy, whyTuning.readMs);
    };
    mine.appendChild(button);
    document.body.appendChild(mine);
    note = mine;
    timer = setTimeout(hideWhy, whyTuning.offerMs);
}
