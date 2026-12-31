/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings } from "@api/Settings";
import { Button } from "@components/Button";
import { Paragraph } from "@components/Paragraph";
import { OptionType } from "@utils/types";

import { ApiNote, Tally } from "./core/addons";
import { FLAGS } from "./core/flags";
import { GAGS, MYSTERY } from "./core/gags";
import { StylePack } from "./core/packs";
import { PUNISHMENT_LABELS } from "./core/penalties";
import { TestResult } from "./core/profile";
import { LockTemplate } from "./core/templates";
import { Blocker, Fit, GagState, HeldCollar, NOISES, Outfit, Permissions, Protocol, PUNISHMENTS, ScopeKind, SurpriseKind, THEMES } from "./core/types";

export type Preset = Outfit;

/** Filled in by index.tsx. Settings cannot import the engine, because the engine imports settings. */
export const settingsHooks = {
    safeword() { },
    openPanel() { },
    /** lostToys: somebody who could use toys on you no longer can */
    keyholdersChanged(_lostToys: boolean) { },
    /** for what is worn that a keyholder who is gone may have put there */
    recheckWorn() { }
};

/** Helpless locks freeze the gag settings. The safeword button below is never disabled. */
export function isHelpless(): boolean {
    return settings.store.state?.lock?.level === "helpless";
}

/** For the two settings that decide what happens when a lock of either level is tampered with. */
function isLocked(): boolean {
    return !!settings.store.state?.lock;
}

const frozen = { disabled: isHelpless };

const bool = (description: string, value: boolean) => ({ type: OptionType.BOOLEAN, description, default: value, ...frozen } as const);
const text = (description: string, value = "", placeholder = "") => ({ type: OptionType.STRING, description, default: value, placeholder, ...frozen } as const);
/** no top value: these are your own figures to choose */
const num = (description: string, value: number, min = 0) => ({ type: OptionType.NUMBER, description, default: value, min, ...frozen } as const);

/** the toy switches are yours to change at any time, whatever holds you */
const yours = (description: string, value: boolean) => ({ type: OptionType.BOOLEAN, description, default: value } as const);

const scopeOptions = (preferred: ScopeKind) => ([
    { label: "This channel", value: "channel", default: preferred === "channel" },
    { label: "This server", value: "server", default: preferred === "server" },
    { label: "Everywhere", value: "everywhere", default: preferred === "everywhere" }
]);

export const BLOCKER_SETTINGS: Record<Blocker, keyof typeof settings.def> = {
    botCommands: "blockBotCommands",
    attachments: "blockAttachments",
    reactions: "blockReactions",
    soundboard: "blockSoundboard",
    forwarding: "blockForwarding",
    nickname: "blockNickname",
    links: "blockLinks",
    gifs: "blockGifs",
    stickers: "blockStickers",
    emoji: "blockEmoji",
    profile: "blockProfile",
    voiceStatus: "blockVoiceStatus",
    newContacts: "blockNewContacts"
};

export const PROTOCOL_SETTINGS: Record<Protocol, "protocolThirdPerson" | "protocolNoQuestions" | "protocolPlease"> = {
    thirdperson: "protocolThirdPerson",
    noquestions: "protocolNoQuestions",
    please: "protocolPlease"
};

export const SURPRISE_SETTINGS = {
    gag: "surpriseGag",
    blindfold: "surpriseBlindfold",
    earmuffs: "surpriseEarmuffs",
    voice: "surpriseVoice",
    mitts: "surpriseMitts",
    cuffs: "surpriseCuffs",
    blinkers: "surpriseBlinkers",
    hood: "surpriseHood",
    straitjacket: "surpriseStraitjacket",
    lights: "surpriseLights",
    sack: "surpriseSack",
    armbinder: "surpriseArmbinder",
    deafen: "surpriseDeafen",
    shackles: "surpriseShackles",
    hobble: "surpriseHobble",
    blindtype: "surpriseBlindtype",
    nameshuffle: "surpriseNameshuffle",
    petspeak: "surprisePetspeak"
} as const satisfies Record<SurpriseKind, string>;

