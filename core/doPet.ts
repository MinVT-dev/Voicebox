/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// A keyholder's pet care, tricks, games of chance, macros and outfits. Pure.

import { changeRestraints, dropTimed } from "./binding";
import { parseCommand } from "./commands";
import { die, isPose, mineCard, plaqueCard } from "./companion";
import { effectiveRestraints } from "./events";
import { BED, CAPTURE_PIECES, ESCAPE_TRIES, isCaptured } from "./extras";
import { plural } from "./format";
import { GAG_IDS, getGag } from "./gags";
import { chatTime, HolderKit } from "./kit";
import { logOwner } from "./life";
import { activeGag, putSoftGag } from "./lock";
import { Outcome } from "./outcome";
import { formatDuration } from "./text";
import { CALL_MS, Effect, HARD_MAX_MS, noRestraints, Outfit, PAIR_LIMIT, Restraint, RESTRAINT_NAMES, RESTRAINTS, TOTAL_OUTFIT } from "./types";

/** what only means something sent by somebody else */
/** a mystery box: how often it is rare, and what each kind can hold */
const RARE_ODDS = 0.15;
const COMMON_PIECES: Restraint[] = ["mitts", "earmuffs", "blinkers", "meek", "bell"];
const RARE_PIECES: Restraint[] = ["hood", "straitjacket", "spreader", "sealed", "armbinder"];
const RIDDLE_TRIES = 5;
/** how many macros one keyholder may keep */
const MACRO_LIMIT = 20;

export function petCommands(kit: HolderKit): Outcome | undefined {
    const {
        ctx, act, state, command, place, now, config, name, durationMs, styles, lock, done, refuse, shownName, savedOutfit, perms, id, need,
        notHolder, holderMay, notTheirs
    } = kit;

    switch (name) {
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
        case "higher":
 case "lower":
 case "guess":
 case "escape": return refuse("That's theirs to answer.");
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
        default: return undefined;
    }
}
