/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The wearer's own commands: settings, keyholders, permissions, pet name servers, health and
// backups. They work from any device and during a lock. Nobody else can run them.

import { sendBotMessage } from "@api/Commands";
import * as DataStore from "@api/DataStore";
import { Logger } from "@utils/Logger";
import { ChannelType } from "@vencord/discord-types/enums";
import { ChannelStore, UserStore } from "@webpack/common";

import { addonLine } from "./addons";
import { ConnectorId } from "./core/addons";
import { Backup, makeBackup, readBackup } from "./core/backup";
import { tryOn } from "./core/binding";
import { BUNDLE_LIMIT, BUNDLE_NAME, bundleForDay, bundleNamed, decodeSetup, encodeSetup, fits, PRESETS, snapshot } from "./core/bundles";
import { Command, Parsed } from "./core/commands";
import { bullets, ICON, plural, small } from "./core/format";
import { healthCard,startCard } from "./core/live";
import { addEvent, describeEnd, isWearing, safewordWorks } from "./core/lock";
import { petAccessoriesFor } from "./core/looks";
import { COLLAR_LOCK, holderMaySet, LIVE_SETTINGS, OWN_SETTINGS,PROOF_STEEL, readValue, SAFEWORD, searchSettings, SETTING_GROUPS, SettingValue, showValue, specOf } from "./core/ownSettings";
import { pastYourGag, settingReaches } from "./core/pastGag";
import { keysWouldOpen, permissionCard, PERMIT_USAGE, releaseWarning, setPermissions } from "./core/permits";
import { RoleName, rolePermissions, ROLES } from "./core/roles";
import { changeAllowed } from "./core/sealed";
import { addExclude, addMood, moodAverage } from "./core/stats";
import { splitList } from "./core/text";
import { DEFAULT_PERMISSIONS, RESTRAINT_NAMES, TRY_MS, VERSION } from "./core/types";
import { welcomeCard } from "./core/welcome";
import { alertUser, countUse, dropOrphanCollar, engineHooks,lockKeys, nameOf, notify, reply, safewordAvailable, sealedNow, session, setCollarLock, setProofSteel, setSafeword, whyCard } from "./engine";
import { guardRequestCount } from "./guard";
import { runSelfCheck, watchdogLine } from "./health";
import { notAServer, syncIdentity } from "./identity";
import { loadPacks } from "./packs";
import { syncRestraints } from "./restraints";
import { postOwn } from "./send";
import { saveHotkeys, saveKeyholders, saveModes, saveNicknames, savePresets, saveStylePacks, saveTemplates, saveWearers, settings } from "./settings";
import { getState, setState } from "./state";

const logger = new Logger("Voicebox");
export const BACKUP_KEY = "Voicebox_backup";

interface OwnMessage { id: string; channel_id: string; guild_id?: string; }

interface Context {
    command: Command;
    /** where it was typed */
    channelId: string;
    guildId?: string;
    /** the keyholder meant: the mention, or whoever the DM is with */
    holder?: string;
    /** a real change: answered wherever it was typed */
    answer(text: string): void;
    /** a listing, a refusal or usage: other bots share these words, so servers hear nothing */
    mutter(text: string): void;
    /** a refusal: as quiet as mutter, and marked as one */
    deny(text: string): void;
    /** typed on this computer, where the answer is only shown to you */
    here: boolean;
}

const log = (text: string) => setState(addEvent(getState(), text, Date.now()));

function permit({ command, holder, answer, mutter }: Context) {
    const { name, permissions = [] } = command;
    const { keyholders } = settings.store;
    if (!holder) return mutter(PERMIT_USAGE);
    if (!keyholders[holder]) return mutter("That isn't one of your keyholders. Add them with `!keyholder add`.");
    if (command.role) {
        giveRole(holder, command.role);
        notify(`${nameOf(holder)} is now your ${ROLES[command.role].label}.`);
        return answer([permissionCard(holder, settings.store.keyholders[holder]), releaseWarning(getState(), settings.store.keyholders)].filter(Boolean).join("\n"));
    }
    if (!permissions.length) return mutter(permissionCard(holder, keyholders[holder]));

    saveKeyholders(setPermissions(keyholders, holder, permissions, name === "permit"));
    const saved = settings.store.keyholders;
    log(`${name === "permit" ? "Granted to" : "Removed from"} <@${holder}>: ${permissions.join(", ")}.`);
    const warning = name === "revoke" && permissions.includes("release") ? releaseWarning(getState(), saved) : "";
    notify(`Permissions changed for ${nameOf(holder)}.`);
    answer([permissionCard(holder, saved[holder]), warning].filter(Boolean).join("\n"));
}

