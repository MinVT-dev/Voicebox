/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Effects a keyholder switches on: what each is called and takes, what is remembered about it, and the questions the rest
// of the plugin asks about them. Every one starts off. What happens over time and the commands are in fxAct.ts. Pure.

import { formatDuration, seededRandom } from "./text";
import { GagState, PenaltyKind, Permissions, Punishment, Restraint, RESTRAINT_NAMES, RESTRAINTS } from "./types";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

/** one effect that is on: whose it is, and the numbers it was given */
export interface FxOn {
    by: string;
    at: number;
    times?: number[];
    count?: number;
    percent?: number;
    choice?: string;
    punishment?: Punishment;
    /** it ends by itself then */
    until?: number;
}

/** what a plan does when its moment comes */
export type Hit = Punishment | "gag" | "zap";
export type When =
    | { kind: "every"; range: [number, number]; next: number; }
    /** percent a message; grow adds that much again for every message nothing happened */
    | { kind: "chance"; percent: number; }
    | { kind: "grow"; percent: number; missed: number; }
    | { kind: "called"; percent: number; }
    | { kind: "word"; word: string; };
export type Tell = "warn" | "hint" | "none";
export interface Plan {
    by: string;
    hits: Hit[];
    when: When;
    lasts: [number, number];
    tell: Tell;
    /** signed by one of your keyholders at random */
    anyone?: boolean;
}

/** everything that goes with a release */
export interface Fx {
    on?: Partial<Record<FxName, FxOn>>;
    /** 1 to 10 for each effect; "all" is for those without one of their own */
    strength?: Partial<Record<Strong | "all", number>>;
    strengthBy?: string;
    /** steps a piece sits tighter than when it went on */
    steps?: Partial<Record<Restraint, number>>;
    /** the steps fighting a piece added, which staying still takes off again */
    strained?: Partial<Record<Restraint, { n: number; at: number; }>>;
    fought?: number;
    /** how often each piece has gone on */
    wears?: Partial<Record<Restraint, number>>;
    /** when each piece that is on went on, and the gag */
    since?: Partial<Record<Restraint | "gag", number>>;
    clumsyUntil?: number;
    knots?: Partial<Record<Restraint, { left: number; of: number; by: string; seed: string; }>>;
    buckles?: Partial<Record<Restraint, { left: number; of: number; by: string; waitMs: number; next: number; }>>;
    tangled?: Partial<Record<Restraint, number>>;
    lastOn?: number;
    fit?: { piece: Restraint; by: string; };
    ropes?: { id: string; why: string; by: string; }[];
    /** the blindfold has slipped: a gap to look through */
    gap?: boolean;
    pump?: { n: number; at: number; by: string; leakMs?: number; };
    /** a gag that slipped lets one word through until it is pushed back in */
    slipped?: boolean;
    plans?: Plan[];
    pending?: { at: number; hit: Hit; ms: number; by: string; signed?: string; }[];
    rare?: { by: string; text: string; oneIn: number; };
    odds?: Odds;
    /** strikes of each kind, and what each number of them brings */
    kinds?: { by: string; count: Partial<Record<StrikeKind, number>>; ladder: Partial<Record<StrikeKind, string>>; };
    card?: { by: string; size: number; stamps: number; back: Punishment; ms: number; };
    /** words said, by a number made of them, never the words themselves */
    heard?: Record<string, number>;
    /** the longest word of the last message, kept only while penalties are made to fit */
    last?: string;
    lastSaid?: number;
    offered?: string[];
    guessedAt?: number;
    /** pieces that come back on by themselves, ms after they were taken off */
    cursed?: Partial<Record<Restraint, Cursed>>;
}

export interface Cursed { by: string; at: number; ms: number; until?: number; back?: number; }

/** what goes with the collar, and stays when a lock ends */
export interface CollarFx {
    on?: Partial<Record<FxName, FxOn>>;
    /** the chats reached so far under a leash that only reaches so many */
    reach?: string[];
    path?: { by: string; steelMs: number; customMs: number; told?: number; };
    /** what each notch of the collar puts on */
    notches?: Partial<Record<1 | 2 | 3, Restraint>>;
}

