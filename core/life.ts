/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Round 19: owners' tools, pet life, small games for time, and cards. All pure: the commands here only change `state.life`,
// the stickers and the timer, and a keyholder's own words are never echoed back to them.

import { BED } from "./extras";
import { isSceneName, SCENE_COUNTED, SCENE_NAMES, SCENE_TIMED, sceneAct } from "./scenes";
import { bullets, small } from "./format";
import { adjustTime, sharedAdd } from "./lock";
import { formatDuration } from "./text";
import { DAY, GagState, HOUR, MINUTE, Permissions, QUEUE_MAX_MS } from "./types";

export const LIFE_NAMES = [
    "owners", "ownerrole", "pin", "snooze", "remind", "praisejar", "shop", "buy", "treats", "treat", "walk", "diary", "petshow",
    "toybox", "licence", "flip", "rps", "diceduel", "quiz", "level", "kind", "quests", "badges", "season", "howareyou", "party", "theme", "memory", "spank", "uniform", "book", ...SCENE_NAMES
] as const;
export type LifeName = typeof LIFE_NAMES[number];
export const isLife = (name: string): name is LifeName => (LIFE_NAMES as readonly string[]).includes(name);

/** the ones whose first number or time means something, so words after them are the text */
export const LIFE_TIMED = new Set<string>(["snooze", "remind", "praisejar", "flip", "rps", "diceduel", "memory", ...SCENE_TIMED]);
/** the ones whose first plain number is a count or a number picked */
export const LIFE_COUNTED = new Set<string>(["treats", "quests", "theme", "memory", "spank", ...SCENE_COUNTED]);
/** plain words only: never a link, never a command */
export const LIFE_TEXT = /^(?!!)[\p{L}\p{N} ,.'’!?~:()-]{1,120}$/u;

export const TOYBOX = ["ball", "rope", "bell", "bone", "feather", "squeaker", "yarn", "blanket"] as const;
export const ROLES = ["strict", "soft"] as const;
export const COIN_PRICE = 3;
export const TREAT_PERK_MS = 2 * MINUTE;
export const PRAISE_BONUS_MS = 2 * MINUTE;
export const PRAISE_BONUS_MAX_MS = 60 * MINUTE;
export const REMINDERS_MAX = 5;
export const DIARY_MAX = 60;
export const LICENCE_MS = 30 * DAY;
export const BOOK_MAX = 40;
export const UNIFORM_MAX = 8;

export interface Tally { good: number; strike: number; addMs: number; removeMs: number; weekAt: number; }
export interface Life {
    roles?: Record<string, typeof ROLES[number]>;
    tally?: Record<string, Tally>;
    ownerLog?: { at: number; text: string; }[];
    pin?: { by: string; text: string; };
    reminders?: { at: number; text: string; }[];
    praise?: number;
    spent?: number;
    bonus?: number;
    treats?: number;
    treatDay?: string;
    walk?: { day: string; streak: number; best: number; };
    diary?: { day: string; text: string; }[];
    toys?: string[];
    licence?: { no: number; at: number; by: string; };
    rps?: { ms: number; by: string; lockId?: string; };
    quizDay?: string;
    quizDone?: boolean;
    questDay?: string;
    questsDone?: number[];
    kindDay?: string;
    votes?: { key: string; by: Record<string, boolean>; };
    asked?: { by: string; at: number; };
    /** the collar (by its start) whose joint anniversary was said */
    jointSaid?: number;
    partyDay?: string;
    theme?: string;
    themeDay?: string;
    themeDone?: number[];
    /** spanks given, all told */
    spanks?: number;
    /** today's outfit list a keyholder set: the words stay on the wearer's screen */
    uniform?: { day: string; items: string[]; ticked: number[]; by: string; paid?: boolean; };
    /** the punishment book: what keyholders wrote, and the spanks */
    book?: { at: number; by: string; text: string; }[];
    /** V10: a scene that is on, an inspection, a confession and plea waiting, a contract, rituals, a thing asked for, an auction */
    scene?: { name: string; by: string; at: number; endsAt: number; };
    inspect?: { at: number; answers: boolean[]; };
    confessAt?: number;
    pleadAt?: number;
    contract?: { clauses: number[]; by: string; signed: boolean; };
    ritual?: { morning?: { day: string; streak: number; }; evening?: { day: string; streak: number; }; };
    ask?: { what: string; at: number; };
    auction?: { chore: string; bids: Record<string, number>; by: string; };
    memory?: { board: string[]; open?: number; matched: number[]; tries: number; ms: number; by: string; lockId?: string; };
}

export const dayOf = (now: number) => new Date(now).toISOString().slice(0, 10);
const daysApart = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
const lifeOf = (state: GagState): Life => state.life ?? {};
const put = (state: GagState, life: Life): GagState => ({ ...state, life });
const mention = (id: string) => `<@${id}>`;

/** stickers, good marks and bonuses, less what was bought */
export function coins(state: GagState): number {
    const life = lifeOf(state);
    const good = Object.values(life.tally ?? {}).reduce((sum, t) => sum + t.good, 0);
    return Math.max(0, (state.stickers?.length ?? 0) + good + (life.bonus ?? 0) - (life.spent ?? 0));
}

// ---- tallies, counted when a keyholder's command goes through ----

export function noteTally(before: GagState, after: GagState, name: string, by: string, now: number): GagState {
    if (!["good", "strike", "addtime", "removetime"].includes(name)) return after;
    const life = lifeOf(after);
    const old = life.tally?.[by];
    const tally: Tally = !old || now - old.weekAt > 7 * DAY
        ? { good: old?.good ?? 0, strike: old?.strike ?? 0, addMs: 0, removeMs: 0, weekAt: now } : { ...old };
    if (name === "good") tally.good++;
    if (name === "strike") tally.strike++;
    const was = before.lock?.remainingMs;
    const is = after.lock?.remainingMs;
    if ((name === "addtime" || name === "removetime") && typeof was === "number" && typeof is === "number") {
        if (is > was) tally.addMs += is - was;
        else tally.removeMs += was - is;
    }
    return put(after, { ...life, tally: { ...life.tally, [by]: tally } });
}

export function logOwner(state: GagState, text: string, now: number): GagState {
    const life = lifeOf(state);
    return put(state, { ...life, ownerLog: [...life.ownerLog ?? [], { at: now, text }].slice(-20) });
}

// ---- two owners deciding a task together ----

export interface Verdict { kind: "wait" | "agree" | "split" | "reopen"; state: GagState; }

/** a task of a paired collar is closed by both owners: both yes pays it, a yes and a no pays half, both no reopens it */
export function castVote(state: GagState, id: string, ok: boolean, key: string): Verdict {
    const life = lifeOf(state);
    const old = life.votes?.key === key ? life.votes.by : {};
    const by = { ...old, [id]: ok };
    const panel = [state.collar, state.collarCo, state.collarCo2].filter(Boolean) as string[];
    if (!panel.every(o => o in by)) return { kind: "wait", state: put(state, { ...life, votes: { key, by } }) };
    const yes = panel.filter(o => by[o]).length;
    return { kind: yes === panel.length ? "agree" : yes ? "split" : "reopen", state: put(state, { ...life, votes: undefined }) };
}

// ---- built-in lists ----

const QUIZ: [question: string, answer: string][] = [
    ["Which planet is called the red planet?", "mars"], ["How many legs does a spider have?", "eight"],
    ["What do bees make?", "honey"], ["What colour do you get from blue and yellow?", "green"],
    ["Which animal says meow?", "cat"], ["What is frozen water called?", "ice"],
    ["How many days are in a week?", "seven"], ["What is the biggest ocean?", "pacific"],
    ["Which bird cannot fly and lives in the cold south?", "penguin"], ["What do caterpillars turn into?", "butterfly"],
    ["What is the opposite of hot?", "cold"], ["Which star do we circle?", "sun"]
];
const KIND = [
    "You are doing better than you think.", "A slow day still counts as a day.", "Drink some water; you deserve it.",
    "You are allowed to rest.", "Being brave is mostly just showing up.", "Someone is glad you are here.",
    "One small thing is enough today.", "You held on, and that is something.", "Be as gentle with yourself as you would be with a friend."
];
const QUESTS = [
    "Drink a glass of water", "Stretch for a minute", "Say something kind to someone", "Tidy one small thing", "Take three slow breaths",
    "Step outside for a moment", "Write down one thing you liked today", "Smile at yourself in a mirror", "Eat something warm",
    "Straighten your desk", "Look out of a window for a minute", "Say good morning to a keyholder"
];
const SEASONS = ["Frost", "Frost", "Blossom", "Blossom", "Bloom", "Sun", "Sun", "Harvest", "Harvest", "Lantern", "Lantern", "Snow"];
const LEVELS: [hours: number, title: string][] = [
    [0, "Newcomer"], [5, "Trainee"], [24, "Regular"], [72, "Devoted"], [200, "Seasoned"], [500, "Veteran"], [1000, "Legend"]
];

export const levelOf = (state: GagState): { title: string; next?: string; hours: number; } => {
    const hours = Math.floor(state.log.gaggedMs / HOUR);
    const at = LEVELS.reduce((best, [need], i) => hours >= need ? i : best, 0);
    return { title: LEVELS[at][1], next: LEVELS[at + 1] && `${LEVELS[at + 1][1]} at ${LEVELS[at + 1][0]}h`, hours };
};

/** one line for a phone widget: the level, the theme of the day and the walking streak */
export function widgetLine(state: GagState, now: number): string {
    const life = lifeOf(state);
    const walk = life.walk && daysApart(life.walk.day, dayOf(now)) <= 1 ? life.walk.streak : 0;
    return [levelOf(state).title, life.themeDay === dayOf(now) && life.theme ? life.theme : "", walk ? `🚶${walk}` : ""].filter(Boolean).join(" · ");
}

const seeded = (day: string, n: number, mod: number) => {
    let h = n * 7919;
    for (const ch of day) h = (h * 31 + ch.charCodeAt(0)) % 1_000_003;
    return h % mod;
};
export const questsFor = (day: string): string[] => {
    const picked: number[] = [];
    for (let i = 0; picked.length < 3; i++) {
        const at = seeded(day, i + 1, QUESTS.length);
        if (!picked.includes(at)) picked.push(at);
    }
    return picked.map(i => QUESTS[i]);
};

const THEMES: Record<string, { title: string; unit: string; items: string[]; }> = {
    maid: { title: "Maid cafe", unit: "tips", items: ["Take an order to table three", "Polish the little bell", "Refill the tea", "Wipe the counter", "Fold the napkins", "Bow to a guest"] },
    detective: { title: "Detective agency", unit: "clues", items: ["Read the case file", "Dust a desk for prints", "Follow one lead", "Write up your notes", "Question a witness", "Check the evidence board"] },
    space: { title: "Space crew", unit: "credits", items: ["Check the airlock seal", "Log the ship's status", "Water the hydroponics", "Calibrate the scanner", "Tidy the bunk", "Report to the captain"] },
    keep: { title: "Medieval keep", unit: "coppers", items: ["Greet the herald", "Sweep the great hall", "Polish the armour", "Feed the hounds", "Carry a message", "Light the torches"] },
    garden: { title: "Garden party", unit: "petals", items: ["Water the flowers", "Set the picnic blanket", "Weave a flower crown", "Shoo a bee kindly", "Pour the lemonade", "Hang the lanterns"] },
    catcafe: { title: "Cat cafe", unit: "whiskers", items: ["Brush a cat", "Pour the milk", "Refill the treats", "Schedule a nap", "Ring the little bell", "Sweep the fur"] },
    coven: { title: "Witch coven", unit: "potions", items: ["Gather three herbs", "Stir the cauldron", "Label a jar", "Sweep with the broom", "Feed the familiar", "Read a spell page"] },
    ninja: { title: "Ninja academy", unit: "belts", items: ["Stretch like a ninja", "Practise a silent step", "Polish the throwing stars", "Meditate for a minute", "Tidy the dojo", "Bow to your teacher"] },
    cabin: { title: "Cosy cabin", unit: "embers", items: ["Stoke the fire", "Make a warm drink", "Fold the blanket", "Read a page by the fire", "Chop some kindling", "Listen to the crackle"] }
};
const THEME_NAMES = Object.keys(THEMES);
const MEMORY_ICONS = ["🔔", "⛓️", "🧤", "🎧"];
const MEMORY_TRIES = 6;
const pick3 = (day: string, list: string[]): string[] => {
    const picked: number[] = [];
    for (let i = 0; picked.length < 3; i++) {
        const at = seeded(day, i + 1, list.length);
        if (!picked.includes(at)) picked.push(at);
    }
    return picked.map(i => list[i]);
};

// ---- badges ----

export interface Badge { icon: string; name: string; earned: boolean; }
export function badgesOf(state: GagState, now: number): Badge[] {
    const life = lifeOf(state);
    const stickers = state.stickers?.length ?? 0;
    const tricks = Object.values(state.tricks ?? {}).reduce((a, b) => a + b, 0);
    const hours = Math.floor(state.log.gaggedMs / HOUR);
    const walk = life.walk?.best ?? 0;
    const days = Math.max(0, ...Object.values(state.collarDays ?? {}).map(d => Math.floor((now - d.since) / DAY)));
    const steps = (icon: string, name: string, value: number, at: number[]): Badge[] => at.map(n => ({ icon, name: `${name} ${n}`, earned: value >= n }));
    return [
        ...steps("🌟", "Stickers", stickers, [1, 5, 10, 25, 50]),
        ...steps("🐾", "Tricks", tricks, [1, 5, 15, 40]),
        ...steps("⏱️", "Hours worn", hours, [1, 10, 50, 150, 500]),
        ...steps("🚶", "Walk streak", walk, [3, 7, 14, 30]),
        ...steps("📜", "Messages", state.log.messages, [10, 100, 1000]),
        ...steps("🔗", "Collar days", days, [1, 7, 30, 100, 365]),
        ...steps("💰", "Coins", coins(state), [3, 10, 30]),
        ...steps("💍", "Rings", state.ringsFilled ?? 0, [1, 3, 5]),
        ...steps("📖", "Diary pages", life.diary?.length ?? 0, [1, 7, 30]),
        ...steps("🧸", "Toys in the box", life.toys?.length ?? 0, [1, 4, 8]),
        { icon: "🪪", name: "Licensed", earned: !!life.licence },
        { icon: "🛏️", name: "Full bed", earned: (state.bed?.length ?? 0) >= Object.keys(BED).length },
        { icon: "🎀", name: "Two owners", earned: !!state.collarCo || !!state.collarCo2 }
    ];
}

// ---- cards ----

function ownersCard(state: GagState, now: number, view?: string): string {
    const life = lifeOf(state);
    const holders = [state.collar!, state.collarCo, state.collarCo2].filter(Boolean) as string[];
    if (view === "log") {
        const log = life.ownerLog ?? [];
        return ["**Owners' log**", ...log.length ? bullets(log.slice(-10).map(e => `<t:${Math.round(e.at / 1000)}:d> ${e.text}`)) : ["Nothing yet."]].join("\n");
    }
    if (view === "week") {
        return ["**Owners' week**", ...holders.map(id => {
            const t = life.tally?.[id];
            return `${mention(id)}: +${Math.round((t?.addMs ?? 0) / MINUTE)}m, −${Math.round((t?.removeMs ?? 0) / MINUTE)}m, ${t?.good ?? 0} good, ${t?.strike ?? 0} strikes`;
        })].join("\n");
    }
    const lines = holders.map(id => {
        const since = state.collarDays?.[id]?.since;
        const days = since === undefined ? 0 : Math.max(0, Math.floor((now - since) / DAY));
        const role = life.roles?.[id];
        return `${mention(id)}${role ? ` (${role})` : ""}: ${days} day${days === 1 ? "" : "s"}${id === state.collar ? ", put the collar on" : ""}`;
    });
    const toys = life.toys?.length ? [`Toy box: ${life.toys.join(", ")}`] : [];
    return ["**Their owners**", ...bullets(lines), ...toys].join("\n");
}

function showCard(state: GagState, now: number): string {
    const life = lifeOf(state);
    const tricks = Object.values(state.tricks ?? {}).reduce((a, b) => a + b, 0);
    const score = tricks * 2 + (state.stickers?.length ?? 0) * 3 + (life.walk?.best ?? 0) + (life.toys?.length ?? 0) + (life.diary?.length ?? 0);
    const month = new Date(now).toLocaleString("en", { month: "long", timeZone: "UTC" });
    return [
        "**Pet show**",
        ...bullets([`${month} score: **${score}**`, `Tricks: ${tricks}`, `Stickers: ${state.stickers?.length ?? 0}`, `Best walk streak: ${life.walk?.best ?? 0}`, `Toy box: ${life.toys?.length ?? 0}`]),
        small(score >= 60 ? "Best in show!" : score >= 25 ? "A fine showing." : "Everyone starts somewhere.")
    ].join("\n");
}

function badgesCard(state: GagState, now: number): string {
    const all = badgesOf(state, now);
    const earned = all.filter(b => b.earned);
    return [
        `**Badges** (${earned.length} of ${all.length})`,
        earned.length ? earned.map(b => `${b.icon} ${b.name}`).join(" · ") : "None yet.",
        small("Earned by stickers, tricks, hours, walks, days in a collar and more.")
    ].join("\n");
}

// ---- the commands ----

export interface LifeContext {
    state: GagState;
    now: number;
    id: string;
    /** the wearer running it themselves */
    self: boolean;
    perms?: Permissions;
    text?: string;
    value?: number;
    durationMs?: number;
    sharedCapMs: number;
    /** how long a keyholder waits between adds, which the games they start follow too */
    sharedCooldownMs?: number;
    rng(): number;
}
export interface LifeResult { state: GagState; reply: string; refused?: boolean; private?: string; }

export function lifeAct(name: LifeName, c: LifeContext): LifeResult {
    if (isSceneName(name)) return sceneAct(name, c);
    const { state, now, id } = c;
    const life = lifeOf(state);
    const done = (next: GagState, reply: string): LifeResult => ({ state: next, reply });
    const refuse = (reply: string): LifeResult => ({ state, reply, refused: true });
    const holder = !c.self;
    const need = (permission: string) => holder && !(c.perms as Record<string, boolean> | undefined)?.[permission] ? refuse(`You don't have the "${permission}" permission.`) : null;
    const theirs = () => holder ? null : refuse(`!${name} is something your keyholders send you.`);
    const mine = () => c.self ? null : refuse(`!${name} is for them to use.`);
    const off = c.text?.toLowerCase() === "off";
    const day = dayOf(now);
    const { lock } = state;
    /** a game that moves the timer: time off, or time on up to what this keyholder may add */
    const move = (delta: number): { state: GagState; applied: number; } | string => {
        if (!lock || lock.remainingMs === null) return "This plays for time on a timed lock, and there isn't one.";
        const stake = Math.abs(delta);
        const moved = delta < 0
            ? adjustTime(lock, -Math.max(0, Math.min(stake, lock.remainingMs - MINUTE)), now)
            : sharedAdd(lock, c.id, stake, now, c.sharedCooldownMs ?? 0, c.sharedCapMs);
        if (!moved.ok) return moved.reason;
        return { state: { ...state, lock: moved.value.lock }, applied: moved.value.appliedMs };
    };
    /** a small perk off a timed lock, when there is time to spare */
    const perk = (next: GagState): GagState | null => {
        const held = next.lock;
        const moved = held && held.remainingMs !== null && held.remainingMs > TREAT_PERK_MS + MINUTE ? adjustTime(held, -TREAT_PERK_MS, now) : null;
        return moved?.ok ? { ...next, lock: moved.value.lock } : null;
    };

    switch (name) {
        case "owners": {
            if (!state.collar) return refuse("There is no collar, so nobody owns them.");
            const view = ["week", "log"].includes(c.text ?? "") ? c.text : undefined;
            return done(state, ownersCard(state, now, view));
        }
        case "ownerrole": {
            if (!holder) return refuse("Roles are for the collar's holders to set.");
            if (state.collar !== id && state.collarCo !== id && state.collarCo2 !== id) return refuse("Only a holder of their collar names roles.");
            const { [id]: _, ...rest } = life.roles ?? {};
            if (off) return done(put(state, { ...life, roles: Object.keys(rest).length ? rest : undefined }), "Your label is gone.");
            if (!ROLES.includes(c.text as never)) return refuse("!ownerrole needs strict, soft or off");
            return done(put(state, { ...life, roles: { ...life.roles, [id]: c.text as typeof ROLES[number] } }), `You are labelled ${c.text}.`);
        }
        case "pin": {
            const denied = need("rules") ?? theirs();
            if (denied || !holder) return denied ?? refuse("Pinning is for keyholders.");
            if (off) return life.pin ? done(put(state, { ...life, pin: undefined }), "Unpinned.") : refuse("Nothing is pinned.");
            if (!c.text) return refuse("!pin needs a line, or off");
            return done(put(state, { ...life, pin: { by: id, text: c.text } }), "Pinned to the top of their status.");
        }
        case "snooze": {
            if (!holder) return refuse("Snoozing is for keyholders.");
            if (!c.durationMs) return refuse("!snooze needs a time, like 15m");
            const waiting = (state.queued ?? []).filter(q => q.by === id && q.at !== undefined);
            if (!waiting.length) return refuse("You have nothing waiting at a time.");
            const queued = (state.queued ?? []).map(q => q.by === id && q.at !== undefined ? { ...q, at: Math.min(q.at + c.durationMs!, now + QUEUE_MAX_MS) } : q);
            return done({ ...state, queued }, `${waiting.length} waiting command${waiting.length === 1 ? "" : "s"} pushed back ${formatDuration(c.durationMs)}.`);
        }
        case "remind": {
            const denied = mine();
            if (denied) return denied;
            const list = life.reminders ?? [];
            if (!c.durationMs && !c.text) return done(state, list.length ? list.map(r => `<t:${Math.round(r.at / 1000)}:t> ${r.text}`).join("\n") : "No reminders.");
            if (off) return done(put(state, { ...life, reminders: undefined }), "Reminders cleared.");
            if (!c.durationMs || !c.text) return refuse("!remind needs a time and words, like 1h stretch");
            if (list.length >= REMINDERS_MAX) return refuse(`${REMINDERS_MAX} reminders is the most at once.`);
            const at = now + c.durationMs;
            return done(put(state, { ...life, reminders: [...list, { at, text: c.text }] }), `Reminder set for <t:${Math.round(at / 1000)}:t>. It shows on your screen only.`);
        }
        case "praisejar": {
            const denied = need("adjust");
            if (denied || !holder) return denied ?? refuse("The praise jar is for keyholders.");
            if (c.text === "open") {
                if (new Date(now).getDay() !== 0) return refuse("The praise jar opens on Sundays.");
                const count = life.praise ?? 0;
                if (!count) return refuse("The jar is empty.");
                const emptied = { ...life, praise: 0 };
                const moved = move(-Math.min(PRAISE_BONUS_MAX_MS, count * PRAISE_BONUS_MS));
                if (typeof moved === "string") return done(put(state, emptied), `The jar is opened: ${count} kind word${count === 1 ? "" : "s"}. There is no timer to shorten.`);
                return done(put(moved.state, emptied), `The jar is opened: ${count} kind word${count === 1 ? "" : "s"}, ${formatDuration(-moved.applied)} off.`);
            }
            const total = Math.min(99, (life.praise ?? 0) + 1);
            return done(put(state, { ...life, praise: total }), `Added to the jar: ${total}. It opens on Sunday.`);
        }
        case "shop": {
            const denied = mine();
            if (denied) return denied;
            const stock = Object.entries(BED).filter(([item]) => !state.bed?.includes(item)).map(([item, icon]) => `${icon} ${item}`);
            return done(state, [
                `**Pet shop** · you have ${coins(state)} coin${coins(state) === 1 ? "" : "s"}, each item costs ${COIN_PRICE}`,
                stock.length ? stock.join(" · ") : "You own everything.", small("`!buy bone` spends coins; stickers and good marks earn them")
            ].join("\n"));
        }
        case "buy": {
            const denied = mine();
            if (denied) return denied;
            const item = (c.text ?? "").toLowerCase();
            if (!Object.hasOwn(BED, item)) return refuse(`There is no ${item.slice(0, 20) || "such item"} in the shop.`);
            if (state.bed?.includes(item)) return refuse("You already have that.");
            if (coins(state) < COIN_PRICE) return refuse(`You need ${COIN_PRICE} coins and have ${coins(state)}.`);
            return done(put({ ...state, bed: [...state.bed ?? [], item] }, { ...life, spent: (life.spent ?? 0) + COIN_PRICE }), `${BED[item]} bought: it is in your bed now.`);
        }
        case "treats": {
            const denied = need("adjust");
            if (denied || !holder) return denied ?? refuse("The treat jar is filled by keyholders.");
            const total = Math.min(30, (life.treats ?? 0) + (c.value ?? 1));
            return done(put(state, { ...life, treats: total }), `The treat jar holds ${total}.`);
        }
        case "treat": {
            const denied = mine();
            if (denied) return denied;
            if (life.treatDay === day) return refuse("One treat a day: come back tomorrow.");
            if (!life.treats) return refuse("The treat jar is empty.");
            const next = put(state, { ...life, treats: life.treats - 1, treatDay: day });
            const eased = perk(next);
            return eased ? done(eased, `🍬 A treat! ${formatDuration(TREAT_PERK_MS)} comes off your timer.`) : done(next, "🍬 A treat! Yum.");
        }
        case "walk": {
            const denied = mine();
            if (denied) return denied;
            const { walk } = life;
            if (walk?.day === day) return done(state, `You already walked today. Streak: ${walk.streak}.`);
            const streak = walk && daysApart(walk.day, day) === 1 ? walk.streak + 1 : 1;
            const best = Math.max(walk?.best ?? 0, streak);
            return done(put(state, { ...life, walk: { day, streak, best } }), `🚶 Walk done. Streak: ${streak} day${streak === 1 ? "" : "s"}${streak === best && streak > 1 ? " (your best)" : ""}.`);
        }
        case "diary": {
            const denied = mine();
            if (denied) return denied;
            const pages = life.diary ?? [];
            if (!c.text) return { state, reply: "", private: pages.length ? pages.slice(-7).map(p => `${p.day}: ${p.text}`).join("\n") : "Your diary is empty." };
            if (pages.some(p => p.day === day)) return refuse("One line a day in the diary.");
            return done(put(state, { ...life, diary: [...pages, { day, text: c.text }].slice(-DIARY_MAX) }), "📖 Written. It stays on your PC.");
        }
        case "spank": {
            const denied = need("punish") ?? theirs();
            if (denied) return denied;
            const n = c.value ?? 1;
            if (n < 1) return refuse("!spank takes a number of one or more");
            const book = [...life.book ?? [], { at: now, by: id, text: `${n} spank${n === 1 ? "" : "s"}` }].slice(-BOOK_MAX);
            return done(put(state, { ...life, spanks: (life.spanks ?? 0) + n, book }), `🖐️ ${n} spank${n === 1 ? "" : "s"}.`);
        }
        case "book": {
            const entries = life.book ?? [];
            if (holder) {
                const denied = need("punish");
                if (denied) return denied;
                if (!c.text) return done(state, `Their book has ${entries.length} entr${entries.length === 1 ? "y" : "ies"}.`);
                return done(put(state, { ...life, book: [...entries, { at: now, by: id, text: c.text }].slice(-BOOK_MAX) }), "✍️ Written in their book.");
            }
            if (c.text) return refuse("Only your keyholders write in the book: read it with !book");
            return { state, reply: "", private: entries.length ? entries.slice(-10).map(e => `${dayOf(e.at)} ${mention(e.by)}: ${e.text}`).join("\n") : "Your punishment book is empty." };
        }
        case "uniform": {
            const today = life.uniform?.day === day ? life.uniform : undefined;
            if (holder) {
                const denied = need("rules");
                if (denied) return denied;
                if (!c.text) return done(state, today ? `Today's uniform: ${today.items.length} item${today.items.length === 1 ? "" : "s"}, ${today.ticked.length} ticked.` : "No uniform is set for today.");
                if (off) return done(put(state, { ...life, uniform: undefined }), "Today's uniform is cleared.");
                const items = c.text.split(",").map(item => item.trim()).filter(Boolean);
                if (!items.length || items.length > UNIFORM_MAX || items.some(item => item.length > 40)) return refuse(`!uniform takes up to ${UNIFORM_MAX} short items, separated by commas`);
                return done(put(state, { ...life, uniform: { day, items, ticked: [], by: id } }), `👔 A uniform of ${items.length} item${items.length === 1 ? "" : "s"} is set for today.`);
            }
            if (!today) return { state, reply: "", private: "There's no uniform set for today." };
            const [word, num] = (c.text ?? "").toLowerCase().split(/ +/);
            if (c.text && word !== "tick") return refuse("!uniform shows today's list, and !uniform tick 2 ticks one");
            if (c.text) {
                const n = Number(num);
                if (!Number.isInteger(n) || n < 1 || n > today.items.length) return refuse(`!uniform tick takes 1 to ${today.items.length}`);
                if (today.ticked.includes(n)) return refuse("That one is ticked already.");
                const ticked = [...today.ticked, n];
                const all = ticked.length === today.items.length;
                const paid = all && !today.paid;
                return done(put(state, { ...life, uniform: { ...today, ticked, paid: today.paid || all }, ...paid ? { bonus: (life.bonus ?? 0) + 1 } : {} }),
                    all ? `👔 Uniform complete.${paid ? " +1 coin." : ""}` : `👔 Ticked ${ticked.length} of ${today.items.length}.`);
            }
            return { state, reply: "", private: today.items.map((item, i) => `${i + 1}. [${today.ticked.includes(i + 1) ? "x" : " "}] ${item}`).join("\n") };
        }
        case "petshow": return done(state, showCard(state, now));
        case "toybox": {
            const denied = need("restrain");
            if (denied || !holder) return denied ?? refuse("The toy box is filled by keyholders.");
            if (off) return done(put(state, { ...life, toys: undefined }), "The toy box is emptied.");
            const toy = (c.text ?? "").toLowerCase();
            if (!(TOYBOX as readonly string[]).includes(toy)) return refuse(`!toybox needs one of ${TOYBOX.join(", ")}, or off`);
            if (life.toys?.includes(toy)) return refuse("That is in the box already.");
            return done(put(state, { ...life, toys: [...life.toys ?? [], toy] }), `A ${toy} goes in their toy box.`);
        }
        case "licence": {
            const lic = life.licence;
            if (c.text === "renew") {
                const denied = need("rename");
                if (denied || !holder) return denied ?? refuse("The licence is renewed by keyholders.");
                const no = lic?.no ?? 1000 + Math.floor(c.rng() * 9000);
                return done(put(state, { ...life, licence: { no, at: now, by: id } }), `The licence is renewed for ${formatDuration(LICENCE_MS)}.`);
            }
            if (!lic) return done(state, "No pet licence yet: a keyholder issues one with `!licence renew`.");
            const left = lic.at + LICENCE_MS - now;
            return done(state, [`**Pet licence #${lic.no}**`, left > 0 ? `Valid for ${formatDuration(left)} more.` : "Expired: ask a keyholder to renew it."].join("\n"));
        }
        case "flip": {
            const denied = need("adjust");
            if (denied || !holder) return denied ?? refuse("The coin is flipped by keyholders.");
            if (!c.durationMs) return refuse("!flip needs a stake, like 10m");
            const heads = c.rng() < 0.5;
            const moved = move(heads ? -c.durationMs : c.durationMs);
            if (typeof moved === "string") return refuse(moved);
            return done(moved.state, `🪙 **${heads ? "Heads" : "Tails"}**: ${heads ? `${formatDuration(-moved.applied)} off` : `${formatDuration(moved.applied)} added`}.`);
        }
        case "diceduel": {
            const denied = need("adjust");
            if (denied || !holder) return denied ?? refuse("The duel is called by keyholders.");
            if (!c.durationMs) return refuse("!diceduel needs a stake, like 10m");
            const them = 1 + Math.floor(c.rng() * 6);
            const us = 1 + Math.floor(c.rng() * 6);
            if (them === us) return done(state, `🎲 They rolled ${us}, you rolled ${them}: a tie, nothing changes.`);
            const won = us > them;
            const moved = move(won ? -c.durationMs : c.durationMs);
            if (typeof moved === "string") return refuse(moved);
            return done(moved.state, `🎲 They rolled **${them}**, you rolled **${us}**: ${won ? `they win, ${formatDuration(-moved.applied)} off` : `you win, ${formatDuration(moved.applied)} added`}.`);
        }
        case "rps": {
            const hand = (c.text ?? "").toLowerCase();
            if (holder) {
                const denied = need("adjust");
                if (denied) return denied;
                if (off) return life.rps ? done(put(state, { ...life, rps: undefined }), "The game is put away.") : refuse("There's no game.");
                if (!c.durationMs) return refuse("!rps needs a stake, like 10m");
                if (life.rps) return refuse("A game is already waiting.");
                return done(put(state, { ...life, rps: { ms: c.durationMs, by: id, lockId: lock?.id } }), `✊ They answer !rps rock, paper or scissors: a win takes ${formatDuration(c.durationMs)} off, a loss adds it.`);
            }
            const game = life.rps;
            if (!game) return refuse("There's no game.");
            const hands = ["rock", "paper", "scissors"];
            if (!hands.includes(hand)) return refuse("!rps needs rock, paper or scissors");
            if (!lock || lock.remainingMs === null || (game.lockId && game.lockId !== lock.id)) return { state: put(state, { ...life, rps: undefined }), reply: "The lock it was for is gone.", refused: true };
            const you = hands.indexOf(hand);
            const they = Math.floor(c.rng() * 3);
            const result = you === they ? 0 : (you - they + 3) % 3 === 1 ? 1 : -1;
            const label = `You show ${hand}, they show ${hands[they]}`;
            const cleared = put(state, { ...life, rps: undefined });
            if (!result) return done(cleared, `✊ ${label}: a tie.`);
            // the stake is the setter's: added time counts against their ceiling, and takes no cooldown
            const moved = result > 0
                ? adjustTime(lock, -Math.max(0, Math.min(game.ms, lock.remainingMs - MINUTE)), now)
                : sharedAdd(lock, game.by, game.ms, now, 0, c.sharedCapMs);
            if (!moved.ok) return done(cleared, `✊ ${label}: ${result > 0 ? "you win" : "you lose"}, but nothing can move.`);
            return done({ ...cleared, lock: moved.value.lock }, `✊ ${label}: ${result > 0 ? `you win, ${formatDuration(-moved.value.appliedMs)} off` : `you lose, ${formatDuration(moved.value.appliedMs)} added`}.`);
        }
        case "quiz": {
            const denied = mine();
            if (denied) return denied;
            const [question, answer] = QUIZ[seeded(day, 99, QUIZ.length)];
            const finished = life.quizDay === day && life.quizDone;
            if (!c.text) return { state, reply: "", private: finished ? "You did today's question." : question };
            if (finished) return refuse("You did today's question already.");
            if (c.text.toLowerCase().replace(/^answer\s+/, "") !== answer) return { state, reply: "", refused: true, private: "Not quite. Try again." };
            const base = put(state, { ...life, quizDay: day, quizDone: true });
            const eased = perk(base);
            return eased ? done(eased, `✅ Right! ${formatDuration(TREAT_PERK_MS)} off your timer.`) : done(base, "✅ Right!");
        }
        case "level": {
            const l = levelOf(state);
            return done(state, `**${l.title}** · ${l.hours}h worn${l.next ? ` · next: ${l.next}` : ""}`);
        }
        case "kind": {
            const denied = mine();
            if (denied) return denied;
            return done(put(state, { ...life, kindDay: day }), `💛 ${KIND[Math.floor(c.rng() * KIND.length)]}`);
        }
        case "quests": {
            const denied = mine();
            if (denied) return denied;
            const doneToday = life.questDay === day ? life.questsDone ?? [] : [];
            if (c.value !== undefined) {
                if (c.value < 1 || c.value > 3) return refuse("!quests takes 1, 2 or 3");
                if (doneToday.includes(c.value)) return refuse("That one is done.");
                const nowDone = [...doneToday, c.value];
                const bonus = (life.bonus ?? 0) + (nowDone.length === 3 ? 1 : 0);
                return done(put(state, { ...life, questDay: day, questsDone: nowDone, bonus }), nowDone.length === 3 ? "All three done! You earned a coin." : "Done.");
            }
            return done(state, [
                "**Today's quests**", ...questsFor(day).map((q, i) => `${doneToday.includes(i + 1) ? "✅" : "⬜"} ${i + 1}. ${q}`),
                small("`!quests 2` marks one done; all three earn a coin")
            ].join("\n"));
        }
        case "badges": return done(state, badgesCard(state, now));
        case "season": {
            const date = new Date(now);
            const left = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1) - now;
            const month = dayOf(now).slice(0, 7);
            return done(state, `**${SEASONS[date.getUTCMonth()]} season** · ${Math.ceil(left / DAY)} days left · stickers this month: ${(state.stickers ?? []).filter(s => s.day.startsWith(month)).length}`);
        }
        case "party": {
            const denied = need("rename") ?? (holder ? null : refuse("A party is thrown by keyholders."));
            if (denied) return denied;
            if (life.partyDay === day) return refuse("One party a day.");
            return done(put(state, { ...life, partyDay: day, treats: Math.min(30, (life.treats ?? 0) + 1), bonus: (life.bonus ?? 0) + 1 }), "🎉 A party! A treat goes in the jar and they earn a coin.");
        }
        case "theme": {
            const denied = mine();
            if (denied) return denied;
            const wanted = (c.text ?? "").toLowerCase();
            if (off) return done(put(state, { ...life, theme: undefined, themeDone: undefined }), "Back to plain days.");
            if (THEME_NAMES.includes(wanted)) return done(put(state, { ...life, theme: wanted, themeDay: day, themeDone: [] }), `${THEMES[wanted].title}: your days are in that world now. \`!theme\` shows today's.`);
            const set = life.theme && THEMES[life.theme];
            if (!set) return done(state, `**Themes** · ${THEME_NAMES.join(", ")}\n${small("`!theme maid` picks one; `!theme off` leaves it")}`);
            const doneToday = life.themeDay === day ? life.themeDone ?? [] : [];
            if (wanted === "done" || c.value !== undefined) {
                if (!c.value || c.value < 1 || c.value > 3) return refuse("!theme done needs 1, 2 or 3");
                if (doneToday.includes(c.value)) return refuse("That one is done.");
                const nowDone = [...doneToday, c.value];
                const bonus = (life.bonus ?? 0) + (nowDone.length === 3 ? 1 : 0);
                return done(put(state, { ...life, themeDay: day, themeDone: nowDone, bonus }), nowDone.length === 3 ? `All three done: a coin and a pile of ${set.unit}.` : "Done.");
            }
            return done(state, [`**${set.title}**`, ...pick3(day, set.items).map((item, i) => `${doneToday.includes(i + 1) ? "✅" : "⬜"} ${i + 1}. ${item}`), small("`!theme done 2` marks one; all three earn a coin")].join("\n"));
        }
        case "memory": {
            const game = life.memory;
            if (holder) {
                const denied = need("adjust");
                if (denied) return denied;
                if (off) return game ? done(put(state, { ...life, memory: undefined }), "The cards are put away.") : refuse("There's no game.");
                if (!c.durationMs) return refuse("!memory needs a stake, like 10m");
                if (game) return refuse("A game is already waiting.");
                if (!lock || lock.remainingMs === null) return refuse("This plays for time on a timed lock, and there isn't one.");
                const board = [...MEMORY_ICONS, ...MEMORY_ICONS];
                for (let i = board.length - 1; i > 0; i--) {
                    const j = Math.floor(c.rng() * (i + 1));
                    [board[i], board[j]] = [board[j], board[i]];
                }
                return done(put(state, { ...life, memory: { board, matched: [], tries: 0, ms: c.durationMs, by: id, lockId: lock.id } }), `🃏 Eight cards, four pairs. They flip two with !memory and a number from 1 to 8, in ${MEMORY_TRIES} tries: all pairs takes ${formatDuration(c.durationMs)} off, none adds it.`);
            }
            if (!game) return refuse("There's no game.");
            if (!lock || lock.remainingMs === null || (game.lockId && game.lockId !== lock.id)) return { state: put(state, { ...life, memory: undefined }), reply: "The lock it was for is gone.", refused: true };
            const n = c.value;
            if (!n || n < 1 || n > 8) return refuse("!memory needs a card from 1 to 8");
            const at = n - 1;
            if (game.matched.includes(at) || game.open === at) return refuse("That card is face up already.");
            const shown = (open: number[]) => game.board.map((icon, i) => game.matched.includes(i) || open.includes(i) ? icon : "❓").join(" ");
            if (game.open === undefined) return done(put(state, { ...life, memory: { ...game, open: at } }), `${shown([at])}\nNow flip another.`);
            const tries = game.tries + 1;
            const same = game.board[game.open] === game.board[at];
            const matched = same ? [...game.matched, game.open, at] : game.matched;
            const reveal = `${shown([game.open, at])}`;
            if (matched.length === 8) {
                const won = adjustTime(lock, -Math.max(0, Math.min(game.ms, lock.remainingMs - MINUTE)), now);
                const cleared = put(state, { ...life, memory: undefined });
                return won.ok ? done({ ...cleared, lock: won.value.lock }, `${reveal}\nAll pairs! ${formatDuration(-won.value.appliedMs)} off.`) : done(cleared, `${reveal}\nAll pairs!`);
            }
            if (tries >= MEMORY_TRIES) {
                const lost = sharedAdd(lock, game.by, game.ms, now, 0, c.sharedCapMs);
                const cleared = put(state, { ...life, memory: undefined });
                return lost.ok ? done({ ...cleared, lock: lost.value.lock }, `${reveal}\nOut of tries: ${formatDuration(lost.value.appliedMs)} added.`) : done(cleared, `${reveal}\nOut of tries.`);
            }
            return done(put(state, { ...life, memory: { ...game, open: undefined, matched, tries } }), `${reveal}\n${same ? "A pair!" : "No match."} ${MEMORY_TRIES - tries} tries left.`);
        }
        case "howareyou": {
            if (!holder) return refuse("Asking is for keyholders.");
            return done(put(state, { ...life, asked: { by: id, at: now } }), "Asked. They answer with !mood 1 to 5.");
        }
    }
}

/** the pinned line a status card ends with */
export const pinLine = (state: GagState): string => state.life?.pin ? `\n📌 ${state.life.pin.text}` : "";

/** reminders that are due, and what is left */
export function dueReminders(state: GagState, now: number): { state: GagState; due: string[]; } {
    const list = state.life?.reminders ?? [];
    const due = list.filter(r => r.at <= now);
    if (!due.length) return { state, due: [] };
    const left = list.filter(r => r.at > now);
    return { state: put(state, { ...state.life, reminders: left.length ? left : undefined }), due: due.map(r => r.text) };
}

/** both owners with 30 days: said once */
export function jointAnniversary(state: GagState, now: number): { state: GagState; text: string; } | null {
    const all = [state.collar, state.collarCo, state.collarCo2].filter(Boolean) as string[];
    if (all.length < 2 || state.life?.jointSaid === state.collarStart) return null;
    const days = (id: string) => Math.floor((now - (state.collarDays?.[id]?.since ?? now)) / DAY);
    if (all.some(id => days(id) < 30)) return null;
    return { state: put(state, { ...state.life, jointSaid: state.collarStart }), text: `All ${all.length} owners have 30 days with you: ${all.map(mention).join(", ")}.` };
}
