/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Your saved state, made safe to run on. A write that was cut short, a hand edit or a change between versions can leave
// a field in a shape nothing expects, and one such field used to stop everything that reads it. Pure.

import { dayGagDue, dayKey, trackWear } from "./adapt";
import { missed, report } from "./calls";
import { tickStickers,tidyCompanions } from "./companion";
import { tickConduct } from "./conduct";
import { tickDare, tickDrills, tickObedience } from "./drills";
import { allEffects, effectiveRestraints, effectiveRules, holdOn, tickEvents } from "./events";
import { tickAnniversary } from "./extras";
import { fxLines, pruneFx, saidFx, tickFx } from "./fxAct";
import { badgeText, oneLine, rulesCard, statusCard, todayCard } from "./help";
import { dueReminders, jointAnniversary } from "./life";
import { addEvent, describeState, tickState } from "./lock";
import { processOutgoing } from "./outgoing";
import { tickRace } from "./play";
import { dueQueued } from "./queue";
import { dueScene } from "./scenes";
import { expireExcludes, monthCard, noteLockLength, noteMonth, weeklyDue } from "./stats";
import { liveToys } from "./toys";
import { emptyState, GagState, noRestraints, Place, Rules, SoftGag } from "./types";

const PLACE: Place = { channelId: "0", guildId: "0" };
const RULES: Rules = { forbidden: [], forbiddenAction: "block", ending: "", slowSeconds: 0, wordLimit: 0 };
const half = () => 0.5;

/** what the rest of the plugin goes through one by one, so it has to be a list */
const LISTS = [
    "timed", "orders", "queued", "held", "notes", "moods", "swaps", "gagRules", "keep", "phrases", "sent", "hops", "letters", "talked", "worn", "pairs",
    "deck", "wheel", "sounds", "quiet", "weekend", "bed", "ootd", "stickers", "excludes", "alertLog", "toys", "toyMarks", "customToys", "droneLines",
    "accessories", "actions", "titlePool", "wordPool", "lostWords", "condRules"
] as const satisfies readonly (keyof GagState)[];

/** Whether everything that reads the state on each beat and for each message can. Nothing it works out is kept. */
export function works(state: GagState, now: number): boolean {
    // a list, with nothing missing in it
    if (LISTS.some(key => state[key] !== undefined && !(Array.isArray(state[key]) && (state[key] as unknown[]).every(item => item !== null && item !== undefined)))) return false;
    if ((state.condRules ?? []).some(rule => !Array.isArray(rule.rules?.forbidden))) return false;
    try {
        const ticked = tickEvents(tickState(state, now, 0, half), now, half).state;
        for (const each of [state, ticked]) {
            allEffects(each, now);
            effectiveRestraints(each, now);
            effectiveRules(each, each.lock?.rules ?? RULES, now, PLACE);
            holdOn(each, PLACE, now, []);
            processOutgoing(each, { place: PLACE, content: "hello there", now }, { rules: RULES, custom: { swaps: [], fillers: [] }, vocabulary: [], limit: 2000 });
            describeState(each, PLACE, now);
            liveToys(each, now);
        }
        tickFx(state, now, half, []);
        saidFx(state, "hello there", now, half, []);
        fxLines(state, now);
        pruneFx(state, () => true);
        tickDrills(state, now, half);
        tickConduct(state, now, half);
        tickRace(state, now);
        tickObedience(state, 0, now);
        tickDare(state, now);
        tickStickers(state, now);
        tidyCompanions(state, [], now);
        tickAnniversary(state, now);
        jointAnniversary(state, now);
        dueReminders(state, now);
        dueScene(state, now, half);
        dueQueued(state, now);
        expireExcludes(state, now);
        weeklyDue(state, now);
        monthCard(noteLockLength(noteMonth(state, { layers: ["ball"], intensity: 1 }, now), now), now);
        monthCard(state, now, true);
        missed(state, now);
        report(state, now);
        dayGagDue(trackWear(state, "off", 1, now), "off", dayKey("daily", now, now));
        addEvent(state, "", now);
        for (const card of [statusCard, oneLine]) card(state, PLACE, now);
        for (const card of [rulesCard, todayCard, badgeText]) card(state, now);
        return true;
    } catch {
        return false;
    }
}

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const list = <T>(value: unknown): T[] => Array.isArray(value) ? value : [];

const isGag = (gag: unknown): gag is SoftGag =>
    isRecord(gag) && isRecord(gag.scope) && typeof gag.scope.kind === "string" && Array.isArray(gag.layers) && gag.layers.length > 0
    && gag.layers.every(layer => typeof layer === "string") && Number.isFinite(gag.intensity);

/** the parts every state has, each in the shape it should be */
function core(raw: Partial<GagState>): GagState {
    const base = emptyState();
    const log = isRecord(raw.log) ? raw.log as Partial<GagState["log"]> : {};
    const count = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : 0;
    return {
        ...base,
        soft: list<unknown>(raw.soft).filter(isGag),
        lock: raw.lock ?? null,
        released: list<unknown>(raw.released).filter((id): id is string => typeof id === "string"),
        restraints: { ...noRestraints(), ...isRecord(raw.restraints) ? raw.restraints : {} },
        log: {
            gaggedMs: count(log.gaggedMs), messages: count(log.messages), penalties: count(log.penalties),
            history: list<any>(log.history).filter(isRecord) as any, events: list<any>(log.events).filter(isRecord) as any
        }
    };
}

/**
 * The state with whatever nothing could run on left out, and the names of what that was. A whole one comes back as it
 * is. The switches of the safeword are never among what is dropped quietly: they are plain yes or no.
 */
export function repairState(raw: Partial<GagState>, now: number): { state: GagState; dropped: string[]; } {
    const base = core(raw);
    const kept = Object.keys(base);
    const dropped = Array.isArray(raw.soft) && raw.soft.length !== base.soft.length ? ["soft"] : [];
    const extras = Object.entries(raw).filter(([key, value]) => !kept.includes(key) && value !== undefined && value !== null);
    const whole = { ...base, ...Object.fromEntries(extras) } as GagState;
    if (works(whole, now)) return { state: whole, dropped };

    // a lock nothing can run on is no lock: it could never end by itself
    let state = base;
    if (state.lock && !works(state, now)) {
        state = { ...state, lock: null, released: [...state.released, state.lock.id].slice(-100) };
        dropped.push("lock");
    }
    // the rest goes back one at a time, and only what works stays
    for (const [key, value] of extras) {
        const next = { ...state, [key]: value } as GagState;
        if (works(next, now)) state = next;
        else dropped.push(key);
    }
    return { state, dropped };
}
