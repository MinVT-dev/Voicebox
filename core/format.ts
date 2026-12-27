/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// One look for everything the plugin says: a title line, `##` groups with bullets, `-#` small print, the same bar and
// the same icons. Pure text. Discord draws headers, bullets, quotes, spoilers and times in an ordinary message, and the
// plugin's own cards keep their first line as it always was, because other people's plugins read it.

export const ICON = {
    lock: "🔒", gag: "🤐", worn: "🎀", rules: "📜", time: "⏱️", fun: "🎲", toys: "🧸", collar: "⛓️", phone: "📱", addon: "🔌",
    ok: "✅", no: "⚠️", off: "❌", note: "📝", mood: "🙂", badge: "🏅", calendar: "🗓️", help: "❓", log: "🧾", settings: "⚙️"
} as const;

/** a time that counts down (or up) on its own on everyone's screen */
export const rel = (at: number): string => `<t:${Math.round(at / 1000)}:R>`;
export const clock = (at: number): string => `<t:${Math.round(at / 1000)}:t>`;
export const day = (at: number): string => `<t:${Math.round(at / 1000)}:D>`;

/** the one progress bar: ▰▰▱▱▱ 2/5 */
export function bar(value: number, of: number): string {
    const size = Math.max(1, Math.min(10, Math.round(of)));
    const filled = Math.max(0, Math.min(size, Math.round(size * value / Math.max(1, of))));
    return `${"▰".repeat(filled)}${"▱".repeat(size - filled)} ${value}/${of}`;
}

/** a card as one plain line, for a pop-up that shows chat formatting as it is typed */
export const plainText = (text: string): string =>
    text.split("\n").map(line => line.replace(/^(?:#{1,3} |-# |[-•] |> )/, "").replace(/\*\*|`/g, "").trim()).filter(Boolean).join(" · ");

export const small = (text: string): string => `-# ${text}`;
export const bullets = (lines: (string | false | undefined | null)[]): string[] => lines.filter((l): l is string => !!l).map(l => `- ${l}`);
export const quote = (lines: string[]): string[] => lines.map(l => `> ${l}`);
/** hidden until clicked; the bars inside can't close it early */
export const spoiler = (text: string): string => `||${text.replace(/\|\|/g, "")}||`;

/** 1 day, 2 days: never "day(s)" */
export const plural = (n: number, word: string, many = `${word}s`): string => `${n} ${n === 1 ? word : many}`;

/** a percentage as the one bar, ten blocks wide */
export const meter = (percent: number): string => {
    const filled = Math.max(0, Math.min(10, Math.round(percent / 10)));
    return `${"▰".repeat(filled)}${"▱".repeat(10 - filled)} ${percent}%`;
};

/** your icon themes: only the icons on headers change, never a line other plugins read, and never ✅ or ⚠️ */
const ICON_THEMES: Record<string, Partial<Record<keyof typeof ICON, string>>> = {
    soft: { lock: "🔐", worn: "🌸", rules: "💌", time: "⏳", fun: "🎈", collar: "💞", phone: "☎️", addon: "✨", calendar: "🌷", log: "📔", badge: "🌟", mood: "☁️", settings: "🪄" },
    steel: { lock: "🔩", worn: "🪢", rules: "📐", time: "⌛", fun: "🎯", collar: "🔗", phone: "📟", addon: "🛠️", calendar: "📅", log: "🗒️", badge: "🎖️", mood: "🌡️", settings: "🔧" },
    neko: { lock: "🙀", worn: "🎗️", rules: "🐈", time: "🕰️", fun: "🧶", collar: "🔔", phone: "🐭", addon: "🐟", calendar: "🌙", log: "🐾", badge: "🏆", mood: "😺", settings: "😼" }
};

let swapped = new Map<string, string>();

/** picks the icon theme for headers; anything unknown means the usual icons */
export function setIconTheme(name: string | undefined) {
    const theme = Object.hasOwn(ICON_THEMES, name ?? "") ? ICON_THEMES[name!] : {};
    swapped = new Map(Object.entries(theme).map(([key, icon]) => [ICON[key as keyof typeof ICON] as string, icon!]));
}

/** a titled group of bullets, or nothing at all when there is nothing to say */
export function section(icon: string, title: string, lines: (string | false | undefined | null)[]): string[] {
    const items = bullets(lines);
    return items.length ? [`## ${swapped.get(icon) ?? icon} ${title}`, ...items] : [];
}

/**
 * A card as one or more messages: cut at a header where it has to be, at a line where there is none, never in the middle of
 * a line, and every part under the limit.
 */
export function splitCard(text: string, limit = 1900): string[] {
    if (text.length <= limit) return [text];
    const parts: string[] = [];
    let current: string[] = [];
    let size = 0;
    const flush = () => {
        if (current.length) parts.push(current.join("\n"));
        current = [];
        size = 0;
    };
    for (const raw of text.split("\n")) {
        // a single line over the limit is cut, which is the only time a line is ever cut
        const lines = raw.length > limit ? raw.match(new RegExp(`.{1,${limit}}`, "gs")) ?? [raw] : [raw];
        for (const line of lines) {
            const header = /^#{1,3} /.test(line);
            // a header that would start near the end of a part starts the next one
            if (size + line.length + 1 > limit || (header && size > limit * 0.7)) flush();
            current.push(line);
            size += line.length + 1;
        }
    }
    flush();
    return parts;
}

/** what is already styled, or a message other plugins read exactly as it is, is left as it is */
const AS_IS = /^(?:\*\*|#|-#|>|- |\[(?:Voicebox|GagSpeak)\]|Collar off\.|[\p{Extended_Pictographic}☀-➿]|`)/u;

/** Whether a reply reads like this plugin's own answer to a command: a card, or a line with the mark every answer gets. */
export const isPluginAnswer = (text: string | undefined): boolean => /^(?:\*\*\S|[✅⚠❌🔒🤐🎡🎲]|\[(?:Voicebox|GagSpeak)\])/u.test(text ?? "");

/**
 * A short plain answer gets one mark: ✅ for what worked, ⚠️ for what didn't. Cards, protocol lines and anything
 * already marked are not touched.
 */
export function dress(text: string, refused?: boolean): string {
    if (!text || AS_IS.test(text)) return text;
    return `${refused ? ICON.no : ICON.ok} ${text}`;
}
