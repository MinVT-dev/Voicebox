/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Why something was blocked: which rule it was, who set it, when it ends and what helps. Worked out from the state at
// that moment, for the wearer's own screen. A test holds the list below against every reason the plugin gives. Pure.

import { whenLine } from "./condRules";
import { activeWindow, allEffects, condRulesHere, effectiveRestraints, isSteel, parseSchedule, pinnedTo } from "./events";
import { cornered, describeEnd, proofHolds } from "./lock";
import { kneeling } from "./speech";
import { formatDuration } from "./text";
import { Effect, GagState, KeyRules, Place, Restraint, RESTRAINT_NAMES } from "./types";

export interface WhyContext {
    state: GagState;
    place: Place;
    now: number;
    /** your own curfew setting */
    curfew: string;
    /** what somebody is called on your screen */
    name(id: string): string;
    /** whether the safeword works right now */
    safeword: boolean;
}

export interface Why {
    /** the rule, in a few words */
    rule: string;
    who: string;
    ends: string;
    help?: string;
    /** the safeword doesn't end it: a setting of your own, or a collar chosen to outlast it */
    stays?: boolean;
}

type Origin = Pick<Why, "who" | "ends" | "stays">;

const inTime = (until: number, now: number) => `in ${formatDuration(Math.max(0, until - now))}`;
const UNKNOWN: Origin = { who: "you or a keyholder", ends: "when it is taken off" };
const SETTING: Origin = { who: "you, in your settings", ends: "when you change that setting", stays: true };

/** who a temporary effect came from */
const SOURCES: Record<Effect["source"], string> = {
    penalty: "a penalty", surprise: "a surprise", command: "a command with a time", binding: "something that was put on you with a time"
};

export function lockOrigin({ state, now, name }: WhyContext): Origin {
    const { lock } = state;
    if (!lock) return UNKNOWN;
    return {
        who: lock.startedBy === "self" ? "you, when you started this lock" : `${name(lock.startedBy)}, with this lock`,
        ends: `with the lock, ${describeEnd(lock, now, false)}`
    };
}

function collarOrigin({ state, now, name }: WhyContext): Origin {
    return {
        who: `${name(state.collar!)}, with your collar`,
        ends: state.collarUntil ? `with the collar, ${inTime(state.collarUntil, now)}` : "with the collar",
        stays: proofHolds(state)
    };
}

/** where a piece comes from: put on for good, for a while, or by a collar or an outfit */
export function pieceOrigin(c: WhyContext, ...keys: Restraint[]): Origin {
    const { state, now } = c;
    const on = effectiveRestraints(state, now);
    const wanted = keys.filter(key => on[key]);
    if (wanted.some(key => state.restraints[key])) return UNKNOWN;
    const effect = allEffects(state, now)
        .filter((e): e is Effect & { type: "restraint"; } => e.type === "restraint" && (wanted.includes(e.restraint) || e.restraint === "sack"))
        .sort((a, b) => b.until - a.until)[0];
    if (effect) return { who: SOURCES[effect.source], ends: inTime(effect.until, now) };
    if (state.weekend?.some(key => wanted.includes(key))) return { who: "a weekend outfit", ends: "on Monday morning" };
    return state.collar ? collarOrigin(c) : UNKNOWN;
}

/** where a rule for your messages comes from: a place or a time, a keyholder, a punishment, or your own settings */
function ruleOrigin(c: WhyContext, has: (rules: KeyRules) => unknown, punished?: "slow" | "wordlimit"): Origin {
    const { state, place, now } = c;
    const sometimes = condRulesHere(state, place, now).find(rule => has(rule.rules));
    if (sometimes) return { who: `${c.name(sometimes.by)}, only ${whenLine(sometimes)}`, ends: "when it no longer applies, or a keyholder takes it off with !onlyif off" };
    if (state.keyRules && has(state.keyRules)) return { who: "a keyholder", ends: "when a keyholder takes it off, or with a release" };
    const effect = punished && allEffects(state, now).find(e => e.type === "rule" && e.rule === punished);
    if (effect) return { who: SOURCES[effect.source], ends: inTime(effect.until, now) };
    // a lock carries your settings as they were when it started
    if (state.lock) return { who: "you, in your settings when this lock started", ends: lockOrigin(c).ends };
    return SETTING;
}

const window = (text: string | undefined, now: number) => text ? activeWindow(parseSchedule(text).windows, new Date(now)) : null;

function curfewOrigin({ state, now, curfew }: WhyContext): Origin {
    const theirs = state.keyCurfew && now < state.keyCurfew.until ? window(state.keyCurfew.text, now) : null;
    const running = theirs ?? window(curfew, now);
    return { who: theirs ? "a keyholder" : "you, in your settings", ends: running ? inTime(running.endsAt, now) : "when its hours are over", stays: !theirs };
}

