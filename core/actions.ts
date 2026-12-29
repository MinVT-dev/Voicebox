/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { AddonTest, Intent, intentEnabled, intentPermission } from "./addons";
import { alertsCard } from "./alerts";
import {
    addOrder, allowSpeech, anythingOn, changeRestraints, dropTimed, endCorner, isWrapping, loosens, mummify, pin, setChoker,
    setRestraint, startCorner, startKneeling, tighten
} from "./binding";
import { Command, CommandName, parseCommand } from "./commands";
import { addOutfit, careLines, die, guessShare, hiloResult, isPose, mineCard, newCare, outfitCard, passportCard, plainLine, plaqueCard, topUp } from "./companion";
import { condLine, withRule } from "./condRules";
import { chaos as rollDice,goodMark, reportDare, reroll, rude as rudeStrike, startCurse, strike, takeDare } from "./conduct";
import { blindfolded, blindfoldEnds, claimDark, DARK_KEPT, isBlindfoldEffect, keptDark, lighterThanHeavy } from "./dark";
import { armsBound, effectiveRestraints, holderOnlyCollar, holdsCollar, pairedOwner, parseSchedule, pinnedTo, randomGags, tightenGag, worksBound,wornGag } from "./events";
import { BED, CAPTURE_PIECES, dashCard, ESCAPE_CHANCE, ESCAPE_TRIES, isCaptured } from "./extras";
import { plural } from "./format";
import { FX_COMMANDS, isFxCommand, pathLeft } from "./fx";
import { banLast, fxAct, fxAdds, struck as countKind } from "./fxAct";
import { GAG_IDS, getGag, resolveLayers } from "./gags";
import { collarSummary, commandHelp, contractCard, ContractTerms, EVERY_PERMISSION, keyholderHelp, logCard, menuCard, menuFor, oneLine, ownershipCard, profileSummary, rulesCard, statusCard, todayCard } from "./help";
import { castVote, isLife, lifeAct, logOwner, noteTally, pinLine } from "./life";
import {
    activeGag, adjustTime, casualGags, cornered, countCollar, createLock, describeState, hashCode, LockRequest, proofHolds,
    putSoftGag, releaseEverything, releaseLock, safewordWorks, sharedAdd, softGagFor
} from "./lock";
import { petAccessoriesFor } from "./looks";
import { pastYourGag, wordsHeld } from "./pastGag";
import { addPenalty, forgive, land, parseLadder, PUNISHMENT_LABELS, startCount, startLines } from "./penalties";
import { fed, meterLevel, newMystery, PET_KINDS } from "./pets";
import { inspectCard, roulette, startRace } from "./play";
import { TestResult } from "./profile";
import { clearQueued, describeQueued, enqueue, nextAt } from "./queue";
import { sceneLine } from "./scenes";
import { plainPhrase } from "./speech";
import { cleanNickname, monthCard, strikesOf } from "./stats";
import { formatDuration } from "./text";
import { customToy, describeToys, handedBy, isRunningToy, knownToy, startToy, stopAllToys, stopToys, toyLabel } from "./toys";
import {
    BellTone, CALL_MAX_MS, CALL_MS, CLICK_MS, CODE_COOLDOWN_MS, CODE_TRIES, COLLAR_DEFAULT_MS, CollarLevel, COND_LIMIT, CondRule,
    CONDUCT_FADE_MS, CORNER_MAX_MS, CURSE_DEFAULT_MS, CURSE_MAX_MS, CUSTOM_TOY_LIMIT, DARE_LIMIT, DarkSound, DarkTimer, EARNED_STYLES, Effect, GagSetup, GagState, HARD_MAX_MS, HEEL_MAX_MS, KENNEL_MAX_MS,
    KNEEL_MAX_MS, LEASH_MS, LockLevel, LONGEST_MS, MINUTE, MUFFLE_DEFAULT, noCollar, NOISE_NAMES, noRestraints, ORDER_LIMIT, Outfit, Padlock,
    PAIR_LIMIT, Permissions, Place, PROGRAM_LIMIT, QUEUE_MAX_MS, RENEW_MS, Restraint, RESTRAINT_NAMES, RESTRAINTS, RUNNING_TOYS, SASS_DRAIN_MS, SHOW_MAX_MS,
    SHOW_MS, SPEAK_MAX_MS, STRUGGLE_GAP_MS, STRUGGLE_ODDS, SURPRISE_MIN_MS, SWAP_LIMIT, TALK_DEFAULT_MIN, TORCH_DEFAULT_SIZE, TOTAL_OUTFIT,
TOY_LIMIT, TWO_KEYS_MS, VOW_MS, WHEEL_MINUTES, WHEEL_PUNISH_MS
} from "./types";
import { whatsNewCard } from "./whatsnew";

/** a look from under the blindfold lasts this long when no time is given */
const PEEK_MS = 10_000;
/** the toy an approved task earns runs this long */
const REWARD_TOY_MS = 2 * MINUTE;

export type Actor =
    /** typed: a "!" command of the wearer's own, which may do more than their buttons and slash commands */
    | { kind: "self"; typed?: boolean; id?: string; }
    | { kind: "keyholder"; id: string; perms: Permissions; };

/** what only means something sent by somebody else */
/** a mystery box: how often it is rare, and what each kind can hold */
const RARE_ODDS = 0.15;
const COMMON_PIECES: Restraint[] = ["mitts", "earmuffs", "blinkers", "meek", "bell"];
const RARE_PIECES: Restraint[] = ["hood", "straitjacket", "spreader", "sealed", "armbinder"];
const RIDDLE_TRIES = 5;

const NOT_FOR_YOURSELF = new Set<CommandName>([
    // being rude is something your keyholders see in you, and strikes and good marks are theirs to give; a race is theirs to set
    "rude", "strike", "good", "race", "agree", "at", "when", "handover", "riddle",
    "quiet", "tug", "ok", "deny", "approve", "reject", "pet", "scold", "count", "attention", "repeat", "greeting", "mytitle", "present",
    "mycolour",
    // a click's line goes out as typed, so it is never one of your own choosing
    "clickline",
    // a look out from under a blindfold, what its timer claims, its torch and its sound are for whoever holds you
    "peek", "darktimer", "torch", "darksound",
    // care, names, tricks, games and jingles are your keyholders' to give you
    "care", "feed", "water", "play", "naming", "trick", "hilo", "guessgame", "mine", "jingle", "bed", "dash", "capture", "coowner"
]);

/** what !deprive puts on together */
const SENSORY: Restraint[] = ["blindfold", "earmuffs", "voice"];
const SENSORY_NAMES = "Blindfold, earmuffs and voice gag";
const isSensory = (effect: Effect) => effect.type === "restraint" && SENSORY.includes(effect.restraint);

/** whether a steel collar going on now stays through the safeword; one of your own never does */
const proofFor = (state: GagState, level: CollarLevel | undefined, own?: boolean) =>
    level === "steel" ? !own && state.proofSteel !== false : undefined;

/**
 * Whether a change takes a keyholder's collar off, shortens it or opens a way to either. The wearer's own commands
 * never do that unless they switched the collar's lock off while free; a safeword-proof one stays regardless.
 */
function opensCollar(before: GagState, after: GagState, me: string): boolean {
    if (!before.collar || before.collar === me || (before.collarUnlocked && !proofHolds(before))) return false;
    return after.collar !== before.collar || (before.collarLevel === "steel" && after.collarLevel !== "steel")
        || (after.collarUntil ?? 0) < (before.collarUntil ?? 0) || (after.renewal !== before.renewal && after.renewal?.by === me);
}

/** a collar put on, with its time never past the wearer's limit */
function putCollar(state: GagState, by: string, level: CollarLevel | undefined, ms: number | undefined, now: number, capMs: number, own?: boolean, co?: string): GagState {
    const reportBase = { messages: state.log.messages, penalties: state.log.penalties };
    const collarProof = proofFor(state, level, own);
    return {
        ...state, collar: by, collarCo: co, collarUntil: now + Math.min(capMs, ms ?? capMs), collarStart: now, collarLevel: level ?? "leather", collarProof,
        // a collar of your own reports to nobody
        reportedAt: own ? undefined : now, reportBase, pendingCollar: undefined
    };
}

/** The offered collar closes: its vow was typed. */
export function closeCollar(state: GagState, now: number, capMs: number): GagState {
    const offer = state.pendingCollar;
    return offer ? putCollar(state, offer.by, offer.level, offer.ms, now, Math.min(LONGEST_MS, capMs), offer.own, offer.co) : state;
}

/** Everything a command needs from the settings, so this file never reads them itself. */
export interface CommandConfig {
    defaultGag: string;
    intensity: number;
    helplessDefaultMs: number;
    sharedCooldownMs: number;
    sharedCapMs: number;
    creepMs?: number;
    /** how long the wearer lets a collar last, at most */
    collarMaxMs?: number;
    /** the wearer's own vow, asked for when the holder wrote none */
    vow?: string;
    /** the wearer's typed commands work on themselves, gagged or collared */
    ownCommands?: boolean;
    /** under any collar, only its holder may loosen or unlock */
    holderOnly?: boolean;
    /** the two keyholders who own a collar together when either puts it on */
    collarPair?: string;
    /** the saved outfits, by name */
    presets?: Record<string, Outfit>;
    /** the macros of whoever is sending the command */
    macros?: Record<string, string[]>;
    /** what the wearer allowed keyholders to ask of their addons, like "ntfy.ping, toy" */
    addonIntents?: string;
    /** your favourite treat, for the pet passport, and how many hours a full care bar of food lasts */
    petTreat?: string;
    careDrainHours?: number;
    /** the wearer lets their mood average show in the status */
    shareMood?: boolean;
    /** your looks on cards: a title line, the pet name, extra lines from addons, and short cards in servers */
    cardTitle?: string;
    petNameCards?: boolean;
    cardExtra?: string[];
    shortInServers?: boolean;
    /** the test scores you share on !profile; none when you don't */
    profileTests?: TestResult[];
    /** your side of the collar contract, from your settings */
    contract?: ContractTerms;
    /** which accessories each pet wears, like "kitten=ears,bell" */
    petAccessories?: string;
    /** the wearer's keyholders, for copying a macro to one of them */
    holders?: string[];
    /** which commands need a second keyholder to agree, like "release, unlock" */
    twoPerson?: string;
    /** the lock settings the wearer chose in advance */
    lockDefaults(level: LockLevel): Omit<LockRequest, "level" | "padlock" | "durationMs" | "gag" | "startedBy">;
}

export interface CommandContext {
    state: GagState;
    command: Command;
    actor: Actor;
    place: Place;
    now: number;
    config: CommandConfig;
    newId(): string;
    rng(): number;
    /** a picture that came with the command */
    picture?: string;
    /** the wearer, working on themselves with their own command */
    own?: boolean;
}

/** how many macros one keyholder may keep */
const MACRO_LIMIT = 20;
/** only pictures kept by Discord itself are ever fetched */
const DISCORD_PICTURE = /^https:\/\/(?:cdn\.discordapp\.com|media\.discordapp\.net)\/attachments\//;

export interface Outcome {
    state: GagState;
    reply: string;
    refused?: boolean;
    /** the wearer asked for a lock and has to confirm it first */
    confirm?: { level: LockLevel; durationMs?: number; styles: string[]; intensity?: number; padlock?: Padlock; restraints?: Restraint[]; };
    /** the wearer tried to get out of a lock */
    escapeAttempt?: boolean;
    /** the wearer reported a task as done; the keyholder who set it should hear */
    taskDone?: string;
    /** the wearer asked to be sent to the corner and has to confirm it first */
    confirmCorner?: number;
    /** words shown on your own screen only, never posted: a riddle's question */
    private?: string;
    /** the gag wheel spun: what was on it and where it stopped, for the animation on your screen */
    wheel?: { options: string[]; picked: string; };
    /** shake the wearer's screen */
    zap?: boolean;
    /** a picture to fetch and put behind the chats */
    wallpaper?: string;
    /** an outfit to save under a name */
    preset?: [name: string, outfit: Outfit];
    /** the sender's macros as they should now be saved */
    macros?: Record<string, string[]>;
    /** a macro's commands, to be run one after another as the sender */
    run?: Command[];
    /** the command a menu number turned into, so it is told and answered like that one */
    as?: CommandName;
    /** the colour the sender wants their messages edged in; null drops it */
    myColour?: string | null;
    /** jump the wearer's client to this channel */
    tug?: { channelId: string; guildId?: string; };
    /** post the control board where the command was sent */
    board?: boolean;
    /** a speech review decision */
    review?: { n: number; ok: boolean; };
    /** hide the command message on this screen */
    hide?: boolean;
    /** praise or a telling off to show the wearer */
    praise?: "pet" | "scold";
    /** words for the wearer's own screen only: never posted, since a keyholder chose them */
    notice?: string;
    /** the piece a struggle failed to get off, for its shake on screen */
    struggled?: Restraint;
    /** something an addon is to do, or a dry run of one: it happens outside, and its answer is for the wearer's screen */
    addon?: Intent | AddonTest;
    /** a macro to copy over to another keyholder's own */
    macroCopy?: { to: string; name: string; lines: string[]; };
}

const RESTRAINT_COMMANDS: Record<string, Restraint> = { blindfold: "blindfold", mute: "voice" };
/** Discord shows this as a countdown that keeps running for whoever reads it */
const chatTime = (at: number) => `<t:${Math.round(at / 1000)}:R>`;

const RULE_KEYS = ["ending", "opening", "slowSeconds", "wordLimit", "ration", "letters", "title", "emoji", "signoff"] as const;

function rulesEased(before: GagState, after: GagState): boolean {
    const a = before.keyRules, b = after.keyRules;
    if (before.keyCurfew && !after.keyCurfew) return true;
    if (!a) return false;
    return !b || a.forbidden.some(word => !b.forbidden.includes(word)) || RULE_KEYS.some(key => a[key] !== undefined && b[key] === undefined)
        || (a.protocol ?? []).some(rule => !b.protocol?.includes(rule));
}

/** Whether a change lets the wearer off in any way: unlocked, less time, something eased or taken off. */
function eases(before: GagState, after: GagState): boolean {
    const a = before.lock, b = after.lock;
    if (a) {
        if (!b || b.id !== a.id) return true;
        if ((b.remainingMs ?? Infinity) < (a.remainingMs ?? Infinity) || b.strikes < a.strikes || b.effects.length < a.effects.length) return true;
        if (b.gag.intensity < a.gag.intensity || (b.gag.slack ?? 0) > (a.gag.slack ?? 0) || a.gag.layers.some(layer => !b.gag.layers.includes(layer))) return true;
        // turning a key starts a release
        if (b.turns?.some(turn => !a.turns?.some(old => old.by === turn.by && old.at === turn.at))) return true;
        if (a.releaseLine && !b.releaseLine) return true;
    }
    // the words in front of their eyes, and a holder's say over the blindfold, are not for others to replace
    const was = before.dark, is = after.dark;
    if (was && is && ((was.line && is.line !== was.line) || (holdsCollar(before, was.by) && is.by !== was.by))) return true;
    const timed = after.timed ?? [];
    // something temporary may be replaced by a longer one, never dropped or cut short
    const cut = (before.timed ?? []).some(e => e.type !== "speak" && !timed.some(o => o.type === e.type && o.until >= e.until
        && (e.type !== "restraint" || (o.type === "restraint" && o.restraint === e.restraint))));
    return cut || loosens(before, after) || rulesEased(before, after) || (!!after.pass && !before.pass)
        || (after.clearWords?.perHour ?? 0) > (before.clearWords?.perHour ?? 0);
}

type Check = (state: GagState, command: Command, now: number) => boolean;

const always: Check = () => true;
const running = (state: GagState, now: number, match: (effect: Effect) => boolean) =>
    (state.timed ?? []).some(effect => effect.until > now && match(effect));
const unpinned: Check = (state, _, now) => !running(state, now, e => e.type === "pin");

