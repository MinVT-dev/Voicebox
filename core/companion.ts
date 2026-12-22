/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Round 17's companions to a collar: care meters, tricks, a pet passport, naps and statues, what you wear today,
// stickers, two little games, "what have I set?", the ID badge and the sounds and borders that go with it. Pure.
// Cards name kinds and counts only: what a keyholder wrote is never said back.

import { dropTimed } from "./binding";
import { isCaptured, petStage } from "./extras";
import { meter, plural, section, small } from "./format";
import { addEvent, timeUntold } from "./lock";
import { logoSvg, SHACKLE, SHACKLE_OPEN, WAVE } from "./logo";
import { formatDuration } from "./text";
import { DAY, Effect, GagState, HOUR, PetType, Restraint, RESTRAINT_NAMES, Restraints } from "./types";

const at = (ms: number, flag = "R") => `<t:${Math.round(ms / 1000)}:${flag}>`;

// ---- care meters ----

export const CARE = ["food", "water", "play"] as const;
export type CareKind = typeof CARE[number];
export type Care = Record<CareKind, number> & { at: number; by: string; };

/** how fast each empties, next to food */
const DRAIN: Record<CareKind, number> = { food: 1, water: 0.5, play: 1.5 };
const TOP_UP = 40;
const LOW = 25;
const NEEDS: Record<CareKind, string> = { food: "*tummy rumbles*", water: "*pants, so thirsty*", play: "*whines for attention*" };

export const newCare = (by: string, now: number): Care => ({ food: 100, water: 100, play: 100, at: now, by });

/** 0 to 100 each; hours is how long a full food bar lasts */
export function careLevels(care: Care, now: number, hours = 8): Record<CareKind, number> {
    const gone = Math.max(0, now - care.at);
    return Object.fromEntries(CARE.map(kind => [kind, Math.max(0, Math.round(care[kind] - 100 * gone / (Math.max(0.1, hours) * DRAIN[kind] * HOUR)))])) as Record<CareKind, number>;
}

export function topUp(care: Care, kind: CareKind, now: number, hours?: number): Care {
    const levels = careLevels(care, now, hours);
    return { ...care, ...levels, [kind]: Math.min(100, levels[kind] + TOP_UP), at: now };
}

/** what ends your message while something runs low: the emptiest one */
export function careTail(care: Care | undefined, now: number, hours?: number): string {
    if (!care) return "";
    const levels = careLevels(care, now, hours);
    const lowest = [...CARE].sort((a, b) => levels[a] - levels[b])[0];
    return levels[lowest] < LOW ? NEEDS[lowest] : "";
}

export function careLines(care: Care, now: number, hours?: number): string[] {
    const levels = careLevels(care, now, hours);
    return CARE.map(kind => `**${kind[0].toUpperCase()}${kind.slice(1)}** ${meter(levels[kind])}`);
}

// ---- tricks ----

export const TRICKS = ["sit", "paw", "speak", "beg", "roll", "stay"] as const;
export type Trick = typeof TRICKS[number];
export const MASTERY = 5;

export const learn = (state: GagState, trick: string): GagState =>
    ({ ...state, tricks: { ...state.tricks, [trick]: (state.tricks?.[trick] ?? 0) + 1 } });
export const mastered = (state: GagState): string[] => TRICKS.filter(trick => (state.tricks?.[trick] ?? 0) >= MASTERY);
export const trickLines = (state: GagState): string[] => TRICKS.filter(trick => state.tricks?.[trick])
    .map(trick => `${trick} ${state.tricks![trick] >= MASTERY ? "★ mastered" : `${state.tricks![trick]} of ${MASTERY}`}`);

/** your pet passport: kind, name, tricks and favourite treat */
export function passportCard(state: GagState, petName: string, treat: string): string {
    return [
        `**Pet passport**${petName ? ` · ${petName}` : ""}`,
        ...section("🐾", "Pet", [state.petType ? `A ${state.petType}` : "No pet type yet", petStage(state) ? `Stage: ${petStage(state)}` : "",
            treat ? `Favourite treat: ${treat}` : ""]),
        ...section("🎓", "Tricks", trickLines(state).length ? trickLines(state) : ["None learned yet."])
    ].join("\n");
}

