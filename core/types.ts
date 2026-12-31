/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Everything under core/ is plain TypeScript with no Discord or Vencord imports, so the rules
// that decide what gets gagged, locked or released can be tested outside a running client.

import type { CollarFx, Fx } from "./fx";
import type { Life } from "./life";

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/** A timed thing a keyholder sends runs no longer than this. Locks and collars go by your own settings. */
export const HARD_MAX_MS = 7 * DAY;
export const COLLAR_DEFAULT_MS = 7 * DAY;
/** how long before its end a collar's renewal can be offered */
export const RENEW_MS = DAY;
/** under overtime, strikes in this last stretch of a lock count double */
export const OVERTIME_MS = 10 * MINUTE;
export const MAX_LAYERS = 3;
export const HISTORY_LIMIT = 30;

export type ScopeKind = "channel" | "server" | "everywhere";
export interface Scope { kind: ScopeKind; id?: string; }
/** parentId is set for threads, which count as part of the channel they hang from. */
/** keyholderDm: a direct message with one of your keyholders, which isolation leaves open. dmWith: who a DM is with. */
export interface Place { channelId: string; guildId?: string | null; parentId?: string; nsfw?: boolean; keyholderDm?: boolean; dmWith?: string; }

export interface GagSetup {
    layers: string[];
    /** 1 to MAX_INTENSITY. Up to FULL_INTENSITY sets how much is garbled; every step above adds to it. */
    intensity: number;
    /** mystery gag: the layers are real, the UI just does not name them */
    hidden?: boolean;
    /** levels taken off by loosening: counted off what is really worn, however it got that strong */
    slack?: number;
    /** a creeping gag starts light and gains one intensity step every everyMs */
    creep?: { since: number; everyMs: number; };
    /** a gag of the day: it only ever stands in for an earlier one, and ends by itself */
    daily?: boolean;
}

export const VERSION = "10.7";

/** a timer is a countdown to somewhere: this long from now is as far as one reaches, which is no limit at all */
export const LONGEST_MS = 100 * 365 * DAY;

/** the timer under a blindfold's line: the real one, or one that only looks real */
export type DarkTimer = { by: string; } & (
    | { kind: "real"; }
    | { kind: "troll"; at: number; ms: number; seed: number; }
);

/** what plays on a heavy blindfold, and how wide a torch's circle is at each size (pixels) */
export const DARK_SOUNDS = ["heartbeat", "rain", "clock"] as const;
export type DarkSound = typeof DARK_SOUNDS[number];
export const TORCH_RADIUS = [70, 110, 150, 200, 260] as const;
export const TORCH_DEFAULT_SIZE = 2;

export interface Dark {
    /** a keyholder's ID, "self", or "system" for a surprise, a punishment and the like */
    by: string;
    since: number;
    line?: string;
    /** how black the window has been, in percent: it only goes up while the blindfold stays on */
    percent?: number;
    timer?: DarkTimer;
    /** a circle around the pointer that shows through the black; it ends by itself when given a time */
    torch?: { size: number; by: string; until?: number; };
    sound?: { kind: DarkSound; by: string; };
}

/** every letter the gag covers is hit from here on */
export const FULL_INTENSITY = 5;
export const MAX_INTENSITY = 10;

/** Rules a keyholder set by command. They sit on top of the wearer's own and end with the lock. */
export interface KeyRules {
    forbidden: string[];
    ending?: string;
    /** what every message has to start with */
    opening?: string;
    /** letters an hour */
    letters?: number;
    /** every message carries this emoji, and ends on a word starting with this letter */
    emoji?: string;
    signoff?: string;
    slowSeconds?: number;
    wordLimit?: number;
    /** messages an hour */
    ration?: number;
    protocol?: Protocol[];
    title?: string;
}

/** A keyholder's rule that only applies sometimes: everything it names has to be true at once. */
export interface CondRule {
    id: string;
    by: string;
    /** one server, or one chat */
    where?: { kind: "server" | "channel"; id: string; };
    /** only in the direct chat with whoever set it */
    dm?: boolean;
    /** hours like "21:00-23:00" or "mon-fri 21:00-23:00" */
    hours?: string;
    rules: KeyRules;
}
export const COND_LIMIT = 10;

export const PRESENCES = ["online", "idle", "dnd"] as const;
export type Presence = typeof PRESENCES[number];

export const PROTOCOLS = ["thirdperson", "noquestions", "please"] as const;
export type Protocol = typeof PROTOCOLS[number];

/** Something a keyholder wants kept in front of the wearer's eyes. */
export interface Order { text: string; by: string; at: number; }

/** Something a keyholder asks for during a timed lock, worth time off once they approve it. */
export interface Task {
    text: string;
    rewardMs: number;
    by: string;
    done: boolean;
    /** double or nothing: put on the table by a keyholder, then taken once */
    double?: "offered" | "taken";
}

export interface SoftGag extends GagSetup {
    scope: Scope;
    expiresAt?: number;
    /** places this gag leaves alone; only scheduled gags use it */
    excluded?: string[];
    scheduled?: boolean;
    /** held on a short lease by an addon (a Chaster lock): it ends by itself when nothing renews it */
    leased?: "chaster";
}