/** a number rule may be set, or made stricter: slow mode by raising it, the limits by lowering them */
const stricter = (key: "slowSeconds" | "wordLimit" | "ration" | "letters", higher = false): Check => (state, { value }) => {
    const old = state.keyRules?.[key];
    return value !== undefined && (old === undefined || (higher ? value >= old : value <= old));
};

/**
 * Under a holder-only collar, what the other keyholders may still do, and when. Anything not listed is
 * the holder's alone, so a new command stays shut until it is shown to only ever add something.
 */
const ADD_ONLY: Partial<Record<CommandName, Check>> = {
    ...Object.fromEntries(FX_COMMANDS.map(name => [name, ((state, { fx }, now) => fxAdds(state, name, fx ?? {}, now)) as Check])),
    zap: always, status: always, rules: always, emoji: state => !state.keyRules?.emoji, signoff: state => !state.keyRules?.signoff,
    help: always, log: always, month: always, board: always, tug: always, pet: always, scold: always, today: always, menu: always,
    // these only ever hold them longer or harder
    extend: always, hidetimer: (_, { toggle }) => toggle !== false, overtime: (_, { toggle }) => toggle !== false,
    // looks and vows take nothing off; a colour is only given where there isn't one yet
    vow: always, mycolour: always, wear: (_, { toggle }) => toggle !== false,
    gearcolour: (state, { gear, toggle }) => toggle !== false && !state.gearColours?.[gear!],
    noise: (state, { toggle }) => toggle !== false && !state.noise,
    actions: (state, { toggle }) => toggle !== false && !state.actions,
    mystery: (_, { toggle }) => toggle !== false,
    pettype: (state, { toggle }) => toggle !== false && !state.petType,
    meter: (state, { toggle }) => toggle !== false && !state.meter,
    releaseline: (state, { toggle }) => toggle !== false && !state.lock?.releaseLine,
    card: always, owned: (_, { toggle }) => toggle === true,
    // time off a lock is loosening; a dare without it only asks more of them
    dare: (state, { toggle, durationMaxMs }) => toggle !== false && !state.dare && durationMaxMs === undefined,
    jar: (state, { toggle, action }) => toggle !== false && !action && !state.jar,
    // taking struggling away only holds them harder
    struggle: (_, { toggle }) => toggle === false,
    // each of a macro's commands is judged by itself as it runs; quiet only changes how they're answered
    macro: always, quiet: always,
    // a wheel only puts a gag on, a box only adds, and the cards only show
    gagwheel: always, mysterybox: (state, { toggle }) => toggle !== false && !state.box, profile: always, contract: always, whatsnew: always,
    // care and cards take nothing off; the two games can, so they are left to the holder
    feed: always, water: always, play: always, passport: always, plaque: always, mine: always, jingle: always,
    care: (state, { toggle }) => toggle !== false && !state.care,
    naming: (state, { toggle }) => toggle !== false && !state.naming,
    trick: state => !state.call,
    nap: (state, { toggle }) => toggle !== false && !state.nap,
    // a bed and a card take nothing off; a capture only adds
    bed: always, dash: always, capture: (state, { toggle }) => toggle !== false && !state.capture,
    statue: (state, { toggle }) => toggle !== false && !state.statue,
    ootd: (_, { text }) => text === undefined,
    // toys only add; stopping reaches your own, and what somebody else set up is checked as the command runs
    toy: (_, { toggle }) => toggle !== false, maketoy: always,
    teasemeter: (_, { toggle }) => toggle !== false, clickline: (_, { toggle }) => toggle !== false,
    // a rude strike, a roll of the dice and a curse only ever ask more of them; ending a curse is for its setter
    rude: always, strike: always, onlyif: (_, { action }) => action !== "clear", roulette: always, race: (state, { toggle }) => toggle !== false && !state.race, chaos: always, curse: (state, { toggle }) => toggle !== false && !state.curse,
    // of the outfits only total lockdown purely adds; a saved one may leave things off
    outfit: (_, { text }) => text?.toLowerCase() === "total",
    pair: (_, { toggle }) => toggle !== false,
    box: (state, { toggle }) => toggle !== false && !state.box,
    weekend: (state, { toggle }) => toggle !== false && !state.weekend,
    bedtime: (state, { toggle }) => toggle !== false && !state.bedtime,
    // a first list of sounds narrows what may be played; a pointer is only dressing up
    sounds: (state, { toggle }) => toggle !== false && !state.sounds, cursor: (_, { toggle }) => toggle !== false,
    gag: always, tighten: always, punish: always, addtime: always, roll: always, deny: always, reject: always,
    restrain: always, blindfold: always, mute: always, choker: always, layering: always, predicament: always,
    // a set only adds; taking it off is the holder's
    deprive: (_, { toggle }) => toggle !== false,
    corner: always, forbid: always, protocol: always,
    order: state => (state.orders?.length ?? 0) < ORDER_LIMIT,
    kneel: (state, _, now) => !running(state, now, e => e.type === "kneel"),
    kennel: unpinned,
    leash: unpinned,
    mummify: (state, _, now) => !running(state, now, isWrapping),
    task: state => !state.lock?.task,
    shuffle: state => !state.lock?.shuffleMs,
    repeat: state => !state.call,
    curfew: (state, _, now) => !state.keyCurfew || now >= state.keyCurfew.until,
    slow: stricter("slowSeconds", true),
    wordlimit: stricter("wordLimit"),
    ration: stricter("ration"),
    letters: stricter("letters"),
    ending: state => !state.keyRules?.ending,
    opening: state => !state.keyRules?.opening,
    title: state => !state.keyRules?.title,
    swap: (state, { text }) => {
        const from = text?.split("=")[0].trim().toLowerCase();
        return !!from && !state.swaps?.some(([word]) => word.toLowerCase() === from);
    },
    petname: state => !state.petName,
    statustext: state => !state.statusText,
    presence: state => !state.presence,
    bio: state => !state.bioText,
    letter: state => !state.letter,
    words: state => !state.wordPool,
    count: (state, { toggle }) => toggle !== false && !state.counting,
    lines: (state, { toggle }) => toggle !== false && !state.penance,
    // drawing from it only adds; filling it is for whoever finds it empty
    wheel: (state, { toggle, punishments }) => toggle !== false && !(punishments && state.wheel),
    deck: state => !state.deck,
    draw: (state, { toggle }) => toggle === true && !state.draw,
    talk: (state, { value }) => value! <= (state.talkMinutes ?? TALK_DEFAULT_MIN),
    volume: (state, { value }) => value! <= (state.muffleLevel ?? MUFFLE_DEFAULT),
    allowance: (state, { toggle, kind, value }) => {
        if (toggle === false) return false;
        const old = state.allowance?.[BUDGET_FIELDS[kind!]];
        return old === undefined || value! <= old;
    }
};

const BUDGET_FIELDS = { messages: "messages", voice: "voiceMin", screen: "screenMin" } as const;

export function executeCommand(ctx: CommandContext): Outcome {
    const outcome = judge(ctx);
    // a keyholder's blindfold is theirs to take off, however your own request comes in; a struggle is one they allowed
    return ctx.actor.kind === "self" && ctx.command.name !== "struggle" && !outcome.refused && keptDark(ctx.state, outcome.state, ctx.now)
        ? { state: ctx.state, reply: DARK_KEPT, refused: true }
        : outcome;
}

/** Whether the sender may do this to somebody in this state, and what comes of it. */
function judge(ctx: CommandContext): Outcome {
    const { state, command, actor, config, now } = ctx;
    if (actor.kind === "self" && actor.typed && armsBound(state, now) && !worksBound(command.name, command.action))
        return { state, reply: "Your arms are bound: only !safeword, !help, !status, !revoke and !keyholder remove work.", refused: true };
    const holder = state.collar;
    // under a steel collar, or when the wearer asks for it, everybody but the holder can only add
    if (!holder || actor.kind !== "keyholder" || holdsCollar(state, actor.id) || !holderOnlyCollar(state, config.holderOnly)) return perform(ctx);
    // a lock under two or three keys is for all of them: every keyholder who may release still has a key.
    // Their keys open the lock and nothing else: what's on them stays for the holder to take off
    if (state.lock?.twoKeys && (command.name === "unlock" || command.name === "ungag")) {
        const outcome = perform({ ...ctx, command: { ...command, name: "unlock" } });
        const { lock, released, log } = outcome.state;
        return lock ? outcome : { ...outcome, state: { ...state, lock, released, log } };
    }

    const refusal: Outcome = { state, reply: `Only <@${holder}> may loosen or unlock them while their collar is on.`, refused: true };
    if (!ADD_ONLY[command.name]?.(state, command, now)) return refusal;
    const outcome = perform(ctx);
    return eases(state, outcome.state) ? refusal : outcome;
}

/** Carries a command out, and notes whose a blindfold is that it put on. */
function perform(ctx: CommandContext): Outcome {
    const outcome = act(ctx);
    if (outcome.refused) return outcome;
    const { state, command, actor, now } = ctx;
    const worded = command.name === "blindfold" || command.name === "deprive";
    const asked = command.toggle !== false && (worded || (command.name === "restrain" && !!command.restraints?.includes("blindfold")));
    const by = actor.kind === "keyholder" && !ctx.own ? actor.id : "self";
    const next = claimDark(state, outcome.state, by, now, asked, worded ? command.text : undefined);
    const result = next === outcome.state ? outcome : { ...outcome, state: next };
    // what a keyholder added, took off and marked, counted for the owners' week
    return by !== "self" && !result.refused ? { ...result, state: noteTally(state, result.state, command.name, by, now) } : result;
}

