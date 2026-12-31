/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// What gets said in chat: help pages, the status card, the log and the control board. Most people
// reading these don't run the plugin, so it is all plain Discord formatting.

import { allowanceNow, talkLeft, usedToday } from "./budget";
import { careLines, stickerLine } from "./companion";
import { condLine } from "./condRules";
import { drainSass, sassBar } from "./conduct";
import { allEffects, chokerLevel, effectiveRestraints, effectiveRules, pinnedTo, sentLastHour, wornGag } from "./events";
import { anniversaryLine, bedLine } from "./extras";
import { bar, bullets, ICON, meter, plural, quote, section, small, spoiler } from "./format";
import { fxLines } from "./fxAct";
import { allGags, GAGS, getGag } from "./gags";
import { EVERY_PERMISSION, FIRST_PAGE, needsNote, NO_RULES, OWN_SIDE, PERMISSION_TITLES, TOPICS, visible } from "./helpTopics";
import { casualGags, cornered, describeEnd, safewordWorks, shareUntold, softGagFor, timeUntold } from "./lock";
import { cleanTitle } from "./looks";
import { meterLevel, MYSTERY_RULES } from "./pets";
import { TestResult } from "./profile";
import { describeQueued } from "./queue";
import { ROLE_NAMES } from "./roles";
import { clearLeft, kneeling } from "./speech";
import { badgesOf, cleanNickname, statusExtras, streakDays } from "./stats";
import { formatDuration, formatLong } from "./text";
import { describeToys, liveToys } from "./toys";
import {
    CLICK_LINE, COLLAR_STYLES, DAY, GagState, HeldCollar, HELP_TOPICS, HelpTopic, METER_FULL, MINUTE, PERMISSION_NAMES, Permissions, Place,
    Restraint, RESTRAINT_NAMES, Rules, VERSION
} from "./types";

export { EVERY_PERMISSION } from "./helpTopics";

export { HELP_TOPICS };

/** how often you have used the commands a line names */
const usedIn = (line: string, usage: Record<string, number>) =>
    [...line.matchAll(/`!([a-z]+)/g)].reduce((sum, [, name]) => sum + (usage[name] ?? 0), 0);

/**
 * The wearer's own help, in three pages: the eight you use most, the rest of your commands, and what keyholders can
 * send, one topic a line. A topic shows what keyholders can send, which is what they would look up.
 */
export function ownHelp(topic?: HelpTopic, page = 1, usage: Record<string, number> = {}): string {
    if (topic) {
        const theirs = `-# What your keyholders can send\n${keyholderHelp(EVERY_PERMISSION, topic)}`;
        return OWN_SIDE[topic] ? `${theirs}\n${OWN_SIDE[topic]}` : theirs;
    }
    const own = [
        "`!status` how you are right now (`!status short` flat); `!s` on one line",
        "`!rules` everything that limits you right now",
        "`!menu` numbered quick commands; `!today` what happened and what is coming",
        "`!+15` `!-15` `!+1h` move your timer",
        "`!mood 4` how you feel, 1 to 5 (`!set shareMood on` shows the average in your status); notes: `/gag note words`, `/gag notes`",
        "`!health` is your PC enforcing? `!health live` adds this session",
        "`!set` see and change every setting",
        "`!log` what happened lately",
        "`!why` which rule stopped the last thing, who set it and when it ends",
        "`!exclude here 2h` leaves this place alone for a while (only while you're free); `!exclude off`, `!exclude list`",
        "`!bundle save weekday` keeps your settings under a name; `!bundle weekday` puts them back; `!bundle list`, `!bundle delete name` (`!set modeSchedule weekday=mon-fri, weekend=sat-sun` does it by itself)",
        `\`!permit\` \`!revoke\` what a keyholder may do: ${PERMISSION_NAMES.join(", ")}, all; or a role: \`!permit ${ROLE_NAMES.join("`, `!permit ")}\``,
        "`!keyholder add` or `remove` your keyholders; `!keyholder welcome` sends one a card to start with",
        "`!petserver on` or `off` where your pet name applies",
        "`!backup save` or `restore` your setup",
        "`!try hood` an item for 30 seconds",
        "`!card` your collar and rules; `!profile` collar, badges and scores; `!contract` both sides of your collar",
        "`!struggle hood` if a keyholder allows it; `!solve word` answers a riddle",
        "`!toy stop` stops every toy, whatever else holds you",
        "`!dodare` takes a dare to halve a punishment, `!dared` when done; `!reroll` swaps the dice once a day; `!alerts` your last alerts",
        "`!usage` the commands you use most; `!month` your month in numbers (`last` for the one before); `!whatsnew` what changed",
        "`!uniform` `!uniform tick 2` `!book` (your own list and book); `!treat` `!walk` `!shop` `!diary a line` `!quiz` `!quests` `!kind` `!remind 1h stretch` `!petshow` `!level` `!badges`: see `!help life`",
        "`!ootd black hoodie` logs your outfit; `!passport` your pet passport; `!higher` `!lower` `!guess 1h` `!double` `!escape` answer a game"
    ];
    const notes = [
        "Every command works on you too, unless your arms are bound (straitjacket, armbinder)",
        "`!safeword` ends everything. While it is switched off, your emergency code after it does (panel, Safety, set beforehand)",
        "No way past your gag: `!ending` `!opening` `!keep` `!gagrule` `!phrase` `!kneel` `!releaseline` words come from keyholders only",
        "**While gagged, locked or collared** they still work. Yours never undo more than your safeword could: switched off, they only add. A keyholder's collar stays on. `!set ownCommands off` goes back to the stricter way"
    ];
    // the ones you use most come first; where nothing was used yet, the order above stays
    const ranked = [...own].sort((a, b) => usedIn(b, usage) - usedIn(a, usage));
    const shown = Math.max(1, Math.min(3, Math.round(page)));
    const foot = (...parts: string[]) => small([`Page ${shown} of 3`, ...parts, "`!help now` fits this moment", "`!help <command>` shows one command"].join(" · "));
    if (shown === 1) return [
        `**Voicebox V${VERSION}** · your commands`,
        ...bullets(ranked.slice(0, FIRST_PAGE)),
        foot("`!help 2` the rest", "`!help 3` what keyholders can send")
    ].join("\n");
    if (shown === 2) return [
        `**Voicebox V${VERSION}** · more of your commands`,
        ...bullets([...ranked.slice(FIRST_PAGE), ...notes]),
        foot("`!help 3` what keyholders can send")
    ].join("\n");
    return [
        `**Voicebox V${VERSION}** · what keyholders can send`,
        ...bullets(HELP_TOPICS.map(t => `\`!help ${t}\` ${TOPICS[t].blurb}`)),
        foot("`!help` your own commands")
    ].join("\n");
}