export const RESTRAINTS = [
    "voice", "deafen", "blindfold", "earmuffs", "mitts", "cuffs", "sealed", "corset", "meek", "blankface", "blinkers", "hood",
    "choker", "blinders", "spreader", "chastity", "bark", "hush",
    "silenced", "mayi", "spoken", "phrasebook", "review", "nopings", "shrink",
    "straitjacket", "armbinder", "callban", "hobble", "lights", "shortsight", "eyesdown", "shackles",
    "petspeak", "waxseal", "blindtype", "heavycuffs", "isolation", "latehearing", "cooldown",
    "bell", "letterban", "vocabulary", "notyping", "nosearch", "muffled", "ptt", "talkbudget", "nocamera",
    "strikemuffle", "thinkfirst", "noretype", "muzzledmic", "soundonly", "faceless", "narrow", "covered", "peephole",
    "nameshuffle", "noreactions", "heldbottom", "slowwalk", "spotlight", "gloves", "quietworld", "cursor", "answerpull", "stayput",
    // a hood, mitts and muffled ears in one
    "sack"
] as const;
export type Restraint = typeof RESTRAINTS[number];
export type Restraints = Record<Restraint, boolean>;
export const RESTRAINT_NAMES: Record<Restraint, string> = {
    voice: "Voice gag",
    deafen: "Deafen",
    blindfold: "Blindfold",
    earmuffs: "Earmuffs",
    mitts: "Mitts",
    cuffs: "Cuffs",
    sealed: "Sealed lips",
    corset: "Corset",
    meek: "Meek",
    blankface: "Poker face",
    blinkers: "Blinkers",
    hood: "Hood",
    sack: "Sack",
    choker: "Choker",
    blinders: "Blinders",
    spreader: "Spreader bar",
    chastity: "Chastity belt",
    bark: "Bark collar",
    hush: "Voice permission",
    silenced: "Silenced",
    mayi: "Permission to speak",
    spoken: "Speak when spoken to",
    phrasebook: "Phrasebook",
    review: "Speech review",
    nopings: "No pings",
    shrink: "Shrinking choker",
    straitjacket: "Straitjacket",
    armbinder: "Armbinder",
    callban: "Call ban",
    hobble: "Hobble",
    lights: "Lights out",
    shortsight: "Short sight",
    eyesdown: "Eyes down",
    shackles: "Shackles",
    petspeak: "Pet speech",
    waxseal: "Wax seal",
    blindtype: "Blind typing",
    heavycuffs: "Heavy cuffs",
    isolation: "Isolation",
    latehearing: "Late hearing",
    cooldown: "Cool-down lips",
    bell: "Collar bell",
    letterban: "Banned letter",
    vocabulary: "Shrinking vocabulary",
    notyping: "Hidden typing",
    nosearch: "No searching",
    muffled: "Muffled ears",
    ptt: "Push-to-talk lock",
    talkbudget: "Talk budget",
    nocamera: "No camera",
    strikemuffle: "Strike muffle",
    thinkfirst: "Think first",
    noretype: "No retyping",
    muzzledmic: "Muzzled mic",
    soundonly: "Soundboard voice",
    faceless: "Faceless",
    narrow: "Narrow world",
    covered: "Picture cover",
    peephole: "Peephole",
    nameshuffle: "Name shuffle",
    noreactions: "Hidden reactions",
    heldbottom: "Held at the bottom",
    slowwalk: "Slow walk",
    spotlight: "Spotlight",
    gloves: "Gloves",
    quietworld: "Their sounds only",
    cursor: "Paw cursor",
    answerpull: "Answer the pull",
    stayput: "Stay put"
};
/** the letter a banned-letter restraint takes unless a keyholder names one */
export const DEFAULT_LETTER = "e";
/** what a shrinking vocabulary takes from when a keyholder named no words */
export const WORD_POOL = ["the", "and", "you", "that", "what", "like", "just", "have", "this", "with", "can", "not", "but", "are", "was", "so", "my", "we", "do", "go"];
/** call volume under muffled ears, in percent */
export const MUFFLE_DEFAULT = 30;
export const MUFFLE_FLOOR = 10;
export const TALK_DEFAULT_MIN = 5;
/** a count or a round of lines gives up by itself after this long */
export const DRILL_MS = DAY;
export const COUNT_DEFAULT = 20;
export const LINES_DEFAULT = { line: "I will behave", count: 10 };
/** how long something drawn from the wheel stays on */
export const WHEEL_PUNISH_MS = 10 * MINUTE;
/** the daily draw happens at this hour, and its cards last until the next one */
export const DRAW_HOUR = 5;
export const DRAW_CARDS = 3;
export const DEFAULT_DECK = ["meek", "blinkers", "mitts", "slow", "wordlimit", "nopings", "corset", "letterban", "nosearch", "notyping", "bell"] as const;
export const COLOURS: Record<string, string> = {
    red: "#e0245e", pink: "#ff6fb5", purple: "#9b59ff", blue: "#3b82f6", green: "#22c55e",
    gold: "#d4a017", orange: "#f97316", black: "#111111", white: "#f5f5f5"
};
/** one choice that recolours the banner, badge, screen edges and panel */
export const THEMES = ["default", "rose", "violet", "midnight", "emerald", "gold", "mono"] as const;
export type Theme = typeof THEMES[number];
/** what plays under earmuffs */
export const NOISES = ["off", "white", "purr", "rain", "ocean", "wind", "heartbeat", "clock", "fire"] as const;
export type Noise = typeof NOISES[number];
/** what each one is called when a keyholder picks it */
export const NOISE_NAMES: Record<Exclude<Noise, "off">, string> = {
    white: "white noise", purr: "purring", rain: "rain", ocean: "the sea", wind: "wind",
    heartbeat: "a heartbeat", clock: "a ticking clock", fire: "a crackling fire"
};
export const SPEECH_PACKS = ["kitten", "puppy", "butler", "bunny", "doll", "fox", "wolf", "deer", "raccoon", "silly"] as const;
export type SpeechPack = typeof SPEECH_PACKS[number];
export const CURSORS = ["paw", "chain"] as const;
export type Cursor = typeof CURSORS[number];
/** how far down a muzzled mic is turned, in percent */
export const MUZZLE_LEVEL = 10;
/** how long covered pictures can be shown at a time */
export const SHOW_MS = 5 * 60_000;
export const SHOW_MAX_MS = 60 * 60_000;
export const COLLAR_STYLES = ["velvet", "ribbon", "spiked", "chain", "gold", "crystal", "heart", "rope", "lace", "pearl", "padded", "studded", "vine", "neon",
    "posture", "oring", "tech", "maid", "cat", "corset", "harness", "band", "fur"] as const;