// ---- naming day ----

const PICKS = ["1️⃣", "2️⃣", "3️⃣"];

/** the state after your reaction picked a name, or null when that reaction picks nothing */
export function pickName(state: GagState, emoji: string, now: number): GagState | null {
    // the variation selector is not always sent
    const plain = (text: string) => text.replace(/️/g, "");
    const name = state.naming?.names[PICKS.findIndex(pick => plain(pick) === plain(emoji))];
    return name ? addEvent({ ...state, petName: name, naming: undefined }, "Picked a name on naming day.", now) : null;
}

// ---- naps and statues ----

const DROWSY = ["*yawns* zzz…", "…so sleepy…", "*curls up* zz…"];
export const napTail = (state: GagState, now: number): string =>
    state.nap && now < state.nap.until ? DROWSY[Math.floor(now / 1000) % DROWSY.length] : "";

/** the museum plaque beside a statue: when, how long, and the pieces by name */
export function plaqueCard(state: GagState, now: number, worn: Restraints, petName: string): string {
    const { statue } = state;
    if (!statue || now >= statue.until) return "Nothing is on display.";
    const gear = (Object.keys(RESTRAINT_NAMES) as Restraint[]).filter(key => worn[key]).map(key => RESTRAINT_NAMES[key]);
    return [
        `🏛️ **Exhibit**${petName ? ` · ${petName}` : ""}`,
        `> A study in stillness, on display since ${at(statue.since, "t")}, until ${at(statue.until)}.`,
        gear.length ? `> Medium: ${gear.join(", ")}.` : "",
        small("Please do not feed the exhibit.")
    ].filter(Boolean).join("\n");
}

// ---- what you're wearing today ----

const OUTFITS_KEPT = 14;

