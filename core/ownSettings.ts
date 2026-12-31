/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Every setting the wearer can change with "!set", by name. A test holds this list against the real
// settings, so a new setting can't be forgotten here.

import { HEAVY_PERCENT } from "./dark";
import { FLAGS } from "./flags";
import { GAGS, MYSTERY } from "./gags";
import { editDistance, TIME_STYLES } from "./text";
import { MATERIALS, MAX_INTENSITY, NOISES, PUNISHMENTS, TAG_FONTS, THEMES } from "./types";

export const SETTING_GROUPS = ["gags", "lock", "rules", "penalties", "surprises", "phone", "looks", "toys"] as const;
export type SettingGroup = typeof SETTING_GROUPS[number];

export type SettingSpec = { group: SettingGroup; } & (
    | { kind: "switch"; }
    /** a top value only where the scale itself ends: a percentage, or the gag's levels */
    | { kind: "number"; min: number; max?: number; }
    | { kind: "choice"; options: readonly string[]; }
    /** free text: it counts as something you said */
    | { kind: "words"; }
);

export type SettingValue = boolean | number | string;

const on = (group: SettingGroup): SettingSpec => ({ group, kind: "switch" });
const num = (group: SettingGroup, min = 0, max?: number): SettingSpec => ({ group, kind: "number", min, max });
const pick = (group: SettingGroup, options: readonly string[]): SettingSpec => ({ group, kind: "choice", options });
const words = (group: SettingGroup): SettingSpec => ({ group, kind: "words" });

const SCOPES = ["channel", "server", "everywhere"];

