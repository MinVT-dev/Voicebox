/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// V10: scenes, rank, inspection, confession, contract, plead, rituals, asking, and the auction. Pure, like life.ts: the commands
// only change `state.life`, and everything said here is built in, so a keyholder's own words are never repeated.

import type { Life, LifeContext, LifeResult } from "./life";
import { formatDuration } from "./text";
import { DAY, GagState, HOUR, MINUTE } from "./types";

export const SCENE_NAMES = [
    "scene", "sayings", "d20", "rank", "checkup", "confess", "verdict", "plead", "pact", "aftercare", "morning", "evening", "ask", "answer", "auction", "bid", "recap", "timeline", "export"
] as const;
export type SceneName = typeof SCENE_NAMES[number];
export const isSceneName = (name: string): name is SceneName => (SCENE_NAMES as readonly string[]).includes(name);

/** the ones whose first time means something */
export const SCENE_TIMED = new Set<string>(["scene", "bid"]);
/** the ones whose first plain number is a count */
export const SCENE_COUNTED = new Set<string>(["d20"]);

export const SCENE_DEFAULT_MS = 30 * MINUTE;
export const INSPECTION = ["Is your collar straight?", "Are you standing up straight?", "Is your space tidy?", "Have you had some water today?"];
export const CLAUSES = [
    "Be honest with your keyholders.", "Check in once a day.", "Rest when you are tired.", "Ask before you take a treat.", "Be polite in every channel.", "Keep your promises."
];
export const ASKS = ["snack", "game", "break", "nap", "walk", "shower"] as const;
const AFTERCARE = [
    "Drink some water and stretch.", "You did well. Take a quiet minute.", "Have something warm to eat if you can.",
    "Thank you for trusting them today.", "Be gentle with yourself now."
];
const CHORES = ["tidy your desk", "water the plants", "fold the laundry", "take out the bin", "wipe the table"];
export const RANKS: [points: number, title: string, perk: string][] = [
    [0, "Novice", "nothing yet"], [10, "Apprentice", "may plead for a shorter count with !plead"],
    [30, "Trusted", "may ask for things with !ask"], [80, "Favourite", "is first in the keyholders' thoughts"]
];

export interface SceneDef { title: string; holder: string; wearer: string; lines: string[]; close: string; }
export const SCENES: Record<string, SceneDef> = {
    office: {
        title: "The headmistress's office", holder: "Headmistress", wearer: "Student", close: "The bell rings and the office empties.",
        lines: ["Yes, Headmistress.", "I'm sorry I was late.", "I will do better.", "May I be excused, please?", "I understand the rules."]
    },
    tavern: {
        title: "The tavern", holder: "Innkeeper", wearer: "Serving hand", close: "The last candle is snuffed and the doors are barred.",
        lines: ["Right away, innkeeper.", "Another round coming up.", "The kitchen is nearly ready.", "I'll mind the door.", "Mind the step, please."]
    },
    vet: {
        title: "The vet visit", holder: "Doctor", wearer: "Patient", close: "The check-up is over and the room is quiet again.",
        lines: ["Yes, doctor.", "It only hurts a little.", "I'll sit still.", "Is it over soon?", "Thank you, doctor."]
    },
    crew: {
        title: "The ship", holder: "Captain", wearer: "Deckhand", close: "The anchor drops and the watch is over.",
        lines: ["Aye, Captain.", "The deck is scrubbed.", "Wind is rising, Captain.", "Ready to cast off.", "All hands present."]
    },
    keep: {
        title: "The keep", holder: "Warden", wearer: "Prisoner", close: "The gates swing shut and the torches burn low.",
        lines: ["As you say, Warden.", "I will not cause trouble.", "May I have water?", "The cell is in order.", "I am ready to be counted."]
    }
};

const lifeOf = (state: GagState): Life => state.life ?? {};
const put = (state: GagState, life: Life): GagState => ({ ...state, life });
const dayOf = (now: number) => new Date(now).toISOString().slice(0, 10);
const mention = (id: string) => `<@${id}>`;
const pick = <T>(list: readonly T[], rng: () => number): T => list[Math.min(list.length - 1, Math.floor(rng() * list.length))];

/** the scene that is on: none once its time is up */
export function activeScene(state: GagState, now: number) {
    const scene = state.life?.scene;
    return scene && now < scene.endsAt && SCENES[scene.name] ? { ...scene, def: SCENES[scene.name] } : undefined;
}

/** a line for the status card while a scene is on */
export function sceneLine(state: GagState, now: number): string {
    const scene = activeScene(state, now);
    return scene ? `\n🎭 ${scene.def.title}: ${mention(scene.by)} is the ${scene.def.holder}, ends <t:${Math.round(scene.endsAt / 1000)}:R>` : "";
}

