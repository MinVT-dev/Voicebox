/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// A keyholder's gags, locks, approvals, the kennel and the leash, and how you're shown to others. Pure.

import { changeRestraints, dropTimed, isWrapping, mummify, pin, startKneeling } from "./binding";
import { pinnedTo } from "./events";
import { plural } from "./format";
import { resolveLayers } from "./gags";
import { HolderKit } from "./kit";
import { casualGags, describeState, releaseLock } from "./lock";
import { petAccessoriesFor } from "./looks";
import { Outcome } from "./outcome";
import { fed, meterLevel, newMystery, PET_KINDS } from "./pets";
import { plainPhrase } from "./speech";
import { formatDuration } from "./text";
import { KENNEL_MAX_MS, KNEEL_MAX_MS, LEASH_MS, MINUTE, NOISE_NAMES } from "./types";

export function gagCommands(kit: HolderKit): Outcome | undefined {
    const { ctx, state, command, place, now, config, name, durationMs, styles, lock, done, refuse, newLock, softGag, id, need, letOut } = kit;

    switch (name) {
        case "gag": {
            const denied = need("gag");
            if (denied) return denied;
            if (!lock) return softGag();
            // changing what a locked wearer has on is an adjustment, and it never touches the timer
            const deniedAdjust = need("adjust");
            if (deniedAdjust) return deniedAdjust;
            const gag = { ...resolveLayers(styles, config.defaultGag, ctx.rng), intensity: lock.gag.intensity, creep: lock.gag.creep };
            const ignored = durationMs ? " The time was ignored: the lock keeps its own timer." : "";
            return done({ ...state, lock: { ...lock, gag } }, `Locked gag changed.${ignored}`);
        }
        case "ungag": {
            const denied = need("release");
            if (denied) return denied;
            if (!lock && !casualGags(state, now).length) return refuse("Not gagged.");
            // every casual gag goes, not only this chat's: one left running elsewhere can't be seen from here
            return letOut("Released.", () => ({ ...releaseLock(state, "keyholder", now), soft: [] }));
        }
        case "unlock":
            return need("release") ?? (lock ? letOut("Unlocked.", () => releaseLock(state, "keyholder", now)) : refuse("Nothing is locked."));
        case "lock":
        case "helpless": {
            const denied = need(name === "lock" ? "lock" : "helpless");
            if (denied) return denied;
            if (lock) return refuse("Already locked.");
            const result = newLock(name === "lock" ? "strict" : "helpless", id, command.padlock ?? (durationMs ? "both" : "keyholder"));
            if (!result.ok) return refuse(result.reason);
            const outcome = done({ ...state, lock: result.value }, describeState({ ...state, lock: result.value }, place, now, true));
            // a message carrying a combination is hidden from the wearer's desktop
            return command.padlock === "code" ? { ...outcome, hide: true } : outcome;
        }
        case "allow": {
            const denied = need("restrain");
            if (denied) return denied;
            const allowed = Math.min(100, (state.allowed ?? 0) + command.value!);
            return done({ ...state, allowed }, `${plural(allowed, "message")} allowed.`);
        }
        case "phrase":
        case "unphrase": {
            const denied = need("rules");
            if (denied) return denied;
            const phrase = command.text!;
            const others = (state.phrases ?? []).filter(p => plainPhrase(p) !== plainPhrase(phrase));
            const phrases = name === "phrase" ? [...others, phrase].slice(-40) : others;
            return done({ ...state, phrases }, "Phrasebook updated.");
        }
        case "kneel": {
            const denied = need("punish");
            if (denied) return denied;
            if (command.toggle === false) return done(dropTimed(state, e => e.type === "kneel"), "Up you get.");
            const next = startKneeling(state, command.text!, durationMs!, now);
            return done(next, `Kneeling for ${formatDuration(Math.min(durationMs!, KNEEL_MAX_MS))}.`);
        }
        case "ok":
        case "deny": {
            const denied = need("restrain");
            if (denied) return denied;
            return state.held?.some(h => h.n === command.value)
                ? { state, reply: "", review: { n: command.value!, ok: name === "ok" } }
                : refuse("Nothing is waiting under that number.");
        }
        case "kennel": {
            const denied = need("punish");
            if (denied) return denied;
            if (command.toggle === false) return done(dropTimed(state, e => e.type === "pin" && e.pin === "kennel"), "Kennel open.");
            const channelId = command.channelId ?? place.channelId;
            return done(pin(state, "kennel", channelId, durationMs!, now),
                `Kept in <#${channelId}> for ${formatDuration(Math.min(durationMs!, KENNEL_MAX_MS))}.`);
        }
        case "leash": {
            const denied = need("restrain");
            if (denied) return denied;
            const on = command.toggle ?? pinnedTo(state, now)?.pin !== "leash";
            return on ? done(pin(state, "leash", place.channelId, LEASH_MS, now), "Leashed here.")
                : done(dropTimed(state, e => e.type === "pin" && e.pin === "leash"), "Leash off.");
        }
        case "tug":
            return need("restrain") ?? { state, reply: "Tugged.", tug: { channelId: place.channelId, guildId: place.guildId ?? undefined } };
        case "mummify": {
            const denied = need("restrain");
            if (denied) return denied;
            if (command.toggle === false) return done(dropTimed(state, isWrapping), "Unwrapped.");
            return done(mummify(state, durationMs!, now), `Wrapping one item every ${formatDuration(Math.max(durationMs!, MINUTE))}.`);
        }
        case "petname":
        case "statustext": {
            const denied = need("rename");
            if (denied) return denied;
            const key = name === "petname" ? "petName" : "statusText";
            const text = command.toggle === false ? undefined : command.text;
            const what = name === "petname" ? "Pet name" : "Status";
            return done({ ...state, [key]: text }, `${what} ${text ? "set" : "cleared"}.`);
        }
        case "presence": {
            const denied = need("rename");
            if (denied) return denied;
            const presence = command.toggle === false ? undefined : command.presence;
            return done({ ...state, presence }, presence ? `Presence kept on ${presence}.` : "Presence is theirs again.");
        }
        case "bio": {
            const denied = need("rename");
            if (denied) return denied;
            const bioText = command.toggle === false ? undefined : command.text;
            return done({ ...state, bioText }, `Bio ${bioText ? "set" : "cleared"}.`);
        }
        case "pet":
        case "scold": {
            const denied = need(name === "pet" ? "adjust" : "punish");
            if (denied) return denied;
            if (name === "scold") return { state, reply: "Scolded.", praise: name };
            const next = fed(state, now);
            const level = meterLevel(next, now);
            return { state: next, reply: level === undefined ? "Petted." : `Petted. Their attention bar is at ${level}%.`, praise: name };
        }
        case "noise": {
            const denied = need("restrain");
            if (denied) return denied;
            const noise = command.toggle === false ? undefined : command.noise;
            return done({ ...state, noise }, noise ? `Under their earmuffs: ${NOISE_NAMES[noise as keyof typeof NOISE_NAMES]}.` : "Their noise is their own choice again.");
        }
        case "actions": {
            const denied = need("rules");
            if (denied) return denied;
            const actions = command.toggle === false ? undefined : command.text!.split(",").map(a => a.trim()).filter(Boolean);
            // the words are never repeated back
            return done({ ...state, actions, ownActions: ctx.own && actions ? true : undefined },
                actions ? `${plural(actions.length, "action")}: one ends each of their messages.` : "No more actions.");
        }
        case "mystery": {
            const denied = need("rules");
            if (denied) return denied;
            if (command.toggle === false) return done({ ...state, mystery: undefined }, "No more mystery rule.");
            if (state.mystery && !state.mystery.shown) return refuse("A mystery rule is already running.");
            return done({ ...state, mystery: newMystery(ctx.rng) }, "A mystery rule is on. Breaking it is a strike; it shows after three.");
        }
        case "pettype": {
            const denied = need("restrain") ?? need("rules");
            if (denied) return denied;
            const kind = command.toggle === false ? undefined : command.petType;
            const result = changeRestraints(state, [["cursor", !!kind]], now);
            if (!kind) {
                if (!state.petType) return refuse("They aren't any kind of pet.");
                return done({ ...result.state, petType: undefined, pack: undefined, accessories: undefined, cursor: result.state.restraints.cursor ? result.state.cursor : undefined },
                    ["No more pet type.", ...result.refused].join(" "));
            }
            return done({ ...result.state, petType: kind, pack: kind, accessories: petAccessoriesFor(config.petAccessories, kind), cursor: PET_KINDS[kind].cursor },
                `They're a ${kind} now: speech, ears, tail and pointer.`);
        }
        case "meter": {
            const denied = need("restrain");
            if (denied) return denied;
            const meter = command.toggle === false ? undefined : { level: 100, at: now };
            return done({ ...state, meter }, meter ? "Their attention bar is on: it drains in two hours, and !pet fills it." : "Attention bar off.");
        }
        default: return undefined;
    }
}
