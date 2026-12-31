/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// A keyholder's toys, strikes, dares and what runs by itself. Pure.

import { intentEnabled, intentPermission } from "./addons";
import { parseCommand } from "./commands";
import { condLine, withRule } from "./condRules";
import { chaos as rollDice, goodMark, rude as rudeStrike, startCurse, strike } from "./conduct";
import { holdsCollar } from "./events";
import { banLast, struck as countKind } from "./fxAct";
import { chatTime, HolderKit } from "./kit";
import { Outcome } from "./outcome";
import { parseLadder, PUNISHMENT_LABELS } from "./penalties";
import { roulette, startRace } from "./play";
import { clearQueued, describeQueued, enqueue, nextAt } from "./queue";
import { formatDuration } from "./text";
import { customToy, isRunningToy } from "./toys";
import { COND_LIMIT, CondRule, CONDUCT_FADE_MS, CURSE_DEFAULT_MS, CUSTOM_TOY_LIMIT, DARE_LIMIT, QUEUE_MAX_MS, SASS_DRAIN_MS } from "./types";

export function toyCommands(kit: HolderKit): Outcome | undefined {
    const {
        ctx, state, command, place, now, config, name, durationMs, done, refuse, collarCap, perms, id, need, notHolder, holds, notTheirs,
        toyCommand
    } = kit;

    switch (name) {
        case "toy": return need("toys") ?? toyCommand();
        case "maketoy": {
            const denied = need("toys");
            if (denied) return denied;
            const { toyName } = command;
            const made = customToy(state, toyName!);
            if (made && made.by !== id && !made.own && !holds) return refuse("Only whoever made that toy, or the collar's holder, changes it.");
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
            // one of your own never keeps a keyholder's out
            if (state.curse && (ctx.own || !config.holders || config.holders.includes(state.curse.by))) return refuse("A curse is already running.");
            const ms = durationMs ?? CURSE_DEFAULT_MS;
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
        default: return undefined;
    }
}
