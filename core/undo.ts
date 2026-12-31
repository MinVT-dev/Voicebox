/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Who can undo it: for anything you wear, who put it on, who may take it off, when it ends by itself and whether your
// safeword does. Nobody's rights are listed by hand: the command that takes it off is tried out for each of them on a
// copy of the state, so the answer is always what would really happen. Pure.

import { CommandConfig, executeCommand } from "./actions";
import { parseCommand } from "./commands";
import { allEffects, effectiveRestraints, pinnedTo } from "./events";
import { FX_LIST, FxName, fxOn, specOf } from "./fx";
import { releaseEverything } from "./lock";
import { needsSecond } from "./queue";
import { formatDuration } from "./text";
import { GagState, Permissions, Place, Restraint, RESTRAINT_NAMES, RESTRAINTS } from "./types";
import { lockOrigin, pieceOrigin, WhyContext } from "./why";

/** one thing on you: "piece:mitts", "fx:dust", or the gag, the lock, the collar or a pin by its own name */
export type Thing = `piece:${Restraint}` | `fx:${FxName}` | "gag" | "lock" | "collar" | "leash" | "kennel";

export interface UndoContext extends WhyContext {
    config: CommandConfig;
    keyholders: Record<string, Permissions>;
    me: string;
}

export interface Undo {
    label: string;
    by: string;
    /** who may take it off, and what they send for it */
    may: { who: string; line: string; second?: boolean; }[];
    ends: string;
    safeword: "ends" | "stays" | "off";
    /** what else keeps it on, or brings it back */
    note?: string;
}

const isOn = (state: GagState, thing: Thing, now: number): boolean => {
    if (thing.startsWith("piece:")) return effectiveRestraints(state, now)[thing.slice(6) as Restraint];
    if (thing.startsWith("fx:")) return !!fxOn(state, thing.slice(3) as FxName, now);
    switch (thing) {
        case "gag": return !!state.lock?.gag.layers.length || state.soft.some(gag => !gag.expiresAt || gag.expiresAt > now);
        case "lock": return !!state.lock;
        case "collar": return !!state.collar;
        default: return pinnedTo(state, now)?.pin === thing;
    }
};

export const thingLabel = (thing: Thing): string => thing.startsWith("piece:") ? RESTRAINT_NAMES[thing.slice(6) as Restraint]
    : thing.startsWith("fx:") ? specOf(thing.slice(3) as FxName).label : { gag: "Gag", lock: "Lock", collar: "Collar", leash: "Leash", kennel: "Kennel" }[thing as "gag"];

/** everything on you, the big things first */
export const thingsOn = (state: GagState, now: number): Thing[] => ([
    "lock", "collar", "gag", "leash", "kennel", ...RESTRAINTS.map(key => `piece:${key}` as const), ...FX_LIST.map(name => `fx:${name}` as const)
] as Thing[]).filter(thing => isOn(state, thing, now));

/** what takes it off, the usual way first */
const LINES = (thing: Thing, state: GagState): string[] => thing.startsWith("piece:") ? [`!restrain ${thing.slice(6)} off`, ...state.lock ? ["!unlock"] : []]
    : thing.startsWith("fx:") ? [`!fx ${thing.slice(3)} off`]
        : thing === "gag" ? ["!ungag", ...state.lock ? ["!unlock"] : []] : [thing === "lock" ? "!unlock" : `!${thing} off`];