export const settings = definePluginSettings({
    panel: {
        type: OptionType.COMPONENT,
        component: () => (
            <div>
                <Paragraph>Only use this with people who have agreed to it. The safeword releases every gag, lock and restraint at once.</Paragraph>
                <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                    <Button variant="dangerPrimary" onClick={() => settingsHooks.safeword()}>Safeword: release everything</Button>
                    <Button variant="secondary" onClick={() => settingsHooks.openPanel()}>Open control panel</Button>
                </div>
            </div>
        )
    },

    defaultGagType: {
        type: OptionType.SELECT,
        description: "Default gag",
        options: [
            ...GAGS.map(g => ({ label: `${g.label} (${g.description})`, value: g.id, default: g.id === "muffled" })),
            { label: "Mystery (random, not named)", value: MYSTERY }
        ],
        ...frozen
    },
    intensity: { type: OptionType.SLIDER, description: "Default intensity (5 garbles everything, 6-10 add more on top)", markers: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], default: 5, stickToMarkers: true, ...frozen },
    vocabulary: text("Vocabulary lock: words that get through", "yes, no, please, thank, you, hi, sorry"),
    customSwaps: text("Custom gag: swaps, as from=to", "r=w, l=w", "r=w, th=d"),
    customFillers: text("Custom gag: filler sounds", "mmph, nngh"),

    lockScope: { type: OptionType.SELECT, description: "Where a lock applies", options: scopeOptions("everywhere"), ...frozen },
    excludedPlaces: text("Channel or server IDs a lock never touches (or right-click them)", "", "work server ID, ..."),
    confinementChannels: text("Confinement: while locked, you can only talk in these channel IDs (empty = off)"),
    hardReleaseHours: num("Hard release: every lock ends after this many hours, whatever happens (at least 1)", 24, 1),
    helplessDefaultMinutes: num("Minutes for !helpless when no time is given", 30, 1),
    allowPeek: bool("Let me peek at my original text during Helpless locks", false),

    blockBotCommands: bool("Helpless blocks bot commands that carry text", true),
    blockAttachments: bool("Helpless blocks attachments", true),
    blockReactions: bool("Helpless blocks reactions", true),
    blockSoundboard: bool("Helpless blocks the soundboard", true),
    blockForwarding: bool("Helpless blocks forwarding", true),
    blockNickname: bool("Helpless blocks nickname changes", true),
    blockLinks: bool("Helpless blocks links", false),
    blockGifs: bool("Helpless blocks GIF links", false),
    blockStickers: bool("Helpless blocks stickers", false),
    blockersInStrict: bool("Apply the blockers to Strict locks too", false),

    forbiddenWords: text("Forbidden words, comma separated"),
    forbiddenAction: {
        type: OptionType.SELECT,
        description: "When a forbidden word is used",
        options: [{ label: "Block the message", value: "block", default: true }, { label: "Send it, but add lock time", value: "time" }],
        ...frozen
    },
    requiredEnding: text("Every message must end with this phrase (empty = off)"),
    requiredOpening: text("Every message must start with this phrase (empty = off)"),
    slowModeSeconds: num("Slow mode: seconds between messages (0 = off)", 0),
    wordLimit: num("Word limit per message (0 = off)", 0),
    messageRation: num("Message ration: gagged messages allowed per hour (0 = off)", 0),
    phrasebook: text("Phrasebook restraint: allowed phrases, comma separated", "", "yes, no, good evening"),
    phoneLockdown: {
        type: OptionType.BOOLEAN,
        description: "Phone lockdown: DELETE my messages from other devices that can't be gagged (permanent; can't be switched off during a lock)",
        default: false,
        // the stated type stops the settings object's own type from depending on itself
        disabled: (): boolean => isLocked() && !!settings.store.phoneLockdown
    },
    phoneLeash: bool("Phone leash: phone use tightens the gag instead of adding time and strikes", false),
    twoKeys: bool("Two keys: ending a lock early takes two different keyholders", false),
    petNameServers: text("Servers where a keyholder may set my pet name (right-click a server)", "", "server ID, ..."),
    statusCollarText: text("Status collar: my status while locked or collared, visible to others ({owner} = keyholder; empty = off)"),
    collarTag: bool("Collar tag: a line others can see under my gagged messages, naming whose collar I wear", false),
    collarHolderOnly: bool("While collared, only whoever put it on may loosen or unlock me (a steel collar always does this)", false),
    collarPair: {
        type: OptionType.STRING,
        description: "Two keyholder ids, like 111, 222: a collar from either makes both its owners until it comes off (empty = one owner)",
        default: "",
        // the pair is chosen while no collar is on
        disabled: (): boolean => !!settings.store.state?.collar
    },
    collarReport: bool("Send the collar's holder a short report once a day", true),
    noTakeBacks: bool("No take-backs: I can't delete my own messages while locked or collared", true),
    pingPull: bool("Pull me to a keyholder's chat when they ping or DM me (never while I share my screen)", true),
    summonBell: bool("Ring a bell when my collar's holder pings or DMs me", true),
    collarMotion: bool("Let the bell swing and the tag glint on avatars", true),
    putOnMotion: yours("Play an animation when a piece goes on (straitjacket, hood, sack, cuffs, locks...)", true),
    noEdits: bool("No edits: I can't edit my own messages while locked or collared", true),
    livePreview: bool("Show what my gag will say while I type", true),
    blockNewContacts: bool("Helpless blocks new DMs, friend requests and joining servers", true),
    curfew: text("Curfew: hours I'm silent, like 23:00-07:00 or mon-fri 22:00-06:00 (empty = off)"),
    letterRation: num("Letter ration: letters allowed per hour (0 = off)", 0),
    strikeBurstSeconds: num("The same offence within this many seconds of the last is one strike (0 = off)", 120),
    strikeFadeMinutes: num("One strike fades after this many quiet minutes (0 = off)", 60),
    lockedTheme: { type: OptionType.BOOLEAN, description: "Tint Discord while locked", default: false },
    blockEmoji: bool("Helpless blocks emoji", false),
    blockProfile: bool("Helpless blocks status and profile changes", true),
    blockVoiceStatus: bool("Helpless blocks voice channel statuses", true),
    surpriseMitts: bool("Surprises may use mitts", false),
    surpriseCuffs: bool("Surprises may cuff", false),
    surpriseBlinkers: bool("Surprises may use blinkers", false),
    surpriseHood: bool("Surprises may hood", false),
    surpriseStraitjacket: bool("Surprises may use a straitjacket", false),
    surpriseLights: bool("Surprises may put the lights out", false),
    surpriseSack: bool("Surprises may pull a sack over me", false),
    surpriseArmbinder: bool("Surprises may use an armbinder", false),
    surpriseDeafen: bool("Surprises may deafen me in calls", false),
    surpriseShackles: bool("Surprises may use shackles", false),
    surpriseHobble: bool("Surprises may hobble me", false),
    surpriseBlindtype: bool("Surprises may take away seeing what I type", false),
    surpriseNameshuffle: bool("Surprises may shuffle names", false),
    surprisePetspeak: bool("Surprises may make me speak like a pet", false),
    protocolThirdPerson: bool("Protocol: I must speak in the third person", false),
    protocolNoQuestions: bool("Protocol: no questions", false),
    protocolPlease: bool("Protocol: questions need a please", false),
    requiredTitle: text("Protocol: a title every message must include (empty = off)"),

    penaltyUngagMinutes: num("Penalty minutes for trying to ungag yourself (0 = off)", 0),
    penaltyDeviceMinutes: num("Penalty minutes for messaging from another device (0 = off)", 0),
    penaltySwitchOffMinutes: num("Penalty minutes for switching the plugin off (0 = off)", 0),
    penaltyForbiddenMinutes: num("Penalty minutes for a forbidden word, when it adds time", 5),
    penaltyCapMinutes: num("Most penalty minutes per lock", 60),
    regagOtherDevice: { ...bool("Re-gag messages sent from other devices by editing them (automated edits carry account risk)", false), disabled: isLocked },
    tellKeyholder: { ...bool("Tell the keyholder who locked me when tampering is noticed", false), disabled: isLocked },
    penaltyBlockedMinutes: num("Penalty minutes for trying something the lock blocks (0 = off)", 0),
    penaltyRuleMinutes: num("Penalty minutes for breaking slow mode, the word limit or the ending (0 = off)", 0),
    penaltyUnmuteMinutes: num("Penalty minutes for unmuting during a voice gag (0 = off)", 0),
    penaltyConfinementMinutes: num("Penalty minutes for talking outside confinement (0 = off)", 0),
    penaltyEscalate: bool("Each repeat of the same offence costs more", false),
    penaltyEffect: {
        type: OptionType.SELECT,
        description: "Something extra after a number of strikes",
        options: [
            { label: "Nothing extra", value: "none", default: true },
            { label: "The punishment ladder", value: "ladder" },
            { label: "Random", value: "random" },
            ...PUNISHMENTS.map(p => ({ label: PUNISHMENT_LABELS[p], value: p }))
        ],
        ...frozen
    },
    penaltyEffectEvery: num("Strikes needed for the extra", 3, 1),
    penaltyEffectMinutes: num("Minutes the extra lasts", 5, 1),
    workPhrase: text("Lines: the phrase to type to work off penalty time (empty = off)", "I will behave while gagged"),
    workLines: num("Lines: how many times", 5),
    workRewardMinutes: num("Lines: penalty minutes removed per round", 5, 1),

    shuffleMinutes: num("Shuffle locks: change the gag every this many minutes (0 = off)", 0),
    surpriseMinutes: num("Surprises: roughly one every this many minutes of a lock (0 = off)", 0),
    surpriseDurationMinutes: num("Surprises: minutes each lasts", 5, 1),
    surpriseGag: bool("Surprises may add a gag layer", true),
    surpriseBlindfold: bool("Surprises may blindfold", true),
    surpriseEarmuffs: bool("Surprises may use earmuffs", false),
    surpriseVoice: bool("Surprises may voice gag", false),
    schedule: text("Scheduled casual gags, for example: mon-fri 22:00-23:00 ball; sat 10:00-11:00"),
    mysteryMinMinutes: num("Mystery timer: shortest, in minutes", 10, 1),
    mysteryMaxMinutes: num("Mystery timer: longest, in minutes", 60, 1),
    blockLinksInStrict: bool("Block links in Strict locks too", false),

    sharedCooldownMinutes: num("Minutes a keyholder waits between adding time", 5),
    sharedCapMinutes: num("Most minutes one keyholder can add to a lock", 120),

    penaltyLadder: text("Punishment ladder, like: 1: tighten; 3: blindfold, slow", "1: tighten; 2: mitts; 3: blindfold; 5: layer, slow; 7: voice"),
    creepMinutes: num("Creeping gag: gain one intensity step every this many minutes (0 = off)", 0),
    gagAdapt: {
        type: OptionType.SELECT,
        description: "Wearing in: the longer a gag stays on without a change, the clearer or the tighter it gets (a lock is never made looser)",
        options: [{ label: "Off", value: "off", default: true }, { label: "Clearer", value: "clearer" }, { label: "Tighter", value: "tighter" }]
    },
    gagAdaptHours: num("Wearing in: hours for each step", 4, 1),
    gagOfDay: {
        type: OptionType.SELECT,
        description: "Gag of the day: a random casual gag, everywhere, that never replaces one you chose",
        options: [{ label: "Off", value: "off", default: true }, { label: "A new one each day", value: "daily" }, { label: "A new one each time Discord starts", value: "start" }]
    },
    gagOfDayPool: text("Gag of the day: which gags to choose from, by name (empty = any)"),
    gagOfDayMin: num("Gag of the day: the weakest it may be (1 to 10)", 1, 1),
    gagPunctuation: { type: OptionType.BOOLEAN, description: "Punctuation follows the gag: tape trails off, an open mouth shouts, a pet purrs (below strength 7)", default: true },
    gagNumbers: bool("Numbers are garbled as well: 12 is said as twelve first", true),
    tiredMouth: bool("Tired mouth: several messages within two minutes come out worse, and a rest helps", false),
    gagReach: text("Gags that also reach code blocks and links, by name (empty = they stay readable)"),
    gagOfDayMax: num("Gag of the day: the strongest it may be (1 to 10)", 4, 1),
    tunnelVision: bool("Tunnel vision: dim other channels and servers while confined", false),
    blindfoldStrength: {
        type: OptionType.SELECT,
        description: "Blindfold strength",
        options: [{ label: "Light", value: "light" }, { label: "Medium", value: "medium", default: true }, { label: "Heavy", value: "heavy" }],
        ...frozen
    },
    blindfoldHeavyPercent: { type: OptionType.NUMBER, description: "Heavy blindfold: how black the window goes, in percent (80-100)", default: 100, min: 80, max: 100, ...frozen },
    blindfoldLine: text("Heavy blindfold: the line shown on the black when a keyholder gives none (empty = no line)", "Shh. Eyes closed."),
    blindfoldSounds: yours("A keyholder's heartbeat, rain or clock may play under a heavy blindfold (only I hear it)", true),
    blindfoldHideAvatars: bool("Blindfold also hides avatars", false),
    blindfoldShowKeyholders: bool("Blindfold leaves my keyholders visible", false),
    lateSeconds: num("Late hearing: seconds before others' new messages appear", 30, 5),
    ownerSafeword: bool("Whoever owns my collar may also switch my safeword off at any time, not only while I'm free (they can always switch it on)", false),
    timeStyle: {
        type: OptionType.SELECT,
        description: "How long times read on my screen: what is left, the date it ends, or both",
        options: [{ label: "What is left", value: "countdown", default: true }, { label: "The date", value: "date" }, { label: "Both", value: "both" }]
    },
    chipFade: { type: OptionType.BOOLEAN, description: "Status chip: fade while I type, or point at something under it", default: true },
    chipFullscreen: { type: OptionType.BOOLEAN, description: "Status chip: hide while something fills the whole screen", default: true },
    /** where you dragged the chip to; empty: it rests on the message box */
    chipPlace: { type: OptionType.CUSTOM, default: {} as { x?: number; y?: number; } },
    statusBadge: { type: OptionType.BOOLEAN, description: "Floating badge with the time, what I wear and my strikes", default: true },
    strikeHeat: { type: OptionType.BOOLEAN, description: "Darken the edges of the screen as strikes climb", default: true },
    soundEffects: { type: OptionType.BOOLEAN, description: "Sound effects (only you hear them)", default: false },
    calmMode: yours("Calm mode: no flashing, shaking, moving pictures or sounds from this plugin", false),
    lightMode: {
        type: OptionType.SELECT,
        description: "Light mode, for slower computers: what hides something stays hidden, only drawn the cheap way",
        options: [
            { label: "Off", value: "off", default: true },
            { label: "Light: nothing moves", value: "light" },
            { label: "Lightest: no sounds, blurs or glows either", value: "lightest" }
        ]
    },
    soundVolume: { type: OptionType.NUMBER, description: "Sound volume, 0-100", default: 50, min: 0, max: 100 },
    tellOnSafeword: bool("Tell my keyholders when I use my safeword", false),
    reactionControls: bool("Keyholders can control me by reacting to my messages", false),
    // alerts as messages: kept out of backups, and only ever set here, so the account's id is never typed into a chat
    alertAccount: { type: OptionType.STRING, description: "Alerts: my second account's id (alerts meant for me are also sent to it as messages; empty = off)", default: "" },
    alertLevel: {
        type: OptionType.SELECT,
        description: "Alerts: which ones go to my second account",
        options: [{ label: "None", value: "off" }, { label: "Important ones", value: "important", default: true }, { label: "Everything", value: "all" }]
    },
    alertMuted: { type: OptionType.STRING, description: "Alerts: kinds that never go to my second account, from lock, toy, dice, dare, rude, other (like: toy, rude)", default: "" },
    alertSummaryHour: { type: OptionType.NUMBER, description: "Alerts: send a morning summary at this hour, 1-23 (0 = no summary)", default: 0, min: 0, max: 23 },
    alertLive: { type: OptionType.BOOLEAN, description: "Alerts: keep one live status message in my second account's chat, edited every minute", default: false },
    alertQuiet: { type: OptionType.STRING, description: "Alerts: quiet hours when they wait and come as one message, like 22:00-08:00 (empty = none)", default: "" },

    lockTemplates: { type: OptionType.CUSTOM, default: {} as Record<string, LockTemplate> },
    /** people whose key you hold, and when you last sent them something */
    wearers: { type: OptionType.CUSTOM, default: {} as Record<string, number> },
    /** collars you hold on those wearers, as their plugins described them */
    heldCollars: { type: OptionType.CUSTOM, default: {} as Record<string, HeldCollar> },
    peerShare: {
        type: OptionType.SELECT,
        description: "Link: what my keyholders' plugins may see of me, so they can draw it on my avatar",
        options: [{ label: "Nothing", value: "off" }, { label: "My collar", value: "collar" }, { label: "Everything I wear", value: "everything", default: true }]
    },
    peerHello: bool("Link: invite my keyholders' plugins to ask for my look when I start while collared or locked (once a week)", true),
    /** when each keyholder's plugin was last invited */
    peerHelloAt: { type: OptionType.CUSTOM, default: {} as Record<string, number> },
    /** the version of the plugin each person last said they run */
    peerVersions: { type: OptionType.CUSTOM, default: {} as Record<string, string> },
    /** how many automatic questions in a row each person's plugin has left unanswered */
    peerSilent: { type: OptionType.CUSTOM, default: {} as Record<string, number> },
    circleChannel: { type: OptionType.STRING, description: "Keyholder circle: the ID of a group chat or channel with all my keyholders. What would go to one keyholder goes there instead, pinging each of them (empty = off)", default: "" },
    updateCheck: bool("Updates: look once a day on GitHub whether a newer Voicebox is out, and tell me once", true),
    updateInfo: { type: OptionType.CUSTOM, default: {} as { latest?: string; at?: number; told?: string; } },
    /** the settings you starred in the panel */
    starredSettings: { type: OptionType.CUSTOM, default: [] as string[] },
    peerAsk: bool("Link: ask the plugins of people I hold keys for what they wear, when I open their chat or see them write", true),

    showDecoration: { type: OptionType.BOOLEAN, description: "Mark my gagged messages (only I see it)", default: true },
    showActivity: bool("Show \"Gagged\" and the time left as my activity, visible to others", false),

    keyholders: { type: OptionType.CUSTOM, default: {} as Record<string, Permissions> },
    presets: { type: OptionType.CUSTOM, default: {} as Record<string, Preset> },
    /** your commands on key combinations, like "ctrl+alt+g": "!gag" */
    hotkeys: { type: OptionType.CUSTOM, default: {} as Record<string, string> },
    /** gags and themes added from files, and which of those themes is on */
    stylePacks: { type: OptionType.CUSTOM, default: [] as StylePack[] },
    packTheme: { type: OptionType.CUSTOM, default: "" },
    // the names gags leave readable, as first seen
    keyholderNames: { type: OptionType.CUSTOM, default: {} as Record<string, string[]> },
    holderChime: bool("Chime when your collar's holder joins your call", true),
    sealedSwitches: bool("While locked or collared, my own settings can only be made tighter", false),
    phoneReactions: bool("Take back reactions made on another device while reactions are blocked", true),
    // what each keyholder saved with !macro
    macros: { type: OptionType.CUSTOM, default: {} as Record<string, Record<string, string[]>> },
    collarMaxDays: num("Longest a collar may last, extensions and renewals included, in days (at least 1)", 7, 1),
    threeKeys: bool("Three keys: ending a lock early takes three different keyholders", false),
    ownCommands: {
        type: OptionType.BOOLEAN,
        description: "My typed ! commands work on me while gagged or collared, except in a straitjacket or armbinder",
        default: true,
        // switching it on again waits until you're free; the stated type stops the settings type depending on itself
        disabled: (): boolean => !settings.store.ownCommands && (!!settings.store.state?.lock || !!settings.store.state?.collar)
    },
    theme: {
        type: OptionType.SELECT,
        description: "Colour theme for the banner, badge, screen edges and panel",
        options: THEMES.map(value => ({ label: value[0].toUpperCase() + value.slice(1), value, default: value === "default" }))
    },
    hushNoise: {
        type: OptionType.SELECT,
        description: "Noise played while I wear earmuffs (only I hear it)",
        options: NOISES.map(value => ({ label: value[0].toUpperCase() + value.slice(1), value, default: value === "off" }))
    },
    collarVow: text("A vow I type before a collar closes, unless its holder wrote one (empty = none)"),
    toyWords: yours("A running toy may add little sounds to my messages in my keyholders' DMs", true),
    toyWordsNsfw: yours("...and in age-restricted channels too", false),
    toyEffects: yours("Show a running toy's effects on my screen", true),
    toySounds: yours("Play toy sounds (only I hear them)", true),
    toyDevice: { ...yours("Beta: let toys move a real device through Intiface Central", false), hidden: true },
    toyDeviceUrl: { type: OptionType.STRING, description: "Intiface server address (this computer only)", default: "ws://127.0.0.1:12345", hidden: true },
    toyDeviceStrength: { type: OptionType.NUMBER, description: "The strongest the device ever runs, in percent (5-100)", default: 30, min: 5, max: 100, hidden: true },
    toyDeviceMinutes: { type: OptionType.NUMBER, description: "The longest the device runs without a rest, in minutes (at least 1)", default: 10, min: 1, hidden: true },
    // addons: what each one does. How to reach each service is kept apart, below, and never typed into a chat
    addonTelegram: yours("Addons: send my alerts to my Telegram bot", false),
    addonTelegramToken: { type: OptionType.STRING, description: "Telegram bot token", default: "", hidden: true },
    addonTelegramChat: { type: OptionType.STRING, description: "Telegram chat id", default: "", hidden: true },
    addonWebhook: yours("Addons: send my alerts to an address of my own", false),
    addonWebhookUrl: { type: OptionType.STRING, description: "Webhook address", default: "", hidden: true },
    addonMqtt: yours("Addons: publish my status and alerts to an MQTT broker", false),
    addonMqttUrl: { type: OptionType.STRING, description: "MQTT broker", default: "", hidden: true },
    addonMqttUser: { type: OptionType.STRING, description: "MQTT name", default: "", hidden: true },
    addonMqttPassword: { type: OptionType.STRING, description: "MQTT password", default: "", hidden: true },
    addonMqttTopic: { type: OptionType.STRING, description: "MQTT topic", default: "voicebox", hidden: true },
    addonNtfy: yours("Addons: push my alerts to my phone through ntfy", false),
    addonOpenShock: yours("Addons: let my keyholders vibrate or sound my OpenShock device (when I allow it)", false),
    addonOpenShockShock: yours("Addons: also allow the shock action on my OpenShock device (off unless I switch it on)", false),
    addonOpenShockIntensity: { type: OptionType.NUMBER, description: "Addons: the strongest OpenShock action ever sent, in percent (1-100)", default: 20, min: 1, max: 100 },
    addonOpenShockSeconds: { type: OptionType.NUMBER, description: "Addons: how long one OpenShock action lasts, in seconds (at least 1)", default: 1, min: 1 },
    addonOpenShockCooldown: { type: OptionType.NUMBER, description: "Addons: the rest between OpenShock actions, in seconds (at least 5)", default: 30, min: 5 },
    addonEmla: yours("Addons: show my EmlaLock session", false),
    addonChaster: yours("Addons: read my Chaster lock", false),
    addonChasterGag: yours("Addons: a gag follows my Chaster lock, tighter while it is frozen", false),
    addonChasterGagLevel: { type: OptionType.NUMBER, description: "Addons: the gag's level while my Chaster lock runs (at least 1)", default: 3, min: 1 },
    addonChasterFeed: yours("Addons: tell me what happens on my Chaster lock", false),
    addonChasterTime: yours("Addons: every strike adds time to my Chaster lock", false),
    addonChasterStrikeMinutes: { type: OptionType.NUMBER, description: "Addons: minutes a strike adds to my Chaster lock (at least 1)", default: 5, min: 1 },
    addonChasterMaxMinutes: { type: OptionType.NUMBER, description: "Addons: the most that is added to my Chaster lock at once, in minutes (0 = nothing)", default: 30, min: 0 },
    addonChasterDayMinutes: { type: OptionType.NUMBER, description: "Addons: the most added to my Chaster lock in a day, in minutes (0 = nothing)", default: 120, min: 0 },
    addonHa: yours("Addons: use my Home Assistant (needs an admin account there)", false),
    addonHaLights: yours("Addons: my status lights show how I'm held", false),
    addonHaLightsOff: yours("Addons: ...and go off when I'm free", false),
    addonHaRemind: yours("Addons: Home Assistant tells my phone when a dare comes", false),
    addonPatterns: { type: OptionType.STRING, description: "Addons: what my device plays when something happens, like dare=pulse, rude=tick (events: lock, toy, dice, dare, rude, other; patterns: tick, pulse, wave, heartbeat, long)", default: "" },
    addonIntents: { type: OptionType.STRING, description: "Addons: what my keyholders may ask for with !addon, from ntfy.ping, ha.flash, ha.on, ha.off, chaster.addtime, toy (empty = nothing)", default: "" },
    alertLiveToy: yours("Alerts: show my toy device in the live status message", true),
    // my side
    shareMood: yours("Let my mood average (from !mood) show in my status", false),
    weeklyReport: yours("Send me a report of my week, once a week", true),
    startReport: yours("Tell me in one card what started each time the plugin does", true),
    // looks of cards and screen, all yours
    cardIcons: {
        type: OptionType.SELECT,
        description: "Which icons head the groups on my cards",
        options: [{ label: "Default", value: "default", default: true }, { label: "Soft", value: "soft" }, { label: "Steel", value: "steel" }, { label: "Neko", value: "neko" }]
    },
    cardTitle: text("My own title line under the first line of my status", "", "Bunny's corner"),
    petNameCards: yours("Head my cards with the pet name, when one is set", true),
    shortInServers: yours("!status is short in servers and full in DMs", true),
    profileShareScores: yours("Show my test scores on !profile (never while anything holds my words)", false),
    petAccessories: text("What each pet type wears on my avatar, like kitten=ears,bell; puppy=tail (ears, tail, bow, bell)", "", "kitten=ears,tail,bell"),
    hoodFog: yours("Fog the edges of my screen while hooded", true),
    leashTrail: yours("A chain trails my pointer while I'm on a leash", true),
    addonNtfyPriority: text("Push priority (1-5) per kind of alert, like dare=5, toy=1", "", "dare=5, toy=1"),
    showWhatsNew: yours("Show me what's new once after an update", true),
    putOnSounds: {
        type: OptionType.SELECT,
        description: "What the put-on sounds are like (only I hear them)",
        options: [{ label: "Default", value: "default", default: true }, { label: "Leather", value: "leather" }, { label: "Metal", value: "metal" }, { label: "Silk", value: "silk" }]
    },
    careDrainHours: num("How many hours a full food bar lasts, when care meters are on (water lasts half as long, play half again as long)", 8, 1),
    petTreat: text("My favourite treat, shown on my pet passport", "", "strawberries"),
    gearMaterial: {
        type: OptionType.SELECT,
        description: "What the gear drawn on my avatar is made of",
        options: [{ label: "Plain", value: "plain", default: true }, { label: "Leather", value: "leather" }, { label: "Rubber", value: "rubber" }, { label: "Rope", value: "rope" }, { label: "Velvet", value: "velvet" }, { label: "Lace", value: "lace" }]
    },
    tagFont: {
        type: OptionType.SELECT,
        description: "The lettering on my collar's tag",
        options: [{ label: "Plain", value: "plain", default: true }, { label: "Serif", value: "serif" }, { label: "Script", value: "script" }, { label: "Typewriter", value: "typewriter" }, { label: "Stencil", value: "stencil" }, { label: "Storybook", value: "storybook" }]
    },
    collarFlag: {
        type: OptionType.SELECT,
        description: "The pride flag my collar and leash are striped in",
        options: Object.keys(FLAGS).map((value, i) => ({ label: value.charAt(0).toUpperCase() + value.slice(1), value, default: i === 0 }))
    },
    lockOpening: yours("A padlock springs open on my screen when a lock ends (left out in calm and light mode)", false),
    /** how the drawn gag was moved to fit, for each picture of yours */
    gagFits: { type: OptionType.CUSTOM, default: {} as Record<string, Fit> },
    avatarFrame: {
        type: OptionType.SELECT,
        description: "A moving frame round my own avatar (only I see it)",
        options: [{ label: "None", value: "none", default: true }, { label: "Chains", value: "chains" }, { label: "Ribbons", value: "ribbons" }, { label: "Sparkles", value: "sparkles" }]
    },
    gagPattern: {
        type: OptionType.SELECT,
        description: "A pattern on the gag drawn over my avatar",
        options: [{ label: "None", value: "none", default: true }, { label: "Dots", value: "dots" }, { label: "Stripes", value: "stripes" }, { label: "Hearts", value: "hearts" }]
    },
    gearTyping: yours("Typing sounds like what I wear: cuffs clink, mitts thud, a bell tinkles (needs sound effects on)", true),
    screenBorder: {
        type: OptionType.SELECT,
        description: "A border round my Discord window",
        options: [{ label: "None", value: "none", default: true }, { label: "Bars", value: "bars" }, { label: "Lace", value: "lace" }, { label: "Neon", value: "neon" }]
    },
    addonNtfyTasker: yours("Tag each push with its kind, like voicebox-dare, so Android Tasker can act on it", false),
    addonNtfyWidget: yours("Addons: add my level, theme and walking streak to the status line for my phone widget", false),
    addonNtfyStatus: yours("Send my status line to its own ntfy topic when it changes, for a phone widget", false),
    screenPadlock: yours("A drawn padlock in the corner of my screen that fills as my timer runs", false),
    gagBubbles: yours("Pink bubbles round my own messages while I'm locked or gagged, on my screen only", false),
    taskbarTime: yours("Show how much of my timer is left as a bar on the Discord taskbar icon (needs a full restart once)", false),
    addonNtfyHolderTags: { type: OptionType.STRING, description: "A push icon for each keyholder, like 123456789012345678=crown, using ntfy emoji names (empty = none)", default: "" },
    modeSchedule: { type: OptionType.STRING, description: "Which saved mode switches on by itself, like weekday=mon-fri, weekend=sat-sun (empty = none)", default: "" },
    twoPerson: { type: OptionType.STRING, description: "Commands that need a second keyholder to agree before they run, like release, unlock (empty = none)", default: "" },
    modes: { type: OptionType.CUSTOM, default: {} as Record<string, Record<string, boolean | number | string>> },
    nicknames: { type: OptionType.CUSTOM, default: {} as Record<string, string> },
    // how to reach each service: hidden, kept out of backups and out of every message, and never set from a chat
    addonOpenShockToken: { type: OptionType.STRING, description: "OpenShock token", default: "", hidden: true },
    addonOpenShockShocker: { type: OptionType.STRING, description: "OpenShock device id", default: "", hidden: true },
    addonNtfyServer: { type: OptionType.STRING, description: "ntfy server", default: "https://ntfy.sh", hidden: true },
    addonNtfyTopic: { type: OptionType.STRING, description: "ntfy topic", default: "", hidden: true },
    addonNtfyStatusTopic: { type: OptionType.STRING, description: "ntfy topic for the status line", default: "", hidden: true },
    addonEmlaUser: { type: OptionType.STRING, description: "EmlaLock user id", default: "", hidden: true },
    addonEmlaKey: { type: OptionType.STRING, description: "EmlaLock API key", default: "", hidden: true },
    addonChasterToken: { type: OptionType.STRING, description: "Chaster developer token", default: "", hidden: true },
    addonHaUrl: { type: OptionType.STRING, description: "Home Assistant address", default: "", hidden: true },
    /** the web remote: on or off, whose it is, its port, and the key in its address */
    webRemote: { type: OptionType.BOOLEAN, description: "Web remote: a page with buttons on my own network", default: false, hidden: true },
    webRemoteAs: { type: OptionType.STRING, description: "Whose web remote it is", default: "", hidden: true },
    webRemotePort: { type: OptionType.NUMBER, description: "The web remote's port", default: 8377, hidden: true },
    webRemoteKey: { type: OptionType.STRING, description: "The key in the web remote's address", default: "", hidden: true },
    addonHaToken: { type: OptionType.STRING, description: "Home Assistant token", default: "", hidden: true },
    addonHaScenes: { type: OptionType.STRING, description: "Home Assistant scenes for how I'm held", default: "", hidden: true },
    addonHaEntities: { type: OptionType.STRING, description: "Home Assistant status lights", default: "", hidden: true },
    addonHaNotify: { type: OptionType.STRING, description: "Home Assistant notify service", default: "", hidden: true },
    addonTally: { type: OptionType.CUSTOM, default: null as Tally | null },
    profileTests: { type: OptionType.CUSTOM, default: [] as TestResult[] },
    addonApis: { type: OptionType.CUSTOM, default: [] as ApiNote[] },
    /** the colour each keyholder's messages are edged in */
    keyholderColours: { type: OptionType.CUSTOM, default: {} as Record<string, string> },
    state: { type: OptionType.CUSTOM, default: null as GagState | null },
    // V2 storage, read once to carry gags over
    gaggedChannelsJson: { type: OptionType.STRING, description: "Old channel storage", default: "{}", hidden: true }
});

