/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The first-run guide on the Home tab: what is worth doing once, and which of it is done.

import { DEFAULT_PERMISSIONS, GagState, PERMISSION_NAMES, Permissions } from "./types";

export interface SetupStep {
    id: "gag" | "keyholder" | "permissions" | "try";
    label: string;
    done: boolean;
}

export function setupSteps(state: GagState, { gagType, keyholders }: { gagType: string; keyholders: Record<string, Permissions>; }): SetupStep[] {
    const holders = Object.values(keyholders);
    const changed = holders.some(perms => PERMISSION_NAMES.some(name => !!perms[name] !== DEFAULT_PERMISSIONS[name]));
    return [
        // keeping what you start with counts once you say so
        { id: "gag", label: "Pick your usual gag", done: gagType !== "muffled" || !!state.setup?.gag },
        { id: "keyholder", label: "Add a keyholder", done: holders.length > 0 },
        { id: "permissions", label: "Choose what your keyholder may do", done: holders.length > 0 && (changed || !!state.setup?.permissions) },
        { id: "try", label: "Try a gag", done: state.log.messages > 0 || state.log.gaggedMs > 0 }
    ];
}

/** until everything is done, or it is put away */
export const showSetup = (state: GagState, steps: SetupStep[]): boolean => !state.setup?.hidden && steps.some(step => !step.done);