function origin(c: UndoContext, thing: Thing): { who: string; ends: string; } {
    const { state, now, me } = c;
    const person = (id: string) => id === "self" || id === me ? "you" : c.name(id);
    const off = "when it is taken off";
    if (thing === "lock") return lockOrigin(c);
    if (thing === "collar") return { who: person(state.collar!), ends: state.collarUntil ? `in ${formatDuration(Math.max(0, state.collarUntil - now))}` : off };
    if (thing.startsWith("fx:")) {
        const held = fxOn(state, thing.slice(3) as FxName, now)!;
        return { who: person(held.by), ends: held.until ? `in ${formatDuration(held.until - now)}` : specOf(thing.slice(3) as FxName).collar ? "with the collar, or when it is switched off" : "when it is switched off" };
    }
    if (thing === "leash" || thing === "kennel") return { who: state.putBy?.pin ? person(state.putBy.pin) : "a keyholder", ends: `in ${formatDuration(pinnedTo(state, now)!.until - now)}` };
    if (thing === "gag") {
        if (state.lock?.gag.layers.length) return lockOrigin(c);
        const last = state.soft.find(gag => !gag.expiresAt || gag.expiresAt > now)?.expiresAt;
        return { who: state.putBy?.gag ? person(state.putBy.gag) : "you or a keyholder", ends: last ? `in ${formatDuration(last - now)}` : off };
    }
    const key = thing.slice(6) as Restraint;
    const by = state.putBy?.[key];
    if (by && state.restraints[key]) return { who: person(by), ends: off };
    return pieceOrigin(c, key);
}

/** Who may take it off: the command is tried for each, on a copy, with what they are allowed and what holds it on. */
export function undo(thing: Thing, c: UndoContext): Undo {
    const { state, now, place, config, keyholders, me } = c;
    const lines = LINES(thing, state);
    const works = (line: string, actor: Parameters<typeof executeCommand>[0]["actor"], at: Place) => {
        const parsed = parseCommand(line);
        if (!parsed?.ok) return false;
        const outcome = executeCommand({ state, command: parsed.command, actor, place: at, now, config, newId: () => "try", rng: () => 0.5 });
        return !outcome.refused && !isOn(outcome.state, thing, now);
    };
    const several = Object.keys(keyholders).length > 1;
    const knotted = !!fxOn(state, "doubleknot", now) && pinnedTo(state, now)?.pin === "leash" && ["leash", "fx:doubleknot"].includes(thing);
    const may: Undo["may"] = [];
    const own = lines.find(line => works(line, { kind: "self", typed: true, id: me }, place) || works(line, { kind: "self" }, place));
    if (own) may.push({ who: "You", line: own });
    for (const [id, perms] of Object.entries(keyholders)) {
        const line = lines.find(each => works(each, { kind: "keyholder", id, perms }, place));
        if (line) may.push({ who: c.name(id), line, ...several && (knotted || needsSecond(config.twoPerson, line.slice(1).split(" ")[0])) ? { second: true } : {} });
    }
    const { who, ends } = origin(c, thing);
    const key = thing.startsWith("piece:") ? thing.slice(6) as Restraint : undefined;
    const curse = key && state.fx?.cursed?.[key];
    const least = key ? (state.minimum?.[key] ?? 0) - now : 0;
    const notes = [
        curse && (curse.until === undefined || now < curse.until) ? `It is cursed: ${formatDuration(curse.ms)} after it comes off, it is back on.` : "",
        least > 0 ? `It stays on for at least another ${formatDuration(least)}.` : "",
        key && !state.restraints[key] && allEffects(state, now).some(e => e.type === "restraint" && e.source === "penalty" && e.restraint === key) ? "It is part of a penalty." : ""
    ].filter(Boolean).join(" ");
    return {
        label: thingLabel(thing), by: who, may, ends,
        safeword: !c.safeword ? "off" : isOn(releaseEverything(state, now), thing, now) ? "stays" : "ends",
        ...notes ? { note: notes } : {}
    };
}

/** The answer in lines, for the card. */
export const undoLines = (u: Undo): string[] => [
    `Put on by: ${u.by}`,
    `Can take it off: ${u.may.length ? u.may.map(m => `${m.who} (${m.line}${m.second ? ", with a second keyholder" : ""})`).join(", ") : "nobody right now"}`,
    `Ends: ${u.ends}`,
    `Safeword: ${{ ends: "ends it at once", stays: "leaves it on", off: "is switched off, so it does nothing" }[u.safeword]}`,
    ...u.note ? [u.note] : []
];