export const ODDS = ["light", "even", "strong"] as const;
export type Odds = typeof ODDS[number];

export const STRIKE_KINDS = ["speech", "manners", "movement", "tasks"] as const;
export type StrikeKind = typeof STRIKE_KINDS[number];
export const KIND_OF: Record<PenaltyKind, StrikeKind> = {
    forbidden: "speech", rule: "speech", mystery: "speech", ungag: "manners", keyholder: "manners", pullback: "manners", blocked: "manners",
    confinement: "movement", unmute: "movement", switchOff: "movement", otherDevice: "movement", attention: "tasks"
};

/** a penalty that suits what was done */
export const FITTING: Record<PenaltyKind, Punishment> = {
    forbidden: "whisper", rule: "thinkfirst", mystery: "meek", ungag: "tighten", keyholder: "meek", pullback: "noretype", blocked: "mitts",
    confinement: "shackles", unmute: "voice", switchOff: "stayput", otherDevice: "cuffs", attention: "corner"
};

/** the effects one strength from 1 to 10 works on */
export const STRONG = [
    "blindfold", "hood", "shortsight", "mitts", "corset", "heavycuffs", "slowwalk", "hobble", "latehearing", "muffled", "gag", "toys",
    "dust", "fog", "chains", "numb", "drool", "clumsy", "learn"
] as const;
export type Strong = typeof STRONG[number];
export const isStrong = (name: string): name is Strong => (STRONG as readonly string[]).includes(name);
export const PLAIN_STRENGTH = 5;
export const TOP_STRENGTH = 10;

interface FxSpec {
    label: string;
    /** what the help says after the example */
    does: string;
    needs: keyof Permissions;
    /** it belongs to the collar, so only while one is on, and only its holder sets it */
    collar?: boolean;
    /** times it takes, with what each is when none is given */
    times?: number[];
    count?: number;
    percent?: number;
    choices?: readonly string[];
    /** names that stand for a count */
    counts?: Record<string, number>;
    punishment?: Punishment;
    /** its time is how long it stays on */
    ends?: boolean;
}

const spec = (label: string, does: string, needs: keyof Permissions, more: Partial<FxSpec> = {}): FxSpec => ({ label, does, needs, ...more });