/** Gives a keyholder exactly what a role may do. */
export function giveRole(id: string, role: RoleName) {
    saveKeyholders({ ...settings.store.keyholders, [id]: rolePermissions(role) });
    log(`Role given to <@${id}>: ${ROLES[role].label}.`);
}

/** Sends a keyholder the card that says what they may do and how to start. Says what happened. */
export function sendWelcome(id: string): { ok: boolean; text: string; } {
    const perms = settings.store.keyholders[id];
    if (!perms) return { ok: false, text: "That isn't one of your keyholders." };
    const dm = ChannelStore.getDMFromUserId(id);
    if (!dm) return { ok: false, text: `Open a direct chat with ${nameOf(id)} once, then try again.` };
    postOwn(dm, welcomeCard(perms, { safeword: safewordAvailable(), hardReleaseHours: settings.store.hardReleaseHours }));
    return { ok: true, text: `Welcome card sent to ${nameOf(id)}.` };
}

function keyholder({ command, holder, answer, mutter }: Context) {
    const { keyholders } = settings.store;
    const usage = "`!keyholder add @name`, `!keyholder welcome @name` or `!keyholder remove @name`, or send it in their DM.";
    if (!command.action) {
        const list = Object.keys(keyholders).map(id => `<@${id}>`).join(", ");
        return mutter(`Keyholders: ${list || "none"}\n${usage}`);
    }
    if (!holder || holder === UserStore.getCurrentUser().id) return mutter(usage);

    if (command.action === "welcome") return mutter(sendWelcome(holder).text);
    if (command.action === "add") {
        if (keyholders[holder]) return mutter(permissionCard(holder, keyholders[holder]));
        saveKeyholders({ ...keyholders, [holder]: { ...DEFAULT_PERMISSIONS } });
        log(`Keyholder added: <@${holder}>.`);
        notify(`${nameOf(holder)} is now your keyholder.`);
        return answer(`Keyholder added.\n${permissionCard(holder, DEFAULT_PERMISSIONS)}\n\`!keyholder welcome\` sends them a card to start with.`);
    }

    if (!keyholders[holder]) return mutter("That isn't one of your keyholders.");
    const { [holder]: _, ...rest } = keyholders;
    saveKeyholders(rest);
    log(`Keyholder removed: <@${holder}>.`);
    notify(`${nameOf(holder)} is no longer your keyholder.`);
    // nobody else could take it off
    const collar = dropOrphanCollar() ? "Their collar came off with them." : "";
    answer([`<@${holder}> is no longer your keyholder.`, collar, releaseWarning(getState(), settings.store.keyholders)].filter(Boolean).join("\n"));
}

function petServer({ command, channelId, guildId, answer, mutter, deny }: Context) {
    const servers = splitList(settings.store.petNameServers);
    const id = command.serverId ?? guildId;
    const usage = "`!petserver on` or `off` in a server, or with its ID: `!petserver on <server id>`.";
    if (command.toggle === undefined) return mutter(`Pet name servers: ${servers.length}${id && servers.includes(id) ? ", this one included" : ""}.\n${usage}`);
    // typed in a group chat with no ID given, it's that chat they mean
    if (!id) return notAServer(channelId) ? deny(notAServer(channelId)!) : mutter(usage);
    const wrong = notAServer(id);
    if (command.toggle && wrong) return deny(wrong);
    // an ID that was never a server can always be taken back off
    if (!command.toggle && !wrong && sealedNow() && servers.includes(id)) return deny("Sealed switches: while you're locked or collared, pet name servers can only be added.");

    const next = command.toggle ? [...new Set([...servers, id])] : servers.filter(s => s !== id);
    settings.store.petNameServers = next.join(", ");
    log(`Pet name server ${command.toggle ? "added" : "removed"}.`);
    syncIdentity();
    answer(`Your pet name ${command.toggle ? "now applies" : "no longer applies"} ${command.serverId ? "in that server" : "here"}. Servers: ${next.length}.`);
}

