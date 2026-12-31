/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// What your own commands do to you: your ways out, and what you put on yourself. Pure.

import { alertsCard } from "./alerts";
import { anythingOn, dropTimed } from "./binding";
import { addOutfit, die, guessShare, hiloResult } from "./companion";
import { reportDare, reroll, takeDare } from "./conduct";
import { ESCAPE_CHANCE, isCaptured } from "./extras";
import { plural } from "./format";
import { logCard, ownershipCard } from "./help";
import { Kit } from "./kit";
import { adjustTime, casualGags, cornered, hashCode, releaseEverything, releaseLock, safewordWorks, sharedAdd } from "./lock";
import { Actor, Outcome } from "./outcome";
import { pastYourGag } from "./pastGag";
import { formatDuration } from "./text";
import { stopAllToys } from "./toys";
import { CODE_COOLDOWN_MS, CODE_TRIES, CORNER_MAX_MS, MINUTE } from "./types";

export function ownCommands(kit: Kit, actor: Extract<Actor, { kind: "self"; }>): Outcome {
    const {
        ctx, state, command, now, config, name, durationMs, styles, lock, done, refuse, looks, retune, blindfold, deprive, restrain,
        restrainMany, flip, choker, softGag, struggle, extend, answerRenewal, ownCommand
    } = kit;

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