/** a scene that ran out: its closing card, once, with a kind line after it */
export function dueScene(state: GagState, now: number, rng: () => number = Math.random): { state: GagState; text: string; } | null {
    const scene = state.life?.scene;
    if (!scene || now < scene.endsAt) return null;
    const def = SCENES[scene.name];
    return { state: put(state, { ...lifeOf(state), scene: undefined }), text: `🎭 ${def?.close ?? "The scene is over."} ${pick(AFTERCARE, rng)}` };
}

/** what counts toward rank: diary pages, good marks, your best walking streak and every ten hours worn */
export function rankPoints(state: GagState): number {
    const life = lifeOf(state);
    const good = Object.values(life.tally ?? {}).reduce((sum, t) => sum + t.good, 0);
    return (life.diary?.length ?? 0) + good + (life.walk?.best ?? 0) + Math.floor(state.log.gaggedMs / (10 * HOUR));
}

export function rankOf(state: GagState) {
    const points = rankPoints(state);
    const at = RANKS.reduce((best, [need], i) => points >= need ? i : best, 0);
    const next = RANKS[at + 1];
    return { points, title: RANKS[at][1], perk: RANKS[at][2], index: at, next: next && `${next[1]} at ${next[0]}`, perks: RANKS.slice(0, at + 1).map(r => `${r[1]}: ${r[2]}`) };
}