function safewordSwitch(value: boolean | undefined, { answer, mutter, deny }: Context) {
    if (value === undefined) return mutter(`\`safeword\`: ${safewordWorks(getState()) ? "on" : "off"}`);
    // the same rule as in the panel: only while completely free
    const problem = setSafeword(value);
    if (problem) return deny(problem);

    log(`Safeword switched ${value ? "on" : "off"}.`);
    notify(`Safeword ${value ? "on" : "off"}.`);
    answer(value ? "Safeword on. `!safeword` releases everything." : "Safeword off.");
}

function proofSwitch(value: boolean | undefined, { answer, mutter, deny }: Context) {
    if (value === undefined) return mutter(`\`proofSteel\`: ${getState().proofSteel !== false ? "on" : "off"}`);
    const problem = setProofSteel(value);
    if (problem) return deny(problem);

    log(`A steel collar ${value ? "now stays through" : "no longer outlasts"} the safeword.`);
    notify(`Safeword-proof steel ${value ? "on" : "off"}.`);
    answer(value
        ? "Safeword-proof steel on: a steel collar stays through your safeword. It still ends at its time limit, by its holder, when you remove them as keyholder, or with the plugin off."
        : "Safeword-proof steel off.");
}

function collarLockSwitch(value: boolean | undefined, { answer, mutter, deny }: Context) {
    if (value === undefined) return mutter(`\`collarLock\`: ${getState().collarUnlocked ? "off" : "on"}`);
    const problem = setCollarLock(value);
    if (problem) return deny(problem);

    log(`The collar's lock was switched ${value ? "on" : "off"}.`);
    notify(`Collar lock ${value ? "on" : "off"}.`);
    answer(value
        ? "Collar lock on: your own commands can't take a keyholder's collar off."
        : "Collar lock off: your own commands can take a collar off, as far as your safeword could.");
}

function listSettings({ command, mutter, here }: Context) {
    // a switch shows ✅ or ❌, anything else its value
    const row = (key: string) => {
        const value = (settings.store as any)[key];
        const mark = OWN_SETTINGS[key].kind === "switch" ? (value ? ICON.ok : ICON.off) : "▫️";
        return `${mark} \`${key}\` ${showValue(key, value, here)}`;
    };
    if (command.find) {
        const found = searchSettings(command.find).slice(0, 25);
        return mutter(found.length ? [`**${ICON.settings} Settings with "${command.find}"**`, ...bullets(found.map(key => `${row(key)} · ${specOf(key).group}`))].join("\n")
            : `No setting has "${command.find}" in its name.`);
    }
    if (!command.group) {
        return mutter([
            `**${ICON.settings} Settings**`,
            ...bullets(["`!set <group>` shows a group's values", "`!set <name> <value>` changes one", "`!set find <part>` searches the names",
                `Groups: ${SETTING_GROUPS.map(g => `\`${g}\``).join(", ")}`, "`!set safeword on|off`, `!set proofSteel on|off`, `!set collarLock on|off`"])
        ].join("\n"));
    }
    const lines = Object.keys(OWN_SETTINGS).filter(key => OWN_SETTINGS[key].group === command.group).map(row);
    mutter([`**${ICON.settings} ${command.group}**`, ...bullets(lines), small(`${ICON.ok} on · ${ICON.off} off · \`!set <name>\` shows what one takes`)].join("\n"));
}

function describeSetting(key: string, here: boolean): string {
    const spec = specOf(key);
    const takes = spec.kind === "switch" ? "on or off"
        : spec.kind === "number" ? `${spec.min} to ${spec.max}`
            : spec.kind === "choice" ? spec.options.join(", ") : "your own words, or off";
    return `\`${key}\`: ${showValue(key, (settings.store as any)[key], here)}\nTakes ${takes}.`;
}