export type CollarStyle = typeof COLLAR_STYLES[number];
/** what your drawn gear is made of */
export const MATERIALS = ["plain", "leather", "rubber", "rope", "velvet", "lace"] as const;
export type Material = typeof MATERIALS[number];
/** the lettering on a collar's tag */
export const TAG_FONTS: Record<string, string> = {
    plain: "sans-serif", serif: "Georgia, serif", script: "'Segoe Script', 'Brush Script MT', cursive", typewriter: "Consolas, monospace",
    stencil: "Impact, sans-serif", storybook: "'Palatino Linotype', Palatino, serif"
};
/** where the drawn gag sits on one picture of yours: moved, sized in percent, turned in degrees */
export interface Fit { x: number; y: number; size: number; turn: number; }
/** the full obedience rings it takes before a holder can give these */
export const EARNED_STYLES: Partial<Record<CollarStyle, number>> = { gold: 1, crystal: 3, heart: 5 };
/** days in one holder's collar that add a mark to it */
export const MILESTONE_DAYS = [1, 7, 30, 100, 365];
/** what a full penalty jar puts on, and for how long */
export const JAR_RESTRAINTS: Restraint[] = ["hood", "mitts", "cuffs"];
export const JAR_MS = 15 * 60_000;
export const JAR_MAX = 50;
/** how often a struggle can be tried, and how often it wins */
export const STRUGGLE_GAP_MS = 10 * 60_000;
export const STRUGGLE_ODDS = 0.3;
export const BELL_TONES = ["tinkle", "chime", "deep"] as const;
export type BellTone = typeof BELL_TONES[number];
export const COLLAR_MODES = ["quiet", "play", "formal"] as const;
export type CollarMode = typeof COLLAR_MODES[number];
/** what each of the holder's modes puts on while the collar is worn */
export const MODE_RESTRAINTS: Record<CollarMode, Restraint[]> = {
    quiet: ["meek", "nopings", "cooldown"], play: ["bell", "petspeak"], formal: ["meek"]
};
export const MODE_PROTOCOL: Record<CollarMode, Protocol[]> = { quiet: [], play: [], formal: ["thirdperson", "please"] };
/** a collar on somebody else that you hold, as their messages told your own plugin */
export interface HeldCollar {
    level: CollarLevel; style?: CollarStyle; colour?: string; tight?: number; until: number;
    /** what their plugin said they wear, and when: the whole look, where the fields above are only the collar */
    look?: import("./peer").Look; at?: number;
}
export const HEEL_MAX_MS = HOUR;
export const ZAP_GAP_MS = 10_000;
export const BUDGET_KINDS = ["messages", "voice", "screen"] as const;
export type BudgetKind = typeof BUDGET_KINDS[number];
export const COLLAR_LEVELS = ["leather", "steel", "custom"] as const;
export type CollarLevel = typeof COLLAR_LEVELS[number];
/** what a custom collar's holder picked for it */
export interface CollarRules { restraints: Restraint[]; protocol: Protocol[]; choker?: number; hold?: boolean; }
/** gear that can be drawn in a chosen colour */
export const GEAR_PIECES = ["ball", "cuffs", "hood", "corset", "mitts", "earmuffs", "blindfold", "jacket", "binder", "sack", "shackles", "choker"] as const;
export type GearPiece = typeof GEAR_PIECES[number];
export const ACCESSORIES = ["ears", "tail", "bow", "bell"] as const;
export type Accessory = typeof ACCESSORIES[number];
export const PET_TYPES = ["kitten", "puppy", "bunny", "doll", "fox", "wolf", "deer", "raccoon"] as const;
export type PetType = typeof PET_TYPES[number];
/** how long an offered collar waits for its vow */
export const VOW_MS = 10 * MINUTE;
/** a collar waiting for the wearer to type its vow */
export interface PendingCollar { by: string; line: string; level?: CollarLevel; ms?: number; channelId: string; until: number; own?: boolean; co?: string; }
/** the choker level a steel collar holds you at */
export const STEEL_CHOKER = 2;
/** how long you have to answer a call for attention, or to repeat a line */
export const CALL_MS = { attention: 5 * MINUTE, repeat: 2 * MINUTE };
export const CALL_MAX_MS = 30 * MINUTE;
/** what a missed call costs when there's no lock to take a strike on */
export const MISSED_CORNER_MS = 5 * MINUTE;
/** cool-down lips: this many messages this close together silence you */
export const COOLDOWN = { sends: 5, withinMs: MINUTE, lastsMs: 5 * MINUTE };
export const TRY_MS = 30_000;
export const PROGRAM_LIMIT = 30;
export const REPORT_MS = DAY;
/** a stillness padlock's time counts only after this long without a word */
export const STILL_MS = 5 * MINUTE;
export const SWAP_LIMIT = 20;
/** answers earned each time a keyholder writes, for "speak when spoken to" */
export const SPOKEN_ANSWERS = 3;
/** the shrinking choker: it loses `step` characters a message and gets one step back per `easeMs` of silence */
export const SHRINK = { start: 160, step: 10, floor: 20, easeMs: 120_000 };
export const KNEEL_MAX_MS = 60 * MINUTE;
export const KENNEL_MAX_MS = 12 * HOUR;
export const LEASH_MS = DAY;
export const MUMMY_MAX_MS = DAY;
/** what mummification wraps on, first to last */
export const MUMMY_ORDER = [
    "blinders", "hood", "blinkers", "earmuffs", "eyesdown", "mitts", "cuffs", "straitjacket", "armbinder",
    "shortsight", "lights", "sealed", "blindfold", "silenced"
] as const;
/** channel changes an hour while shackled */
export const SHACKLE_HOPS = 10;
export const REVIEW_LIMIT = 10;
export const REVIEW_MS = 30 * MINUTE;
export const TWO_KEYS_MS = 10 * MINUTE;
export const CODE_TRIES = 3;
export const CODE_COOLDOWN_MS = 5 * MINUTE;
export const HOBBLE_MS = 8000;
export const ROULETTE_EVERY_MS = 10 * MINUTE;
export const ROULETTE_STEP_MS = 5 * MINUTE;
/** how many words get past a corset */
export const CORSET_WORDS = 6;
/** characters a message may have at each choker level */
export const CHOKER_LIMITS = [160, 80, 40];
/** the longest anyone can be sent to the corner for */
export const CORNER_MAX_MS = 60 * MINUTE;
export const SPEAK_MAX_MS = 10 * MINUTE;
/** this many messages this close together tighten a bark collar wearer's gag */
export const BARK = { sends: 3, withinMs: 20_000, lastsMs: 5 * MINUTE };
/** an inflatable gag loses one step for each silence this long */
export const INFLATE_EASE_MS = 90_000;
/** how long a predicament holds the other item on */
export const PREDICAMENT_MS = 10 * MINUTE;
export const ORDER_LIMIT = 5;