/** every command as the help writes it, like "!slow 30" */
const ENTRIES = Object.values(TOPICS).flatMap(topic => topic.lines.flatMap(([allow, text]) => (text.match(/`![^`]+`/g) ?? []).map(example => ({ example: example.slice(1, -1), text, allow }))));
const EXAMPLES = [...new Set(ENTRIES.map(entry => entry.example))];
const HINT_LIMIT = 5;

/** "!help sass": one command, as a code block of its usage, what it does, and the permission it needs */
export function commandHelp(name: string): string {
    const found = ENTRIES.filter(entry => entry.example.split(" ")[0] === `!${name}`);
    if (!found.length) return `No examples for !${name} yet. \`!help <topic>\` lists what keyholders can send.`;
    const needs = [...new Set(found.flatMap(entry => entry.allow.needs ?? []))].map(k => PERMISSION_TITLES[k] ?? k);
    const said = [...new Set(found.map(entry => entry.text))].slice(0, 3);
    return [
        `**!${name}** · usage`,
        "```",
        ...new Set(found.map(entry => entry.example)),
        "```",
        ...bullets(said),
        small(needs.length ? `Needs ${needs.join(" or ")}` : "Anyone with a key may send it")
    ].join("\n");
}

/** What a keyholder might be typing: the help's examples of the commands that start like this. */
export function hints(typed: string): string[] {
    const [head = ""] = typed.trim().toLowerCase().split(/\s+/);
    if (!head.startsWith("!")) return [];
    const spaced = /\s/.test(typed.trimStart());
    return EXAMPLES.filter(example => {
        const word = example.split(" ")[0];
        return spaced ? word === head : word.startsWith(head);
    }).slice(0, HINT_LIMIT);
}

export const MENU_TITLE = "**Voicebox menu**";

/** The quick commands, and what each needs. Without permissions listed, it is the wearer's own menu. */
const MENU: [needs: (keyof Permissions)[], line: string][] = [
    [[], "!status"], [[], "!today"], [[], "!card"], [["gag"], "!gag ball 30m"], [["release"], "!ungag"],
    [["lock"], "!lock 30m"], [["adjust"], "!addtime 15m"], [["adjust"], "!removetime 15m"], [["adjust"], "!tighten"],
    [["adjust"], "!loosen"], [["restrain"], "!restrain cuffs"], [["restrain"], "!restrain hood"], [["restrain"], "!restrain blindfold"],
    [["restrain"], "!restrain earmuffs"], [["restrain"], "!extend 1d"], [["punish"], "!punish 10m"], [["punish"], "!corner 10m"],
    [["adjust"], "!pet"], [["toys"], "!toy wand 3m"], [["toys"], "!toy stop"], [[], "!rules"]
];
/** what makes no sense sent to yourself */
const NOT_ON_YOUR_MENU = new Set(["!pet"]);

export const menuFor = (perms?: Permissions) =>
    MENU.filter(([needs, line]) => perms ? needs.every(permission => perms[permission]) : !NOT_ON_YOUR_MENU.has(line)).map(([, line]) => line);

export const menuCard = (items: string[]) =>
    [`${MENU_TITLE} · answer with the number, like \`!menu 2\``, ...items.map((line, i) => `${i + 1}. ${line}`)].join("\n");

/** gear named on the one-line status before it just counts the rest */
const LINE_ITEMS = 3;

/** The status on one line, short enough for a phone. */
export function oneLine(state: GagState, place: Place, now: number): string {
    const { lock } = state;
    const soft = lock ? undefined : softGagFor(state.soft, place, now);
    const on = effectiveRestraints(state, now);
    const gear = (Object.keys(RESTRAINT_NAMES) as Restraint[]).filter(k => on[k]).map(k => k as string);
    const more = gear.length > LINE_ITEMS ? ` +${gear.length - LINE_ITEMS}` : "";
    const until = cornered(state, now);
    const left = !lock ? "" : lock.remainingMs !== null && timeUntold(lock) ? "time hidden" : lock.remainingMs === null ? "until released" : formatDuration(lock.remainingMs);
    return [
        lock ? `🔒 ${lock.level} ${left} (max ${formatDuration(lock.hardReleaseAt - now)})`
            : soft ? `🤐 gagged${soft.expiresAt ? ` ${formatDuration(soft.expiresAt - now)}` : ""}` : "not gagged",
        gear.length ? `${gear.slice(0, LINE_ITEMS).join(", ")}${more}` : "",
        until ? `corner ${formatDuration(until - now)}` : "",
        lock?.strikes ? `strikes ${lock.strikes}` : "",
        liveToys(state, now).length ? `toys ${liveToys(state, now).length}` : "",
        state.collar && state.collarUntil ? `⛓ ${formatLong(state.collarUntil - now)}` : "",
        safewordWorks(state) ? "" : "safeword off"
    ].filter(Boolean).join(" · ");
}

/** your own looks for cards: a title line, whether the pet name heads them, and extra time lines (an addon's) */
export interface Looks { title?: string; petName?: boolean; extra?: string[]; careHours?: number; }

/** the pet name as a card may show it, when you want it to */
const petIn = (state: GagState, looks: Looks) => looks.petName && state.petName ? cleanNickname(state.petName) : "";
const withPet = (title: string, state: GagState, looks: Looks) => {
    const pet = petIn(state, looks);
    return pet ? `${title} · ${pet}` : title;
};

/** What happened today and what is coming. Times only and the plugin's own notes: a box keeps its secret. */
export function todayCard(state: GagState, now: number, looks: Looks = {}): string {
    const { lock } = state;
    const today = new Date(now).toDateString();
    const happened = state.log.events.filter(e => new Date(e.at).toDateString() === today).slice(0, 8)
        .map(e => `<t:${Math.round(e.at / 1000)}:t> ${e.text}`);
    const curfew = state.keyCurfew && now < state.keyCurfew.until ? state.keyCurfew.text : "";
    const coming = [
        lock && lock.remainingMs !== null && !timeUntold(lock) ? `Timer ends ${chatTime(now + lock.remainingMs)} (paused while Discord is closed)` : "",
        lock ? `Hard release ${chatTime(lock.hardReleaseAt)}` : "",
        state.collar && state.collarUntil ? `Collar comes off ${chatTime(state.collarUntil)}` : "",
        state.renewal ? "A collar renewal is waiting for an answer: `!renew accept` or `!renew off`" : "",
        state.box ? `A box opens ${chatTime(state.box.at)}` : "",
        state.bedtime ? `Bedtime ${state.bedtime}` : "",
        curfew ? `Curfew ${curfew}` : "",
        state.weekend ? "Weekend outfit from Saturday morning" : "",
        state.draw ? "Daily draw each morning" : "",
        state.toySurprise ? `Surprise toys during a lock${state.toySurprise.hours ? `, ${state.toySurprise.hours}` : ""}` : "",
        state.queued?.length ? `A keyholder set to wait: ${describeQueued(state.queued).join("; ")}` : ""
    ].filter(Boolean);
    return [
        withPet("**Today**", state, looks),
        ...section(ICON.log, "Happened", happened.length ? happened : ["Nothing yet."]),
        ...section(ICON.calendar, "Coming", coming.length ? coming : ["Nothing planned."])
    ].join("\n");
}

/** The index, or one topic, showing only what this keyholder may use. */
export function keyholderHelp(perms: Permissions, topic?: HelpTopic): string {
    if (topic) {
        const { title, blurb, lines } = TOPICS[topic];
        const shut = lines.filter(([allow]) => !allow(perms));
        const open = visible(topic, perms);
        // the ones from the wearer's style packs, which can come and go
        const packed = topic === "gags" && open.length ? allGags().slice(GAGS.length).map(gag => gag.id) : [];
        return [
            `**${title}** · ${blurb}`,
            ...open.length ? bullets([...open, ...packed.length ? [`From a style pack: ${packed.join(", ")}`] : []]) : ["You aren't allowed anything here. Send `!help` for what you can do."],
            // what they lack stays in sight, struck through, so they know it exists and what it needs
            ...shut.length ? [small("Not yours yet"), ...bullets(shut.map(([allow, text]) => `~~${text}~~ (${needsNote(allow)})`))] : []
        ].join("\n");
    }
    const topics = HELP_TOPICS.map(t => {
        const line = `\`!help ${t}\` ${TOPICS[t].blurb}`;
        return visible(t, perms).length ? line : `~~${line}~~`;
    });
    return [
        `**Voicebox V${VERSION}** · what you can do`,
        ...bullets(topics),
        ...bullets(["`!status` how I am right now (`!s` on one line, `!status short` flat), `!rules` what limits me, `!menu` quick commands"]),
        small("In servers, mention me with the command. `!help now` fits this moment, `!help <command>` shows one command.")
    ].join("\n");
}

const chatTime = (at: number) => `<t:${Math.round(at / 1000)}:R>`;

/** One line for each subject, and only the lines that apply. */
export function statusCard(state: GagState, place: Place, now: number, base: Rules = NO_RULES, style: "full" | "short" = "full", shareMood = false, looks: Looks = {}): string {
    const { lock } = state;
    const soft = lock ? undefined : softGagFor(state.soft, place, now);
    const worn = lock ? wornGag(state, lock.gag, true, now) : soft ? wornGag(state, soft, false, now) : undefined;
    // "short" is every line in a row, as it always was; "full" the same lines grouped under headers
    const flat: string[] = [];
    const groups: Record<"worn" | "rules" | "time" | "fun" | "collar", string[]> = { worn: [], rules: [], time: [], fun: [], collar: [] };
    let head = "";
    const top = (line: string) => { head = line; flat.push(line); };
    const add = (where: keyof typeof groups, line: string, asBullets: string[] = [line]) => { flat.push(line); groups[where].push(...asBullets); };

    if (lock) {
        const end = describeEnd(lock, now, true);
        top(`**${lock.level === "helpless" ? "Helpless" : "Strict"} lock** · ${end} · hard release ${chatTime(lock.hardReleaseAt)}`);
    } else if (soft) top(`**Gagged** here${soft.expiresAt ? ` · ends ${chatTime(soft.expiresAt)}` : ""}`);
    else {
        const elsewhere = casualGags(state, now).length;
        top(`**Not gagged** here${elsewhere ? ` · gagged in ${elsewhere} other place${elsewhere > 1 ? "s" : ""}` : ""}`);
    }

    if (worn) {
        const names = (lock?.gag ?? soft)!.hidden ? "mystery" : worn.layers.map(id => getGag(id)?.label ?? id).join(" + ");
        add("worn", `**Gag** ${names} · intensity ${worn.intensity}`);
    }

    const on = effectiveRestraints(state, now);
    const gear = (Object.keys(RESTRAINT_NAMES) as Restraint[]).filter(k => on[k] && k !== "choker").map(k => RESTRAINT_NAMES[k]);
    const choker = chokerLevel(state, now);
    if (choker) gear.push(`Choker ${choker}`);
    const pin = pinnedTo(state, now);
    if (pin) gear.push(`${pin.pin === "kennel" ? "Kennel" : "Leash"} <#${pin.channelId}>`);
    if (gear.length) add("worn", `**Wearing** ${gear.join(", ")}`);

    const until = cornered(state, now);
    if (until) add("worn", `**Corner** until ${chatTime(until)}`);
    const kneel = kneeling(state, now);
    if (kneel) add("worn", `**Kneeling** until ${chatTime(kneel.until)}`);

    // counts and kinds only: a card never repeats the words somebody else chose
    const rules = effectiveRules(state, lock?.rules ?? base, now);
    const parts = [
        rules.forbidden.length ? plural(rules.forbidden.length, "forbidden word") : "",
        rules.opening ? "required opening" : "",
        rules.ending ? "required ending" : "",
        rules.title ? "required title" : "",
        state.swaps?.length ? plural(state.swaps.length, "word swap") : "",
        rules.slowSeconds ? `slow ${rules.slowSeconds}s` : "",
        rules.wordLimit ? plural(rules.wordLimit, "word") : "",
        rules.protocol?.length ? plural(rules.protocol.length, "protocol rule") : "",
        rules.ration ? `${Math.max(0, rules.ration - sentLastHour(state, now)) + (state.granted ?? 0)} of ${rules.ration} messages left` : "",
        rules.letters ? `${rules.letters} letters an hour` : "",
        state.condRules?.length ? `${plural(state.condRules.length, "rule")} for some places or times` : "",
        state.keyCurfew && now < state.keyCurfew.until ? "curfew hours" : "",
        on.mayi ? `${state.allowed ?? 0} allowed` : ""
    ].filter(Boolean);
    if (parts.length) add("rules", `**Rules** ${parts.join(" · ")}`, parts);

    if (lock && lock.remainingMs !== null && !shareUntold(lock)) {
        const gone = Math.max(0, now - lock.startedAt);
        add("time", `**Progress** ${meter(Math.round(100 * gone / Math.max(1, gone + lock.remainingMs)))}`);
    }
    for (const line of looks.extra ?? []) add("time", line);
    if (lock?.strikes) add("time", `**Strikes** ${lock.strikes} · ${formatDuration(lock.penaltyMs)} added`);
    if (lock?.task) add("time", `**Task** ${lock.task.done ? "waiting for approval" : "open"}`);
    if (state.mystery) {
        const label = state.mystery.shown ? MYSTERY_RULES[state.mystery.rule]?.label : "hidden";
        // a rule that is shown is still only a click away from hidden
        const broken = `broken ${plural(state.mystery.breaks, "time")}`;
        add("rules", `**Mystery rule** ${label} · ${broken}`, [`**Mystery rule** ${state.mystery.shown ? spoiler(label) : label} · ${broken}`]);
    }
    const level = meterLevel(state, now);
    if (level !== undefined) add("fun", `**Attention** ${level}% ${bar(Math.ceil(level / 20), 5)}`);
    if (state.care) careLines(state.care, now, looks.careHours).forEach(line => add("fun", line));
    if (state.nap && now < state.nap.until) add("fun", `**Napping** until ${chatTime(state.nap.until)}`);
    fxLines(state, now).forEach(line => add("fun", line));
    const toys = describeToys(state, now);
    if (toys) add("fun", `**Toys** ${toys}`);
    if (state.toyMeter) add("fun", `**Tease meter** ${teasePercent(state)}% ${bar(Math.ceil(teasePercent(state) / 20), 5)}`);
    if (state.conduct) add("fun", `**Strikes** ${state.conduct.strikes} (conduct)`);
    if (state.sass) add("fun", `**Sass jar** ${sassBar(drainSass(state.sass, now))}`);
    if (state.tax) add("fun", `**Tax** ${formatDuration(state.tax.ms)} per rude strike${state.tax.capMs ? `, up to ${formatDuration(state.tax.capMs)} a day` : ""}`);
    if (state.curse) add("fun", `**Curse** ${formatDuration(Math.max(0, state.curse.until - now))} left`);
    if (state.wager) add("fun", `**Dare** report !dared within ${formatDuration(Math.max(0, state.wager.endsAt - now))}`);
    if (state.clearWords) add("rules", `**Clear words** ${clearLeft(state, now)} of ${state.clearWords.perHour} left this hour (~word)`);
    if (state.collar) add("collar", collarSummary(state));
    if (state.collar && state.collarStart && state.collarUntil && state.collarUntil > state.collarStart) {
        const share = Math.min(1, Math.max(0, now - state.collarStart) / (state.collarUntil - state.collarStart));
        add("collar", `**Collar time** ${meter(Math.round(100 * share))}`);
    }
    const days = daysWorn(state);
    if (days) add("collar", `**In this collar** ${plural(days, "day")} in all`);
    const safeword = `**Safeword** ${safewordWorks(state) ? "on" : "off"}`;
    // your own heading goes under the first line, which stays as other plugins read it
    const heading = [petIn(state, looks), cleanTitle(looks.title)].filter(Boolean).join(" · ");
    if (style === "short") return [flat[0], ...heading ? [`**${heading}**`] : [], ...flat.slice(1), safeword].join("\n");
    return [
        head,
        ...heading ? [`### ${heading}`] : [],
        ...section(ICON.worn, "Worn", groups.worn),
        ...section(ICON.rules, "Rules", groups.rules),
        ...section(ICON.time, "Time", groups.time),
        ...section(ICON.fun, "Fun", groups.fun),
        ...section(ICON.collar, "Collar", groups.collar),
        small([safeword, ...statusExtras(state, now, shareMood)].join(" · "))
    ].join("\n");
}

const teasePercent = (state: GagState) => Math.min(100, Math.round(100 * (state.toyMeter?.fill ?? 0) / METER_FULL));

/** Your toys as your own screen shows them: your own toys by name, and the line a click wants. */
function toyBadge(state: GagState, now: number): string {
    const running = describeToys(state, now, true);
    const click = state.click && now < state.click.until ? `Click! Send: ${state.clickLine?.text ?? CLICK_LINE}` : "";
    const streak = state.clickStreak?.now;
    return [
        running ? `Toys: ${running}` : "",
        click,
        state.toyMeter ? `Tease meter ${teasePercent(state)}%` : "",
        streak ? `Click streak ${streak}` : ""
    ].filter(Boolean).join("\n");
}

/** whole days you've worn the collar you have on, in all */
const daysWorn = (state: GagState) => Math.floor((state.collarDays?.[state.collar ?? ""]?.ms ?? 0) / DAY);

/** which kinds of rules are being kept: kinds only, never anybody's words */
function keptKinds(state: GagState, now: number): string[] {
    const rules = effectiveRules(state, state.lock?.rules ?? NO_RULES, now);
    return [
        rules.forbidden.length && "forbidden words", rules.opening && "a required opening", rules.ending && "a required ending",
        rules.title && "a required title", rules.slowSeconds && "slow mode", rules.wordLimit && "a word limit",
        rules.protocol?.length && "protocol rules", state.bedtime && "bedtime", state.weekend?.length && "a weekend outfit"
    ].filter((kind): kind is string => typeof kind === "string");
}

/** A tidy card of your collar and what's on you. Only names the plugin has itself: none of anybody's words. */
export function ownershipCard(state: GagState, now: number, looks: Looks = {}): string {
    if (!state.collar) return "No collar is on.";
    const on = effectiveRestraints(state, now);
    const gear = (Object.keys(RESTRAINT_NAMES) as Restraint[]).filter(k => on[k]).map(k => RESTRAINT_NAMES[k]);
    const kept = keptKinds(state, now);
    const since = state.collarDays?.[state.collar]?.since ?? state.collarStart;
    return [
        withPet("**⛓ Ownership card**", state, looks),
        ...bullets([
            collarSummary(state),
            since ? `**Since** <t:${Math.round(since / 1000)}:D>${daysWorn(state) ? ` · ${plural(daysWorn(state), "day")} in this collar` : ""}` : "",
            gear.length ? `**Wearing** ${gear.join(", ")}` : "",
            kept.length ? `**Rules** ${kept.join(", ")}` : "",
            state.ringsFilled ? `**Obedience rings** ${state.ringsFilled} filled` : ""
        ])
    ].join("\n");
}

/** Your collar, your badges and, when you share them, your test scores, on one card. */
export function profileSummary(state: GagState, now: number, tests: TestResult[] = [], looks: Looks = {}): string {
    const days = streakDays(state, now);
    const badges = badgesOf(state, now);
    return [
        withPet("**Profile**", state, looks),
        ...section(ICON.collar, "Collar", state.collar ? [collarSummary(state), daysWorn(state) ? `${plural(daysWorn(state), "day")} in this collar` : ""] : ["No collar is on."]),
        ...section(ICON.badge, "Badges", [days ? `${plural(days, "day")} without a strike` : "", ...badges.length ? [badges.join(", ")] : ["None yet."]]),
        ...section("📔", "Stickers", stickerLine(state) ? [stickerLine(state)] : []),
        ...section("🎉", "Anniversary", anniversaryLine(state) ? [anniversaryLine(state)] : []),
        ...section("🛏️", "Pet bed", bedLine(state) ? [bedLine(state)] : []),
        ...section("🧪", "Test scores", tests.map(test => `**${test.name}** ${test.scores.slice(0, 6).map(s => `${s.percent}% ${s.label}`).join(", ")}`))
    ].join("\n");
}

/** what the collar's two sides come to, from your settings */
export interface ContractTerms { may?: string[]; holderOnly?: boolean; report?: boolean; maxDays?: number; pingPull?: boolean; takeBacks?: boolean; }

/** The collar as an agreement: their side, yours, and how it ends. Kinds and switches only. */
export function contractCard(state: GagState, now: number, terms: ContractTerms = {}, looks: Looks = {}): string {
    if (!state.collar) return "No collar is on.";
    const kept = keptKinds(state, now);
    const steelStays = state.collarLevel === "steel" && state.proofSteel !== false;
    return [
        withPet("**Collar contract**", state, looks),
        ...section(ICON.collar, "Their side", [
            collarSummary(state),
            `May: ${terms.may?.length ? terms.may.join(", ") : "nothing yet"}`,
            `Rules they keep: ${kept.length ? kept.join(", ") : "none"}`
        ]),
        ...section(ICON.worn, "Your side", [
            `Safeword: ${safewordWorks(state) ? "on" : "off"}`,
            terms.holderOnly || state.collarLevel === "steel" ? "only the holder loosens or unlocks" : "any keyholder with Release may loosen",
            terms.report ? "a daily report goes to them" : "no daily report",
            terms.maxDays ? `${plural(terms.maxDays, "day")} at most` : "",
            terms.pingPull ? "their ping pulls you to them" : "no pull on ping",
            terms.takeBacks ? "you may delete your messages" : "no take-backs"
        ]),
        ...section("🚪", "How it ends", [
            state.collarUntil ? `it falls off ${chatTime(state.collarUntil)}` : "",
            "they take it off with `!collar off`",
            "removing them as keyholder takes it off",
            steelStays ? "your safeword leaves a steel collar on" : safewordWorks(state) ? "your safeword takes it off" : ""
        ])
    ].join("\n");
}

const SPEECH_GEAR = ["voice", "sealed", "corset", "meek", "blankface", "choker", "bark", "hush", "silenced", "mayi", "spoken", "phrasebook", "review", "nopings", "shrink",
    "petspeak", "waxseal", "blindtype", "heavycuffs", "cooldown", "bell", "letterban", "vocabulary", "notyping", "muffled", "ptt", "talkbudget", "strikemuffle",
    "thinkfirst", "noretype", "muzzledmic", "mitts", "cuffs", "answerpull"];
const MOVE_GEAR = ["spreader", "chastity", "shackles", "callban", "stayput", "slowwalk", "heldbottom", "cursor", "isolation", "straitjacket", "armbinder"];
const SENSE_GEAR = ["deafen", "blindfold", "earmuffs", "blinkers", "hood", "blinders", "lights", "shortsight", "eyesdown", "hobble", "latehearing", "nocamera",
    "soundonly", "faceless", "narrow", "covered", "peephole", "nameshuffle", "quietworld", "spotlight", "nosearch"];

/**
 * Everything that limits you right now, in groups: speech, movement, senses and time. Counts and kinds only, in a quote
 * each, because what a keyholder wrote is not repeated.
 */
export function rulesCard(state: GagState, now: number, base: Rules = NO_RULES, looks: Looks = {}): string {
    const { lock } = state;
    const rules = effectiveRules(state, lock?.rules ?? base, now);
    const on = effectiveRestraints(state, now);
    const named = (list: string[]) => (list as Restraint[]).filter(k => on[k]).map(k => RESTRAINT_NAMES[k] ?? k);
    const known = new Set([...SPEECH_GEAR, ...MOVE_GEAR, ...SENSE_GEAR]);
    const other = (Object.keys(RESTRAINT_NAMES) as Restraint[]).filter(k => on[k] && !known.has(k)).map(k => RESTRAINT_NAMES[k]);
    const pin = pinnedTo(state, now);
    const corner = cornered(state, now);
    const speech = [
        rules.forbidden.length ? plural(rules.forbidden.length, "forbidden word") : "",
        rules.opening ? "a required opening" : "",
        rules.ending ? "a required ending" : "",
        rules.title ? "a required title" : "",
        state.swaps?.length ? plural(state.swaps.length, "word swap") : "",
        rules.slowSeconds ? `a message every ${rules.slowSeconds}s at most` : "",
        rules.wordLimit ? `${plural(rules.wordLimit, "word")} at most` : "",
        rules.protocol?.length ? plural(rules.protocol.length, "protocol rule") : "",
        rules.ration ? `${Math.max(0, rules.ration - sentLastHour(state, now)) + (state.granted ?? 0)} of ${rules.ration} messages left this hour` : "",
        rules.letters ? `${rules.letters} letters an hour` : "",
        ...named(SPEECH_GEAR)
    ];
    const movement = [...named(MOVE_GEAR), pin ? `${pin.pin === "kennel" ? "Kennel" : "Leash"} <#${pin.channelId}>` : "", corner ? `In the corner until ${chatTime(corner)}` : ""];
    const time = [
        lock ? `Locked${lock.remainingMs !== null && !timeUntold(lock) ? `, ends ${chatTime(now + lock.remainingMs)}` : ""}; hard release ${chatTime(lock.hardReleaseAt)}` : "",
        state.collar && state.collarUntil ? `Collar comes off ${chatTime(state.collarUntil)}` : "",
        state.keyCurfew && now < state.keyCurfew.until ? "Curfew hours" : "",
        state.bedtime ? `Bedtime ${state.bedtime}` : ""
    ];
    const lines = [
        ...section("🗣️", "Speech", quote(speech.filter(Boolean))).map(unquoted),
        ...section("🚶", "Movement", quote(movement.filter(Boolean))).map(unquoted),
        ...section("👁️", "Senses", quote(named(SENSE_GEAR))).map(unquoted),
        ...section(ICON.time, "Time", quote(time.filter(Boolean))).map(unquoted),
        ...section("📍", "Only sometimes", quote((state.condRules ?? []).map(condLine))).map(unquoted),
        ...section(ICON.worn, "Other", quote(other)).map(unquoted)
    ];
    return [
        withPet("**Rules** · what limits you right now", state, looks),
        ...lines.length ? lines : ["Nothing limits you right now."],
        small("Counts and kinds only. What a keyholder wrote isn't repeated, and their rules end with the lock or collar they came with.")
    ].join("\n");
}

/** group() puts a bullet before each line; here a line is already a quote, so the bullet goes */
const unquoted = (line: string) => line.startsWith("- > ") ? line.slice(2) : line;

/** One line saying who holds a collar, how it looks and when it comes off. Their own plugin reads it too. */
export function collarSummary(state: GagState): string {
    const look = [state.collarLevel ?? "leather", state.collarStyle, state.collarColour ?? state.ownColour, state.collarTight && `tight ${state.collarTight}`]
        .filter(Boolean).join(", ");
    const owners = [state.collar, state.collarCo, state.collarCo2].filter(Boolean).map(o => `<@${o}>`).join(" and ");
    return `**Collar** held by ${owners} (${look})${state.collarUntil ? ` · off ${chatTime(state.collarUntil)}` : ""}`;
}

/** What a wearer's message says about a collar you hold: how it looks now, that it's gone, or nothing. */
export function readCollar(content: string, me: string): HeldCollar | "off" | null {
    // a safeword-proof steel collar says it stayed
    if (/^Collar off\.|\[(?:Voicebox|GagSpeak)\] I used my safeword\.(?! My steel collar stays)/.test(content)) return "off";
    const line = /\*\*Collar\*\* held by <@!?(\d+)>(?: and <@!?(\d+)>)? \(([^)]*)\)(?: · off <t:(\d+):R>)?/.exec(content);
    if (!line) return /^\*\*(?:Strict|Helpless) lock|^\*\*(?:Not gagged|Gagged)\*\*/.test(content) ? "off" : null;
    if (line[1] !== me && line[2] !== me) return "off";
    const look = line[3].split(", ");
    return {
        level: look.includes("steel") ? "steel" : look.includes("custom") ? "custom" : "leather",
        style: COLLAR_STYLES.find(style => look.includes(style)),
        colour: look.find(part => /^#[0-9a-f]{6}$/.test(part)),
        tight: Number(look.find(part => /^tight [1-3]$/.test(part))?.slice(6)) || undefined,
        until: Number(line[4] ?? 0) * 1000
    };
}

/** items named on the badge before it just counts the rest */
const BADGE_ITEMS = 5;

/** The floating badge on your own screen: the time, what is worn and the strikes. Empty when nothing is. */
export function badgeText(state: GagState, now: number, collar = true): string {
    const { lock } = state;
    const on = effectiveRestraints(state, now);
    const gear = (Object.keys(RESTRAINT_NAMES) as Restraint[]).filter(k => on[k]).map(k => RESTRAINT_NAMES[k]);
    const gagged = state.soft.some(g => !g.expiresAt || g.expiresAt > now);
    const more = gear.length > BADGE_ITEMS ? ` +${gear.length - BADGE_ITEMS}` : "";
    return [
        lock ? `🔒 ${lock.level === "helpless" ? "Helpless" : "Strict"} lock ${describeEnd(lock, now, false)}` : gagged ? "Gagged" : "",
        gear.length ? `${gear.slice(0, BADGE_ITEMS).join(", ")}${more}` : "",
        collar && state.collar ? `⛓ Collared${state.collarUntil ? `, off in ${formatLong(state.collarUntil - now)}` : ""}` : "",
        lock?.strikes ? `Strikes ${lock.strikes}` : "",
        attention(state, now),
        budgetMeter(state, now),
        toyBadge(state, now),
        state.penance ? `Lines owed ${state.penance.left}` : "",
        state.counting ? `Counting: next ${state.counting.next} of ${state.counting.to}` : ""
    ].filter(Boolean).join("\n");
}

/** the attention bar, in five blocks */
function attention(state: GagState, now: number): string {
    const level = meterLevel(state, now);
    if (level === undefined) return "";
    const full = Math.ceil(level / 20);
    return `Attention ${"▮".repeat(full)}${"▯".repeat(5 - full)} ${level}%`;
}

/** What the day's allowance and the talk budget have left. */
function budgetMeter(state: GagState, now: number): string {
    const allowed = allowanceNow(state, now);
    const used = usedToday(state, now);
    const minutes = (ms: number) => Math.floor(ms / MINUTE);
    return [
        allowed?.messages !== undefined ? `Messages ${used.messages}/${allowed.messages}` : "",
        allowed?.voiceMin !== undefined ? `Voice ${minutes(used.voiceMs)}/${allowed.voiceMin}m` : "",
        allowed?.screenMin !== undefined ? `Screen ${minutes(used.screenMs)}/${allowed.screenMin}m` : "",
        effectiveRestraints(state, now).talkbudget ? `Talk ${formatDuration(talkLeft(state, now))} left` : ""
    ].filter(Boolean).join(" · ");
}

export function logCard(state: GagState): string {
    const events = state.log.events.slice(0, 8).map(e => `<t:${Math.round(e.at / 1000)}:t> ${e.text}`);
    return ["**Recent**", ...bullets(events.length ? events : ["Nothing yet."])].join("\n");
}

/** Each button is a reaction and the command it stands for. Discord allows twenty on a message. */
export const BOARD: [emoji: string, command: string][] = [
    ["🤐", "!restrain silenced"], ["🙈", "!restrain blindfold"], ["👂", "!restrain earmuffs"], ["🧤", "!restrain mitts"],
    ["⛓️", "!restrain cuffs"], ["👁️", "!restrain blinkers"], ["🎭", "!restrain hood"], ["🧥", "!restrain straitjacket"],
    ["💪", "!restrain armbinder"], ["🔇", "!restrain voice"], ["📵", "!restrain callban"], ["🌑", "!restrain lights"],
    ["🐕", "!restrain bark"], ["🙋", "!restrain mayi"], ["📖", "!restrain phrasebook"], ["⬆️", "!tighten"],
    ["⬇️", "!loosen"], ["❓", "!status"]
];

export const BOARD_TITLE = "**Voicebox board**";

/** The whole log as plain text, for saving to a file. */
export function logText(state: GagState): string {
    const at = (time: number) => new Date(time).toISOString().replace("T", " ").slice(0, 16);
    const { log } = state;
    return [
        "Voicebox log (times in UTC)",
        `Messages gagged: ${log.messages}. Penalties: ${log.penalties}. Time gagged: ${formatDuration(log.gaggedMs)}.`,
        "",
        "Locks",
        ...log.history.map(h => `${at(h.at)}  ${h.level} ${h.padlock} lock, ${formatDuration(h.durationMs)}, ended by ${h.endedBy}`),
        "",
        "Events",
        ...log.events.map(e => `${at(e.at)}  ${e.text}`)
    ].join("\n");
}

export function boardText(state: GagState, now: number): string {
    const on = effectiveRestraints(state, now);
    const rows = BOARD.map(([emoji, command]) => {
        const key = command.split(" ")[1] as Restraint | undefined;
        if (!key) return `${emoji} ${command.slice(1)}`;
        return `${emoji} ${RESTRAINT_NAMES[key]} ${on[key] ? "**on**" : "off"}`;
    });
    const running = allEffects(state, now).length;
    return `${BOARD_TITLE} · react to switch\n${rows.join("\n")}${running ? `\n-# ${plural(running, "temporary effect")} running` : ""}`;
}
