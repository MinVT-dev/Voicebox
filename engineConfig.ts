/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// What the settings mean right now: the rules in force, your lock's defaults, and what a command and an outgoing message are judged by.

import { ChannelStore, UserStore } from "@webpack/common";

import { chasterStatus } from "./addons";
import { CommandConfig } from "./core/actions";
import { setIconTheme } from "./core/format";
import { OutgoingConfig } from "./core/outgoing";
import { readTests } from "./core/profile";
import { collarLine, splitList } from "./core/text";
import {
    BLOCKERS, CustomGag, DAY, HOUR, LockLevel, MINUTE, PenaltyEffect, PERMISSION_NAMES, Place, PROTOCOLS, Rules, Scope, ScopeKind,
    SURPRISES
} from "./core/types";
import { dmPartner, isKeyholderDm } from "./restraints";
import { BLOCKER_SETTINGS, defaultGag, PROTOCOL_SETTINGS, saveKeyholderNames, settings, SURPRISE_SETTINGS } from "./settings";
import { getState } from "./state";
import { screenShared } from "./toys";

/** a keyholder as you call them: the nickname you gave them in the panel, else their name */
export const nameOf = (userId: string) => settings.store.nicknames?.[userId] || (UserStore.getUser(userId)?.username ?? userId);

export function placeOf(channelId: string): Place {
    const channel = ChannelStore.getChannel(channelId);
    const parentId = channel?.isThread?.() ? channel.parent_id : undefined;
    // a thread is as age-restricted as the channel it hangs from
    const nsfw = !!(channel?.nsfw || (parentId && ChannelStore.getChannel(parentId)?.nsfw));
    return { channelId, guildId: channel?.guild_id ?? null, parentId, nsfw, keyholderDm: isKeyholderDm(channelId), dmWith: dmPartner(channelId) };
}

export function scopeFor(kind: ScopeKind, place: Place): Scope {
    if (kind === "server" && place.guildId) return { kind, id: place.guildId };
    return kind === "everywhere" ? { kind } : { kind: "channel", id: place.channelId };
}

export function rules(): Rules {
    const s = settings.store;
    return {
        forbidden: splitList(s.forbiddenWords),
        forbiddenAction: s.forbiddenAction as Rules["forbiddenAction"],
        ending: s.requiredEnding.trim(),
        opening: s.requiredOpening.trim() || undefined,
        slowSeconds: s.slowModeSeconds,
        wordLimit: s.wordLimit,
        ration: s.messageRation,
        letters: s.letterRation,
        protocol: PROTOCOLS.filter(p => s[PROTOCOL_SETTINGS[p]]),
        title: s.requiredTitle.trim() || undefined
    };
}

export function customGag(): CustomGag {
    return {
        swaps: splitList(settings.store.customSwaps)
            .map(pair => pair.split("=").map(p => p.trim()))
            .filter((pair): pair is [string, string] => pair.length === 2 && !!pair[0]),
        fillers: splitList(settings.store.customFillers)
    };
}

/** what you are called by others: your account and display names */
export function ownNames(): string[] {
    const user = UserStore.getCurrentUser() as { username?: string; globalName?: string; } | undefined;
    return [user?.username, user?.globalName].filter((name): name is string => !!name);
}

export function outgoingConfig(): OutgoingConfig {
    return {
        rules: rules(),
        custom: customGag(),
        speech: { numbers: settings.store.gagNumbers, punctuation: settings.store.gagPunctuation, reach: splitList(settings.store.gagReach).map(name => name.toLowerCase()) },
        tires: settings.store.tiredMouth,
        vocabulary: splitList(settings.store.vocabulary),
        limit: UserStore.getCurrentUser()?.premiumType === 2 ? 4000 : 2000,
        excluded: splitList(settings.store.excludedPlaces),
        phrases: splitList(settings.store.phrasebook),
        keyholders: keyholderIds(),
        tag: settings.store.collarTag && getState().collar ? collarLine(nameOf(getState().collar!)) : undefined,
        curfew: settings.store.curfew,
        noEdits: settings.store.noEdits,
        wearers: settings.store.ownCommands ? Object.keys(settings.store.wearers) : [],
        keep: keyholderNames(),
        toyWords: settings.store.toyWords,
        toyWordsNsfw: settings.store.toyWordsNsfw,
        toysPaused: screenShared(),
        careDrainHours: settings.store.careDrainHours,
        ownNames: ownNames()
    };
}

/**
 * Your keyholders' names are never garbled. They stay the names first seen, so that nobody can
 * free a word by renaming themselves after it.
 */
function keyholderNames(): string[] {
    const known = settings.store.keyholderNames ?? {};
    const unseen = keyholderIds().filter(id => !known[id]).flatMap(id => {
        const user = UserStore.getUser(id) as { username?: string; globalName?: string; } | undefined;
        const names = [user?.username, user?.globalName].filter((name): name is string => !!name);
        return names.length ? [[id, names] as const] : [];
    });
    if (unseen.length) saveKeyholderNames({ ...known, ...Object.fromEntries(unseen) });
    return keyholderIds().flatMap(id => settings.store.keyholderNames?.[id] ?? []);
}