export function sceneAct(name: SceneName, c: LifeContext): LifeResult {
    const { state, now, id } = c;
    const life = lifeOf(state);
    const done = (next: GagState, reply: string): LifeResult => ({ state: next, reply });
    const refuse = (reply: string): LifeResult => ({ state, reply, refused: true });
    const holder = !c.self;
    const need = (permission: string) => holder && !(c.perms as Record<string, boolean> | undefined)?.[permission] ? refuse(`You don't have the "${permission}" permission.`) : null;
    const theirs = () => holder ? null : refuse(`!${name} is something your keyholders send you.`);
    const mine = () => c.self ? null : refuse(`!${name} is for them to use.`);
    const text = c.text?.toLowerCase();
    const day = dayOf(now);
    const scene = activeScene(state, now);
    const book = (entry: string) => [...life.book ?? [], { at: now, by: id, text: entry }].slice(-40);

    switch (name) {
        case "scene": {
            if (!text) {
                return scene
                    ? done(state, `🎭 ${scene.def.title}: ends <t:${Math.round(scene.endsAt / 1000)}:R>.`)
                    : done(state, `No scene is on. A keyholder starts one: ${Object.keys(SCENES).join(", ")}.`);
            }
            const denied = need("rules") ?? theirs();
            if (denied) return denied;
            if (text === "off") {
                if (!scene) return refuse("There's no scene on.");
                return done(put(state, { ...life, scene: undefined }), `🎭 ${scene.def.close} ${pick(AFTERCARE, c.rng)}`);
            }
            const def = SCENES[text];
            if (!def) return refuse(`!scene takes ${Object.keys(SCENES).join(", ")} or off`);
            if (scene) return refuse("A scene is on already: !scene off first.");
            const ms = c.durationMs ?? SCENE_DEFAULT_MS;
            return done(put(state, { ...life, scene: { name: text, by: id, at: now, endsAt: now + ms } }),
                `🎭 ${def.title} for ${formatDuration(ms)}. You are the ${def.wearer}; ${mention(id)} is the ${def.holder}.`);
        }
        case "sayings": {
            const denied = mine();
            if (denied) return denied;
            return { state, reply: "", private: scene ? scene.def.lines.map((line, i) => `${i + 1}. ${line}`).join("\n") : "No scene is on." };
        }
        case "d20": {
            const mod = holder ? c.value ?? 0 : 0;
            const n = 1 + Math.floor(c.rng() * 20);
            const total = n + mod;
            return done(state, `🎲 ${n}${mod ? ` + ${mod}` : ""} = ${total}: ${total >= 11 ? "allowed" : "not this time"}.`);
        }
        case "rank": {
            const r = rankOf(state);
            return done(state, ["**Rank**", `${r.title} (${r.points} points${r.next ? `, ${r.next}` : ""})`, ...r.perks.map(p => `- ${p}`)].join("\n"));
        }
        case "checkup": {
            const going = life.inspect;
            if (holder) {
                const denied = need("rules");
                if (denied) return denied;
                if (going) return refuse("An inspection is on already.");
                return done(put(state, { ...life, inspect: { at: now, answers: [] } }), "🔍 Inspection! Answer each question with !checkup yes or !checkup no.");
            }
            if (!going) return { state, reply: "", private: "No inspection is on." };
            if (!text) return { state, reply: "", private: INSPECTION[going.answers.length] };
            if (text !== "yes" && text !== "no") return refuse("!checkup takes yes or no");
            const answers = [...going.answers, text === "yes"];
            if (answers.length < INSPECTION.length) return { state: put(state, { ...life, inspect: { ...going, answers } }), reply: "", private: INSPECTION[answers.length] };
            const yes = answers.filter(Boolean).length;
            const clean = yes === INSPECTION.length;
            return done(put(state, { ...life, inspect: undefined, ...clean ? { bonus: (life.bonus ?? 0) + 1 } : {} }),
                `🔍 Inspection done: ${yes} of ${INSPECTION.length}.${clean ? " +1 coin." : ""}`);
        }
        case "confess": {
            const denied = mine();
            if (denied) return denied;
            if (!c.text) return refuse("!confess needs a few words");
            return done(put(state, { ...life, confessAt: now }), "🙏 Confession noted. A keyholder gives the verdict with !verdict kind or !verdict firm.");
        }
        case "verdict": {
            const denied = need("punish") ?? theirs();
            if (denied) return denied;
            if (life.confessAt === undefined) return refuse("There's no confession waiting.");
            if (text !== "kind" && text !== "firm") return refuse("!verdict takes kind or firm");
            return text === "kind"
                ? done(put(state, { ...life, confessAt: undefined }), "💛 Forgiven.")
                : done(put(state, { ...life, confessAt: undefined, book: book("a confession, weighed firmly") }), "🪨 A firm verdict. It is in the book.");
        }
        case "plead": {
            if (holder) {
                const denied = need("punish");
                if (denied) return denied;
                if (!life.pleadAt) return refuse("Nobody is pleading.");
                if (text !== "yes" && text !== "no") return refuse("!plead takes yes or no");
                if (text === "no") return done(put(state, { ...life, pleadAt: undefined }), "No: the count stands.");
                const entries = [...life.book ?? []];
                const last = entries.map((e, i) => [e, i] as const).reverse().find(([e]) => e.text.includes("spank"));
                if (!last) return done(put(state, { ...life, pleadAt: undefined }), "Granted, but there is nothing to shorten.");
                const was = Number(last[0].text.split(" ")[0]) || 1;
                const shorter = Math.max(1, Math.ceil(was / 2));
                entries[last[1]] = { ...last[0], text: `${shorter} spank${shorter === 1 ? "" : "s"}` };
                return done(put(state, { ...life, pleadAt: undefined, book: entries, spanks: Math.max(0, (life.spanks ?? 0) - (was - shorter)) }), `✅ Granted: ${was} becomes ${shorter}.`);
            }
            if (rankOf(state).index < 1) return refuse("Pleading opens at the Apprentice rank: see !rank.");
            if (!life.book?.some(e => e.text.includes("spank"))) return refuse("There is nothing to plead about.");
            return done(put(state, { ...life, pleadAt: now }), "🥺 You plead for a shorter count. A keyholder answers with !plead yes or !plead no.");
        }
        case "pact": {
            const have = life.contract;
            if (holder) {
                const denied = need("rules");
                if (denied) return denied;
                if (!c.text) return done(state, have ? `A contract of ${have.clauses.length} clause${have.clauses.length === 1 ? "" : "s"} is ${have.signed ? "signed" : "waiting to be signed"}.` : "There is no contract.");
                if (text === "off") return done(put(state, { ...life, contract: undefined }), "The contract is torn up.");
                const clauses = [...new Set((c.text ?? "").split(/[ ,]+/).map(Number))].filter(n => Number.isInteger(n) && n >= 1 && n <= CLAUSES.length);
                if (!clauses.length) return refuse(`!pact takes clause numbers 1 to ${CLAUSES.length}, or off`);
                return done(put(state, { ...life, contract: { clauses, by: id, signed: false } }), `📜 A contract of ${clauses.length} clause${clauses.length === 1 ? "" : "s"} is ready for them: !pact`);
            }
            if (!have) return { state, reply: "", private: "There is no contract." };
            if (text === "accept") {
                if (have.signed) return refuse("It is signed already.");
                return done(put(state, { ...life, contract: { ...have, signed: true } }), `✍️ Contract signed: ${have.clauses.length} clause${have.clauses.length === 1 ? "" : "s"}.`);
            }
            if (c.text) return refuse("!pact shows it, and !pact accept signs it");
            return { state, reply: "", private: [...have.clauses.map(n => `${n}. ${CLAUSES[n - 1]}`), have.signed ? "Signed." : "Say !pact accept to sign."].join("\n") };
        }
        case "recap": {
            const denied = mine();
            if (denied) return denied;
            const r = rankOf(state);
            const week = new Set(Array.from({ length: 7 }, (_, i) => dayOf(now - i * DAY)));
            const diaryWeek = (life.diary ?? []).filter(e => week.has(e.day)).length;
            const bookWeek = (life.book ?? []).filter(e => now - e.at < 7 * DAY).length;
            const good = Object.values(life.tally ?? {}).reduce((sum, t) => sum + t.good, 0);
            return { state, reply: "", private: ["**Your week**", `Rank: ${r.title} (${r.points} points)`, `Diary pages this week: ${diaryWeek}`, `Book entries this week: ${bookWeek}`, `Good marks, all time: ${good}`, `Walking streak: ${life.walk?.streak ?? 0}`].join("\n") };
        }
        case "timeline": {
            const denied = mine();
            if (denied) return denied;
            const rows = [
                ...(life.diary ?? []).map(e => ({ at: Date.parse(e.day), what: "📖 diary page" })),
                ...(life.book ?? []).map(e => ({ at: e.at, what: "📕 book entry" }))
            ].sort((a, b) => b.at - a.at).slice(0, 10);
            return { state, reply: "", private: rows.length ? rows.map(r => `${dayOf(r.at)} ${r.what}`).join("\n") : "Nothing on the timeline yet." };
        }
        case "export": {
            const denied = mine();
            if (denied) return denied;
            if (text !== "diary" && text !== "book") return refuse("!export takes diary or book");
            const lines = text === "diary"
                ? (life.diary ?? []).map(e => `${e.day}  ${e.text}`)
                : (life.book ?? []).map(e => `${dayOf(e.at)}  ${e.text}`);
            return { state, reply: "", private: lines.length ? "```\n" + lines.join("\n") + "\n```" : `Your ${text} is empty.` };
        }
        case "aftercare": return done(state, `💛 ${pick(AFTERCARE, c.rng)}`);
        case "morning":
        case "evening": {
            const denied = mine();
            if (denied) return denied;
            const kept = life.ritual?.[name];
            if (kept?.day === day) return done(state, `You did this today. Streak: ${kept.streak}.`);
            const streak = kept && Math.round((Date.parse(day) - Date.parse(kept.day)) / DAY) === 1 ? kept.streak + 1 : 1;
            const note = name === "morning" ? "🌅 Good morning." : "🌙 Good evening. One good thing, one hard thing, one thing you're grateful for: !diary keeps one line.";
            return done(put(state, { ...life, ritual: { ...life.ritual, [name]: { day, streak } } }), `${note} Streak: ${streak} day${streak === 1 ? "" : "s"}.`);
        }
        case "ask": {
            const denied = mine();
            if (denied) return denied;
            const what = ASKS.find(a => a === text);
            if (!what) return refuse(`!ask takes ${ASKS.join(", ")}`);
            if (rankOf(state).index < 2) return refuse("Asking opens at the Trusted rank: see !rank.");
            return done(put(state, { ...life, ask: { what, at: now } }), `🙋 May you have a ${what}? A keyholder answers with !answer yes, no or later.`);
        }
        case "answer": {
            const denied = need("rules") ?? theirs();
            if (denied) return denied;
            const asked = life.ask;
            if (!asked) return refuse("Nobody has asked for anything.");
            if (text !== "yes" && text !== "no" && text !== "later") return refuse("!answer takes yes, no or later");
            const reply = `${text === "yes" ? "✅ Yes" : text === "no" ? "❌ No" : "⏳ Later"} to the ${asked.what}.`;
            return done(text === "later" ? state : put(state, { ...life, ask: undefined }), reply);
        }
        case "auction": {
            const denied = need("rules") ?? theirs();
            if (denied) return denied;
            const going = life.auction;
            if (text === "end") {
                if (!going) return refuse("There's no auction.");
                const top = Object.entries(going.bids).sort((a, b) => b[1] - a[1])[0];
                const next = put(state, { ...life, auction: undefined });
                return top ? done(next, `🔨 Sold to ${mention(top[0])} for ${formatDuration(top[1])}: they set the chore: ${going.chore}.`) : done(next, "🔨 No bids: the auction closes.");
            }
            if (going) return refuse("An auction is on: bid with !bid 10m, close it with !auction end.");
            const chore = pick(CHORES, c.rng);
            return done(put(state, { ...life, auction: { chore, bids: {}, by: id } }), "🔨 Auction day! Keyholders bid minutes with !bid 10m, and the highest bidder sets a chore.");
        }
        case "bid": {
            const denied = need("rules") ?? theirs();
            if (denied) return denied;
            const going = life.auction;
            if (!going) return refuse("There's no auction.");
            if (!c.durationMs || c.durationMs < MINUTE) return refuse("!bid needs a time, like 10m");
            const top = Math.max(0, ...Object.values(going.bids));
            if (c.durationMs <= top) return refuse("Bid higher than the top bid.");
            return done(put(state, { ...life, auction: { ...going, bids: { ...going.bids, [id]: c.durationMs } } }), `🔨 ${mention(id)} bids ${formatDuration(c.durationMs)}.`);
        }
    }
}
