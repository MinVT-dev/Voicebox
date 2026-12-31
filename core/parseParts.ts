/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// How the commands with a shape of their own are read. Pure.

import { AddonTest, Intent, parseIntent } from "./addons";
import { parseCommand } from "./commands";
import { FxCommand } from "./fx";
import { FxArgs, readFx } from "./fxParse";
import { CommandName } from "./grammar";
import { LIFE_COUNTED, LIFE_TEXT, LIFE_TIMED, LifeName } from "./life";
import { closestSetting, findSetting, readValue, SETTING_GROUPS, SettingGroup, SettingValue, specOf } from "./ownSettings";
import { RoleName } from "./roles";
import { cleanNickname } from "./stats";
import { parseDuration } from "./text";
import {
    Accessory, BellTone, BudgetKind, CollarLevel, CollarMode, CollarStyle, Cursor, GearPiece, HelpTopic, Noise, Permissions, PetType,
    Presence, Protocol, Punishment, Restraint, RUNNING_TOYS, Scope, SPECIAL_PADLOCKS, SpeechPack, TOY_EFFECTS, TOY_NAMES, TOY_PATTERNS,
    TOY_SOUNDS, ToyEffect, ToyPattern, ToySound
} from "./types";

/** the commands that put something on with an optional time and an optional line of words */
export const WORDED_SWITCH = new Set(["blindfold", "deprive"]);

/** what comes after "!toy" besides a toy */
const TOY_VERBS = ["stop", "mystery", "surprise", "reward", "jar", "off", "on"];
const TOY_NAME = /^\p{L}{2,16}$/u;

/** a sound a toy of your own adds to messages: plain words, so none can be a command, a ping or a link */
const TOY_WORD = /^\p{L}[\p{L} '’~-]{0,19}$/u;
const TOY_WORD_LIMIT = 6;
export const HOURS = /^(?:[01]?\d|2[0-3]):[0-5]\d-(?:[01]?\d|2[0-3]):[0-5]\d$/;
export const MENTION = /^<@!?(\d+)>$/;
export const oneOf = <T extends string>(list: readonly T[], word: string): word is T => (list as readonly string[]).includes(word);

/** whether a keyholder may call a toy of theirs this: not what a built-in one, a pattern or a verb is called */
const freeName = (word: string) =>
    TOY_NAME.test(word) && ![TOY_NAMES, TOY_PATTERNS, TOY_SOUNDS, TOY_EFFECTS, TOY_VERBS].some(list => oneOf(list as readonly string[], word));

/** The first mention is who it's for; everything else is returned as it was typed. */
export function splitMention(args: string[]): [target: string | undefined, rest: string[]] {
    const at = args.findIndex(word => MENTION.test(word));
    return at === -1 ? [undefined, args] : [MENTION.exec(args[at])![1], args.filter((_, i) => i !== at)];
}

/** the effects' commands. Words of the sender's own count as speech, like in any other command */
export function parseFx(name: FxCommand, args: string[]): Parsed {
    const [target, rest] = splitMention(args);
    const read = readFx(name, rest);
    if (!read.ok) return { ok: false, name, target, reason: read.reason, safe: read.reason };
    const text = read.args.text || read.args.answer;
    return { ok: true, command: { name, styles: [], fx: read.args, ...target ? { target } : {}, ...text ? { text } : {} } };
}

/** the round 19 commands: a mention, then a time or number where the command takes one, then plain words */
export function parseLife(name: LifeName, args: string[]): Parsed {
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
export function parseBundle(args: string[]): Parsed {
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
export function parseCoowner(args: string[]): Parsed {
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

/** The words of a command inside another one. They count as said: without them the outer one would carry them past a gag. */
export function wordsIn(line: string): string | undefined {
    const parsed = parseCommand(line);
    return parsed?.ok ? parsed.command.text : undefined;
}

/** an answer as it is compared: letters and numbers in lower case, one space between words */
export const plainAnswer = (text: string): string =>
    text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").replace(/\s+/g, " ").trim();

/** a few words at most, so answering can never be a way of talking */
const isAnswer = (answer: string) => !!answer && answer.length <= 30 && answer.split(" ").length <= 3;

/** "!riddle 15m What has keys but no locks = piano", "!riddle off", "!riddle" */
export function parseRiddle(args: string[]): Parsed {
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
export function parseSolve(args: string[]): Parsed {
    const answer = plainAnswer(args.join(" "));
    const reason = "!solve needs an answer of up to three words";
    return isAnswer(answer) ? { ok: true, command: { name: "solve", styles: [], text: answer } } : { ok: false, name: "solve", reason, safe: reason };
}

/** "!naming Bunny Mochi Pip": two or three pet names to pick from */
export function parseNaming(args: string[]): Parsed {
    const [target, words] = splitMention(args);
    if (words.length === 1 && words[0].toLowerCase() === "off")
        return { ok: true, command: { name: "naming", styles: [], toggle: false, ...target ? { target } : {} } };
    const names = words.map(cleanNickname).filter(Boolean);
    const reason = "!naming needs two or three names, one word each";
    if (names.length < 2 || words.length > 3 || names.length !== words.length) return { ok: false, name: "naming", target, reason, safe: reason };
    return { ok: true, command: { name: "naming", styles: [], names, text: names.join(" "), ...target ? { target } : {} } };
}

/** "!trick sit" and "!jingle trill" or "!jingle off": one word off a fixed list */
export function parsePick(name: "trick" | "jingle" | "bed", args: string[], list: readonly string[]): Parsed {
    const [target, words] = splitMention(args);
    const word = words.length === 1 ? words[0].toLowerCase() : "";
    const named = target ? { target } : {};
    if (name !== "trick" && word === "off") return { ok: true, command: { name, styles: [], toggle: false, ...named } };
    const reason = `!${name} needs ${list.join(", ")}${name !== "trick" ? " or off" : ""}`;
    return list.includes(word) ? { ok: true, command: { name, styles: [], text: word, ...named } } : { ok: false, name, target, reason, safe: reason };
}

/** "!ootd black hoodie", or "!ootd" to look */
export function parseOutfitOfDay(args: string[]): Parsed {
    const [target, words] = splitMention(args);
    const text = words.join(" ").slice(0, 200);
    const reason = "!ootd needs plain words about what you're wearing";
    if (/https?:/i.test(text)) return { ok: false, name: "ootd", target, reason, safe: reason };
    return { ok: true, command: { name: "ootd", styles: [], ...text ? { text } : {}, ...target ? { target } : {} } };
}

/** "!addon ntfy ping", "!addon ha flash","!addon chaster addtime 10m", "!addon toy pulse"; "!addon test chaster" for the wearer. */
export function parseAddon(args: string[]): Parsed {
    const [target, words] = splitMention(args);
    const asked = parseIntent(words, word => parseDuration(word.toLowerCase()));
    // the reasons never hold a word of theirs, so they can be sent back
    if (typeof asked === "string") return { ok: false, name: "addon", target, reason: asked, safe: asked };
    return { ok: true, command: { name: "addon", styles: [], ...target ? { target } : {}, addon: asked } };
}

/** "!toy", "!toy wand 3 5m wave", "!toy stop", "!toy mystery 3m", "!toy surprise 20m 18:00-23:00", "!toy reward feather". */
export function parseToy(args: string[]): Parsed {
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
export function parseMakeToy(args: string[]): Parsed {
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
export function parseSet(args: string[]): Parsed {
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
    /** help with only what fits this moment */
    rightNow?: true;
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
