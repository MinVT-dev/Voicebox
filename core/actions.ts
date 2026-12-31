/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { loosens, notePut } from "./binding";
import { Command, parseCommand } from "./commands";
import { careLines, outfitCard, passportCard, plainLine, plaqueCard } from "./companion";
import { claimDark, DARK_KEPT, keptDark } from "./dark";
import { collarCommands } from "./doCollar";
import { gagCommands } from "./doGag";
import { heldCommands } from "./doHeld";
import { ownCommands } from "./doOwn";
import { petCommands } from "./doPet";
import { ruleCommands } from "./doRules";
import { toyCommands } from "./doToys";
import { ADD_ONLY, eases, OFFERED, OPENS } from "./easing";
import { armsBound, effectiveRestraints, holderOnlyCollar, holdsCollar, worksBound } from "./events";
import { dashCard } from "./extras";
import { isFxCommand } from "./fx";
import { fxAct } from "./fxAct";
import { commandHelp, contractCard, keyholderHelp, menuCard, menuFor, oneLine, profileSummary, rulesCard, statusCard, todayCard } from "./help";
import { holderKit, kitOf, ownCollar, putCollar } from "./kit";
import { isLife, noteTally, pinLine } from "./life";
import { safewordWorks } from "./lock";
import { nowHelp } from "./nowHelp";
import { CommandContext, Outcome } from "./outcome";
import { wordsHeld } from "./pastGag";
import { inspectCard } from "./play";
import { sceneLine } from "./scenes";
import { monthCard, strikesOf } from "./stats";
import { isRunningToy } from "./toys";
import { GagState, LONGEST_MS } from "./types";
import { whatsNewCard } from "./whatsnew";

export { eases } from "./easing";
export { type Actor, type CommandConfig, type CommandContext, type Outcome } from "./outcome";

/** The offered collar closes: its vow was typed. */
export function closeCollar(state: GagState, now: number, capMs: number): GagState {
    const offer = state.pendingCollar;
    return offer ? putCollar(state, offer.by, offer.level, offer.ms, now, Math.min(LONGEST_MS, capMs), offer.own, offer.co) : state;
}
export const COLLAR_HELD = "Your collar: only your keyholders take things off you.";

export function executeCommand(ctx: CommandContext): Outcome {
    const outcome = judge(ctx);
    const { state: before, actor: who, command: { name }, config: { ownCommands } } = ctx;
    // under a collar your own commands make nothing lighter, unless you let typed ones do more: those are judged where they run
    if (who.kind === "self" && before.collar && !outcome.refused && !(who.typed && ownCommands) && !OPENS.has(name) && name !== "safeword"
        && (loosens(before, outcome.state) || (!OFFERED.has(name) && eases(before, outcome.state))))
        return { state: before, reply: COLLAR_HELD, refused: true };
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
    // a collar of your own holds you, never your keyholders
    const holder = ownCollar(state, config.holders) ? undefined : state.collar;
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

/** Whether a command only made things longer or harder, by the same list that a steel collar uses. */
export const onlyAdded = (before: GagState, after: GagState, command: Command, now: number): boolean =>
    !!ADD_ONLY[command.name]?.(before, command, now) && !eases(before, after);

/** Carries a command out, and notes whose a blindfold is that it put on. */
function perform(ctx: CommandContext): Outcome {
    const outcome = act(ctx);
    if (outcome.refused) return outcome;
    const { state, command, actor, now } = ctx;
    const worded = command.name === "blindfold" || command.name === "deprive";
    const asked = command.toggle !== false && (worded || (command.name === "restrain" && !!command.restraints?.includes("blindfold")));
    const by = actor.kind === "keyholder" && !ctx.own ? actor.id : "self";
    const next = claimDark(state, notePut(state, outcome.state, by), by, now, asked, worded ? command.text : undefined);
    const result = next === outcome.state ? outcome : { ...outcome, state: next };
    // what a keyholder added, took off and marked, counted for the owners' week
    return by !== "self" && !result.refused ? { ...result, state: noteTally(state, result.state, command.name, by, now) } : result;
}

function act(ctx: CommandContext): Outcome {
    const kit = kitOf(ctx, { act, perform });
    const { state, command, actor, place, now, config, name, done, refuse, looks, shownName, lifeRun } = kit;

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
    if (name === "passport") return done(state, passportCard(state, shownName, plainLine(config.petTreat ?? "")));
    if (name === "plaque") return done(state, plaqueCard(state, now, effectiveRestraints(state, now), shownName));
    if (name === "care" && command.toggle === undefined)
        return state.care ? done(state, ["**Care**", ...careLines(state.care, now, config.careDrainHours).map(line => `- ${line}`)].join("\n")) : refuse("There are no care meters.");
    // your outfit log is your own words, so it stays home while anything holds them
    if (name === "ootd" && command.text === undefined)
        return wordsHeld(state, now) ? refuse("The outfit log stays home while anything holds their words.") : done(state, outfitCard(state));
    // your own "!help" is answered where it was typed, since other bots use that word
    if (name === "help") return done(state, actor.kind === "keyholder" ? command.rightNow ? nowHelp(state, now, actor.perms, safewordWorks(state)) : command.about ? commandHelp(command.about) : keyholderHelp(actor.perms, command.topic) : "");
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
    if (isLife(name)) return lifeRun();
    if (isFxCommand(name)) {
        const self = actor.kind === "self";
        const { run, ...r } = fxAct(name, {
            state, now, self, id: actor.kind === "keyholder" && !ctx.own ? actor.id : "self", perms: actor.kind === "keyholder" ? actor.perms : undefined,
            holds: actor.kind === "keyholder" && !ctx.own && holdsCollar(state, actor.id), free: safewordWorks(state), wide: actor.kind === "self" && !!actor.typed && !!config.ownCommands, holderOnly: config.holderOnly, args: command.fx ?? {}, place, rng: ctx.rng
        });
        const picked = run ? parseCommand(run) : null;
        return picked?.ok ? { ...r, run: [picked.command] } : r;
    }
    if (actor.kind === "self") return ownCommands(kit, actor);

    const theirs = holderKit(kit, actor);
    const { perms, need } = theirs;
    // a toy handed out as a punishment needs the toys permission too
    if (["punish", "wheel", "deck"].includes(name) && command.punishments?.some(isRunningToy) && !perms.toys) return need("toys")!;

    return toyCommands(theirs) ?? gagCommands(theirs) ?? collarCommands(theirs) ?? petCommands(theirs) ?? heldCommands(theirs) ?? ruleCommands(theirs)
        ?? refuse("That isn't something a keyholder asks for.");
}
