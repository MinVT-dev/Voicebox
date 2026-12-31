/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// What every command has at hand: the state, how to answer, and the steps that several of them share. Pure.

import { anythingOn, changeRestraints, dropTimed, setChoker, setRestraint, tighten } from "./binding";
import { CommandName } from "./commands";
import { blindfolded, blindfoldEnds, isBlindfoldEffect } from "./dark";
import { ADD_ONLY, eases } from "./easing";
import { effectiveRestraints, holderOnlyCollar, holdsCollar, randomGags, tightenGag, wornGag } from "./events";
import { plural } from "./format";
import { resolveLayers } from "./gags";
import { collarSummary, EVERY_PERMISSION } from "./help";
import { lifeAct } from "./life";
import { activeGag, countCollar, createLock, LockRequest, proofHolds, putSoftGag, safewordWorks, softGagFor } from "./lock";
import { Actor, CommandContext, Outcome } from "./outcome";
import { pastYourGag } from "./pastGag";
import { cleanNickname } from "./stats";
import { formatDuration } from "./text";
import { describeToys, isRunningToy, knownToy, startToy, stopToys, toyLabel } from "./toys";
import {
    CLICK_MS, COLLAR_DEFAULT_MS, CollarLevel, CORNER_MAX_MS, Effect, GagSetup, GagState, HARD_MAX_MS, LockLevel, LONGEST_MS, MINUTE,
    Permissions, Restraint, RESTRAINT_NAMES, RUNNING_TOYS, STRUGGLE_GAP_MS, STRUGGLE_ODDS, SURPRISE_MIN_MS, TOY_LIMIT, TWO_KEYS_MS,
    WHEEL_MINUTES
} from "./types";

/** the toy an approved task earns runs this long */
const REWARD_TOY_MS = 2 * MINUTE;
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
export const SENSORY: Restraint[] = ["blindfold", "earmuffs", "voice"];
const SENSORY_NAMES = "Blindfold, earmuffs and voice gag";
const isSensory = (effect: Effect) => effect.type === "restraint" && SENSORY.includes(effect.restraint);
/** whether a steel collar going on now stays through the safeword; one of your own never does */
export const proofFor = (state: GagState, level: CollarLevel | undefined, own?: boolean) =>
    level === "steel" ? !own && state.proofSteel !== false : undefined;
/**
 * Whether a change takes a keyholder's collar off, shortens it or opens a way to either. The wearer's own commands
 * never do that unless they switched the collar's lock off while free; a safeword-proof one stays regardless.
 */
export function opensCollar(before: GagState, after: GagState, me: string): boolean {
    if (!before.collar || before.collar === me || (before.collarUnlocked && !proofHolds(before))) return false;
    return after.collar !== before.collar || (before.collarLevel === "steel" && after.collarLevel !== "steel")
        || (after.collarUntil ?? 0) < (before.collarUntil ?? 0) || (after.renewal !== before.renewal && after.renewal?.by === me);
}
/** a collar put on, with its time never past the wearer's limit */
export function putCollar(state: GagState, by: string, level: CollarLevel | undefined, ms: number | undefined, now: number, capMs: number, own?: boolean, co?: string): GagState {
    const reportBase = { messages: state.log.messages, penalties: state.log.penalties };
    const collarProof = proofFor(state, level, own);
    return {
        ...state, collar: by, collarCo: co, collarUntil: now + Math.min(capMs, ms ?? capMs), collarStart: now, collarLevel: level ?? "leather", collarProof,
        // a collar of your own reports to nobody
        reportedAt: own ? undefined : now, reportBase, pendingCollar: undefined
    };
}
const RESTRAINT_COMMANDS: Record<string, Restraint> = { blindfold: "blindfold", mute: "voice" };
/** Discord shows this as a countdown that keeps running for whoever reads it */
export const chatTime = (at: number) => `<t:${Math.round(at / 1000)}:R>`;
/** whether the collar is one the wearer put on themselves: nobody's whose key it is */
export const ownCollar = (state: GagState, holders: string[] | undefined) => !!state.collar && !!holders && !holders.includes(state.collar);

/** a command can carry out another one inside it: both ways in, handed over by the file that has them */
interface Again {
    act(ctx: CommandContext): Outcome;
    perform(ctx: CommandContext): Outcome;
}

/** for anybody's command */
export function kitOf(ctx: CommandContext, again: Again) {
    const { act, perform } = again;
    const { state, command, actor, place, now, config } = ctx;

    const { name, durationMs, styles } = command;

    const { lock } = state;
    const done = (next: GagState, reply: string): Outcome => ({ state: next, reply });

    const refuse = (reply: string): Outcome => ({ state, reply, refused: true });
    const looks = { title: config.cardTitle, petName: config.petNameCards, extra: config.cardExtra, careHours: config.careDrainHours };

    const shownName = looks.petName && state.petName ? cleanNickname(state.petName) : "";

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

    return {
        ctx, act, perform, state, command, actor, place, now, config, name, durationMs, styles, lock, done, refuse, looks, shownName,
        newLock, intensityStep, retune, apply, blindfold, deprive, restrain, restrainMany, flip, choker, softGag, savedOutfit, struggle,
        dressed, collarCap, extend, answerRenewal, ownCommand, lifeRun
    };
}
export type Kit = ReturnType<typeof kitOf>;

/** for a keyholder's command: what they may do, and whose collar it is */
export function holderKit(kit: Kit, actor: Extract<Actor, { kind: "keyholder"; }>) {
    const { ctx, state, command, place, now, config, durationMs, lock, done, refuse } = kit;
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

    return { ...kit, actor, perms, id, need, owners, notHolder, holderMay, letOut, holds, notTheirs, toyCommand, rewarded };
}
export type HolderKit = ReturnType<typeof holderKit>;