export type LockLevel = "strict" | "helpless";
export const SPECIAL_PADLOCKS = ["code", "ice", "dice", "roulette", "quota", "still", "mirror"] as const;
/** how long a pull waits for an answer, and the longest it keeps you where it took you */
export const PULL_ANSWER_MS = 2 * 60_000;
export const STAY_MS = 5 * 60_000;
export const PAIR_LIMIT = 5;
/** the day an outfit for the weekend starts and ends, at this hour */
export const WEEKEND_HOUR = 5;
/** the outfit called "total": nearly everything, with nothing that would shut you out of your keyholders' DMs */
export const TOTAL_OUTFIT: Restraint[] = [
    "isolation", "hood", "blindfold", "earmuffs", "mitts", "cuffs", "corset", "straitjacket", "armbinder", "lights", "eyesdown",
    "narrow", "covered", "noreactions", "gloves", "nosearch", "nopings", "notyping", "callban", "meek", "hobble"
];
/** the toys that run for a while; they can be punishments too */
export const RUNNING_TOYS = ["wand", "feather", "paddle", "icecube", "candle"] as const;
export type RunningToyName = typeof RUNNING_TOYS[number];
/** the clicker is a single call that wants an answer */
export const TOY_NAMES = [...RUNNING_TOYS, "clicker"] as const;
export type ToyName = typeof TOY_NAMES[number];
export const TOY_PATTERNS = ["steady", "pulse", "wave", "tease", "random", "voice", "mic", "typing", "still", "words", "tune"] as const;
export type ToyPattern = typeof TOY_PATTERNS[number];
export const TOY_SOUNDS = ["buzz", "smack", "click", "chime", "purr", "none"] as const;
export type ToySound = typeof TOY_SOUNDS[number];
export const TOY_EFFECTS = ["pulse", "jitter", "frost", "glow", "shake", "none"] as const;
export type ToyEffect = typeof TOY_EFFECTS[number];
export const TOY_STRENGTH = { default: 2, max: 5 };
export const TOY_MS = { min: 10_000, default: 5 * MINUTE, max: 30 * MINUTE };
/** how many toys run at once, and how many of your own can be kept */
export const TOY_LIMIT = 3;
export const CUSTOM_TOY_LIMIT = 12;
export const CLICK_MS = { min: 10_000, default: 30_000, max: 5 * MINUTE };
/** what a click is answered with when no keyholder chose a line */
export const CLICK_LINE = "I heard the click";
/** the tease meter is full after this much running time at strength 1: ten minutes at strength 3 */
export const METER_FULL = 30 * MINUTE;
export const SURPRISE_MIN_MS = 5 * MINUTE;
/** paddle and candle marks: how long one shows, how often one is added, and how many show at once */
export const MARK_MS = 10 * MINUTE;
export const MARK_EVERY_MS = 20_000;
export const MARK_LIMIT = 6;

export interface RunningToy {
    /** a built-in toy, or one of your own by its name */
    name: string;
    strength: number;
    pattern: ToyPattern;
    from: number;
    until: number;
    /** who started it: a keyholder's ID, your own, or "" */
    by: string;
    source: "command" | "punishment" | "surprise" | "reward" | "jar";
    /** its name stays hidden until it ends */
    mystery?: boolean;
    /** a punishment a keyholder handed out themselves, so it goes when their permission does */
    given?: boolean;
}
/** own: you made it yourself, so its words stay out of anything gagged */
export interface CustomToy { name: string; sound: ToySound; effect: ToyEffect; words: string[]; by: string; own?: boolean; }
/** a toy kept for later: for an approved task, or a full penalty jar */
export interface ToySetup { name: string; by: string; }
export interface ToyMeter { full: "stop" | Punishment; by: string; fill: number; at: number; }
export interface ToySurprise { everyMs: number; hours?: string; by: string; next: number; }
export interface ToyMark { kind: "paddle" | "candle"; at: number; }

export const HELP_TOPICS = ["gags", "locks", "wear", "outfits", "senses", "speech", "move", "rules", "punish", "collar", "bond", "pets", "toys", "keys", "life", "scenes", "effects"] as const;
export type HelpTopic = typeof HELP_TOPICS[number];
export type Padlock = "timer" | "keyholder" | "both" | "mystery" | typeof SPECIAL_PADLOCKS[number];

export const BLOCKERS = [
    "botCommands", "attachments", "reactions", "soundboard", "forwarding", "nickname", "links", "gifs", "stickers",
    "emoji", "profile", "voiceStatus", "newContacts"
] as const;
export type Blocker = typeof BLOCKERS[number];
/** what a restraint blocks by itself, locked or not, wherever you're gagged */
export const RESTRAINT_BLOCKERS: Partial<Record<Restraint, Blocker[]>> = {
    cuffs: ["reactions", "soundboard"],
    blankface: ["stickers"],
    straitjacket: ["stickers", "gifs", "attachments"],
    armbinder: ["attachments"]
};

export interface Rules {
    forbidden: string[];
    forbiddenAction: "block" | "time";
    ending: string;
    slowSeconds: number;
    wordLimit: number;
    /** messages an hour, 0 or missing for no ration */
    ration?: number;
    protocol?: Protocol[];
    /** what every message has to call them */
    title?: string;
    /** what every message has to start with */
    opening?: string;
    /** letters an hour, 0 or missing for no ration */
    letters?: number;
    emoji?: string;
    signoff?: string;
}

/** Minutes added per event. Zero switches that penalty off. */
export interface Penalties {
    ungagMin: number;
    otherDeviceMin: number;
    switchOffMin: number;
    forbiddenMin: number;
    /** trying something the lock blocks */
    blockedMin?: number;
    /** breaking slow mode, the word limit or the required ending */
    ruleMin?: number;
    /** unmuting during a voice gag */
    unmuteMin?: number;
    /** trying to talk outside the confinement channels */
    confinementMin?: number;
    capMin: number;
    /** each repeat of the same offence costs one more time the base */
    escalate?: boolean;
    /** something extra every few strikes */
    effect?: PenaltyEffect;
    effectMin?: number;
    effectEvery?: number;
    /** "1: tighten; 3: blindfold, slow" */
    ladder?: string;
    /** phone use tightens the gag instead of adding time and strikes */
    phoneLeash?: boolean;
    /** the same offence again this soon after the last is part of the same burst */
    burstSec?: number;
    /** one strike fades after each quiet stretch this long */
    fadeMin?: number;
}
export type PenaltyKind =
    "ungag" | "otherDevice" | "switchOff" | "forbidden" | "blocked" | "rule" | "unmute" | "confinement" | "attention" | "pullback" | "mystery" | "keyholder";
export const PUNISHMENTS = [
    "tighten", "layer", "whisper", "spoiler", "blindfold", "earmuffs", "voice", "deafen", "mitts",
    "cuffs", "sealed", "corset", "meek", "blankface", "blinkers", "hood", "choker", "blinders", "spreader", "chastity",
    "bark", "hush", "silenced", "mayi", "spoken", "phrasebook", "review", "nopings", "shrink", "straitjacket",
    "armbinder", "callban", "hobble", "lights", "shortsight", "eyesdown", "shackles",
    "petspeak", "waxseal", "blindtype", "heavycuffs", "isolation", "latehearing", "cooldown",
    "bell", "letterban", "vocabulary", "notyping", "nosearch", "muffled", "ptt", "talkbudget", "nocamera",
    "strikemuffle", "thinkfirst", "noretype", "muzzledmic", "soundonly", "faceless", "narrow", "covered", "peephole",
    "nameshuffle", "noreactions", "heldbottom", "slowwalk", "spotlight", "gloves", "quietworld", "cursor", "answerpull", "stayput", "sack",
    "corner", "slow", "wordlimit", "nomedia", "count", "lines", "wand", "feather", "paddle", "icecube", "candle"
] as const;
export type Punishment = typeof PUNISHMENTS[number];
/** ladder: the strike number picks from the wearer's own list, and everything stacks */
export type PenaltyEffect = "none" | "random" | "ladder" | Punishment;

