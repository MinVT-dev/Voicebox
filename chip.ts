/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The status chip on your screen: where it sits, the handle you drag it by, and when it steps aside. Everything but the
// handle lets clicks through.

import { Anchor, chipSpot, covers, placeOfDrag, readPlace } from "./core/chip";
import { settings } from "./settings";

const TYPING_MS = 2500;

let chip: HTMLElement | undefined;
let grip: HTMLElement | undefined;
let spot = { left: 0, top: 0 };
let listening = false;
let dragging: { dx: number; dy: number; } | undefined;
let hovered = false;
let typedAt = 0;
let typingTimer: ReturnType<typeof setTimeout> | undefined;
let pointerFrame = 0;

const sizeOf = (el: HTMLElement) => ({ width: el.offsetWidth, height: el.offsetHeight });
const win = () => ({ width: window.innerWidth, height: window.innerHeight });

/** the message box of the chat on screen, which the chip rests on until you drag it */
function messageBox(): Anchor | undefined {
    const rect = document.querySelector('main [class*="channelTextArea"]')?.getBoundingClientRect();
    return rect && rect.width > 200 ? { right: rect.right, top: rect.top } : undefined;
}

function settle() {
    if (!chip || !grip) return;
    if (!dragging) spot = chipSpot(readPlace(settings.store.chipPlace), sizeOf(chip), win(), messageBox());
    for (const el of [chip, grip]) Object.assign(el.style, { left: `${spot.left}px`, top: `${spot.top}px` });
}

function dim() {
    if (!chip || !grip) return;
    const faded = !dragging && settings.store.chipFade && (hovered || Date.now() - typedAt < TYPING_MS);
    const gone = settings.store.chipFullscreen && !!document.fullscreenElement;
    for (const el of [chip, grip]) {
        el.classList.toggle("vc-voicebox-faded", faded && !gone);
        el.classList.toggle("vc-voicebox-gone", gone);
    }
}

const onPointer = (event: MouseEvent) => {
    if (dragging && chip) {
        spot = { left: event.clientX - dragging.dx, top: event.clientY - dragging.dy };
        settle();
        return;
    }
    if (pointerFrame) return;
    pointerFrame = requestAnimationFrame(() => {
        pointerFrame = 0;
        const over = !!chip && event.target !== grip && covers(spot, sizeOf(chip), event.clientX, event.clientY);
        if (over === hovered) return;
        hovered = over;
        dim();
    });
};
const onDrop = () => {
    if (!dragging || !chip) return;
    dragging = undefined;
    settings.store.chipPlace = placeOfDrag(spot.left, spot.top, sizeOf(chip), win());
    settle();
    dim();
};
const onTyping = () => {
    typedAt = Date.now();
    dim();
    clearTimeout(typingTimer);
    typingTimer = setTimeout(dim, TYPING_MS + 50);
};

function listen() {
    if (listening) return;
    listening = true;
    document.addEventListener("mousemove", onPointer);
    document.addEventListener("mouseup", onDrop);
    document.addEventListener("input", onTyping, true);
    document.addEventListener("fullscreenchange", dim);
    window.addEventListener("resize", settle);
}

/** Puts the chip in its place, with its handle. what: everything on it, in full, shown when the handle is pointed at. */
export function placeChip(el: HTMLElement | undefined, what: string) {
    // nothing to measure where there is no real page
    if (el && typeof el.getBoundingClientRect !== "function") return;
    chip = el;
    if (!el) {
        grip?.remove();
        grip = undefined;
        return;
    }
    if (!grip) {
        grip = document.createElement("div");
        grip.className = "vc-voicebox-grip";
        grip.textContent = "⠿";
        grip.addEventListener("mousedown", event => {
            event.preventDefault();
            dragging = { dx: event.clientX - spot.left, dy: event.clientY - spot.top };
            dim();
        });
        // back to where it rests by itself
        grip.addEventListener("dblclick", () => {
            settings.store.chipPlace = {};
            settle();
        });
        document.body.appendChild(grip);
        listen();
    }
    const title = `${what}\n\nDrag to move. Double-click to put it back.`;
    if (grip.title !== title) grip.title = title;
    settle();
    dim();
}

export function stopChip() {
    grip?.remove();
    chip = grip = dragging = undefined;
    hovered = false;
    clearTimeout(typingTimer);
    if (!listening) return;
    listening = false;
    document.removeEventListener("mousemove", onPointer);
    document.removeEventListener("mouseup", onDrop);
    document.removeEventListener("input", onTyping, true);
    document.removeEventListener("fullscreenchange", dim);
    window.removeEventListener("resize", settle);
}
