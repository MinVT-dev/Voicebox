/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { answers, greetingOwed, greets, releaseLineDue, vowDue } from "./calls";
import { parseCommand } from "./commands";
import { careTail, napTail } from "./companion";
import { nextNumber } from "./drills";
import { chokerLevel, effectiveBlockers, effectiveRestraints, effectiveRules, holdOn, sentLastHour, speaksFreely, wornGag } from "./events";
import { clumsied, droolTail, handled, learned, slippedWord, wornStrength } from "./fxText";
import { CLEAR_WORD, garble, getGag, textRestraints } from "./gags";
import { activeGag, listsPlace } from "./lock";
import { tiredness } from "./mouth";
import { byName, callsSelf, nameRule } from "./nameRule";
import { tailFor } from "./pets";
import { clearLeft, speechVerdict, spendsSpeech } from "./speech";
import { containsEmoji, containsGifLink, containsLink, formatDuration, readable, underline, usedWord, withoutSeal, wordPattern } from "./text";
import { buzzSpeech, clickDue, liveToys, TOY_LOOKS } from "./toys";
import { Blocker, CHOKER_LIMITS, CustomGag, GagState, HOUR, PenaltyKind, Place, Protocol, Rules } from "./types";
import { applySwaps, wornSwaps } from "./words";

export interface OutgoingConfig {
    /** how a gag treats numbers, sentence marks, code and links; and whether a mouth tires */
    speech?: { numbers?: boolean; punctuation?: boolean; reach?: string[]; };
    tires?: boolean;
    /** rules for casual gags; a lock carries its own frozen copy */
    rules: Rules;
    custom: CustomGag;
    vocabulary: string[];
    limit: number;
    /** places the wearer excluded, which holds leave alone even without a lock */
    excluded?: string[];
    phrases?: string[];
    keyholders?: string[];
    /** a collar tag to put under gagged messages */
    tag?: string;
    /** the wearer's own curfew hours */
    curfew?: string;
    /** no editing your own messages while locked or collared */
    noEdits?: boolean;
    /** names gags leave readable, such as your keyholders' */
    keep?: string[];
    /** people you hold keys for: your commands to them go as typed, words and all */
    wearers?: string[];
    /** whether a running toy may add to your words in keyholders' DMs, and in age-restricted channels too */
    toyWords?: boolean;
    toyWordsNsfw?: boolean;
    /** your screen is shared, so toys hold still */
    toysPaused?: boolean;
    /** how many hours a full bar of food lasts, for the care meters */
    careDrainHours?: number;
    /** your own names, which a name rule leaves you without */
    ownNames?: string[];
}

export interface OutgoingMessage {
    place: Place;
    content: string;
    now: number;
    isEdit?: boolean;
    /** what an edited message said before */
    previousContent?: string;
    hasAttachments?: boolean;
    hasStickers?: boolean;
    isForward?: boolean;
    /** our own gag output coming past a second time: check blockers, change nothing */
    alreadyGagged?: boolean;
    /** titles and poll options are gagged but not held to message rules */
    isTitle?: boolean;
    lastSentAt?: number;
    /** a keyholder has approved this one under speech review */
    reviewed?: boolean;
}

export type Decision =
    /** counted: it spends an allowance although the text goes out unchanged */
    | { action: "pass"; content: string; counted?: boolean; }
    /** tagOnly: nothing was gagged, something was only added to the end. counted: it spends an allowance */
    | { action: "gag"; content: string; forbidden?: boolean; tagOnly?: boolean; counted?: boolean; clearUsed?: number; }
    /** waits for a keyholder to approve it */
    | { action: "hold"; content: string; }
    | { action: "block"; reason: string; penalty?: PenaltyKind; };

export const BLOCK_REASONS: Record<Blocker, string> = {
    botCommands: "bot commands with text",
    attachments: "attachments",
    reactions: "reactions",
    soundboard: "the soundboard",
    forwarding: "forwarding",
    nickname: "nickname changes",
    links: "links",
    gifs: "GIFs",
    stickers: "stickers",
    emoji: "emoji",
    profile: "status and profile changes",
    voiceStatus: "voice channel statuses",
    newContacts: "new DMs, friends and servers"
};

/** only a lock hands out penalties; a restraint worn with a casual gag just blocks */
export const blockedBy = (blocker: Blocker, locked = true): Decision => ({
    action: "block",
    reason: `${locked ? "Your lock blocks" : "What you're wearing blocks"} ${BLOCK_REASONS[blocker]}.`,
    penalty: locked ? "blocked" : undefined
});

const brokeRule = (reason: string): Decision => ({ action: "block", reason, penalty: "rule" });

const NAME_RULE = "Name rule: call yourself only by the name you were given.";

const FIRST_PERSON = ["i", "me", "my", "mine", "myself", "im", "ive"];

