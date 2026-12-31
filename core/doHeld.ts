/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// A keyholder's boxes, hours, modes, vows, renewals and rewards. Pure.

import { pin } from "./binding";
import { parseSchedule } from "./events";
import { plural } from "./format";
import { chatTime, HolderKit } from "./kit";
import { releaseLock } from "./lock";
import { Outcome } from "./outcome";
import { formatDuration } from "./text";
import { HARD_MAX_MS, HEEL_MAX_MS, MINUTE, RENEW_MS, RESTRAINTS } from "./types";

/** only pictures kept by Discord itself are ever fetched */
const DISCORD_PICTURE = /^https:\/\/(?:cdn\.discordapp\.com|media\.discordapp\.net)\/attachments\//;

export function heldCommands(kit: HolderKit): Outcome | undefined {
    const {
        ctx, state, command, place, now, name, durationMs, lock, done, refuse, savedOutfit, dressed, collarCap, extend, id, need, notHolder,
        holderMay, letOut
    } = kit;

    switch (name) {
        case "box": {
            const denied = need("restrain");
            if (denied) return denied;
            if (command.toggle === false) return done({ ...state, box: undefined }, "The box is put away.");
            if (state.box) return refuse("A box is already waiting.");
            const at = now + Math.min(HARD_MAX_MS, durationMs!);
            // what's inside is never said
            return done({ ...state, box: { at, restraints: command.restraints! } }, `A box is waiting. It opens ${chatTime(at)}.`);
        }
        case "weekend": {
            const denied = need("restrain");
            if (denied) return denied;
            if (command.toggle === false) return done({ ...state, weekend: undefined }, "No more weekend outfit.");
            const known = savedOutfit(command.text!);
            if (!known) return refuse("There's no outfit by that name.");
            const weekend = RESTRAINTS.filter(key => known.restraints[key]);
            return done({ ...state, weekend }, `${plural(weekend.length, "piece")} ${weekend.length === 1 ? "goes" : "go"} on every weekend.`);
        }
        case "bedtime": {
            const denied = need("rules");
            if (denied) return denied;
            if (command.toggle === false) return done({ ...state, bedtime: undefined }, "No more bedtime.");
            const { windows, errors } = parseSchedule(command.text!);
            if (!windows.length || errors.length) return refuse("!bedtime needs hours like 23:00-07:00.");
            return done({ ...state, bedtime: command.text }, "Bedtime set: in those hours only keyholder DMs are open.");
        }
        case "wallpaper": {
            const denied = need("adjust");
            if (denied) return denied;
            if (command.toggle === false) return done({ ...state, wallpaper: undefined }, "Wallpaper taken down.");
            if (!ctx.picture || !DISCORD_PICTURE.test(ctx.picture)) return refuse("Attach a picture to !wallpaper.");
            return { ...done({ ...state, wallpaper: id }, "Wallpaper going up."), wallpaper: ctx.picture };
        }
        case "heel": {
            const denied = holderMay("punish");
            if (denied) return denied;
            if (place.dmWith !== id && !ctx.own) return refuse("Send !heel in our DM.");
            const ms = Math.min(durationMs!, HEEL_MAX_MS);
            const next = pin(state, "kennel", place.channelId, ms, now);
            return { ...done(next, `Heel: kept here for ${formatDuration(ms)}.`), tug: { channelId: place.channelId, guildId: place.guildId ?? undefined } };
        }
        case "present": {
            const denied = command.toggle ? holderMay("restrain") : notHolder();
            if (denied) return denied;
            return command.toggle
                ? done({ ...state, presentation: true }, "They present themselves here each time Discord starts.")
                : done({ ...state, presentation: undefined, presentDue: undefined }, "No more presenting.");
        }
        case "mode": {
            // formal is also a set of speaking rules
            const denied = command.toggle === false ? notHolder()
                : holderMay("restrain", ...command.mode === "formal" ? ["rules" as const] : []);
            if (denied) return denied;
            const collarMode = command.toggle === false ? undefined : command.mode;
            return done({ ...state, collarMode }, collarMode ? `Collar mode: ${collarMode}.` : "Collar mode off.");
        }
        case "build": {
            const off = command.toggle === false;
            const denied = off ? notHolder() : holderMay("restrain", ...command.protocol ? ["rules" as const] : []);
            if (denied) return denied;
            if (off) return dressed({ ...state, collarRules: undefined, collarLevel: "leather", collarProof: undefined }, "Their collar is a plain one again.");
            const picked = command.restraints ?? [];
            const choker = picked.includes("choker") ? command.amount ?? 1 : undefined;
            const collarRules = {
                restraints: picked.filter(key => key !== "choker"), protocol: command.protocol ?? [],
                choker: choker && Math.min(3, choker), hold: command.hold
            };
            return dressed({ ...state, collarLevel: "custom", collarRules, collarProof: undefined },
                `Built: ${plural(collarRules.restraints.length + (choker ? 1 : 0), "piece")}, ${plural(collarRules.protocol.length, "protocol rule")}${command.hold ? ", only you loosen" : ""}.`);
        }
        case "vow": {
            const denied = need("restrain");
            if (denied) return denied;
            const { [id]: before, ...others } = state.vows ?? {};
            const off = command.toggle === false;
            // the words are never repeated back
            // dropping it takes back your own offer, never somebody else's
            const pendingCollar = off && state.pendingCollar?.by === id ? undefined : state.pendingCollar;
            return done({ ...state, vows: off ? others : { ...others, [id]: command.text! }, pendingCollar },
                off ? "Your vow is dropped." : "Vow set: your next collar waits until they type it.");
        }
        case "mycolour": {
            const colour = command.toggle === false ? null : command.colour!;
            return { ...done(state, colour ? "Your messages are edged in that colour on their screen." : "Your colour is dropped."), myColour: colour };
        }
        case "gearcolour": {
            const denied = need("restrain");
            if (denied) return denied;
            const gearColours = { ...state.gearColours, [command.gear!]: command.toggle === false ? undefined : command.colour };
            return done({ ...state, gearColours }, command.toggle === false ? "That colour is dropped." : `Their ${command.gear} is coloured.`);
        }
        case "wear": {
            const denied = need("restrain");
            if (denied) return denied;
            const accessories = command.toggle === false
                ? command.accessories ? (state.accessories ?? []).filter(a => !command.accessories!.includes(a)) : []
                : [...new Set([...state.accessories ?? [], ...command.accessories!])];
            return done({ ...state, accessories: accessories.length ? accessories : undefined },
                accessories.length ? `Wearing ${accessories.join(" and ")}.` : "Accessories off.");
        }
        // any keyholder who may restrain them can keep the collar on longer
        case "extend": return need("restrain") ?? extend();
        case "renew": {
            const denied = command.toggle === false ? notHolder() : holderMay("restrain");
            if (denied) return denied;
            if (command.toggle === false) return done({ ...state, renewal: undefined }, "Offer withdrawn.");
            if (command.action) return refuse("Only the wearer accepts a renewal.");
            const early = state.collarUntil! - RENEW_MS - now;
            if (early > 0) return refuse(`A renewal can be offered in the collar's last day, so in ${formatDuration(early)}.`);
            const ms = Math.min(collarCap, durationMs!);
            return done({ ...state, renewal: { ms, by: id } }, `Renewal offered: ${formatDuration(ms)}. They accept with !renew accept.`);
        }
        case "hidetimer":
        case "overtime": {
            const denied = need(name === "hidetimer" ? "adjust" : "punish");
            if (denied) return denied;
            if (!lock) return refuse("Nothing is locked.");
            const set = command.toggle ?? true;
            return name === "hidetimer"
                ? done({ ...state, lock: { ...lock, hiddenTimer: set } }, set ? "The time left is hidden from them." : "They see the time left again.")
                : done({ ...state, lock: { ...lock, overtime: set } }, set ? "Overtime: strikes in the last 10 minutes count double." : "Overtime off.");
        }
        case "releaseline": {
            const denied = need("adjust");
            if (denied) return denied;
            if (!lock || lock.remainingMs === null) return refuse("A release line needs a lock with a timer.");
            const releaseLine = command.toggle === false ? undefined : command.text;
            // with the time already up, dropping the line lets them out
            if (!releaseLine && lock.releaseLine && lock.remainingMs <= 0)
                return need("release") ?? letOut("Unlocked.", () => releaseLock(state, "keyholder", now));
            // the words are never repeated back
            return done({ ...state, lock: { ...lock, releaseLine } },
                releaseLine ? "Release line set: when the timer ends, they type it to get out." : "Release line dropped.");
        }
        case "reward": {
            // time off a lock is an adjustment like any other
            const denied = command.toggle === false ? notHolder() : holderMay(command.durationMaxMs ? "adjust" : "restrain");
            if (denied) return denied;
            if (command.toggle === false) return done({ ...state, obedience: undefined }, "Obedience ring off.");
            const goalMs = Math.min(HARD_MAX_MS, Math.max(MINUTE, durationMs!));
            // never more off than the time it took to earn
            const offMs = command.durationMaxMs && Math.min(command.durationMaxMs, goalMs);
            const obedience = { goalMs, doneMs: 0, offMs, text: command.text, by: id };
            // the words are never repeated back
            return done({ ...state, obedience }, `The ring fills after ${formatDuration(goalMs)} without a strike.`);
        }
        default: return undefined;
    }
}