export const OWN_SETTINGS: Record<string, SettingSpec> = {
    defaultGagType: pick("gags", [...GAGS.map(g => g.id), MYSTERY]),
    intensity: num("gags", 1, MAX_INTENSITY),
    gagAdapt: pick("gags", ["off", "clearer", "tighter"]),
    gagAdaptHours: num("gags", 1),
    gagOfDay: pick("gags", ["off", "daily", "start"]),
    gagOfDayPool: words("gags"),
    gagOfDayMin: num("gags", 1, MAX_INTENSITY),
    gagOfDayMax: num("gags", 1, MAX_INTENSITY),
    creepMinutes: num("gags"),
    vocabulary: words("gags"),
    customSwaps: words("gags"),
    customFillers: words("gags"),
    schedule: words("gags"),
    shuffleMinutes: num("gags"),

    lockScope: pick("lock", SCOPES),
    excludedPlaces: words("lock"),
    confinementChannels: words("lock"),
    hardReleaseHours: num("lock", 1),
    helplessDefaultMinutes: num("lock", 1),
    mysteryMinMinutes: num("lock", 1),
    mysteryMaxMinutes: num("lock", 1),
    allowPeek: on("lock"),
    tunnelVision: on("lock"),
    twoKeys: on("lock"),
    sharedCooldownMinutes: num("lock"),
    sharedCapMinutes: num("lock"),
    blockBotCommands: on("lock"),
    blockAttachments: on("lock"),
    blockReactions: on("lock"),
    blockSoundboard: on("lock"),
    blockForwarding: on("lock"),
    blockNickname: on("lock"),
    blockLinks: on("lock"),
    blockGifs: on("lock"),
    blockStickers: on("lock"),
    blockEmoji: on("lock"),
    blockProfile: on("lock"),
    blockVoiceStatus: on("lock"),
    blockersInStrict: on("lock"),
    blockLinksInStrict: on("lock"),

    forbiddenWords: words("rules"),
    forbiddenAction: pick("rules", ["block", "time"]),
    requiredEnding: words("rules"),
    requiredOpening: words("rules"),
    requiredTitle: words("rules"),
    slowModeSeconds: num("rules"),
    wordLimit: num("rules"),
    messageRation: num("rules"),
    phrasebook: words("rules"),
    protocolThirdPerson: on("rules"),
    protocolNoQuestions: on("rules"),
    protocolPlease: on("rules"),

    penaltyUngagMinutes: num("penalties"),
    penaltyDeviceMinutes: num("penalties"),
    penaltySwitchOffMinutes: num("penalties"),
    penaltyForbiddenMinutes: num("penalties"),
    penaltyBlockedMinutes: num("penalties"),
    penaltyRuleMinutes: num("penalties"),
    penaltyUnmuteMinutes: num("penalties"),
    penaltyConfinementMinutes: num("penalties"),
    penaltyCapMinutes: num("penalties"),
    penaltyEscalate: on("penalties"),
    penaltyEffect: pick("penalties", ["none", "ladder", "random", ...PUNISHMENTS]),
    penaltyEffectEvery: num("penalties", 1),
    penaltyEffectMinutes: num("penalties", 1),
    penaltyLadder: words("penalties"),
    workPhrase: words("penalties"),
    workLines: num("penalties"),
    workRewardMinutes: num("penalties", 1),

    surpriseMinutes: num("surprises"),
    surpriseDurationMinutes: num("surprises", 1),
    surpriseGag: on("surprises"),
    surpriseBlindfold: on("surprises"),
    surpriseEarmuffs: on("surprises"),
    surpriseVoice: on("surprises"),
    surpriseMitts: on("surprises"),
    surpriseCuffs: on("surprises"),
    surpriseBlinkers: on("surprises"),
    surpriseHood: on("surprises"),
    surpriseStraitjacket: on("surprises"),
    surpriseLights: on("surprises"),
    surpriseSack: on("surprises"),
    surpriseArmbinder: on("surprises"),
    surpriseDeafen: on("surprises"),
    surpriseShackles: on("surprises"),
    surpriseHobble: on("surprises"),
    surpriseBlindtype: on("surprises"),
    surpriseNameshuffle: on("surprises"),
    surprisePetspeak: on("surprises"),

    regagOtherDevice: on("phone"),
    phoneLockdown: on("phone"),
    phoneLeash: on("phone"),
    tellKeyholder: on("phone"),
    tellOnSafeword: on("phone"),
    // the second account's id is only ever set in the settings, so it is never typed into a chat
    alertLevel: pick("phone", ["off", "important", "all"]),
    alertQuiet: words("phone"),
    alertMuted: words("phone"),
    alertSummaryHour: num("phone", 0, 23),
    alertLive: on("phone"),
    reactionControls: on("phone"),
    petNameServers: words("phone"),
    statusCollarText: words("phone"),
    collarTag: on("phone"),
    collarHolderOnly: on("lock"),
    collarReport: on("phone"),
    noTakeBacks: on("lock"),
    pingPull: on("phone"),
    summonBell: on("phone"),
    collarMotion: on("looks"),
    putOnMotion: on("looks"),
    noEdits: on("lock"),
    livePreview: on("looks"),
    holderChime: on("looks"),
    sealedSwitches: on("lock"),
    phoneReactions: on("phone"),
    blockNewContacts: on("lock"),
    curfew: words("rules"),
    letterRation: num("rules"),
    strikeBurstSeconds: num("penalties"),
    strikeFadeMinutes: num("penalties"),

    lockedTheme: on("looks"),
    blindfoldStrength: pick("looks", ["light", "medium", "heavy"]),
    blindfoldHeavyPercent: num("looks", HEAVY_PERCENT.min, HEAVY_PERCENT.max),
    blindfoldLine: words("looks"),
    blindfoldSounds: on("looks"),
    blindfoldHideAvatars: on("looks"),
    blindfoldShowKeyholders: on("looks"),
    lateSeconds: num("looks", 5),
    statusBadge: on("looks"),
    ownerSafeword: on("phone"),
    timeStyle: pick("looks", TIME_STYLES),
    chipFade: on("looks"),
    chipFullscreen: on("looks"),
    gagPunctuation: on("gags"),
    gagNumbers: on("gags"),
    tiredMouth: on("gags"),
    gagReach: words("gags"),
    gearMaterial: pick("looks", MATERIALS),
    tagFont: pick("looks", Object.keys(TAG_FONTS)),
    collarFlag: pick("looks", Object.keys(FLAGS)),
    lockOpening: on("looks"),
    peerShare: pick("looks", ["off", "collar", "everything"]),
    peerAsk: on("looks"),
    peerHello: on("looks"),
    circleChannel: words("phone"),
    updateCheck: on("phone"),
    strikeHeat: on("looks"),
    soundEffects: on("looks"),
    soundVolume: num("looks", 0, 100),
    showDecoration: on("looks"),
    showActivity: on("looks"),
    collarMaxDays: num("lock", 1),
    threeKeys: on("lock"),
    ownCommands: on("lock"),
    theme: pick("looks", THEMES),
    hushNoise: pick("looks", NOISES),
    collarVow: words("lock"),
    toyWords: on("toys"),
    toyWordsNsfw: on("toys"),
    toyEffects: on("toys"),
    toySounds: on("toys"),
    toyDevice: on("toys"),
    toyDeviceUrl: words("toys"),
    toyDeviceStrength: num("toys", 5, 100),
    toyDeviceMinutes: num("toys", 1),

    // addons: what each one does. How to reach a service (addresses, keys, tokens) can't be set or read from a chat
    addonNtfy: on("phone"),
    addonTelegram: on("phone"),
    addonWebhook: on("phone"),
    addonMqtt: on("phone"),
    addonOpenShock: on("toys"),
    addonOpenShockShock: on("toys"),
    addonOpenShockIntensity: num("toys", 1, 100),
    addonOpenShockSeconds: num("toys", 1),
    addonOpenShockCooldown: num("toys", 5),
    addonEmla: on("phone"),
    addonChaster: on("phone"),
    addonChasterGag: on("phone"),
    addonChasterGagLevel: num("phone", 1),
    addonChasterFeed: on("phone"),
    addonChasterTime: on("phone"),
    addonChasterStrikeMinutes: num("phone", 1),
    addonChasterMaxMinutes: num("phone"),
    addonChasterDayMinutes: num("phone"),
    addonHa: on("phone"),
    addonHaLights: on("phone"),
    addonHaLightsOff: on("phone"),
    addonHaRemind: on("phone"),
    addonPatterns: words("phone"),
    addonIntents: words("phone"),
    alertLiveToy: on("phone"),

    // my side
    shareMood: on("phone"),
    weeklyReport: on("phone"),
    startReport: on("phone"),
    putOnSounds: pick("looks", ["default", "leather", "metal", "silk"]),
    cardIcons: pick("looks", ["default", "soft", "steel", "neko"]),
    cardTitle: words("looks"),
    petNameCards: on("looks"),
    shortInServers: on("looks"),
    profileShareScores: on("looks"),
    petAccessories: words("looks"),
    hoodFog: on("looks"),
    leashTrail: on("looks"),
    addonNtfyPriority: words("phone"),
    showWhatsNew: on("phone"),
    careDrainHours: num("looks", 1),
    petTreat: words("looks"),
    avatarFrame: pick("looks", ["none", "chains", "ribbons", "sparkles"]),
    gagPattern: pick("looks", ["none", "dots", "stripes", "hearts"]),
    gearTyping: on("looks"),
    screenBorder: pick("looks", ["none", "bars", "lace", "neon"]),
    addonNtfyTasker: on("phone"),
    addonNtfyStatus: on("phone"),
    addonNtfyWidget: on("phone"),
    calmMode: on("looks"),
    lightMode: pick("looks", ["off", "light", "lightest"]),
    screenPadlock: on("looks"),
    gagBubbles: on("looks"),
    taskbarTime: on("looks"),
    addonNtfyHolderTags: words("phone"),
    modeSchedule: words("phone"),
    twoPerson: words("rules")
};

