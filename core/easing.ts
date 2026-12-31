/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Whether a change lets the wearer off in any way, and what may be sent by those who may only add. Pure.

import { isWrapping, loosens } from "./binding";
import { Command, CommandName } from "./commands";
import { holdsCollar } from "./events";
import { FX_COMMANDS } from "./fx";
import { fxAdds } from "./fxAct";
import { Effect, GagState, MUFFLE_DEFAULT, ORDER_LIMIT, TALK_DEFAULT_MIN } from "./types";

const RULE_KEYS = ["ending", "opening", "slowSeconds", "wordLimit", "ration", "letters", "title", "emoji", "signoff"] as const;

function rulesEased(before: GagState, after: GagState): boolean {
    const a = before.keyRules, b = after.keyRules;
    if (before.keyCurfew && !after.keyCurfew) return true;
    if (!a) return false;
    return !b || a.forbidden.some(word => !b.forbidden.includes(word)) || RULE_KEYS.some(key => a[key] !== undefined && b[key] === undefined)
        || (a.protocol ?? []).some(rule => !b.protocol?.includes(rule));
}

/** Whether a change lets the wearer off in any way: unlocked, less time, something eased or taken off. */
export function eases(before: GagState, after: GagState): boolean {
    const a = before.lock, b = after.lock;
    if (a) {
        if (!b || b.id !== a.id) return true;
        if ((b.remainingMs ?? Infinity) < (a.remainingMs ?? Infinity) || b.strikes < a.strikes || b.effects.length < a.effects.length) return true;
        if (b.gag.intensity < a.gag.intensity || (b.gag.slack ?? 0) > (a.gag.slack ?? 0) || a.gag.layers.some(layer => !b.gag.layers.includes(layer))) return true;
        // turning a key starts a release
        if (b.turns?.some(turn => !a.turns?.some(old => old.by === turn.by && old.at === turn.at))) return true;
        if (a.releaseLine && !b.releaseLine) return true;
    }
    // the words in front of their eyes, and a holder's say over the blindfold, are not for others to replace
    const was = before.dark, is = after.dark;
    if (was && is && ((was.line && is.line !== was.line) || (holdsCollar(before, was.by) && is.by !== was.by))) return true;
    const timed = after.timed ?? [];
    // something temporary may be replaced by a longer one, never dropped or cut short
    const cut = (before.timed ?? []).some(e => e.type !== "speak" && !timed.some(o => o.type === e.type && o.until >= e.until
        && (e.type !== "restraint" || (o.type === "restraint" && o.restraint === e.restraint))));
    return cut || loosens(before, after) || rulesEased(before, after) || handedOver(before, after) || (!!after.pass && !before.pass)
        || (after.clearWords?.perHour ?? 0) > (before.clearWords?.perHour ?? 0);
}

type Check = (state: GagState, command: Command, now: number) => boolean;

/** what somebody set up under their own name. The last roll of the dice, a click and a call are replaced by the next. */
const SETUPS = ["toyMeter", "toyReward", "toyJar", "toySurprise", "clickLine", "curse", "sass", "tax", "conduct", "obedience", "dares", "race", "dare", "penance",
    "counting", "care", "nap", "statue", "capture", "riddle"] as const;

/** whether a setup of somebody's went, or became another's: a milder one put in its place is a way out too */
const handedOver = (before: GagState, after: GagState): boolean => SETUPS.some(key => before[key]?.by !== undefined && after[key]?.by !== before[key]!.by);
const always: Check = () => true;
const running = (state: GagState, now: number, match: (effect: Effect) => boolean) =>
    (state.timed ?? []).some(effect => effect.until > now && match(effect));
const unpinned: Check = (state, _, now) => !running(state, now, e => e.type === "pin");

/** a number rule may be set, or made stricter: slow mode by raising it, the limits by lowering them */
const stricter = (key: "slowSeconds" | "wordLimit" | "ration" | "letters", higher = false): Check => (state, { value }) => {
    const old = state.keyRules?.[key];
    return value !== undefined && (old === undefined || (higher ? value >= old : value <= old));
};

/**
 * Under a holder-only collar, what the other keyholders may still do, and when. Anything not listed is
 * the holder's alone, so a new command stays shut until it is shown to only ever add something.
 */
