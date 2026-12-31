/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// A keyholder's rules, tasks, time and restraints. Pure.

import { addOrder, allowSpeech, endCorner, startCorner } from "./binding";
import { withRule } from "./condRules";
import { blindfolded, lighterThanHeavy } from "./dark";
import { effectiveRestraints, randomGags } from "./events";
import { plural } from "./format";
import { struck as countKind } from "./fxAct";
import { logCard } from "./help";
import { HolderKit } from "./kit";
import { castVote } from "./life";
import { adjustTime, cornered, createLock, describeState, releaseLock, sharedAdd } from "./lock";
import { Outcome } from "./outcome";
import { addPenalty, forgive } from "./penalties";
import { formatDuration } from "./text";
import { handedBy } from "./toys";
import { DarkSound, DarkTimer, LONGEST_MS, MINUTE, SPEAK_MAX_MS, SWAP_LIMIT, TORCH_DEFAULT_SIZE, WHEEL_MINUTES } from "./types";

/** a look from under the blindfold lasts this long when no time is given */
const PEEK_MS = 10_000;

export function ruleCommands(kit: HolderKit): Outcome | undefined {
    const {
        ctx, state, command, place, now, config, name, durationMs, lock, done, refuse, retune, blindfold, deprive, restrain, restrainMany,
        flip, choker, perms, id, need, letOut, rewarded
    } = kit;

    switch (name) {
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
            const result = addPenalty(state, "keyholder", now, ctx.rng, durationMs ?? 5 * MINUTE, command.punishments, perms.toys);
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
        default: return undefined;
    }
}