/** Takes effect at once, even under a running lock. Everything else is read when a lock starts. */
export const LIVE_SETTINGS = new Set([
    "regagOtherDevice", "phoneLockdown", "tellKeyholder", "tellOnSafeword", "reactionControls", "petNameServers",
    "statusCollarText", "lockedTheme", "blindfoldStrength", "blindfoldHideAvatars", "blindfoldShowKeyholders",
    "blindfoldHeavyPercent", "blindfoldLine", "blindfoldSounds",
    "calmMode", "lightMode", "soundEffects", "soundVolume", "showDecoration", "showActivity", "twoKeys", "sharedCooldownMinutes",
    "sharedCapMinutes", "phrasebook", "schedule", "lateSeconds", "statusBadge", "strikeHeat", "collarTag",
    "collarHolderOnly", "collarReport", "noTakeBacks", "curfew", "pingPull", "summonBell", "collarMotion", "noEdits", "livePreview",
    "holderChime", "sealedSwitches", "phoneReactions", "collarMaxDays", "threeKeys", "ownCommands", "theme", "hushNoise", "collarVow",
    "toyWords", "toyWordsNsfw", "toyEffects", "toySounds", "toyDevice", "toyDeviceUrl", "toyDeviceStrength", "toyDeviceMinutes"
]);

/** The safeword isn't a stored setting, but is switched the same way. */
export const SAFEWORD = "safeword";

const THEIR_GROUPS: SettingGroup[] = ["gags", "lock", "rules", "penalties"];
/** what stays yours alone: the hard release, who may do what, and the switches with rules of their own */
const YOURS_ALONE = new Set(["hardReleaseHours", "ownCommands", "collarHolderOnly", "twoKeys", "threeKeys", "proofSteel", "collarLock",
    // how long anything may hold them is theirs to bound
    "collarMaxDays", "sharedCapMinutes"]);

/** What a keyholder with the "settings" permission may change with "!config". Never your own words. */
export function holderMaySet(key: string): boolean {
    if (key === SAFEWORD) return true;
    const spec = OWN_SETTINGS[key];
    return !!spec && !YOURS_ALONE.has(key) && spec.kind !== "words" && THEIR_GROUPS.includes(spec.group);
}
/** Neither is whether a steel collar outlasts it, nor whether your own commands may take a collar off. */
export const PROOF_STEEL = "proofSteel";
export const COLLAR_LOCK = "collarLock";
const SWITCHES = [SAFEWORD, PROOF_STEEL, COLLAR_LOCK];

export function findSetting(name: string): string | undefined {
    const wanted = name.toLowerCase();
    return [...SWITCHES, ...Object.keys(OWN_SETTINGS)].find(key => key.toLowerCase() === wanted);
}

