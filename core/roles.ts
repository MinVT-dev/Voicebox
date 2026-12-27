/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Ready-made sets of permissions, for giving a keyholder a part to play in one press. A role is only a starting point:
// what a keyholder may do is still their permissions, and each can be changed afterwards. Pure.

import { PERMISSION_NAMES, Permissions } from "./types";

export interface Role { label: string; about: string; may: readonly (keyof Permissions)[]; }

export const ROLES = {
    caretaker: {
        label: "Caretaker", about: "looks after me: gags, gear, names, and always a way out. No locks, rules or punishments",
        may: ["gag", "adjust", "release", "restrain", "rename"]
    },
    trainer: {
        label: "Trainer", about: "teaches me: rules, Strict locks and punishments too. No Helpless locks, toys or settings",
        may: ["gag", "adjust", "release", "lock", "punish", "rules", "restrain"]
    },
    owner: { label: "Owner", about: "may do everything, Helpless locks, toys and my settings included", may: PERMISSION_NAMES }
} as const satisfies Record<string, Role>;

export type RoleName = keyof typeof ROLES;
export const ROLE_NAMES = Object.keys(ROLES) as RoleName[];

/** exactly what a role may do, and nothing else */
export const rolePermissions = (name: RoleName): Permissions =>
    Object.fromEntries(PERMISSION_NAMES.map(key => [key, (ROLES[name].may as readonly string[]).includes(key)])) as unknown as Permissions;

/** the role somebody's permissions come to, or nothing when they are a mix of their own */
export const roleOf = (perms: Permissions): RoleName | undefined =>
    ROLE_NAMES.find(name => PERMISSION_NAMES.every(key => !!perms[key] === rolePermissions(name)[key]));
