/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { AddonTest, Intent, parseIntent } from "./addons";
import { JINGLES, TRICKS } from "./companion";
import { COND_COMMANDS } from "./condRules";
import { BED } from "./extras";
import { FxCommand, isFxCommand } from "./fx";
import { FxArgs, readFx } from "./fxParse";
import { GAG_IDS } from "./gags";
import { isLife, LIFE_COUNTED, LIFE_TEXT, LIFE_TIMED, LifeName } from "./life";
import { closestSetting, findSetting, readValue, SETTING_GROUPS, SettingGroup, SettingValue, specOf } from "./ownSettings";
import { ROLE_NAMES, RoleName } from "./roles";
import { cleanNickname } from "./stats";
import { editDistance, parseDuration } from "./text";
import {
    ACCESSORIES, Accessory, BELL_TONES, BellTone, BUDGET_KINDS, BudgetKind, COLLAR_LEVELS, COLLAR_MODES, COLLAR_STYLES, CollarLevel,
    CollarMode, CollarStyle, COLOURS, CONDUCT_FADE_MAX_MS, CURSE_MAX_MS, Cursor, CURSORS, DARK_SOUNDS, GEAR_PIECES, GearPiece, HELP_TOPICS, HelpTopic, HOUR, JAR_MAX, MAX_LAYERS, MUFFLE_FLOOR,
    Noise, NOISES, PERMISSION_NAMES, Permissions, PET_TYPES, PetType, Presence, PRESENCES, Protocol, PROTOCOLS, Punishment, PUNISHMENTS,
    RACE_MIN_MS, Restraint, RESTRAINTS, RUNNING_TOYS, Scope, SPECIAL_PADLOCKS, SPEECH_PACKS, SpeechPack, TAX_MAX_MS, TORCH_RADIUS, TOY_EFFECTS, TOY_NAMES,
    TOY_PATTERNS, TOY_SOUNDS, ToyEffect, ToyPattern, ToySound
} from "./types";

type Arg =
    | "duration" | "styles" | "amount" | "toggle" | "value" | "text" | "punishments" | "restraints" | "protocols"
    | "range" | "padlock" | "digits" | "topic" | "channel" | "permissions" | "action" | "server" | "presence" | "level"
    | "kind" | "colour" | "style" | "tone" | "mode" | "tight" | "pairs" | "emoji" | "pack" | "cursor" | "hold" | "gear" | "accessories" | "noise" | "pettype";

/** Which arguments each command accepts. Every command also accepts one mention. */
const GRAMMAR = {
    gag: ["duration", "styles"],
    ungag: [],
    lock: ["duration", "styles", "padlock", "digits", "value", "range"],
    unlock: [],
    helpless: ["duration", "styles"],
    addtime: ["duration"],
    removetime: ["duration"],
    tighten: ["amount"],
    loosen: ["amount"],
    blindfold: ["toggle", "duration", "text"],
    peek: ["duration"],
    darktimer: ["action", "toggle", "duration"],
    torch: ["amount", "duration", "toggle"],
    darksound: ["action", "toggle"],
    deprive: ["toggle", "duration", "text"],
    mute: ["toggle"],
    restrain: ["restraints", "toggle", "duration"],
    status: ["action"],
    // everything that limits the wearer right now, in groups
    rules: [],
    roll: [],
    safeword: [],
    help: ["topic", "value"],
    punish: ["duration", "punishments"],
    forgive: ["duration"],
    shuffle: ["duration", "toggle"],
    spin: [],
    forbid: ["text"],
    unforbid: ["text"],
    ending: ["text", "toggle"],
    slow: ["value", "toggle"],
    wordlimit: ["value", "toggle"],
    clearrules: [],
    task: ["duration", "text"],
    done: [],
    approve: [],
    reject: [],
    ration: ["value", "toggle"],
    grant: ["value"],
    protocol: ["protocols", "toggle"],
    title: ["text", "toggle"],
    choker: ["amount", "toggle"],
    corner: ["duration", "toggle"],
    speak: ["duration"],
    layering: ["toggle"],
    predicament: ["toggle"],
    order: ["text"],
    clearorders: [],
    allow: ["value"],
    phrase: ["text"],
    unphrase: ["text"],
    kneel: ["duration", "text", "toggle"],
    ok: ["value"],
    deny: ["value"],
    kennel: ["duration", "toggle", "channel"],
    leash: ["toggle"],
    tug: [],
    mummify: ["duration", "toggle"],
    code: ["digits"],
    petname: ["text", "toggle"],
    statustext: ["text", "toggle"],
    collar: ["toggle", "level", "tight", "amount", "duration"],
    attention: ["duration"],
    repeat: ["text"],
    greeting: ["text", "toggle"],
    program: ["text", "toggle"],
    curfew: ["text", "toggle"],
    letters: ["value", "toggle"],
    pass: [],
    try: ["restraints"],
    letter: ["text", "toggle"],
    words: ["text", "toggle"],
    count: ["value", "toggle"],
    lines: ["value", "text", "toggle"],
    wheel: ["punishments", "toggle"],
    deck: ["punishments"],
    draw: ["toggle"],
    allowance: ["kind", "value", "toggle"],
    talk: ["value"],
    volume: ["value"],
    colour: ["colour", "toggle"],
    nametag: ["text", "toggle"],
    style: ["style", "toggle"],
    tone: ["tone", "toggle"],
    zap: [],
    gagrule: ["pairs", "toggle"],
    keep: ["text", "toggle"],
    emoji: ["emoji", "toggle"],
    signoff: ["text", "toggle"],
    mytitle: ["text", "toggle"],
    titles: ["text", "toggle"],
    pack: ["pack", "toggle"],
    whisper: ["value", "toggle"],
    sounds: ["text", "toggle"],
    show: ["duration"],
    cursor: ["cursor", "toggle"],
    wallpaper: ["toggle"],
    outfit: ["duration", "text"],
    pair: ["restraints", "toggle"],
    box: ["duration", "restraints", "toggle"],
    weekend: ["text", "toggle"],
    bedtime: ["text", "toggle"],
    owned: ["toggle"],
    card: [],
    dare: ["duration", "range", "toggle"],
    jar: ["value", "toggle", "action"],
    struggle: ["restraints", "toggle"],
    // read on its own, like !set
    macro: [],
    quiet: ["toggle"],
    heel: ["duration"],
    present: ["toggle"],
    mode: ["mode", "toggle"],
    extend: ["duration"],
    renew: ["duration", "toggle", "action"],
    hidetimer: ["toggle"],
    overtime: ["toggle"],
    releaseline: ["text", "toggle"],
    build: ["restraints", "protocols", "amount", "toggle", "hold"],
    vow: ["text", "toggle"],
    mycolour: ["colour", "toggle"],
    gearcolour: ["gear", "colour", "toggle"],
    wear: ["accessories", "toggle"],
    noise: ["noise", "toggle"],
    actions: ["text", "toggle"],
    mystery: ["toggle"],
    pettype: ["pettype", "toggle"],
    meter: ["toggle"],
    reward: ["duration", "range", "text", "toggle"],
    board: [],
    log: [],
    confirm: [],
    // numbered quick commands, answered with a number
    menu: ["value"],
    today: [],
    // yours alone: the mention names the keyholder they apply to
    permit: ["permissions"],
    revoke: ["permissions"],
    keyholder: ["action"],
    petserver: ["toggle", "server"],
    set: [],
    config: [],
    health: ["action"],
    backup: ["action"],
    opening: ["text", "toggle"],
    swap: ["text", "toggle"],
    unswap: ["text"],
    presence: ["presence", "toggle"],
    bio: ["text", "toggle"],
    pet: [],
    scold: [],
    // both read on their own, like !set
    toy: [],
    maketoy: [],
    teasemeter: ["punishments", "toggle", "action"],
    clickline: ["text", "toggle"],
    // rudeness, chance and dares
    rude: [],
    sass: ["value", "toggle", "punishments", "duration", "action"],
    tax: ["duration", "toggle", "action"],
    chaos: ["amount"],
    curse: ["duration", "toggle"],
    dares: ["toggle", "action", "text"],
    // a look at what is worn, a wheel that picks an outfit, and a race to type a line
    inspect: [],
    roulette: ["amount", "duration"],
    race: ["duration", "text", "toggle"],
    // strikes under a collar, and taking one back
    strike: [],
    good: [],
    conduct: ["text", "toggle", "action", "duration"],
    // yours alone
    dodare: [],
    dared: [],
    reroll: [],
    alerts: [],
    // a named ask of the wearer's addons, read on its own like !toy
    addon: [],
    // the wearer's own side: how they feel, a place left alone for a while, and saved bundles of settings
    mood: ["value"],
    exclude: ["duration", "action"],
    bundle: [],
    // between keyholders: a note for the next one, a command that waits for a time or a number of strikes, and a second yes
    handover: ["text"],
    at: [],
    when: [],
    agree: [],
    // a rule for one place, some hours or one direct chat, read on its own
    onlyif: [],
    // yours alone: which rule stopped the last thing
    why: [],
    // a wheel that picks a gag, a riddle that takes time off when solved, and a box with common or rare pieces
    gagwheel: ["duration", "styles"],
    riddle: [],
    solve: [],
    mysterybox: ["duration", "toggle"],
    // cards: yours and theirs together, the collar as an agreement, what changed, and what you use most
    profile: [],
    contract: [],
    whatsnew: ["action"],
    month: ["action"],
    usage: [],
    // companions: care meters, pet names and tricks, naps and poses, your outfit, two games and what you've set
    care: ["toggle"],
    feed: [],
    water: [],
    play: [],
    naming: [],
    trick: [],
    passport: [],
    nap: ["duration", "toggle"],
    statue: ["duration", "toggle"],
    plaque: [],
    ootd: [],
    hilo: ["duration", "toggle"],
    higher: [],
    lower: [],
    guessgame: ["duration", "toggle"],
    guess: ["duration"],
    mine: [],
    jingle: [],
    double: [],
    bed: [],
    dash: [],
    capture: ["duration", "toggle"],
    escape: [],
    // the second owner is named by a mention or an id, so it has its own reading
    coowner: [],
    owners: [],
    ownerrole: [],
    pin: [],
    snooze: [],
    remind: [],
    praisejar: [],
    shop: [],
    buy: [],
    treats: [],
    treat: [],
    walk: [],
    diary: [],
    petshow: [],
    toybox: [],
    licence: [],
    flip: [],
    rps: [],
    diceduel: [],
    quiz: [],
    level: [],
    kind: [],
    quests: [],
    badges: [],
    season: [],
    howareyou: [],
    party: [],
    theme: [],
    memory: [],
    spank: [],
    uniform: [],
    book: [],
    scene: [],
    sayings: [],
    d20: [],
    rank: [],
    checkup: [],
    confess: [],
    verdict: [],
    plead: [],
    pact: [],
    aftercare: [],
    // effects a keyholder switches on: read in fxParse.ts
    fx: [],
    strength: [],
    plan: [],
    rare: [],
    odds: [],
    knots: [],
    untie: [],
    buckles: [],
    unbuckle: [],
    fitcheck: [],
    fits: [],
    velvet: [],
    straighten: [],
    pump: [],
    pushin: [],
    strikes: [],
    strikecard: [],
    path: [],
    notch: [],
    suggest: [],
    surprise: [],
    pattern: [],
    morning: [],
    evening: [],
    ask: [],
    answer: [],
    auction: [],
    bid: [],
    recap: [],
    timeline: [],
    export: [],
} satisfies Record<string, Arg[]>;

