/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// What a keyholder may change of your settings, how the list of them reads, and how a change is made.

import { Actor, Outcome } from "./core/actions";
import { Command } from "./core/commands";
import { holdsCollar } from "./core/events";
import { safewordWorks } from "./core/lock";
import { asTheirs, holderMaySet, OWN_SETTINGS, SAFEWORD, searchSettings, showValue } from "./core/ownSettings";
import { changeAllowed } from "./core/sealed";
import { GagState, Permissions } from "./core/types";
import { setSafeword } from "./engine";
import { alertUser } from "./engineAlerts";
import { nameOf } from "./engineConfig";
import { syncIdentity } from "./identity";
import { syncRestraints } from "./restraints";
import { settings } from "./settings";
import { getState } from "./state";

const THEIR_PERMISSION: Partial<Record<string, keyof Permissions>> = { gags: "adjust", lock: "lock", rules: "rules", penalties: "punish" };

/** "!config": a keyholder changes one of your settings, if you let them. */
const GROUP_ABOUT: Record<string, string> = { gags: "which gag and how strong", lock: "locks, timers and keys", rules: "what they must or must not type", penalties: "what breaking a rule costs" };
const PERMISSION_LABEL: Partial<Record<string, string>> = { adjust: "Adjust", lock: "Lock", rules: "Rules", punish: "Punish" };
const theirKeys = (group: string) => Object.keys(OWN_SETTINGS).filter(k => OWN_SETTINGS[k].group === group && holderMaySet(k));
const aboutSetting = (key: string): string => asTheirs((settings as any).def?.[key]?.description ?? "");
const settingRow = (key: string) => `- \`${key}\` **${showValue(key, (settings.store as any)[key], false)}** · ${aboutSetting(key)}`;

/** "!config", "!config rules" and "!config find x": what there is to change, in words. */
function configList(command: Command, state: GagState, by: string): string | null {
    if (command.find) {
        const found = searchSettings(command.find).filter(holderMaySet).slice(0, 20);
        return found.length ? [`**Settings with "${command.find}"**`, ...found.map(settingRow)].join("\n") : `Nothing you can change has "${command.find}" in its name.`;
    }
    if (command.group) {
        if (!THEIR_PERMISSION[command.group]) return null;
        return [`**${command.group}**: ${GROUP_ABOUT[command.group]} (needs ${PERMISSION_LABEL[THEIR_PERMISSION[command.group]!]})`, ...theirKeys(command.group).map(settingRow),
            "-# `!config <name>` shows what one takes, `!config <name> <value>` changes it"].join("\n");
    }
    return [
        "**What you can change**",
        ...Object.keys(THEIR_PERMISSION).map(g => `- \`!config ${g}\`: ${GROUP_ABOUT[g]} (${theirKeys(g).length} settings, needs ${PERMISSION_LABEL[THEIR_PERMISSION[g]!]})`),
        `- \`!config safeword on|off\`: their safeword, now ${safewordWorks(state) ? "on" : "off"}; ${safewordRule(state, by)} (needs Lock)`,
        "- `!config find penalty` searches the names",
        "-# While they are locked or collared, only whoever holds it can make things easier"
    ].join("\n");
}

/** when this keyholder may switch the safeword, as things are now */
function safewordRule(state: GagState, id: string): string {
    if (state.collar) return !holdsCollar(state, id) ? "only an owner of their collar can now" : settings.store.ownerSafeword ? "at any time, as an owner of their collar" : "on at any time, off only while they are free";
    if (state.lock) return state.lock.startedBy === id ? "on now, off only while they are free" : "only whoever locked them can now";
    return "while they are free";
}

export function configByHolder(command: Command, actor: Extract<Actor, { kind: "keyholder"; }>): Outcome {
    const state = getState();
    const refuse = (reply: string): Outcome => ({ state, reply, refused: true });
    if (!actor.perms.settings) return refuse("You don't have the \"settings\" permission.");
    const key = command.setting;
    if (!key) {
        const card = configList(command, state, actor.id);
        return card ? { state, reply: card } : refuse("!config takes gags, lock, rules or penalties.");
    }
    if (!holderMaySet(key)) return refuse(`\`${key}\` is theirs alone to change.`);
    const value = command.settingValue;
    const now = (key === SAFEWORD ? safewordWorks(state) : (settings.store as any)[key]);
    const show = (v: any) => key === SAFEWORD ? (v ? "on" : "off") : showValue(key, v, false);
    if (value === undefined) {
        if (key === SAFEWORD) return { state, reply: `\`safeword\` is ${show(now)}: on lets them release everything with !safeword. You can switch it: ${safewordRule(state, actor.id)}.` };
        const spec = OWN_SETTINGS[key];
        const takes = spec.kind === "switch" ? "on or off" : spec.kind === "choice" ? spec.options.join(", ")
            : spec.kind === "number" ? spec.max === undefined ? `a whole number of at least ${spec.min}` : `${spec.min} to ${spec.max}` : "text";
        return { state, reply: `\`${key}\` is **${show(now)}**. ${aboutSetting(key)}\nTakes ${takes}. Needs ${PERMISSION_LABEL[THEIR_PERMISSION[spec.group]!]}.` };
    }
    // a setting also needs the permission its group goes with
    const needed = THEIR_PERMISSION[key === SAFEWORD ? "lock" : OWN_SETTINGS[key].group]!;
    if (!actor.perms[needed]) return refuse(`You don't have the "${needed}" permission.`);
    // while a lock or collar is on, only whoever holds it makes things easier
    const held = !!state.lock || !!state.collar;
    const theirs = state.collar ? holdsCollar(state, actor.id) : state.lock?.startedBy === actor.id;
    if (held && !theirs && !changeAllowed(key, now, value)) {
        if (key === SAFEWORD) return refuse(`While they are ${state.collar ? "collared, only an owner of their collar" : "locked, only whoever locked them"} can switch their safeword.`);
        return refuse("Only whoever holds their lock or collar may ease that.");
    }
    if (key === SAFEWORD) {
        // an owner of the collar switches it whenever they like; whoever locked them can always give it back
        const anyTime = theirs && (value === true || (!!state.collar && settings.store.ownerSafeword));
        const problem = setSafeword(value as boolean, anyTime);
        if (problem) return refuse(state.collar && theirs
            ? "They chose that their safeword is only switched off while they are free. You can switch it on at any time."
            : "Their safeword can only be switched off while they aren't gagged, restrained or collared.");
    } else {
        (settings.store as any)[key] = value;
        syncRestraints();
        syncIdentity();
    }
    alertUser(key === SAFEWORD ? "Safeword" : "Settings", key === SAFEWORD ? `${nameOf(actor.id)} switched your safeword ${show(value)}. ${value ? "/safeword releases everything." : "Your keyholders, timers and the hard release still end things."}` : `A keyholder changed \`${key}\`.`);
    const done = key === SAFEWORD ? `Safeword ${show(value)}.` : `\`${key}\` is now ${show(value)}.`;
    return { state: getState(), reply: done };
}
