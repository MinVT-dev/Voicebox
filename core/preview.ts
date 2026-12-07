/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Reads the markdown the plugin writes (headers, bullets, quotes, small print, code, bold, spoilers, time marks) into
// plain pieces, so the panel can show a card as it will look in Discord. Pure: it makes no HTML, only pieces.

export type Block =
    | { kind: "h1" | "h2" | "h3" | "bullet" | "quote" | "small" | "line"; text: string; }
    | { kind: "code"; text: string; };

export type Piece =
    | { kind: "text" | "bold" | "code" | "spoiler" | "strike"; text: string; }
    | { kind: "time"; text: string; flag: string; };

/** the lines of a card, each with what kind of line it is */
export function blocks(text: string): Block[] {
    const out: Block[] = [];
    let fence: string[] | null = null;
    for (const line of text.split("\n")) {
        if (line.startsWith("```")) {
            if (fence) {
                out.push({ kind: "code", text: fence.join("\n") });
                fence = null;
            } else fence = [];
            continue;
        }
        if (fence) {
            fence.push(line);
            continue;
        }
        const head = /^(#{1,3}) (.*)$/.exec(line);
        if (head) out.push({ kind: `h${head[1].length}` as "h1" | "h2" | "h3", text: head[2] });
        else if (line.startsWith("-# ")) out.push({ kind: "small", text: line.slice(3) });
        else if (line.startsWith("- ")) out.push({ kind: "bullet", text: line.slice(2) });
        else if (line.startsWith("> ")) out.push({ kind: "quote", text: line.slice(2) });
        else out.push({ kind: "line", text: line });
    }
    if (fence) out.push({ kind: "code", text: fence.join("\n") });
    return out;
}

const INLINE = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\|\|[^|\n]+\|\||~~[^~\n]+~~|<t:-?\d+(?::[tTdDfFR])?>)/;

/** the pieces of one line: plain text, bold, code, spoilers, struck-through and time marks */
export function pieces(line: string): Piece[] {
    return line.split(INLINE).filter(Boolean).map((part): Piece => {
        const time = /^<t:(-?\d+)(?::([tTdDfFR]))?>$/.exec(part);
        if (time) return { kind: "time", text: time[1], flag: time[2] ?? "f" };
        if (part.startsWith("**") && part.endsWith("**") && part.length > 4) return { kind: "bold", text: part.slice(2, -2) };
        if (part.startsWith("||") && part.endsWith("||") && part.length > 4) return { kind: "spoiler", text: part.slice(2, -2) };
        if (part.startsWith("~~") && part.endsWith("~~") && part.length > 4) return { kind: "strike", text: part.slice(2, -2) };
        if (part.startsWith("`") && part.endsWith("`") && part.length > 2) return { kind: "code", text: part.slice(1, -1) };
        return { kind: "text", text: part };
    });
}