/** your own words, with nothing that pings or reads as markup */
export const plainLine = (text: string): string => text.replace(/[<>@#*_~`|\\]/g, "").replace(/\s+/g, " ").trim().slice(0, 200);

export function addOutfit(state: GagState, text: string, now: number): GagState {
    const clean = plainLine(text);
    return clean ? { ...state, ootd: [...state.ootd ?? [], { at: now, text: clean }].slice(-OUTFITS_KEPT) } : state;
}

export function outfitCard(state: GagState): string {
    const list = [...state.ootd ?? []].reverse().slice(0, 5);
    return list.length ? ["**Outfit of the day**", ...list.map(entry => `- ${at(entry.at, "d")} ${entry.text}`)].join("\n") : "No outfit logged yet.";
}

// ---- stickers ----

const STICKERS = ["🌟", "🍓", "🐾", "🎀", "🌸", "🍪", "🌈", "💎"];
const STICKERS_KEPT = 60;

/** A day that ended without a strike earns a sticker. The same state comes back until the day turns. */
export function tickStickers(state: GagState, now: number): GagState {
    const today = new Date(now).toDateString();
    const { stickerDay } = state;
    if (stickerDay === today) return state;
    const struck = state.strikeAt !== undefined && new Date(state.strikeAt).toDateString() === stickerDay;
    const earned = stickerDay && !struck ? [{ day: stickerDay, icon: STICKERS[(state.stickers?.length ?? 0) % STICKERS.length] }] : [];
    return { ...state, stickerDay: today, ...earned.length ? { stickers: [...state.stickers ?? [], ...earned].slice(-STICKERS_KEPT) } : {} };
}

export const stickerLine = (state: GagState): string => state.stickers?.length
    ? `${state.stickers.slice(-14).map(sticker => sticker.icon).join("")} · ${plural(state.stickers.length, "good day")}` : "";

// ---- tidying ----

/** the pieces a statue pose put on: they end when it does */
export const isPose = (statue: { until: number; }) => (e: Effect): boolean =>
    e.type === "restraint" && e.until === statue.until && (e.restraint === "silenced" || e.restraint === "stayput");

/**
 * Drops what is over: a nap or pose that has ended, a game whose lock is gone, and anything set by somebody who
 * is no longer a keyholder. The same state comes back when there is nothing to drop.
 */
export function tidyCompanions(state: GagState, keyholders: string[], now: number): GagState {
    const gone = (setup: { by: string; } | undefined) => !!setup && !keyholders.includes(setup.by);
    const over = (setup: { by: string; until: number; } | undefined) => !!setup && (now >= setup.until || gone(setup));
    const { nap, statue, care, naming, hilo, guess, lock, capture } = state;
    const next: Partial<GagState> = {};
    if (over(capture)) next.capture = undefined;
    if (over(nap)) next.nap = undefined;
    if (over(statue)) next.statue = undefined;
    if (gone(care)) next.care = undefined;
    if (gone(state.clearWords)) next.clearWords = undefined;
    if (gone(naming)) next.naming = undefined;
    if (hilo && (!lock || gone(hilo))) next.hilo = undefined;
    if (guess && (!lock || gone(guess))) {
        next.guess = undefined;
        // the timer goes back to how it was
        if (lock) next.lock = { ...lock, hiddenTimer: guess.wasHidden };
    }
    if (!Object.keys(next).length) return state;
    // a pose whose setter has left goes with its pieces; one that ran out has none left to take off
    let base = statue && gone(statue) ? dropTimed(state, isPose(statue)) : state;
    if (capture && gone(capture)) base = dropTimed(base, isCaptured(capture));
    return { ...base, ...next };
}

// ---- higher or lower, and the blind guess ----

export const die = (rng: () => number): number => 1 + Math.floor(rng() * 6);
export const hiloResult = (shown: number, roll: number, said: "higher" | "lower"): "win" | "lose" | "tie" =>
    roll === shown ? "tie" : (roll > shown) === (said === "higher") ? "win" : "lose";

/** how much of the prize a guess at the time left earns: all within 5%, half within 20% */
export function guessShare(guessMs: number, leftMs: number): 0 | 0.5 | 1 {
    const off = Math.abs(guessMs - leftMs) / Math.max(60_000, leftMs);
    return off <= 0.05 ? 1 : off <= 0.2 ? 0.5 : 0;
}

// ---- what have I set? ----

const SET_LABELS: Record<string, string> = {
    riddle: "a riddle", hilo: "a higher-or-lower game", guess: "a blind guess", naming: "a naming day", care: "care meters",
    nap: "a nap", statue: "a statue pose", queued: "waiting commands", handover: "a handover note", call: "a call to answer",
    orders: "pinned orders", vows: "a vow", collar: "their collar", meter: "an attention bar", sass: "a sass jar", tax: "a rude tax",
    conduct: "a strike ladder", curse: "a curse", race: "a race", wager: "a dare", toyMeter: "a tease meter",
    clickLine: "a click line", customToys: "toys of their own", toys: "running toys", mystery: "a mystery rule", box: "a box",
    keyCurfew: "a curfew", renewal: "a renewal offer", obedience: "an obedience ring", capture: "a capture"
};

/** the kinds of things this keyholder has going on you, never any of the words */
export function setByMe(state: GagState, id: string): string[] {
    const mine = (value: unknown): boolean => !!value && typeof value === "object" && (value as { by?: unknown; }).by === id;
    return Object.entries(state).flatMap(([key, value]) => {
        const label = SET_LABELS[key] ?? key;
        if (key === "collar") return value === id ? [label] : [];
        if (key === "vows") return (value as Record<string, string> | undefined)?.[id] ? [label] : [];
        if (Array.isArray(value)) {
            const count = value.filter(mine).length;
            return count ? [`${label} (${count})`] : [];
        }
        return mine(value) ? [label] : [];
    });
}

export const mineCard = (state: GagState, id: string): string => {
    const list = setByMe(state, id);
    return list.length ? ["**What you've set**", ...list.map(item => `- ${item}`), small("Kinds only. Words aren't repeated.")].join("\n") : "You have nothing set on them right now.";
};

// ---- the ID badge ----

export interface Badge { name: string; holder: string; stage?: string; pet?: PetType;days: number; gear: string[]; lock?: number | "hidden" | "open"; }

const lockLine = (lock: Badge["lock"]) => lock === undefined ? "Not locked"
    : lock === "hidden" ? "Locked, time hidden" : lock === "open" ? "Locked until released" : `Locked, ${formatDuration(lock)} left`;

/** what your badge says about you right now */
export function badgeOf(state: GagState, now: number, name: string, holder: string, worn: Restraints): Badge {
    const { lock, collar } = state;
    return {
        name, holder, pet: state.petType, stage: petStage(state),
        days: Math.floor((state.collarDays?.[collar ?? ""]?.ms ?? 0) / DAY),
        gear: (Object.keys(RESTRAINT_NAMES) as Restraint[]).filter(key => worn[key]).map(key => RESTRAINT_NAMES[key]),
        lock: !lock ? undefined : lock.remainingMs === null ? "open" : timeUntold(lock) ? "hidden" : lock.remainingMs
    };
}

const xml = (text: string) => text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

/** fine crossing lines, like those on a bank card, that are hard to copy by hand */
const GUILLOCHE = Array.from({ length: 9 }, (_, i) =>
    `<path d="M -10 ${70 + i * 15} C 60 ${30 + i * 19} 120 ${120 + i * 8} 190 ${74 + i * 14} S 310 ${40 + i * 17} 370 ${84 + i * 13}"/>`).join("");

/** your status drawn as an ID badge, as a picture address */
export function badgeImage(badge: Badge): string {
    const line = (x: number, y: number, text: string, size = 14, fill = "#f1eefb", weight = 400) =>
        `<text x="${x}" y="${y}" font-family="sans-serif" font-size="${size}" font-weight="${weight}" fill="${fill}">${xml(text)}</text>`;
    /** a small heading with what it says under it */
    const field = (x: number, y: number, title: string, text: string, most: number) =>
        `<text x="${x}" y="${y}" font-family="sans-serif" font-size="9" font-weight="700" letter-spacing="1.2" fill="#a898d8">${title}</text>${line(x, y + 16, text.length > most ? `${text.slice(0, most - 1)}…` : text)}`;
    const shut = badge.lock !== undefined;
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="220" viewBox="0 0 360 220"><defs>'
        + '<linearGradient id="card" x1="0" y1="0" x2="0.8" y2="1"><stop offset="0" stop-color="#33274f"/><stop offset="0.55" stop-color="#1f1830"/><stop offset="1" stop-color="#130f1e"/></linearGradient>'
        + '<linearGradient id="foil" x1="0" x2="1"><stop offset="0" stop-color="#ff8ad1"/><stop offset="0.25" stop-color="#ffd977"/><stop offset="0.5" stop-color="#7ff0d0"/><stop offset="0.75" stop-color="#7fb4ff"/><stop offset="1" stop-color="#c58bff"/></linearGradient>'
        + '<linearGradient id="head" x1="0" x2="1"><stop offset="0" stop-color="#8a4bf0"/><stop offset="1" stop-color="#5a2bbb"/></linearGradient><clipPath id="round"><rect width="360" height="220" rx="16"/></clipPath></defs>'
        + '<g clip-path="url(#round)"><rect width="360" height="220" fill="url(#card)"/>'
        + `<g fill="none" stroke="#b79bff" stroke-width="0.7" opacity="0.2">${GUILLOCHE}</g>`
        + '<rect width="360" height="44" fill="url(#head)"/><rect y="44" width="360" height="3" fill="url(#foil)"/><rect width="360" height="1.5" fill="#fff" opacity="0.35"/>'
        // the slot a lanyard goes through
        + '<rect x="292" y="17" width="46" height="10" rx="5" fill="#0c0914"/><path d="M 297 27.5 H 333" stroke="#fff" stroke-width="1" opacity="0.4"/>'
        + logoSvg(34, false).replace("<svg ", '<svg x="16" y="5" ') + line(56, 29, "VOICEBOX ID", 15, "#fff", 700)
        + line(20, 82, badge.name.length > 22 ? `${badge.name.slice(0, 21)}…` : badge.name, 25, "#fff", 700)
        + line(20, 103, badge.holder ? `Held by ${badge.holder.slice(0, 32)}` : "No collar", 14, "#cdbcff")
        + (badge.pet ? field(20, 125, "TYPE", `${badge.pet}${badge.stage ? ` (${badge.stage})` : ""}`, 20) : "")
        + (badge.holder ? field(badge.pet ? 176 : 20, 125, "COLLAR", `${plural(badge.days, "day")} in this collar`, 26) : "")
        + field(20, 161, "WEARING", badge.gear.length ? badge.gear.slice(0, 4).join(", ") : "Nothing", 34)
        // a foil seal, with the wave in it
        + '<circle cx="320" cy="168" r="20" fill="url(#foil)" opacity="0.9"/><circle cx="320" cy="168" r="20" fill="none" stroke="#fff" stroke-width="1" opacity="0.6"/><circle cx="320" cy="168" r="16.5" fill="none" stroke="#1f1830" stroke-width="0.8" stroke-dasharray="1.5 1.5" opacity="0.6"/>'
        + `<g transform="translate(305.6 150.6) scale(1.2)"><path d="${WAVE}" fill="#1f1830" opacity="0.75"/></g>`
        + `<rect y="194" width="360" height="26" fill="#000" opacity="0.32"/><g transform="translate(20 199) scale(0.7)" color="${shut ? "#ffcf5c" : "#9a93b3"}"><path d="${shut ? SHACKLE : SHACKLE_OPEN}" fill="none" stroke="currentColor" stroke-width="2.6"/><rect x="4" y="9.5" width="16" height="11.5" rx="2.6" fill="currentColor"/></g>`
        + line(42, 211.5, lockLine(badge.lock), 13, shut ? "#ffe3a1" : "#b3acca", 600)
        + '</g><rect x="0.75" y="0.75" width="358.5" height="218.5" rx="15.5" fill="none" stroke="#fff" stroke-width="1.5" opacity="0.16"/></svg>';
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// ---- sounds and borders ----

/** a keyholder's own jingle, as the notes it plays */
export const JINGLES: Record<string, number[]> = {
    up: [523, 659, 784], down: [784, 659, 523], trill: [880, 988, 880, 988], knock: [196, 196], doorbell: [659, 523], purr: [110, 123, 110, 123]
};

/** the noise typing makes in what you wear, or nothing */
export function typingSound(on: Restraints, collared: boolean): "link" | "buckle" | "thud" | "tinkle" | null {
    if (on.cuffs || on.heavycuffs || on.shackles) return "link";
    if (on.straitjacket || on.armbinder) return "buckle";
    if (on.mitts) return "thud";
    return collared && on.bell ? "tinkle" : null;
}

export const BORDERS: Record<string, string> = {
    bars: "border-inline: 14px solid transparent; background: repeating-linear-gradient(180deg, #5a5f6a 0 10px, #2b2e35 10px 14px) left / 14px 100% no-repeat, repeating-linear-gradient(180deg, #5a5f6a 0 10px, #2b2e35 10px 14px) right / 14px 100% no-repeat;",
    lace: "background: radial-gradient(circle at 8px 8px, #ffd1e8 5px, transparent 6px) top / 16px 10px repeat-x, radial-gradient(circle at 8px 2px, #ffd1e8 5px, transparent 6px) bottom / 16px 10px repeat-x;",
    neon: "box-shadow: inset 0 0 0 2px #ff4fd8, inset 0 0 22px #ff4fd8, inset 0 0 44px rgb(80 200 255 / 45%);"
};

export const borderCss = (kind: string): string =>
    Object.hasOwn(BORDERS, kind) ? `html::before { content: ""; position: fixed; inset: 0; z-index: 995; pointer-events: none; ${BORDERS[kind]} }` : "";
