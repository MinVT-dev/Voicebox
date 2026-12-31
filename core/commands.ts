/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { JINGLES, TRICKS } from "./companion";
import { COND_COMMANDS } from "./condRules";
import { BED } from "./extras";
import { isFxCommand } from "./fx";
import { GAG_IDS } from "./gags";
import { ACTIONS, Arg, CommandName, GRAMMAR, OWNER_COMMANDS } from "./grammar";
import { isLife } from "./life";
import {
    Command, HOURS, MENTION, oneOf, parseAddon, parseBundle, parseCoowner, Parsed, parseFx, parseLife, parseMakeToy, parseNaming,
    parseOutfitOfDay, parsePick, parseRiddle, parseSet, parseSolve, parseToy, splitMention, WORDED_SWITCH, wordsIn
} from "./parseParts";
import { ROLE_NAMES } from "./roles";
import { editDistance, parseDuration } from "./text";
import {
    ACCESSORIES, Accessory, BELL_TONES, BUDGET_KINDS, BudgetKind, COLLAR_LEVELS, COLLAR_MODES, COLLAR_STYLES, CollarLevel, CollarMode,
    CollarStyle, COLOURS, CONDUCT_FADE_MAX_MS, Cursor, CURSORS, DARK_SOUNDS, GEAR_PIECES, GearPiece, HELP_TOPICS, HelpTopic, HOUR, JAR_MAX,
    MAX_LAYERS, MUFFLE_FLOOR, Noise, NOISES, PERMISSION_NAMES, Permissions, PET_TYPES, PetType, Presence, PRESENCES, Protocol, PROTOCOLS,
    Punishment, PUNISHMENTS, RACE_MIN_MS, Restraint, RESTRAINTS, RUNNING_TOYS, SPECIAL_PADLOCKS, SPEECH_PACKS, SpeechPack, TORCH_RADIUS
} from "./types";

export { type CommandName,GRAMMAR, isOwnerName } from "./grammar";
export { type Command, type Parsed,plainAnswer } from "./parseParts";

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
        else if (name === "help" && word === "now" && args.length === 1) command.rightNow = true;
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
        && !(command.durationMs !== undefined)) reason = "!tax needs a time per rude strike, or cap and a time, or off";
    if (!reason && name === "conduct" && command.action === "fade" && (command.durationMs === undefined || command.durationMs > CONDUCT_FADE_MAX_MS))
        reason = "!conduct fade needs a time up to 7 days, like 30m";
    if (!reason && name === "roulette" && command.amount !== undefined && command.amount > 5) reason = "!roulette takes 1 to 5 pieces";
    if (!reason && name === "race" && command.toggle !== false && (command.durationMs === undefined || command.durationMs < RACE_MIN_MS || command.durationMs > HOUR))
        reason = "!race needs a time between pieces, 30s to 1h, then the line that ends it; or off";
    if (!reason && name === "chaos" && command.amount !== undefined && command.amount > 5) reason = "!chaos needs a severity from 1 to 5";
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