function set(context: Context) {
    const { command, answer, mutter, deny, here } = context;
    const key = command.setting;
    if (!key) return listSettings(context);
    let value = command.settingValue;
    if (key === SAFEWORD) return safewordSwitch(value as boolean | undefined, context);
    if (key === PROOF_STEEL) return proofSwitch(value as boolean | undefined, context);
    if (key === COLLAR_LOCK) return collarLockSwitch(value as boolean | undefined, context);
    if (value === undefined) return mutter(describeSetting(key, here));

    const verdict = refusal(key, value);
    if ("deny" in verdict) return deny(verdict.deny);
    value = verdict.value;

    applySetting(key, value);
    log(`Setting changed: ${key}.`);
    notify(`Setting changed: ${key}.`);
    const later = getState().lock && !LIVE_SETTINGS.has(key) ? " Your current lock keeps what it started with." : "";
    answer(`\`${key}\` is now ${showValue(key, value, here)}.${later}`);
}

/** Whether a setting may change to this now, and to what: the same for a command and for the panel. */
function refusal(key: string, value: SettingValue): { deny: string; } | { value: SettingValue; } {
    const { lock } = getState();
    const needed = key === "threeKeys" ? 3 : 2;
    if ((key === "twoKeys" || key === "threeKeys") && value && lock && Object.values(settings.store.keyholders).filter(p => p.release).length < needed)
        return { deny: `${needed === 3 ? "Three" : "Two"} keys needs ${needed} keyholders who may release you.` };
    if ((key === "twoKeys" || key === "threeKeys") && value && keysWouldOpen(getState(), settings.store.collarHolderOnly))
        return { deny: "Keys can't be added to a running lock while only your collar's holder may loosen. Choose them before the lock starts." };

    // like the safeword switch: widening what your own commands undo waits until you're free
    if (key === "ownCommands" && value && isWearing(getState(), Date.now()))
        return { deny: "Your own commands can only be switched on again when you aren't gagged, restrained or collared." };

    // letting an owner switch your safeword off is given while free, whichever way the setting comes in
    if (key === "ownerSafeword" && value && !settings.store.ownerSafeword && isWearing(getState(), Date.now()))
        return { deny: "You can only allow that when you aren't gagged, restrained or collared. Taking it back is always possible." };

    if (key === "petNameServers" && value) {
        const have = splitList(settings.store.petNameServers);
        const wrong = splitList(String(value)).filter(id => !have.includes(id)).map(notAServer).find(Boolean);
        if (wrong) return { deny: wrong };
    }
    // while sealed, naming a server adds it to the list; nothing is ever taken off
    if (key === "petNameServers" && value && sealedNow()) {
        const have = splitList(settings.store.petNameServers);
        value = [...new Set([...have, ...splitList(String(value))])].join(", ");
        if (value === have.join(", ")) return { deny: "Sealed switches: while you're locked or collared, pet name servers can only be added." };
    }

    if (sealedNow() && !changeAllowed(key, (settings.store as any)[key], value))
        return { deny: "Sealed switches: while you're locked or collared, your settings can only get tighter." };
    return { value };
}

/** Whether one value could be chosen now: what greys a button out. */
export const mayChange = (key: string, value: SettingValue): boolean =>
    !("deny" in refusal(key, value)) && !(OWN_SETTINGS[key]?.kind === "words" && settingReaches(getState(), key, value, Date.now()));

/** Why a setting can't be changed freely just now and who still can, or nothing when it can. */
export function whyHeld(key: string): string {
    const spec = OWN_SETTINGS[key];
    if (!spec) return "";
    const current = (settings.store as any)[key];
    const others: SettingValue[] = spec.kind === "switch" ? [!current] : spec.kind === "choice" ? spec.options.filter(option => option !== current)
        : spec.kind === "number" ? [current + 1, current - 1].filter(n => n >= spec.min && (spec.max === undefined || n <= spec.max)) : [`${current} x`, ""].filter(text => text !== current);
    const denied = others.map(value => refusal(key, value)).filter((verdict): verdict is { deny: string; } => "deny" in verdict);
    if (!denied.length) return "";
    const { collar, collarCo, collarCo2, lock } = getState();
    const names = [collar, collarCo, collarCo2, lock?.startedBy].filter((id, i, all): id is string => !!id && id in settings.store.keyholders && all.indexOf(id) === i).map(nameOf);
    const who = holderMaySet(key) && names.length ? ` ${names.join(" or ")} can change it with !config ${key}.` : " It opens again when you're free.";
    return `${denied.length < others.length ? "Only partly open. " : ""}${denied[0].deny}${who}`;
}

