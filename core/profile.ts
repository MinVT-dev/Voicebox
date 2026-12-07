/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Your profile card: results of tests like bdsmtest.org that you paste in yourself, with a link to each. Nothing here
// is ever fetched, sent or posted: the card is for your own screen, and the links are only shown and opened in your browser.

export interface Score { label: string; percent: number; }
export interface TestResult { name: string; link?: string; taken?: string; scores: Score[]; }

export const TEST_LIMIT = 8;
export const SCORE_LIMIT = 40;
export const BDSMTEST_HOME = "https://bdsmtest.org/";
export const BDSMTEST_NAME = "BDSM Test";

const LABEL = /[^\p{L}\p{N} '’/&.,()+-]/gu;

function cleanLabel(raw: string): string {
    return raw.replace(LABEL, "").replace(/\s+/g, " ").replace(/^[\s.,:;-]+|[\s.,:;-]+$/g, "").slice(0, 40);
}

const percentOf = (raw: string): number | null => {
    const value = Number(raw.replace(",", "."));
    return Number.isFinite(value) && value >= 0 && value <= 100 ? Math.round(value * 10) / 10 : null;
};

/**
 * Scores out of pasted text, one to a line: "96% Experimentalist", "Experimentalist: 96%", "Experimentalist 96",
 * "1. Experimentalist (96%)". Lines that aren't one are skipped; a label appears once, its first score kept.
 */
export function parseScores(text: string): Score[] {
    const scores: Score[] = [];
    for (const line of text.split(/\r?\n/)) {
        const first = /^\s*(?:\d+[.)]\s+)?(\d{1,3}(?:[.,]\d+)?)\s*%\s*[-–:|]?\s*(.+)$/u.exec(line);
        const bracket = /^\s*(?:\d+[.)]\s+)?(.+?)\s*\(\s*(\d{1,3}(?:[.,]\d+)?)\s*%?\s*\)\s*$/u.exec(line);
        const last = /^\s*(?:\d+[.)]\s+)?(.*?\p{L}.*?)\s*[-–:|]?\s*(\d{1,3}(?:[.,]\d+)?)\s*%?\s*$/u.exec(line);
        const [label, number] = first ? [first[2], first[1]] : bracket ? [bracket[1], bracket[2]] : last ? [last[1], last[2]] : ["", ""];
        const percent = number ? percentOf(number) : null;
        const clean = cleanLabel(label);
        if (percent === null || !clean || !/\p{L}/u.test(clean)) continue;
        if (scores.some(score => score.label.toLowerCase() === clean.toLowerCase())) continue;
        scores.push({ label: clean, percent });
        if (scores.length >= SCORE_LIMIT) break;
    }
    return scores;
}

/** A link worth showing: https, no login in it, not absurdly long. Anything else is null. */
export function cleanLink(raw: string | undefined): string | null {
    const text = (raw ?? "").trim();
    if (!text || text.length > 200) return null;
    try {
        const url = new URL(text);
        return url.protocol === "https:" && !url.username && !url.password && url.hostname.includes(".") ? url.href : null;
    } catch {
        return null;
    }
}

/** A result link from bdsmtest.org, which looks like https://bdsmtest.org/r/abc123. */
export function bdsmtestLink(raw: string | undefined): string | null {
    const link = cleanLink(raw);
    if (!link) return null;
    const url = new URL(link);
    return /^(www\.)?bdsmtest\.org$/.test(url.hostname) && /^\/r\/[A-Za-z0-9]{2,24}\/?$/.test(url.pathname) ? `https://bdsmtest.org${url.pathname.replace(/\/$/, "")}` : null;
}

const NAME = /^[\p{L}\p{N} '’-]{1,40}$/u;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const realDate = (text: string) => {
    const date = new Date(`${text}T00:00:00Z`);
    // a date that doesn't exist (2026-02-30) rolls over into the next month, so it no longer reads back the same
    return DATE.test(text) && !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
};

export type Made = { ok: true; test: TestResult; } | { ok: false; reason: string; };

/** A test from what was typed. It needs a name, and at least a link or scores. */
export function makeTest(name: string, pasted: string, link: string, taken: string): Made {
    const clean = name.trim();
    if (!NAME.test(clean)) return { ok: false, reason: "Give the test a name of up to 40 letters." };
    const when = taken.trim();
    if (when && !realDate(when)) return { ok: false, reason: "The date should look like 2026-12-02." };
    const url = link.trim() ? cleanLink(link) : null;
    if (link.trim() && !url) return { ok: false, reason: "The link has to start with https:// and be a real address." };
    const scores = parseScores(pasted);
    if (pasted.trim() && !scores.length) return { ok: false, reason: "No scores could be read. Use lines like 96% Experimentalist." };
    if (!url && !scores.length) return { ok: false, reason: "Add a link, or paste the scores." };
    return { ok: true, test: { name: clean, ...url ? { link: url } : {}, ...when ? { taken: when } : {}, scores } };
}

/** The list with this test in it: one with the same name is replaced, and there's room for a few. */
export function putTest(list: TestResult[], test: TestResult): { list: TestResult[]; full?: boolean; } {
    const others = list.filter(old => old.name.toLowerCase() !== test.name.toLowerCase());
    if (others.length >= TEST_LIMIT) return { list, full: true };
    return { list: [...others, test] };
}

export const dropTest = (list: TestResult[], name: string): TestResult[] => list.filter(test => test.name !== name);

/** whatever was saved, made safe to read: a hand-edited or old value never breaks the panel */
export function readTests(raw: unknown): TestResult[] {
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((item): TestResult[] => {
        const made = item && typeof item === "object"
            ? makeTest(String(item.name ?? ""), (Array.isArray(item.scores) ? item.scores : []).map((s: any) => `${s?.percent}% ${s?.label}`).join("\n"), String(item.link ?? ""), String(item.taken ?? ""))
            : null;
        return made?.ok ? [made.test] : [];
    }).slice(0, TEST_LIMIT);
}

/** The card as text, for your own screen. */
export function profileCard(tests: TestResult[]): string {
    if (!tests.length) return "No test results saved yet.";
    return tests.map(test => [
        `${test.name}${test.taken ? ` (${test.taken})` : ""}`,
        ...test.scores.map(score => `  ${score.percent}% ${score.label}`),
        ...test.link ? [`  ${test.link}`] : []
    ].join("\n")).join("\n\n");
}