function act(ctx: CommandContext): Outcome {
    const { state, command, actor, place, now, config } = ctx;
    const { name, durationMs, styles } = command;
    const { lock } = state;

    const done = (next: GagState, reply: string): Outcome => ({ state: next, reply });
    const refuse = (reply: string): Outcome => ({ state, reply, refused: true });

    const looks = { title: config.cardTitle, petName: config.petNameCards, extra: config.cardExtra, careHours: config.careDrainHours };
    if (name === "status") {
        const base = config.lockDefaults("strict").rules;
        // in a server it is short when you want it so; asked for by name, it is what was asked
        const style = command.action === "short" || (!command.action && config.shortInServers && place.guildId) ? "short" : "full";
        return done(state, command.short ? oneLine(state, place, now) : statusCard(state, place, now, base, style, !!config.shareMood, looks) + pinLine(state) + sceneLine(state, now));
    }
    if (name === "rules") return done(state, rulesCard(state, now, config.lockDefaults("strict").rules, looks));
    if (name === "contract") return done(state, contractCard(state, now, config.contract, looks));
    // test scores are your own words, so they stay home while anything holds your words
    if (name === "profile") return done(state, profileSummary(state, now, wordsHeld(state, now) ? [] : config.profileTests ?? [], looks));
    if (name === "whatsnew") return done(state, whatsNewCard(command.action === "all"));
    if (name === "month") return done(state, monthCard(state, now, command.action === "last"));
    const shownName = looks.petName && state.petName ? cleanNickname(state.petName) : "";
    if (name === "passport") return done(state, passportCard(state, shownName, plainLine(config.petTreat ?? "")));
    if (name === "plaque") return done(state, plaqueCard(state, now, effectiveRestraints(state, now), shownName));
    if (name === "care" && command.toggle === undefined)
        return state.care ? done(state, ["**Care**", ...careLines(state.care, now, config.careDrainHours).map(line => `- ${line}`)].join("\n")) : refuse("There are no care meters.");
    // your outfit log is your own words, so it stays home while anything holds them
    if (name === "ootd" && command.text === undefined)
        return wordsHeld(state, now) ? refuse("The outfit log stays home while anything holds their words.") : done(state, outfitCard(state));
    // your own "!help" is answered where it was typed, since other bots use that word
    if (name === "help") return done(state, actor.kind === "keyholder" ? command.about ? commandHelp(command.about) : keyholderHelp(actor.perms, command.topic) : "");
    if (name === "today") return done(state, todayCard(state, now, looks));
    if (name === "inspect") return done(state, inspectCard(state, now));
    if (name === "dash" && actor.kind !== "keyholder") return refuse("!dash is something your keyholders send you.");
    if (name === "menu" || name === "dash") {
        const items = menuFor(actor.kind === "keyholder" ? actor.perms : undefined);
        if (name === "dash") {
            const care = state.care ? careLines(state.care, now, config.careDrainHours) : [];
            return done(state, dashCard(state, oneLine(state, place, now), care, strikesOf(state), menuCard(items)));
        }
        if (command.value === undefined) return done(state, menuCard(items));
        const chosen = parseCommand(items[command.value - 1] ?? "");
        // run like anything else they send, so it is judged by itself
        return chosen?.ok ? { ...done(state, ""), run: [chosen.command] } : refuse("There's no such number on the menu.");
    }

    const newLock = (level: LockLevel, startedBy: string, padlock: LockRequest["padlock"]) => {
        const wearing = activeGag(state, place, now)?.gag;
        const gag = styles.length || !wearing
            ? { ...resolveLayers(styles, config.defaultGag, ctx.rng), intensity: config.intensity }
            : { layers: wearing.layers, intensity: wearing.intensity, hidden: wearing.hidden };
        // a dice lock rolls somewhere between its two times
        const high = command.durationMaxMs;
        const length = padlock === "dice" && durationMs && high
            ? Math.round((Math.min(durationMs, high) + ctx.rng() * Math.abs(high - durationMs)) / MINUTE) * MINUTE
            : durationMs;
        return createLock({
            ...config.lockDefaults(level), level, padlock, durationMs: length, gag, startedBy,
            code: command.digits, quota: command.value
        }, now, ctx.newId());
    };

    const intensityStep = () => (command.amount ?? 1) * (name === "tighten" ? 1 : -1);

    const retune = (): Outcome => {
        const soft = softGagFor(state.soft, place, now);
        // under a predicament, loosening the gag puts something else on
        const price = (next: GagState) => name === "loosen" && next.predicament ? tighten(next, "mitts", now) : next;
        if (!lock && !soft) return refuse("Not gagged here.");
        // a level is a level of what they really have on: loosening gives slack, which tightening takes up first
        const adjust = <G extends GagSetup>(gag: G): G => {
            const step = intensityStep();
            const slack = gag.slack ?? 0;
            if (step < 0) {
                const now_ = wornGag(state, gag, !!lock, now).intensity;
                return { ...gag, slack: slack + Math.min(-step, now_ - 1) };
            }
            return tightenGag(gag, step);
        };
        const say = (next: GagState, gag: GagSetup) => done(price(next), `Intensity is now ${wornGag(next, gag, !!lock, now).intensity}.`);
        if (lock) {
            const gag = adjust(lock.gag);
            return say({ ...state, lock: { ...lock, gag } }, gag);
        }
        const gag = adjust(soft!);
        return say(putSoftGag(state, gag), gag);
    };

    const apply = (keys: Restraint[]): Outcome => {
        const result = changeRestraints(state, keys.map(key => [key, command.toggle ?? !state.restraints[key]]), now);
        const changes = result.changed.map(([key, on]) => `${RESTRAINT_NAMES[key]} ${on ? "on" : "off"}`).join(", ");
        const reply = [changes && `${changes}.`, ...result.refused].filter(Boolean).join(" ");
        return result.changed.length ? done(result.state, reply) : refuse(reply);
    };
    /** "!blindfold": with a time it lifts by itself, without one it stays until it is lifted. */
    const blindfold = (): Outcome => {
        const worn = blindfolded(state, now);
        const onlyWords = command.toggle === undefined && durationMs === undefined && command.text !== undefined;
        if (!(command.toggle ?? (durationMs !== undefined || command.text !== undefined || !worn))) {
            if (!worn) return refuse("The blindfold isn't on.");
            // a piece held on for a time, or under another, stays
            const loose = setRestraint(state, "blindfold", false, now);
            if (!loose.ok) return refuse(loose.reason);
            const { lock: held, ...rest } = dropTimed(loose.value, isBlindfoldEffect);
            const bare = { ...rest, lock: held && { ...held, effects: held.effects.filter(e => !isBlindfoldEffect(e)) } };
            return blindfolded(bare, now) ? done(bare, "Something else still keeps the blindfold on.")
                : done({ ...bare, dark: undefined, peekUntil: undefined }, "Blindfold off.");
        }
        let next = state;
        // a new line alone leaves how it ends as it was
        if (!state.restraints.blindfold && !(onlyWords && worn)) {
            if (durationMs !== undefined) {
                const until = now + Math.min(durationMs, LONGEST_MS);
                next = { ...state, timed: [...state.timed ?? [], { type: "restraint", restraint: "blindfold", until, source: "command" }] };
            } else {
                const put = setRestraint(state, "blindfold", true, now);
                if (!put.ok) return refuse(put.reason);
                next = put.value;
            }
        }
        const ends = blindfoldEnds(next, now);
        return done(next, ends ? `Blindfold on for ${formatDuration(ends - now)}.` : "Blindfold on.");
    };

    /** "!deprive": blindfold, earmuffs and voice gag together; with a time they all lift together by themselves. */
    const deprive = (): Outcome => {
        if (command.toggle === false) {
            if (!SENSORY.some(key => effectiveRestraints(state, now)[key])) return refuse("None of that is on.");
            const result = changeRestraints(state, SENSORY.map(key => [key, false]), now);
            // a piece held on for a time, or under another, keeps all of it as it was, like !blindfold off
            if (result.refused.length) return refuse(result.refused[0]);
            const { lock: held, ...rest } = dropTimed(result.state, isSensory);
            const bare = { ...rest, lock: held && { ...held, effects: held.effects.filter(e => !isSensory(e)) } };
            const left = SENSORY.some(key => effectiveRestraints(bare, now)[key]);
            return done(blindfolded(bare, now) ? bare : { ...bare, dark: undefined, peekUntil: undefined },
                left ? "Part of it stays on." : `${SENSORY_NAMES} off.`);
        }
        if (durationMs !== undefined) {
            const ms = Math.min(durationMs, LONGEST_MS);
            const timed = SENSORY.filter(key => !state.restraints[key])
                .map(restraint => ({ type: "restraint" as const, restraint, until: now + ms, source: "command" as const }));
            return done({ ...state, timed: [...state.timed ?? [], ...timed] }, `${SENSORY_NAMES} on for ${formatDuration(ms)}.`);
        }
        const put = changeRestraints(state, SENSORY.map(key => [key, true]), now);
        return !put.changed.length && put.refused.length ? refuse(put.refused[0]) : done(put.state, `${SENSORY_NAMES} on.`);
    };

    const restrain = () => apply([RESTRAINT_COMMANDS[name]]);
    const restrainMany = (): Outcome => {
        const outcome = apply(command.restraints ?? []);
        if (!durationMs || command.toggle === false) return outcome;
        // "on 30m": nobody takes these off sooner
        const until = now + Math.min(HARD_MAX_MS, durationMs);
        const held = (command.restraints ?? []).filter(key => outcome.state.restraints[key]);
        if (!held.length) return outcome;
        const minimum = { ...outcome.state.minimum, ...Object.fromEntries(held.map(key => [key, Math.max(until, outcome.state.minimum?.[key] ?? 0)])) };
        return done({ ...outcome.state, minimum }, `${outcome.refused ? "" : `${outcome.reply} `}Stays on for at least ${formatDuration(until - now)}.`);
    };

    /** layering and predicament are switches on how restraints behave */
    const flip = (key: "layering" | "predicament"): Outcome => {
        const on = command.toggle ?? !state[key];
        return done({ ...state, [key]: on }, `${key === "layering" ? "Layering" : "Predicament"} ${on ? "on" : "off"}.`);
    };

    const choker = (): Outcome => {
        const level = command.toggle === false ? 0 : command.amount ?? 1;
        const result = setChoker(state, level, now);
        return result.ok ? done(result.value, level ? `Choker at level ${level}.` : "Choker off.") : refuse(result.reason);
    };

    const softGag = (): Outcome => {
        const hard = durationMs ? Math.min(durationMs, HARD_MAX_MS) : undefined;
        const gag = {
            ...resolveLayers(styles, config.defaultGag, ctx.rng),
            intensity: config.creepMs ? 1 : command.intensity ?? config.intensity,
            creep: config.creepMs ? { since: now, everyMs: config.creepMs } : undefined,
            scope: command.scope ?? { kind: "channel" as const, id: place.channelId },
            expiresAt: hard ? now + hard : undefined
        };
        const label = gag.hidden ? "a mystery gag" : gag.layers.join(" + ");
        const where = gag.scope.kind === "channel" ? "here" : gag.scope.kind === "server" ? "in this server" : "everywhere";
        return done(putSoftGag(state, gag), `Gagged ${where} with ${label}${hard ? ` for ${formatDuration(hard)}` : ""}.`);
    };

    /** only a name that was saved: not whatever every object happens to have */
    const savedOutfit = (called: string) => config.presets && Object.hasOwn(config.presets, called) ? config.presets[called] : undefined;

    /** One try at getting a piece off: now and then it works, otherwise everything gets tighter. */
    const struggle = (): Outcome => {
        const allowed = state.struggle;
        if (!allowed?.allowed) return refuse("No keyholder has allowed you to struggle.");
        // a collar means only its holder lets anything come off, whatever was allowed before it went on
        if (state.collar && !holdsCollar(state, allowed.by)) return refuse("Under this collar only its holder can let you struggle.");
        const piece = command.restraints?.[0];
        if (!piece || !state.restraints[piece]) return refuse("You can only struggle against a piece you're wearing.");
        const wait = (allowed.at ?? -Infinity) + STRUGGLE_GAP_MS - now;
        if (wait > 0) return refuse(`Catch your breath: try again in ${formatDuration(wait)}.`);
        // a piece held on for a time, under another or paired can't be wriggled out of at all
        const loose = setRestraint(state, piece, false, now);
        if (!loose.ok) return refuse(loose.reason);

        const tried = { ...allowed, at: now };
        if (ctx.rng() < STRUGGLE_ODDS)
            return done({ ...loose.value, struggle: tried }, `You wriggled out of the ${RESTRAINT_NAMES[piece]}.`);
        const soft = softGagFor(state.soft, place, now);
        const next = lock ? { ...state, lock: { ...lock, gag: tightenGag(lock.gag, 1) } }
            : soft ? putSoftGag(state, tightenGag(soft, 1)) : state;
        return { ...done({ ...next, struggle: tried }, "No luck, and now your gag is tighter."), struggled: piece };
    };

    /** done, with how the collar looks now, which is also how the holder's own plugin learns of it */
    const dressed = (next: GagState, reply: string) => done(next, `${reply}\n${collarSummary(next)}`);
    const collarCap = Math.min(LONGEST_MS, config.collarMaxMs ?? COLLAR_DEFAULT_MS);

    const extend = (): Outcome => {
        if (!state.collar) return refuse("There's no collar on.");
        // however often it's extended, a collar never lasts longer than the wearer's limit from when it went on
        const latest = (state.collarStart ?? state.collarUntil! - HARD_MAX_MS) + collarCap;
        const collarUntil = Math.min(latest, state.collarUntil! + durationMs!);
        if (collarUntil <= state.collarUntil!) return refuse("That's as long as this collar can last.");
        return dressed({ ...state, collarUntil }, `Extended: it falls off ${chatTime(collarUntil)}.`);
    };

    /** The wearer's answer to a renewal: the new period starts now, with the same look, tag and day count. */
    const answerRenewal = (): Outcome => {
        const offer = state.renewal;
        if (!offer || !state.collar) return refuse("No renewal has been offered.");
        if (command.toggle === false) return done({ ...state, renewal: undefined }, "Renewal turned down.");
        if (command.action !== "accept") return refuse("Send !renew accept or !renew off.");
        const collarUntil = now + Math.min(collarCap, offer.ms);
        return dressed({ ...countCollar(state, now), renewal: undefined, collarStart: now, collarUntil },
            `Collar renewed: it falls off ${chatTime(collarUntil)}.`);
    };

    /**
     * The wearer's own command, with the reach a keyholder with every permission has, but never more than their
     * safeword could undo: switched off, they only add. A safeword-proof collar stays on.
     */
    const ownCommand = (myId: string): Outcome => {
        if (NOT_FOR_YOURSELF.has(name)) return refuse(`!${name} is something your keyholders send you.`);
        if (name === "toy" && command.toyName === "clicker") return refuse("A click is something your keyholders send you.");
        const gap = pastYourGag(state, command, now);
        if (gap) return refuse(gap);
        // starting something that holds you asks first
        if ((name === "lock" || name === "helpless") && !lock) {
            const padlock = command.padlock === "code" || command.padlock === "quota" ? undefined : command.padlock;
            return { state, reply: "", confirm: { level: name === "lock" ? "strict" : "helpless", durationMs, styles, padlock } };
        }
        if (name === "spin" && !lock) {
            const minutes = WHEEL_MINUTES[Math.floor(ctx.rng() * WHEEL_MINUTES.length)];
            return { state, reply: "", confirm: { level: "strict", durationMs: minutes * MINUTE, styles: randomGags(1, ctx.rng) } };
        }
        if (name === "corner" && command.toggle !== false) return { state, reply: "", confirmCorner: Math.min(durationMs!, CORNER_MAX_MS) };
        if ((name === "layering" || name === "predicament") && anythingOn(state, now)) return refuse("You can only switch that with no restraints on.");

        const outcome = perform({ ...ctx, own: true, actor: { kind: "keyholder", id: myId, perms: EVERY_PERMISSION } });
        if (opensCollar(state, outcome.state, myId))
            return refuse("Your collar is locked: only its holder, its time limit, or removing them as keyholder takes it off.");
        const adds = (name === "collar" && !state.collar) || (!!ADD_ONLY[name]?.(state, command, now) && !eases(state, outcome.state));
        if (safewordWorks(state) || adds || outcome.refused) return outcome;
        return {
            ...refuse("Your safeword is switched off, so your own commands only add."),
            escapeAttempt: !!lock && (name === "ungag" || name === "unlock")
        };
    };

    /** the round 19 commands, as the wearer or as a keyholder */
    const lifeRun = (): Outcome => {
        const self = actor.kind === "self";
        const r = lifeAct(name as Parameters<typeof lifeAct>[0], {
            state, now, self, id: actor.kind === "keyholder" ? actor.id : "self", perms: actor.kind === "keyholder" ? actor.perms : undefined,
            text: command.text, value: command.value, durationMs, sharedCapMs: config.sharedCapMs, sharedCooldownMs: config.sharedCooldownMs, rng: ctx.rng
        });
        return { state: r.state, reply: r.reply, ...r.refused ? { refused: true } : {}, ...r.private ? { private: r.private } : {} };
    };
    if (isLife(name)) return lifeRun();
    if (isFxCommand(name)) {
        const self = actor.kind === "self";
        const { run, ...r } = fxAct(name, {
            state, now, self, id: actor.kind === "keyholder" && !ctx.own ? actor.id : "self", perms: actor.kind === "keyholder" ? actor.perms : undefined,
            holds: actor.kind === "keyholder" && !ctx.own && holdsCollar(state, actor.id), free: safewordWorks(state), holderOnly: config.holderOnly, args: command.fx ?? {}, place, rng: ctx.rng
        });
        const picked = run ? parseCommand(run) : null;
        return picked?.ok ? { ...r, run: [picked.command] } : r;
    }

    if (actor.kind === "self") {
        // your stop for toys works whatever else holds you
        if (name === "toy" && command.action === "stop") return done(stopAllToys(state), "Every toy is stopped.");
        if (name === "safeword") {
            return safewordWorks(state)
                ? done(releaseEverything(state, now), "Safeword: everything is released.")
                : refuse("Your safeword is switched off.");
        }
        if (name === "done") {
            if (!lock?.task || lock.task.done) return refuse("There's no open task.");
            const next = { ...state, lock: { ...lock, task: { ...lock.task, done: true } } };
            return { ...done(next, "Task reported. Waiting for approval."), taskDone: lock.task.by };
        }

        if (name === "log") return done(state, logCard(state));
        if (name === "code") {
            if (lock?.padlock !== "code") return refuse("There's no code lock.");
            const wait = (lock.codeCooldownUntil ?? 0) - now;
            if (wait > 0) return refuse(`Too many misses: wait ${formatDuration(wait)}.`);
            if (hashCode(command.digits!, lock.id) === lock.codeHash)
                return done(releaseLock(state, "code", now), "The code was right. Unlocked.");
            const tries = (lock.codeTries ?? 0) + 1;
            const next = {
                ...lock,
                codeTries: tries % CODE_TRIES,
                codeCooldownUntil: tries >= CODE_TRIES ? now + CODE_COOLDOWN_MS : undefined
            };
            return { state: { ...state, lock: next }, reply: "Wrong code.", refused: true };
        }

        if (name === "card") return done(state, ownershipCard(state, now, looks));
        if (name === "alerts") return done(state, alertsCard(state, now));
        // your own dry run of an addon: the safest call it has. Anything else under !addon is for your keyholders to send
        if (name === "addon") {
            const asked = command.addon;
            return asked && "test" in asked ? { ...done(state, "Checking…"), addon: asked } : refuse("!addon is something your keyholders send you.");
        }

        if (cornered(state, now))
            return refuse(`You're in the corner. Only a keyholder, the clock${safewordWorks(state) ? " or /safeword" : ""} lets you out.`);

        // a dare that is done in time keeps its half; the others cut a punishment short, so they need a safeword that works
        if (name === "dared") {
            const reported = reportDare(state, now);
            return reported.refused ? refuse(reported.reply) : done(reported.state, reported.reply);
        }
        // a riddle a keyholder set for you is theirs to offer: solving it takes the time they chose off
        if (name === "solve") {
            const { riddle } = state;
            if (!riddle) return refuse("There's no riddle.");
            if (!lock || lock.remainingMs === null) return { state: { ...state, riddle: undefined }, reply: "The lock it was for is gone.", refused: true };
            if (command.text !== riddle.answer) {
                const tries = riddle.tries - 1;
                return {
                    state: { ...state, riddle: tries > 0 ? { ...riddle, tries } : undefined },
                    reply: tries > 0 ? `Not it. ${plural(tries, "try", "tries")} left.` : "Not it, and that was the last try.", refused: true
                };
            }
            // it never opens the lock by itself: a minute is left
            const take = Math.max(0, Math.min(riddle.ms, lock.remainingMs - MINUTE));
            const removed = adjustTime(lock, -take, now);
            if (!removed.ok) return refuse(removed.reason);
            return done({ ...state, lock: removed.value.lock, riddle: undefined }, `Solved. ${formatDuration(take)} off your lock.`);
        }
        // the games a keyholder set up: the stake is theirs, and neither ever opens the lock
        if (name === "higher" || name === "lower") {
            const { hilo } = state;
            if (!hilo) return refuse("There's no game.");
            if (!lock || lock.remainingMs === null) return { state: { ...state, hilo: undefined }, reply: "The lock it was for is gone.", refused: true };
            const roll = die(ctx.rng);
            const result = hiloResult(hilo.shown, roll, name);
            const change = result === "win" ? -Math.max(0, Math.min(hilo.ms, lock.remainingMs - MINUTE)) : result === "lose" ? hilo.ms : 0;
            if (!change) return done({ ...state, hilo: undefined }, `🎲 **${roll}** against ${hilo.shown}. ${result === "tie" ? "A tie: nothing changes." : "Nothing changes."}`);
            // added time counts against the setter's ceiling; their cooldown is for adding by hand, so it is not asked
            const moved = change > 0 ? sharedAdd(lock, hilo.by, change, now, 0, config.sharedCapMs) : adjustTime(lock, change, now);
            if (!moved.ok) {
                return change > 0
                    ? done({ ...state, hilo: undefined }, `🎲 **${roll}** against ${hilo.shown}. Wrong, but there is no time left for them to add.`)
                    : refuse(moved.reason);
            }
            return done({ ...state, lock: moved.value.lock, hilo: undefined },
                `🎲 **${roll}** against ${hilo.shown}. ${change < 0 ? `Right: ${formatDuration(-change)} off.` : `Wrong: ${formatDuration(moved.value.appliedMs)} added.`}`);
        }
        if (name === "guess") {
            const { guess } = state;
            if (!guess) return refuse("There's no guessing game.");
            if (!lock || lock.remainingMs === null) return { state: { ...state, guess: undefined }, reply: "The lock it was for is gone.", refused: true };
            const share = guessShare(durationMs!, lock.remainingMs);
            const take = Math.max(0, Math.min(Math.round(guess.ms * share), lock.remainingMs - MINUTE));
            let next = lock;
            if (take) {
                const removed = adjustTime(lock, -take, now);
                if (!removed.ok) return refuse(removed.reason);
                next = removed.value.lock;
            }
            return done({ ...state, lock: { ...next, hiddenTimer: guess.wasHidden }, guess: undefined },
                take ? `${share === 1 ? "Spot on" : "Close"}: ${formatDuration(take)} off.` : "Not close. Nothing comes off.");
        }
        // a gamble or an escape a keyholder put there is yours to take
        if (name === "double") {
            const task = lock?.task;
            if (!lock || task?.double !== "offered") return refuse("No double or nothing is on the table.");
            const rewardMs = ctx.rng() < 0.5 ? task.rewardMs * 2 : 0;
            return done({ ...state, lock: { ...lock, task: { ...task, rewardMs, double: "taken" } } },
                rewardMs ? `🪙 Double! Your task is now worth ${formatDuration(rewardMs)}.` : "🪙 Nothing. The task is worth no time now.");
        }
        if (name === "escape") {
            const held = state.capture;
            if (!held || now >= held.until) return refuse("You aren't captured.");
            if (held.tries < 1) return refuse("No tries left: you stay until the time is up.");
            if (ctx.rng() < ESCAPE_CHANCE) return done({ ...dropTimed(state, isCaptured(held)), capture: undefined }, "🦸 You slipped out!");
            return done({ ...state, capture: { ...held, tries: held.tries - 1 } }, `The knots hold. ${plural(held.tries - 1, "try", "tries")} left.`);
        }
        if (name === "ootd") {
            const gap = pastYourGag(state, command, now);
            if (gap) return refuse(gap);
            const next = addOutfit(state, command.text!, now);
            return next === state ? refuse("Nothing to log.") : done(next, "Logged today's outfit.");
        }
        if (name === "reroll" || name === "dodare") {
            if (!safewordWorks(state)) return refuse("Your safeword is switched off, so your own commands only add.");
            if (name === "reroll") {
                const swapped = reroll(state, now, ctx.rng);
                return swapped.refused ? refuse(swapped.reply) : done(swapped.state, swapped.reply);
            }
            const taken = takeDare(state, now, ctx.rng);
            return taken.refused ? refuse(taken.reply) : { ...done(taken.state, taken.reply), notice: taken.notice };
        }

        // allowed by a keyholder, so it works even under a lock
        if (name === "struggle") return struggle();
        // adding to what holds you is always yours to do
        if (name === "addtime") {
            if (!lock) return refuse("Nothing is locked.");
            const added = adjustTime(lock, durationMs!, now);
            return added.ok ? done({ ...state, lock: added.value.lock }, `Added ${formatDuration(added.value.appliedMs)}.`) : refuse(added.reason);
        }
        if (name === "extend") return extend();
        if (name === "renew") return answerRenewal();
        // your own colours and accessories are only looks, and yours
        const off = command.toggle === false;
        if (name === "colour") return done({ ...state, ownColour: off ? undefined : command.colour }, off ? "Your colour is dropped." : "Collar coloured.");
        if (name === "gearcolour")
            return done({ ...state, ownGear: { ...state.ownGear, [command.gear!]: off ? undefined : command.colour } }, off ? "That colour is dropped." : `Your ${command.gear} is coloured.`);
        if (actor.typed && config.ownCommands) return ownCommand(actor.id ?? "self");

        if (lock) {
            return {
                ...refuse(`You're locked. Only a keyholder, the timer${safewordWorks(state) ? " or /safeword" : ""} changes that.`),
                escapeAttempt: name === "ungag" || name === "unlock"
            };
        }

        switch (name) {
            case "gag": return softGag();
            case "ungag": return casualGags(state, now).length ? done({ ...state, soft: [] }, "Ungagged.") : refuse("Not gagged.");
            case "lock":
            case "helpless":
                return { state, reply: "", confirm: { level: name === "lock" ? "strict" : "helpless", durationMs, styles } };
            case "tighten":
            case "loosen": return retune();
            case "blindfold": return blindfold();
            case "deprive": return deprive();
            case "mute": return restrain();
            case "restrain": return restrainMany();
            case "choker": return choker();
            case "layering":
            case "predicament":
                // the same rule as the safeword: it only moves while nothing is on
                return anythingOn(state, now) ? refuse("You can only switch that with no restraints on.") : flip(name);
            case "corner":
                return command.toggle === false ? refuse("You're not in the corner.")
                    : { state, reply: "", confirmCorner: Math.min(durationMs!, CORNER_MAX_MS) };
            case "unlock": return refuse("Nothing is locked.");
            default: return refuse(`!${name} is for keyholders.`);
        }
    }

    const { perms, id } = actor;
    const need = (permission: keyof Permissions) => perms[permission] ? null : refuse(`You don't have the "${permission}" permission.`);
    /** for what only the collar's holder may do, or the wearer on themselves */
    const owners = () => [state.collar, state.collarCo, state.collarCo2].filter(Boolean).map(o => `<@${o}>`).join(" or ");
    const notHolder = () => holdsCollar(state, id) || (ctx.own && state.collar) ? null
        : refuse(state.collar ? `Only ${owners()} can do that.` : "Your collar has to be on them first.");
    /** the holder's own tools still need whatever permission the same thing would take otherwise */
    const holderMay = (...needed: (keyof Permissions)[]) =>
        notHolder() ?? needed.reduce<Outcome | null>((refused, permission) => refused ?? need(permission), null);

    /** Ending a lock early. With two or three keys it takes that many keyholders, each soon after the others. */
    const letOut = (reply: string, released: () => GagState): Outcome => {
        const keys = lock?.twoKeys ? lock.keys ?? 2 : 1;
        const turns = (lock?.turns ?? []).filter(turn => turn.by !== id && now - turn.at < TWO_KEYS_MS);
        if (ctx.own && keys > 1) return refuse("This lock takes your keyholders' keys.");
        if (turns.length + 1 >= keys) return done(released(), reply);
        const next = { ...state, lock: { ...lock!, turns: [...turns, { by: id, at: now }] } };
        const within = formatDuration(TWO_KEYS_MS);
        return done(next, keys === 2 ? `One key turned. A second keyholder has to unlock within ${within}.`
            : `Key ${turns.length + 1} of ${keys} turned. ${plural(keys - turns.length - 1, "more keyholder")} still to unlock within ${within}.`);
    };

    // a toy handed out as a punishment needs the toys permission too
    if (["punish", "wheel", "deck"].includes(name) && command.punishments?.some(isRunningToy) && !perms.toys) return need("toys")!;

    const holds = ctx.own || holdsCollar(state, id);
    /** A toy setup is turned off by whoever set it or the holder; under a holder-only collar only they change it too. */
    const notTheirs = (setup: { by: string; } | undefined, off: boolean) =>
        setup && setup.by !== id && !holds && (off || holderOnlyCollar(state, config.holderOnly))
            ? refuse("Only whoever set that, or the collar's holder, changes it.") : null;

    const toyCommand = (): Outcome => {
        const { action, toyName } = command;
        const off = command.toggle === false;
        if (action === "stop")
            return done(stopToys(state, holds ? undefined : id), holds ? "Every toy is stopped." : "Your toys are stopped.");
        if (action === "surprise") {
            const denied = notTheirs(state.toySurprise, off);
            if (denied) return denied;
            if (off) return done({ ...state, toySurprise: undefined }, "No more surprise toys.");
            const everyMs = Math.min(HARD_MAX_MS, Math.max(SURPRISE_MIN_MS, durationMs!));
            const toySurprise = { everyMs, hours: command.hours, by: id, next: now + Math.round(everyMs * (0.5 + ctx.rng())) };
            const hours = command.hours ? `, ${command.hours}` : "";
            return done({ ...state, toySurprise }, `Surprise toys about every ${formatDuration(everyMs)} while they're locked${hours}.`);
        }
        if (action === "reward" || action === "jar") {
            const key = action === "reward" ? "toyReward" : "toyJar";
            const denied = notTheirs(state[key], off);
            if (denied) return denied;
            if (!off && !knownToy(state, toyName!)) return refuse("There's no toy by that name.");
            const when = action === "reward" ? "an approved task" : "a full penalty jar";
            return done({ ...state, [key]: off ? undefined : { name: toyName!, by: id } },
                off ? `No more toy for ${when}.` : `A toy is set for ${when}.`);
        }
        if (!action && !toyName) return done(state, describeToys(state, now) || "No toy is running.");
        if (toyName === "clicker") {
            if (state.click && now < state.click.until) return refuse("A click is already waiting.");
            const ms = Math.min(CLICK_MS.max, Math.max(CLICK_MS.min, durationMs ?? CLICK_MS.default));
            return done({ ...state, click: { by: id, channelId: place.channelId, until: now + ms } },
                `Click! They have ${formatDuration(ms)} to type the line.`);
        }
        const mystery = action === "mystery";
        const pool = [...RUNNING_TOYS, ...(state.customToys ?? []).map(t => t.name)];
        const chosen = mystery ? pool[Math.floor(ctx.rng() * pool.length)] : toyName!;
        if (!knownToy(state, chosen)) return refuse("There's no toy by that name.");
        const next = startToy(state, {
            name: chosen, strength: command.strength, pattern: command.pattern, ms: durationMs, by: id, source: "command", mystery
        }, now);
        if (!next) return refuse(`${TOY_LIMIT} toys are already running.`);
        const toy = next.toys![next.toys!.length - 1];
        const what = !mystery && isRunningToy(chosen) ? `the ${toyLabel(toy)}` : toyLabel(toy);
        return done(next, `Started ${what} for ${formatDuration(toy.until - now)}.`);
    };

    /** the toy set for an approved task, if there is room for it */
    const rewarded = (next: GagState): GagState => {
        const reward = next.toyReward;
        return (reward && startToy(next, { ...reward, source: "reward", ms: REWARD_TOY_MS }, now)) || next;
    };

    switch (name) {
        case "toy": return need("toys") ?? toyCommand();
        case "maketoy": {
            const denied = need("toys");
            if (denied) return denied;
            const { toyName } = command;
            const made = customToy(state, toyName!);
            if (made && made.by !== id && !holds) return refuse("Only whoever made that toy, or the collar's holder, changes it.");
            const others = (state.customToys ?? []).filter(t => t.name !== toyName);
            if (command.toggle === false)
                return made ? done({ ...state, customToys: others }, "Toy removed.") : refuse("There's no toy by that name.");
            if (others.length >= CUSTOM_TOY_LIMIT) return refuse(`There's room for ${CUSTOM_TOY_LIMIT} toys: remove one first.`);
            const toy = {
                name: toyName!, sound: command.toySound!, effect: command.toyEffect!, words: command.toyWords!, by: id,
                ...ctx.own ? { own: true } : {}
            };
            // the words are never repeated back
            return done({ ...state, customToys: [...others, toy] }, "Toy made.");
        }
        case "clickline": {
            const off = command.toggle === false;
            const denied = need("toys") ?? notTheirs(state.clickLine, off);
            if (denied) return denied;
            // the words are never repeated back
            return done({ ...state, clickLine: off ? undefined : { text: command.text!, by: id } },
                off ? "The plain click line is back." : "Click line set.");
        }
        case "teasemeter": {
            const off = command.toggle === false;
            const denied = need("toys") ?? notTheirs(state.toyMeter, off);
            if (denied) return denied;
            if (off) return done({ ...state, toyMeter: undefined }, "Tease meter off.");
            const full = command.action === "stop" ? "stop" as const : command.punishments![0];
            const deniedPunish = full === "stop" ? null : need("punish");
            if (deniedPunish) return deniedPunish;
            return done({ ...state, toyMeter: { full, by: id, fill: 0, at: now } },
                `Tease meter on. Full means ${full === "stop" ? "every toy stops" : PUNISHMENT_LABELS[full]}.`);
        }
        case "handover": {
            // no words: read what the last keyholder left, in your own DM with me, where it reaches nobody else
            if (command.text === undefined) {
                const note = state.handover;
                if (!note) return refuse("Nobody left a note.");
                if (note.by === id) return refuse("That note is yours: it's for the next keyholder.");
                if (!place.keyholderDm || place.dmWith !== id) return refuse("Read it in your own DM with me.");
                return done(state, `**Handover** · left ${chatTime(note.at)}\n> ${note.text}`);
            }
            return done({ ...state, handover: { by: id, at: now, text: command.text } }, "Note left for the next keyholder.");
        }
        case "at":
        case "when": {
            const mine = (state.queued ?? []).filter(q => q.by === id && (name === "at" ? q.at !== undefined : q.strikes !== undefined));
            if (command.action === "list") return done(state, mine.length ? `Waiting: ${describeQueued(mine).join("; ")}.` : "Nothing of yours is waiting.");
            if (command.action === "clear") return done(clearQueued(state, id, name), mine.length ? "Cleared." : "Nothing of yours was waiting.");
            const wait = command.queue!;
            const at = name === "at" ? nextAt(wait.clock, durationMs, now) : undefined;
            if (at !== undefined && at - now > QUEUE_MAX_MS) return refuse("A day ahead is the furthest.");
            const added = enqueue(state, { by: id, line: wait.line, ...at !== undefined ? { at } : { strikes: wait.strikes } }, ctx.newId());
            return added.reason ? refuse(added.reason) : done(added.state, at !== undefined ? `Waiting: it runs ${chatTime(at)}.` : `Waiting: it runs at ${wait.strikes} strike${wait.strikes === 1 ? "" : "s"}.`);
        }
        case "onlyif": {
            const denied = need("rules");
            if (denied) return denied;
            const all = state.condRules ?? [];
            // the numbers are those of the list, whoever set each one
            if (command.action === "list")
                return done(state, all.length ? ["**Rules for some places and times**", ...all.map((rule, i) => `${i + 1}. ${condLine(rule)}`)].join("\n") : "There are no rules for some places or times.");
            if (command.action === "clear") {
                const picked = command.value === undefined ? all : all.filter((_, i) => i + 1 === command.value);
                if (!picked.length) return refuse(command.value === undefined ? "There are none to remove." : "There's no rule with that number.");
                const mine = picked.filter(rule => rule.by === id || holds || ctx.own);
                if (!mine.length) return refuse("Only whoever set that, or the collar's holder, takes it off.");
                const left = all.filter(rule => !mine.includes(rule));
                return done({ ...state, condRules: left.length ? left : undefined }, mine.length === 1 ? "Rule removed." : `${mine.length} rules removed.`);
            }
            const asked = command.onlyIf!;
            const inner = parseCommand(command.queue!.line);
            if (!inner?.ok) return refuse("That rule can't be read.");
            if (asked.server && !place.guildId) return refuse("Send that in the server it is for.");
            if (asked.dm && ctx.own) return refuse("dm means a keyholder's own chat with you, so only they can use it.");
            if (all.length >= COND_LIMIT) return refuse(`There's room for ${COND_LIMIT} of these: remove one with \`!onlyif off 1\`.`);
            const where = asked.server ? { kind: "server" as const, id: place.guildId! }
                : asked.here || asked.channelId ? { kind: "channel" as const, id: asked.channelId ?? place.channelId } : undefined;
            const rule: CondRule = { id: ctx.newId(), by: id, ...where ? { where } : {}, ...asked.dm ? { dm: true } : {}, ...asked.hours ? { hours: asked.hours } : {}, rules: withRule(undefined, inner.command) };
            return done({ ...state, condRules: [...all, rule] }, `Rule set: ${condLine(rule)}.`);
        }
        case "addon": {
            const asked = command.addon;
            // a dry run is the wearer's own; a keyholder asks for one of the named things, if it's allowed
            if (!asked || "test" in asked) return refuse("!addon test is yours to run, not theirs.");
            const denied = need(intentPermission(asked));
            if (denied) return denied;
            if (!intentEnabled(config.addonIntents, asked)) return refuse("They haven't allowed that.");
            // none of what they typed comes back: only what was asked for
            return { ...done(state, "Asked."), addon: asked };
        }
        case "rude": {
            const denied = need("punish");
            if (denied) return denied;
            if (!state.sass && !state.tax && !state.conduct) return refuse("Nothing is set for rudeness yet: use !sass, !tax or !conduct.");
            const struck = rudeStrike(state, now, ctx.rng, id, (state.collarStart ?? now) + collarCap, perms.toys);
            const banned = banLast(struck.state, now);
            const counted = countKind(banned.state, "manners", now, ctx.rng, id, perms.toys);
            // which word it was stays between them and their own screen
            return done(counted.state, [struck.reply, banned.word ? "Their longest word is forbidden now." : "", ...counted.said].filter(Boolean).join(" "));
        }
        case "roulette": {
            const denied = need("restrain");
            if (denied) return denied;
            const spun = roulette(state, command.amount ?? 3, durationMs, now, ctx.rng);
            return spun.refused ? refuse(spun.reply) : done(spun.state, spun.reply);
        }
        case "race": {
            const denied = need("restrain");
            if (denied) return denied;
            if (command.toggle === false) {
                if (!state.race) return refuse("No race is running.");
                return notTheirs(state.race, true) ?? done({ ...state, race: undefined }, "Race off.");
            }
            if (state.race) return refuse("A race is already running.");
            // the line is never repeated
            return done(startRace(state, command.text!, durationMs!, id, now), `The race is on: a piece every ${formatDuration(durationMs!)} until they type their line.`);
        }
        case "strike": {
            const denied = need("punish");
            if (denied) return denied;
            const struck = strike(state, now, ctx.rng, id, perms.toys, holdsCollar(state, id), (state.collarStart ?? now) + collarCap);
            if (struck.refused) return refuse(struck.reply);
            const counted = countKind(struck.state, "manners", now, ctx.rng, id, perms.toys);
            return done(counted.state, [struck.reply, ...counted.said].join(" "));
        }
        case "good": {
            const denied = need("punish");
            if (denied) return denied;
            const given = goodMark(state, now, by => by === id || holdsCollar(state, id));
            return given.refused ? refuse(given.reply) : done(given.state, given.reply);
        }
        case "conduct": {
            const denied = need("punish") ?? notHolder();
            if (denied) return denied;
            if (command.toggle === false) return done({ ...state, conduct: undefined }, "Conduct strikes off.");
            if (command.action === "fade") {
                if (!state.conduct) return refuse("Set a ladder first, like !conduct 1: whisper; 3: corner.");
                return done({ ...state, conduct: { ...state.conduct, fadeMs: durationMs! } }, `One strike fades per ${formatDuration(durationMs!)} of quiet.`);
            }
            const { tiers, errors } = parseLadder(command.text!, true);
            // none of it is repeated
            if (errors.length || !tiers.length) return refuse("That ladder isn't readable: use rungs like 1: whisper; 3: corner.");
            if (tiers.some(([, list]) => list.some(isRunningToy)) && !perms.toys) return need("toys")!;
            const old = state.conduct;
            return done({ ...state, conduct: { strikes: old?.strikes ?? 0, lastAt: old?.lastAt ?? now, ladder: command.text!, fadeMs: old?.fadeMs ?? CONDUCT_FADE_MS, by: id } },
                `Conduct ladder set: ${tiers.length} rung${tiers.length === 1 ? "" : "s"}.`);
        }
        case "sass": {
            const denied = need("punish") ?? notHolder();
            if (denied) return denied;
            if (command.toggle === false) return done({ ...state, sass: undefined }, "Sass jar off.");
            const full = command.action === "chaos" ? "chaos" as const : command.punishments![0];
            const drainMs = durationMs ?? SASS_DRAIN_MS;
            const sass = { fill: 0, every: command.value!, full, drainMs, at: now, by: id };
            return done({ ...state, sass }, `Sass jar on: ${sass.every} rude strikes fill it, then ${full === "chaos" ? "the dice" : PUNISHMENT_LABELS[full]}. One drains per ${formatDuration(drainMs)} of quiet.`);
        }
        case "tax": {
            const denied = need("punish") ?? notHolder();
            if (denied) return denied;
            if (command.toggle === false) return done({ ...state, tax: undefined }, "Tax off.");
            if (command.action === "cap") {
                if (!state.tax) return refuse("Set a tax first, like !tax 5m.");
                return done({ ...state, tax: { ...state.tax, capMs: durationMs } }, `The tax stops after ${formatDuration(durationMs!)} a day.`);
            }
            return done({ ...state, tax: { ...state.tax, ms: durationMs!, by: id } }, `Each rude strike adds ${formatDuration(durationMs!)} to the collar.`);
        }
        case "chaos": {
            const denied = need("punish");
            if (denied) return denied;
            const rolled = rollDice(state, command.amount ?? 3, now, ctx.rng, id);
            return done(rolled.state, rolled.reply);
        }
        case "curse": {
            const denied = need("punish");
            if (denied) return denied;
            if (command.toggle === false) {
                if (!state.curse) return refuse("No curse is running.");
                const theirs = notTheirs(state.curse, true);
                return theirs ?? done({ ...state, curse: undefined }, "The curse is lifted.");
            }
            if (state.curse) return refuse("A curse is already running.");
            const ms = Math.min(CURSE_MAX_MS, durationMs ?? CURSE_DEFAULT_MS);
            return done(startCurse(state, ms, now, ctx.rng, id), `Cursed for ${formatDuration(ms)}: something new every few minutes.`);
        }
        case "dares": {
            const denied = need("punish") ?? notHolder();
            if (denied) return denied;
            if (command.toggle === false) return done({ ...state, dares: undefined }, "No more dares.");
            const dares = state.dares ?? { on: true as const, texts: [], by: id };
            if (command.action === "clear") return done({ ...state, dares: { ...dares, texts: [] } }, "The dares are cleared.");
            if (command.action === "add") {
                if (dares.texts.length >= DARE_LIMIT) return refuse(`There's room for ${DARE_LIMIT} dares: clear them first.`);
                // the words are never repeated back
                return done({ ...state, dares: { ...dares, texts: [...dares.texts, command.text!] } }, `Dare added (${dares.texts.length + 1} in the list).`);
            }
            return done({ ...state, dares }, "Dares are on: when they're punished they may take one for half the punishment.");
        }
        case "dodare":
        case "dared":
        case "reroll":
        case "alerts": return refuse("That one is only for the wearer.");
        case "safeword": return refuse("Only the wearer can use the safeword.");
        case "permit":
        case "revoke":
        case "keyholder":
        case "petserver":
        case "config": return refuse("!config is for your keyholders; yours is !set.");
        case "set":
        case "health":
        case "backup":
        case "try": return refuse("That one is only for the wearer.");
        case "gag": {
            const denied = need("gag");
            if (denied) return denied;
            if (!lock) return softGag();
            // changing what a locked wearer has on is an adjustment, and it never touches the timer
            const deniedAdjust = need("adjust");
            if (deniedAdjust) return deniedAdjust;
            const gag = { ...resolveLayers(styles, config.defaultGag, ctx.rng), intensity: lock.gag.intensity, creep: lock.gag.creep };
            const ignored = durationMs ? " The time was ignored: the lock keeps its own timer." : "";
            return done({ ...state, lock: { ...lock, gag } }, `Locked gag changed.${ignored}`);
        }
        case "ungag": {
            const denied = need("release");
            if (denied) return denied;
            if (!lock && !casualGags(state, now).length) return refuse("Not gagged.");
            // every casual gag goes, not only this chat's: one left running elsewhere can't be seen from here
            return letOut("Released.", () => ({ ...releaseLock(state, "keyholder", now), soft: [] }));
        }
        case "unlock":
            return need("release") ?? (lock ? letOut("Unlocked.", () => releaseLock(state, "keyholder", now)) : refuse("Nothing is locked."));
        case "lock":
        case "helpless": {
            const denied = need(name === "lock" ? "lock" : "helpless");
            if (denied) return denied;
            if (lock) return refuse("Already locked.");
            const result = newLock(name === "lock" ? "strict" : "helpless", id, command.padlock ?? (durationMs ? "both" : "keyholder"));
            if (!result.ok) return refuse(result.reason);
            const outcome = done({ ...state, lock: result.value }, describeState({ ...state, lock: result.value }, place, now, true));
            // a message carrying a combination is hidden from the wearer's desktop
            return command.padlock === "code" ? { ...outcome, hide: true } : outcome;
        }
        case "allow": {
            const denied = need("restrain");
            if (denied) return denied;
            const allowed = Math.min(100, (state.allowed ?? 0) + command.value!);
            return done({ ...state, allowed }, `${plural(allowed, "message")} allowed.`);
        }
        case "phrase":
        case "unphrase": {
            const denied = need("rules");
            if (denied) return denied;
            const phrase = command.text!;
            const others = (state.phrases ?? []).filter(p => plainPhrase(p) !== plainPhrase(phrase));
            const phrases = name === "phrase" ? [...others, phrase].slice(-40) : others;
            return done({ ...state, phrases }, "Phrasebook updated.");
        }
        case "kneel": {
            const denied = need("punish");
            if (denied) return denied;
            if (command.toggle === false) return done(dropTimed(state, e => e.type === "kneel"), "Up you get.");
            const next = startKneeling(state, command.text!, durationMs!, now);
            return done(next, `Kneeling for ${formatDuration(Math.min(durationMs!, KNEEL_MAX_MS))}.`);
        }
        case "ok":
        case "deny": {
            const denied = need("restrain");
            if (denied) return denied;
            return state.held?.some(h => h.n === command.value)
                ? { state, reply: "", review: { n: command.value!, ok: name === "ok" } }
                : refuse("Nothing is waiting under that number.");
        }
        case "kennel": {
            const denied = need("punish");
            if (denied) return denied;
            if (command.toggle === false) return done(dropTimed(state, e => e.type === "pin" && e.pin === "kennel"), "Kennel open.");
            const channelId = command.channelId ?? place.channelId;
            return done(pin(state, "kennel", channelId, durationMs!, now),
                `Kept in <#${channelId}> for ${formatDuration(Math.min(durationMs!, KENNEL_MAX_MS))}.`);
        }
        case "leash": {
            const denied = need("restrain");
            if (denied) return denied;
            const on = command.toggle ?? pinnedTo(state, now)?.pin !== "leash";
            return on ? done(pin(state, "leash", place.channelId, LEASH_MS, now), "Leashed here.")
                : done(dropTimed(state, e => e.type === "pin" && e.pin === "leash"), "Leash off.");
        }
        case "tug":
            return need("restrain") ?? { state, reply: "Tugged.", tug: { channelId: place.channelId, guildId: place.guildId ?? undefined } };
        case "mummify": {
            const denied = need("restrain");
            if (denied) return denied;
            if (command.toggle === false) return done(dropTimed(state, isWrapping), "Unwrapped.");
            return done(mummify(state, durationMs!, now), `Wrapping one item every ${formatDuration(Math.max(durationMs!, MINUTE))}.`);
        }
        case "petname":
        case "statustext": {
            const denied = need("rename");
            if (denied) return denied;
            const key = name === "petname" ? "petName" : "statusText";
            const text = command.toggle === false ? undefined : command.text;
            const what = name === "petname" ? "Pet name" : "Status";
            return done({ ...state, [key]: text }, `${what} ${text ? "set" : "cleared"}.`);
        }
        case "presence": {
            const denied = need("rename");
            if (denied) return denied;
            const presence = command.toggle === false ? undefined : command.presence;
            return done({ ...state, presence }, presence ? `Presence kept on ${presence}.` : "Presence is theirs again.");
        }
        case "bio": {
            const denied = need("rename");
            if (denied) return denied;
            const bioText = command.toggle === false ? undefined : command.text;
            return done({ ...state, bioText }, `Bio ${bioText ? "set" : "cleared"}.`);
        }
        case "pet":
        case "scold": {
            const denied = need(name === "pet" ? "adjust" : "punish");
            if (denied) return denied;
            if (name === "scold") return { state, reply: "Scolded.", praise: name };
            const next = fed(state, now);
            const level = meterLevel(next, now);
            return { state: next, reply: level === undefined ? "Petted." : `Petted. Their attention bar is at ${level}%.`, praise: name };
        }
        case "noise": {
            const denied = need("restrain");
            if (denied) return denied;
            const noise = command.toggle === false ? undefined : command.noise;
            return done({ ...state, noise }, noise ? `Under their earmuffs: ${NOISE_NAMES[noise as keyof typeof NOISE_NAMES]}.` : "Their noise is their own choice again.");
        }
        case "actions": {
            const denied = need("rules");
            if (denied) return denied;
            const actions = command.toggle === false ? undefined : command.text!.split(",").map(a => a.trim()).filter(Boolean);
            // the words are never repeated back
            return done({ ...state, actions, ownActions: ctx.own && actions ? true : undefined },
                actions ? `${plural(actions.length, "action")}: one ends each of their messages.` : "No more actions.");
        }
        case "mystery": {
            const denied = need("rules");
            if (denied) return denied;
            if (command.toggle === false) return done({ ...state, mystery: undefined }, "No more mystery rule.");
            if (state.mystery && !state.mystery.shown) return refuse("A mystery rule is already running.");
            return done({ ...state, mystery: newMystery(ctx.rng) }, "A mystery rule is on. Breaking it is a strike; it shows after three.");
        }
        case "pettype": {
            const denied = need("restrain") ?? need("rules");
            if (denied) return denied;
            const kind = command.toggle === false ? undefined : command.petType;
            const result = changeRestraints(state, [["cursor", !!kind]], now);
            if (!kind) {
                if (!state.petType) return refuse("They aren't any kind of pet.");
                return done({ ...result.state, petType: undefined, pack: undefined, accessories: undefined, cursor: result.state.restraints.cursor ? result.state.cursor : undefined },
                    ["No more pet type.", ...result.refused].join(" "));
            }
            return done({ ...result.state, petType: kind, pack: kind, accessories: petAccessoriesFor(config.petAccessories, kind), cursor: PET_KINDS[kind].cursor },
                `They're a ${kind} now: speech, ears, tail and pointer.`);
        }
        case "meter": {
            const denied = need("restrain");
            if (denied) return denied;
            const meter = command.toggle === false ? undefined : { level: 100, at: now };
            return done({ ...state, meter }, meter ? "Their attention bar is on: it drains in two hours, and !pet fills it." : "Attention bar off.");
        }
        case "collar": {
            const wearing = state.collar;
            const { level } = command;
            // whoever put it on is the only one who can take it off, and needs no permission to
            if (wearing && !holdsCollar(state, id) && !ctx.own) return refuse(`Only ${owners()} can take that collar off.`);
            if (command.tight) {
                const denied = command.toggle === false ? notHolder() : holderMay("restrain");
                if (denied) return denied;
                const collarTight = command.toggle === false ? undefined : command.amount ?? 1;
                return dressed({ ...state, collarTight }, collarTight ? `Collar tightened to ${collarTight}.` : "Collar loosened.");
            }
            // a time never takes it off: "!collar 1h" while wearing is refused below
            if (!(command.toggle ?? (!wearing || !!level || !!durationMs))) {
                return wearing ? done({ ...state, ...noCollar() }, "Collar off.") : refuse("There's no collar on.");
            }
            if (wearing) {
                if (!level || level === (state.collarLevel ?? "leather")) return refuse(`Your collar is already on, until ${chatTime(state.collarUntil!)}.`);
                const left = pathLeft(state, level, now);
                if (left) return refuse(`A ${level} collar isn't earned yet: another ${formatDuration(Math.max(MINUTE, left))} in this one.`);
                const collarProof = proofFor(state, level, ctx.own && wearing === id);
                const collarRules = level === "custom" ? state.collarRules : undefined;
                return dressed({ ...state, collarLevel: level, collarProof, collarRules }, `Your collar is ${level} now.`);
            }
            const denied = need("restrain");
            if (denied) return denied;
            // with a vow, it waits for the wearer to type it. Not for a collar of your own while you're held: a vow of
            // your choosing goes out clear
            const vow = state.vows?.[id] ?? (config.vow && !config.vow.startsWith("!") ? config.vow : undefined);
            const line = ctx.own && wordsHeld(state, now) ? undefined : vow;
            if (line) {
                const co = pairedOwner(config.collarPair, id, config.holders);
                const pendingCollar = { by: id, line, level, ms: durationMs, channelId: place.channelId, until: now + VOW_MS, own: ctx.own, co };
                return done({ ...state, pendingCollar }, `Collar offered: it closes when they type the vow here, within ${formatDuration(VOW_MS)}.`);
            }
            const next = putCollar(state, id, level, durationMs, now, collarCap, ctx.own, pairedOwner(config.collarPair, id, config.holders));
            return dressed(next, `Collared with ${level ?? "leather"}. Only you can take it off; it falls off by itself ${chatTime(next.collarUntil!)}.${next.collarProof ? " Their safeword leaves it on." : ""}`);
        }
        case "attention":
        case "greeting":
        case "program": {
            // a missed call is a strike; a greeting and drone lines bind what they say
            const denied = command.toggle === false ? notHolder() : holderMay(name === "attention" ? "punish" : "restrain");
            if (denied) return denied;
            if (name === "attention") {
                const title = state.keyRules?.title ?? config.lockDefaults("strict").rules.title;
                const until = now + Math.min(CALL_MAX_MS, durationMs ?? CALL_MS.attention);
                const call = { kind: "attention" as const, phrase: title ? `yes ${title}` : "yes", by: id, channelId: place.channelId, until };
                return done({ ...state, call }, `Attention! Answer here with "yes" and your title, before ${chatTime(until)}.`);
            }
            const off = command.toggle === false;
            // the words are never repeated back
            if (name === "greeting") {
                return done({ ...state, greeting: off ? undefined : command.text, greetedOn: undefined }, off ? "Greeting dropped." : "Greeting set.");
            }
            const lines = off ? undefined : [...(state.droneLines ?? []).filter(line => line !== command.text), command.text!].slice(-PROGRAM_LIMIT);
            return done({ ...state, droneLines: lines }, off ? "Programming cleared." : "Drone line added.");
        }
        case "repeat": {
            const denied = need("punish");
            if (denied) return denied;
            const until = now + CALL_MS.repeat;
            const call = { kind: "repeat" as const, phrase: command.text!, by: id, channelId: place.channelId, until };
            return done({ ...state, call }, `Repeat it here before ${chatTime(until)}.`);
        }
        case "curfew": {
            const denied = need("rules");
            if (denied) return denied;
            if (command.toggle === false) return done({ ...state, keyCurfew: undefined }, "Curfew lifted.");
            const { windows, errors } = parseSchedule(command.text!);
            if (errors.length || !windows.length || windows.some(w => w.layers.length))
                return refuse("A curfew looks like 23:00-07:00, or mon-fri 22:00-06:00.");
            const until = now + Math.min(LONGEST_MS, config.lockDefaults("strict").hardMs);
            return done({ ...state, keyCurfew: { text: command.text!, until } }, `Curfew set until ${chatTime(until)}.`);
        }
        case "pass": {
            const denied = need("restrain");
            if (denied) return denied;
            if (!effectiveRestraints(state, now).spreader) return refuse("There's no spreader bar on.");
            return done({ ...state, pass: true }, "They may move once.");
        }
        case "letter":
        case "words": {
            const denied = need("rules");
            if (denied) return denied;
            const off = command.toggle === false;
            if (name === "letter") {
                return done({ ...state, letter: off ? undefined : command.text!.toLowerCase() }, off ? "Letter given back." : "Letter chosen.");
            }
            // the words are never repeated back
            const wordPool = off ? undefined : [...new Set(command.text!.toLowerCase().split(/\s+/))].slice(0, 50);
            return done({ ...state, wordPool }, off ? "Word list cleared." : "Word list set.");
        }
        case "count": {
            const denied = need("punish");
            if (denied) return denied;
            if (command.toggle === false) return done({ ...state, counting: undefined }, "Counting stopped.");
            const to = Math.min(500, command.value!);
            return done(startCount(state, id, to, now), `Count to ${to} in our DM, one number a message.`);
        }
        case "lines": {
            const denied = need("punish");
            if (denied) return denied;
            if (command.toggle === false) return done({ ...state, penance: undefined }, "Lines let off.");
            const count = Math.min(100, command.value!);
            return done(startLines(state, command.text!, count, id, now), `${count} lines to write.`);
        }
        case "wheel": {
            const denied = need("punish");
            if (denied) return denied;
            if (command.toggle === false) return done({ ...state, wheel: undefined }, "Wheel emptied.");
            if (command.punishments) return done({ ...state, wheel: command.punishments }, `${command.punishments.length} on the wheel.`);
            if (!state.wheel?.length) return refuse("The wheel is empty: fill it first, like !wheel hood count.");
            // whoever may not use toys draws from the rest
            const wheel = perms.toys ? state.wheel : state.wheel.filter(p => !isRunningToy(p));
            if (!wheel.length) return refuse("Only toys are on the wheel, and you don't have the toys permission.");
            const drawn = wheel[Math.floor(ctx.rng() * wheel.length)];
            return done(handedBy(state, land(state, drawn, now + WHEEL_PUNISH_MS, now, ctx.rng, id), id, [drawn]), `The wheel says: ${PUNISHMENT_LABELS[drawn]}.`);
        }
        case "deck":
        case "draw": {
            const denied = need("rules");
            if (denied) return denied;
            if (name === "deck") return done({ ...state, deck: command.punishments }, "Deck set.");
            if (!command.toggle) return done({ ...state, draw: undefined }, "No more daily draws.");
            const until = now + Math.min(LONGEST_MS, config.lockDefaults("strict").hardMs);
            return done({ ...state, draw: state.draw ?? { until } }, `Daily draw on until ${chatTime(state.draw?.until ?? until)}.`);
        }
        case "allowance": {
            const denied = need("rules");
            if (denied) return denied;
            const off = command.toggle === false;
            if (off && !command.kind) return done({ ...state, allowance: undefined }, "Allowance lifted.");
            const until = now + Math.min(LONGEST_MS, config.lockDefaults("strict").hardMs);
            const allowance = { ...state.allowance, [BUDGET_FIELDS[command.kind!]]: off ? undefined : command.value, until };
            return done({ ...state, allowance }, "Allowance updated.");
        }
        case "talk":
        case "volume": {
            const denied = need("restrain");
            if (denied) return denied;
            return name === "talk"
                ? done({ ...state, talkMinutes: command.value }, `Talk budget: ${command.value} minutes an hour.`)
                : done({ ...state, muffleLevel: command.value }, `Muffled ears at ${command.value}%.`);
        }
        case "colour": {
            const denied = notHolder();
            if (denied) return denied;
            const collarColour = command.toggle === false ? undefined : command.colour;
            return dressed({ ...state, collarColour }, collarColour ? "Collar coloured." : "Colour taken off.");
        }
        case "style": {
            const denied = notHolder();
            if (denied) return denied;
            const collarStyle = command.toggle === false ? undefined : command.style;
            const rings = collarStyle ? EARNED_STYLES[collarStyle] ?? 0 : 0;
            if ((state.ringsFilled ?? 0) < rings) return refuse(`That one is earned: ${plural(rings, "full obedience ring")}, and they have ${state.ringsFilled ?? 0}.`);
            return dressed({ ...state, collarStyle }, collarStyle ? `Collar style: ${collarStyle}.` : "Plain collar again.");
        }
        case "nametag": {
            const denied = notHolder();
            if (denied) return denied;
            // the words are never repeated back
            const collarName = command.toggle === false ? undefined : command.text;
            return done({ ...state, collarName }, collarName ? "Tag engraved." : "Tag wiped.");
        }
        case "tone": {
            const denied = notHolder();
            if (denied) return denied;
            if (command.tone === "rattle") {
                const rattle = command.toggle !== false;
                return done({ ...state, rattle }, `Chain rattle ${rattle ? "on" : "off"}.`);
            }
            const bellTone = command.toggle === false ? undefined : command.tone as BellTone | undefined;
            return done({ ...state, bellTone }, bellTone ? `Bell tone: ${bellTone}.` : "The usual bell again.");
        }
        case "zap": return need("punish") ?? { state, reply: "Zapped.", zap: true };
        case "gagrule": {
            // rewriting a gag they're locked in changes what's on them, like swapping it
            const denied = need("gag") ?? (lock?.gag.layers.includes("built") ? need("adjust") : null);
            if (denied) return denied;
            const gagRules = command.toggle === false ? undefined : command.pairs;
            return done({ ...state, gagRules }, gagRules ? `Their gag has ${plural(gagRules.length, "rule")}. !gag built puts it on.` : "Gag rules cleared.");
        }
        case "keep": {
            // leaving words readable loosens every gag
            const denied = need("adjust");
            if (denied) return denied;
            const keep = command.toggle === false ? undefined : [...new Set(command.text!.toLowerCase().split(/\s+/))].slice(0, 30);
            return done({ ...state, keep }, keep ? "Those words stay readable." : "Nothing is kept readable.");
        }
        case "mytitle": {
            const denied = need("rules");
            if (denied) return denied;
            const { [id]: before, ...others } = state.myTitles ?? {};
            const myTitles = command.toggle === false ? others : { ...others, [id]: command.text! };
            // the words are never repeated back
            return done({ ...state, myTitles }, command.toggle === false ? "Your title is dropped." : "Messages in our DM need your title.");
        }
        case "titles": {
            const denied = need("rules");
            if (denied) return denied;
            const titlePool = command.toggle === false ? undefined : command.text!.split(",").map(t => t.trim()).filter(Boolean);
            return done({ ...state, titlePool, dayTitle: undefined }, titlePool ? "A title is drawn from those each morning." : "No more daily titles.");
        }
        case "whisper": {
            const denied = need("rules");
            if (denied) return denied;
            if (command.toggle === false) return done({ ...state, clearWords: undefined }, "No more clear words.");
            const perHour = command.value!;
            return done({ ...state, clearWords: { perHour, by: id, used: state.clearWords?.used } },
                `They may say ${plural(perHour, "word")} an hour clearly, by putting ~ in front of each.`);
        }
        case "pack": {
            const denied = need("rules");
            if (denied) return denied;
            const pack = command.toggle === false ? undefined : command.pack;
            return done({ ...state, pack }, pack ? `Speech pack: ${pack}.` : "Speech pack off.");
        }
        case "sounds": {
            const denied = need("rules");
            if (denied) return denied;
            const sounds = command.toggle === false ? undefined : command.text!.split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
            // the names are never repeated back
            return done({ ...state, sounds }, sounds ? `A soundboard voice may play ${plural(sounds.length, "sound")}.` : "A soundboard voice may play any sound.");
        }
        case "show": {
            const denied = need("restrain");
            if (denied) return denied;
            const ms = Math.min(durationMs ?? SHOW_MS, SHOW_MAX_MS);
            return done({ ...state, shownUntil: now + ms }, `Pictures show for ${formatDuration(ms)}.`);
        }
        case "cursor": {
            const denied = need("restrain");
            if (denied) return denied;
            const on = command.toggle !== false;
            const result = changeRestraints(state, [["cursor", on]], now);
            if (!on && result.refused.length) return refuse(result.refused.join(" "));
            return done({ ...result.state, cursor: on ? command.cursor : undefined }, on ? `A ${command.cursor} for a pointer.` : "Their pointer is their own again.");
        }
        case "card": return done(state, ownershipCard(state, now, looks));
        case "care": {
            const denied = need("restrain");
            if (denied) return denied;
            if (command.toggle === false)
                return state.care ? notTheirs(state.care, true) ?? done({ ...state, care: undefined }, "Care meters are put away.") : refuse("There are no care meters.");
            if (state.care) return refuse("Care meters are already running.");
            return done({ ...state, care: newCare(id, now) }, "Care meters are on: !feed, !water and !play top them up.");
        }
        case "feed": case "water": case "play": {
            const denied = need("adjust");
            if (denied) return denied;
            if (!state.care) return refuse("There are no care meters.");
            const kind = name === "feed" ? "food" : name === "water" ? "water" : "play";
            const care = topUp(state.care, kind, now, config.careDrainHours);
            return done({ ...state, care }, `${name === "feed" ? "Fed" : name === "water" ? "Watered" : "Played with"}: ${kind} is at ${care[kind]}%.`);
        }
        case "naming": {
            const denied = need("rename");
            if (denied) return denied;
            if (command.toggle === false)
                return state.naming ? notTheirs(state.naming, true) ?? done({ ...state, naming: undefined }, "Naming day is off.") : refuse("No naming day is waiting.");
            if (state.naming) return refuse("A naming day is already waiting for their pick.");
            // the names are never said back
            return done({ ...state, naming: { names: command.names!, by: id, channelId: place.channelId } },
                `Naming day: ${command.names!.length} names are waiting. They react 1️⃣, 2️⃣ or 3️⃣ on your message to pick one.`);
        }
        case "trick": {
            const denied = need("rules");
            if (denied) return denied;
            if (state.call) return refuse("A call is already waiting.");
            const until = now + CALL_MS.repeat;
            return done({ ...state, call: { kind: "trick", phrase: command.text!, by: id, channelId: place.channelId, until } },
                `Trick time: **${command.text}**. They answer with that one word before ${chatTime(until)}.`);
        }
        case "nap": {
            const denied = need("restrain");
            if (denied) return denied;
            if (command.toggle === false)
                return state.nap ? notTheirs(state.nap, true) ?? done({ ...state, nap: undefined }, "Nap time is over.") : refuse("They aren't napping.");
            const until = now + Math.min(HARD_MAX_MS, durationMs!);
            return done({ ...state, nap: { until, by: id } }, `Nap time until ${chatTime(until)}: curled up and drowsy.`);
        }
        case "statue": {
            const denied = need("restrain");
            if (denied) return denied;
            const posed = state.statue;
            if (command.toggle === false)
                return posed ? notTheirs(posed, true) ?? done({ ...dropTimed(state, isPose(posed)), statue: undefined }, "The statue may move again.") : refuse("They aren't posing.");
            if (posed && now < posed.until) return refuse("They are already on display.");
            const until = now + Math.min(HARD_MAX_MS, durationMs!);
            const timed = (["silenced", "stayput"] as const).filter(key => !state.restraints[key])
                .map(restraint => ({ type: "restraint" as const, restraint, until, source: "command" as const }));
            const next = { ...state, timed: [...state.timed ?? [], ...timed], statue: { since: now, until, by: id } };
            return done(next, plaqueCard(next, now, effectiveRestraints(next, now), shownName));
        }
        case "ootd": return refuse("Only they log what they wear.");
        case "higher": case "lower": case "guess": case "escape": return refuse("That's theirs to answer.");
        case "double": {
            const denied = need("adjust");
            if (denied) return denied;
            const task = lock?.task;
            if (!lock || !task) return refuse("There's no task.");
            if (task.double) return refuse("Double or nothing is once a task.");
            return done({ ...state, lock: { ...lock, task: { ...task, double: "offered" } } }, "Double or nothing is on the table: they answer !double.");
        }
        case "bed": {
            if (command.toggle === false) return done({ ...state, bed: undefined }, "The bed is cleared.");
            const item = command.text!;
            if (state.bed?.includes(item)) return refuse("That's already in the bed.");
            return done({ ...state, bed: [...state.bed ?? [], item] }, `${BED[item]} added to their bed.`);
        }
        case "capture": {
            const denied = need("restrain");
            if (denied) return denied;
            const held = state.capture;
            if (command.toggle === false)
                return held ? notTheirs(held, true) ?? done({ ...dropTimed(state, isCaptured(held)), capture: undefined }, "The hero is let go.") : refuse("Nobody is captured.");
            if (held && now < held.until) return refuse("They are already captured.");
            const until = now + Math.min(HARD_MAX_MS, durationMs!);
            const timed = CAPTURE_PIECES.filter(key => !state.restraints[key])
                .map(restraint => ({ type: "restraint" as const, restraint, until, source: "command" as const }));
            return done({ ...state, timed: [...state.timed ?? [], ...timed], capture: { since: now, until, by: id, tries: ESCAPE_TRIES } },
                `🦹 **Captured!** The hero is held until ${chatTime(until)}. ${ESCAPE_TRIES} tries at !escape.`);
        }
        case "hilo": {
            const denied = need("adjust");
            if (denied) return denied;
            if (command.toggle === false)
                return state.hilo ? notTheirs(state.hilo, true) ?? done({ ...state, hilo: undefined }, "The dice are put away.") : refuse("There's no game.");
            if (!lock || lock.remainingMs === null) return refuse("This plays for time on a timed lock, and there isn't one.");
            if (state.hilo) return refuse("A game is already waiting.");
            // a wrong answer adds the stake, so it comes out of what they may still add; a right one takes the same
            const stake = Math.min(durationMs!, config.sharedCapMs - (lock.addedBy[id]?.ms ?? 0));
            if (stake <= 0) return refuse("You've added as much as you can to this lock.");
            const shown = die(ctx.rng);
            return done({ ...state, hilo: { shown, ms: stake, by: id } },
                `🎲 The die shows **${shown}**. They answer !higher or !lower: right takes ${formatDuration(stake)} off, wrong adds it.`);
        }
        case "guessgame": {
            const denied = need("adjust");
            if (denied) return denied;
            const open = state.guess;
            if (command.toggle === false) {
                if (!open) return refuse("There's no guessing game.");
                return notTheirs(open, true) ?? done({ ...state, lock: lock && { ...lock, hiddenTimer: open.wasHidden }, guess: undefined }, "The guessing game is off.");
            }
            if (!lock || lock.remainingMs === null) return refuse("This plays for time on a timed lock, and there isn't one.");
            if (open) return refuse("A guessing game is already waiting.");
            return done({ ...state, lock: { ...lock, hiddenTimer: true }, guess: { ms: durationMs!, by: id, wasHidden: lock.hiddenTimer } },
                `The timer is hidden. They get one !guess at the time left: the closer, the more of ${formatDuration(durationMs!)} comes off.`);
        }
        case "coowner": {
            // only whoever put the collar on shares it: the other can take it off as well, so it is theirs alone to give
            if (!state.collar) return refuse("Your collar has to be on them first.");
            if (state.collar !== id) return refuse(`Only <@${state.collar}> can name a second owner.`);
            const denied = need("restrain");
            if (denied) return denied;
            // off takes away the latest one named
            if (command.toggle === false) {
                if (state.collarCo2) return done({ ...state, collarCo2: undefined }, "The last co-owner is off their collar.");
                return state.collarCo ? done({ ...state, collarCo: undefined }, "Their collar has one owner again.") : refuse("There's no second owner.");
            }
            const other = command.coOwner!;
            if (other === state.collarCo || other === state.collarCo2) return refuse("They own this collar already.");
            if (state.collarCo && state.collarCo2) return refuse("Both co-owner slots are taken: `!coowner off` first.");
            if (other === id || !config.holders?.includes(other)) return refuse("The second owner has to be another of their keyholders.");
            // their days in this collar start now, not when it went on
            const known = state.collarDays?.[other];
            const collarDays = { ...state.collarDays, [other]: { ms: known?.ms ?? 0, since: known?.since ?? now, at: now } };
            return done(logOwner({ ...state, ...state.collarCo ? { collarCo2: other } : { collarCo: other }, collarDays }, `<@${id}> named <@${other}> a second owner`, now), `<@${other}> owns this collar too now, until it comes off.`);
        }
        case "mine": return done(state, mineCard(state, id));
        case "jingle": {
            const { [id]: _, ...others } = state.jingles ?? {};
            const jingles = command.toggle === false ? others : { ...others, [id]: command.text! };
            return done({ ...state, jingles: Object.keys(jingles).length ? jingles : undefined },
                command.toggle === false ? "Your jingle is gone." : "That's your jingle: it plays when you message them.");
        }
        case "gagwheel": {
            const denied = need("gag");
            if (denied) return denied;
            const options = styles.length ? [...styles] : [...GAG_IDS].filter(gag => gag !== "built");
            const picked = options[Math.floor(ctx.rng() * options.length)];
            // it goes on exactly as a named gag would, with all that asks of them
            const inner = act({ ...ctx, command: { name: "gag", styles: [picked], ...durationMs ? { durationMs } : {} } });
            if (inner.refused) return inner;
            return { ...inner, reply: `🎡 The wheel stops on **${getGag(picked)?.label ?? picked}**. ${inner.reply}`.trim(), wheel: { options, picked } };
        }
        case "riddle": {
            const denied = need("adjust");
            if (denied) return denied;
            const open = state.riddle;
            if (command.toggle === false)
                return open ? notTheirs(open, true) ?? done({ ...state, riddle: undefined }, "Riddle put away.") : refuse("No riddle is open.");
            const asked = command.riddle;
            if (!asked) return open ? done(state, `A riddle is open: ${plural(open.tries, "try", "tries")} left.`) : refuse("No riddle is open.");
            if (!lock || lock.remainingMs === null) return refuse("A riddle takes time off a timed lock, and there isn't one.");
            if (open) return refuse("A riddle is already open.");
            // neither the riddle nor its answer is ever said back
            return {
                ...done({ ...state, riddle: { ...asked, ms: durationMs!, by: id, tries: RIDDLE_TRIES } }, `Riddle set: solving it takes ${formatDuration(durationMs!)} off.`),
                private: asked.question
            };
        }
        case "mysterybox": {
            const denied = need("restrain");
            if (denied) return denied;
            if (command.toggle === false)
                return state.box?.mystery ? done({ ...state, box: undefined }, "The box is put away.") : refuse("No mystery box is waiting.");
            if (state.box) return refuse("A box is already waiting.");
            const mystery = ctx.rng() < RARE_ODDS ? "rare" as const : "common" as const;
            const pool: Restraint[] = [...mystery === "rare" ? RARE_PIECES : COMMON_PIECES];
            const draw = () => pool.splice(Math.floor(ctx.rng() * pool.length), 1)[0];
            const restraints = mystery === "rare" ? [draw(), draw()] : [draw()];
            const at = now + Math.min(HARD_MAX_MS, durationMs!);
            // what's inside, and how rare it is, is said only when it opens
            return done({ ...state, box: { at, restraints, mystery } }, `A mystery box is waiting. It opens ${chatTime(at)}.`);
        }
        case "owned": {
            const denied = command.toggle ? holderMay("rename") : notHolder();
            if (denied) return denied;
            return done({ ...state, owned: command.toggle || undefined },
                command.toggle ? "Their status now says whose they are." : "That status line is gone.");
        }
        case "dare": {
            if (command.toggle === false) return need("punish") ?? done({ ...state, dare: undefined }, "The dare is called off.");
            const offMs = command.durationMaxMs;
            const denied = need(offMs ? "adjust" : "punish");
            if (denied) return denied;
            if (state.dare) return refuse("A dare is already running.");
            if (!lock && !state.soft.some(g => !g.expiresAt || g.expiresAt > now)) return refuse("A dare needs a gag on them first.");
            const ms = Math.min(durationMs!, HARD_MAX_MS);
            // the reward is never more than the dare itself
            const dare = { until: now + ms, by: id, strikes: lock?.strikes ?? 0, offMs: offMs && Math.min(offMs, ms) };
            return done({ ...state, dare }, `Dare: stay gagged without a strike for ${formatDuration(ms)}.`);
        }
        case "jar": {
            const denied = need("punish");
            if (denied) return denied;
            if (command.action === "empty")
                return state.jar ? done({ ...state, jar: { ...state.jar, count: 0 } }, "Jar emptied.") : refuse("There's no jar.");
            if (command.toggle === false) return done({ ...state, jar: undefined }, "The jar is put away.");
            const jar = { every: command.value!, count: state.jar?.count ?? 0 };
            return done({ ...state, jar }, `Penalty jar: every ${jar.every} strikes brings corner time and gear.`);
        }
        case "struggle": {
            const denied = need("restrain");
            if (denied) return denied;
            if (command.toggle === undefined) return refuse("Only the wearer struggles. Send !struggle on or off.");
            const struggle = command.toggle ? { ...state.struggle, allowed: true, by: id } : undefined;
            return done({ ...state, struggle }, command.toggle ? "They may struggle, once every ten minutes." : "No more struggling.");
        }
        case "quiet": {
            const others = (state.quiet ?? []).filter(other => other !== id);
            const on = command.toggle ?? !state.quiet?.includes(id);
            return done({ ...state, quiet: on ? [...others, id] : others },
                on ? "Quiet on: I'll react to your commands instead of replying." : "Quiet off.");
        }
        case "macro": {
            const mine = config.macros ?? {};
            const { action, macroName: called = "" } = command;
            if (action === "list") return done(state, `You have ${plural(Object.keys(mine).length, "macro")} saved here.`);
            const known = Object.hasOwn(mine, called) ? mine[called] : undefined;
            if (action === "copy") {
                if (!known) return refuse("There's no macro by that name.");
                const to = command.recipient!;
                if (to === id || !config.holders?.includes(to)) return refuse("That isn't one of their keyholders.");
                return { ...done(state, "Macro copied."), macroCopy: { to, name: called, lines: known } };
            }
            if (action === "save") {
                if (!known && Object.keys(mine).length >= MACRO_LIMIT) return refuse(`No more than ${MACRO_LIMIT} macros.`);
                return { ...done(state, "Macro saved."), macros: { ...mine, [called]: command.lines! } };
            }
            if (!known) return refuse("There's no macro by that name.");
            if (action === "delete") {
                const { [called]: _, ...rest } = mine;
                return { ...done(state, "Macro deleted."), macros: rest };
            }
            const commandsInIt = known.map(parseCommand).flatMap(line => line?.ok ? [line.command] : []);
            return { ...done(state, ""), run: commandsInIt };
        }
        case "outfit": {
            const words = command.text!.split(" ");
            const saving = words.length > 1;
            const called = words[words.length - 1];
            const total = called.toLowerCase() === "total";
            const denied = need(total && !saving ? "helpless" : "restrain");
            if (denied) return denied;
            const known = savedOutfit(called);
            if (saving) {
                // your own outfits are never written over
                if (total || called.startsWith("__") || (known && !known.by)) return refuse("That name is taken. Pick another.");
                const worn = activeGag(state, place, now)?.gag;
                const kept: Outfit = {
                    layers: [...worn?.layers ?? []], intensity: worn?.intensity ?? config.intensity,
                    restraints: { ...state.restraints }, by: id
                };
                return { ...done(state, "Outfit saved."), preset: [called, kept] };
            }
            if (total) {
                if (!durationMs) return refuse("Total lockdown needs a time, like !outfit total 30m.");
                const until = now + Math.min(HARD_MAX_MS, durationMs);
                const timed = TOTAL_OUTFIT.map((restraint): Effect => ({ type: "restraint", restraint, until, source: "command" }));
                return done({ ...state, timed: [...state.timed ?? [], ...timed] }, `Total lockdown for ${formatDuration(until - now)}.`);
            }
            if (!known) return refuse("There's no outfit by that name.");
            const wanted = { ...noRestraints(), ...known.restraints };
            const result = changeRestraints(state, RESTRAINTS.map(key => [key, wanted[key]]), now);
            const gagged = !lock && perms.gag && known.layers.length;
            const next = gagged
                ? putSoftGag(result.state, { layers: [...known.layers], intensity: known.intensity, scope: { kind: "channel", id: place.channelId } })
                : result.state;
            return done(next, ["Outfit on.", ...result.refused].join(" "));
        }
        case "pair": {
            const denied = need("restrain");
            if (denied) return denied;
            if (command.toggle === false) return done({ ...state, pairs: undefined }, "Nothing is paired now.");
            const [first, second] = command.restraints!;
            const others = (state.pairs ?? []).filter(pair => !(pair.includes(first) && pair.includes(second)));
            if (others.length >= PAIR_LIMIT) return refuse(`No more than ${PAIR_LIMIT} pairs.`);
            return done({ ...state, pairs: [...others, [first, second]] },
                `${RESTRAINT_NAMES[first]} and ${RESTRAINT_NAMES[second]} now come off only together.`);
        }
        case "box": {
            const denied = need("restrain");
            if (denied) return denied;
            if (command.toggle === false) return done({ ...state, box: undefined }, "The box is put away.");
            if (state.box) return refuse("A box is already waiting.");
            const at = now + Math.min(HARD_MAX_MS, durationMs!);
            // what's inside is never said
            return done({ ...state, box: { at, restraints: command.restraints! } }, `A box is waiting. It opens ${chatTime(at)}.`);
        }
        case "weekend": {
            const denied = need("restrain");
            if (denied) return denied;
            if (command.toggle === false) return done({ ...state, weekend: undefined }, "No more weekend outfit.");
            const known = savedOutfit(command.text!);
            if (!known) return refuse("There's no outfit by that name.");
            const weekend = RESTRAINTS.filter(key => known.restraints[key]);
            return done({ ...state, weekend }, `${plural(weekend.length, "piece")} ${weekend.length === 1 ? "goes" : "go"} on every weekend.`);
        }
        case "bedtime": {
            const denied = need("rules");
            if (denied) return denied;
            if (command.toggle === false) return done({ ...state, bedtime: undefined }, "No more bedtime.");
            const { windows, errors } = parseSchedule(command.text!);
            if (!windows.length || errors.length) return refuse("!bedtime needs hours like 23:00-07:00.");
            return done({ ...state, bedtime: command.text }, "Bedtime set: in those hours only keyholder DMs are open.");
        }
        case "wallpaper": {
            const denied = need("adjust");
            if (denied) return denied;
            if (command.toggle === false) return done({ ...state, wallpaper: undefined }, "Wallpaper taken down.");
            if (!ctx.picture || !DISCORD_PICTURE.test(ctx.picture)) return refuse("Attach a picture to !wallpaper.");
            return { ...done({ ...state, wallpaper: id }, "Wallpaper going up."), wallpaper: ctx.picture };
        }
        case "heel": {
            const denied = holderMay("punish");
            if (denied) return denied;
            if (place.dmWith !== id && !ctx.own) return refuse("Send !heel in our DM.");
            const ms = Math.min(durationMs!, HEEL_MAX_MS);
            const next = pin(state, "kennel", place.channelId, ms, now);
            return { ...done(next, `Heel: kept here for ${formatDuration(ms)}.`), tug: { channelId: place.channelId, guildId: place.guildId ?? undefined } };
        }
        case "present": {
            const denied = command.toggle ? holderMay("restrain") : notHolder();
            if (denied) return denied;
            return command.toggle
                ? done({ ...state, presentation: true }, "They present themselves here each time Discord starts.")
                : done({ ...state, presentation: undefined, presentDue: undefined }, "No more presenting.");
        }
        case "mode": {
            // formal is also a set of speaking rules
            const denied = command.toggle === false ? notHolder()
                : holderMay("restrain", ...command.mode === "formal" ? ["rules" as const] : []);
            if (denied) return denied;
            const collarMode = command.toggle === false ? undefined : command.mode;
            return done({ ...state, collarMode }, collarMode ? `Collar mode: ${collarMode}.` : "Collar mode off.");
        }
        case "build": {
            const off = command.toggle === false;
            const denied = off ? notHolder() : holderMay("restrain", ...command.protocol ? ["rules" as const] : []);
            if (denied) return denied;
            if (off) return dressed({ ...state, collarRules: undefined, collarLevel: "leather", collarProof: undefined }, "Their collar is a plain one again.");
            const picked = command.restraints ?? [];
            const choker = picked.includes("choker") ? command.amount ?? 1 : undefined;
            const collarRules = {
                restraints: picked.filter(key => key !== "choker"), protocol: command.protocol ?? [],
                choker: choker && Math.min(3, choker), hold: command.hold
            };
            return dressed({ ...state, collarLevel: "custom", collarRules, collarProof: undefined },
                `Built: ${plural(collarRules.restraints.length + (choker ? 1 : 0), "piece")}, ${plural(collarRules.protocol.length, "protocol rule")}${command.hold ? ", only you loosen" : ""}.`);
        }
        case "vow": {
            const denied = need("restrain");
            if (denied) return denied;
            const { [id]: before, ...others } = state.vows ?? {};
            const off = command.toggle === false;
            // the words are never repeated back
            // dropping it takes back your own offer, never somebody else's
            const pendingCollar = off && state.pendingCollar?.by === id ? undefined : state.pendingCollar;
            return done({ ...state, vows: off ? others : { ...others, [id]: command.text! }, pendingCollar },
                off ? "Your vow is dropped." : "Vow set: your next collar waits until they type it.");
        }
        case "mycolour": {
            const colour = command.toggle === false ? null : command.colour!;
            return { ...done(state, colour ? "Your messages are edged in that colour on their screen." : "Your colour is dropped."), myColour: colour };
        }
        case "gearcolour": {
            const denied = need("restrain");
            if (denied) return denied;
            const gearColours = { ...state.gearColours, [command.gear!]: command.toggle === false ? undefined : command.colour };
            return done({ ...state, gearColours }, command.toggle === false ? "That colour is dropped." : `Their ${command.gear} is coloured.`);
        }
        case "wear": {
            const denied = need("restrain");
            if (denied) return denied;
            const accessories = command.toggle === false
                ? command.accessories ? (state.accessories ?? []).filter(a => !command.accessories!.includes(a)) : []
                : [...new Set([...state.accessories ?? [], ...command.accessories!])];
            return done({ ...state, accessories: accessories.length ? accessories : undefined },
                accessories.length ? `Wearing ${accessories.join(" and ")}.` : "Accessories off.");
        }
        // any keyholder who may restrain them can keep the collar on longer
        case "extend": return need("restrain") ?? extend();
        case "renew": {
            const denied = command.toggle === false ? notHolder() : holderMay("restrain");
            if (denied) return denied;
            if (command.toggle === false) return done({ ...state, renewal: undefined }, "Offer withdrawn.");
            if (command.action) return refuse("Only the wearer accepts a renewal.");
            const early = state.collarUntil! - RENEW_MS - now;
            if (early > 0) return refuse(`A renewal can be offered in the collar's last day, so in ${formatDuration(early)}.`);
            const ms = Math.min(collarCap, durationMs!);
            return done({ ...state, renewal: { ms, by: id } }, `Renewal offered: ${formatDuration(ms)}. They accept with !renew accept.`);
        }
        case "hidetimer":
        case "overtime": {
            const denied = need(name === "hidetimer" ? "adjust" : "punish");
            if (denied) return denied;
            if (!lock) return refuse("Nothing is locked.");
            const set = command.toggle ?? true;
            return name === "hidetimer"
                ? done({ ...state, lock: { ...lock, hiddenTimer: set } }, set ? "The time left is hidden from them." : "They see the time left again.")
                : done({ ...state, lock: { ...lock, overtime: set } }, set ? "Overtime: strikes in the last 10 minutes count double." : "Overtime off.");
        }
        case "releaseline": {
            const denied = need("adjust");
            if (denied) return denied;
            if (!lock || lock.remainingMs === null) return refuse("A release line needs a lock with a timer.");
            const releaseLine = command.toggle === false ? undefined : command.text;
            // with the time already up, dropping the line lets them out
            if (!releaseLine && lock.releaseLine && lock.remainingMs <= 0)
                return need("release") ?? letOut("Unlocked.", () => releaseLock(state, "keyholder", now));
            // the words are never repeated back
            return done({ ...state, lock: { ...lock, releaseLine } },
                releaseLine ? "Release line set: when the timer ends, they type it to get out." : "Release line dropped.");
        }
        case "reward": {
            // time off a lock is an adjustment like any other
            const denied = command.toggle === false ? notHolder() : holderMay(command.durationMaxMs ? "adjust" : "restrain");
            if (denied) return denied;
            if (command.toggle === false) return done({ ...state, obedience: undefined }, "Obedience ring off.");
            const goalMs = Math.min(HARD_MAX_MS, Math.max(MINUTE, durationMs!));
            // never more off than the time it took to earn
            const offMs = command.durationMaxMs && Math.min(command.durationMaxMs, goalMs);
            const obedience = { goalMs, doneMs: 0, offMs, text: command.text, by: id };
            // the words are never repeated back
            return done({ ...state, obedience }, `The ring fills after ${formatDuration(goalMs)} without a strike.`);
        }
        case "board":
            return perms.adjust || perms.restrain ? { state, reply: "", board: true } : need("restrain")!;
        case "log": return done(state, logCard(state));
        case "code": return refuse("Only the wearer enters the code.");
        case "confirm": return refuse("Only the wearer confirms their own actions.");
        case "spin": {
            const denied = need("lock");
            if (denied) return denied;
            if (lock) return refuse("Already locked.");
            const minutes = WHEEL_MINUTES[Math.floor(ctx.rng() * WHEEL_MINUTES.length)];
            const gag = { layers: randomGags(1, ctx.rng), intensity: config.intensity };
            const result = createLock(
                { ...config.lockDefaults("strict"), level: "strict", padlock: "both", durationMs: minutes * MINUTE, gag, startedBy: id },
                now, ctx.newId());
            if (!result.ok) return refuse(result.reason);
            return done({ ...state, lock: result.value }, `The wheel says ${minutes} minutes of ${gag.layers[0]}. ${describeState({ ...state, lock: result.value }, place, now, true)}`);
        }
        case "swap":
        case "unswap": {
            const denied = need("rules");
            if (denied) return denied;
            if (name === "swap" && command.toggle === false) return done({ ...state, swaps: [] }, "Word swaps cleared.");
            const [from, to] = command.text!.split("=").map(part => part.trim());
            const others = (state.swaps ?? []).filter(([word]) => word.toLowerCase() !== from.toLowerCase());
            // the words are never repeated back
            return name === "swap"
                ? done({ ...state, swaps: [...others, [from, to] as [string, string]].slice(-SWAP_LIMIT) }, "Word swap added.")
                : done({ ...state, swaps: others }, "Word swap removed.");
        }
        case "opening":
        case "forbid":
        case "unforbid":
        case "ending":
        case "slow":
        case "wordlimit":
        case "ration":
        case "protocol":
        case "title":
        case "letters":
        case "emoji":
        case "signoff":
        case "clearrules": {
            const denied = need("rules");
            if (denied) return denied;
            if (name === "clearrules") return done({ ...state, keyRules: undefined, condRules: undefined }, "Keyholder rules cleared.");
            const rules = withRule(state.keyRules, command);
            // the words are never repeated back
            return done({ ...state, keyRules: rules }, "Rule updated.");
        }
        case "task": {
            const denied = need("adjust");
            if (denied) return denied;
            if (!lock || lock.remainingMs === null) return refuse("Tasks need a lock with a timer.");
            const task = { text: command.text!, rewardMs: durationMs ?? 10 * MINUTE, by: id, done: false };
            return done({ ...state, lock: { ...lock, task } }, `Task set, worth ${formatDuration(task.rewardMs)}.`);
        }
        case "approve":
        case "reject": {
            const denied = need("adjust");
            if (denied) return denied;
            const task = lock?.task;
            if (!lock || !task) return refuse("There's no task.");
            // under two owners both decide: both yes pays it, one yes pays half, both no opens it again
            const panel = [state.collar, state.collarCo, state.collarCo2].filter(Boolean) as string[];
            if (panel.length > 1 && panel.includes(id)) {
                const verdict = castVote(state, id, name === "approve", `${lock.id}:${task.rewardMs}`);
                if (verdict.kind === "wait") return done(verdict.state, `Noted. It waits for <@${panel.find(o => !(o in (verdict.state.life?.votes?.by ?? {})))}> too.`);
                if (verdict.kind === "reopen") return done({ ...verdict.state, lock: { ...lock, task: { ...task, done: false } } }, "Both said no. The task is open again.");
                const half = verdict.kind === "split";
                const left = lock.remainingMs ?? 0;
                const removed = Math.min(half ? Math.floor(task.rewardMs / 2) : task.rewardMs, Math.max(0, left - 1000));
                return done(rewarded({ ...verdict.state, lock: { ...lock, remainingMs: left - removed, task: undefined } }),
                    `${half ? "A split verdict: half." : "Both approved."} ${formatDuration(removed)} off.`);
            }
            if (name === "reject") {
                const counted = countKind({ ...state, lock: { ...lock, task: { ...task, done: false } } }, "tasks", now, ctx.rng, id, perms.toys);
                return done(counted.state, ["Not approved. The task is open again.", ...counted.said].join(" "));
            }
            const left = lock.remainingMs ?? 0;
            // finishing the timer takes the release permission, like any other way of doing it
            if (task.rewardMs >= left && perms.release) return letOut("Approved. That finished your timer: unlocked.", () => releaseLock(state, "keyholder", now));
            const removed = Math.min(task.rewardMs, Math.max(0, left - 1000));
            return done(rewarded({ ...state, lock: { ...lock, remainingMs: left - removed, task: undefined } }), `Approved. ${formatDuration(removed)} off.`);
        }
        case "done": return refuse("Only the wearer can report a task.");
        case "addtime":
        case "removetime":
        case "roll": {
            const denied = need("adjust");
            if (denied) return denied;
            if (!lock) return refuse("Nothing is locked.");

            let delta = (durationMs ?? 0) * (name === "removetime" ? -1 : 1);
            if (name === "roll") delta = (ctx.rng() < 0.5 ? -1 : 1) * (5 + Math.floor(ctx.rng() * 26)) * MINUTE;

            if (delta > 0) {
                const added = sharedAdd(lock, id, delta, now, config.sharedCooldownMs, config.sharedCapMs);
                if (!added.ok) return refuse(added.reason);
                return done({ ...state, lock: added.value.lock }, `Added ${formatDuration(added.value.appliedMs)}.`);
            }

            const removed = adjustTime(lock, delta, now);
            if (!removed.ok) return refuse(removed.reason);
            if (removed.value.lock.remainingMs === 0) {
                return need("release") ?? letOut("That used up the timer. Unlocked.", () => releaseLock(state, "keyholder", now));
            }
            return done({ ...state, lock: removed.value.lock }, `Removed ${formatDuration(-removed.value.appliedMs)}.`);
        }
        case "tighten":
        case "loosen": return need("adjust") ?? retune();
        case "blindfold": return need("adjust") ?? blindfold();
        case "deprive": return need("adjust") ?? need("restrain") ?? deprive();
        case "torch": {
            const denied = need("adjust");
            if (denied) return denied;
            if (!blindfolded(state, now)) return refuse("The blindfold isn't on.");
            if (lighterThanHeavy(state)) return refuse("A torch only shows in a heavy blindfold.");
            const dark = state.dark ?? { by: "system", since: now };
            if (command.toggle === false) {
                return dark.torch ? done({ ...state, dark: { ...dark, torch: undefined } }, "Torch off.") : refuse("No torch is lit.");
            }
            const until = durationMs !== undefined ? now + Math.min(durationMs, LONGEST_MS) : undefined;
            const torch = { size: command.amount ?? TORCH_DEFAULT_SIZE, by: id, ...until ? { until } : {} };
            return done({ ...state, dark: { ...dark, torch } }, `Torch on${until ? ` for ${formatDuration(until - now)}` : ""}.`);
        }
        case "darksound": {
            const denied = need("adjust");
            if (denied) return denied;
            if (!blindfolded(state, now)) return refuse("The blindfold isn't on.");
            if (lighterThanHeavy(state)) return refuse("A sound only plays under a heavy blindfold.");
            const dark = state.dark ?? { by: "system", since: now };
            if (command.toggle === false) return done({ ...state, dark: { ...dark, sound: undefined } }, "Sound off.");
            return done({ ...state, dark: { ...dark, sound: { kind: command.action as DarkSound, by: id } } }, `Sound: ${command.action}.`);
        }
        case "mute": return need("adjust") ?? restrain();
        case "peek": {
            const denied = need("adjust");
            if (denied) return denied;
            if (!blindfolded(state, now)) return refuse("The blindfold isn't on.");
            const ms = Math.min(durationMs ?? PEEK_MS, LONGEST_MS);
            return done({ ...state, peekUntil: now + ms }, `They can look for ${formatDuration(ms)}.`);
        }
        case "darktimer": {
            const denied = need("adjust");
            if (denied) return denied;
            if (!blindfolded(state, now)) return refuse("The blindfold isn't on.");
            const off = command.toggle === false;
            const timer: DarkTimer | undefined = off ? undefined : command.action !== "troll" ? { kind: "real", by: id } : {
                kind: "troll", by: id, at: now, seed: Math.floor(ctx.rng() * 1e9),
                ms: Math.min(durationMs ?? (5 + Math.floor(ctx.rng() * 55)) * MINUTE, LONGEST_MS)
            };
            // which kind it is stays between you and the timer: they may well be reading this
            return done({ ...state, dark: { ...state.dark ?? { by: "system", since: now }, timer } }, off ? "Timer off." : "Timer set.");
        }
        case "restrain": return need("restrain") ?? restrainMany();
        case "choker": return need("restrain") ?? choker();
        case "layering":
        case "predicament": return need("restrain") ?? flip(name);
        case "speak": {
            const denied = need("restrain");
            if (denied) return denied;
            if (!effectiveRestraints(state, now).hush) return refuse("Voice permission isn't on.");
            const ms = Math.min(durationMs ?? 30_000, SPEAK_MAX_MS);
            return done(allowSpeech(state, ms, now), `You may speak for ${formatDuration(ms)}.`);
        }
        case "corner": {
            const denied = need("punish");
            if (denied) return denied;
            if (command.toggle === false)
                return cornered(state, now) ? done(endCorner(state), "Out of the corner.") : refuse("Nobody is in the corner.");
            const next = startCorner(state, durationMs!, now, "command");
            return done(next, `In the corner for ${formatDuration(cornered(next, now) - now)}.`);
        }
        case "order":
        case "clearorders": {
            const denied = need("rules");
            if (denied) return denied;
            // the words are never repeated back
            return name === "order"
                ? done(addOrder(state, command.text!, id, now), "Order pinned.")
                : done({ ...state, orders: [] }, "Orders cleared.");
        }
        case "grant": {
            const denied = need("rules");
            if (denied) return denied;
            const granted = Math.min(100, (state.granted ?? 0) + command.value!);
            return done({ ...state, granted }, `${plural(granted, "extra message")} allowed.`);
        }
        case "punish": {
            const denied = need("punish");
            if (denied) return denied;
            const result = addPenalty(state, "keyholder", now, ctx.rng, durationMs ?? 5 * MINUTE, command.punishments);
            if (!result.applied) return refuse("Nothing is locked.");
            return done(handedBy(state, result.state, id, command.punishments), result.summary);
        }
        case "forgive": {
            const denied = need("adjust");
            if (denied) return denied;
            const result = forgive(state, durationMs, now);
            if (!result.ok) return refuse(result.reason);
            return done(result.value.state, `Forgiven. ${formatDuration(result.value.removedMs)} of penalty time removed.`);
        }
        case "shuffle": {
            const denied = need("adjust");
            if (denied) return denied;
            if (!lock) return refuse("Nothing is locked.");
            const shuffleMs = command.toggle === false ? 0 : Math.max(MINUTE, durationMs ?? (lock.shuffleMs || 5 * MINUTE));
            return done(
                { ...state, lock: { ...lock, shuffleMs, lastShuffleAt: now } },
                shuffleMs ? `Shuffling every ${formatDuration(shuffleMs)}.` : "Shuffle off."
            );
        }
    }
    // what is left is the wearer's own side (mood, exclude, bundle) and !agree, which the engine answers itself
    return refuse("That isn't something a keyholder asks for.");
}