/** A setting changed from the panel: the words typed or chosen are read and checked exactly as a command's would be. */
export function changeSetting(key: string, raw: string): { ok: boolean; text: string; } {
    if (key === SAFEWORD || key === PROOF_STEEL || key === COLLAR_LOCK) return { ok: false, text: "That one has its own switch in the Safety tab." };
    if (!(key in OWN_SETTINGS)) return { ok: false, text: `There's no setting called ${key}.` };
    const read = readValue(specOf(key), raw);
    if (!read.ok) return { ok: false, text: `${key} takes ${read.hint}.` };
    const verdict = refusal(key, read.value);
    if ("deny" in verdict) return { ok: false, text: verdict.deny };
    applySetting(key, verdict.value);
    log(`Setting changed: ${key}.`);
    return { ok: true, text: `${key} is now ${showValue(key, verdict.value, true)}.` };
}

function applySetting(key: string, value: SettingValue) {
    (settings.store as any)[key] = value;
    const { lock } = getState();
    // the keys are the one lock setting that reaches a lock already running
    if ((key === "twoKeys" || key === "threeKeys") && lock)
        setState({ ...getState(), lock: { ...lock, ...lockKeys(), turns: undefined } });
    // a new choice of what your pet type wears shows at once
    const { petType } = getState();
    if (key === "petAccessories" && petType) setState({ ...getState(), accessories: petAccessoriesFor(String(value), petType) });
    syncRestraints();
    syncIdentity();
}

// ---- backups ----

const currentSetup = () => JSON.parse(JSON.stringify(
    Object.fromEntries([...Object.keys(OWN_SETTINGS), "keyholders", "presets", "lockTemplates", "wearers", "modes", "nicknames", "hotkeys", "stylePacks"]
        .map(key => [key, (settings.store as any)[key]]))));

export const takeBackup = (): Backup => makeBackup(currentSetup(), Date.now());

/** Puts a backup's settings and keyholders back. False when it isn't one. */
export function applyBackup(backup: unknown): boolean {
    const restored = readBackup(backup);
    if (!restored) return false;
    const { keyholders, presets, lockTemplates, wearers, modes, nicknames, hotkeys, stylePacks: packs, ...plain } = restored as any;
    // nor a way past your gag: a word setting that would reach it stays as it is
    Object.entries(plain)
        .filter(([key, value]) => !settingReaches(getState(), key, value, Date.now()) && !(key === "ownerSafeword" && value && isWearing(getState(), Date.now())))
        .forEach(([key, value]) => (settings.store as any)[key] = value);
    // a restore is no way out of a collar: whoever holds yours stays a keyholder
    const holder = getState().collar;
    const held = holder ? settings.store.keyholders[holder] : undefined;
    if (keyholders) saveKeyholders(held && !(holder! in keyholders) ? { ...keyholders, [holder!]: { ...held } } : keyholders);
    if (presets) savePresets(presets);
    if (lockTemplates) saveTemplates(lockTemplates);
    if (wearers) saveWearers(wearers);
    if (modes) saveModes(modes);
    if (nicknames) saveNicknames(nicknames);
    if (hotkeys) saveHotkeys(hotkeys);
    // never in place of a gag that is on: a pack is only swapped while nothing is worn
    if (packs && !isWearing(getState(), Date.now())) {
        saveStylePacks(packs);
        loadPacks();
    }
    log("A backup was restored.");
    syncRestraints();
    syncIdentity();
    return true;
}

async function backup({ command, answer, mutter }: Context) {
    if (command.action === "save") {
        await DataStore.set(BACKUP_KEY, takeBackup());
        return answer("Backup saved on your PC.");
    }
    const saved = await DataStore.get<Backup>(BACKUP_KEY) ?? await DataStore.get<Backup>("GagSpeakMeV3_backup");
    const when = saved ? `<t:${Math.round(saved.at / 1000)}:R>` : "";
    if (!command.action) return mutter(`${saved ? `Last backup ${when}.` : "No backup yet."} \`!backup save\` or \`!backup restore\`.`);
    if (!saved || !applyBackup(saved)) return mutter("There's no usable backup. `!backup save` makes one.");
    notify("Backup restored.");
    answer(`Restored the backup from ${when}. Your lock is untouched.`);
}

