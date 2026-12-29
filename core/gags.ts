/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { punctuate, QUIET_GAGS, spellNumbers } from "./mouth";
import { antiCheat, isVowel, matchCase, seededRandom, splitProtected, withoutEmoji } from "./text";
import { CORSET_WORDS, CustomGag, FULL_INTENSITY, MAX_INTENSITY, MAX_LAYERS, MAX_STACK, Restraints } from "./types";

export interface GagContext {
    /** true when this letter or word should be affected at the current intensity */
    hit(): boolean;
    /** 0 to 1, how strong the gag is */
    level: number;
    rng(): number;
    custom: CustomGag;
    vocabulary: ReadonlySet<string>;
    /** letter rules a keyholder made, for the built gag */
    letterRules?: [from: string, to: string][];
}

export interface Gag {
    id: string;
    label: string;
    description: string;
    /** rewrites one stretch of ordinary text; links, pings and emoji never get here */
    apply(text: string, ctx: GagContext): string;
    /** runs once on the finished message */
    finish?(text: string): string;
    /** mirrors the order of the whole message */
    reverses?: boolean;
    /** says one of these instead of anything you wrote */
    lines?: readonly string[];
}

/** What a drone is programmed to say. */
export const DRONE_LINES = [
    "Toy is free to be used.",
    "Drone will listen to master.",
    "Drone obeys.",
    "This unit is ready for instructions.",
    "Toy exists to please.",
    "Drone has no words of its own.",
    "Awaiting master's command.",
    "Obedience protocol active.",
    "Toy is happy to serve.",
    "This unit belongs to its owner.",
    "Drone is being good.",
    "Thinking is not required. Drone obeys.",
    "Toy will behave.",
    "Unit online and ready to serve.",
    "Drone thanks master for the programming.",
    "Compliance confirmed.",
    "Toy waits quietly for its owner.",
    "Drone requests a new order.",
    "This unit does as it is told.",
    "Good toys stay quiet. Toy is a good toy."
] as const;