export const defaultGag = (): string => settings.store.defaultGagType ?? "muffled";

/*
 * Vencord copies the whole settings tree to another process on every write. An object spread out
 * of settings.store still holds Vencord's live wrappers inside, which cannot be copied, and one of
 * them stops every setting in Vencord from saving. So objects only go in through these, as plain data.
 */
const plain = <T,>(value: T): T => JSON.parse(JSON.stringify(value));

export function saveKeyholders(keyholders: Record<string, Permissions>) {
    const lostToys = Object.entries(settings.store.keyholders ?? {}).some(([id, perms]) => perms.toys && !keyholders[id]?.toys);
    settings.store.keyholders = plain(keyholders);
    settingsHooks.keyholdersChanged(lostToys);
    settingsHooks.recheckWorn();
    // someone given a key again is known by their name at that point
    const names = Object.entries(settings.store.keyholderNames ?? {});
    if (names.some(([id]) => !(id in keyholders))) saveKeyholderNames(Object.fromEntries(names.filter(([id]) => id in keyholders)));
}

export function saveKeyholderColours(colours: Record<string, string>) {
    settings.store.keyholderColours = plain(colours);
}

export function saveMacros(holderId: string, macros: Record<string, string[]>) {
    settings.store.macros = plain({ ...settings.store.macros, [holderId]: macros });
}