/** the setting a mistyped name was probably meant to be, if one is close */
export function closestSetting(name: string): string | undefined {
    const wanted = name.toLowerCase();
    const limit = wanted.length <= 4 ? 1 : wanted.length <= 10 ? 2 : 3;
    let best: { key: string; distance: number; } | undefined;
    for (const key of [...SWITCHES, ...Object.keys(OWN_SETTINGS)]) {
        const distance = editDistance(wanted, key.toLowerCase());
        if (distance <= limit && (!best || distance < best.distance)) best = { key, distance };
    }
    return best?.key;
}

const THEIRS: Record<string, string> = { "i am": "they are", "i was": "they were", "i'm": "they're", "i've": "they've", "i'd": "they'd", "i'll": "they'll", i: "they", me: "them", my: "their", mine: "theirs", myself: "themself" };

/** A description written for your own panel, as your keyholder should read it. */
export const asTheirs = (text: string): string => text.replace(/\b(I am|I was|I'm|I've|I'd|I'll|I|[Mm]yself|[Mm]ine|[Mm]y|[Mm]e)\b/g, (word: string, _: string, at: number) => {
    const swap = THEIRS[word.toLowerCase()];
    // a capital stays where a sentence starts, and where "My" had one
    const capital = at === 0 || /[.!?] $/.test(text.slice(0, at)) || word.startsWith("M");
    return capital ? swap[0].toUpperCase() + swap.slice(1) : swap;
});

/** the settings with this in their name, for "!set find" */
/** no more starred settings than this */
export const STAR_LIMIT = 40;

/**
 * The settings to show for a search: the starred ones first, then the rest by group. A search matches when each of its
 * words is in the name or in what the setting says about itself.
 */
export function settingsView(part: string, starred: readonly string[], describe: (key: string) => string): { starred: string[]; groups: { group: SettingGroup; keys: string[]; }[]; } {
    const words = part.toLowerCase().split(/\s+/).filter(Boolean);
    const matches = (key: string) => words.every(word => key.toLowerCase().includes(word) || describe(key).toLowerCase().includes(word));
    const stars = starred.filter((key, i) => key in OWN_SETTINGS && starred.indexOf(key) === i && matches(key));
    const groups = SETTING_GROUPS.map(group => ({
        group,
        keys: Object.keys(OWN_SETTINGS).filter(key => OWN_SETTINGS[key].group === group && !stars.includes(key) && matches(key)).sort()
    })).filter(entry => entry.keys.length);
    return { starred: stars, groups };
}

/** A star put on or taken off, only for a setting that exists. */
export function toggleStar(starred: readonly string[], key: string): string[] {
    if (starred.includes(key)) return starred.filter(k => k !== key);
    return key in OWN_SETTINGS && starred.length < STAR_LIMIT ? [...starred, key] : [...starred];
}

export const searchSettings = (part: string): string[] =>
    [...SWITCHES, ...Object.keys(OWN_SETTINGS)].filter(key => key.toLowerCase().includes(part.toLowerCase()));

export const specOf = (key: string): SettingSpec =>
    SWITCHES.includes(key) ? { group: "lock", kind: "switch" } : OWN_SETTINGS[key];

const EMPTY = /^(off|none|empty|clear)$/i;

/** What was typed as a value, or a hint at what would do. */
export function readValue(spec: SettingSpec, raw: string): { ok: true; value: SettingValue; } | { ok: false; hint: string; } {
    const word = raw.toLowerCase();
    switch (spec.kind) {
        case "switch":
            return word === "on" || word === "off" ? { ok: true, value: word === "on" } : { ok: false, hint: "on or off" };
        case "number": {
            const value = Number(raw);
            // nine digits is past any use, and still a time that can be told
            return /^\d{1,9}$/.test(raw) && value >= spec.min && value <= (spec.max ?? Infinity)
                ? { ok: true, value }
                : { ok: false, hint: spec.max === undefined ? `a whole number of at least ${spec.min}` : `a number from ${spec.min} to ${spec.max}` };
        }
        case "choice": {
            const value = spec.options.find(option => option.toLowerCase() === word);
            return value ? { ok: true, value } : { ok: false, hint: "one of the listed choices" };
        }
        case "words":
            return raw.length > 500 ? { ok: false, hint: "up to 500 characters" } : { ok: true, value: EMPTY.test(raw) ? "" : raw };
    }
}

/** How a value reads in a reply. Free words are only ever shown on the desktop, never sent. */
export function showValue(key: string, value: unknown, own: boolean): string {
    const spec = specOf(key);
    if (spec.kind === "switch") return value ? "on" : "off";
    if (spec.kind !== "words") return String(value);
    if (!value) return "empty";
    return own ? String(value) : `set (${String(value).length} characters)`;
}
