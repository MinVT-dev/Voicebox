/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// "!permit" and "!revoke": the wearer changes what a keyholder may do, from wherever they are.
// Only the wearer ever gets here, and it works during a lock, in both directions.

import { holderOnlyCollar } from "./events";
import { plural } from "./format";
import { ROLE_NAMES, roleOf, ROLES } from "./roles";
import { GagState, PERMISSION_NAMES, Permissions } from "./types";

export const PERMIT_USAGE = "Use `!permit rename` or `!revoke rename` in your keyholder's DM, or add their mention. "
    + `\`!permit\` alone shows what they may do. Names: ${PERMISSION_NAMES.join(", ")}, all. A role sets them in one go: ${ROLE_NAMES.map(name => `\`!permit ${name}\``).join(", ")}.`;

export function setPermissions(
    holders: Record<string, Permissions>, id: string, names: (keyof Permissions)[], allowed: boolean
): Record<string, Permissions> {
    const changed = { ...holders[id] };
    names.forEach(name => changed[name] = allowed);
    return { ...holders, [id]: changed };
}

/** What one keyholder may and may not do. */
export function permissionCard(id: string, permissions: Permissions): string {
    const list = (allowed: boolean) => PERMISSION_NAMES.filter(name => !!permissions[name] === allowed).join(", ") || "nothing";
    // a mention in a reply shows their name without pinging them
    const role = roleOf(permissions);
    return `<@${id}> may: ${list(true)}\nMay not: ${list(false)}${role ? `\nThat is the ${ROLES[role].label} role.` : ""}`;
}

/**
 * Whether putting keys on the running lock would let others open what only the collar's holder may: a lock that
 * didn't have them, while a steel collar or the holder-only switch is in force.
 */
export const keysWouldOpen = (state: GagState, holderOnly: boolean) =>
    !!state.lock && !state.lock.twoKeys && holderOnlyCollar(state, holderOnly);

/** Something to know after taking the release permission away during a lock, or "". */
export function releaseWarning(state: GagState, holders: Record<string, Permissions>): string {
    const { lock } = state;
    if (!lock) return "";
    const able = Object.values(holders).filter(p => p.release).length;
    if (!able) return "No keyholder may release you now. This lock ends only on its own terms or at the hard release.";
    const keys = lock.twoKeys ? lock.keys ?? 2 : 1;
    if (able < keys) return `This lock needs ${keys} keys, and only ${plural(able, "keyholder")} may release you now.`;
    return "";
}
