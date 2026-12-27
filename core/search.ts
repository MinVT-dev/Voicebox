/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// One box that finds things anywhere in the panel: tabs, settings, commands and lines of your log. Pure.

export type HitKind = "tab" | "setting" | "command" | "log";
export interface Findable { kind: HitKind; id: string; title: string; about?: string; }

const ORDER: HitKind[] = ["tab", "setting", "command", "log"];

/** "gagOfDay" is also found as "gag of day" */
const plain = (text: string) => text.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();

/** Every word has to be there. A title that starts with what you typed comes first, then titles, then what is said about it. */
export function findAll(items: readonly Findable[], typed: string, each = 12): Findable[] {
    const words = plain(typed.trim()).split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const whole = words.join(" ");
    const scored = items.flatMap(item => {
        const title = plain(item.title);
        const all = `${title} ${item.title.toLowerCase()} ${plain(item.about ?? "")}`;
        if (!words.every(word => all.includes(word))) return [];
        const score = title.startsWith(whole) || title.startsWith(`!${whole}`) ? 0 : words.every(word => title.includes(word)) ? 1 : 2;
        return [{ item, score }];
    });
    return ORDER.flatMap(kind => scored.filter(hit => hit.item.kind === kind).sort((a, b) => a.score - b.score).slice(0, each).map(hit => hit.item));
}
