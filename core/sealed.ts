/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Sealed switches: while you're locked or collared, your own settings may only get tighter.

import { SettingValue } from "./ownSettings";
import { splitList } from "./text";

/** which way a setting gets stricter: switched on or off, or a bigger or smaller number */
type Tighter = "on" | "off" | "more" | "less" | "grow";

/** how it looks and sounds, the hard release and your toy switches, which are never sealed */
const FREE = new Set([
    "hardReleaseHours", "lockedTheme", "blindfoldStrength", "blindfoldHeavyPercent", "blindfoldLine", "blindfoldSounds", "soundEffects", "soundVolume",
    "showDecoration", "showActivity",
    "calmMode", "lightMode", "statusBadge", "timeStyle", "chipFade", "chipFullscreen", "gagPunctuation", "gearMaterial", "tagFont", "strikeHeat", "collarMotion", "putOnMotion", "theme", "hushNoise",
    "toyWords", "toyWordsNsfw", "toyEffects", "toySounds", "toyDevice", "toyDeviceUrl", "toyDeviceStrength", "toyDeviceMinutes",
    // addons only reach services outside this plugin; none of them loosens a gag or a lock
    "addonNtfy", "addonTelegram", "addonWebhook", "addonMqtt", "addonEmla", "addonChaster", "addonChasterGag", "addonChasterGagLevel", "addonChasterFeed", "addonChasterTime",
    "addonChasterStrikeMinutes", "addonChasterMaxMinutes", "addonChasterDayMinutes", "addonHa", "addonHaLights", "addonHaLightsOff",
    "addonHaRemind", "addonPatterns", "addonIntents", "alertLiveToy",
    // what is shown to you, and how it sounds
    "shareMood", "weeklyReport", "startReport", "putOnSounds", "modeSchedule",
    "cardIcons", "cardTitle", "petNameCards", "shortInServers", "profileShareScores", "petAccessories", "hoodFog", "leashTrail",
    "addonNtfyPriority", "showWhatsNew",
    "petTreat", "collarFlag", "lockOpening", "avatarFrame", "gagPattern", "gearTyping", "screenBorder", "addonNtfyTasker", "addonNtfyStatus",
    "screenPadlock", "gagBubbles", "taskbarTime", "addonNtfyHolderTags"
]);

const each = (way: Tighter, keys: string) => keys.split(" ").map(key => [key, way] as const);

const TIGHTER: Record<string, Tighter> = Object.fromEntries([
    ...each("on", "sealedSwitches tunnelVision twoKeys blockBotCommands blockAttachments blockReactions blockSoundboard blockForwarding"
        + " blockNickname blockLinks blockGifs blockStickers blockEmoji blockProfile blockVoiceStatus blockersInStrict blockLinksInStrict"
        + " blockNewContacts blindfoldHideAvatars protocolThirdPerson protocolNoQuestions protocolPlease penaltyEscalate surpriseGag"
        + " surpriseBlindfold surpriseEarmuffs surpriseVoice surpriseMitts surpriseCuffs surpriseBlinkers surpriseHood"
        + " surpriseSack surpriseArmbinder surpriseDeafen surpriseShackles surpriseHobble surpriseBlindtype surpriseNameshuffle surprisePetspeak"
        + " surpriseStraitjacket surpriseLights regagOtherDevice phoneLockdown phoneLeash tellKeyholder collarTag collarHolderOnly"
        + " gagNumbers tiredMouth collarReport noTakeBacks pingPull summonBell noEdits reactionControls phoneReactions threeKeys"),
    ...each("off", "ownerSafeword allowPeek blindfoldShowKeyholders livePreview ownCommands"),
    ...each("more", "collarMaxDays intensity helplessDefaultMinutes mysteryMinMinutes mysteryMaxMinutes sharedCapMinutes slowModeSeconds"
        + " penaltyUngagMinutes penaltyDeviceMinutes penaltySwitchOffMinutes penaltyForbiddenMinutes penaltyBlockedMinutes"
        + " penaltyRuleMinutes penaltyUnmuteMinutes penaltyConfinementMinutes penaltyCapMinutes penaltyEffectMinutes workLines"
        + " surpriseDurationMinutes lateSeconds strikeFadeMinutes"),
    ...each("grow", "petNameServers gagReach"),
    // here nothing at all is the loosest: a limit of zero is no limit
    ...each("less", "wordLimit messageRation letterRation")
]);

/** Whether a setting may go from one value to another while sealed. Anything not listed stays as it is. */
export function changeAllowed(key: string, before: SettingValue, after: SettingValue): boolean {
    if (before === after || FREE.has(key)) return true;
    switch (TIGHTER[key]) {
        // a list that may be added to, never taken from
        case "grow": {
            const kept = splitList(String(after));
            return splitList(String(before)).every(id => kept.includes(id));
        }
        case "on": return after === true;
        case "off": return after === false;
        case "more": return Number(after) >= Number(before);
        case "less": return Number(after) > 0 && (Number(before) === 0 || Number(after) <= Number(before));
        default: return false;
    }
}