/** Why this message breaks protocol, or null. Messages with nothing said in them are left alone. */
function breaksProtocol(content: string, protocol: Protocol[], title: string | undefined): string | null {
    const plain = readable(content);
    if (!/\p{L}/u.test(plain)) return null;
    if (title && !wordPattern(title).test(plain)) return `Protocol: every message has to include "${title}".`;
    // the title itself may say "my"; "1'm" is "i'm" in disguise
    const spoken = (title ? plain.replace(wordPattern(title, "gu"), " ") : plain)
        .replace(/1(?=['’](?:m|ve|ll|d)(?!\p{L}))/gu, "i");
    if (protocol.includes("thirdperson") && FIRST_PERSON.some(word => wordPattern(word).test(spoken)))
        return "Protocol: speak of yourself in the third person.";
    if (!plain.includes("?")) return null;
    if (protocol.includes("noquestions")) return "Protocol: no questions.";
    if (protocol.includes("please") && !/\b(?:please|pls|plz)\b/.test(plain)) return "Protocol: ask nicely, with please.";
    return null;
}

export function processOutgoing(state: GagState, message: OutgoingMessage, config: OutgoingConfig): Decision {
    const { place, content, now } = message;
    const pass: Decision = { action: "pass", content };

    if (message.isEdit && content === message.previousContent) return pass;
    if (message.isEdit && config.noEdits && !listsPlace([...config.excluded ?? [], ...state.lock?.excluded ?? []], place)) {
        const locked = !!activeGag(state, place, now)?.lock;
        if (locked || state.collar) return { action: "block", reason: "No edits: what you said stays said.", penalty: locked ? "blocked" : undefined };
    }
    // exact commands go out as typed; the command handler decides whether they do anything. One that
    // carries free text is gagged like any message, or "!ending" would be a way to speak clearly.
    const command = message.isTitle ? null : parseCommand(content);
    // so do commands to somebody you hold keys for: by mention, or in the DM of one who isn't also your keyholder
    const toWearer = !!command?.ok && !!config.wearers?.includes(command.command.target
        ?? (config.keyholders?.includes(place.dmWith ?? "") ? "" : place.dmWith ?? ""));
    // their words only go where you could say them yourself
    const theirs = toWearer && speaksFreely(state, place, now, config.excluded ?? [], config.curfew)
        && !speechVerdict(state, content, place, now, config);
    if (command?.ok && (!command.command.text || theirs)) return pass;
    if (toWearer) return { action: "block", reason: "You're held here: send them words once you're free. A command without words still goes." };
    // the answer a holder is waiting for goes out as typed, whatever else is in the way
    if (!message.isEdit && !message.isTitle && answers(state, place, content, now)) return pass;
    // and so is the line that ends a lock once its time is up
    if (!message.isEdit && !message.isTitle && (releaseLineDue(state, content) || vowDue(state, place, content, now)))
        return { action: "pass", content, counted: true };
    // the next number of a count is just as exact, and so is the line a click waits for
    if (!message.isEdit && !message.isTitle && (nextNumber(state, place, content, now) || clickDue(state, place, content, now)))
        return { action: "pass", content, counted: true };
    const owed = message.isEdit || message.isTitle ? null : greetingOwed(state, place, now);
    if (owed && !message.alreadyGagged) {
        return greets(content, owed) ? { action: "pass", content, counted: true }
            : brokeRule(`Greet your holder first: send "${owed}" on its own.`);
    }

    // our own output coming past again has already been through these
    const fresh = !message.alreadyGagged;
    const hold = fresh ? holdOn(state, place, now, config.excluded ?? [], config.curfew) : null;
    if (hold) return { action: "block", ...hold };

    let counted = false;
    if (fresh && !message.isTitle) {
        const speech = speechVerdict(state, content, place, now, config);
        if (speech?.verdict === "block")
            return { action: "block", reason: speech.reason, penalty: state.lock && !speech.free ? "rule" : undefined };
        counted = !message.isEdit && spendsSpeech(state, now);
        const listed = listsPlace([...config.excluded ?? [], ...state.lock?.excluded ?? []], place);
        if (!listed && !message.reviewed && effectiveRestraints(state, now).review) {
            return message.isEdit
                ? { action: "block", reason: "Speech review: sent messages can't be edited." }
                : { action: "hold", content };
        }
        if (speech?.verdict === "asIs") return { action: "pass", content, counted: !message.isEdit };
    }

    const { lock } = state;
    if (lock && now < lock.hardReleaseAt && lock.confinement.length && !message.isEdit
        && !listsPlace(lock.confinement, place) && !listsPlace(lock.excluded, place))
        return { action: "block", reason: "You're confined: your lock only lets you talk in the chosen channels.", penalty: "confinement" };

    // a new message of your own, where nothing excludes the place, can have things added to it
    const open = fresh && !message.isEdit && !message.isTitle && !/^\s*[!/]/.test(content) && /\p{L}/u.test(readable(content))
        && !listsPlace([...config.excluded ?? [], ...state.lock?.excluded ?? []], place);
    const active = activeGag(state, place, now);
    // what goes on the end of it
    const tail = open ? [
        tailFor(state, now, !!active), careTail(state.care, now, config.careDrainHours), napTail(state, now),
        active ? droolTail(state, content, active.gag.layers, now, effectiveRestraints(state, now).blankface) : ""
    ].filter(Boolean).join(" ") : "";
    const fits = (text: string) => !!tail && [...text, ...tail].length < config.limit;
    // a running toy gets into your words, but only for your keyholders' eyes or where adults chose to be
    const toys = open && config.toyWords && !config.toysPaused && (place.keyholderDm || (config.toyWordsNsfw && place.nsfw))
        ? liveToys(state, now) : [];
    const buzz = (text: string, custom = state.customToys) => buzzSpeech(text, toys, custom);

    if (!active) {
        // forbidden words hold with no gag on too: wherever the rules reach, new messages and edits alike
        const loose = fresh && !message.isTitle && !/^\s*[!/]/.test(content) && /\p{L}/u.test(readable(content))
            && !listsPlace([...config.excluded ?? [], ...state.lock?.excluded ?? []], place);
        const own = effectiveRules(state, state.lock?.rules ?? config.rules, now, place);
        const word = loose ? usedWord(withoutSeal(content).trim(), own.forbidden) : undefined;
        if (word && own.forbiddenAction === "block") return { action: "block", reason: `"${word}" is a forbidden word.`, penalty: "forbidden" };
        const forbidden = word ? { forbidden: true } : {};
        const called = loose ? nameRule(state, now) : undefined;
        if (called?.strict && callsSelf(content, called.name, config.ownNames)) return { action: "block", reason: NAME_RULE, penalty: "rule" };
        const named = called ? byName(content, called.name, config.ownNames) : content;
        // hands and a sore mouth get into words no gag is on
        const spoken = loose && state.fx ? clumsied(state, handled(state, named, effectiveRestraints(state, now), now, open ? message.lastSentAt : undefined), now) : content;
        const typed = spoken.length <= config.limit ? spoken : content;
        const buzzed = buzz(typed);
        const said = buzzed.length <= config.limit ? buzzed : typed;
        if (fits(said)) return { action: "gag", content: `${said} ${tail}`, tagOnly: true, counted, ...forbidden };
        if (said !== content || word) return { action: "gag", content: said, tagOnly: true, counted, ...forbidden };
        return counted ? { action: "pass", content, counted } : pass;
    }

    const locked = !!active.lock;
    const restraints = effectiveRestraints(state, now);
    // our own seal, still on a message that is being edited or sent a second time, isn't part of it
    const said = withoutSeal(content);
    const found: [Blocker, boolean | undefined][] = [
        ["attachments", message.hasAttachments],
        ["stickers", message.hasStickers],
        ["forwarding", message.isForward],
        ["gifs", containsGifLink(said)],
        ["links", containsLink(said)],
        ["emoji", containsEmoji(said)]
    ];
    const blockers = effectiveBlockers(state, now, locked);
    const hit = found.find(([blocker, present]) => present && blockers.includes(blocker));
    if (hit) return blockedBy(hit[0], locked);

    if (message.alreadyGagged) return pass;
    if (message.isEdit && restraints.sealed) {
        return {
            action: "block",
            reason: "Your lips are sealed: sent messages can't be edited.",
            penalty: locked ? "blocked" : undefined
        };
    }
    if (!content.trim()) return pass;

    const rules = effectiveRules(state, active.lock?.rules ?? config.rules, now, place);
    const swaps = wornSwaps(state, restraints);
    let body = said.trim();
    let opening = "";
    let ending = "";
    let forbidden = false;

    // judged and gagged as the name they were given, so third person is kept by it too
    const called = message.isTitle ? undefined : nameRule(state, now);
    if (called?.strict && callsSelf(body, called.name, config.ownNames)) return { action: "block", reason: NAME_RULE, penalty: "rule" };
    if (called) body = byName(body, called.name, config.ownNames);

    if (!message.isTitle) {
        const choker = chokerLevel(state, now);
        const { length } = [...body];
        if (choker && length > CHOKER_LIMITS[choker - 1])
            return brokeRule(`Choker: ${length} of ${CHOKER_LIMITS[choker - 1]} characters.`);

        if (!message.isEdit && rules.ration && sentLastHour(state, now) >= rules.ration && !state.granted)
            return brokeRule(`You've used your ${rules.ration} messages for this hour.`);

        // judged as it will come out, so pet speech satisfies third person. In a keyholder's DM their own title counts.
        const title = (place.dmWith ? state.myTitles?.[place.dmWith] : undefined) ?? rules.title;
        const breach = breaksProtocol(applySwaps(body, swaps), rules.protocol ?? [], title);
        if (breach) return brokeRule(breach);

        if (rules.emoji && !body.includes(rules.emoji)) return brokeRule(`Every message needs ${rules.emoji}.`);
        if (rules.signoff) {
            const last = readable(body).match(/\p{L}[\p{L}'’]*/gu)?.pop();
            if (last && !last.startsWith(rules.signoff)) return brokeRule(`End on a word starting with "${rules.signoff}".`);
        }

        const count = body.split(/\s+/).length;
        if (rules.wordLimit > 0 && count > rules.wordLimit)
            return brokeRule(`Too many words: ${count} of ${rules.wordLimit} allowed.`);

        if (!message.isEdit && rules.letters) {
            const used = (state.letters ?? []).reduce((sum, [at, n]) => now - at < HOUR ? sum + n : sum, 0);
            const asked = [...body].length;
            if (used + asked > rules.letters)
                return brokeRule(`Letter ration: ${Math.max(0, rules.letters - used)} of ${rules.letters} left this hour.`);
        }

        const wait = rules.slowSeconds * 1000 - (now - (message.lastSentAt ?? -Infinity));
        if (!message.isEdit && wait > 0) return brokeRule(`Slow mode: wait ${formatDuration(wait)}.`);

        const word = usedWord(body, rules.forbidden);
        if (word) {
            if (rules.forbiddenAction === "block")
                return { action: "block", reason: `"${word}" is a forbidden word.`, penalty: "forbidden" };
            forbidden = true;
        }

        if (rules.opening) {
            if (!body.toLowerCase().startsWith(rules.opening.toLowerCase()))
                return brokeRule(`Your message has to start with "${rules.opening}".`);
            // like the ending, the required opening stays readable
            opening = body.slice(0, rules.opening.length);
            body = body.slice(opening.length).trimStart();
        }

        if (rules.ending) {
            if (!body.toLowerCase().endsWith(rules.ending.toLowerCase()))
                return brokeRule(`Your message has to end with "${rules.ending}".`);
            // the required ending is the one thing that stays readable
            ending = body.slice(body.length - rules.ending.length);
            body = body.slice(0, body.length - rules.ending.length).trimEnd();
        }
    }

    const worn = wornGag(state, active.gag, locked, now);
    // words they marked may come out clearly, as far as a keyholder's budget goes. Never on an edit, and a drone has none.
    const drone = worn.layers.some(id => !!getGag(id)?.lines);
    const clear = state.clearWords && !drone ? (message.isEdit || message.isTitle ? 0 : clearLeft(state, now)) : undefined;
    const clearUsed = clear ? Math.min(clear, body.match(CLEAR_WORD)?.length ?? 0) : 0;
    // which word slips through is picked from what was typed, before anything else gets to it
    const slipped = message.isEdit || message.isTitle ? [] : slippedWord(state, body, now);
    if (state.fx && !message.isTitle) body = learned(state, handled(state, body, restraints, now, message.isEdit ? undefined : message.lastSentAt), now);
    let gagged = body && (garble(applySwaps(body, swaps), {
        layers: worn.layers,
        intensity: worn.intensity,
        strict: !!active.lock,
        ...textRestraints(restraints),
        ...wornStrength(state, now),
        droneLines: state.droneLines,
        letterRules: state.gagRules,
        keep: [...config.keep ?? [], ...state.keep ?? [], ...slipped],
        clear,
        ...config.speech,
        tired: config.tires ? tiredness(state.sent, now) : 0,
        custom: active.lock?.custom ?? config.custom,
        vocabulary: active.lock?.vocabulary ?? config.vocabulary
        // a message made of nothing but letter emoji leaves nothing behind
    }).trim() || "mmph");
    const whole = (middle: string) => [opening, middle, ending].filter(Boolean).join(" ");
    // words you made up yourself never ride on gagged ones
    const buzzed = whole(buzz(gagged, state.customToys?.map(t => t.own ? { ...t, words: TOY_LOOKS.wand.words } : t)));
    gagged = buzzed.length <= config.limit ? buzzed : whole(gagged);
    if (fits(gagged)) gagged = `${gagged} ${tail}`;

    if (message.isTitle) return { action: "gag", content: gagged.slice(0, 100) };
    if (gagged.length > config.limit && content.length <= config.limit)
        return { action: "block", reason: `Too long once gagged (${gagged.length} of ${config.limit} characters). Shorten it.` };

    return { action: "gag", content: underline(gagged, config.limit, restraints.waxseal, config.tag), forbidden, ...clearUsed ? { clearUsed } : {} };
}