/** Something temporary. A lock carries its own; the rest sit on the state and work without one. */
export type Effect = { until: number; from?: number; source: "penalty" | "surprise" | "command" | "binding"; } & (
    | { type: "restraint"; restraint: Restraint; }
    | { type: "layer"; layer: string; }
    | { type: "intensity"; amount: number; }
    | { type: "rule"; rule: "slow" | "wordlimit"; }
    | { type: "block"; }
    | { type: "corner"; }
    | { type: "speak"; }
    /** only this phrase may be sent */
    | { type: "kneel"; phrase: string; }
    /** held to one channel, by a kennel or a leash */
    | { type: "pin"; pin: "kennel" | "leash"; channelId: string; }
);

/** the minutes on the wheel */
export const WHEEL_MINUTES = [5, 10, 15, 30, 45, 60];

/** how many gags can pile up once punishments add layers */
export const MAX_STACK = 6;
export const PUNISHED_SLOW_SECONDS = 30;
export const PUNISHED_WORD_LIMIT = 8;
export const PUNISHED_BLOCKERS: Blocker[] = ["attachments", "gifs", "stickers", "links"];

export const SURPRISES = [
    "gag", "blindfold", "earmuffs", "voice", "mitts", "cuffs", "blinkers", "hood", "straitjacket", "lights",
    "sack", "armbinder", "deafen", "shackles", "hobble", "blindtype", "nameshuffle", "petspeak"
] as const;
export type SurpriseKind = typeof SURPRISES[number];
export interface Surprise { everyMs: number; durationMs: number; kinds: SurpriseKind[]; }
/** Penalty time can be worked off by typing a phrase, locally, where nobody else sees it. */
export interface Work { phrase: string; lines: number; rewardMs: number; }

export interface Lock {
    id: string;
    level: LockLevel;
    padlock: Padlock;
    gag: GagSetup;
    scope: Scope;
    /** channel or server IDs the lock never touches */
    excluded: string[];
    blockers: Blocker[];
    /** when not empty, sending is only possible in these channels */
    confinement: string[];
    rules: Rules;
    penalties: Penalties;
    peekAllowed: boolean;
    /** frozen with the lock, so editing the word lists is no way out */
    custom: CustomGag;
    vocabulary: string[];
    startedAt: number;
    /** wall clock deadline that releases no matter what */
    hardReleaseAt: number;
    /** active time left; null means only a keyholder (or the hard release) ends it */
    remainingMs: number | null;
    lastSeenAt: number;
    /** set when the plugin was switched off while locked */
    stoppedAt?: number;
    penaltyMs: number;
    /** "self" or the keyholder's user ID */
    startedBy: string;
    /** time each keyholder has added, for the per-person cap and cooldown */
    addedBy: Record<string, { ms: number; lastAt: number; }>;
    effects: Effect[];
    strikes: number;
    counts: Partial<Record<PenaltyKind, number>>;
    /** penalty time already worked off */
    workedMs: number;
    work: Work;
    /** 0 means the gag never shuffles */
    shuffleMs: number;
    lastShuffleAt: number;
    surprise: Surprise;
    lastSurpriseAt: number;
    lastMercyAt?: number;
    task?: Task;
    /** fixed when the lock starts: the wearer had switched the safeword off */
    noSafeword?: boolean;
    /** hide the channels you're confined away from */
    tunnel?: boolean;
    /** combination padlock: a hash, never the code itself */
    codeHash?: string;
    codeTries?: number;
    codeCooldownUntil?: number;
    /** quota padlock: messages still to send */
    quotaLeft?: number;
    /** ice padlock: how long it was at the start, to show how much has melted */
    totalMs?: number;
    lastRouletteAt?: number;
    /** stillness padlock: when a message last went out */
    lastSpokeAt?: number;
    /** messages sent while it ran, for the summary at the end */
    messages?: number;
    /** when each kind of offence last happened, for counting bursts once */
    lastOffence?: Partial<Record<PenaltyKind, number>>;
    /** the last strike, or the last one that faded */
    lastStrikeAt?: number;
    /** releasing early takes different keyholders: two, or as many as `keys` says */
    twoKeys?: boolean;
    keys?: number;
    /** the keys turned so far */
    turns?: { by: string; at: number; }[];
    /** the wearer isn't told how long is left */
    hiddenTimer?: boolean;
    overtime?: boolean;
    /** once the timer ends, typing this is what lets them out */
    releaseLine?: string;
}

export interface Permissions {
    gag: boolean;
    adjust: boolean;
    release: boolean;
    lock: boolean;
    helpless: boolean;
    punish: boolean;
    /** set forbidden words, endings and slow mode */
    rules: boolean;
    /** put restraints on and off at any time, with !restrain */
    restrain: boolean;
    /** set a pet name and a status others can see */
    rename: boolean;
    /** use toys on you */
    toys: boolean;
    /** change some of your settings with !config */
    settings: boolean;
}
export const DEFAULT_PERMISSIONS: Permissions = {
    gag: true, adjust: true, release: true, lock: false, helpless: false, punish: false, rules: false, restrain: false,
    rename: false, toys: false, settings: false
};
export const PERMISSION_NAMES = Object.keys(DEFAULT_PERMISSIONS) as (keyof Permissions)[];

export interface WearLog {
    gaggedMs: number;
    messages: number;
    penalties: number;
    history: { at: number; level: LockLevel; padlock: Padlock; durationMs: number; endedBy: string; }[];
    events: { at: number; text: string; }[];
}

/** A month of your own, in numbers. While it runs, penalties and gaggedMs are where the totals stood when it began. */
export interface MonthTally {
    key: string;
    messages: number;
    penalties: number;
    gaggedMs: number;
    /** messages per gag worn; a mystery gag counts only as that */
    gags: Record<string, number>;
    longestLockMs: number;
}

