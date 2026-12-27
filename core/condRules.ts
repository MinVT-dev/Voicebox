/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Rules that only apply sometimes: in one server or chat, at some hours, or in one keyholder's own chat. This is how
// they are made and told; whether one applies here and now is asked in core/events.ts. Pure.

import type { Command, CommandName } from "./commands";
import { plural } from "./format";
import { CondRule, KeyRules } from "./types";

/** the rules that can be tied to a place or a time. Rations count everywhere at once, so they can't */
export const COND_COMMANDS: readonly CommandName[] = ["forbid", "ending", "opening", "slow", "wordlimit", "protocol", "title", "emoji", "signoff"];

/** A keyholder's rule command, worked into the rules they have already set. "off" takes one away. */
export function withRule(old: KeyRules | undefined, command: Command): KeyRules {
    const { name, value, text, emoji, protocol: named = [] } = command;
    const rules: KeyRules = { ...old, forbidden: old?.forbidden ?? [] };
    const word = text?.toLowerCase() ?? "";
    const off = command.toggle === false;
    if (name === "forbid") rules.forbidden = [...new Set([...rules.forbidden, word])].slice(-30);
    if (name === "unforbid") rules.forbidden = rules.forbidden.filter(w => w !== word);
    if (name === "ending") rules.ending = off ? undefined : text;
    if (name === "opening") rules.opening = off ? undefined : text;
    if (name === "slow") rules.slowSeconds = off ? undefined : Math.min(3600, value!);
    if (name === "wordlimit") rules.wordLimit = off ? undefined : Math.min(500, value!);
    if (name === "ration") rules.ration = off ? undefined : Math.min(500, value!);
    if (name === "letters") rules.letters = off ? undefined : value;
    if (name === "title") rules.title = off ? undefined : text;
    if (name === "emoji") rules.emoji = off ? undefined : emoji;
    if (name === "signoff") rules.signoff = off ? undefined : word;
    if (name === "protocol") {
        // "!protocol off" drops them all
        rules.protocol = off
            ? named.length ? (rules.protocol ?? []).filter(p => !named.includes(p)) : []
            : [...new Set([...rules.protocol ?? [], ...named])];
    }
    return rules;
}

/** which rule one of these is: the kind only, never anybody's words */
function kindOf(rules: KeyRules): string {
    return [
        rules.forbidden.length ? plural(rules.forbidden.length, "forbidden word") : "",
        rules.ending ? "a required ending" : "",
        rules.opening ? "a required opening" : "",
        rules.title ? "a required title" : "",
        rules.slowSeconds ? `slow mode ${rules.slowSeconds}s` : "",
        rules.wordLimit ? `${plural(rules.wordLimit, "word")} at most` : "",
        rules.protocol?.length ? `protocol: ${rules.protocol.join(", ")}` : "",
        rules.emoji ? "a required emoji" : "",
        rules.signoff ? "a required last letter" : ""
    ].filter(Boolean).join(", ") || "nothing";
}

/** when one of these applies, in words */
export const whenLine = (rule: CondRule): string => [
    rule.where?.kind === "server" ? "in one server" : rule.where ? `in <#${rule.where.id}>` : "",
    rule.dm ? `in <@${rule.by}>'s direct chat` : "",
    rule.hours ? `at ${rule.hours}` : ""
].filter(Boolean).join(", ");

/** one of these for a card: what it asks, and when */
export const condLine = (rule: CondRule): string => `${kindOf(rule.rules)}, only ${whenLine(rule)}`;
