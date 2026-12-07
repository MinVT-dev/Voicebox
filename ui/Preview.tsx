/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// A card as it will look in Discord: headers, bullets, quotes, small print, bold, spoilers and time marks. Only text
// nodes and styled spans are made, never HTML from the text.

import { useState } from "@webpack/common";

import { Block, blocks, Piece, pieces } from "../core/preview";
import { formatDuration } from "../core/text";

function Spoiler({ text }: { text: string; }) {
    const [shown, setShown] = useState(false);
    return (
        <span onClick={() => setShown(!shown)} title="Click to show or hide"
            style={{ cursor: "pointer", borderRadius: 3, padding: "0 3px", background: "var(--background-mod-strong, #4e5058)", color: shown ? "inherit" : "transparent" }}>{text}</span>
    );
}

/** a time mark as Discord would show it for whoever reads it */
function timeText(seconds: number, flag: string, now: number): string {
    const date = new Date(seconds * 1000);
    if (flag === "R") return seconds * 1000 > now ? `in ${formatDuration(seconds * 1000 - now)}` : `${formatDuration(now - seconds * 1000)} ago`;
    if (flag === "t") return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    if (flag === "T") return date.toLocaleTimeString();
    if (flag === "d") return date.toLocaleDateString();
    if (flag === "D") return date.toLocaleDateString([], { dateStyle: "long" });
    return date.toLocaleString();
}

const inline = (line: string, now: number) => pieces(line).map((piece: Piece, i) => {
    switch (piece.kind) {
        case "bold": return <strong key={i}>{piece.text}</strong>;
        case "code": return <code key={i} style={{ background: "var(--background-mod-subtle, #2b2d31)", borderRadius: 3, padding: "0 3px" }}>{piece.text}</code>;
        case "spoiler": return <Spoiler key={i} text={piece.text} />;
        case "strike": return <s key={i}>{piece.text}</s>;
        case "time": return <span key={i} style={{ background: "var(--background-mod-subtle, #2b2d31)", borderRadius: 3, padding: "0 3px" }}>{timeText(Number(piece.text), piece.flag, now)}</span>;
        default: return <span key={i}>{piece.text}</span>;
    }
});

function Line({ block, now }: { block: Block; now: number; }) {
    switch (block.kind) {
        case "h1": return <div style={{ fontSize: 22, fontWeight: 700, margin: "6px 0 2px" }}>{inline(block.text, now)}</div>;
        case "h2": return <div style={{ fontSize: 18, fontWeight: 700, margin: "6px 0 2px" }}>{inline(block.text, now)}</div>;
        case "h3": return <div style={{ fontSize: 16, fontWeight: 700, margin: "4px 0 2px" }}>{inline(block.text, now)}</div>;
        case "bullet": return <div style={{ paddingLeft: 16 }}>• {inline(block.text, now)}</div>;
        case "quote": return <div style={{ borderLeft: "4px solid var(--background-mod-strong, #4e5058)", paddingLeft: 8, margin: "2px 0" }}>{inline(block.text, now)}</div>;
        case "small": return <div style={{ fontSize: 12, opacity: 0.7 }}>{inline(block.text, now)}</div>;
        case "code": return <pre style={{ background: "var(--background-mod-subtle, #2b2d31)", borderRadius: 4, padding: 8, margin: "4px 0", whiteSpace: "pre-wrap" }}>{block.text}</pre>;
        default: return <div style={{ minHeight: "1em" }}>{inline(block.text, now)}</div>;
    }
}

export function Preview({ text, now }: { text: string; now: number; }) {
    return (
        <div style={{ background: "var(--background-base-lower, #313338)", borderRadius: 6, padding: 12, lineHeight: 1.4, wordBreak: "break-word" }}>
            {blocks(text).map((block, i) => <Line key={i} block={block} now={now} />)}
        </div>
    );
}