export interface GagState {
    version: 1;
    soft: SoftGag[];
    lock: Lock | null;
    restraints: Restraints;
    /** the blindfold that is on now: whose it is, what it says and how dark it has been */
    dark?: Dark;
    /** until when a keyholder lets you look */
    peekUntil?: number;
    /** wearing a gag in: which gags are on, since when, and the levels it has come to (negative: clearer) */
    gagSig?: string;
    gagSince?: number;
    wearSteps?: number;
    /** which day (or start) the gag of the day was last given for */
    gagDay?: string;
    /** IDs of locks that have ended, so a stale copy can never bring one back */
    released: string[];
    log: WearLog;
    /** the schedule window already acted on, so ungagging during it sticks */
    scheduleKey?: string;
    /** a code set beforehand that ends everything once, safeword on or off: only its hash is kept */
    emergency?: import("./emergency").Emergency;
    /** the wearer switched the safeword off; only possible while wearing nothing */
    safewordOff?: boolean;
    /** whether a steel collar stays through the safeword: yes unless set to false. Switched only while free */
    proofSteel?: boolean;
    /** the wearer lets their own commands take a keyholder's collar off. Off unless switched while free */
    collarUnlocked?: boolean;
    /** the collar being worn is one of those */
    collarProof?: boolean;
    /** a new period the collar's holder offered */
    renewal?: { ms: number; by: string; };
    /** the rules of a custom collar */
    collarRules?: CollarRules;
    /** the line each keyholder wants typed before their collar closes */
    vows?: Record<string, string>;
    pendingCollar?: PendingCollar;
    /** your own collar colour, which a holder's wins over. Yours to keep */
    ownColour?: string;
    /** gear colours a keyholder gave, over your own, which are yours to keep */
    gearColours?: Partial<Record<GearPiece, string>>;
    ownGear?: Partial<Record<GearPiece, string>>;
    accessories?: Accessory[];
    petType?: PetType;
    /** noise a keyholder chose for under the earmuffs */
    noise?: Noise;
    /** a keyholder's actions, one of which ends each message */
    actions?: string[];
    /** you chose those actions yourself, so they stay off gagged messages */
    ownActions?: boolean;
    /** a hidden rule, how often it has been broken, and whether it shows by now */
    mystery?: { rule: string; breaks: number; shown?: boolean; };
    /** the attention bar as it was last filled */
    meter?: { level: number; at: number; };
    keyRules?: KeyRules;
    /** rules that only apply in some places, at some hours or with one keyholder */
    condRules?: CondRule[];
    /** temporary effects that don't need a lock */
    timed?: Effect[];
    /** when gagged messages went out in the last hour */
    sent?: number[];
    /** extra messages a keyholder allowed beyond the ration */
    granted?: number;
    /** restraints in the order they went on, outermost last */
    worn?: Restraint[];
    /** who put each piece on, and the gag and the leash or kennel: "self" or a keyholder */
    putBy?: Partial<Record<Restraint | "gag" | "pin", string>>;
    layering?: boolean;
    predicament?: boolean;
    /** 1 to 3 */
    chokerLevel?: number;
    /** the server a spreader bar holds you in */
    anchor?: string;
    orders?: Order[];
    barkedAt?: number;
    /** when cool-down lips last silenced you */
    cooledAt?: number;
    /** messages allowed under "permission to speak" */
    allowed?: number;
    /** where an answer is owed, under "speak when spoken to" */
    spoken?: { channelId: string; left: number; };
    /** phrases a keyholder added to the phrasebook */
    phrases?: string[];
    /** messages waiting for review; kept only until approved, refused or stale */
    held?: { n: number; channelId: string; content: string; at: number; }[];
    heldCount?: number;
    /** channel changes in the last hour, and the channel the last one landed in */
    hops?: number[];
    shackledAt?: string;
    /** a steel collar carries rules of its own */
    collarLevel?: CollarLevel;
    /** drone lines the collar's holder wrote, used instead of the built-in ones */
    droneLines?: string[];
    /** what has to come first each day in the holder's DM, and the day it last did */
    greeting?: string;
    greetedOn?: string;
    /** the holder's last daily report, and the counts it started from */
    reportedAt?: number;
    reportBase?: { messages: number; penalties: number; };
    /** something that has to be said, in this chat, before the time is up */
    call?: Call;
    /** a keyholder's curfew hours, and when it stops by itself */
    keyCurfew?: { text: string; until: number; };
    /** restraints nobody takes off before this time */
    minimum?: Partial<Record<Restraint, number>>;
    /** one move out of the spreader bar's server is allowed */
    pass?: boolean;
    /** letters sent in the last hour, as [when, how many] */
    letters?: [at: number, count: number][];
    /** a keyholder's word swaps */
    swaps?: [from: string, to: string][];
    /** letter rules a keyholder made, for the gag that uses them */
    gagRules?: [from: string, to: string][];
    /** words gags leave readable */
    keep?: string[];
    /** a title each keyholder asks for in their own DM */
    myTitles?: Record<string, string>;
    /** titles to pick from each morning, and today's */
    titlePool?: string[];
    dayTitle?: { day: string; title: string; };
    pack?: SpeechPack;
    /** words an hour a keyholder lets them say clearly, and when they used them */
    clearWords?: { perHour: number; by: string; used?: [at: number, n: number][]; };
    /** the letter a banned-letter restraint takes */
    letter?: string;
    /** what a shrinking vocabulary takes from, and what it has taken */
    wordPool?: string[];
    lostWords?: string[];
    /** counting in a keyholder's DM, one number a message */
    counting?: { to: number; next: number; by: string; until: number; };
    /** a line still owed, typed in the panel */
    penance?: { line: string; total: number; left: number; by: string; until: number; };
    /** what a keyholder put on their wheel */
    wheel?: Punishment[];
    /** the daily draw: its cards, until when it runs and the day it last dealt */
    deck?: Punishment[];
    draw?: { until: number; drawnOn?: string; };
    /** what a day allows, and what of today is used */
    allowance?: { messages?: number; voiceMin?: number; screenMin?: number; until: number; };
    used?: { day: string; messages: number; voiceMs: number; screenMs: number; };
    /** time unmuted in calls in the last hour, as [when, how long] */
    talked?: [at: number, ms: number][];
    talkMinutes?: number;
    /** call volume under muffled ears, in percent */
    muffleLevel?: number;
    /** the call volume, voice mode and mic volume to give back */
    volumeBefore?: number;
    voiceModeBefore?: string;
    inputBefore?: number;
    /** soundboard sounds a soundboard voice may answer with, by name; none means any */
    sounds?: string[];
    /** covered pictures show until then */
    shownUntil?: number;
    cursor?: Cursor;
    /** the keyholder whose picture lies behind your chats */
    wallpaper?: string;
    /** pieces that only come off together */
    pairs?: [Restraint, Restraint][];
    /** gear waiting in a box, which goes on when it opens */
    box?: { at: number; restraints: Restraint[]; mystery?: "common" | "rare"; };
    /** what is worn from Saturday to Monday morning */
    weekend?: Restraint[];
    /** the hours after which only keyholders' DMs are open */
    bedtime?: string;
    /** where a pull holds you until you reply */
    stay?: { channelId: string; guildId?: string; until: number; };
    /** keyholders who are answered with a reaction instead of a message */
    quiet?: string[];
    /** full obedience rings so far, which finer collars are earned with. Kept for good */
    ringsFilled?: number;
    /** how long you've worn each holder's collar, and since when. Kept for good */
    collarDays?: Record<string, { ms: number; since: number; at: number; }>;
    /** your status says whose you are */
    owned?: boolean;
    /** stay gagged without a strike until then */
    dare?: { until: number; by: string; strikes: number; offMs?: number; };
    /** every so many strikes, everything at once */
    jar?: { every: number; count: number; };
    /** rudeness fills it; one unit drains per drainMs of quiet, and full brings a punishment */
    sass?: Sass;
    /** each rude strike adds this much to the collar */
    tax?: Tax;
    /** a hex that re-rolls one effect every few minutes */
    curse?: Curse;
    /** conduct strikes and the holder's ladder for them */
    conduct?: Conduct;
    /** a race against the clock to type a line */
    race?: Race;
    /** the offer of a dare, and the dares a holder wrote */
    dares?: { on: true; texts: string[]; by: string; };
    /** a dare taken to halve a punishment */
    wager?: Wager;
    /** the last roll of the dice, for one re-roll */
    lastChaos?: LastChaos;
    /** the day a re-roll was last used */
    rerollDay?: number;
    /** the last alerts sent to your phone, newest last */
    alertLog?: { at: number; text: string; }[];
    /** the day the morning summary last went to your phone */
    summaryDay?: number;
    /** your own notes, newest last: only ever shown to you */
    notes?: { at: number; text: string; }[];
    /** how you said you felt, 1 to 5, newest last */
    moods?: { at: number; n: number; }[];
    /** the last strike, and the day counting started, for the streak of days without one */
    strikeAt?: number;
    streakFrom?: number;
    /** where the week's report counts from, and the totals then */
    weekly?: { at: number; messages: number; penalties: number; gaggedMs: number; };
    /** the first-run guide: steps said to be done, or the whole thing put away */
    setup?: { gag?: boolean; permissions?: boolean; hidden?: boolean; };
    /** this month's counting, and what the one before came to */
    month?: MonthTally;
    lastMonth?: MonthTally;
    /** places left alone for a while: they come off the excluded list at their time */
    excludes?: { id: string; until: number; }[];
    /** a command to run later, or when something happens: set by a keyholder, run as them */
    queued?: Queued[];
    /** what the last keyholder to leave wrote for the next */
    handover?: { by: string; at: number; text: string; };
    /** a keyholder's riddle: solving it takes time off the lock. Never repeated in a reply */
    riddle?: { question: string; answer: string; ms: number; by: string; tries: number; };
    /** round 19: owners' tools, pet life, small games */
    life?: Life;
    /** round 27: effects a keyholder switches on, and what they remember. Goes with a release */
    fx?: Fx;
    /** those that belong to the collar and stay on with it */
    collarFx?: CollarFx;
    /** how often you use each of your commands, for your help's first page */
    usage?: Record<string, number>;
    /** the version whose "what's new" you were last shown */
    seenVersion?: string;
    /** a keyholder's care meters: food, water and play, as they stood at that time */
    care?: { food: number; water: number; play: number; at: number; by: string; };
    /** names offered on a naming day, waiting for your reaction on the message that offered them */
    naming?: { names: string[]; by: string; channelId: string; messageId?: string; };
    /** how often each trick was done */
    tricks?: Record<string, number>;
    nap?: { until: number; by: string; };
    statue?: { since: number; until: number; by: string; };
    /** what you logged as wearing today, newest last */
    ootd?: { at: number; text: string; }[];
    /** a sticker for each day without a strike, and the day being counted now */
    stickers?: { day: string; icon: string; }[];
    stickerDay?: string;
    /** a higher-or-lower game on offer: the number shown and what it moves the timer by */
    hilo?: { shown: number; ms: number; by: string; };
    /** a blind guess on offer; wasHidden remembers how the timer was shown before */
    guess?: { ms: number; by: string; wasHidden?: boolean; };
    /** each keyholder's own jingle, by their id */
    jingles?: Record<string, string>;
    /** what a keyholder put in your pet bed */
    bed?: string[];
    /** a captured hero: what is left of the escape tries */
    capture?: { since: number; until: number; by: string; tries: number; };
    /** the last collar anniversary said, with the collar it was for */
    anniversary?: { collar: string; days: number; at: number; };
    /** whether you may struggle, who allowed it, and when you last did */
    struggle?: { allowed: boolean; by?: string; at?: number; };
    /** your settings as they stand while sealed, so a looser one can be put back */
    sealed?: Record<string, boolean | number | string>;
    /** the colour a collar's holder gave it */
    collarColour?: string;
    /** when it went on, which is what limits how far it can be extended */
    collarStart?: number;
    /** what the holder engraved on its tag, and the look they chose */
    collarName?: string;
    collarStyle?: CollarStyle;
    /** 1 to 3: drawn tighter, and a choker of that level */
    collarTight?: number;
    collarMode?: CollarMode;
    /** after a start, only the holder's DM is open until written to */
    presentation?: boolean;
    presentDue?: boolean;
    bellTone?: BellTone;
    /** the chain rattles on each chat switch */
    rattle?: boolean;
    /** a ring that fills with time without a strike */
    obedience?: { goalMs: number; doneMs: number; offMs?: number; text?: string; by: string; };
    /** the keyholder whose collar you wear; only they take it off */
    collar?: string;
    /** the other of your pair, an owner too for as long as this collar is on */
    collarCo?: string;
    /** a third owner: the second slot beside the first co-owner, with the same perks */
    collarCo2?: string;
    /** when it falls off by itself */
    collarUntil?: number;
    petName?: string;
    statusText?: string;
    /** online, idle or do not disturb, as a keyholder keeps it */
    presence?: Presence;
    /** "About me" as a keyholder set it */
    bioText?: string;
    /** what to put back: nicknames by server and the custom status, presence and bio from before the plugin changed them */
    nickBefore?: Record<string, string>;
    statusBefore?: { value: unknown; };
    presenceBefore?: string;
    bioBefore?: string;
    /** the toys running now */
    toys?: RunningToy[];
    toyMeter?: ToyMeter;
    /** a click waiting for its line, where it has to be typed */
    click?: { by: string; channelId: string; until: number; };
    clickLine?: { text: string; by: string; };
    /** clicks answered in a row, and the best run so far */
    clickStreak?: { now: number; best: number; };
    /** short random toys during a lock */
    toySurprise?: ToySurprise;
    toyReward?: ToySetup;
    toyJar?: ToySetup;
    toyMarks?: ToyMark[];
    /** toys your keyholders made. Kept, like saved outfits */
    customToys?: CustomToy[];
}