/** Every effect "!fx" switches. */
export const FX = {
    strain: spec("Straining", "fighting a piece pulls it a step tighter; staying still that long loosens it again", "restrain", { times: [2 * MINUTE] }),
    fight: spec("Struggle meter", "a bar that fills as they fight; full, that punishment lands", "punish", { count: 10, punishment: "corner", times: [5 * MINUTE] }),
    numb: spec("Numb fingers", "after that long in mitts or cuffs, letters double or go missing", "restrain", { times: [30 * MINUTE] }),
    chains: spec("Heavy chains", "scrolling gets heavier with each metal piece", "restrain"),
    steps: spec("Slow steps", "each quick switch of chat adds that much to the wait", "restrain", { times: [2 * SECOND] }),
    slip: spec("Slipping blindfold", "after that long a gap opens at the bottom, until `!straighten`", "adjust", { times: [10 * MINUTE] }),
    dust: spec("Dust", "the window gathers dust over that long, until they wipe it with the mouse", "adjust", { times: [30 * MINUTE] }),
    fog: spec("Fogged visor", "typing fogs the window; it clears when they stop", "adjust"),
    hood: spec("Hood in stages", "the hood is open, covers the eyes, or is closed over eyes and ears", "restrain", { choices: ["open", "eyes", "closed"] }),
    halfheard: spec("Half-heard", "under earmuffs that share of the words comes through, and more of them near their name", "adjust", { percent: 30 }),
    spiral: spec("Slow spiral", "a faint spiral turns behind the chat: how visible, and how long one turn takes", "adjust", { percent: 6, times: [MINUTE] }),
    ringing: spec("Ringing ears", "after earmuffs or muffled ears, sound comes back over that long", "restrain", { times: [MINUTE] }),
    joined: spec("Collar and cuffs joined", "with both on, sending takes two presses", "restrain"),
    pull: spec("Paired pieces that pull", "with `!pair`, one may come off, and the other tightens", "restrain"),
    follow: spec("Leash that follows", "when the collar's holder writes in another channel, it opens for the wearer too", "restrain", { collar: true }),
    doubleknot: spec("Double knot", "the leash only comes off once a second keyholder agrees", "restrain"),
    spread: spec("Spreading curse", "every so often a cursed piece takes one more piece with it", "restrain", { times: [24 * HOUR] }),
    display: spec("Display stand", "their status and profile can't change for that long", "restrain", { times: [HOUR], ends: true }),
    name: spec("Name rule", "they may only call themselves by their pet name: swap turns \"I\" into it, strict holds the message back", "rename", { choices: ["swap", "strict"] }),
    number: spec("Name plate", "their own name shows as that number on their screen", "rename", { count: 417 }),
    memory: spec("Restraint memory", "a piece goes on a step tighter for every so many times it was worn", "restrain", { count: 5 }),
    tangled: spec("Tangled", "a piece put on within the first time of another takes the second time to untangle", "restrain", { times: [30 * SECOND, 5 * MINUTE] }),
    order: spec("Right order", "pieces only come off in an order they have to find out", "restrain"),
    back: spec("Stronger after a break", "back after that long away, everything is a step stronger", "adjust", { times: [3 * HOUR] }),
    typing: spec("Follows typing", "fast typing makes effects stronger, slow typing lighter", "adjust"),
    attention: spec("Tied to the attention bar", "the emptier the bar, the stronger", "adjust"),
    dial: spec("Locked dial", "strength may go up but not down for that long", "adjust", { times: [HOUR], ends: true }),
    fitting: spec("Made to fit", "penalties suit what was done; a rude message gets a word banned", "punish"),
    gagslip: spec("Slipping gag", "that chance a message that the gag slips and lets one word through, until `!pushin`", "adjust", { percent: 10 }),
    drool: spec("Drool", "gagged messages longer than that many letters end in a few drops", "gag", { count: 60 }),
    clumsy: spec("Marks after long wear", "a gag worn for the first time leaves speech clumsy for the second", "gag", { times: [HOUR, 5 * MINUTE] }),
    learn: spec("A gag that learns", "words they said that often are muffled more", "gag", { count: 5 }),
    bite: spec("Bitten off", "words are cut short in a message sent that soon after the last", "gag", { times: [5 * SECOND] }),
    patterns: spec("Name that pattern", "they may guess a toy's pattern with `!pattern wave`; right ends it early", "toys"),
    key: spec("Turning key", "the longer the lock, the longer the key turns", "lock"),
    react: spec("A collar that reacts", "it moves for an order, a strike, a pull and a task done", "rules", { collar: true }),
    leash: spec("Leash length", "how many chats they can reach: short 1, normal 3, long 6 or a number", "restrain", { collar: true, count: 3, counts: { short: 1, normal: 3, long: 6 } }),
    voice: spec("Collar voice", "notices come from the collar, in that tone", "rules", { collar: true, choices: ["soft", "strict", "playful", "cold"] }),
    clicks: spec("Notch by notch", "a collar closes or tightens click by click, then the lock", "restrain"),
    notches: spec("Strike marks", "a notch on the drawn collar for each strike, gone when it is worked off", "punish", { collar: true })
} satisfies Record<string, FxSpec>;
export type FxName = keyof typeof FX;
export const FX_LIST = Object.keys(FX) as FxName[];
export const isFxName = (name: string): name is FxName => Object.hasOwn(FX, name);
export const specOf = (name: FxName): FxSpec => FX[name];