export const ADD_ONLY: Partial<Record<CommandName, Check>> = {
    ...Object.fromEntries(FX_COMMANDS.map(name => [name, ((state, { fx }, now) => fxAdds(state, name, fx ?? {}, now)) as Check])),
    zap: always, status: always, rules: always, emoji: state => !state.keyRules?.emoji, signoff: state => !state.keyRules?.signoff,
    help: always, log: always, month: always, board: always, tug: always, pet: always, scold: always, today: always, menu: always,
    // these only ever hold them longer or harder
    extend: always, hidetimer: (_, { toggle }) => toggle !== false, overtime: (_, { toggle }) => toggle !== false,
    // looks and vows take nothing off; a colour is only given where there isn't one yet
    vow: always, mycolour: always, wear: (_, { toggle }) => toggle !== false,
    gearcolour: (state, { gear, toggle }) => toggle !== false && !state.gearColours?.[gear!],
    noise: (state, { toggle }) => toggle !== false && !state.noise,
    actions: (state, { toggle }) => toggle !== false && !state.actions,
    mystery: (_, { toggle }) => toggle !== false,
    pettype: (state, { toggle }) => toggle !== false && !state.petType,
    meter: (state, { toggle }) => toggle !== false && !state.meter,
    releaseline: (state, { toggle }) => toggle !== false && !state.lock?.releaseLine,
    card: always, owned: (_, { toggle }) => toggle === true,
    // time off a lock is loosening; a dare without it only asks more of them
    dare: (state, { toggle, durationMaxMs }) => toggle !== false && !state.dare && durationMaxMs === undefined,
    jar: (state, { toggle, action }) => toggle !== false && !action && !state.jar,
    // taking struggling away only holds them harder
    struggle: (_, { toggle }) => toggle === false,
    // each of a macro's commands is judged by itself as it runs; quiet only changes how they're answered
    macro: always, quiet: always,
    // a wheel only puts a gag on, a box only adds, and the cards only show
    gagwheel: always, mysterybox: (state, { toggle }) => toggle !== false && !state.box, profile: always, contract: always, whatsnew: always,
    // care and cards take nothing off; the two games can, so they are left to the holder
    feed: always, water: always, play: always, passport: always, plaque: always, mine: always, jingle: always,
    care: (state, { toggle }) => toggle !== false && !state.care,
    naming: (state, { toggle }) => toggle !== false && !state.naming,
    trick: state => !state.call,
    nap: (state, { toggle }) => toggle !== false && !state.nap,
    // a bed and a card take nothing off; a capture only adds
    bed: always, dash: always, capture: (state, { toggle }) => toggle !== false && !state.capture,
    statue: (state, { toggle }) => toggle !== false && !state.statue,
    ootd: (_, { text }) => text === undefined,
    // toys only add; stopping reaches your own, and what somebody else set up is checked as the command runs
    toy: (_, { toggle }) => toggle !== false, maketoy: always,
    teasemeter: (_, { toggle }) => toggle !== false, clickline: (_, { toggle }) => toggle !== false,
    // a rude strike, a roll of the dice and a curse only ever ask more of them; ending a curse is for its setter
    rude: always, strike: always, onlyif: (_, { action }) => action !== "clear", roulette: always, race: (state, { toggle }) => toggle !== false && !state.race, chaos: always, curse: (state, { toggle }) => toggle !== false && !state.curse,
    // of the outfits only total lockdown purely adds; a saved one may leave things off
    outfit: (_, { text }) => text?.toLowerCase() === "total",
    pair: (_, { toggle }) => toggle !== false,
    box: (state, { toggle }) => toggle !== false && !state.box,
    weekend: (state, { toggle }) => toggle !== false && !state.weekend,
    bedtime: (state, { toggle }) => toggle !== false && !state.bedtime,
    // a first list of sounds narrows what may be played; a pointer is only dressing up
    sounds: (state, { toggle }) => toggle !== false && !state.sounds, cursor: (_, { toggle }) => toggle !== false,
    gag: always, tighten: always, punish: always, addtime: always, roll: always, deny: always, reject: always,
    restrain: always, blindfold: always, mute: always, choker: always, layering: always, predicament: always,
    // a set only adds; taking it off is the holder's
    deprive: (_, { toggle }) => toggle !== false,
    corner: always, forbid: always, protocol: always,
    order: state => (state.orders?.length ?? 0) < ORDER_LIMIT,
    kneel: (state, _, now) => !running(state, now, e => e.type === "kneel"),
    kennel: unpinned,
    leash: unpinned,
    mummify: (state, _, now) => !running(state, now, isWrapping),
    task: state => !state.lock?.task,
    shuffle: state => !state.lock?.shuffleMs,
    repeat: state => !state.call,
    curfew: (state, _, now) => !state.keyCurfew || now >= state.keyCurfew.until,
    slow: stricter("slowSeconds", true),
    wordlimit: stricter("wordLimit"),
    ration: stricter("ration"),
    letters: stricter("letters"),
    ending: state => !state.keyRules?.ending,
    opening: state => !state.keyRules?.opening,
    title: state => !state.keyRules?.title,
    swap: (state, { text }) => {
        const from = text?.split("=")[0].trim().toLowerCase();
        return !!from && !state.swaps?.some(([word]) => word.toLowerCase() === from);
    },
    petname: state => !state.petName,
    statustext: state => !state.statusText,
    presence: state => !state.presence,
    bio: state => !state.bioText,
    letter: state => !state.letter,
    words: state => !state.wordPool,
    count: (state, { toggle }) => toggle !== false && !state.counting,
    lines: (state, { toggle }) => toggle !== false && !state.penance,
    // drawing from it only adds; filling it is for whoever finds it empty
    wheel: (state, { toggle, punishments }) => toggle !== false && !(punishments && state.wheel),
    deck: state => !state.deck,
    draw: (state, { toggle }) => toggle === true && !state.draw,
    talk: (state, { value }) => value! <= (state.talkMinutes ?? TALK_DEFAULT_MIN),
    volume: (state, { value }) => value! <= (state.muffleLevel ?? MUFFLE_DEFAULT),
    allowance: (state, { toggle, kind, value }) => {
        if (toggle === false) return false;
        const old = state.allowance?.[BUDGET_FIELDS[kind!]];
        return old === undefined || value! <= old;
    }
};

export const BUDGET_FIELDS = { messages: "messages", voice: "voiceMin", screen: "screenMin" } as const;

/** the ways a piece comes off you by your own doing, each allowed by a keyholder beforehand */
export const OPENS = new Set<CommandName>(["struggle", "untie", "unbuckle"]);

/** what is yours to take because somebody put it there: games for time, a dare, a treat, an escape, and your own ways out */
export const OFFERED = new Set<CommandName>(["safeword", "code", "toy", "solve", "higher", "lower", "guess", "rps", "double", "escape", "treat", "dared", "dodare", "reroll"]);
