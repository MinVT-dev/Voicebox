/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// A keyholder's collar, and everything that goes with one. Pure.

import { changeRestraints } from "./binding";
import { newCare, topUp } from "./companion";
import { BUDGET_FIELDS } from "./easing";
import { effectiveRestraints, holdsCollar, pairedOwner, parseSchedule } from "./events";
import { plural } from "./format";
import { pathLeft } from "./fx";
import { ownershipCard } from "./help";
import { chatTime, HolderKit, ownCollar, proofFor, putCollar } from "./kit";
import { Outcome } from "./outcome";
import { wordsHeld } from "./pastGag";
import { land, PUNISHMENT_LABELS, startCount, startLines } from "./penalties";
import { formatDuration } from "./text";
import { handedBy, isRunningToy } from "./toys";
import {
    BellTone, CALL_MAX_MS, CALL_MS, EARNED_STYLES, GagState, LONGEST_MS, MINUTE, noCollar, PROGRAM_LIMIT, SHOW_MAX_MS, SHOW_MS, VOW_MS,
    WHEEL_PUNISH_MS
} from "./types";

/** everything the collar carries, to put back what was set aside */
const collarOf = (state: GagState): Partial<GagState> => Object.fromEntries(Object.keys(noCollar()).map(key => [key, state[key as keyof GagState]]));

export function collarCommands(kit: HolderKit): Outcome | undefined {
    const {
        ctx, act, state, command, place, now, config, name, durationMs, lock, done, refuse, looks, dressed, collarCap, perms, id, need,
        owners, notHolder, holderMay, notTheirs
    } = kit;

    switch (name) {
        case "collar": {
            // theirs goes over one you put on yourself
            if (!ctx.own && ownCollar(state, config.holders)) {
                const put = act({ ...ctx, state: { ...state, ...noCollar() } });
                // yours comes off only for one that goes on: not when it's refused, or still waits for something
                return put.refused || !put.state.collar ? { ...put, state: put.refused ? state : { ...put.state, ...collarOf(state) } } : put;
            }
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
        case "feed":
 case "water":
 case "play": {
            const denied = need("adjust");
            if (denied) return denied;
            if (!state.care) return refuse("There are no care meters.");
            const kind = name === "feed" ? "food" : name === "water" ? "water" : "play";
            const care = topUp(state.care, kind, now, config.careDrainHours);
            return done({ ...state, care }, `${name === "feed" ? "Fed" : name === "water" ? "Watered" : "Played with"}: ${kind} is at ${care[kind]}%.`);
        }
        default: return undefined;
    }
}