/** The commands that have a shape of their own. */
export const FX_COMMANDS = [
    "fx", "strength", "plan", "rare", "odds", "knots", "untie", "buckles", "unbuckle", "fitcheck", "fits", "velvet", "straighten", "pump", "pushin",
    "strikes", "strikecard", "path", "notch", "suggest", "surprise", "pattern", "cursed", "dial"
] as const;
export type FxCommand = typeof FX_COMMANDS[number];
export const isFxCommand = (name: string): name is FxCommand => (FX_COMMANDS as readonly string[]).includes(name);

/** how fast you type right now, from -2 (slow) to 3 (fast); the running plugin keeps it */
export const live = { typing: 0 };
/** effects that can make something lighter */
export const LIGHTENS: readonly FxName[] = ["pull", "gagslip", "slip", "typing", "leash", "patterns", "notches", "halfheard"];

/** The effect as it is set, while it counts. */
export function fxOn(state: GagState, name: FxName, now: number): FxOn | undefined {
    const held = specOf(name).collar ? state.collar ? state.collarFx?.on?.[name] : undefined : state.fx?.on?.[name];
    return held && (held.until === undefined || now < held.until) ? held : undefined;
}

/** a time an effect was given, or its usual one */
export const timeOf = (name: FxName, held: FxOn, at = 0): number => held.times?.[at] ?? specOf(name).times?.[at] ?? 0;

export const clampStrength = (value: number) => Math.min(TOP_STRENGTH, Math.max(1, Math.round(value)));

/** How strong an effect is now, 1 to 10. 5 is how it was before anybody touched it. attention: that bar's percent, if there is one. */
export function strengthOf(state: GagState, name: Strong, now: number, attention?: number): number {
    const { fx } = state;
    if (!fx) return PLAIN_STRENGTH;
    const steps = (RESTRAINTS as readonly string[]).includes(name) ? stepsOf(state, name as Restraint) : 0;
    const empty = attention !== undefined && fxOn(state, "attention", now) ? Math.round((100 - attention) / 20) : 0;
    const pace = fxOn(state, "typing", now) ? live.typing : 0;
    return clampStrength((fx.strength?.[name] ?? fx.strength?.all ?? PLAIN_STRENGTH) + steps + empty + pace);
}

/** the strength as a share of the plain one */
export const factorOf = (state: GagState, name: Strong, now: number, attention?: number) => strengthOf(state, name, now, attention) / PLAIN_STRENGTH;

export const stepsOf = (state: GagState, key: Restraint) => (state.fx?.steps?.[key] ?? 0) + (state.fx?.strained?.[key]?.n ?? 0);

/** Levels the gag gains: its own strength, the pump, and pieces that sit tighter without a strength of their own. */
export function gagExtra(state: GagState, layers: readonly string[], now: number): number {
    const { fx } = state;
    if (!fx) return 0;
    const pumped = layers.includes("inflatable") ? fx.pump?.n ?? 0 : 0;
    const pulled = RESTRAINTS.reduce((sum, key) => isStrong(key) || !state.restraints[key] ? sum : sum + stepsOf(state, key), 0);
    return strengthOf(state, "gag", now) - PLAIN_STRENGTH + pumped + pulled;
}

/** What a closed hood adds, and what the notches of the collar do. */
export function fxRestraints(state: GagState, worn: Record<Restraint, boolean>, now: number): Restraint[] {
    const tight = state.collar ? state.collarTight ?? 0 : 0;
    const notches = Object.entries(state.collarFx?.notches ?? {}).flatMap(([notch, key]) => Number(notch) <= tight ? [key] : []);
    const stage = worn.hood || worn.sack || notches.includes("hood") ? fxOn(state, "hood", now)?.choice : undefined;
    return [
        ...stage === "eyes" || stage === "closed" ? ["blindfold" as const] : [],
        ...stage === "closed" ? ["earmuffs" as const, "muffled" as const] : [],
        ...notches.filter(key => RESTRAINTS.includes(key))
    ];
}