// ---- health ----

/** one line for each addon that is switched on: what it says about itself, never a key or an address */
function addonStatus(): string[] {
    const s = settings.store;
    const on: [string, ConnectorId, boolean][] = [["ntfy", "ntfy", s.addonNtfy], ["Telegram", "telegram", s.addonTelegram], ["Webhook", "webhook", s.addonWebhook], ["MQTT", "mqtt", s.addonMqtt], ["EmlaLock", "emlalock", s.addonEmla], ["Chaster", "chaster", s.addonChaster], ["Home Assistant", "homeassistant", s.addonHa]];
    return on.filter(([, , enabled]) => enabled).map(([name, id]) => `**${name}** ${addonLine(id)}`);
}

async function health({ command, mutter }: Context) {
    const { lock, safewordOff } = getState();
    const s = settings.store;
    const switched = (on: boolean) => on ? "on" : "off";
    const now = Date.now();
    mutter(healthCard({
        version: VERSION, checks: runSelfCheck(), requests: guardRequestCount(),
        lock: lock ? `${lock.level}, ${describeEnd(lock, now, false)} · safeword ${switched(!lock.noSafeword)}` : undefined,
        safeword: !safewordOff,
        phone: `re-gag ${switched(s.regagOtherDevice)} · lockdown ${switched(s.phoneLockdown)} · keyholder summaries ${switched(s.tellKeyholder)}`,
        addons: addonStatus(), watchdog: await watchdogLine(now),
        session: command.action === "live" ? { upMs: now - session.startedAt, commands: session.commands, replies: session.replies } : undefined
    }));
}

/** what the report after each start says */
engineHooks.startCard = async () => startCard({ version: VERSION, checks: runSelfCheck(), addons: addonStatus(), watchdog: await watchdogLine() });

function trial({ command, answer }: Context) {
    const { restraints = [] } = command;
    const names = restraints.map(key => RESTRAINT_NAMES[key]).join(", ");
    setState(tryOn(getState(), restraints, Date.now()));
    log(`Trying: ${names}.`);
    answer(`${names} on for ${TRY_MS / 1000} seconds.`);
}

// ---- your own side: mood, places left alone for a while, and bundles of settings ----

function mood({ command, answer }: Context) {
    setState(addMood(getState(), command.value!, Date.now()));
    const average = moodAverage(getState(), Date.now());
    answer(`${ICON.mood} Noted: ${command.value}/5.${average !== null ? ` This week ${average.toFixed(1)}/5.` : ""}`);
}

function exclude({ command, channelId, answer, mutter }: Context) {
    const now = Date.now();
    const list = splitList(settings.store.excludedPlaces);
    if (command.action === "list") {
        const timed = (getState().excludes ?? []).map(e => `<#${e.id}> until <t:${Math.round(e.until / 1000)}:t>`);
        return mutter(["**Left alone**", ...bullets([...list.filter(id => !(getState().excludes ?? []).some(e => e.id === id)).map(id => `<#${id}>`), ...timed])].join("\n"));
    }
    if (command.action === "off") {
        if (sealedNow() || isWearing(getState(), now)) return mutter("Not while you're locked, collared or restrained: that would loosen things.");
        settings.store.excludedPlaces = list.filter(id => id !== channelId).join(", ");
        setState({ ...getState(), excludes: (getState().excludes ?? []).filter(e => e.id !== channelId) });
        return answer("This place is no longer left alone.");
    }
    // leaving a place alone loosens what holds you, so it waits until you're free
    if (sealedNow() || isWearing(getState(), now)) return mutter("Not while you're locked, collared or restrained: leaving a place alone would loosen things.");
    if (list.includes(channelId)) return mutter("This place is already left alone, for good.");
    settings.store.excludedPlaces = [...list, channelId].join(", ");
    setState(addExclude(getState(), channelId, command.durationMs!, now));
    log("A place is left alone for a while.");
    answer(`This place is left alone until <t:${Math.round((now + command.durationMs!) / 1000)}:t>.`);
}

