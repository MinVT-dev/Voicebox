/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Your own commands on key combinations, set in the panel. A press runs the command as if you had typed it, with the
// same checks, and nothing is sent.

import { SelectedChannelStore } from "@webpack/common";

import { effectiveRestraints } from "./core/events";
import { comboOf, hotkeyProblem, isWayOut } from "./core/hotkeys";
import { isExcluded, restraintHooks } from "./restraints";
import { settings } from "./settings";
import { getState } from "./state";

/** Filled in by the part that runs typed commands, which is built on this side of the engine. */
export const hotkeyHooks = {
    run(_channelId: string, _line: string) { }
};

/** the box in the panel where a combination is being chosen: presses there are not for running */
export const CHOOSING = "vc-voicebox-combo";

function onKey(event: KeyboardEvent) {
    if (event.repeat || (event.target as Element | null)?.closest?.(`.${CHOOSING}`)) return;
    const combo = comboOf(event);
    const saved = settings.store.hotkeys;
    const line = combo && saved && Object.hasOwn(saved, combo) ? saved[combo] : undefined;
    if (!line || hotkeyProblem(line)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const channelId = SelectedChannelStore.getChannelId() ?? "";
    // gloves take shortcuts away, but never a way out
    if (!isWayOut(line) && effectiveRestraints(getState(), Date.now()).gloves && !isExcluded(channelId)) return restraintHooks.onBlocked("Gloves: no shortcuts.");
    hotkeyHooks.run(channelId, line);
}

/** Started before the restraints, whose own listeners would swallow a press first. */
export const startHotkeys = () => document.addEventListener("keydown", onKey, true);
export const stopHotkeys = () => document.removeEventListener("keydown", onKey, true);