const WORD = /\p{L}[\p{L}\p{M}'’]*/gu;

const words = (text: string, ctx: GagContext, fn: (word: string) => string) =>
    text.replace(WORD, word => ctx.hit() ? fn(word) : word);

const letters = (text: string, ctx: GagContext, fn: (ch: string) => string) =>
    text.replace(/\p{L}/gu, ch => ctx.hit() ? fn(ch) : ch);

const vowelsTo = (replacement: string) => (text: string, ctx: GagContext) =>
    letters(text, ctx, ch => isVowel(ch) ? matchCase(replacement, ch) : ch);

const pick = <T>(list: T[], ctx: GagContext) => list[Math.floor(ctx.rng() * list.length)];

/** Drops a noise into some of the gaps between words. Never touches line breaks. */
const interject = (text: string, ctx: GagContext, noises: string[], chance: number) =>
    text.replace(/ +/g, gap => ctx.rng() < chance * ctx.level ? ` ${pick(noises, ctx)} ` : gap);

/** for the gags in style packs: the same tools the built-in ones are made with */
export const interjectNoises = interject;
export const swapWords = (text: string, ctx: GagContext, noises: string[]) => words(text, ctx, word => matchCase(pick(noises, ctx), word));
export function swapLetters(text: string, ctx: GagContext, pairs: [from: string, to: string][]): string {
    if (!pairs.length) return text;
    // longest first and in one pass, so one swap never rewrites another's output
    const sorted = [...pairs].sort((a, b) => b[0].length - a[0].length);
    return text.replace(new RegExp(sorted.map(([from]) => from).join("|"), "giu"), found => ctx.hit()
        ? matchCase(sorted.find(([from]) => from.toLowerCase() === found.toLowerCase())![1], found) : found);
}

const animal = (id: string, label: string, noises: string[]): Gag => ({
    id, label,
    description: `Words become ${noises.join(", ")}`,
    apply: (text, ctx) => words(text, ctx, word => matchCase(pick(noises, ctx), word))
});

const lisp = (text: string, ctx: GagContext) => text.replace(/sh|ss|[szx]/gi, found =>
    ctx.hit() ? matchCase(found.toLowerCase() === "x" ? "kth" : "th", found) : found);

function consonantSwap(table: Record<string, string>) {
    return (text: string, ctx: GagContext) => letters(text, ctx, ch => {
        const swap = table[ch.toLowerCase()];
        return swap === undefined ? ch : matchCase(swap, ch);
    });
}

export const GAGS: Gag[] = [
    { id: "muffled", label: "Muffled", description: "Vowels become m", apply: vowelsTo("m") },
    { id: "bubble", label: "Bubble", description: "Vowels become h", apply: vowelsTo("h") },
    {
        id: "muted", label: "Muted", description: "Every word becomes mmm...",
        apply: (text, ctx) => words(text, ctx, word => matchCase("mmm...", word))
    },
    {
        id: "gobble", label: "Gobbler", description: "Scrambled mmm",
        apply: (text, ctx) => words(text, ctx, word => {
            const chars = [...word].map(ch => isVowel(ch) ? "w" : ch);
            return chars.length > 3 ? `${chars[0]}mm${chars[chars.length - 1]}` : matchCase("mmm", word);
        })
    },
    {
        id: "uwu", label: "UwU", description: "w, w everywhere",
        apply: consonantSwap({ r: "w", l: "w" }),
        finish: text => `${text} ~ uwu`
    },
    {
        id: "loose", label: "Loose", description: "Stretched vowels",
        apply: (text, ctx) => letters(text, ctx, ch => isVowel(ch) ? ch + ch.toLowerCase().repeat(2) : ch)
    },
    {
        id: "cat", label: "Cat", description: "Nya~",
        apply: (text, ctx) => text.replace(/(?<=\S)[^\S\n]+(?=\S)/g, gap => ctx.hit() ? " nya~ " : gap),
        finish: text => `${text} meow!`
    },
    {
        id: "dildo", label: "Dildo", description: "Mmph...",
        apply: (text, ctx) => words(text, ctx, word => matchCase("mmph...", word))
    },
    {
        id: "reverse-dildo", label: "Reverse-Dildo", description: "Reversed and muffled",
        reverses: true,
        // graphemes rather than UTF-16 units, so emoji survive being turned around
        apply: (text, ctx) => {
            const graphemes = [...new Intl.Segmenter().segment(text)].map(s => s.segment).reverse();
            return vowelsTo("m")(graphemes.join(""), ctx);
        }
    },
    {
        id: "ball", label: "Ball gag", description: "Lips and tongue get in the way, half readable",
        apply: consonantSwap({ b: "m", p: "m", f: "m", v: "m", w: "m", t: "h", d: "h", s: "h", z: "h", c: "h", j: "h", l: "w", r: "w" })
    },
    {
        id: "ring", label: "Ring gag", description: "Vowels get through, consonants are lost",
        apply: (text, ctx) => words(text, ctx, word => {
            const vowels = [...word].filter(isVowel).join("").toLowerCase();
            return matchCase(vowels ? (isVowel(word[0]) ? vowels : `h${vowels}`) : "ah", word);
        })
    },
    { id: "bit", label: "Bit / retainer", description: "A lisp", apply: lisp },
    {
        id: "tape", label: "Tape", description: "mmph noises as long as each word",
        apply: (text, ctx) => words(text, ctx, word =>
            matchCase("mmph".repeat(Math.ceil(word.length / 4)).slice(0, word.length), word))
    },
    {
        id: "mask", label: "Mask", description: "Muffled, with heavy breathing",
        apply: (text, ctx) => interject(vowelsTo("m")(text, ctx), ctx, ["*hff*", "*hhff*"], 0.25)
    },
    {
        id: "pacifier", label: "Pacifier", description: "Baby talk",
        apply: (text, ctx) => {
            const soft = text.replace(/th/gi, found => ctx.hit() ? matchCase("d", found) : found);
            return interject(consonantSwap({ r: "w", l: "w" })(soft, ctx), ctx, ["*suck*"], 0.2);
        }
    },
    {
        id: "drone", label: "Drone", description: "Says a programmed line instead of your words",
        apply: text => text,
        lines: DRONE_LINES
    },
    animal("dog", "Dog", ["woof", "ruff", "arf"]),
    animal("cow", "Cow", ["moo", "mooo", "moooo"]),
    animal("bunny", "Bunny", ["squeak", "eep", "squee"]),
    animal("duck", "Duck", ["quack", "quek"]),
    {
        id: "stutter", label: "Stutter", description: "S-stumbles over words",
        apply: (text, ctx) => words(text, ctx, word => ctx.rng() < 0.6 ? `${word[0]}-${word}` : word)
    },
    {
        id: "hiccups", label: "Hiccups", description: "Interrupted by *hic*",
        apply: (text, ctx) => interject(text, ctx, ["*hic*"], 0.4)
    },
    {
        id: "breathless", label: "Breathless", description: "Pauses... between... words",
        apply: (text, ctx) => text.replace(/(?<=\p{L}) +/gu, gap => ctx.hit() ? "... " : gap)
    },
    {
        id: "redacted", label: "Redacted", description: "Random words are blacked out",
        apply: (text, ctx) => text.replace(WORD, word => ctx.rng() < 0.7 * ctx.level ? "▇".repeat(word.length) : word)
    },
    {
        id: "vocabulary", label: "Vocabulary lock", description: "Only words on your list get through",
        apply: (text, ctx) => text.replace(WORD, word =>
            ctx.vocabulary.has(word.toLowerCase()) ? word : matchCase("mmph", word))
    },
    {
        id: "emoji", label: "Emoji speech", description: "Words become emoji",
        apply: (text, ctx) => words(text, ctx, () => pick(["😶", "🤐", "🥴", "😵", "🙊", "💬", "❓", "🫢"], ctx))
    },
    {
        id: "piglatin", label: "Pig latin", description: "Igpay atinlay",
        apply: (text, ctx) => words(text, ctx, word => {
            const chars = [...word];
            const at = chars.findIndex(isVowel);
            const moved = at > 0 ? `${chars.slice(at).join("")}${chars.slice(0, at).join("")}ay` : `${word}${at === 0 ? "yay" : "ay"}`;
            return matchCase(moved.toLowerCase(), word);
        })
    },
    {
        id: "parrot", label: "Parrot", description: "Repeats your last word",
        apply: text => text,
        finish: text => {
            const last = text.match(WORD)?.pop();
            return last ? `${text} ${last}, ${last}!` : text;
        }
    },
    {
        id: "whisper", label: "Whisper", description: "Tiny, quiet text",
        apply: (text, ctx) => letters(text, ctx, ch => ch.toLowerCase()),
        // "-#" is Discord's small text; any heading or quote mark in front would defeat it
        finish: text => text.split("\n").map(line => line.trim() ? `-# ${line.replace(/^(?:-#|#{1,3}|>)\s+/, "")}` : line).join("\n")
    },
    {
        id: "spoiler", label: "Spoiler", description: "Everything hidden behind a spoiler",
        apply: text => text,
        finish: text => `||${text.replaceAll("||", "")}||`
    },
    {
        id: "inflatable", label: "Inflatable gag", description: "Swells with every message, eases with silence",
        apply: (text, ctx) => interject(vowelsTo("m")(text, ctx), ctx, ["*pff*"], 0.15)
    },
    {
        id: "panel", label: "Panel gag", description: "Only first letters get out",
        apply: (text, ctx) => words(text, ctx, word => {
            const [first, ...rest] = [...word];
            return first + "m".repeat(Math.min(2, rest.length));
        })
    },
    {
        id: "pony", label: "Pony bit", description: "A lisp, with snorts",
        apply: (text, ctx) => interject(lisp(text, ctx), ctx, ["*snort*", "*huff*"], 0.45)
    },
    {
        id: "latex", label: "Latex hood", description: "Muffled, with heavy breathing",
        apply: (text, ctx) => interject(vowelsTo("mm")(text, ctx), ctx, ["*hhhfff*", "*sssh*", "*creak*"], 0.5)
    },
    animal("muzzle", "Muzzle", ["grr", "grrr", "hnn", "whrr", "*whine*"]),
    {
        id: "cleave", label: "Cleave gag", description: "Words run together, muffled",
        apply: (text, ctx) => vowelsTo("m")(text, ctx).replace(/(?<=\p{L}) +(?=\p{L})/gu, gap => ctx.rng() < 0.7 * ctx.level ? "" : gap)
    },
    {
        id: "stuffed", label: "Stuffed gag", description: "Long muffled noises",
        apply: (text, ctx) => words(text, ctx, word =>
            matchCase(`${"m".repeat(Math.min(6, word.length + 1))}${ctx.rng() < 0.4 ? "ff" : ""}${ctx.rng() < 0.2 ? "h" : ""}`, word))
    },
    {
        id: "doll", label: "Doll voice", description: "Flat and polite, ending in a click",
        apply: text => text.toLowerCase().replace(/[!?]/g, "").replace(/\b(i am|i['’]m|myself|mine|my|me|i)\b/g, found =>
            found === "i am" || /^i['’]/.test(found) ? "this doll is" : found === "my" || found === "mine" ? "this doll's" : "this doll"),
        finish: text => `${text} *click*`
    },
    {
        id: "mime", label: "Mime", description: "Words become gestures",
        apply: (text, ctx) => {
            let last = "";
            return words(text, ctx, () => {
                // never the same gesture twice running
                last = pick(["*nods*", "*points*", "*shrugs*", "*waves*", "*tilts head*", "*gestures*"].filter(g => g !== last), ctx);
                return last;
            });
        }
    },
    {
        id: "drowsy", label: "Drowsy", description: "Slurred and trailing off",
        apply: (text, ctx) => interject(letters(text, ctx, ch => isVowel(ch) && ctx.rng() < 0.5 ? ch + ch.toLowerCase() : ch)
            .replace(/s(?!h)/g, "sh"), ctx, ["*yawn*", "…"], 0.3),
        finish: text => `${text}…`
    },
    {
        id: "hum", label: "Hum gag", description: "Words come out as hums with the same rhythm",
        apply: (text, ctx) => words(text, ctx, word => matchCase(word.length <= 2 ? "mm" : word.length <= 4 ? "hmm" : "hmmmm", word))
    },
    {
        id: "echo", label: "Echo gag", description: "The last word repeats and fades",
        apply: text => text,
        finish: text => text.replace(/\p{L}+(?=[^\p{L}]*$)/u, word => {
            const part = (share: number) => word.slice(0, Math.ceil(word.length * share));
            return `${word}.. ${part(0.66)}.. ${part(0.33)}..`;
        })
    },
    {
        id: "built", label: "Their gag", description: "The letter rules a keyholder made",
        apply: (text, ctx) => {
            // with no rules made yet it would gag nothing at all
            if (!ctx.letterRules?.length) return vowelsTo("m")(text, ctx);
            return swapLetters(text, ctx, ctx.letterRules);
        }
    },
    {
        id: "yawn", label: "Yawning", description: "Long vowels and big yawns",
        apply: (text, ctx) => interject(text.replace(/[aeiou](?=\p{L}?(?!\p{L}))/giu, ch => ctx.hit() ? ch + ch.toLowerCase().repeat(2) : ch),
            ctx, ["*yaaawn*"], 0.25),
        finish: text => `${text} *yaaawn*`
    },
    {
        id: "robot", label: "Robot stutter", description: "Loud, glitching, with a buzz",
        apply: (text, ctx) => interject(words(text, ctx, word => {
            const loud = word.toUpperCase();
            return ctx.rng() < 0.45 ? `${loud.slice(0, 2)}-${loud.slice(0, 2)}-${loud}` : loud;
        }), ctx, ["*bzzt*"], 0.2),
        finish: text => `${text} *beep*`
    },
    {
        id: "singsong", label: "Sing-song", description: "Everything comes out as a little tune",
        apply: (text, ctx) => words(text, ctx, word => ctx.rng() < 0.5 ? `${word}~` : `${word}${word.slice(-1).toLowerCase()}`),
        finish: text => `♪ ${text} ♪`
    },
    {
        id: "custom", label: "Custom", description: "Your own swaps and filler sounds",
        apply: (text, ctx) => {
            // with nothing set up this would gag nothing at all
            if (!ctx.custom.swaps.length && !ctx.custom.fillers.length) return vowelsTo("m")(text, ctx);
            let out = text;
            if (ctx.custom.swaps.length) {
                // longest first and in one pass, so one swap never rewrites another's output
                const swaps = [...ctx.custom.swaps].sort((a, b) => b[0].length - a[0].length);
                const pattern = new RegExp(swaps.map(([from]) => from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "gi");
                out = out.replace(pattern, found => {
                    if (!ctx.hit()) return found;
                    const swap = swaps.find(([from]) => from.toLowerCase() === found.toLowerCase());
                    // a letter whose small form is written otherwise matches the pattern and no swap
                    return swap ? matchCase(swap[1], found) : found;
                });
            }
            return ctx.custom.fillers.length ? interject(out, ctx, ctx.custom.fillers, 0.25) : out;
        }
    }
];

export const MYSTERY = "mystery";
const BUILT_IN: ReadonlySet<string> = new Set([...GAGS.map(g => g.id), MYSTERY]);
const ids = new Set(BUILT_IN);
/** every name a gag can be asked for by, those of your style packs included */
export const GAG_IDS: ReadonlySet<string> = ids;

/** the gags your style packs added */
let packGags: Gag[] = [];

/** Takes the place of the gags that came from packs. One that is worn while its pack goes away gags like a muffled one. */
export function setPackGags(gags: Gag[]) {
    packGags = gags.filter(gag => !BUILT_IN.has(gag.id));
    ids.clear();
    for (const id of [...BUILT_IN, ...packGags.map(gag => gag.id)]) ids.add(id);
}

/** every gag there is to choose from */
export const allGags = (): Gag[] => packGags.length ? [...GAGS, ...packGags] : GAGS;

export const getGag = (id: string) => GAGS.find(g => g.id === id) ?? packGags.find(g => g.id === id);

/** Turns requested gag names into the layers actually worn. A mystery gag is decided here, once. */
export function resolveLayers(requested: string[], fallback: string, rng: () => number = Math.random) {
    let hidden = false;
    const layers = (requested.length ? requested : [fallback]).slice(0, MAX_LAYERS).map(id => {
        if (id !== MYSTERY) return getGag(id) ? id : "muffled";
        hidden = true;
        // the vocabulary and custom gags depend on the wearer's own lists, so they are never rolled
        const pool = GAGS.filter(g => g.id !== "vocabulary" && g.id !== "custom" && g.id !== "built");
        return pool[Math.floor(rng() * pool.length)].id;
    });
    return { layers, hidden };
}

/** What the steps above full strength add. Each one keeps everything below it. */
const SEVERITY: [at: number, label: string, apply: (text: string, ctx: GagContext, intensity: number) => string][] = [
    [6, "noises between words", (text, ctx) => interject(text, ctx, ["mmf", "nnh"], 0.35)],
    [7, "no capitals or punctuation", text => text.toLowerCase().replace(/[.,;:!?"]/g, "")],
    [8, "words get swallowed", (text, ctx) => text.replace(WORD, word => ctx.rng() < 0.3 ? "…" : word)],
    [9, "every word clipped", text => text.replace(WORD, word => [...word].slice(0, 3).join(""))],
    [10, "nothing but m", text => text.replace(WORD, word => "m".repeat(Math.min(3, word.length)))]
];

export const intensityLabel = (intensity: number) => {
    const extra = SEVERITY.find(([at]) => at === intensity)?.[1];
    return `Intensity ${intensity}${extra ? `: ${extra}` : intensity === FULL_INTENSITY ? ": fully garbled" : ""}`;
};

export interface GarbleOptions {
    layers: string[];
    intensity: number;
    /** anti-cheat on, code blocks no longer exempt */
    strict?: boolean;
    mitts?: boolean;
    /** how often mitts miss a key, out of 1 */
    typos?: number;
    /** only the first CORSET_WORDS words get out, or as many as corsetWords says */
    corset?: boolean;
    corsetWords?: number;
    /** no capitals, no exclamation marks */
    meek?: boolean;
    noEmoji?: boolean;
    /** a drone's programmed lines, when its holder wrote some */
    droneLines?: string[];
    custom?: CustomGag;
    vocabulary?: string[];
    letterRules?: [from: string, to: string][];
    /** words left readable */
    keep?: string[];
    /** numbers are said as words first, and sentence marks sound like the gag */
    numbers?: boolean;
    punctuation?: boolean;
    /** levels added by a tired mouth */
    tired?: number;
    /** gags under which code blocks and links are garbled as well */
    reach?: string[];
    /** how many words marked "~like" this may come out clearly */
    clear?: number;
}

/** a word the wearer marks to say clearly: on its own, "~" in front, and short */
export const CLEAR_WORD = /(?<!\S)~(\p{L}[\p{L}'’]{0,19})(?![\p{L}\p{M}'’~])/gu;

/** the restraints that change the text itself */
export const textRestraints = ({ mitts, corset, meek, blankface }: Restraints) =>
    ({ mitts, corset, meek, noEmoji: blankface });


const NEIGHBOURS: Record<string, string> = {
    q: "wa", w: "qes", e: "wrd", r: "etf", t: "ryg", y: "tuh", u: "yij", i: "uok", o: "ipl", p: "o",
    a: "qsz", s: "adw", d: "sfe", f: "dgr", g: "fht", h: "gjy", j: "hku", k: "jli", l: "ko",
    z: "ax", x: "zcs", c: "xvd", v: "cbf", b: "vng", n: "bmh", m: "nj"
};

function mittTypos(text: string, rng: () => number, chance = 0.15): string {
    return text.replace(/[a-z]/gi, ch => rng() < chance ? matchCase(pick(NEIGHBOURS[ch.toLowerCase()].split(""), { rng } as GagContext), ch) : ch);
}

/** Custom emoji that stand for a single letter can spell a sentence straight past a gag. */
export function isLetterEmoji(name: string): boolean {
    const core = name.replace(/[\d_]+/g, "");
    return core.length === 1 || /^(?:letter|alpha|font|regional|regionalindicator)[a-z]$/i.test(core);
}

export function garble(input: string, options: GarbleOptions): string {
    let text = options.noEmoji ? withoutEmoji(input) : input;
    const kept = options.corset ? new RegExp(`^(?:\\s*\\S+){0,${options.corsetWords ?? CORSET_WORDS}}`).exec(text)![0] : text;
    const cut = kept.length < text.trimEnd().length;
    if (cut) text = kept;

    const layers = options.layers.slice(0, MAX_STACK).map(id => getGag(id) ?? getGag("muffled")!);
    const intensity = Math.min(MAX_INTENSITY, Math.max(1, options.intensity + (options.tired ?? 0)));
    const level = Math.min(FULL_INTENSITY, intensity) / FULL_INTENSITY;
    const rng = seededRandom(text);
    const ctx: GagContext = {
        level,
        rng,
        hit: () => level >= 1 || rng() < level,
        custom: options.custom ?? { swaps: [], fillers: [] },
        vocabulary: new Set((options.vocabulary ?? []).map(w => w.toLowerCase())),
        letterRules: options.letterRules
    };

    const finish = (body: string) => layers.reduce((out, gag) => gag.finish ? gag.finish(out) : out, body);

    // a drone speaks its own line, clearly, whatever else is worn: only pings, links and the like are kept
    const spoken = layers.find(gag => gag.lines)?.lines;
    if (spoken) {
        // lines the collar's holder wrote take the place of the built-in ones
        const lines = options.droneLines?.length ? options.droneLines : spoken;
        const kept = splitProtected(text, false)
            .filter(s => s.protected && !isLetterEmoji(/^<a?:(\w+):\d+>$/.exec(s.text)?.[1] ?? "none"))
            .map(s => s.text);
        return finish([...kept, pick([...lines], ctx)].join(" "));
    }

    let segments = splitProtected(text, !options.strict);
    if (options.strict) {
        segments = segments.map(s => {
            if (!s.protected) return { ...s, text: antiCheat(s.text) };
            const emoji = /^<a?:(\w+):\d+>$/.exec(s.text);
            return emoji && isLetterEmoji(emoji[1]) ? { ...s, text: "" } : s;
        });
    }

    // some gags reach further, when their wearer said so: into code and links, never into pings and emoji
    if (options.reach?.some(id => layers.some(gag => gag.id === id)))
        segments = segments.map(s => s.protected && /^(?:`|<?https?:)/.test(s.text) ? { ...s, protected: false } : s);
    if (options.numbers && layers.some(gag => !QUIET_GAGS.has(gag.id)))
        segments = segments.map(s => s.protected ? s : { ...s, text: spellNumbers(s.text) });

    // kept words are set aside like links, so no layer reaches them
    const keep = (options.keep ?? []).filter(Boolean).map(word => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    if (keep.length) {
        const kept = new RegExp(`((?<!\\p{L})(?:${keep.join("|")})(?!\\p{L}))`, "giu");
        segments = segments.flatMap(s => s.protected ? [s] : s.text.split(kept).map((text, i) => ({ ...s, text, protected: i % 2 === 1 })));
    }

    // marked words are set aside the same way, one at a time, so the same word elsewhere is still gagged
    let { clear } = options;
    if (clear !== undefined) segments = segments.flatMap(s => s.protected ? [s] : s.text.split(CLEAR_WORD).map((text, i) => {
        const marked = i % 2 === 1;
        return { ...s, text, protected: marked && clear!-- > 0 };
    }));

    for (const gag of layers) {
        segments = segments.map(s => s.protected ? s : { ...s, text: gag.apply(s.text, ctx) });
        if (gag.reverses) segments.reverse();
    }
    const loudest = layers.at(-1)?.id;
    if (options.punctuation && loudest) segments = segments.map(s => s.protected ? s : { ...s, text: punctuate(s.text, loudest) });
    for (const [at, , apply] of SEVERITY) {
        if (intensity >= at) segments = segments.map(s => s.protected ? s : { ...s, text: apply(s.text, ctx, intensity) });
    }
    if (options.mitts) segments = segments.map(s => s.protected ? s : { ...s, text: mittTypos(s.text, rng, options.typos) });
    if (options.meek) segments = segments.map(s => s.protected ? s : { ...s, text: s.text.toLowerCase().replaceAll("!", "") });

    // the dots go on before the finishers, so they end up inside a spoiler or small text
    const body = segments.map(s => s.text).join("") + (cut ? " …" : "");
    return finish(body);
}