/** a switch of yours that only counts while something is on you, so it ends with that */
const whileHeld = (c: WhyContext): Origin => ({
    who: SETTING.who, ends: c.state.lock ? lockOrigin(c).ends : c.state.collar ? collarOrigin(c).ends : SETTING.ends,
    stays: !c.state.lock && (!c.state.collar || proofHolds(c.state))
});

const holders = "Your keyholders' direct chats stay open.";
const piece = (key: Restraint, help?: string) => (c: WhyContext): Why => ({ rule: RESTRAINT_NAMES[key], ...pieceOrigin(c, key), ...help ? { help } : {} });
const rule = (label: string, has: (rules: KeyRules) => unknown, help?: string, punished?: "slow" | "wordlimit") => (c: WhyContext): Why =>
    ({ rule: label, ...ruleOrigin(c, has, punished), ...help ? { help } : {} });

/** every reason, by how it starts or what is in it. The first that fits counts. */
const REASONS: [pattern: RegExp, explain: (c: WhyContext, found: RegExpExecArray) => Why][] = [
    [/^Curfew:/, c => ({ rule: "Curfew hours", ...curfewOrigin(c) })],
    [/^Bedtime:/, c => {
        const running = window(c.state.bedtime, c.now);
        return { rule: `Bedtime, ${c.state.bedtime ?? "at night"}`, who: "a keyholder", ends: running ? inTime(running.endsAt, c.now) : "in the morning", help: holders };
    }],
    [/^Stay put:/, c => ({ rule: "Stay put after a pull", ...pieceOrigin(c, "stayput"), ...c.state.stay ? { ends: inTime(c.state.stay.until, c.now) } : {}, help: "Reply where you were pulled, and you may go." })],
    [/^Present yourself/, c => ({ rule: "Presenting yourself after a start", ...c.state.collar ? collarOrigin(c) : UNKNOWN, help: "Write to your collar's holder first." })],
    [/screen time/, () => ({ rule: "Your screen time for today", who: "a keyholder", ends: "at midnight, when a new day starts", help: holders })],
    [/^You're in the corner/, c => {
        const effect = allEffects(c.state, c.now).find(e => e.type === "corner");
        return { rule: "Corner time", who: effect ? SOURCES[effect.source] : "you or a keyholder", ends: inTime(cornered(c.state, c.now), c.now) };
    }],
    [/^(Kennel|Leash):/, (c, [, which]) => {
        const pin = pinnedTo(c.state, c.now);
        return { rule: which, who: "a keyholder", ends: pin ? inTime(pin.until, c.now) : "when it comes off", help: "You can still talk in the chat you're tied to." };
    }],
    [/^Velvet rope:/, () => ({ rule: "Velvet rope", who: "a keyholder", ends: "when it is taken down", help: holders })],
    [/^Short leash:/, c => ({ rule: "Leash length", ...c.state.collar ? collarOrigin(c) : UNKNOWN, help: "The chats you already talked in are still in reach." })],
    [/^Joined cuffs:/, () => ({ rule: "Collar and cuffs joined", who: "a keyholder", ends: "when either comes off", help: "Press send again within five seconds." })],
    [/^Name rule:/, c => {
        const by = c.state.fx?.on?.name?.by;
        return { rule: "The name rule", who: by ? c.name(by) : "a keyholder", ends: "when it is switched off", help: "Use the name you were given instead of I, me or your own name." };
    }],
    [/^Display stand:/, c => ({ rule: "Display stand", who: "a keyholder", ends: c.state.fx?.on?.display?.until ? inTime(c.state.fx.on.display.until, c.now) : "when it is switched off" })],
    [/^Shackles:/, piece("shackles", "Moves count for an hour, so one comes back as the oldest runs out.")],
    [/^Spreader bar:/, piece("spreader", "A keyholder can send !pass for one move.")],
    [/^Isolation:/, piece("isolation", holders)],
    [/^Chastity belt:/, piece("chastity")],
    [/^Silenced:/, piece("silenced")],
    [/^Kneeling for/, c => {
        const kneel = kneeling(c.state, c.now);
        return { rule: "Kneeling: one phrase only", who: "a keyholder", ends: kneel ? inTime(kneel.until, c.now) : "soon" };
    }],
    [/^You owe lines/, c => ({ rule: "Lines you owe", who: c.state.penance ? c.name(c.state.penance.by) : "a keyholder", ends: "when they are written", help: "Write them in the panel, on the Penalties tab." })],
    [/out of messages for today/, () => ({ rule: "Your messages for today", who: "a keyholder", ends: "at midnight, when a new day starts", help: holders })],
    [/^Permission to speak/, piece("mayi", "A keyholder sends !allow 3.")],
    [/^Speak only when spoken to/, piece("spoken", "Each time a keyholder writes, you may answer.")],
    [/^No pings/, piece("nopings", "Your keyholders may still be mentioned.")],
    [/^Shrinking choker/, piece("shrink", "It gives a little back for each quiet two minutes.")],
    [/^Banned letter/, piece("letterban")],
    [/^You've lost the word/, piece("vocabulary", "Each strike takes a word. They come back when it is taken off.")],
    [/^Phrasebook/, piece("phrasebook", "Your allowed phrases are on the Rules tab.")],
    [/^No edits:/, c => ({ rule: "No editing while locked or collared", ...whileHeld(c) })],
    [/^No take-backs:/, c => ({ rule: "No deleting while locked or collared", ...whileHeld(c) })],
    [/^Your lips are sealed/, piece("sealed")],
    [/^Speech review|^Held for your keyholder/, piece("review", "A keyholder answers with !ok or !deny.")],
    [/^Too many messages are already waiting|^No keyholder who may review|^Couldn't ask just now/, piece("review", "Give your keyholders a moment, or open a direct chat with one.")],
    [/^You're held here/, () => ({ rule: "Words to somebody whose key you hold", who: "whatever holds your own words", ends: "when you may speak here again", help: "A command without words still goes." })],
    [/^Greet your holder/, c => ({ rule: "Your daily greeting", ...c.state.collar ? collarOrigin(c) : UNKNOWN, help: "Send the greeting on its own, once a day." })],
    [/^You're confined/, c => ({ rule: "Confinement: some channels only", ...lockOrigin(c) })],
    [/ is a forbidden word/, rule("A forbidden word", rules => rules.forbidden?.length)],
    [/^Choker:/, c => ({ rule: "Choker: short messages only", ...pieceOrigin(c, "choker") })],
    [/^You've used your .* messages for this hour/, rule("Messages an hour", rules => rules.ration, "One comes back as the oldest turns an hour old.")],
    [/^Letter ration/, rule("Letters an hour", rules => rules.letters, "They come back as your older messages turn an hour old.")],
    [/^Protocol: speak of yourself/, c => isSteel(c.state) ? { rule: "Third person only", ...collarOrigin(c) } : rule("Third person only", rules => rules.protocol?.includes("thirdperson"))(c)],
    [/^Protocol: no questions/, rule("No questions", rules => rules.protocol?.includes("noquestions"))],
    [/^Protocol: ask nicely/, rule("Questions need a please", rules => rules.protocol?.includes("please"))],
    [/^Protocol: every message has to include/, rule("A title in every message", rules => rules.title)],
    [/^Every message needs/, rule("An emoji in every message", rules => rules.emoji)],
    [/^End on a word/, rule("A last word with one letter", rules => rules.signoff)],
    [/^Too many words/, rule("A word limit", rules => rules.wordLimit, undefined, "wordlimit")],
    [/^Slow mode/, rule("Slow mode", rules => rules.slowSeconds, undefined, "slow")],
    [/has to start with/, rule("A required opening", rules => rules.opening)],
    [/has to end with/, rule("A required ending", rules => rules.ending)],
    [/^Too long once gagged/, () => ({ rule: "Discord's message limit", who: "Discord", ends: "never", stays: true, help: "Your gag makes messages longer, so send it in two parts." })],
    [/^Soundboard voice/, piece("soundonly")],
    [/^Your lock blocks/, c => ({ rule: "Something your lock blocks", ...lockOrigin(c) })],
    [/^What you're wearing blocks/, c => ({ rule: "Something your gear blocks", ...pieceOrigin(c, "cuffs", "blankface", "straitjacket", "armbinder") })],
    [/couldn't be gagged/, () => ({ rule: "A fault in the plugin", who: "nobody", ends: "when it works again", stays: true, help: "Your safeword works, even if it was switched off. The Health tab shows what is wrong." })],
    [/^Armbinder:/, piece("armbinder")],
    [/^Heavy cuffs:/, piece("heavycuffs", "Wait for your letters to arrive.")],
    [/^No searching/, piece("nosearch")],
    [/^No retyping/, piece("noretype")],
    [/^Gloves:/, piece("gloves")],
    [/^No camera/, piece("nocamera")],
    [/^Call ban/, piece("callban")]
];

/** What stopped something, from the reason that was given for it. */
export function whyBlocked(reason: string, c: WhyContext): Why {
    for (const [pattern, explain] of REASONS) {
        const found = pattern.exec(reason);
        if (found) return explain(c, found);
    }
    // the reason itself isn't repeated: it can hold a word of yours, and this may be read on another device
    return { rule: "Something that is on you now", ...c.state.lock ? lockOrigin(c) : UNKNOWN };
}

/** whether the list knows this reason */
export const isExplained = (reason: string): boolean => REASONS.some(([pattern]) => pattern.test(reason));

/** The answer in lines: the rule, who set it, when it ends, and what helps. */
export const whyLines = (why: Why, safeword: boolean): string[] => [
    `Rule: ${why.rule}`, `Set by: ${why.who}`, `Ends: ${why.ends}`, ...why.help ? [why.help] : [], ...safeword && !why.stays ? ["Your safeword ends it at once."] : []
];