/** A saved outfit: a gag and the pieces worn with it. */
export interface Outfit {
    layers: string[];
    intensity: number;
    restraints: Restraints;
    /** the keyholder who saved it; your own have none */
    by?: string;
}

/** A call for attention, a line to repeat, or a pull waiting for any answer. */
export interface Call { kind: "attention" | "repeat" | "pull" | "trick"; phrase: string; by: string; channelId: string; until: number; }

export const RACE_MIN_MS = 30_000;
/** a race: a piece goes on every everyMs until the wearer types the line */
export interface Race { line: string; everyMs: number; next: number; left: Restraint[]; by: string; }

/** strikes under a collar, with or without a lock: what each brings is the holder's ladder, and one fades per fadeMs of quiet */
export interface Conduct { strikes: number; lastAt: number; ladder: string; fadeMs: number; by: string; }
export const CONDUCT_MS = 10 * MINUTE;
export const CONDUCT_FADE_MS = 60 * MINUTE;
export const CONDUCT_FADE_MAX_MS = 7 * DAY;

/** the jar rudeness fills: full is a punishment or the dice */
/** A command a keyholder set up to run later: at a time, or once the strikes reach a number. It runs as them, with what they may do then. */
export interface Queued { id: string; by: string; line: string; at?: number; strikes?: number; }
export const QUEUE_LIMIT = 5;
export const QUEUE_MAX_MS = 24 * HOUR;

