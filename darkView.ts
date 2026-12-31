/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The dark on your screen: a blindfold's cover, the light you're allowed, and popups that say nothing while it's on.

import { Logger } from "@utils/Logger";
import { PluginNative } from "@utils/types";

import { darkTimerText, HEAVY_PERCENT } from "./core/dark";
import { GagState, TORCH_RADIUS } from "./core/types";
import { settings } from "./settings";
import { getState } from "./state";

const logger = new Logger("Voicebox");

/** the black over the window, and the words on it */
const darkParts = new Map<string, HTMLElement>();
let darkTick: ReturnType<typeof setInterval> | undefined;

function darkPart(name: "darkness" | "darkline" | "darktime", shown: boolean): HTMLElement | undefined {
    let part = darkParts.get(name);
    if (!shown) {
        part?.remove();
        darkParts.delete(name);
        return undefined;
    }
    if (!part) {
        part = document.createElement("div");
        part.className = `vc-voicebox-${name}`;
        document.body.appendChild(part);
        darkParts.set(name, part);
    }
    return part;
}

/** a torch's circle, while one is lit, and where the pointer is */
let litBy: { radius: number; percent: number; } | undefined;
let pointer = { x: "50%", y: "50%" };

/** The black itself: all one colour, or with a clear circle where the pointer is. */
function paintDark(percent: number) {
    const black = darkPart("darkness", percent > 0);
    if (!black) return;
    const dim = `rgb(0 0 0 / ${percent}%)`;
    // a blindfold that slipped leaves a gap at the bottom
    const { fx } = getState();
    black.style.clipPath = fx?.gap ? "inset(0 0 11vh 0)" : "";
    black.style.background = litBy
        ? `radial-gradient(circle ${litBy.radius}px at ${pointer.x} ${pointer.y}, rgb(0 0 0 / 0%) ${Math.round(litBy.radius * 0.6)}px, ${dim} ${litBy.radius}px)`
        : dim;
}

export function aim(event: MouseEvent) {
    pointer = { x: `${event.clientX}px`, y: `${event.clientY}px` };
    if (litBy) paintDark(litBy.percent);
}

/** Draws the blindfold this dark; 0 takes it away. A line and a timer belong to heavy. Plain text only. */
export function showDark(state: GagState, percent: number, torch?: { size: number; }) {
    clearInterval(darkTick);
    const heavy = percent >= HEAVY_PERCENT.min;
    litBy = torch && { radius: TORCH_RADIUS[Math.min(TORCH_RADIUS.length, Math.max(1, torch.size)) - 1], percent };
    paintDark(percent);
    const line = heavy ? state.dark?.line ?? (settings.store.blindfoldLine ?? "").trim() : "";
    const words = darkPart("darkline", !!line);
    if (words && words.textContent !== line) words.textContent = line;
    const timer = darkPart("darktime", heavy && !!state.dark?.timer);
    if (!timer) return;
    const tick = () => void (timer.textContent = darkTimerText(getState(), Date.now()));
    tick();
    darkTick = setInterval(tick, 1000);
}

/** while blindfolded, pop-ups don't say what was said. Unknown at first: after a reload the other half is told again */
let popupsDark: boolean | undefined;
let plainPopup: typeof Notification | undefined;
let blindPopup: typeof Notification | undefined;

/** Windows pop-ups are made by Discord's main process, so our native half is told as well. */
export function darkenPopups(on: boolean) {
    if (on === popupsDark) return;
    popupsDark = on;
    const native = (globalThis as any).VencordNative?.pluginHelpers?.Voicebox as PluginNative<typeof import("./native")> | undefined;
    native?.setDarkPopups(on).catch(error => logger.error("Could not change what pop-ups say", error));
}

/** how much of your timer is left, drawn on the taskbar icon by our native half; -1 takes it off */
let taskbar = -1;

export function showTaskbar(share: number) {
    if (share === taskbar) return;
    taskbar = share;
    const native = (globalThis as any).VencordNative?.pluginHelpers?.Voicebox as PluginNative<typeof import("./native")> | undefined;
    native?.setTaskbar?.(share).catch(error => logger.error("Could not draw on the taskbar", error));
}

/** pop-ups made in this window go through here too */
export function wrapPopups() {
    const Plain = globalThis.Notification;
    if (!Plain) return;
    plainPopup = Plain;
    blindPopup = class extends Plain {
        constructor(title: string, options?: NotificationOptions) {
            super(popupsDark ? "Discord" : title,
                popupsDark ? { silent: options?.silent, tag: options?.tag, body: "You're blindfolded." } : options);
        }
    };
    globalThis.Notification = blindPopup;
}

export function unwrapPopups() {
    // somebody who wrapped ours since then keeps theirs; ours then passes everything through
    if (plainPopup && globalThis.Notification === blindPopup) globalThis.Notification = plainPopup;
    plainPopup = blindPopup = undefined;
}