export const keyholderIds = () => Object.keys(settings.store.keyholders);

/** How many keys a lock takes: only as many as there are keyholders who can turn one. */
export function lockKeys(): { twoKeys: boolean; keys: number; } {
    const s = settings.store;
    const able = keyholderIds().filter(id => s.keyholders[id].release).length;
    return { twoKeys: (s.twoKeys || s.threeKeys) && able >= 2, keys: s.threeKeys && able >= 3 ? 3 : 2 };
}

export function lockDefaults(level: LockLevel, place: Place): ReturnType<CommandConfig["lockDefaults"]> {
    const s = settings.store;
    const usesBlockers = level === "helpless" || s.blockersInStrict;
    const blockers = BLOCKERS.filter(b => usesBlockers ? s[BLOCKER_SETTINGS[b]] : b === "links" && s.blockLinksInStrict);
    const phrase = s.workPhrase.trim();
    return {
        hardMs: s.hardReleaseHours * HOUR,
        scope: scopeFor(s.lockScope as ScopeKind, place),
        excluded: splitList(s.excludedPlaces),
        blockers,
        confinement: splitList(s.confinementChannels),
        rules: rules(),
        penalties: {
            ungagMin: s.penaltyUngagMinutes,
            otherDeviceMin: s.penaltyDeviceMinutes,
            switchOffMin: s.penaltySwitchOffMinutes,
            forbiddenMin: s.penaltyForbiddenMinutes,
            blockedMin: s.penaltyBlockedMinutes,
            ruleMin: s.penaltyRuleMinutes,
            unmuteMin: s.penaltyUnmuteMinutes,
            confinementMin: s.penaltyConfinementMinutes,
            capMin: s.penaltyCapMinutes,
            escalate: s.penaltyEscalate,
            effect: s.penaltyEffect as PenaltyEffect,
            effectMin: s.penaltyEffectMinutes,
            effectEvery: s.penaltyEffectEvery,
            ladder: s.penaltyLadder,
            phoneLeash: s.phoneLeash,
            burstSec: s.strikeBurstSeconds,
            fadeMin: s.strikeFadeMinutes
        },
        ...lockKeys(),
        creepMs: s.creepMinutes * MINUTE,
        tunnel: s.tunnelVision,
        noSafeword: !!getState().safewordOff,
        peekAllowed: level === "strict" || s.allowPeek,
        custom: customGag(),
        vocabulary: splitList(s.vocabulary),
        shuffleMs: s.shuffleMinutes * MINUTE,
        surprise: {
            everyMs: s.surpriseMinutes * MINUTE,
            durationMs: s.surpriseDurationMinutes * MINUTE,
            kinds: SURPRISES.filter(kind => s[SURPRISE_SETTINGS[kind]])
        },
        work: { phrase, lines: phrase ? s.workLines : 0, rewardMs: s.workRewardMinutes * MINUTE },
        hasKeyholders: keyholderIds().length > 0
    };
}

/** your side of the collar contract, as your settings stand now */
function contractTerms(): CommandConfig["contract"] {
    const s = settings.store;
    const perms = s.keyholders[getState().collar ?? ""];
    return {
        may: perms ? PERMISSION_NAMES.filter(name => perms[name]) : [], holderOnly: s.collarHolderOnly, report: s.collarReport,
        maxDays: s.collarMaxDays, pingPull: s.pingPull, takeBacks: !s.noTakeBacks
    };
}

/** your looks for cards, and what an addon has to add to the status */
export function cardLooks() {
    const s = settings.store;
    setIconTheme(s.cardIcons);
    const chaster = chasterStatus();
    return { title: s.cardTitle, petName: s.petNameCards, extra: chaster ? [chaster] : [], careHours: s.careDrainHours };
}

export function commandConfig(place: Place): CommandConfig {
    const s = settings.store;
    const looks = cardLooks();
    return {
        cardTitle: looks.title,
        petNameCards: looks.petName,
        cardExtra: looks.extra,
        shortInServers: s.shortInServers,
        profileTests: s.profileShareScores ? readTests(s.profileTests) : [],
        contract: contractTerms(),
        petAccessories: s.petAccessories,
        petTreat: s.petTreat,
        careDrainHours: s.careDrainHours,
        defaultGag: defaultGag(),
        intensity: s.intensity,
        helplessDefaultMs: s.helplessDefaultMinutes * MINUTE,
        sharedCooldownMs: s.sharedCooldownMinutes * MINUTE,
        sharedCapMs: s.sharedCapMinutes * MINUTE,
        creepMs: s.creepMinutes * MINUTE,
        holderOnly: s.collarHolderOnly,
        collarPair: s.collarPair,
        collarMaxMs: s.collarMaxDays * DAY,
        addonIntents: s.addonIntents,
        shareMood: s.shareMood,
        holders: keyholderIds(),
        twoPerson: s.twoPerson,
        ownCommands: s.ownCommands,
        vow: s.collarVow?.trim() || undefined,
        presets: s.presets,
        lockDefaults: level => lockDefaults(level, place)
    };
}