/** The piece that has to come off first, in an order that is this wearer's own until everything is off. */
export function nextInOrder(state: GagState): Restraint | undefined {
    const seed = state.fx?.on?.order?.at;
    if (seed === undefined) return undefined;
    const place = (key: Restraint) => seededRandom(`${seed}:${key}`)();
    return RESTRAINTS.filter(key => state.restraints[key]).sort((a, b) => place(a) - place(b))[0];
}

/** Why a piece can't come off yet, if something here holds it. */
export function heldBy(state: GagState, key: Restraint, now: number): string | undefined {
    const { fx } = state;
    if (!fx) return undefined;
    const name = RESTRAINT_NAMES[key];
    const knots = fx.knots?.[key]?.left ?? 0;
    if (knots > 0) return `${name}: ${knots} knot${knots === 1 ? "" : "s"} still tied. !untie shows the next one.`;
    const buckles = fx.buckles?.[key]?.left ?? 0;
    if (buckles > 0) return `${name}: ${buckles} buckle${buckles === 1 ? "" : "s"} still closed. !unbuckle ${key} opens the next one.`;
    const tangled = (fx.tangled?.[key] ?? 0) - now;
    if (tangled > 0) return `${name} went on in a hurry and is tangled: another ${formatDuration(tangled)}.`;
    if (fxOn(state, "order", now) && nextInOrder(state) !== key) return `${name} won't come off yet: something else has to go first.`;
    return undefined;
}

const without = <K extends string, V>(all: Partial<Record<K, V>> | undefined, key: K): Partial<Record<K, V>> | undefined => {
    if (!all || !(key in all)) return all;
    const { [key]: _, ...rest } = all as Record<K, V>;
    return Object.keys(rest).length ? rest as unknown as Partial<Record<K, V>> : undefined;
};

/** a cursed piece starts counting down the moment it comes off */
const cursedOff = (fx: Fx, key: Restraint, now: number): Partial<Fx> => {
    const curse = fx.cursed?.[key];
    return curse && (curse.until === undefined || now < curse.until) ? { cursed: { ...fx.cursed, [key]: { ...curse, back: now + curse.ms } } } : {};
};

/** a curse is near its end when this share of it is left, or this little time */
const NEAR_SHARE = 0.1;
const NEAR_MS = 5 * MINUTE;
/** A mark for each curse, and whether it glows because it is nearly over. */
export function curseMarks(state: GagState, now: number): boolean[] {
    const near = (until: number | undefined, at?: number) => until !== undefined && until - now <= Math.max(NEAR_MS, at === undefined ? 0 : (until - at) * NEAR_SHARE);
    return [
        ...state.curse && now < state.curse.until ? [near(state.curse.until)] : [],
        ...Object.values(state.fx?.cursed ?? {}).filter(one => one.until === undefined || now < one.until).map(one => near(one.until, one.at))
    ];
}

/** What is remembered when a piece goes on or comes off. */
export function pieceMoved(state: GagState, key: Restraint, on: boolean, now: number): GagState {
    const { fx } = state;
    if (!fx) return state;
    if (!on) {
        const next: Fx = {
            ...fx, steps: without(fx.steps, key), strained: without(fx.strained, key), knots: without(fx.knots, key),
            buckles: without(fx.buckles, key), tangled: without(fx.tangled, key), ...cursedOff(fx, key, now), ...fx.fit?.piece === key ? { fit: undefined } : {}
        };
        return { ...state, fx: next };
    }
    let next: Fx = { ...fx, lastOn: now, ...fx.cursed?.[key]?.back ? { cursed: { ...fx.cursed, [key]: { ...fx.cursed[key]!, back: undefined } } } : {} };
    const memory = fxOn(state, "memory", now);
    if (memory) {
        const wears = (fx.wears?.[key] ?? 0) + 1;
        next = { ...next, wears: { ...fx.wears, [key]: wears } };
        const steps = Math.floor(wears / Math.max(1, memory.count ?? 5));
        if (steps) next = { ...next, steps: { ...next.steps, [key]: steps } };
    }
    const hurry = fxOn(state, "tangled", now);
    if (hurry && fx.lastOn !== undefined && now - fx.lastOn < timeOf("tangled", hurry)) next = { ...next, tangled: { ...next.tangled, [key]: now + timeOf("tangled", hurry, 1) } };
    return { ...state, fx: next };
}