export function saveKeyholderNames(names: Record<string, string[]>) {
    settings.store.keyholderNames = plain(names);
}

export function savePresets(presets: Record<string, Preset>) {
    settings.store.presets = plain(presets);
}

export function saveTemplates(templates: Record<string, LockTemplate>) {
    settings.store.lockTemplates = plain(templates);
}

export function savePeerHello(sent: Record<string, number>) {
    settings.store.peerHelloAt = plain(sent);
}

export function savePeerSilent(silent: Record<string, number>) {
    settings.store.peerSilent = plain(silent);
}

export function savePeerVersions(versions: Record<string, string>) {
    settings.store.peerVersions = plain(versions);
}

export function saveGagFits(fits: Record<string, Fit>) {
    settings.store.gagFits = plain(fits);
}

export function saveHeldCollars(held: Record<string, HeldCollar>) {
    settings.store.heldCollars = plain(held);
}

export function saveWearers(wearers: Record<string, number>) {
    settings.store.wearers = plain(wearers);
}

/** calm mode: nothing of ours flashes, shakes, moves or makes a sound */
export const calm = (): boolean => !!settings.store.calmMode;

/** light mode, for slower computers: 0 is off, at 1 nothing moves, at 2 sounds, blurs and glows are left out as well */
export const light = (): 0 | 1 | 2 => settings.store.lightMode === "lightest" ? 2 : settings.store.lightMode === "light" ? 1 : 0;
/** nothing of ours moves */
export const still = (): boolean => calm() || light() > 0;
/** nothing of ours makes a sound */
export const quiet = (): boolean => calm() || light() === 2;

export function saveHotkeys(hotkeys: Record<string, string>) {
    settings.store.hotkeys = plain(hotkeys);
}

export function saveStylePacks(packs: StylePack[]) {
    settings.store.stylePacks = plain(packs);
}

export function saveModes(modes: Record<string, Record<string, boolean | number | string>>) {
    settings.store.modes = plain(modes);
}

export function saveNicknames(names: Record<string, string>) {
    settings.store.nicknames = plain(names);
}

export function saveProfileTests(tests: TestResult[]) {
    settings.store.profileTests = plain(tests);
}

export function saveApiNotes(notes: ApiNote[]) {
    settings.store.addonApis = plain(notes);
}

export function saveTally(tally: Tally) {
    settings.store.addonTally = plain(tally);
}