/** Puts a saved bundle back, setting by setting: what your lock or collar holds still stays as it is. */
export function applyBundle(name: string): { changed: number; held: number; } | null {
    const bundle = bundleNamed(settings.store.modes, name);
    if (!bundle) return null;
    const now = Date.now();
    let changed = 0;
    let held = 0;
    for (const [key, value] of Object.entries(bundle)) {
        const spec = OWN_SETTINGS[key];
        const current = (settings.store as any)[key];
        if (!spec || !fits(spec, value) || current === value) continue;
        const blocked = ((key === "ownCommands" || key === "ownerSafeword") && value && isWearing(getState(), now))
            || ((key === "twoKeys" || key === "threeKeys") && value && !!getState().lock)
            || (sealedNow() && !changeAllowed(key, current, value as SettingValue))
            || (spec.kind === "words" && settingReaches(getState(), key, value, now));
        if (blocked) held++;
        else {
            applySetting(key, value as SettingValue);
            changed++;
        }
    }
    return { changed, held };
}

/** Keeps every setting as it is now under a name. Says what happened. */
export function saveBundleAs(name: string): string {
    const bundles = settings.store.modes ?? {};
    if (!BUNDLE_NAME.test(name)) return "A name is letters, numbers, _ and -, up to 20 of them.";
    if (!(name in bundles) && Object.keys(bundles).length >= BUNDLE_LIMIT) return `There's room for ${BUNDLE_LIMIT} bundles: delete one first.`;
    const saved = snapshot(key => (settings.store as any)[key]);
    saveModes({ ...bundles, [name]: saved });
    return `Bundle \`${name}\` saved: ${Object.keys(saved).length} settings.`;
}

/** what each setting is when nothing has been changed */
function settingDefaults(): Record<string, unknown> {
    return Object.fromEntries(Object.entries(settings.def as Record<string, { default?: unknown; options?: { value: unknown; default?: boolean; }[]; }>)
        .map(([key, def]) => [key, def.default ?? def.options?.find(option => option.default)?.value]));
}

/** A setup as a code to pass on: yours or one of the built-in ones. Chats, servers and addresses are left out of it. */
export function shareSetup(name: string): string | undefined {
    const bundle = bundleNamed(settings.store.modes, name);
    return bundle ? encodeSetup(name, bundle, Object.hasOwn(PRESETS, name) && !settings.store.modes?.[name] ? {} : settingDefaults()) : undefined;
}

