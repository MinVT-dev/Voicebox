/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The link between two people who both run the plugin: how a wearer's plugin tells a keyholder's plugin what is
// worn, so it can be drawn on their avatar even when nothing was said in chat. Pure: what goes over the wire, what
// is made of it, and how often. Nothing here sends anything.
//
// A message on the wire is a "frame": one small dot for people without the plugin, and the real content in
// invisible letters after it. Whatever arrives is checked letter by letter before anything is read from it.

import { effectiveRestraints } from "./events";
import { stripesOf } from "./flags";
import { timeUntold } from "./lock";
import {
    ACCESSORIES, Accessory, COLLAR_LEVELS, COLLAR_STYLES, CollarLevel, CollarStyle, emptyState, Fit, GagState, GEAR_PIECES, GearPiece, HOUR, MATERIALS, MINUTE,
    noRestraints, Restraint, TAG_FONTS
} from "./types";
import { cleanVersion, versionNote } from "./update";

export const PROTOCOL = 1;
export type ShareLevel = "off" | "collar" | "everything";

// ---- what is shown ----

/** the pieces of gear the picture draws */
export const WORN = ["blindfold", "earmuffs", "hood", "mitts", "cuffs", "corset", "straitjacket", "armbinder", "sack", "bell"] as const;
const PATTERNS = ["dots", "stripes", "hearts"];
const FRAMES = ["chains", "ribbons", "sparkles"];

/**
 * What a keyholder's screen needs to draw a wearer. Every key is short, because it has to fit in one message.
 * c: level, style, colour, tight, name, end of the collar in seconds, the holder's ID
 * g: gag layers, w: gear worn, k: colours of gear, a: accessories, o: their colour, p/f: pattern and frame
 * m: what gear is made of, e: the tag's lettering, t: where the gag sits (x, y, size, turn)
 * s: strikes, x: minutes left on a lock (-1: until a keyholder opens it), h: 1 for a lock whose time isn't told
 */
export interface Look {
    c?: [level: CollarLevel, style: CollarStyle | "", colour: string, tight: number, name: string, until: number, holder: string];
    g?: string[];
    w?: string[];
    k?: Partial<Record<GearPiece, string>>;
    a?: Accessory[];
    o?: string;
    p?: string;
    f?: string;
    m?: string;
    e?: string;
    t?: [x: number, y: number, size: number, turn: number];
    /** the flag their collar is striped in */
    b?: string;
    s?: number;
    x?: number;
    h?: 1;
}

export type PeerMessage =
    /** a keyholder's plugin asking for the look; ver is the version of the plugin that sends it */
    | { t: "ask"; id: string; ver?: string; }
    /** a wearer's plugin inviting the other to ask */
    | { t: "hello"; ver?: string; }
    /** the look, as an answer to an ask (its id) or sent on its own (an empty id); null: nothing worn */
    | { t: "look"; id: string; look: Look | null; ver?: string; }
    /** stop: the look is gone, or no more will come */
    | { t: "bye"; };