/** Commands only the wearer may use, from any device and even during a lock. */
const OWNER_COMMANDS = new Set(["permit", "revoke", "keyholder", "petserver", "set", "health", "backup", "try", "mood", "exclude", "bundle", "usage", "why"]);
export const isOwnerName = (name: string) => OWNER_COMMANDS.has(name);

const ACTIONS: Partial<Record<string, readonly string[]>> = {
    keyholder: ["add", "remove", "welcome"], backup: ["save", "restore"], jar: ["empty"], renew: ["accept"], teasemeter: ["stop"],
    darktimer: ["real", "troll"], darksound: DARK_SOUNDS, sass: ["chaos"], tax: ["cap"], dares: ["add", "clear"], conduct: ["fade"],
    status: ["short", "full"], whatsnew: ["all"], month: ["last"], exclude: ["here", "off", "list"], health: ["live"]
};

/** the commands that put something on with an optional time and an optional line of words */
const WORDED_SWITCH = new Set(["blindfold", "deprive"]);

/** what comes after "!toy" besides a toy */
const TOY_VERBS = ["stop", "mystery", "surprise", "reward", "jar", "off", "on"];
const TOY_NAME = /^\p{L}{2,16}$/u;
/** a sound a toy of your own adds to messages: plain words, so none can be a command, a ping or a link */
const TOY_WORD = /^\p{L}[\p{L} '’~-]{0,19}$/u;
const TOY_WORD_LIMIT = 6;
const HOURS = /^(?:[01]?\d|2[0-3]):[0-5]\d-(?:[01]?\d|2[0-3]):[0-5]\d$/;
const MENTION = /^<@!?(\d+)>$/;

const oneOf = <T extends string>(list: readonly T[], word: string): word is T => (list as readonly string[]).includes(word);

/** whether a keyholder may call a toy of theirs this: not what a built-in one, a pattern or a verb is called */
const freeName = (word: string) =>
    TOY_NAME.test(word) && ![TOY_NAMES, TOY_PATTERNS, TOY_SOUNDS, TOY_EFFECTS, TOY_VERBS].some(list => oneOf(list as readonly string[], word));

/** The first mention is who it's for; everything else is returned as it was typed. */
function splitMention(args: string[]): [target: string | undefined, rest: string[]] {
    const at = args.findIndex(word => MENTION.test(word));
    return at === -1 ? [undefined, args] : [MENTION.exec(args[at])![1], args.filter((_, i) => i !== at)];
}

/** the effects' commands. Words of the sender's own count as speech, like in any other command */
function parseFx(name: FxCommand, args: string[]): Parsed {
    const [target, rest] = splitMention(args);
    const read = readFx(name, rest);
    if (!read.ok) return { ok: false, name, target, reason: read.reason, safe: read.reason };
    const text = read.args.text || read.args.answer;
    return { ok: true, command: { name, styles: [], fx: read.args, ...target ? { target } : {}, ...text ? { text } : {} } };
}

/** the round 19 commands: a mention, then a time or number where the command takes one, then plain words */
function parseLife(name: LifeName, args: string[]): Parsed {
    const [target, rest] = splitMention(args);
    const command: Command = { name, styles: [], ...target ? { target } : {} };
    const words: string[] = [];
    for (const raw of rest) {
        const duration = LIFE_TIMED.has(name) ? parseDuration(raw.toLowerCase()) : null;
        if (duration !== null && command.durationMs === undefined) command.durationMs = duration;
        else if (LIFE_COUNTED.has(name) && /^\d{1,3}$/.test(raw) && command.value === undefined) command.value = Number(raw);
        else words.push(raw);
    }
    const joined = words.join(" ");
    if (joined && (!LIFE_TEXT.test(joined) || /https?:/i.test(joined))) {
        const reason = `!${name} takes plain words only`;
        return { ok: false, name, target, reason, safe: reason };
    }
    if (joined) command.text = joined;
    return { ok: true, command };
}

/** "!bundle", "!bundle weekday", "!bundle save weekday", "!bundle delete weekday", "!bundle share weekday": the wearer's saved sets of settings. */
function parseBundle(args: string[]): Parsed {
    const fail = (reason: string): Parsed => ({ ok: false, name: "bundle", reason, safe: reason });
    const named = (name: string | undefined) => !!name && /^[\p{L}\p{N}_-]{1,20}$/u.test(name) && !["save", "delete", "list", "share"].includes(name.toLowerCase());
    const [first, second, ...more] = args.map(word => word.toLowerCase());
    if (!first || (first === "list" && !second)) return { ok: true, command: { name: "bundle", styles: [], action: "list" } };
    if ((first === "save" || first === "delete" || first === "share") && named(second) && !more.length) return { ok: true, command: { name: "bundle", styles: [], action: first, macroName: second } };
    if (named(first) && !second) return { ok: true, command: { name: "bundle", styles: [], macroName: first } };
    return fail("!bundle needs a name, or save, delete or share and a name");
}

/**
 * "!coowner @them" or "!coowner off". With the wearer named too, theirs comes first, as everywhere:
 * "!coowner @wearer @them". A bare id does for the second owner as well.
 */
function parseCoowner(args: string[]): Parsed {
    const mentions = args.flatMap(word => MENTION.exec(word)?.[1] ?? []);
    const words = args.filter(word => !MENTION.test(word));
    const off = words.length === 1 && words[0].toLowerCase() === "off";
    const bare = words.length === 1 && /^\d{1,20}$/.test(words[0]) ? words[0] : undefined;
    const coOwner = off ? undefined : bare ?? mentions.pop();
    const target = mentions.shift();
    const command: Command = { name: "coowner", styles: [], target };
    if (off && !mentions.length) return { ok: true, command: { ...command, toggle: false } };
    if (coOwner && !mentions.length && (!words.length || bare)) return { ok: true, command: { ...command, coOwner } };
    const reason = "!coowner needs one person, as a mention or an id, or off";
    return { ok: false, name: "coowner", target, reason, safe: reason };
}

/** A time to wait for, for "!at": 21:00, or a delay like 30m. */
const CLOCK = /^(?:[01]?\d|2[0-3]):[0-5]\d$/;

/** "!at 21:00 !gag ball 1h", "!at 30m !ungag", "!at cancel": a command that waits, then runs as the one who sent it. */
function parseAt(args: string[]): Parsed {
    const [target, words] = splitMention(args);
    const fail = (reason: string): Parsed => ({ ok: false, name: "at", target, reason, safe: reason });
    const [when = "", ...inner] = words;
    if (!words.length || when.toLowerCase() === "cancel") return { ok: true, command: { name: "at", styles: [], ...target ? { target } : {}, action: words.length ? "clear" : "list" } };
    const delay = CLOCK.test(when) ? null : parseDuration(when.toLowerCase());
    if (!CLOCK.test(when) && delay === null) return fail("!at needs a time like 21:00 or a delay like 30m, then a command");
    const line = queueable(inner.join(" "));
    if (!line) return fail("!at needs a command that works by itself, without a mention or a code");
    const said = wordsIn(line);
    return { ok: true, command: { name: "at", styles: [], ...target ? { target } : {}, ...delay !== null ? { durationMs: delay } : {}, ...said ? { text: said } : {}, queue: { line, ...CLOCK.test(when) ? { clock: when } : {} } } };
}

/** "!when strikes 3 !corner 10m": a command that runs once the strikes reach a number. */
function parseWhen(args: string[]): Parsed {
    const [target, words] = splitMention(args);
    const fail = (reason: string): Parsed => ({ ok: false, name: "when", target, reason, safe: reason });
    const [first = "", count = "", ...inner] = words;
    if (!words.length || first.toLowerCase() === "cancel") return { ok: true, command: { name: "when", styles: [], ...target ? { target } : {}, action: words.length ? "clear" : "list" } };
    const strikes = Number(count);
    if (first.toLowerCase() !== "strikes" || !Number.isInteger(strikes) || strikes < 1) return fail("!when needs strikes and a number, then a command");
    const line = queueable(inner.join(" "));
    if (!line) return fail("!when needs a command that works by itself, without a mention or a code");
    return { ok: true, command: { name: "when", styles: [], ...target ? { target } : {}, ...wordsIn(line) ? { text: wordsIn(line) } : {}, queue: { line, strikes } } };
}

const COND_DAYS = /^(?:mon|tue|wed|thu|fri|sat|sun)(?:[-,](?:mon|tue|wed|thu|fri|sat|sun))*$/;

/** "!onlyif here !slow 30", "!onlyif server mon-fri 21:00-23:00 !ending Miss", "!onlyif", "!onlyif off 2". */
function parseOnlyIf(args: string[]): Parsed {
    const [target, words] = splitMention(args);
    const command: Command = { name: "onlyif", styles: [], ...target ? { target } : {} };
    const fail = (reason: string): Parsed => ({ ok: false, name: "onlyif", target, reason, safe: reason });
    if (!words.length) return { ok: true, command: { ...command, action: "list" } };
    if (words[0].toLowerCase() === "off") {
        return words.length === 1 ? { ok: true, command: { ...command, action: "clear" } }
            : words.length === 2 && /^\d{1,2}$/.test(words[1]) ? { ok: true, command: { ...command, action: "clear", value: Number(words[1]) } }
                : fail("!onlyif off takes nothing more, or the number of one rule");
    }
    const start = words.findIndex(word => word.startsWith("!"));
    const onlyIf: NonNullable<Command["onlyIf"]> = {};
    let days = "";
    for (const raw of start === -1 ? words : words.slice(0, start)) {
        const word = raw.toLowerCase();
        const channel = /^<#(\d+)>$/.exec(raw)?.[1];
        const placed = onlyIf.here || onlyIf.server || onlyIf.channelId;
        if (channel && !placed) onlyIf.channelId = channel;
        else if ((word === "here" || word === "server") && !placed) onlyIf[word] = true;
        else if (word === "dm" && !onlyIf.dm) onlyIf.dm = true;
        else if (COND_DAYS.test(word) && !days && !onlyIf.hours) days = `${word} `;
        else if (HOURS.test(word) && !onlyIf.hours) onlyIf.hours = `${days}${word}`;
        else return fail("!onlyif needs here, server, dm, a channel or hours like 21:00-23:00, then a rule");
    }
    if (days && !onlyIf.hours) return fail("!onlyif needs hours after the days, like mon-fri 21:00-23:00");
    const line = start > 0 ? queueable(words.slice(start).join(" ")) : null;
    const inner = line ? parseCommand(line) : null;
    if (!line || !inner?.ok || !COND_COMMANDS.includes(inner.command.name) || inner.command.toggle === false)
        return fail(`!onlyif needs where or when, then one of: ${COND_COMMANDS.map(each => `!${each}`).join(", ")}`);
    return { ok: true, command: { ...command, onlyIf, queue: { line }, ...inner.command.text ? { text: inner.command.text } : {} } };
}

/** The command a waiting one would run, or nothing when it isn't one that may wait: no mention, no code, nothing of the wearer's own, never another wait. */
function queueable(text: string): string | null {
    const parsed = parseCommand(text.trim());
    if (!parsed?.ok) return null;
    const { command } = parsed;
    if (command.target || command.padlock === "code" || NOT_IN_MACROS.has(command.name) || OWNER_COMMANDS.has(command.name)) return null;
    return text.trim().slice(0, 200);
}

/** The words of a command inside another one. They count as said: without them the outer one would carry them past a gag. */
function wordsIn(line: string): string | undefined {
    const parsed = parseCommand(line);
    return parsed?.ok ? parsed.command.text : undefined;
}

/** an answer as it is compared: letters and numbers in lower case, one space between words */
export const plainAnswer = (text: string): string =>
    text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").replace(/\s+/g, " ").trim();
/** a few words at most, so answering can never be a way of talking */
const isAnswer = (answer: string) => !!answer && answer.length <= 30 && answer.split(" ").length <= 3;

/** "!riddle 15m What has keys but no locks = piano", "!riddle off", "!riddle" */
function parseRiddle(args: string[]): Parsed {
    const [target, words] = splitMention(args);
    const named = target ? { target } : {};
    const fail = (reason: string): Parsed => ({ ok: false, name: "riddle", target, reason, safe: reason });
    if (!words.length) return { ok: true, command: { name: "riddle", styles: [], ...named } };
    if (words.length === 1 && words[0].toLowerCase() === "off") return { ok: true, command: { name: "riddle", styles: [], toggle: false, ...named } };
    const durationMs = parseDuration(words[0].toLowerCase());
    const rest = words.slice(1).join(" ");
    const at = rest.lastIndexOf("=");
    const question = rest.slice(0, Math.max(0, at)).trim().slice(0, 200);
    const answer = at === -1 ? "" : plainAnswer(rest.slice(at + 1));
    if (durationMs === null || !question || !isAnswer(answer)) return fail("!riddle needs the time it takes off, the riddle, = and an answer of up to three words");
    return { ok: true, command: { name: "riddle", styles: [], durationMs, riddle: { question, answer }, text: question, ...named } };
}

/** "!solve piano": your answer to a riddle, at most three words */
function parseSolve(args: string[]): Parsed {
    const answer = plainAnswer(args.join(" "));
    const reason = "!solve needs an answer of up to three words";
    return isAnswer(answer) ? { ok: true, command: { name: "solve", styles: [], text: answer } } : { ok: false, name: "solve", reason, safe: reason };
}

/** "!naming Bunny Mochi Pip": two or three pet names to pick from */
function parseNaming(args: string[]): Parsed {
    const [target, words] = splitMention(args);
    if (words.length === 1 && words[0].toLowerCase() === "off")
        return { ok: true, command: { name: "naming", styles: [], toggle: false, ...target ? { target } : {} } };
    const names = words.map(cleanNickname).filter(Boolean);
    const reason = "!naming needs two or three names, one word each";
    if (names.length < 2 || words.length > 3 || names.length !== words.length) return { ok: false, name: "naming", target, reason, safe: reason };
    return { ok: true, command: { name: "naming", styles: [], names, text: names.join(" "), ...target ? { target } : {} } };
}

/** "!trick sit" and "!jingle trill" or "!jingle off": one word off a fixed list */
function parsePick(name: "trick" | "jingle" | "bed", args: string[], list: readonly string[]): Parsed {
    const [target, words] = splitMention(args);
    const word = words.length === 1 ? words[0].toLowerCase() : "";
    const named = target ? { target } : {};
    if (name !== "trick" && word === "off") return { ok: true, command: { name, styles: [], toggle: false, ...named } };
    const reason = `!${name} needs ${list.join(", ")}${name !== "trick" ? " or off" : ""}`;
    return list.includes(word) ? { ok: true, command: { name, styles: [], text: word, ...named } } : { ok: false, name, target, reason, safe: reason };
}

/** "!ootd black hoodie", or "!ootd" to look */
function parseOutfitOfDay(args: string[]): Parsed {
    const [target, words] = splitMention(args);
    const text = words.join(" ").slice(0, 200);
    const reason = "!ootd needs plain words about what you're wearing";
    if (/https?:/i.test(text)) return { ok: false, name: "ootd", target, reason, safe: reason };
    return { ok: true, command: { name: "ootd", styles: [], ...text ? { text } : {}, ...target ? { target } : {} } };
}

/** "!addon ntfy ping", "!addon ha flash","!addon chaster addtime 10m", "!addon toy pulse"; "!addon test chaster" for the wearer. */
function parseAddon(args: string[]): Parsed {
    const [target, words] = splitMention(args);
    const asked = parseIntent(words, word => parseDuration(word.toLowerCase()));
    // the reasons never hold a word of theirs, so they can be sent back
    if (typeof asked === "string") return { ok: false, name: "addon", target, reason: asked, safe: asked };
    return { ok: true, command: { name: "addon", styles: [], ...target ? { target } : {}, addon: asked } };
}

/** "!toy", "!toy wand 3 5m wave", "!toy stop", "!toy mystery 3m", "!toy surprise 20m 18:00-23:00", "!toy reward feather". */
function parseToy(args: string[]): Parsed {
    const [target, words] = splitMention(args);
    const command: Command = { name: "toy", styles: [], ...target ? { target } : {} };
    const done = (extra: Partial<Command> = {}): Parsed => ({ ok: true, command: { ...command, ...extra } });
    const fail = (reason: string, safe = reason): Parsed => ({ ok: false, name: "toy", target, reason, safe });
    if (!words.length) return done();

    const [first, ...rest] = words.map(word => word.toLowerCase());
    const off = rest.length === 1 && rest[0] === "off";
    if (first === "stop") return rest.length ? fail("!toy stop takes nothing more") : done({ action: "stop" });

    if (first === "surprise") {
        if (off) return done({ action: "surprise", toggle: false });
        const [every = "", hours, ...more] = rest;
        const durationMs = parseDuration(every);
        return durationMs === null || more.length || (hours !== undefined && !HOURS.test(hours))
            ? fail("!toy surprise needs how often, like 20m, then hours like 18:00-23:00 if you like, or off")
            : done({ action: "surprise", durationMs, ...hours ? { hours } : {} });
    }

    /** a name of a keyholder's own is speech, like any other words in a command */
    const spoken = (name: string) => oneOf(RUNNING_TOYS, name) ? {} : { text: name };
    if (first === "reward" || first === "jar") {
        if (off) return done({ action: first, toggle: false });
        const [name = ""] = rest;
        return rest.length === 1 && (oneOf(RUNNING_TOYS, name) || freeName(name))
            ? done({ action: first, toyName: name, ...spoken(name) })
            : fail(`!toy ${first} needs one toy, or off`);
    }

    if (first === "mystery") command.action = "mystery";
    else if (oneOf(TOY_NAMES, first) || freeName(first)) Object.assign(command, { toyName: first }, first === "clicker" ? {} : spoken(first));
    else return fail("!toy needs a toy, with a strength 1-5, a time and a pattern if you like; or stop");

    for (const word of rest) {
        const duration = parseDuration(word);
        if (duration !== null && command.durationMs === undefined) command.durationMs = duration;
        else if (/^[1-5]$/.test(word) && command.strength === undefined) command.strength = Number(word);
        else if (oneOf(TOY_PATTERNS, word) && !command.pattern) command.pattern = word;
        else return fail(`"${word.slice(0, 30)}" isn't something !toy understands`, "!toy has a word in it that it doesn't understand");
    }
    return done();
}

/** "!maketoy tickler purr jitter tee hee, stop it" or "!maketoy tickler off". */
function parseMakeToy(args: string[]): Parsed {
    const [target, words] = splitMention(args);
    const fail = (reason: string): Parsed => ({ ok: false, name: "maketoy", target, reason });
    const [typed = "", ...rest] = words;
    const toyName = typed.toLowerCase();
    if (!freeName(toyName)) return fail("!maketoy needs a new name of 2 to 16 letters, then a sound, an effect and words");
    const command: Command = { name: "maketoy", styles: [], toyName, text: toyName, ...target ? { target } : {} };
    if (rest.length === 1 && rest[0].toLowerCase() === "off") return { ok: true, command: { ...command, toggle: false } };

    const [sound = "", effect = "", ...said] = rest;
    const toySound = sound.toLowerCase();
    const toyEffect = effect.toLowerCase();
    const toyWords = said.join(" ").split(",").map(word => word.trim()).filter(Boolean);
    if (!oneOf(TOY_SOUNDS, toySound) || !oneOf(TOY_EFFECTS, toyEffect)
        || !toyWords.length || toyWords.length > TOY_WORD_LIMIT || !toyWords.every(word => TOY_WORD.test(word)))
        return fail(`!maketoy needs a sound (${TOY_SOUNDS.join(", ")}), an effect (${TOY_EFFECTS.join(", ")}) and up to ${TOY_WORD_LIMIT} words or phrases with commas between them`);
    return { ok: true, command: { ...command, toySound, toyEffect, toyWords, text: `${toyName} ${toyWords.join(", ")}` } };
}

/** "!set", "!set rules", "!set wordLimit" or "!set wordLimit 10". */
function parseSet(args: string[]): Parsed {
    const command: Command = { name: "set", styles: [] };
    const fail = (reason: string): Parsed => ({ ok: false, name: "set", reason });
    const [first, ...rest] = args;
    if (!first) return { ok: true, command };

    const group = first.toLowerCase() as SettingGroup;
    if (!rest.length && SETTING_GROUPS.includes(group)) return { ok: true, command: { ...command, group } };

    // "!set find motion" lists the settings with that in their name
    if (first.toLowerCase() === "find" && rest.length === 1 && /^\p{L}{2,20}$/u.test(rest[0])) return { ok: true, command: { ...command, find: rest[0].toLowerCase() } };

    const setting = findSetting(first);
    if (!setting) {
        // only a name of our own is ever said back, never what was typed
        const near = closestSetting(first);
        return fail(near ? `!set doesn't know that name; did you mean ${near}, or send !set to see them all` : "!set needs a setting's name; send !set to see them");
    }
    command.setting = setting;
    if (!rest.length) return { ok: true, command };

    const spec = specOf(setting);
    const result = readValue(spec, rest.join(" "));
    if (!result.ok) return fail(`!set ${setting} needs ${result.hint}`);
    command.settingValue = result.value;
    // free words are speech, so they are gagged like any other
    if (spec.kind === "words" && result.value !== "") command.text = String(result.value);
    return { ok: true, command };
}

/** how many commands one macro may hold */
export const MACRO_LINES = 10;
/** what can't be put in a macro: another macro, and anything only the wearer sends */
const NOT_IN_MACROS = new Set(["macro", "safeword", "done", "code", "confirm", "help", "at", "when", "agree", "handover", "riddle", "solve", "usage", "ootd", "higher", "lower", "guess", "double", "escape", "onlyif"]);

/** "!macro", "!macro bed", "!macro delete bed" or "!macro save bed !slow 30 ; !restrain hood on". */
function parseMacro(args: string[]): Parsed {
    const command: Command = { name: "macro", styles: [] };
    const mention = /^<@!?(\d+)>$/.exec(args[0] ?? "");
    const words = mention ? args.slice(1) : args;
    if (mention) command.target = mention[1];
    const fail = (reason: string): Parsed => ({ ok: false, name: "macro", target: command.target, reason });
    const named = (name: string | undefined) => !!name && /^[\p{L}\p{N}_-]{1,20}$/u.test(name) && !["save", "delete", "copy"].includes(name.toLowerCase());

    const [first, ...rest] = words;
    if (!first) return { ok: true, command: { ...command, action: "list" } };
    const verb = first.toLowerCase();

    // "!macro copy fun @them": a copy for another keyholder of yours, kept as plain commands
    if (verb === "copy") {
        const [copyName, who, ...more] = rest;
        const recipient = MENTION.exec(who ?? "")?.[1];
        return named(copyName) && recipient && !more.length
            ? { ok: true, command: { ...command, action: "copy", macroName: copyName.toLowerCase(), recipient } }
            : fail("!macro copy needs a macro's name and a keyholder to give it to");
    }

    if (verb === "delete") {
        return rest.length === 1 && named(rest[0])
            ? { ok: true, command: { ...command, action: "delete", macroName: rest[0].toLowerCase() } }
            : fail("!macro delete needs a macro's name");
    }
    if (verb !== "save") {
        return !rest.length && named(first)
            ? { ok: true, command: { ...command, action: "run", macroName: verb } }
            : fail("!macro needs a name, or save and a name, or delete and a name");
    }

    const [macroName, ...body] = rest;
    const lines = body.join(" ").split(";").map(line => line.trim()).filter(Boolean);
    if (!named(macroName) || !lines.length || lines.length > MACRO_LINES)
        return fail(`!macro save needs a name and up to ${MACRO_LINES} commands with ; between them`);
    const parsed = lines.map(parseCommand);
    // a code lock's code would sit in your settings, where the wearer could read it
    const bad = parsed.some(line => !line?.ok || !!line.command.target || line.command.padlock === "code"
        || NOT_IN_MACROS.has(line.command.name) || OWNER_COMMANDS.has(line.command.name));
    if (bad) return fail("!macro save needs commands that work by themselves, without a mention or a code");
    const speaks = parsed.some(line => line?.ok && !!line.command.text);
    return {
        ok: true,
        command: { ...command, action: "save", macroName: macroName.toLowerCase(), lines, ...speaks ? { text: lines.join(" ; ") } : {} }
    };
}

/** The command a mistyped one was probably meant to be, if one is close. The wearer's own are offered to the wearer only. */
export function closestCommand(typed: string, own = false): CommandName | undefined {
    const word = typed.toLowerCase().replace(/^!/, "");
    const limit = word.length <= 4 ? 1 : 2;
    let best: { name: CommandName; distance: number; } | undefined;
    for (const name of Object.keys(GRAMMAR) as CommandName[]) {
        if (!own && OWNER_COMMANDS.has(name) || Math.abs(name.length - word.length) > limit) continue;
        const distance = editDistance(word, name);
        if (distance <= limit && (!best || distance < best.distance)) best = { name, distance };
    }
    return best?.name;
}

/**
 * What free text a command may carry. It ends up in the wearer's rules, and an ending is added to
 * their own messages, so nothing that pings, links or formats gets through.
 */
const TEXT_RULES: Partial<Record<string, { pattern: RegExp; hint: string; }>> = {
    // only ever drawn on the wearer's own screen
    blindfold: { pattern: /^(?!!).{1,200}$/u, hint: "a line of up to 200 characters, not starting with !" },
    deprive: { pattern: /^(?!!).{1,200}$/u, hint: "a line of up to 200 characters, not starting with !" },
    forbid: { pattern: /^[\p{L}\p{N}'’-]{1,20}$/u, hint: "one word of up to 20 letters" },
    unforbid: { pattern: /^[\p{L}\p{N}'’-]{1,20}$/u, hint: "one word of up to 20 letters" },
    ending: { pattern: /^[\p{L}\p{N} ,.'’!?~-]{1,30}$/u, hint: "up to 30 letters and simple punctuation" },
    task: { pattern: /^[\p{L}\p{N} ,.'’!?~:;()-]{1,100}$/u, hint: "up to 100 letters and simple punctuation" },
    title: { pattern: /^[\p{L} '’-]{1,20}$/u, hint: "up to 20 letters" },
    order: { pattern: /^[\p{L}\p{N} ,.'’!?~:;()-]{1,100}$/u, hint: "up to 100 letters and simple punctuation" },
    // these three can become a whole message of the wearer's, so none may open with "!"
    phrase: { pattern: /^(?!!)[\p{L}\p{N} ,.'’!?~-]{1,60}$/u, hint: "a phrase of up to 60 letters, not starting with !" },
    unphrase: { pattern: /^[\p{L}\p{N} ,.'’!?~-]{1,60}$/u, hint: "a phrase of up to 60 letters" },
    kneel: { pattern: /^(?!!)[\p{L}\p{N} ,.'’!?~-]{1,60}$/u, hint: "the one phrase allowed, up to 60 letters, not starting with !" },
    petname: { pattern: /^[\p{L}\p{N} '’._-]{1,32}$/u, hint: "a name of up to 32 letters" },
    opening: { pattern: /^(?!!)[\p{L}\p{N} ,.'’!?~-]{1,30}$/u, hint: "up to 30 letters and simple punctuation, not starting with !" },
    swap: { pattern: /^[\p{L}\p{N} '’-]{1,20} ?= ?(?![ !])[\p{L}\p{N} ,.'’!?~-]{1,30}$/u, hint: "a word and what it becomes, like yes = yes Miss" },
    unswap: { pattern: /^[\p{L}\p{N} '’-]{1,20}$/u, hint: "the word to stop swapping" },
    bio: { pattern: /^[\p{L}\p{N} ,.'’!?~:()-]{1,120}$/u, hint: "up to 120 letters and simple punctuation" },
    // each of these can become a whole message of the wearer's, so none may open with "!"
    repeat: { pattern: /^(?!!)[\p{L}\p{N} ,.'’!?~-]{1,60}$/u, hint: "a line of up to 60 letters, not starting with !" },
    // the wearer types this to stop the race, so it may not open with "!"
    race: { pattern: /^(?!!)[\p{L}\p{N} ,.'’!?~-]{1,60}$/u, hint: "a line of up to 60 letters, not starting with !" },
    // a ladder like "1: whisper; 3: corner": letters, numbers and a few signs; each name is checked against the punishments when it is set
    conduct: { pattern: /^[a-z0-9 :;,+]{3,200}$/i, hint: "a ladder like 1: whisper; 3: corner" },
    // read to the wearer on their own screen, and never typed by them, but still no "!" at the start
    dares: { pattern: /^(?!!)[\p{L}\p{N} ,.'’!?~-]{1,100}$/u, hint: "a dare of up to 100 letters, not starting with !" },
    greeting: { pattern: /^(?!!)[\p{L}\p{N} ,.'’!?~-]{1,60}$/u, hint: "a greeting of up to 60 letters, not starting with !" },
    program: { pattern: /^(?!!)[\p{L}\p{N} ,.'’!?~-]{1,80}$/u, hint: "a line of up to 80 letters, not starting with !" },
    curfew: { pattern: /^[a-zA-Z0-9 :,;-]{5,60}$/, hint: "hours like 23:00-07:00" },
    letter: { pattern: /^\p{L}$/u, hint: "one letter" },
    words: { pattern: /^[\p{L}'’ -]{1,100}$/u, hint: "words with spaces between them" },
    lines: { pattern: /^(?!!)[\p{L}\p{N} ,.'’!?~-]{1,60}$/u, hint: "a line of up to 60 letters, not starting with !" },
    nametag: { pattern: /^[\p{L}\p{N} '-]{1,12}$/u, hint: "a name of up to 12 letters" },
    keep: { pattern: /^[\p{L} '’-]{1,100}$/u, hint: "words with spaces between them" },
    signoff: { pattern: /^\p{L}$/u, hint: "one letter" },
    mytitle: { pattern: /^[\p{L} '’-]{1,20}$/u, hint: "up to 20 letters" },
    titles: { pattern: /^[\p{L} '’-]{1,20}(?:, ?[\p{L} '’-]{1,20}){0,9}$/u, hint: "up to ten titles with commas between them" },
    outfit: { pattern: /^(?:save )?[\p{L}\p{N}_-]{1,20}$/u, hint: "an outfit's name, or save and a name" },
    weekend: { pattern: /^[\p{L}\p{N}_-]{1,20}$/u, hint: "an outfit's name, or off" },
    bedtime: { pattern: /^[a-zA-Z0-9 :,;-]{5,60}$/, hint: "hours like 23:00-07:00" },
    sounds: { pattern: /^[\p{L}\p{N} '’_?.-]{1,32}(?:, ?[\p{L}\p{N} '’_?.-]{1,32}){0,19}$/u, hint: "up to twenty sound names with commas between them" },
    reward: { pattern: /^(?!!)[\p{L}\p{N} ,.'’!?~-]{1,60}$/u, hint: "a reward of up to 60 letters, not starting with !" },
    statustext: { pattern: /^[\p{L}\p{N} ,.'’!?~:()-]{1,60}$/u, hint: "up to 60 letters and simple punctuation" },
    // typed by the wearer to get out, so it may not open with "!"
    releaseline: { pattern: /^(?!!)[\p{L}\p{N} ,.'’!?~-]{1,60}$/u, hint: "a line of up to 60 letters, not starting with !" },
    vow: { pattern: /^(?!!)[\p{L}\p{N} ,.'’!?~-]{1,60}$/u, hint: "a vow of up to 60 letters, not starting with !" },
    // a note for the next keyholder, read to them in their own DM only, and never typed by the wearer
    handover: { pattern: /^(?!!)[\p{L}\p{N} ,.'’!?~:()-]{1,200}$/u, hint: "a note of up to 200 letters, not starting with !" },
    // typed by the wearer to answer a click, so it may not open with "!"
    clickline: { pattern: /^(?!!)[\p{L}\p{N} ,.'’!?~-]{1,60}$/u, hint: "a line of up to 60 letters, not starting with !" },
    // these go on the end of the wearer's messages: plain words only
    actions: { pattern: /^[\p{L} '’-]{1,30}(?:, ?[\p{L} '’-]{1,30}){0,9}$/u, hint: "up to ten actions with commas between them, like purrs, wiggles" }
};

export type CommandName = keyof typeof GRAMMAR;

export interface Command {
    name: CommandName;
    target?: string;
    /** what one of the effects' commands was given */
    fx?: FxArgs;
    durationMs?: number;
    styles: string[];
    amount?: number;
    toggle?: boolean;
    /** set by the slash command and panel only; typed commands always mean "here" */
    scope?: Scope;
    /** set by the panel only */
    intensity?: number;
    /** a rule or a task. Messages carrying one are not exempt from the sender's own gag. */
    text?: string;
    /** seconds for !slow, words for !wordlimit */
    value?: number;
    punishments?: Punishment[];
    restraints?: Restraint[];
    protocol?: Protocol[];
    /** the second owner of your collar that a keyholder named */
    coOwner?: string;
    /** the second time of a dice lock */
    durationMaxMs?: number;
    channelId?: string;
    padlock?: typeof SPECIAL_PADLOCKS[number];
    /** a combination, kept as text so leading zeros survive */
    digits?: string;
    topic?: HelpTopic;
    /** "!help sass": the command whose examples are wanted */
    about?: CommandName;
    /** "!set find motion": part of a setting's name */
    find?: string;
    /** what !permit or !revoke changes; none means only show them */
    permissions?: (keyof Permissions)[];
    /** add or remove for !keyholder, save or restore for !backup, and what !macro or !toy does */
    action?: "add" | "remove" | "save" | "restore" | "delete" | "run" | "list" | "empty" | "accept" | "stop" | "mystery" | "surprise" | "reward" | "jar"
        | "all" | "real" | "troll" | "heartbeat" | "rain" | "clock" | "chaos" | "cap" | "clear" | "fade" | "short" | "full" | "here" | "copy" | "off" | "live" | "last" | "share" | "welcome";
    toyName?: string;
    /** what !riddle asks and what answers it */
    riddle?: { question: string; answer: string; };
    /** the pet names !naming offers */
    names?: string[];
    /** who a macro is copied to */
    recipient?: string;
    /** what !at and !when wait for: a clock time or a delay, or a number of strikes, and the command to run then */
    queue?: { line: string; clock?: string; strikes?: number; };
    /** !onlyif: where and when its rule applies. here and server mean the place it was sent in */
    onlyIf?: { here?: boolean; server?: boolean; dm?: boolean; channelId?: string; hours?: string; };
    /** !permit trainer: a ready-made set of permissions */
    role?: RoleName;
    /** what !addon asks for, or the wearer's own dry run of an addon */
    addon?: Intent | AddonTest;
    /** a toy's strength, 1 to 5 */
    strength?: number;
    pattern?: ToyPattern;
    /** the hours surprise toys keep to */
    hours?: string;
    /** what !maketoy gives a new toy */
    toySound?: ToySound;
    toyEffect?: ToyEffect;
    toyWords?: string[];
    macroName?: string;
    /** the commands of a macro being saved */
    lines?: string[];
    serverId?: string;
    setting?: string;
    /** missing means only show it */
    settingValue?: SettingValue;
    group?: SettingGroup;
    presence?: Presence;
    level?: CollarLevel;
    /** which budget !allowance sets */
    kind?: BudgetKind;
    /** a collar colour, as #rrggbb */
    colour?: string;
    style?: CollarStyle;
    /** a bell's pitch, or the chain rattle */
    tone?: BellTone | "rattle";
    mode?: CollarMode;
    /** !collar tight: how tight is the amount */
    tight?: boolean;
    /** "!s": the status on one line */
    short?: boolean;
    /** !build: only the holder loosens */
    hold?: boolean;
    gear?: GearPiece;
    accessories?: Accessory[];
    noise?: Noise;
    petType?: PetType;
    /** letter rules for !gagrule */
    pairs?: [from: string, to: string][];
    emoji?: string;
    pack?: SpeechPack;
    cursor?: Cursor;
}

export type Parsed =
    | { ok: true; command: Command; }
    /** safe is the reason without any word of the sender's in it, so it may be sent back */
    | { ok: false; name: CommandName; target?: string; reason: string; safe?: string; };

/**
 * Returns null for ordinary text. A message only counts as a command when every word of it is
 * understood, because commands are sent ungagged and must not be able to carry free text.
 */
export function parseCommand(content: string): Parsed | null {
    let [head = "", ...rest] = content.trim().split(/\s+/);
    // the short forms: "!+15" and "!-1h" move the timer, "!m" is the menu, "!s" the one-line status
    const moved = /^!([+-])(\d{1,4}|(?:\d{1,4}[dhm])+)$/i.exec(head);
    const short = head.toLowerCase() === "!s";
    if (moved) [head, rest] = [moved[1] === "+" ? "!addtime" : "!removetime", [/^\d+$/.test(moved[2]) ? `${moved[2]}m` : moved[2], ...rest]];
    else if (short) head = "!status";
    else if (head.toLowerCase() === "!m") head = "!menu";
    let name = head.toLowerCase().slice(1) as CommandName;
    // either spelling of colour
    if (["color", "mycolor", "gearcolor"].includes(name)) name = name.replace("color", "colour") as CommandName;
    if (!head.startsWith("!") || !Object.hasOwn(GRAMMAR, name)) return null;

    // "!gag help" is what people try first
    let args = rest;
    if (name === "gag" && rest.some(word => word.toLowerCase() === "help")) {
        name = "help";
        args = rest.filter(word => word.toLowerCase() !== "help");
    }

    // a setting's value is whatever follows its name, so it is read on its own
    if (name === "set") return parseSet(args);
    // a keyholder's own "!set", under a name of its own so theirs is never taken for yours
    if (name === "config") {
        const read = parseSet(args);
        return read.ok ? { ok: true, command: { ...read.command, name } } : { ...read, name, reason: read.reason.replace(/!set/g, "!config") };
    }
    if (name === "macro") return parseMacro(args);
    if (name === "toy") return parseToy(args);
    if (name === "addon") return parseAddon(args);
    if (name === "bundle") return parseBundle(args);
    if (name === "at") return parseAt(args);
    if (name === "when") return parseWhen(args);
    if (name === "onlyif") return parseOnlyIf(args);
    if (name === "riddle") return parseRiddle(args);
    if (name === "solve") return parseSolve(args);
    if (name === "naming") return parseNaming(args);
    if (name === "trick") return parsePick("trick", args, TRICKS);
    if (name === "jingle") return parsePick("jingle", args, Object.keys(JINGLES));
    if (name === "bed") return parsePick("bed", args, Object.keys(BED));
    if (name === "coowner") return parseCoowner(args);
    if (isLife(name)) return parseLife(name, args);
    if (isFxCommand(name)) return parseFx(name, args);
    if (name === "ootd") return parseOutfitOfDay(args);
    if (name === "maketoy") return parseMakeToy(args);

    const allowed: readonly Arg[] = GRAMMAR[name];
    const command: Command = { name, styles: [], ...short ? { short } : {} };
    let reason = "";
    /** whether the reason quotes a word of theirs */
    let quoted = false;
    const text: string[] = [];

    // where words are expected, "on" and "off" only switch something when they are all there is
    const loneWord = args.filter(w => !/^<@!?\d+>$/.test(w) && parseDuration(w.toLowerCase()) === null).length === 1;

    for (const raw of args) {
        const word = raw.toLowerCase();
        const mention = /^<@!?(\d+)>$/.exec(raw);
        const channel = allowed.includes("channel") ? /^<#(\d+)>$/.exec(raw) : null;
        // once a blindfold's line has begun, a time in it is part of the line
        const duration = allowed.includes("duration") && !(WORDED_SWITCH.has(name) && text.length) ? parseDuration(word) : null;

        if (mention && !command.target) command.target = mention[1];
        else if (channel && !command.channelId) command.channelId = channel[1];
        else if (duration !== null && command.durationMs === undefined) command.durationMs = duration;
        else if (allowed.includes("range") && duration !== null && command.durationMaxMs === undefined) command.durationMaxMs = duration;
        else if (allowed.includes("padlock") && (SPECIAL_PADLOCKS as readonly string[]).includes(word) && !command.padlock)
            command.padlock = word as Command["padlock"];
        else if (allowed.includes("digits") && /^\d{3,8}$/.test(word) && !command.digits && (name === "code" || command.padlock === "code"))
            command.digits = word;
        else if (allowed.includes("topic") && (HELP_TOPICS as readonly string[]).includes(word) && !command.topic) command.topic = word as HelpTopic;
        else if (name === "help" && Object.hasOwn(GRAMMAR, word) && !command.topic && !command.about) command.about = word as CommandName;
        else if (allowed.includes("permissions") && (word === "all" || (PERMISSION_NAMES as string[]).includes(word))) {
            const named = word === "all" ? PERMISSION_NAMES : [word as keyof Permissions];
            command.permissions = [...new Set([...command.permissions ?? [], ...named])];
        }
        else if (name === "permit" && oneOf(ROLE_NAMES, word) && !command.role) command.role = word;
        else if (allowed.includes("action") && ACTIONS[name]?.includes(word) && !command.action) command.action = word as Command["action"];
        else if (allowed.includes("server") && /^\d{15,21}$/.test(word) && !command.serverId) command.serverId = word;
        else if (allowed.includes("presence") && (PRESENCES as readonly string[]).includes(word) && !command.presence) command.presence = word as Presence;
        else if (allowed.includes("level") && (COLLAR_LEVELS as readonly string[]).includes(word) && !command.level) command.level = word as CollarLevel;
        else if (allowed.includes("kind") && (BUDGET_KINDS as readonly string[]).includes(word) && !command.kind) command.kind = word as BudgetKind;
        else if (allowed.includes("colour") && (Object.hasOwn(COLOURS, word) || /^#[0-9a-f]{6}$/.test(word)) && !command.colour)
            command.colour = COLOURS[word] ?? word;
        else if (allowed.includes("style") && (COLLAR_STYLES as readonly string[]).includes(word) && !command.style) command.style = word as CollarStyle;
        else if (allowed.includes("tone") && [...BELL_TONES, "rattle"].includes(word) && !command.tone) command.tone = word as Command["tone"];
        else if (allowed.includes("mode") && (COLLAR_MODES as readonly string[]).includes(word) && !command.mode) command.mode = word as CollarMode;
        else if (allowed.includes("tight") && word === "tight") command.tight = true;
        else if (allowed.includes("hold") && word === "hold") command.hold = true;
        else if (allowed.includes("noise") && word !== "off" && (NOISES as readonly string[]).includes(word) && !command.noise) command.noise = word as Noise;
        else if (allowed.includes("pettype") && (PET_TYPES as readonly string[]).includes(word) && !command.petType) command.petType = word as PetType;
        else if (allowed.includes("gear") && (GEAR_PIECES as readonly string[]).includes(word) && !command.gear) command.gear = word as GearPiece;
        else if (allowed.includes("accessories") && (ACCESSORIES as readonly string[]).includes(word))
            command.accessories = [...new Set([...command.accessories ?? [], word as Accessory])];
        // letters only on both sides, so what comes out of the built gag can never be a command
        else if (allowed.includes("pairs") && /^\p{L}{1,3}=\p{L}{0,4}$/u.test(word)) command.pairs = [...command.pairs ?? [], word.split("=") as [string, string]].slice(-26);
        else if (allowed.includes("emoji") && /^(?:\p{Extended_Pictographic}[\u{FE0F}\u{200D}\p{Extended_Pictographic}\p{Emoji_Modifier}]*|<a?:\w+:\d+>)$/u.test(raw)) command.emoji = raw;
        else if (allowed.includes("pack") && (SPEECH_PACKS as readonly string[]).includes(word) && !command.pack) command.pack = word as SpeechPack;
        else if (allowed.includes("cursor") && (CURSORS as readonly string[]).includes(word) && !command.cursor) command.cursor = word as Cursor;
        else if (allowed.includes("styles") && GAG_IDS.has(word) && command.styles.length < MAX_LAYERS) command.styles.push(word);
        else if (allowed.includes("amount") && /^[1-9]$/.test(word) && command.amount === undefined) command.amount = Number(word);
        else if (allowed.includes("toggle") && /^(on|off)$/.test(word) && command.toggle === undefined
            && (loneWord || !allowed.includes("text") || (WORDED_SWITCH.has(name) && !text.length)))
            command.toggle = word === "on";
        else if (allowed.includes("value") && /^\d{1,4}$/.test(word) && command.value === undefined) command.value = Number(word);
        else if (allowed.includes("punishments") && (PUNISHMENTS as readonly string[]).includes(word)) {
            command.punishments = [...new Set([...command.punishments ?? [], word as Punishment])];
        } else if (allowed.includes("restraints") && (RESTRAINTS as readonly string[]).includes(word)) {
            command.restraints = [...new Set([...command.restraints ?? [], word as Restraint])];
        } else if (allowed.includes("protocols") && (PROTOCOLS as readonly string[]).includes(word)) {
            command.protocol = [...new Set([...command.protocol ?? [], word as Protocol])];
        } else if (allowed.includes("text")) text.push(raw);
        else if (!reason) {
            reason = `"${raw.slice(0, 30)}" isn't something !${name} understands`;
            quoted = true;
        }
    }

    // "!ending off" and the like carry no words, and a reward needs none
    // "off" takes no words, or whatever followed it would go out as typed
    if (!reason && WORDED_SWITCH.has(name) && command.toggle === false && text.length) reason = `!${name} off takes nothing more`;
    // "!dares add" is the only one of its kind that needs words
    if (!reason && name === "dares" && command.action !== "add") {
        if (text.length) reason = "!dares takes words only after add";
        else if (command.toggle === undefined && !command.action) reason = "!dares needs on, off, clear, or add and a dare";
    }
    if (allowed.includes("text") && command.toggle !== false && !((name === "reward" || name === "handover" || WORDED_SWITCH.has(name) || (name === "dares" && command.action !== "add") || (name === "conduct" && command.action === "fade")) && !text.length)) {
        const joined = text.join(" ");
        const rule = TEXT_RULES[name]!;
        if (!rule.pattern.test(joined) || /https?:/i.test(joined)) reason ||= `!${name} needs ${rule.hint}`;
        else command.text = joined;
    }
    if (!reason && (name === "addtime" || name === "removetime") && command.durationMs === undefined)
        reason = `!${name} needs a time, like 15m or 1h30m`;
    if (!reason && (name === "slow" || name === "wordlimit" || name === "ration" || name === "letters") && command.toggle !== false && !command.value)
        reason = `!${name} needs a number, or off`;
    if (!reason && command.role && command.permissions) reason = "!permit takes a role by itself, or permissions";
    if (!reason && name === "try" && !command.restraints) reason = `!try needs one or more of: ${RESTRAINTS.join(", ")}`;
    if (!reason && name === "darktimer" && !command.action && command.toggle !== false) reason = "!darktimer needs real, troll or off";
    if (!reason && name === "darksound" && !command.action && command.toggle !== false) reason = `!darksound needs ${DARK_SOUNDS.join(", ")} or off`;
    if (!reason && name === "torch" && command.amount !== undefined && command.amount > TORCH_RADIUS.length) reason = `!torch needs a size from 1 to ${TORCH_RADIUS.length}`;
    if (!reason && name === "restrain" && !command.restraints)
        reason = `!restrain needs one or more of: ${RESTRAINTS.join(", ")}`;
    if (!reason && name === "grant" && !command.value) reason = "!grant needs a number of messages";
    if (!reason && name === "protocol" && command.toggle !== false && !command.protocol)
        reason = `!protocol needs one or more of: ${PROTOCOLS.join(", ")}`;
    if (!reason && name === "choker" && ((command.amount ?? 1) > 3 || (command.amount === undefined && command.toggle === undefined)))
        reason = "!choker needs 1, 2, 3 or off";
    if (!reason && ["corner", "kneel", "kennel", "mummify"].includes(name) && command.toggle !== false && command.durationMs === undefined)
        reason = `!${name} needs a time, like 10m, or off`;
    if (!reason && ["allow", "ok", "deny"].includes(name) && !command.value) reason = `!${name} needs a number`;
    if (!reason && name === "code" && !command.digits) reason = "!code needs the 3 to 8 digit code";
    if (!reason && name === "presence" && !command.presence && command.toggle !== false) reason = "!presence needs online, idle, dnd or off";
    if (!reason && (name === "count" || name === "lines") && command.toggle !== false && !command.value)
        reason = name === "count" ? "!count needs a number, or off" : "!lines needs a number and a line, or off";
    if (!reason && name === "allowance" && command.toggle !== false && !(command.kind && command.value))
        reason = `!allowance needs ${BUDGET_KINDS.join(", ")} and a number, or off`;
    if (!reason && name === "talk" && !(command.value && command.value <= 60)) reason = "!talk needs 1 to 60 minutes";
    if (!reason && name === "volume" && !(command.value! >= MUFFLE_FLOOR && command.value! <= 100)) reason = `!volume needs ${MUFFLE_FLOOR} to 100`;
    if (!reason && name === "colour" && !command.colour && command.toggle !== false)
        reason = `!colour needs ${Object.keys(COLOURS).join(", ")}, #rrggbb or off`;
    if (!reason && (name === "draw" || name === "present") && command.toggle === undefined) reason = `!${name} needs on or off`;
    if (!reason && name === "style" && !command.style && command.toggle !== false) reason = `!style needs ${COLLAR_STYLES.join(", ")} or off`;
    if (!reason && name === "gagrule" && !command.pairs && command.toggle !== false) reason = "!gagrule needs letter rules like r=w, or off";
    if (!reason && name === "emoji" && !command.emoji && command.toggle !== false) reason = "!emoji needs one emoji, or off";
    if (!reason && name === "whisper" && !command.value && command.toggle !== false) reason = "!whisper needs how many words an hour, or off";
    if (!reason && name === "pack" && !command.pack && command.toggle !== false) reason = `!pack needs ${SPEECH_PACKS.join(", ")} or off`;
    if (!reason && name === "cursor" && !command.cursor && command.toggle !== false) reason = `!cursor needs ${CURSORS.join(", ")} or off`;
    if (!reason && name === "pair" && command.toggle !== false && command.restraints?.length !== 2) reason = "!pair needs two pieces, or off";
    if (!reason && name === "owned" && command.toggle === undefined) reason = "!owned needs on or off";
    if (!reason && name === "dare" && command.toggle !== false && command.durationMs === undefined) reason = "!dare needs how long, like 2h 15m, or off";
    if (!reason && name === "jar" && command.toggle !== false && !command.action && !(command.value! >= 2 && command.value! <= JAR_MAX))
        reason = `!jar needs 2 to ${JAR_MAX} strikes, empty or off`;
    if (!reason && name === "struggle" && command.toggle === undefined && command.restraints?.length !== 1) reason = "!struggle needs one piece, on or off";
    if (!reason && name === "box" && command.toggle !== false && !(command.durationMs && command.restraints)) reason = "!box needs a time and the pieces inside, or off";
    if (!reason && name === "tone" && !command.tone && command.toggle !== false) reason = `!tone needs ${BELL_TONES.join(", ")}, rattle or off`;
    if (!reason && name === "mode" && !command.mode && command.toggle !== false) reason = `!mode needs ${COLLAR_MODES.join(", ")} or off`;
    if (!reason && (name === "heel" || name === "extend") && command.durationMs === undefined) reason = `!${name} needs a time, like 10m`;
    if (!reason && name === "renew" && command.durationMs === undefined && !command.action && command.toggle !== false)
        reason = "!renew needs a time, accept or off";
    if (!reason && name === "build" && command.toggle !== false && !(command.restraints || command.protocol || command.hold))
        reason = "!build needs pieces, protocols or hold, or off";
    if (!reason && name === "mycolour" && !command.colour && command.toggle !== false)
        reason = `!mycolour needs ${Object.keys(COLOURS).join(", ")}, #rrggbb or off`;
    if (!reason && name === "gearcolour" && !(command.gear && (command.colour || command.toggle === false)))
        reason = `!gearcolour needs one of ${GEAR_PIECES.join(", ")} and a colour or off`;
    if (!reason && name === "wear" && !command.accessories && command.toggle !== false) reason = `!wear needs ${ACCESSORIES.join(" or ")}, or off`;
    if (!reason && name === "noise" && !command.noise && command.toggle !== false) reason = "!noise needs white, purr or off";
    if (!reason && name === "pettype" && !command.petType && command.toggle !== false) reason = `!pettype needs ${PET_TYPES.join(", ")} or off`;
    if (!reason && name === "reward" && command.toggle !== false && command.durationMs === undefined)
        reason = "!reward needs how long to fill, like 2h 15m, or off";
    if (!reason && command.amount !== undefined && name === "collar" && (!command.tight || command.amount > 3)) reason = "!collar tight takes 1 to 3, or off";
    if (!reason && name === "deck" && !command.punishments) reason = `!deck needs one or more of: ${PUNISHMENTS.join(", ")}`;
    if (!reason && name === "sass" && command.toggle !== false
        && !(command.value! >= 2 && command.value! <= JAR_MAX && ((command.action === "chaos") !== (command.punishments?.length === 1))
            && (command.action === "chaos" || (command.punishments!.length === 1 && !oneOf(RUNNING_TOYS, command.punishments![0]) && !["count", "lines"].includes(command.punishments![0])))))
        reason = `!sass needs 2 to ${JAR_MAX} rude strikes and one punishment that isn't a toy or a drill (or chaos), then a time per drained strike if you like; or off`;
    if (!reason && name === "tax" && command.toggle !== false
        && !(command.durationMs !== undefined && command.durationMs <= TAX_MAX_MS)) reason = "!tax needs up to 1h per rude strike, or cap and a time, or off";
    if (!reason && name === "conduct" && command.action === "fade" && (command.durationMs === undefined || command.durationMs > CONDUCT_FADE_MAX_MS))
        reason = "!conduct fade needs a time up to 7 days, like 30m";
    if (!reason && name === "roulette" && command.amount !== undefined && command.amount > 5) reason = "!roulette takes 1 to 5 pieces";
    if (!reason && name === "race" && command.toggle !== false && (command.durationMs === undefined || command.durationMs < RACE_MIN_MS || command.durationMs > HOUR))
        reason = "!race needs a time between pieces, 30s to 1h, then the line that ends it; or off";
    if (!reason && name === "chaos" && command.amount !== undefined && command.amount > 5) reason = "!chaos needs a severity from 1 to 5";
    if (!reason && name === "curse" && command.durationMs !== undefined && command.durationMs > CURSE_MAX_MS) reason = "!curse lasts up to 1h";
    if (!reason && name === "mood" && !(command.value! >= 1 && command.value! <= 5)) reason = "!mood takes 1 to 5";
    if (!reason && name === "mysterybox" && command.toggle !== false && !command.durationMs) reason = "!mysterybox needs when it opens, like 1h";
    if (!reason && (name === "nap" || name === "statue" || name === "hilo" || name === "guessgame" || name === "capture") && command.toggle !== false && !command.durationMs)
        reason = `!${name} needs a time, like 10m, or off`;
    if (!reason && name === "guess" && !command.durationMs) reason = "!guess needs the time you think is left, like 1h20m";
    if (!reason && name === "exclude" && !command.action) reason = "!exclude needs here and a time, off, or list";
    if (!reason && name === "exclude" && command.action === "here" && !command.durationMs) reason = "!exclude here needs a time, like 2h";
    if (!reason && name === "teasemeter" && command.toggle !== false && !command.action
        && !(command.punishments?.length === 1 && !oneOf(RUNNING_TOYS, command.punishments[0])))
        reason = "!teasemeter needs one punishment that isn't a toy, stop or off";

    const safe = quoted ? `!${name} has a word in it that it doesn't understand` : reason;
    return reason ? { ok: false, name, target: command.target, reason, safe } : { ok: true, command };
}