/** Keeps a setup somebody sent as one of yours. It is not put on: that is a separate step, with the usual checks. */
export function importSetup(text: string): { ok: boolean; text: string; name?: string; } {
    const found = decodeSetup(text);
    if (!found || !Object.keys(found.bundle).length) return { ok: false, text: "That isn't a Voicebox setup code, or nothing in it fits." };
    const bundles = settings.store.modes ?? {};
    // never over one of yours, nor a built-in one: a taken name gets a number
    let { name } = found;
    const taken = (candidate: string) => Object.hasOwn(bundles, candidate) || Object.hasOwn(PRESETS, candidate);
    for (let n = 2; taken(name) && n < 100; n++) name = `${found.name.slice(0, 17)}-${n}`;
    if (taken(name) || Object.keys(bundles).length >= BUNDLE_LIMIT) return { ok: false, text: `There's room for ${BUNDLE_LIMIT} bundles: delete one first.` };
    saveModes({ ...bundles, [name]: found.bundle });
    return { ok: true, name, text: `Kept as \`${name}\`: ${Object.keys(found.bundle).length} settings${found.dropped ? `, ${found.dropped} left out because they don't fit or are private` : ""}. It isn't on yet.` };
}

export function deleteBundleNamed(name: string): string {
    const bundles = settings.store.modes ?? {};
    if (!(name in bundles)) return `No bundle is called \`${name}\`.`;
    const { [name]: _, ...rest } = bundles;
    saveModes(rest);
    return `Bundle \`${name}\` deleted.`;
}

function bundle({ command, answer, mutter, here }: Context) {
    const bundles = settings.store.modes ?? {};
    const name = command.macroName;
    if (command.action === "list" || (!name && !command.action)) {
        const names = Object.entries(bundles).map(([key, values]) => `\`${key}\` · ${Object.keys(values).length} settings`);
        const starters = Object.entries(PRESETS).map(([key, preset]) => `\`${key}\` · ${preset.label}: ${preset.about}`);
        return mutter(["**Bundles**", ...bullets(names.length ? names : ["None saved yet."]), "**Starting points**", ...bullets(starters),
            small("`!bundle save name`, `!bundle name`, `!bundle delete name`, `!bundle share name`")].join("\n"));
    }
    if (command.action === "share") {
        // a code is long: it is shown on this computer only, never sent to a chat
        if (!here) return mutter("A setup code is shown on this computer only: use !bundle share there, or the All settings tab.");
        const code = shareSetup(name!);
        return code ? mutter(`Setup \`${name}\` as a code to pass on (chats, servers and addresses are left out). Paste it into the All settings tab to keep it:\n\`${code}\``) : mutter(`No bundle is called \`${name}\`.`);
    }
    if (command.action === "save") return answer(saveBundleAs(name!));
    if (command.action === "delete") return answer(deleteBundleNamed(name!));
    const result = applyBundle(name!);
    if (!result) return mutter(`No bundle is called \`${name}\`.`);
    log(`Bundle ${name} put back.`);
    answer(`Bundle \`${name}\` is on: ${result.changed} setting${result.changed === 1 ? "" : "s"} changed${result.held ? `, ${result.held} held back while you're locked or collared` : ""}.`);
}

/** once a day, the bundle that belongs to the day goes on by itself */
let lastAutoDay: number | undefined;
engineHooks.bundleTick = (now: number) => {
    const date = new Date(now);
    const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);
    if (lastAutoDay === day) return;
    lastAutoDay = day;
    const name = bundleForDay(settings.store.modeSchedule, date);
    const result = name ? applyBundle(name) : null;
    if (name && result?.changed) alertUser("Bundle", `\`${name}\` went on for the day: ${result.changed} setting${result.changed === 1 ? "" : "s"} changed${result.held ? `, ${result.held} held back` : ""}.`);
};

/** the commands you use most, which is also the order your help puts them in */
function usage({ mutter }: Context) {
    const counted = Object.entries(getState().usage ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 10);
    mutter(["**Your most used**", ...bullets(counted.length ? counted.map(([name, n]) => `\`!${name}\` ${plural(n, "time")}`) : ["Nothing counted yet."])].join("\n"));
}

const HANDLERS: Record<string, (context: Context) => unknown> = {
    permit, revoke: permit, keyholder, petserver: petServer, set, health, backup, try: trial, mood, exclude, bundle, usage, why: ({ mutter }) => mutter(whyCard())
};

/** away: typed on another device, so the answer has to be sent where it can be read. */
export function runOwner(parsed: Parsed, message: OwnMessage, away: boolean) {
    const { channel_id: channelId, id } = message;
    const channel = ChannelStore.getChannel(channelId);
    const inDm = channel?.type === ChannelType.DM;
    const answer = (text: string, refused?: boolean) => {
        if (!away) return void sendBotMessage(channelId, { content: text });
        reply(channelId, text, { id, guildId: message.guild_id, refused });
    };
    const mutter = (text: string) => void ((!away || inDm) && answer(text));
    const deny = (text: string) => void ((!away || inDm) && answer(text, true));

    if (!parsed.ok) {
        // fixed wording only, so a mistyped command can't be used to say something clearly
        const { name } = parsed;
        return deny(name === "permit" || name === "revoke" ? PERMIT_USAGE
            : name === "set" ? `${parsed.reason}.` : `I couldn't read that \`!${name}\`. Send \`!help\` for your commands.`);
    }

    const { command } = parsed;
    const holder = command.target ?? (inDm ? channel.recipients?.[0] : undefined);
    const context: Context = { command, channelId, guildId: message.guild_id ?? channel?.guild_id, holder, answer, mutter, deny, here: !away };
    // a setting that would let your words past what holds you waits until you're free
    const gap = pastYourGag(getState(), command, Date.now());
    if (gap) return deny(gap);
    countUse(command.name);
    Promise.resolve(HANDLERS[command.name](context)).catch(error => {
        logger.error(`!${command.name} failed`, error);
        notify(`!${command.name} didn't work.`, "critical");
    });
}
