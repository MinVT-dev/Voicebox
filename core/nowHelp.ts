/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// "!help now": only what makes sense with what is on at this moment, for you or for a keyholder. Pure.

import { effectiveRestraints } from "./events";
import { bullets, small } from "./format";
import { fxOn } from "./fx";
import { suited } from "./fxAct";
import { liveToys } from "./toys";
import { GagState, Permissions, Restraint, RESTRAINTS } from "./types";

type Line = [fits: unknown, text: string, needs?: keyof Permissions];

/** the pieces a list names at most, so a full outfit doesn't fill the card */
const NAMED = 4;

/** what you can do yourself */
function mine(state: GagState, now: number, safeword: boolean): Line[] {
    const { lock, fx } = state;
    const knotted = Object.keys(fx?.knots ?? {}), buckled = Object.keys(fx?.buckles ?? {}) as Restraint[];
    return [
        [lock || state.collar || state.soft.length, "`!rules` everything that limits you, `!why` what stopped the last thing"],
        [state.riddle, "`!solve word` answers the riddle"],
        [state.hilo, "`!higher` or `!lower` for the number game"],
        [state.guess, "`!guess 1h` how long you think is left"],
        [state.dares && !state.wager, "`!dodare` takes a dare to halve a punishment"],
        [state.wager, "`!dared` once your dare is done"],
        [state.penance, "Your lines are waiting in the panel, on the Penalties tab"],
        [state.orders?.length, "`!done 1` ticks off an order"],
        [knotted.length, "`!untie` shows the next knot's task"],
        [buckled.length, `\`!unbuckle ${buckled[0]}\` opens the next buckle`],
        [fx?.fit, "`!fits good` (or loose, tight) answers the fit check"],
        [state.struggle?.allowed && RESTRAINTS.some(key => state.restraints[key]), `\`!struggle ${RESTRAINTS.find(key => state.restraints[key])}\` tries to get out of it`],
        [fx?.gap, "Your blindfold slipped: there is a gap at the bottom until it is put straight"],
        [fx?.slipped, "Your gag slipped: one word in a message gets through"],
        [liveToys(state, now).length && fxOn(state, "patterns", now), "`!pattern wave` guesses the toy's pattern"],
        [liveToys(state, now).length, "`!toy stop` stops every toy"],
        [state.care, "`!care` how full your bars are"],
        [state.lastChaos, "`!reroll` swaps the last dice, once a day"],
        [state.capture, "`!escape` tries to get away"],
        [state.naming, "React 1️⃣, 2️⃣ or 3️⃣ on the names to pick one"],
        [!lock && !state.collar && !state.soft.length, "Nothing holds you: `!gag ball 10m`, `!try hood` or the panel start something"],
        [safeword && (lock || state.soft.length || RESTRAINTS.some(key => state.restraints[key])), "`!safeword` ends all of it"]
    ];
}

/** what a keyholder can do about it */
function theirs(state: GagState, now: number): Line[] {
    const { lock, fx } = state;
    const worn = RESTRAINTS.filter(key => state.restraints[key]);
    return [
        [state.held?.length, "`!ok` or `!deny` the message that waits for you", "rules"],
        [state.soft.length, "`!ungag` takes the gag off", "release"],
        [lock, "`!unlock` ends the lock", "release"],
        [worn.length, `Take off: ${worn.slice(0, NAMED).map(key => `\`!restrain ${key} off\``).join(" ")}${worn.length > NAMED ? " and more" : ""}`, "restrain"],
        [fx?.gap, "`!straighten` puts the blindfold right", "adjust"],
        [fx?.slipped, "`!pushin` puts the gag back", "adjust"],
        [fx?.pump, "`!pump 2` pumps the gag up further", "gag"],
        [Object.keys(fx?.cursed ?? {}).length, "`!cursed` which pieces come back, `!cursed off` lifts it", "restrain"],
        [state.curse, "`!curse off` lifts the curse", "punish"],
        [liveToys(state, now).length, "`!toy stop` stops the toys, `!strength toys up` makes them stronger", "toys"],
        [state.lock?.strikes || state.conduct?.strikes, "`!pardon` forgives the strikes", "punish"],
        [state.orders?.length, "`!clearorders` drops their orders", "rules"]
    ];
}

/** The card. perms: a keyholder's; without them it is your own. */
export function nowHelp(state: GagState, now: number, perms: Permissions | undefined, safeword: boolean): string {
    const lines = (perms ? theirs(state, now) : mine(state, now, safeword)).filter(([fits, , needs]) => fits && (!perms || !needs || perms[needs])).map(([, text]) => text);
    const next = perms ? suited(state, now).filter(([, needs]) => perms[needs]).slice(0, 6).map(([line]) => `\`${line}\``) : [];
    const count = Object.values(effectiveRestraints(state, now)).filter(Boolean).length;
    return [
        `**Right now** · ${[state.lock ? "locked" : "", state.collar ? "collared" : "", state.lock || state.soft.length ? "gagged" : "", count ? `${count} piece${count === 1 ? "" : "s"} on` : ""].filter(Boolean).join(", ") || "nothing on"}`,
        ...bullets(lines),
        ...next.length ? [`- Would suit them: ${next.join(" ")}`] : [],
        small("`!help` for everything else")
    ].join("\n");
}
