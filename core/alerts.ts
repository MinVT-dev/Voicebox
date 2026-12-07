/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Alerts for a phone or any other screen: shaped as messages for the wearer's own second account.
// All of this is pure: the engine decides when to send, and sends.

import { activeWindow, parseSchedule } from "./events";
import { GagState, MINUTE } from "./types";

export type AlertKind = "lock" | "toy" | "dice" | "dare" | "rude" | "other";
const ICONS: Record<AlertKind, string> = { lock: "🔒", toy: "🧸", dice: "🎲", dare: "🎯", rude: "😠", other: "⚠️" };

const MAX_TEXT = 1500;
const MAX_DIGEST = 1800;
/** at most this many alert messages a minute */
const PER_MINUTE = 3;
const LOG_LIMIT = 20;
const LOG_TEXT = 200;
/** a long quiet night holds at most this many alerts */
const HELD_LIMIT = 50;

/** what an alert is about, read from its words; the first that fits wins */
export function alertKind(title: string, body: string): AlertKind {
    // the reports are long cards that mention many things: they are never read as a dare, a toy or a lock
    if (title === "Started" || title === "Your week" || title === "What's new") return "other";
    const text = `${title} ${body}`.toLowerCase();
    if (/dare/.test(text)) return "dare";
    if (/rude|sass|\btax\b/.test(text)) return "rude";
    if (/dice|chaos|curse/.test(text)) return "dice";
    if (/\btoys?\b|wand|feather|paddle|candle|icecube|clicker|tease/.test(text)) return "toy";
    if (/lock|release|safeword|timer|time is up|collar|task|strike|penalt|unlocked/.test(text)) return "lock";
    return "other";
}

/** an alert as a message: an icon, the title and what it says, with nothing that pings */
export function alertText(title: string, body: string): string {
    // the title in bold with its icon, what it says in a quote beneath
    const text = `${ICONS[alertKind(title, body)]} **${title}**${body ? `\n> ${body.replace(/\n+/g, "\n> ")}` : ""}`.replace(/@(everyone|here)/g, "@​$1");
    return text.length <= MAX_TEXT ? text : `${text.slice(0, MAX_TEXT - 1)}…`;
}

/** a Discord account id */
export const validAccount = (id: string | undefined): id is string => /^\d{17,20}$/.test(id ?? "");

/** whether alerts are held back at this time, by hours like 22:00-08:00 */
export function inQuiet(hours: string | undefined, at: Date): boolean {
    const text = hours?.trim();
    return !!text && !!activeWindow(parseSchedule(text).windows, at);
}

/** alerts waiting to go: new ones, and the ones held through quiet hours */
export interface Outbox { pending: string[]; held: string[]; sentAt: number[]; }
export const emptyOutbox = (): Outbox => ({ pending: [], held: [], sentAt: [] });
export const enqueue = (box: Outbox, text: string): Outbox => ({ ...box, pending: [...box.pending, text] });

const listed = (items: string[], limit: number) => {
    const lines = items.map(item => `- ${item.replace(/\n+/g, " · ")}`).join("\n");
    return lines.length <= limit ? lines : `${lines.slice(0, limit - 1)}…`;
};

/**
 * What to send now. Quiet hours hold everything and then send it as one digest; otherwise three messages a
 * minute at most, the rest merged into the last one. Nothing is dropped except in a very long quiet night.
 */
export function drain(box: Outbox, now: number, quiet: boolean): { box: Outbox; send: string[]; } {
    const sentAt = box.sentAt.filter(at => now - at < MINUTE);
    if (quiet) return { box: { pending: [], held: [...box.held, ...box.pending].slice(-HELD_LIMIT), sentAt }, send: [] };

    const items = [...box.held, ...box.pending];
    if (!items.length) return { box: { ...box, sentAt }, send: [] };
    const sent = (send: string[]) => ({ box: { pending: [], held: [], sentAt: [...sentAt, ...send.map(() => now)] }, send });

    if (box.held.length) return sent([`🌙 **${items.length} alert${items.length === 1 ? "" : "s"} while you were away**\n${listed(items, MAX_DIGEST - 60)}`]);
    const slots = PER_MINUTE - sentAt.length;
    if (slots <= 0) return { box: { pending: items, held: [], sentAt }, send: [] };
    if (items.length <= slots) return sent(items);
    const rest = items.slice(slots - 1);
    return sent([...items.slice(0, slots - 1), `…and ${rest.length} more\n${listed(rest, MAX_DIGEST - 60)}`]);
}

/** the last alerts sent, newest last, each kept short */
export const pushLog = (log: { at: number; text: string; }[] | undefined, at: number, text: string) =>
    [...log ?? [], { at, text: text.slice(0, LOG_TEXT) }].slice(-LOG_LIMIT);

/** what the second account may ask for: cards that only read, and yes to something you asked to confirm */
export function phoneCommand(content: string): "status" | "log" | "today" | "alerts" | "confirm" | null {
    const word = /^!(status|s|log|today|alerts|confirm)$/i.exec(content.trim())?.[1].toLowerCase();
    return word === undefined ? null : word === "s" ? "status" : word as "log" | "today" | "alerts" | "confirm";
}

export const ALERT_KINDS: readonly AlertKind[] = ["lock", "toy", "dice", "dare", "rude", "other"];

/** whether one kind of alert is muted, by a list like "toy, rude"; only the real kinds count */
export const isMuted = (list: string | undefined, kind: AlertKind): boolean =>
    (list ?? "").toLowerCase().split(/[\s,]+/).some(word => word === kind && (ALERT_KINDS as readonly string[]).includes(word));

/** a number for the day this moment falls on, by the clock here */
export const dayKey = (at: number): number => {
    const date = new Date(at);
    return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);
};

/** whether the morning summary is due: switched on, in its hour, and not yet sent today */
export const summaryDue = (hour: number | undefined, lastDay: number | undefined, now: number): boolean =>
    !!hour && new Date(now).getHours() === hour && lastDay !== dayKey(now);

/** what !alerts lists */
export function alertsCard(state: GagState, now: number): string {
    const log = state.alertLog ?? [];
    if (!log.length) return "No alerts have been sent yet.";
    const ago = (at: number) => {
        const minutes = Math.max(0, Math.round((now - at) / MINUTE));
        return minutes < 1 ? "just now" : minutes < 60 ? `${minutes}m ago` : `${Math.round(minutes / 60)}h ago`;
    };
    return ["**Your last alerts**", ...log.slice(-LOG_LIMIT).map(entry => `- ${ago(entry.at)}: ${entry.text}`)].join("\n");
}