export interface Sass { fill: number; every: number; full: Punishment | "chaos"; drainMs: number; at: number; by: string; }
/** time added to the collar per rude strike, and what a day may add at most */
export interface Tax { ms: number; capMs?: number; by: string; day?: number; taken?: number; }
export interface Curse { until: number; next: number; by: string; }
/** a dare taken: until endsAt, the halved effect comes back at its full length unless it was reported done */
export interface Wager { text: string; endsAt: number; effect: Effect; ms: number; }
/** the effects of the last roll, still to be swapped by a re-roll */
export interface LastChaos { at: number; severity: number; by: string; effects: Effect[]; day?: number; }

export const SASS_DEFAULT_EVERY = 5;
export const SASS_DRAIN_MS = 60 * MINUTE;
export const SASS_FULL_MS = 10 * MINUTE;
export const CURSE_DEFAULT_MS = 30 * MINUTE;
export const REROLL_WINDOW_MS = 5 * MINUTE;
export const DARE_LIMIT = 10;

/** Everything that comes off with a collar. */
export const noCollar = () => ({
    conduct: undefined,
    sass: undefined,
    tax: undefined,
    dares: undefined,
    collar: undefined,
    collarCo: undefined,
    collarCo2: undefined,
    collarUntil: undefined,
    collarLevel: undefined,
    droneLines: undefined,
    greeting: undefined,
    greetedOn: undefined,
    reportedAt: undefined,
    reportBase: undefined,
    collarColour: undefined,
    collarStart: undefined,
    collarName: undefined,
    collarStyle: undefined,
    collarTight: undefined,
    collarMode: undefined,
    presentation: undefined,
    presentDue: undefined,
    bellTone: undefined,
    rattle: undefined,
    obedience: undefined,
    owned: undefined,
    collarProof: undefined,
    renewal: undefined,
    collarRules: undefined,
    collarFx: undefined
});

/** The collar and its things as they are, so a lock ending can leave them on. */
export const collarOf = (state: GagState) =>
    Object.fromEntries(Object.keys(noCollar()).map(key => [key, state[key as keyof GagState]])) as Partial<GagState>;

/** Everything about toys that stops or goes. Toys of your keyholders' making are kept. */
export const noToys = () => ({
    toys: undefined,
    toyMeter: undefined,
    click: undefined,
    clickLine: undefined,
    clickStreak: undefined,
    toySurprise: undefined,
    toyReward: undefined,
    toyJar: undefined,
    toyMarks: undefined
});

/** Everything a release takes off. */
export const unbound = () => ({
    ...noToys(),
    fx: undefined,
    // nothing a keyholder set up to run later survives a release
    queued: undefined,
    riddle: undefined,
    clearWords: undefined,
    // what a keyholder set going goes with a release; your tricks, outfits and stickers stay
    care: undefined,
    naming: undefined,
    nap: undefined,
    statue: undefined,
    hilo: undefined,
    guess: undefined,
    bed: undefined,
    capture: undefined,
    curse: undefined,
    race: undefined,
    wager: undefined,
    lastChaos: undefined,
    rerollDay: undefined,
    restraints: noRestraints(),
    dark: undefined,
    peekUntil: undefined,
    keyRules: undefined,
    condRules: undefined,
    timed: [] as Effect[],
    granted: 0,
    worn: [] as Restraint[],
    layering: false,
    predicament: false,
    chokerLevel: undefined,
    anchor: undefined,
    orders: [] as Order[],
    allowed: 0,
    spoken: undefined,
    phrases: [] as string[],
    held: [] as NonNullable<GagState["held"]>,
    hops: [] as number[],
    shackledAt: undefined,
    swaps: [] as NonNullable<GagState["swaps"]>,
    // what to put back is not listed here: it has to survive the release that triggers putting it back
    ...noCollar(),
    call: undefined,
    keyCurfew: undefined,
    minimum: undefined,
    pass: undefined,
    gagRules: undefined,
    vows: undefined,
    pendingCollar: undefined,
    gearColours: undefined,
    accessories: undefined,
    petType: undefined,
    noise: undefined,
    actions: undefined,
    ownActions: undefined,
    mystery: undefined,
    meter: undefined,
    keep: undefined,
    myTitles: undefined,
    titlePool: undefined,
    dayTitle: undefined,
    pack: undefined,
    sounds: undefined,
    shownUntil: undefined,
    cursor: undefined,
    wallpaper: undefined,
    pairs: undefined,
    box: undefined,
    weekend: undefined,
    bedtime: undefined,
    stay: undefined,
    quiet: undefined,
    dare: undefined,
    jar: undefined,
    struggle: undefined,
    sealed: undefined,
    letter: undefined,
    wordPool: undefined,
    lostWords: undefined,
    counting: undefined,
    penance: undefined,
    wheel: undefined,
    deck: undefined,
    draw: undefined,
    allowance: undefined,
    used: undefined,
    talked: undefined,
    talkMinutes: undefined,
    muffleLevel: undefined,
    petName: undefined,
    statusText: undefined,
    presence: undefined,
    bioText: undefined
});

export interface CustomGag {
    swaps: [string, string][];
    fillers: string[];
}

export function noRestraints(): Restraints {
    return Object.fromEntries(RESTRAINTS.map(r => [r, false])) as Restraints;
}

export function emptyState(): GagState {
    return {
        version: 1,
        soft: [],
        lock: null,
        restraints: noRestraints(),
        released: [],
        log: { gaggedMs: 0, messages: 0, penalties: 0, history: [], events: [] }
    };
}