const real = (colour: unknown): string | undefined => typeof colour === "string" && /^#[0-9a-f]{6}$/.test(colour) ? colour : undefined;
const tidy = (text: unknown, length = 24): string =>
    typeof text === "string" ? text.replace(/[\u0000-\u001f\u007f<>&"'`]/g, "").slice(0, length) : "";
const whole = (value: unknown, min: number, max: number): number | undefined =>
    typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : undefined;

export interface LookOwn { pattern?: string; frame?: string; material?: string; font?: string; fit?: Fit; flag?: string; }

/** What of your state a keyholder sees. "collar" shares the collar and nothing else. */
export function lookOf(state: GagState, now: number, level: ShareLevel, own: LookOwn = {}): Look | null {
    if (level === "off") return null;
    const look: Look = {};
    if (state.collar) {
        look.c = [
            state.collarLevel ?? "leather", state.collarStyle ?? "", real(state.collarColour) ?? real(state.ownColour) ?? "",
            state.collarTight ?? 0, tidy(state.collarName ?? state.petName ?? ""), state.collarUntil ? Math.floor(state.collarUntil / 1000) : 0, state.collar
        ];
        if (stripesOf(own.flag).length) look.b = own.flag;
    }
    if (level === "everything") {
        const setup = state.lock?.gag ?? state.soft.find(gag => !gag.expiresAt || gag.expiresAt > now);
        // a mystery gag stays one: it is drawn as a ball
        if (setup) look.g = setup.hidden ? ["ball"] : setup.layers.slice(0, 6);
        const worn = effectiveRestraints(state, now);
        const gear = WORN.filter(key => worn[key as Restraint]);
        if (gear.length) look.w = [...gear];
        const colours: Partial<Record<GearPiece, string>> = {};
        for (const piece of GEAR_PIECES) {
            const colour = real(state.gearColours?.[piece]) ?? real(state.ownGear?.[piece]);
            if (colour) colours[piece] = colour;
        }
        if (Object.keys(colours).length) look.k = colours;
        if (state.accessories?.length) look.a = [...state.accessories];
        if (real(state.ownColour)) look.o = state.ownColour;
        if (own.pattern && PATTERNS.includes(own.pattern)) look.p = own.pattern;
        if (own.frame && FRAMES.includes(own.frame)) look.f = own.frame;
        if (own.material && own.material !== "plain" && (MATERIALS as readonly string[]).includes(own.material)) look.m = own.material;
        if (own.font && own.font !== "plain" && Object.hasOwn(TAG_FONTS, own.font)) look.e = own.font;
        if (own.fit && look.g) look.t = [own.fit.x, own.fit.y, own.fit.size, own.fit.turn];
        if (state.lock) {
            look.s = state.lock.strikes ?? 0;
            // a time the wearer isn't told is no more told here
            if (state.lock.remainingMs === null) look.x = -1;
            else if (timeUntold(state.lock)) look.h = 1;
            else look.x = Math.ceil(state.lock.remainingMs / MINUTE);
        }
    }
    return Object.keys(look).length ? look : null;
}

/** Whatever came over the wire, made safe: unknown things are dropped and everything is cut to size. */
export function cleanLook(raw: unknown): Look | null {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const source = raw as Record<string, unknown>;
    const look: Look = {};
    if (Array.isArray(source.c)) {
        const [level, style, colour, tight, name, until, holder] = source.c;
        look.c = [
            COLLAR_LEVELS.find(l => l === level) ?? "leather",
            COLLAR_STYLES.find(s => s === style) ?? "",
            real(colour) ?? "",
            whole(tight, 0, 3) ?? 0,
            tidy(name),
            whole(until, 0, 1e11) ?? 0,
            typeof holder === "string" && /^\d{1,25}$/.test(holder) ? holder : ""
        ];
    }
    if (Array.isArray(source.g)) {
        const layers = source.g.filter((layer): layer is string => typeof layer === "string" && /^[a-z]{2,20}$/.test(layer)).slice(0, 6);
        if (layers.length) look.g = layers;
    }
    if (Array.isArray(source.w)) {
        const gear = [...new Set(source.w.filter((key): key is string => (WORN as readonly unknown[]).includes(key)))];
        if (gear.length) look.w = gear;
    }
    if (source.k && typeof source.k === "object") {
        const colours: Partial<Record<GearPiece, string>> = {};
        for (const piece of GEAR_PIECES) {
            const colour = real((source.k as Record<string, unknown>)[piece]);
            if (colour) colours[piece] = colour;
        }
        if (Object.keys(colours).length) look.k = colours;
    }
    if (Array.isArray(source.a)) {
        const extras = ACCESSORIES.filter(a => (source.a as unknown[]).includes(a));
        if (extras.length) look.a = [...extras];
    }
    if (real(source.o)) look.o = source.o as string;
    if (typeof source.p === "string" && PATTERNS.includes(source.p)) look.p = source.p;
    if (typeof source.f === "string" && FRAMES.includes(source.f)) look.f = source.f;
    if (typeof source.m === "string" && (MATERIALS as readonly string[]).includes(source.m)) look.m = source.m;
    if (typeof source.b === "string" && stripesOf(source.b).length) look.b = source.b;
    if (typeof source.e === "string" && Object.hasOwn(TAG_FONTS, source.e)) look.e = source.e;
    if (Array.isArray(source.t) && source.t.length === 4 && source.t.every(n => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= 200)) look.t = source.t.map(Math.round) as Look["t"];
    if (typeof source.s === "number" && source.s >= 0 && source.s <= 99) look.s = Math.round(source.s);
    const minutes = whole(source.x, -1, 1e7);
    if (minutes !== undefined) look.x = minutes;
    if (source.h === 1) look.h = 1;
    return Object.keys(look).length ? look : null;
}

/** A state with only what the picture needs, so the ordinary drawing can be used on somebody else. */
export function lookState(look: Look, holder?: string): GagState {
    const restraints = noRestraints();
    for (const key of look.w ?? []) restraints[key as Restraint] = true;
    const [level, style, colour, tight, name, , holderId] = look.c ?? [];
    return {
        ...emptyState(),
        collar: look.c ? holderId || holder || "0" : undefined,
        collarLevel: level, collarStyle: style || undefined, collarColour: colour || undefined, collarTight: tight || undefined, collarName: name || undefined,
        ownColour: look.o,
        gearColours: look.k,
        accessories: look.a,
        restraints,
        soft: look.g ? [{ scope: { kind: "everywhere" }, layers: look.g, intensity: 3 }] : []
    };
}

const list = (items: readonly string[]) => items.join(", ");

/**
 * The look in words, for a card: what is worn, nothing that anybody typed except the collar's name. at: when it was
 * said, since a lock has counted down from there.
 */
export function lookSummary(look: Look | null, now: number, at = now): string {
    if (!look) return "Nothing worn";
    const parts: string[] = [];
    if (look.c) {
        const [level, style, , tight, name, until] = look.c;
        parts.push(`${[level, style, tight ? `tight ${tight}` : ""].filter(Boolean).join(" ")} collar${name ? ` "${name}"` : ""}${until && until * 1000 > now ? `, off ${new Date(until * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC` : ""}`);
    }
    if (look.g) parts.push(`${list(look.g)} gag`);
    if (look.w) parts.push(list(look.w));
    if (look.a) parts.push(list(look.a));
    if (look.x !== undefined) parts.push(look.x < 0 ? "locked until a keyholder opens it" : `locked, ${Math.max(0, look.x - Math.floor(Math.max(0, now - at) / MINUTE))} min left`);
    if (look.h) parts.push("locked, time hidden");
    return parts.join(" · ") || "Nothing worn";
}

// ---- the wire ----

const SYMBOLS = ["​", "‌", "‍", "⁠"];
/** what comes before the letters, which no ordinary message has */
const MARK = "⁠​⁠​‌‌‍‍";
/** what is seen of a frame by anybody: a tiny grey dot */
export const ANCHOR = "-# ·";
const KINDS = ["ask", "hello", "look", "bye"];
const ID = /^[a-z0-9]{1,16}$/;

function crc16(bytes: Uint8Array): number {
    let crc = 0xffff;
    for (const byte of bytes) {
        crc ^= byte << 8;
        for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
    return crc;
}

export const isFrame = (content: unknown): boolean => typeof content === "string" && content.includes(MARK);

export function encodeFrame(message: PeerMessage): string {
    const body = new TextEncoder().encode(JSON.stringify({ v: PROTOCOL, ...message }));
    const crc = crc16(body);
    let letters = "";
    for (const byte of [crc >> 8, crc & 255, ...body]) letters += SYMBOLS[byte >> 6] + SYMBOLS[(byte >> 4) & 3] + SYMBOLS[(byte >> 2) & 3] + SYMBOLS[byte & 3];
    return ANCHOR + MARK + letters;
}

/** The message in a frame, if it is whole and one this version knows. Never throws. */
export function decodeFrame(content: unknown): PeerMessage | null {
    if (typeof content !== "string") return null;
    const at = content.indexOf(MARK);
    if (at < 0) return null;
    const digits: number[] = [];
    for (const letter of content.slice(at + MARK.length)) {
        const digit = SYMBOLS.indexOf(letter);
        if (digit < 0) break;
        digits.push(digit);
    }
    // a stray letter after the end is no part of it
    digits.length -= digits.length % 4;
    if (digits.length < 12) return null;
    const bytes = new Uint8Array(digits.length / 4);
    for (let i = 0; i < bytes.length; i++) bytes[i] = (digits[4 * i] << 6) | (digits[4 * i + 1] << 4) | (digits[4 * i + 2] << 2) | digits[4 * i + 3];
    const body = bytes.slice(2);
    if (crc16(body) !== ((bytes[0] << 8) | bytes[1])) return null;
    try {
        const parsed = JSON.parse(new TextDecoder().decode(body));
        if (!parsed || typeof parsed !== "object" || parsed.v !== PROTOCOL || !KINDS.includes(parsed.t)) return null;
        const ver = cleanVersion(parsed.ver);
        const version = ver ? { ver } : {};
        switch (parsed.t) {
            case "ask": return typeof parsed.id === "string" && ID.test(parsed.id) ? { t: "ask", id: parsed.id, ...version } : null;
            case "look": {
                if (typeof parsed.id !== "string" || (parsed.id && !ID.test(parsed.id))) return null;
                return { t: "look", id: parsed.id, look: cleanLook(parsed.look), ...version };
            }
            case "hello": return { t: "hello", ...version };
            default: return { t: parsed.t };
        }
    } catch {
        return null;
    }
}

/** A frame no longer than the message limit, shedding what matters least first; null when even the collar won't fit. */
export function fitFrame(message: PeerMessage, max: number): string | null {
    let frame = encodeFrame(message);
    if (frame.length <= max || message.t !== "look" || !message.look) return frame.length <= max ? frame : null;
    const look: Look = { ...message.look };
    // what matters least first
    for (const key of ["t", "e", "m", "a", "k", "f", "p", "o", "s", "h", "x", "w", "g"] as const) {
        delete look[key];
        frame = encodeFrame({ ...message, look });
        if (frame.length <= max) return frame;
    }
    if (look.c) {
        look.c = [...look.c.slice(0, 4), "", look.c[5], look.c[6]] as Look["c"];
        frame = encodeFrame({ ...message, look });
    }
    return frame.length <= max ? frame : null;
}

// ---- the keyholder's dashboard ----

export interface WearerRow { id: string; summary: string; at?: number; stale: boolean; mutual: boolean; version?: string; versionNote: string; }

/**
 * Everybody you hold keys for, freshest first and those never heard from last, with what is known of each, and what
 * version of the plugin they said they run.
 */
export function wearerRows(
    wearers: Record<string, unknown>, held: Record<string, { look?: Look; at?: number; }>, keyholders: readonly string[], now: number,
    versions: Record<string, string> = {}, ours = ""
): WearerRow[] {
    return Object.keys(wearers).map(id => {
        const known = held[id];
        return {
            id,
            summary: known?.look ? lookSummary(known.look, now, known.at) : known ? "A collar only (their plugin hasn't sent more)" : "Not synced yet",
            at: known?.at,
            stale: needsAsk(known, now),
            mutual: keyholders.includes(id),
            version: cleanVersion(versions[id]),
            versionNote: versionNote(versions[id], ours)
        };
    }).sort((a, b) => (b.at ?? -1) - (a.at ?? -1));
}

/** A group chat is fit for a look only when everybody in it is a keyholder of yours, or you yourself (a second account). */
export const groupTrusted = (recipients: readonly string[] | undefined, keyholders: readonly string[], mine: readonly string[] = []): boolean =>
    !!recipients?.length && recipients.every(id => keyholders.includes(id) || mine.includes(id));

/** Who to ask for a look when all are asked: never heard from first, then the oldest, and only a few. */
export const syncAllTargets = (rows: readonly WearerRow[], max: number, onlyStale = true): string[] =>
    [...rows].filter(row => row.stale || !onlyStale).sort((a, b) => (a.at ?? -1) - (b.at ?? -1)).slice(0, max).map(row => row.id);

// ---- what was said, for the log ----

export interface LinkEntry { at: number; dir: "sent" | "got"; kind: string; who: string; note?: string; }
export const LOG_LIMIT = 100;

export const addLink = (log: readonly LinkEntry[], entry: LinkEntry, limit = LOG_LIMIT): LinkEntry[] => [...log, entry].slice(-limit);

/** one entry in words: which way, what, and with whom */
export const linkLine = (entry: LinkEntry, name: (id: string) => string): string =>
    `${entry.dir === "sent" ? "↑" : "↓"} ${entry.kind} ${entry.dir === "sent" ? "to" : "from"} ${name(entry.who)}${entry.note ? ` (${entry.note})` : ""}`;

// ---- how often ----

export const ANSWER_GAP_MS = 15_000;
export const ANSWER_PER_HOUR = 20;
/** the same person is asked again no sooner than this on its own, or this when somebody pressed the button */
export const ASK_GAP_MS = 20 * MINUTE;
export const ASK_BUTTON_GAP_MS = 10_000;
/** a keyholder who asked gets changes pushed for this long */
export const SUB_MS = 48 * HOUR;
export const PUSH_GAP_MS = 60_000;
export const PUSH_PER_HOUR = 20;
/** a keyholder's plugin is invited no more often than this */
export const HELLO_EVERY_MS = 7 * 24 * HOUR;
/** and only this many at each start, one after the other, so it is never a burst */
export const HELLO_BATCH = 3;
/** a look this old is asked for again when the chat is opened */
export const STALE_MS = 30 * MINUTE;

export interface PeerBook {
    asked: Record<string, number>;
    answered: Record<string, number[]>;
    pushed: Record<string, number[]>;
    /** until when each keyholder who asked gets pushes */
    subs: Record<string, number>;
}

export const newBook = (): PeerBook => ({ asked: {}, answered: {}, pushed: {}, subs: {} });

const within = (times: number[] | undefined, now: number, span: number) => (times ?? []).filter(t => now - t < span);

export function mayAnswer(book: PeerBook, id: string, now: number): boolean {
    const recent = within(book.answered[id], now, HOUR);
    return !recent.length || (now - recent[recent.length - 1] >= ANSWER_GAP_MS && recent.length < ANSWER_PER_HOUR);
}

/** An answer also means they asked, so what changes is pushed to them for a while. */
export function noteAnswer(book: PeerBook, id: string, now: number) {
    book.answered[id] = [...within(book.answered[id], now, HOUR), now];
    book.subs[id] = now + SUB_MS;
}

export const mayAsk = (book: PeerBook, id: string, now: number, button: boolean): boolean =>
    now - (book.asked[id] ?? -Infinity) >= (button ? ASK_BUTTON_GAP_MS : ASK_GAP_MS);

export function noteAsk(book: PeerBook, id: string, now: number) {
    book.asked[id] = now;
}

/** Who gets the look pushed now: those who asked lately, who still hold a key, and not too often. */
export function pushTargets(book: PeerBook, keyholders: readonly string[], now: number): string[] {
    return keyholders.filter(id => {
        if ((book.subs[id] ?? 0) <= now) return false;
        const recent = within(book.pushed[id], now, HOUR);
        return !recent.length || (now - recent[recent.length - 1] >= PUSH_GAP_MS && recent.length < PUSH_PER_HOUR);
    });
}

export function notePush(book: PeerBook, id: string, now: number) {
    book.pushed[id] = [...within(book.pushed[id], now, HOUR), now];
}

/** a lock's clock may drift this far from what was last said before it is said again */
export const DRIFT_MS = 5 * MINUTE;

/** What somebody was last sent: the look without its clock, and when that clock would run out. */
export interface SentLook { key: string; endsAt?: number; }

export function sentLookOf(look: Look | null, now: number): SentLook {
    const { x, ...rest } = look ?? {};
    const counting = x !== undefined && x >= 0;
    return { key: JSON.stringify(look && { ...rest, x: counting ? 0 : x }), ...counting ? { endsAt: now + x * MINUTE } : {} };
}

/** Whether a look is news to somebody: a lock only counting down is not, or it would be sent again every minute. */
export const isNews = (last: SentLook | undefined, next: SentLook): boolean =>
    !last || last.key !== next.key || Math.abs((last.endsAt ?? 0) - (next.endsAt ?? 0)) > DRIFT_MS;

/** automatic questions in a row that may go unanswered before somebody is only asked by the button */
export const SILENT_LIMIT = 2;

export const needsAsk = (held: { at?: number; } | undefined, now: number): boolean => !held?.at || now - held.at > STALE_MS;