/** A piece a step tighter or looser. */
export function stepped(state: GagState, key: Restraint, by: number): GagState {
    const steps = Math.max(0, (state.fx?.steps?.[key] ?? 0) + by);
    return { ...state, fx: { ...state.fx, steps: steps ? { ...state.fx?.steps, [key]: steps } : without(state.fx?.steps, key) } };
}

/** The sign on a roped-off channel. */
export const ropedOff = (state: GagState, ids: readonly (string | undefined)[]) => state.fx?.ropes?.find(rope => ids.includes(rope.id));

/** Whether a chat is past the end of the leash. */
export function pastLeash(state: GagState, channelId: string, now: number): number | undefined {
    const leash = fxOn(state, "leash", now);
    if (!leash) return undefined;
    const reach = leash.count ?? 3;
    const chats = state.collarFx?.reach ?? [];
    return chats.length >= reach && !chats.includes(channelId) ? reach : undefined;
}

/** A chat you spoke in counts towards how far the leash reaches. */
export function reached(state: GagState, channelId: string, now: number): GagState {
    const chats = state.collarFx?.reach ?? [];
    return channelId && fxOn(state, "leash", now) && !chats.includes(channelId) ? { ...state, collarFx: { ...state.collarFx, reach: [...chats, channelId] } } : state;
}

/** Sending takes two presses while the collar and cuffs are chained together. */
export const chained = (state: GagState, worn: Record<Restraint, boolean>, now: number) =>
    !!state.collar && !!fxOn(state, "joined", now) && (worn.cuffs || worn.heavycuffs || worn.shackles);

/** The metal pieces, which is what makes chains heavy. */
export const METAL: readonly Restraint[] = ["cuffs", "heavycuffs", "shackles", "spreader", "chastity"];
export const metalWorn = (state: GagState, worn: Record<Restraint, boolean>) =>
    METAL.filter(key => worn[key]).length + (state.collar && (state.collarLevel === "steel" || state.collarStyle === "chain") ? 1 : 0);

/** Every strike there is to work off, for the marks on the collar. */
export const strikeMarks = (state: GagState, now: number) =>
    fxOn(state, "notches", now) ? (state.lock?.strikes ?? 0) + (state.conduct?.strikes ?? 0) : 0;

const VOICES: Record<string, [title: string, before: string]> = {
    soft: ["Your collar whispers", "Easy now."], strict: ["Your collar", "Listen."], playful: ["Your collar giggles", "Guess what!"], cold: ["Collar notice", ""]
};
/** A notice as the collar says it. */
export function voiced(state: GagState, title: string, body: string, now: number): { title: string; body: string; } {
    const voice = VOICES[fxOn(state, "voice", now)?.choice ?? ""];
    return voice ? { title: `${voice[0]} (${title})`, body: [voice[1], body].filter(Boolean).join(" ") } : { title, body };
}

/** Whether a kind of collar has been earned yet, on a collar with a path. */
export function pathLeft(state: GagState, level: string, now: number): number {
    const path = state.collarFx?.path;
    if (!path || !state.collar || (level !== "steel" && level !== "custom")) return 0;
    const days = state.collarDays?.[state.collar];
    const worn = Math.max(days?.ms ?? 0, 0) || Math.max(0, now - (state.collarStart ?? now));
    return Math.max(0, (level === "steel" ? path.steelMs : path.customMs) - worn);
}

/** a row of filled and open dots */
export const dots = (done: number, of: number) => of > 20 ? `${done} of ${of}` : "●".repeat(Math.min(done, of)) + "○".repeat(Math.max(0, of - done));
