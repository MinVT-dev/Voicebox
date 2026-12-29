/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// What gets said in chat: help pages, the status card, the log and the control board. Most people
// reading these don't run the plugin, so it is all plain Discord formatting.

import { allowanceNow, talkLeft, usedToday } from "./budget";
import { careLines, stickerLine } from "./companion";
import { condLine } from "./condRules";
import { drainSass, sassBar } from "./conduct";
import { allEffects, chokerLevel,effectiveRestraints, effectiveRules, pinnedTo, sentLastHour, wornGag } from "./events";
import { anniversaryLine, bedLine } from "./extras";
import { bar, bullets, ICON, meter, plural, quote, section, small, spoiler } from "./format";
import { fxLines } from "./fxAct";
import { allGags, GAGS, getGag, MYSTERY } from "./gags";
import { casualGags, cornered, describeEnd, safewordWorks, shareUntold, softGagFor, timeUntold } from "./lock";
import { cleanTitle } from "./looks";
import { meterLevel, MYSTERY_RULES } from "./pets";
import { TestResult } from "./profile";
import { describeQueued } from "./queue";
import { ROLE_NAMES } from "./roles";
import { clearLeft, kneeling } from "./speech";
import { badgesOf, cleanNickname, statusExtras, streakDays } from "./stats";
import { formatDuration, formatLong } from "./text";
import { describeToys, liveToys } from "./toys";
import {
    CLICK_LINE, COLLAR_STYLES, DAY, GagState, HeldCollar, HELP_TOPICS, HelpTopic, MAX_LAYERS, METER_FULL, MINUTE, PERMISSION_NAMES,
    Permissions, Place, Restraint, RESTRAINT_NAMES, Rules, VERSION
} from "./types";

export { HELP_TOPICS };

const NO_RULES: Rules = { forbidden: [], forbiddenAction: "block", ending: "", slowSeconds: 0, wordLimit: 0 };

/** who may use a line: a test on the permissions, and which permissions it names (none: anyone) */
type Allow = ((p: Permissions) => boolean) & { needs?: (keyof Permissions)[]; };
type Line = [allowed: Allow, text: string];

const any = (...keys: (keyof Permissions)[]): Allow => Object.assign((p: Permissions) => keys.some(k => p[k]), { needs: keys });
const PERMISSION_TITLES: Record<string, string> = { gag: "Gag", adjust: "Adjust", release: "Release", lock: "Lock", helpless: "Helpless", punish: "Punish", rules: "Rules", restrain: "Restrain", rename: "Rename", toys: "Toys", settings: "Settings" };
const needsNote = (allow: Allow) => allow.needs?.length ? `needs ${allow.needs.map(k => PERMISSION_TITLES[k] ?? k).join(" or ")}` : "";
const group = (...keys: Restraint[]) => keys.join(", ");

const TOPICS: Record<HelpTopic, { title: string; blurb: string; lines: Line[]; }> = {
    effects: {
        title: "Effects", blurb: "strength, surprises, steps, strikes",
        lines: [
            [() => true, "`!fx` shows what is on; `!fx off` clears it. Your own numbers can go after any of these:"],
            [any("restrain"), "`!fx strain`, `numb 30m`, `chains`, `steps`, `hood closed`, `ringing 1m`, `joined`, `pull`, `display 1h`, `memory 5`, `tangled 30s 5m`, `order`"],
            [any("adjust"), "`!fx slip 10m` (`!straighten`), `dust 30m`, `fog`, `back 3h`, `typing`, `attention`, `dial 1h`, `gagslip 10%` (`!pushin`)"],
            [any("gag"), "`!fx drool`, `clumsy 1h 5m`, `learn 5`, `bite 5s`; `!pump 2 10m` an inflatable gag"],
            [any("punish"), "`!fx fight 10 corner 5m`, `fitting`; `!strikes on` by kind, `!strikes speech 1: whisper; 3: corner`; `!strikecard 10 corner 10m`"],
            [any("adjust"), "`!strength all 7` (or up, down), or one: `!strength blindfold 8`"],
            [any("punish", "restrain", "gag"), "`!plan cuffs 5m-40m for 2m-10m warn`; or 10%, grow 2%, called 10%, word please; hint, anyone. `!plan` lists"],
            [any("restrain"), "`!knots cuffs 4`, `!buckles hood 3 2m`, `!fitcheck corset`"],
            [any("rules"), "`!rare 1000 some words`; `!velvet here not before chores` (or off)"],
            [() => true, "`!suggest` three that suit them now, `!surprise` picks one"],
            [any("rules", "restrain"), "A collar's: `!fx leash short`, `react`, `voice soft`, `notches`; `!path 7d 30d`, `!notch 2 meek`; also `!fx clicks`, `number 417`, `key`, `patterns`"]
        ]
    },
    scenes: {
        title: "Scenes and rituals", blurb: "scenes, rank, rituals, asking",
        lines: [
            [any("rules"), "`!scene office 30m` starts a scene (tavern, vet, crew, keep); `!scene off` ends it"],
            [() => true, "`!sayings` your role lines, `!d20` a d20, `!rank`, `!aftercare`"],
            [any("rules"), "`!checkup` starts an inspection; `!pact 1 3 5` writes a contract; `!auction`, `!bid 10m`, `!auction end`; `!answer yes` to an `!ask`"],
            [any("punish"), "`!verdict kind` (or firm) on a `!confess`; `!plead yes` or no"],
            [() => true, "Yours: `!checkup yes`, `!pact accept`, `!confess some words`, `!plead`, `!ask snack`, `!morning`, `!evening`, `!recap`, `!timeline`, `!export diary`"]
        ]
    },
    life: {
        title: "Owners and pet life", blurb: "two owners, treats, games, diary",
        lines: [
            [() => true, "`!owners` shows both owners and their days (`!owners week`, `!owners log`); `!ownerrole strict` (or soft, off) labels you"],
            [any("rules"), "`!pin your line` stays at the end of their status (or off)"],
            [() => true, "`!snooze 15m` pushes your waiting `!at` commands back; `!howareyou` asks them to answer with `!mood 4`"],
            [any("adjust"), "`!flip 10m` heads takes time off, tails adds it; `!diceduel 10m` you both roll; `!rps 10m` they answer `!rps rock`"],
            [any("punish"), "`!spank 5` gives a spank; `!book a line` writes in their punishment book (they read it with `!book`)"],
            [any("rules"), "`!uniform apron, ears, bell` sets their outfit list for today (`off` clears)"],
            [any("adjust"), "`!praisejar` adds a kind word and `!praisejar open` on a Sunday takes time off; `!treats 3` fills their treat jar"],
            [any("restrain"), "`!toybox ball` (rope, bell, bone, feather, squeaker, yarn, blanket; or off)"],
            [any("rename"), "`!licence renew` issues or renews their pet licence; `!licence` shows it"],
            [() => true, "Yours: `!treat` `!walk` `!shop` `!buy bone` `!diary a line` `!quiz` `!quests` `!kind` `!remind 1h stretch`"],
            [() => true, "`!petshow` `!level` `!badges` `!season` show how you are doing"],
            [() => true, "`!theme maid` (detective, space, keep, garden, catcafe, coven, ninja, cabin; or off) gives you three small tasks a day: `!theme done 2`"],
            [any("adjust"), "`!memory 10m` eight cards, four pairs: they flip with `!memory 3`; `!party` gives them a treat and a coin"]
        ]
    },
    gags: {
        title: "Gags", blurb: "put a gag on, change it",
        lines: [
            [any("gag"), "`!gag ball bit 30m` gag with styles and a time"],
            [any("gag"), "`!gagwheel ball cat 20m` a wheel picks one of those (any gag if you name none) and it goes on"],
            [any("gag"), "`!gagrule r=w l=w` makes your own gag, worn with `!gag built`"],
            [any("adjust"), "`!keep Mommy` words every gag leaves readable (or off)"],
            [any("rules"), "`!whisper 5` they may say five words an hour clearly, written ~like this (or off)"],
            [any("adjust"), "`!tighten` `!loosen` `!shuffle 5m` change how hard it is"],
            [any("settings"), "`!config` what you can change; `!config rules` explains each, then `!config penaltyCapMinutes 90`; `!config safeword off` while they are free"],
            [any("release"), "`!ungag` take it off"],
            [any("gag", "lock", "helpless"), `Up to ${MAX_LAYERS} styles at once: ${[...GAGS.map(gag => gag.id), MYSTERY].join(", ")}`]
        ]
    },
    locks: {
        title: "Locks", blurb: "lock, time, release",
        lines: [
            [any("lock"), "`!lock 30m cat` strict lock; with no time it waits for you"],
            [any("helpless"), "`!helpless 30m` the tighter lock"],
            [any("lock"), "Padlocks: `!lock code 4821` `!lock quota 20` `!lock ice 1h` `!lock dice 10m 1h` `!lock roulette 1h`"],
            [any("lock"), "`!lock still 1h` time only counts while they stay quiet; `!lock mirror 1h` call time is added"],
            [any("lock"), "`!spin` lets the wheel pick"],
            [any("adjust"), "`!addtime 15m` `!removetime 15m` `!roll` `!forgive`"],
            [any("adjust"), "`!task 15m say something nice` then `!approve` or `!reject`"],
            [any("release"), "`!unlock` let them out (a lock with two or three keys takes that many keyholders)"],
            [any("adjust"), "`!hidetimer on` hides the time left; the hard release still shows (or off)"],
            [any("adjust"), "`!releaseline I may come out` typed by them once the time is up (or off)"],
            [any("adjust"), "`!riddle 15m What has keys but no locks = piano` they answer with `!solve piano` to take that time off; five misses close it (`!riddle off`)"],
            [any("punish"), "`!overtime on` strikes in the last 10 minutes count double (or off)"]
        ]
    },
    wear: {
        title: "Restraints", blurb: "gear that goes on and off",
        lines: [
            [any("restrain"), "`!restrain cuffs hood on` (or off); add a time and it stays on that long"],
            [any("restrain"), `Senses: ${group("blindfold", "earmuffs", "blinkers", "hood", "shortsight", "eyesdown", "lights", "blinders")}`],
            [any("restrain"), `Hands: ${group("mitts", "cuffs", "straitjacket", "armbinder", "heavycuffs")}`],
            [any("restrain"), "`!restrain sack on` a hood, mitts and muffled ears in one; every piece going on plays an animation (`!set putOnMotion off`)"],
            [any("restrain"), `Screen: ${group("blindtype", "latehearing", "nosearch", "notyping", "bell")}`],
            [any("restrain"), `Voice: ${group("voice", "deafen", "hush", "callban", "muffled", "ptt", "talkbudget", "nocamera")}`],
            [any("restrain"), "`!volume 30` for muffled ears, `!talk 5` mic minutes an hour"],
            [any("restrain"), "`!choker 2` `!speak 30s` `!layering on` `!predicament on` `!mummify 5m`"],
            [any("adjust"), "`!blindfold 15m Stay still` darkens their window; time and line optional; `!blindfold off`"],
            [any("adjust"), "`!peek 10s` a look; `!darktimer real` or `!darktimer troll 3h` (or off); `!mute on`"],
            [any("adjust"), "On a heavy blindfold: `!torch 3 30s` a lit circle at their pointer (1-5); `!darksound heartbeat` or rain, clock (or off)"],
            [any("adjust", "restrain"), "`!deprive 15m Quiet now` blindfold, earmuffs and voice gag on one timer; `!deprive off`"],
            [any("adjust", "restrain"), "`!board` buttons you can react to"]
        ]
    },
    outfits: {
        title: "Outfits and games", blurb: "sets of gear, boxes, dares",
        lines: [
            [any("restrain"), "`!outfit maid` a saved one; `!outfit save maid` keeps what they wear"],
            [any("helpless"), "`!outfit total 30m` nearly everything, your DMs stay open"],
            [any("restrain"), "`!weekend maid` worn Saturday to Monday morning (or off)"],
            [any("restrain"), "`!pair hood mitts` come off only together (or off)"],
            [any("restrain"), "`!box 2h hood cuffs` goes on when the box opens (or off)"],
            [any("restrain"), "`!mysterybox 1h` a box with common or rare pieces inside, said when it opens (`!box off` puts it away)"],
            [any("restrain"), "`!statue 10m` silent and still, with a museum plaque (or off); `!plaque` reads it"],
            [any("adjust"), "`!hilo 10m` a die is shown and they answer `!higher` or `!lower`: right takes that off, wrong adds it (or off)"],
            [any("adjust"), "`!guessgame 20m` the timer hides and they get one `!guess 1h20m`; the closer, the more comes off (or off)"],
            [() => true, "`!ootd` what they logged wearing"],
            [any("restrain"), "`!capture 20m` captured hero: three `!escape` tries (or off)"],
            [any("adjust"), "`!double` double or nothing on the open task; they answer `!double`"],
            [any("restrain"), "`!struggle on` lets them try to get a piece off (or off)"],
            [any("restrain"), "`!roulette 3 10m` the wheel puts that many pieces on for that long; `!race 2m Please stop` a piece every 2m until they type the line (or off)"],
            [() => true, "`!inspect` every piece on, with its time"],
            [any("punish"), "`!jar 10` every 10th strike lands corner and gear (`!jar empty`, off)"],
            [any("punish", "adjust"), "`!dare 2h` stay gagged without a strike; add a second time to take off the lock"]
        ]
    },
    senses: {
        title: "Screen and senses", blurb: "what they see, hear and click",
        lines: [
            [any("restrain"), `\`!restrain <name> on\`: ${group("faceless", "narrow", "covered", "peephole", "nameshuffle", "noreactions")}`],
            [any("restrain"), `Moving: ${group("heldbottom", "slowwalk", "spotlight", "gloves", "answerpull", "stayput")}`],
            [any("restrain"), `Sound and typing: ${group("muzzledmic", "soundonly", "quietworld", "cursor", "thinkfirst", "noretype", "strikemuffle")}`],
            [any("restrain"), "`!show 5m` uncovers pictures; `!cursor paw` or chain (or off)"],
            [any("rules"), "`!sounds yes, no` what a soundboard voice may play (or off)"],
            [any("adjust"), "`!wallpaper` with a picture attached puts it behind their chats (or off)"]
        ]
    },
    speech: {
        title: "Speech", blurb: "whether and what they may say",
        lines: [
            [any("restrain"), `\`!restrain <name> on\`: ${group("sealed", "corset", "meek", "blankface", "bark", "silenced", "mayi", "spoken", "phrasebook", "review", "nopings", "shrink", "petspeak", "waxseal", "cooldown", "letterban", "vocabulary")}`],
            [any("rules"), "`!letter e` the banned letter; `!words spoon fork` what a strike can take (or off)"],
            [any("punish"), "`!repeat I am a good toy` they type it within 2m"],
            [any("restrain"), "`!allow 3` messages under mayi; `!ok 2` or `!deny 2` for review"],
            [any("rules"), "`!phrase good evening` `!unphrase good evening`"],
            [any("rules"), "`!swap yes = yes Miss` `!unswap yes` (or `!swap off`)"],
            [any("punish"), "`!kneel 10m yes Sir` one phrase only (or off)"]
        ]
    },
    move: {
        title: "Movement", blurb: "where they may go",
        lines: [
            [any("restrain"), `\`!restrain <name> on\`: ${group("spreader", "chastity", "hobble", "shackles", "isolation")}`],
            [any("restrain"), "`!leash` tie them to this channel (or off); `!tug` pull them here"],
            [any("restrain"), "`!pass` one move to another server under the spreader bar"],
            [any("punish"), "`!kennel 30m` keep them in this channel (or off)"],
            [any("punish"), "`!corner 10m` no sending at all (or off)"],
            [any("rules"), "`!bedtime 23:00-07:00` only your DMs in those hours (or off)"]
        ]
    },
    rules: {
        title: "Rules", blurb: "words, protocol, orders",
        lines: [
            [any("rules"), "`!forbid word` `!unforbid word` `!ending sir` `!title Sir`"],
            [any("rules"), "`!mytitle Sir` in your DM; `!titles Sir, Master` a new one each morning"],
            [any("rules"), "`!emoji 🐾`, `!signoff m`, `!pack kitten` (puppy, butler, silly); each takes off"],
            [any("rules"), "`!opening Yes Sir` every message starts with it (or off)"],
            [any("rules"), "`!slow 30` `!wordlimit 10` `!ration 10` `!grant 3`"],
            [any("rules"), "`!onlyif here !slow 30` a rule for one chat; or `server`, `dm` (our chat) or hours first: `!onlyif server 21:00-23:00 !ending Miss`; `!onlyif` lists them, `!onlyif off 2` removes one"],
            [any("rules"), "`!letters 500` an hour; `!curfew 23:00-07:00` (or off)"],
            [any("rules"), "`!allowance messages 100` a day, or `voice 30`, `screen 120` in minutes (or off)"],
            [any("rules"), "`!draw on` three cards each morning; `!deck hood slow` chooses them"],
            [any("rules"), "`!protocol thirdperson` (or noquestions, please)"],
            [any("rules"), "`!order your words here` `!clearorders` `!clearrules`"]
        ]
    },
    punish: {
        title: "Punishment", blurb: "strikes and what they bring",
        lines: [
            [any("punish"), "`!punish 10m hood` any restraint, or: tighten, layer, whisper, spoiler, corner, slow, wordlimit, nomedia, count, lines"],
            [any("punish"), "`!count 100` in your DM; `!lines 20 I will behave` in their panel (or off)"],
            [any("punish"), "`!wheel hood count lines` fills their wheel, `!wheel` draws one, `!wheel off` empties it"],
            [any("punish"), "`!rude` (or react 😠) when they're rude: fills the `!sass 5 corner 30m` jar (or chaos, off) and charges the `!tax 5m` on the collar (`!tax cap 30m`, off)"],
            [any("punish"), "`!conduct 1: whisper; 3: days2` is their strike ladder (days2 adds 2 collar days; collar's holder; `!conduct fade 30m`, off); `!strike` adds one and `!good` takes one back"],
            [any("punish"), "`!chaos 3` rolls 1 to 5 random effects, up to an hour; `!curse 30m` a new one every few minutes (or off)"],
            [any("punish"), "`!dares add stand on one leg` lets them take a dare for half a punishment (`!dares on`, clear, off)"]
        ]
    },
    collar: {
        title: "Collar", blurb: "yours on them, and what it does",
        lines: [
            [any("restrain"), "`!collar` puts yours on them: only you take it off, and they can't take anything else off while it's on"],
            [any("restrain"), "`!collar steel` adds choker 2, meek, third person and pings to keyholders only. Only you loosen or unlock; other keyholders can only add"],
            [any("restrain"), "`!collar leather` goes back to the plain one, `!collar off` takes it off, `!collar 1d` puts it on for less"],
            [any("restrain"), "`!coowner 123456789012345678` (their id or mention): up to two more keyholders own your collar too; `!coowner off` ends the latest"],
            [() => true, "**As its holder** (each still needs the permission behind it)"],
            [() => true, "`!attention 5m` they answer yes and your title in that chat, or take a strike or corner time"],
            [() => true, "`!greeting Good morning Sir` their first message to you each day, on its own (or off)"],
            [() => true, "`!program Drone loves master.` a line their drone gag says for them (or off)"],
            [() => true, "`!colour purple` (or #aa00ff, off) colours the collar and tints their screen"],
            [() => true, "`!nametag Bunny`, `!style velvet` (ribbon, spiked, chain), `!collar tight 2` (each takes off)"],
            [() => true, "`!tone chime` (tinkle, deep), `!tone rattle on`"],
            [() => true, "`!mode quiet` (play, formal), `!heel 10m` in your DM, `!present on`"],
            [() => true, "`!reward 2h 15m` a ring that fills without strikes and takes time off"],
            [() => true, "Full rings earn styles: gold (1), crystal (3), heart (5). `!owned on` status says whose they are"],
            [any("punish"), "`!zap` shakes their screen"],
            [() => true, "A daily report comes to you, unless they switched it off"],
            [() => true, "**How it ends**"],
            [() => true, "It stays when a lock ends. It falls off at its time limit, with their safeword if that's on (steel: see `!help bond`), or if they remove you as keyholder"]
        ]
    },
    bond: {
        title: "Making it yours", blurb: "longer, renewed, built, vowed",
        lines: [
            [any("restrain"), "`!extend 1d` keeps their collar on longer, up to their limit (7 days unless they change it)"],
            [any("restrain"), "`!renew 7d` as its holder, in its last day; they answer `!renew accept` (or off)"],
            [any("restrain"), "`!collar custom` then `!build meek nopings please choker 2 hold`: you pick its rules (or off)"],
            [any("restrain"), "`!vow I am yours` your next collar closes once they type it (or off)"],
            [() => true, "Steel stays through their safeword unless they switched that off; their own commands can't remove your collar"]
        ]
    },
    pets: {
        title: "Pet life and looks", blurb: "pet types, colours, noise",
        lines: [
            [any("restrain"), "`!pettype kitten` (puppy, bunny, doll, fox, wolf) speech, ears, tail and pointer; needs rules too (or off)"],
            [any("restrain"), "`!care on` food, water and play meters; a low one shows in how they talk (or off)"],
            [any("adjust"), "`!feed` `!water` `!play` top their care meters up"],
            [any("restrain"), "`!nap 20m` curled up and drowsy (or off)"],
            [any("rename"), "`!naming Bunny Mochi Pip` they pick one by reacting 1️⃣ 2️⃣ or 3️⃣ (or off)"],
            [any("rules"), "`!trick sit` (paw, speak, beg, roll, stay) they answer with the word; five makes it mastered"],
            [() => true, "`!passport` their pet type, tricks and favourite treat"],
            [any("restrain"), "`!meter on` an attention bar that drains in 2h; `!pet` fills it (or off)"],
            [any("restrain"), "`!noise purr` under earmuffs: or white, rain, ocean, wind, heartbeat, clock, fire (or off)"],
            [any("restrain"), "`!wear ears tail` (or off); `!gearcolour ball pink` for ball, cuffs, hood, corset, mitts, earmuffs, blindfold"],
            [any("rules"), "`!actions purrs, wiggles` one ends each of their messages (or off)"],
            [any("rules"), "`!mystery on` a hidden rule; breaking it is a strike, shown after three (or off)"],
            [() => true, "`!mycolour pink` edges your messages on their screen (or off)"]
        ]
    },
    toys: {
        title: "Toys", blurb: "buzz, smack, click and the rest",
        lines: [
            [any("toys"), "`!toy wand 3 5m` toy, strength 1-5, time (up to 30m): wand, feather, paddle, icecube, candle"],
            [any("toys"), "Add a pattern: pulse, wave, tease, random; voice (while you speak in their call), mic (while they do); typing, still"],
            [any("toys"), "`!toy` what's running; `!toy stop` yours (a collar's holder: all); `!toy mystery 3m` named when it ends"],
            [any("toys"), "`!toy clicker 30s` they type the line in time; `!clickline I am listening` (or off)"],
            [any("toys"), "`!toy surprise 20m 18:00-23:00` short random toys during a lock (or off)"],
            [any("toys"), "`!toy reward feather` for an approved task; `!toy jar paddle` when the jar fills (or off)"],
            [any("toys"), "`!teasemeter corner` fills while toys run; full brings that punishment, or `stop` (or off)"],
            [any("toys"), "`!maketoy fizz buzz frost brr, so cold`: a name, a sound (buzz smack click chime purr none), an effect (pulse jitter frost glow shake none), words (`!maketoy fizz off`)"],
            [any("toys"), "With punish too, toys work in `!punish`, the wheel and the deck"],
            [any("toys"), "Or react to one of their messages (if they allow reactions): 🪄 wand, 🪶 feather, 🏓 paddle, 🧊 ice cube, 🕯️ candle for 3m, 🛑 stops yours"],
            [any("toys"), "Their own `!toy stop` always stops everything"],
            [any("toys", "adjust"), "Their addons, only what they allowed: `!addon toy pulse` a pattern on their device (tick, pulse, wave, heartbeat, long); `!addon ntfy ping` a push to their phone; `!addon ha flash` their lights (or on, off); `!addon chaster addtime 10m` time on their real lock; `!addon openshock vibrate` their OpenShock"]
        ]
    },
    keys: {
        title: "Ownership", blurb: "names, praise, records",
        lines: [
            [() => true, "`!menu` numbered quick commands, `!menu 3` or reply with the number; `!today` what's coming"],
            [() => true, "`!at 21:00 !gag ball 1h` (or a delay like `30m`) waits, then runs as you, with what you may do then; `!when strikes 3 !corner 10m` runs at that many strikes; `!at cancel` or `!when cancel` clears yours; `!at` lists them (5 each, a day ahead at most)"],
            [() => true, "`!handover Words for the next one` leaves a note; the next keyholder reads it with `!handover` in their own DM with me"],
            [() => true, "`!macro copy name @them` gives one of your macros to another of their keyholders"],
            [() => true, "`!agree` is a second keyholder's yes to a command they listed as needing two (`!set twoPerson release, unlock`)"],
            [() => true, "Short: `!+15` `!-15` `!+1h` the timer, `!s` status on one line, `!m` menu"],
            [() => true, "Ping them, or message them directly, and their screen comes to your chat (unless they switched that off)"],
            [any("rename"), "`!petname Bunny` sets their nickname (or off)"],
            [any("rename"), "`!statustext Property of ...` sets their status (or off)"],
            [any("rename"), "`!presence idle` keeps them online, idle or dnd (or off)"],
            [any("rename"), "`!bio Property of ...` sets their About me (or off)"],
            [any("adjust"), "`!pet` praise them"],
            [any("punish"), "`!scold` tell them off"],
            [() => true, "`!log` recent events; `!status` how they are now; `!card` their collar and rules"],
            [() => true, "`!mine` the kinds of things you have set on them"],
            [() => true, "`!dash` everything now, with numbered actions; `!bed plushie` decorates their pet bed (or off)"],
            [() => true, "`!jingle trill` (up, down, knock, doorbell, purr) plays when you message them (or off)"],
            [() => true, "`!profile` their collar, badges and any scores they share; `!contract` both sides of a collar; `!month` their month in numbers; `!whatsnew`"],
            [() => true, "`!macro save bed !slow 30 ; !restrain hood on`, then `!macro bed` (`!macro delete bed`)"],
            [() => true, "`!quiet on` I react to your commands instead of replying (or off)"]
        ]
    }
};

const visible = (topic: HelpTopic, perms: Permissions) => TOPICS[topic].lines.filter(([allowed]) => allowed(perms)).map(([, text]) => text);

export const EVERY_PERMISSION = Object.fromEntries(PERMISSION_NAMES.map(name => [name, true])) as unknown as Permissions;

/** What the collar means for the one wearing it, and the switches that are theirs. */
const side = (lines: string[]) => [`## ${ICON.settings} Your side`, ...bullets(lines)].join("\n");

const OWN_COLLAR = side([
    "Your commands can't take a keyholder's collar off, and the safeword can't be switched. Steel stays through it",
    "`!set collarHolderOnly on` only the holder loosens, with leather too",
    "`!set collarReport off` no daily report to them",
    "`!set collarTag on` name your holder under gagged messages",
    "`!set noTakeBacks off` allow deleting your messages",
    "`!set pingPull off` stop being pulled to keyholders who ping you",
    "`!set collarMotion off` keep the drawing still",
    "`!keyholder remove @name` removing your holder takes the collar off"
]);

const OWN_BOND = side([
    "`!extend 1d` longer; `!renew accept` or `!renew off` answers a renewal",
    "`!colour #aa00ff` your collar colour (theirs wins); `!gearcolour hood red` your gear",
    "`!set collarMaxDays 30` how long a collar may last; `!set collarVow words` your own vow",
    "Steel stays through your safeword, and your commands can't remove a collar. Both are on; while free, `!set proofSteel off` or `!set collarLock off`",
    "`!set theme violet`, `!set hushNoise purr`, `!set ownCommands off` (on again only while free)"
]);

const OWN_TOYS = side([
    "`!toy stop` stops everything, at any time, safeword on or off",
    "`!set toyWords off` no sounds in your messages; `!set toyWordsNsfw on` in age-restricted channels too, not only keyholder DMs",
    "`!set toySounds off`, `!set toyEffects off`",
    "A real toy (beta, needs Intiface Central): `!set toyDevice on`, `!set toyDeviceStrength 30` its top, `!set toyDeviceMinutes 10` its longest run",
    "Nothing shows, sounds or moves while your screen is shared, or in excluded places"
]);

const OWN_EFFECTS = side([
    "`!untie` shows a knot's task, `!untie 12` answers it; `!unbuckle hood` opens a buckle",
    "`!fits loose` (good, tight) answers a fit check; `!odds light` (even, strong) picks your surprises",
    "`!pattern wave` guesses a toy's pattern; wipe dust off with the mouse"
]);

const OWN_SIDE: Partial<Record<HelpTopic, string>> = { effects: OWN_EFFECTS, collar: OWN_COLLAR, bond: OWN_BOND, toys: OWN_TOYS };

/** the commands on your first help page */
const FIRST_PAGE = 8;

/** how often you have used the commands a line names */
const usedIn = (line: string, usage: Record<string, number>) =>
    [...line.matchAll(/`!([a-z]+)/g)].reduce((sum, [, name]) => sum + (usage[name] ?? 0), 0);

/**
 * The wearer's own help, in three pages: the eight you use most, the rest of your commands, and what keyholders can
 * send, one topic a line. A topic shows what keyholders can send, which is what they would look up.
 */
export function ownHelp(topic?: HelpTopic, page = 1, usage: Record<string, number> = {}): string {
    if (topic) {
        const theirs = `-# What your keyholders can send\n${keyholderHelp(EVERY_PERMISSION, topic)}`;
        return OWN_SIDE[topic] ? `${theirs}\n${OWN_SIDE[topic]}` : theirs;
    }
    const own = [
        "`!status` how you are right now (`!status short` flat); `!s` on one line",
        "`!rules` everything that limits you right now",
        "`!menu` numbered quick commands; `!today` what happened and what is coming",
        "`!+15` `!-15` `!+1h` move your timer",
        "`!mood 4` how you feel, 1 to 5 (`!set shareMood on` shows the average in your status); notes: `/gag note words`, `/gag notes`",
        "`!health` is your PC enforcing? `!health live` adds this session",
        "`!set` see and change every setting",
        "`!log` what happened lately",
        "`!why` which rule stopped the last thing, who set it and when it ends",
        "`!exclude here 2h` leaves this place alone for a while (only while you're free); `!exclude off`, `!exclude list`",
        "`!bundle save weekday` keeps your settings under a name; `!bundle weekday` puts them back; `!bundle list`, `!bundle delete name` (`!set modeSchedule weekday=mon-fri, weekend=sat-sun` does it by itself)",
        `\`!permit\` \`!revoke\` what a keyholder may do: ${PERMISSION_NAMES.join(", ")}, all; or a role: \`!permit ${ROLE_NAMES.join("`, `!permit ")}\``,
        "`!keyholder add` or `remove` your keyholders; `!keyholder welcome` sends one a card to start with",
        "`!petserver on` or `off` where your pet name applies",
        "`!backup save` or `restore` your setup",
        "`!try hood` an item for 30 seconds",
        "`!card` your collar and rules; `!profile` collar, badges and scores; `!contract` both sides of your collar",
        "`!struggle hood` if a keyholder allows it; `!solve word` answers a riddle",
        "`!toy stop` stops every toy, whatever else holds you",
        "`!dodare` takes a dare to halve a punishment, `!dared` when done; `!reroll` swaps the dice once a day; `!alerts` your last alerts",
        "`!usage` the commands you use most; `!month` your month in numbers (`last` for the one before); `!whatsnew` what changed",
        "`!uniform` `!uniform tick 2` `!book` (your own list and book); `!treat` `!walk` `!shop` `!diary a line` `!quiz` `!quests` `!kind` `!remind 1h stretch` `!petshow` `!level` `!badges`: see `!help life`",
        "`!ootd black hoodie` logs your outfit; `!passport` your pet passport; `!higher` `!lower` `!guess 1h` `!double` `!escape` answer a game"
    ];
    const notes = [
        "Every command works on you too, unless your arms are bound (straitjacket, armbinder)",
        "`!safeword` ends everything. While it is switched off, your emergency code after it does (panel, Safety, set beforehand)",
        "No way past your gag: `!ending` `!opening` `!keep` `!gagrule` `!phrase` `!kneel` `!releaseline` words come from keyholders only",
        "**While gagged, locked or collared** they still work. Yours never undo more than your safeword could: switched off, they only add. A keyholder's collar stays on. `!set ownCommands off` goes back to the stricter way"
    ];
    // the ones you use most come first; where nothing was used yet, the order above stays
    const ranked = [...own].sort((a, b) => usedIn(b, usage) - usedIn(a, usage));
    const shown = Math.max(1, Math.min(3, Math.round(page)));
    const foot = (...parts: string[]) => small([`Page ${shown} of 3`, ...parts, "`!help <command>` shows one command"].join(" · "));
    if (shown === 1) return [
        `**Voicebox V${VERSION}** · your commands`,
        ...bullets(ranked.slice(0, FIRST_PAGE)),
        foot("`!help 2` the rest", "`!help 3` what keyholders can send")
    ].join("\n");
    if (shown === 2) return [
        `**Voicebox V${VERSION}** · more of your commands`,
        ...bullets([...ranked.slice(FIRST_PAGE), ...notes]),
        foot("`!help 3` what keyholders can send")
    ].join("\n");
    return [
        `**Voicebox V${VERSION}** · what keyholders can send`,
        ...bullets(HELP_TOPICS.map(t => `\`!help ${t}\` ${TOPICS[t].blurb}`)),
        foot("`!help` your own commands")
    ].join("\n");
}

/** every command as the help writes it, like "!slow 30" */
const ENTRIES = Object.values(TOPICS).flatMap(topic => topic.lines.flatMap(([allow, text]) => (text.match(/`![^`]+`/g) ?? []).map(example => ({ example: example.slice(1, -1), text, allow }))));
const EXAMPLES = [...new Set(ENTRIES.map(entry => entry.example))];
const HINT_LIMIT = 5;

/** "!help sass": one command, as a code block of its usage, what it does, and the permission it needs */
export function commandHelp(name: string): string {
    const found = ENTRIES.filter(entry => entry.example.split(" ")[0] === `!${name}`);
    if (!found.length) return `No examples for !${name} yet. \`!help <topic>\` lists what keyholders can send.`;
    const needs = [...new Set(found.flatMap(entry => entry.allow.needs ?? []))].map(k => PERMISSION_TITLES[k] ?? k);
    const said = [...new Set(found.map(entry => entry.text))].slice(0, 3);
    return [
        `**!${name}** · usage`,
        "```",
        ...new Set(found.map(entry => entry.example)),
        "```",
        ...bullets(said),
        small(needs.length ? `Needs ${needs.join(" or ")}` : "Anyone with a key may send it")
    ].join("\n");
}

/** What a keyholder might be typing: the help's examples of the commands that start like this. */
export function hints(typed: string): string[] {
    const [head = ""] = typed.trim().toLowerCase().split(/\s+/);
    if (!head.startsWith("!")) return [];
    const spaced = /\s/.test(typed.trimStart());
    return EXAMPLES.filter(example => {
        const word = example.split(" ")[0];
        return spaced ? word === head : word.startsWith(head);
    }).slice(0, HINT_LIMIT);
}

export const MENU_TITLE = "**Voicebox menu**";

/** The quick commands, and what each needs. Without permissions listed, it is the wearer's own menu. */
const MENU: [needs: (keyof Permissions)[], line: string][] = [
    [[], "!status"], [[], "!today"], [[], "!card"], [["gag"], "!gag ball 30m"], [["release"], "!ungag"],
    [["lock"], "!lock 30m"], [["adjust"], "!addtime 15m"], [["adjust"], "!removetime 15m"], [["adjust"], "!tighten"],
    [["adjust"], "!loosen"], [["restrain"], "!restrain cuffs"], [["restrain"], "!restrain hood"], [["restrain"], "!restrain blindfold"],
    [["restrain"], "!restrain earmuffs"], [["restrain"], "!extend 1d"], [["punish"], "!punish 10m"], [["punish"], "!corner 10m"],
    [["adjust"], "!pet"], [["toys"], "!toy wand 3m"], [["toys"], "!toy stop"], [[], "!rules"]
];
/** what makes no sense sent to yourself */
const NOT_ON_YOUR_MENU = new Set(["!pet"]);

export const menuFor = (perms?: Permissions) =>
    MENU.filter(([needs, line]) => perms ? needs.every(permission => perms[permission]) : !NOT_ON_YOUR_MENU.has(line)).map(([, line]) => line);

export const menuCard = (items: string[]) =>
    [`${MENU_TITLE} · answer with the number, like \`!menu 2\``, ...items.map((line, i) => `${i + 1}. ${line}`)].join("\n");

/** gear named on the one-line status before it just counts the rest */
const LINE_ITEMS = 3;

/** The status on one line, short enough for a phone. */
export function oneLine(state: GagState, place: Place, now: number): string {
    const { lock } = state;
    const soft = lock ? undefined : softGagFor(state.soft, place, now);
    const on = effectiveRestraints(state, now);
    const gear = (Object.keys(RESTRAINT_NAMES) as Restraint[]).filter(k => on[k]).map(k => k as string);
    const more = gear.length > LINE_ITEMS ? ` +${gear.length - LINE_ITEMS}` : "";
    const until = cornered(state, now);
    const left = !lock ? "" : lock.remainingMs !== null && timeUntold(lock) ? "time hidden" : lock.remainingMs === null ? "until released" : formatDuration(lock.remainingMs);
    return [
        lock ? `🔒 ${lock.level} ${left} (max ${formatDuration(lock.hardReleaseAt - now)})`
            : soft ? `🤐 gagged${soft.expiresAt ? ` ${formatDuration(soft.expiresAt - now)}` : ""}` : "not gagged",
        gear.length ? `${gear.slice(0, LINE_ITEMS).join(", ")}${more}` : "",
        until ? `corner ${formatDuration(until - now)}` : "",
        lock?.strikes ? `strikes ${lock.strikes}` : "",
        liveToys(state, now).length ? `toys ${liveToys(state, now).length}` : "",
        state.collar && state.collarUntil ? `⛓ ${formatLong(state.collarUntil - now)}` : "",
        safewordWorks(state) ? "" : "safeword off"
    ].filter(Boolean).join(" · ");
}

/** your own looks for cards: a title line, whether the pet name heads them, and extra time lines (an addon's) */
export interface Looks { title?: string; petName?: boolean; extra?: string[]; careHours?: number; }

/** the pet name as a card may show it, when you want it to */
const petIn = (state: GagState, looks: Looks) => looks.petName && state.petName ? cleanNickname(state.petName) : "";
const withPet = (title: string, state: GagState, looks: Looks) => {
    const pet = petIn(state, looks);
    return pet ? `${title} · ${pet}` : title;
};

/** What happened today and what is coming. Times only and the plugin's own notes: a box keeps its secret. */
export function todayCard(state: GagState, now: number, looks: Looks = {}): string {
    const { lock } = state;
    const today = new Date(now).toDateString();
    const happened = state.log.events.filter(e => new Date(e.at).toDateString() === today).slice(0, 8)
        .map(e => `<t:${Math.round(e.at / 1000)}:t> ${e.text}`);
    const curfew = state.keyCurfew && now < state.keyCurfew.until ? state.keyCurfew.text : "";
    const coming = [
        lock && lock.remainingMs !== null && !timeUntold(lock) ? `Timer ends ${chatTime(now + lock.remainingMs)} (paused while Discord is closed)` : "",
        lock ? `Hard release ${chatTime(lock.hardReleaseAt)}` : "",
        state.collar && state.collarUntil ? `Collar comes off ${chatTime(state.collarUntil)}` : "",
        state.renewal ? "A collar renewal is waiting for an answer: `!renew accept` or `!renew off`" : "",
        state.box ? `A box opens ${chatTime(state.box.at)}` : "",
        state.bedtime ? `Bedtime ${state.bedtime}` : "",
        curfew ? `Curfew ${curfew}` : "",
        state.weekend ? "Weekend outfit from Saturday morning" : "",
        state.draw ? "Daily draw each morning" : "",
        state.toySurprise ? `Surprise toys during a lock${state.toySurprise.hours ? `, ${state.toySurprise.hours}` : ""}` : "",
        state.queued?.length ? `A keyholder set to wait: ${describeQueued(state.queued).join("; ")}` : ""
    ].filter(Boolean);
    return [
        withPet("**Today**", state, looks),
        ...section(ICON.log, "Happened", happened.length ? happened : ["Nothing yet."]),
        ...section(ICON.calendar, "Coming", coming.length ? coming : ["Nothing planned."])
    ].join("\n");
}

/** The index, or one topic, showing only what this keyholder may use. */
export function keyholderHelp(perms: Permissions, topic?: HelpTopic): string {
    if (topic) {
        const { title, blurb, lines } = TOPICS[topic];
        const shut = lines.filter(([allow]) => !allow(perms));
        const open = visible(topic, perms);
        // the ones from the wearer's style packs, which can come and go
        const packed = topic === "gags" && open.length ? allGags().slice(GAGS.length).map(gag => gag.id) : [];
        return [
            `**${title}** · ${blurb}`,
            ...open.length ? bullets([...open, ...packed.length ? [`From a style pack: ${packed.join(", ")}`] : []]) : ["You aren't allowed anything here. Send `!help` for what you can do."],
            // what they lack stays in sight, struck through, so they know it exists and what it needs
            ...shut.length ? [small("Not yours yet"), ...bullets(shut.map(([allow, text]) => `~~${text}~~ (${needsNote(allow)})`))] : []
        ].join("\n");
    }
    const topics = HELP_TOPICS.map(t => {
        const line = `\`!help ${t}\` ${TOPICS[t].blurb}`;
        return visible(t, perms).length ? line : `~~${line}~~`;
    });
    return [
        `**Voicebox V${VERSION}** · what you can do`,
        ...bullets(topics),
        ...bullets(["`!status` how I am right now (`!s` on one line, `!status short` flat), `!rules` what limits me, `!menu` quick commands"]),
        small("In servers, mention me with the command. `!help <command>` shows one command.")
    ].join("\n");
}

const chatTime = (at: number) => `<t:${Math.round(at / 1000)}:R>`;

/** One line for each subject, and only the lines that apply. */
export function statusCard(state: GagState, place: Place, now: number, base: Rules = NO_RULES, style: "full" | "short" = "full", shareMood = false, looks: Looks = {}): string {
    const { lock } = state;
    const soft = lock ? undefined : softGagFor(state.soft, place, now);
    const worn = lock ? wornGag(state, lock.gag, true, now) : soft ? wornGag(state, soft, false, now) : undefined;
    // "short" is every line in a row, as it always was; "full" the same lines grouped under headers
    const flat: string[] = [];
    const groups: Record<"worn" | "rules" | "time" | "fun" | "collar", string[]> = { worn: [], rules: [], time: [], fun: [], collar: [] };
    let head = "";
    const top = (line: string) => { head = line; flat.push(line); };
    const add = (where: keyof typeof groups, line: string, asBullets: string[] = [line]) => { flat.push(line); groups[where].push(...asBullets); };

    if (lock) {
        const end = describeEnd(lock, now, true);
        top(`**${lock.level === "helpless" ? "Helpless" : "Strict"} lock** · ${end} · hard release ${chatTime(lock.hardReleaseAt)}`);
    } else if (soft) top(`**Gagged** here${soft.expiresAt ? ` · ends ${chatTime(soft.expiresAt)}` : ""}`);
    else {
        const elsewhere = casualGags(state, now).length;
        top(`**Not gagged** here${elsewhere ? ` · gagged in ${elsewhere} other place${elsewhere > 1 ? "s" : ""}` : ""}`);
    }

    if (worn) {
        const names = (lock?.gag ?? soft)!.hidden ? "mystery" : worn.layers.map(id => getGag(id)?.label ?? id).join(" + ");
        add("worn", `**Gag** ${names} · intensity ${worn.intensity}`);
    }

    const on = effectiveRestraints(state, now);
    const gear = (Object.keys(RESTRAINT_NAMES) as Restraint[]).filter(k => on[k] && k !== "choker").map(k => RESTRAINT_NAMES[k]);
    const choker = chokerLevel(state, now);
    if (choker) gear.push(`Choker ${choker}`);
    const pin = pinnedTo(state, now);
    if (pin) gear.push(`${pin.pin === "kennel" ? "Kennel" : "Leash"} <#${pin.channelId}>`);
    if (gear.length) add("worn", `**Wearing** ${gear.join(", ")}`);

    const until = cornered(state, now);
    if (until) add("worn", `**Corner** until ${chatTime(until)}`);
    const kneel = kneeling(state, now);
    if (kneel) add("worn", `**Kneeling** until ${chatTime(kneel.until)}`);

    // counts and kinds only: a card never repeats the words somebody else chose
    const rules = effectiveRules(state, lock?.rules ?? base, now);
    const parts = [
        rules.forbidden.length ? plural(rules.forbidden.length, "forbidden word") : "",
        rules.opening ? "required opening" : "",
        rules.ending ? "required ending" : "",
        rules.title ? "required title" : "",
        state.swaps?.length ? plural(state.swaps.length, "word swap") : "",
        rules.slowSeconds ? `slow ${rules.slowSeconds}s` : "",
        rules.wordLimit ? plural(rules.wordLimit, "word") : "",
        rules.protocol?.length ? plural(rules.protocol.length, "protocol rule") : "",
        rules.ration ? `${Math.max(0, rules.ration - sentLastHour(state, now)) + (state.granted ?? 0)} of ${rules.ration} messages left` : "",
        rules.letters ? `${rules.letters} letters an hour` : "",
        state.condRules?.length ? `${plural(state.condRules.length, "rule")} for some places or times` : "",
        state.keyCurfew && now < state.keyCurfew.until ? "curfew hours" : "",
        on.mayi ? `${state.allowed ?? 0} allowed` : ""
    ].filter(Boolean);
    if (parts.length) add("rules", `**Rules** ${parts.join(" · ")}`, parts);

    if (lock && lock.remainingMs !== null && !shareUntold(lock)) {
        const gone = Math.max(0, now - lock.startedAt);
        add("time", `**Progress** ${meter(Math.round(100 * gone / Math.max(1, gone + lock.remainingMs)))}`);
    }
    for (const line of looks.extra ?? []) add("time", line);
    if (lock?.strikes) add("time", `**Strikes** ${lock.strikes} · ${formatDuration(lock.penaltyMs)} added`);
    if (lock?.task) add("time", `**Task** ${lock.task.done ? "waiting for approval" : "open"}`);
    if (state.mystery) {
        const label = state.mystery.shown ? MYSTERY_RULES[state.mystery.rule]?.label : "hidden";
        // a rule that is shown is still only a click away from hidden
        const broken = `broken ${plural(state.mystery.breaks, "time")}`;
        add("rules", `**Mystery rule** ${label} · ${broken}`, [`**Mystery rule** ${state.mystery.shown ? spoiler(label) : label} · ${broken}`]);
    }
    const level = meterLevel(state, now);
    if (level !== undefined) add("fun", `**Attention** ${level}% ${bar(Math.ceil(level / 20), 5)}`);
    if (state.care) careLines(state.care, now, looks.careHours).forEach(line => add("fun", line));
    if (state.nap && now < state.nap.until) add("fun", `**Napping** until ${chatTime(state.nap.until)}`);
    fxLines(state, now).forEach(line => add("fun", line));
    const toys = describeToys(state, now);
    if (toys) add("fun", `**Toys** ${toys}`);
    if (state.toyMeter) add("fun", `**Tease meter** ${teasePercent(state)}% ${bar(Math.ceil(teasePercent(state) / 20), 5)}`);
    if (state.conduct) add("fun", `**Strikes** ${state.conduct.strikes} (conduct)`);
    if (state.sass) add("fun", `**Sass jar** ${sassBar(drainSass(state.sass, now))}`);
    if (state.tax) add("fun", `**Tax** ${formatDuration(state.tax.ms)} per rude strike${state.tax.capMs ? `, up to ${formatDuration(state.tax.capMs)} a day` : ""}`);
    if (state.curse) add("fun", `**Curse** ${formatDuration(Math.max(0, state.curse.until - now))} left`);
    if (state.wager) add("fun", `**Dare** report !dared within ${formatDuration(Math.max(0, state.wager.endsAt - now))}`);
    if (state.clearWords) add("rules", `**Clear words** ${clearLeft(state, now)} of ${state.clearWords.perHour} left this hour (~word)`);
    if (state.collar) add("collar", collarSummary(state));
    if (state.collar && state.collarStart && state.collarUntil && state.collarUntil > state.collarStart) {
        const share = Math.min(1, Math.max(0, now - state.collarStart) / (state.collarUntil - state.collarStart));
        add("collar", `**Collar time** ${meter(Math.round(100 * share))}`);
    }
    const days = daysWorn(state);
    if (days) add("collar", `**In this collar** ${plural(days, "day")} in all`);
    const safeword = `**Safeword** ${safewordWorks(state) ? "on" : "off"}`;
    // your own heading goes under the first line, which stays as other plugins read it
    const heading = [petIn(state, looks), cleanTitle(looks.title)].filter(Boolean).join(" · ");
    if (style === "short") return [flat[0], ...heading ? [`**${heading}**`] : [], ...flat.slice(1), safeword].join("\n");
    return [
        head,
        ...heading ? [`### ${heading}`] : [],
        ...section(ICON.worn, "Worn", groups.worn),
        ...section(ICON.rules, "Rules", groups.rules),
        ...section(ICON.time, "Time", groups.time),
        ...section(ICON.fun, "Fun", groups.fun),
        ...section(ICON.collar, "Collar", groups.collar),
        small([safeword, ...statusExtras(state, now, shareMood)].join(" · "))
    ].join("\n");
}

const teasePercent = (state: GagState) => Math.min(100, Math.round(100 * (state.toyMeter?.fill ?? 0) / METER_FULL));

/** Your toys as your own screen shows them: your own toys by name, and the line a click wants. */
function toyBadge(state: GagState, now: number): string {
    const running = describeToys(state, now, true);
    const click = state.click && now < state.click.until ? `Click! Send: ${state.clickLine?.text ?? CLICK_LINE}` : "";
    const streak = state.clickStreak?.now;
    return [
        running ? `Toys: ${running}` : "",
        click,
        state.toyMeter ? `Tease meter ${teasePercent(state)}%` : "",
        streak ? `Click streak ${streak}` : ""
    ].filter(Boolean).join("\n");
}

/** whole days you've worn the collar you have on, in all */
const daysWorn = (state: GagState) => Math.floor((state.collarDays?.[state.collar ?? ""]?.ms ?? 0) / DAY);

/** which kinds of rules are being kept: kinds only, never anybody's words */
function keptKinds(state: GagState, now: number): string[] {
    const rules = effectiveRules(state, state.lock?.rules ?? NO_RULES, now);
    return [
        rules.forbidden.length && "forbidden words", rules.opening && "a required opening", rules.ending && "a required ending",
        rules.title && "a required title", rules.slowSeconds && "slow mode", rules.wordLimit && "a word limit",
        rules.protocol?.length && "protocol rules", state.bedtime && "bedtime", state.weekend?.length && "a weekend outfit"
    ].filter((kind): kind is string => typeof kind === "string");
}

/** A tidy card of your collar and what's on you. Only names the plugin has itself: none of anybody's words. */
export function ownershipCard(state: GagState, now: number, looks: Looks = {}): string {
    if (!state.collar) return "No collar is on.";
    const on = effectiveRestraints(state, now);
    const gear = (Object.keys(RESTRAINT_NAMES) as Restraint[]).filter(k => on[k]).map(k => RESTRAINT_NAMES[k]);
    const kept = keptKinds(state, now);
    const since = state.collarDays?.[state.collar]?.since ?? state.collarStart;
    return [
        withPet("**⛓ Ownership card**", state, looks),
        ...bullets([
            collarSummary(state),
            since ? `**Since** <t:${Math.round(since / 1000)}:D>${daysWorn(state) ? ` · ${plural(daysWorn(state), "day")} in this collar` : ""}` : "",
            gear.length ? `**Wearing** ${gear.join(", ")}` : "",
            kept.length ? `**Rules** ${kept.join(", ")}` : "",
            state.ringsFilled ? `**Obedience rings** ${state.ringsFilled} filled` : ""
        ])
    ].join("\n");
}

/** Your collar, your badges and, when you share them, your test scores, on one card. */
export function profileSummary(state: GagState, now: number, tests: TestResult[] = [], looks: Looks = {}): string {
    const days = streakDays(state, now);
    const badges = badgesOf(state, now);
    return [
        withPet("**Profile**", state, looks),
        ...section(ICON.collar, "Collar", state.collar ? [collarSummary(state), daysWorn(state) ? `${plural(daysWorn(state), "day")} in this collar` : ""] : ["No collar is on."]),
        ...section(ICON.badge, "Badges", [days ? `${plural(days, "day")} without a strike` : "", ...badges.length ? [badges.join(", ")] : ["None yet."]]),
        ...section("📔", "Stickers", stickerLine(state) ? [stickerLine(state)] : []),
        ...section("🎉", "Anniversary", anniversaryLine(state) ? [anniversaryLine(state)] : []),
        ...section("🛏️", "Pet bed", bedLine(state) ? [bedLine(state)] : []),
        ...section("🧪", "Test scores", tests.map(test => `**${test.name}** ${test.scores.slice(0, 6).map(s => `${s.percent}% ${s.label}`).join(", ")}`))
    ].join("\n");
}

/** what the collar's two sides come to, from your settings */
export interface ContractTerms { may?: string[]; holderOnly?: boolean; report?: boolean; maxDays?: number; pingPull?: boolean; takeBacks?: boolean; }

/** The collar as an agreement: their side, yours, and how it ends. Kinds and switches only. */
export function contractCard(state: GagState, now: number, terms: ContractTerms = {}, looks: Looks = {}): string {
    if (!state.collar) return "No collar is on.";
    const kept = keptKinds(state, now);
    const steelStays = state.collarLevel === "steel" && state.proofSteel !== false;
    return [
        withPet("**Collar contract**", state, looks),
        ...section(ICON.collar, "Their side", [
            collarSummary(state),
            `May: ${terms.may?.length ? terms.may.join(", ") : "nothing yet"}`,
            `Rules they keep: ${kept.length ? kept.join(", ") : "none"}`
        ]),
        ...section(ICON.worn, "Your side", [
            `Safeword: ${safewordWorks(state) ? "on" : "off"}`,
            terms.holderOnly || state.collarLevel === "steel" ? "only the holder loosens or unlocks" : "any keyholder with Release may loosen",
            terms.report ? "a daily report goes to them" : "no daily report",
            terms.maxDays ? `${plural(terms.maxDays, "day")} at most` : "",
            terms.pingPull ? "their ping pulls you to them" : "no pull on ping",
            terms.takeBacks ? "you may delete your messages" : "no take-backs"
        ]),
        ...section("🚪", "How it ends", [
            state.collarUntil ? `it falls off ${chatTime(state.collarUntil)}` : "",
            "they take it off with `!collar off`",
            "removing them as keyholder takes it off",
            steelStays ? "your safeword leaves a steel collar on" : safewordWorks(state) ? "your safeword takes it off" : ""
        ])
    ].join("\n");
}

const SPEECH_GEAR = ["voice", "sealed", "corset", "meek", "blankface", "choker", "bark", "hush", "silenced", "mayi", "spoken", "phrasebook", "review", "nopings", "shrink",
    "petspeak", "waxseal", "blindtype", "heavycuffs", "cooldown", "bell", "letterban", "vocabulary", "notyping", "muffled", "ptt", "talkbudget", "strikemuffle",
    "thinkfirst", "noretype", "muzzledmic", "mitts", "cuffs", "answerpull"];
const MOVE_GEAR = ["spreader", "chastity", "shackles", "callban", "stayput", "slowwalk", "heldbottom", "cursor", "isolation", "straitjacket", "armbinder"];
const SENSE_GEAR = ["deafen", "blindfold", "earmuffs", "blinkers", "hood", "blinders", "lights", "shortsight", "eyesdown", "hobble", "latehearing", "nocamera",
    "soundonly", "faceless", "narrow", "covered", "peephole", "nameshuffle", "quietworld", "spotlight", "nosearch"];

/**
 * Everything that limits you right now, in groups: speech, movement, senses and time. Counts and kinds only, in a quote
 * each, because what a keyholder wrote is not repeated.
 */
export function rulesCard(state: GagState, now: number, base: Rules = NO_RULES, looks: Looks = {}): string {
    const { lock } = state;
    const rules = effectiveRules(state, lock?.rules ?? base, now);
    const on = effectiveRestraints(state, now);
    const named = (list: string[]) => (list as Restraint[]).filter(k => on[k]).map(k => RESTRAINT_NAMES[k] ?? k);
    const known = new Set([...SPEECH_GEAR, ...MOVE_GEAR, ...SENSE_GEAR]);
    const other = (Object.keys(RESTRAINT_NAMES) as Restraint[]).filter(k => on[k] && !known.has(k)).map(k => RESTRAINT_NAMES[k]);
    const pin = pinnedTo(state, now);
    const corner = cornered(state, now);
    const speech = [
        rules.forbidden.length ? plural(rules.forbidden.length, "forbidden word") : "",
        rules.opening ? "a required opening" : "",
        rules.ending ? "a required ending" : "",
        rules.title ? "a required title" : "",
        state.swaps?.length ? plural(state.swaps.length, "word swap") : "",
        rules.slowSeconds ? `a message every ${rules.slowSeconds}s at most` : "",
        rules.wordLimit ? `${plural(rules.wordLimit, "word")} at most` : "",
        rules.protocol?.length ? plural(rules.protocol.length, "protocol rule") : "",
        rules.ration ? `${Math.max(0, rules.ration - sentLastHour(state, now)) + (state.granted ?? 0)} of ${rules.ration} messages left this hour` : "",
        rules.letters ? `${rules.letters} letters an hour` : "",
        ...named(SPEECH_GEAR)
    ];
    const movement = [...named(MOVE_GEAR), pin ? `${pin.pin === "kennel" ? "Kennel" : "Leash"} <#${pin.channelId}>` : "", corner ? `In the corner until ${chatTime(corner)}` : ""];
    const time = [
        lock ? `Locked${lock.remainingMs !== null && !timeUntold(lock) ? `, ends ${chatTime(now + lock.remainingMs)}` : ""}; hard release ${chatTime(lock.hardReleaseAt)}` : "",
        state.collar && state.collarUntil ? `Collar comes off ${chatTime(state.collarUntil)}` : "",
        state.keyCurfew && now < state.keyCurfew.until ? "Curfew hours" : "",
        state.bedtime ? `Bedtime ${state.bedtime}` : ""
    ];
    const lines = [
        ...section("🗣️", "Speech", quote(speech.filter(Boolean))).map(unquoted),
        ...section("🚶", "Movement", quote(movement.filter(Boolean))).map(unquoted),
        ...section("👁️", "Senses", quote(named(SENSE_GEAR))).map(unquoted),
        ...section(ICON.time, "Time", quote(time.filter(Boolean))).map(unquoted),
        ...section("📍", "Only sometimes", quote((state.condRules ?? []).map(condLine))).map(unquoted),
        ...section(ICON.worn, "Other", quote(other)).map(unquoted)
    ];
    return [
        withPet("**Rules** · what limits you right now", state, looks),
        ...lines.length ? lines : ["Nothing limits you right now."],
        small("Counts and kinds only. What a keyholder wrote isn't repeated, and their rules end with the lock or collar they came with.")
    ].join("\n");
}

/** group() puts a bullet before each line; here a line is already a quote, so the bullet goes */
const unquoted = (line: string) => line.startsWith("- > ") ? line.slice(2) : line;

/** One line saying who holds a collar, how it looks and when it comes off. Their own plugin reads it too. */
export function collarSummary(state: GagState): string {
    const look = [state.collarLevel ?? "leather", state.collarStyle, state.collarColour ?? state.ownColour, state.collarTight && `tight ${state.collarTight}`]
        .filter(Boolean).join(", ");
    const owners = [state.collar, state.collarCo, state.collarCo2].filter(Boolean).map(o => `<@${o}>`).join(" and ");
    return `**Collar** held by ${owners} (${look})${state.collarUntil ? ` · off ${chatTime(state.collarUntil)}` : ""}`;
}

/** What a wearer's message says about a collar you hold: how it looks now, that it's gone, or nothing. */
export function readCollar(content: string, me: string): HeldCollar | "off" | null {
    // a safeword-proof steel collar says it stayed
    if (/^Collar off\.|\[(?:Voicebox|GagSpeak)\] I used my safeword\.(?! My steel collar stays)/.test(content)) return "off";
    const line = /\*\*Collar\*\* held by <@!?(\d+)>(?: and <@!?(\d+)>)? \(([^)]*)\)(?: · off <t:(\d+):R>)?/.exec(content);
    if (!line) return /^\*\*(?:Strict|Helpless) lock|^\*\*(?:Not gagged|Gagged)\*\*/.test(content) ? "off" : null;
    if (line[1] !== me && line[2] !== me) return "off";
    const look = line[3].split(", ");
    return {
        level: look.includes("steel") ? "steel" : look.includes("custom") ? "custom" : "leather",
        style: COLLAR_STYLES.find(style => look.includes(style)),
        colour: look.find(part => /^#[0-9a-f]{6}$/.test(part)),
        tight: Number(look.find(part => /^tight [1-3]$/.test(part))?.slice(6)) || undefined,
        until: Number(line[4] ?? 0) * 1000
    };
}

/** items named on the badge before it just counts the rest */
const BADGE_ITEMS = 5;

/** The floating badge on your own screen: the time, what is worn and the strikes. Empty when nothing is. */
export function badgeText(state: GagState, now: number, collar = true): string {
    const { lock } = state;
    const on = effectiveRestraints(state, now);
    const gear = (Object.keys(RESTRAINT_NAMES) as Restraint[]).filter(k => on[k]).map(k => RESTRAINT_NAMES[k]);
    const gagged = state.soft.some(g => !g.expiresAt || g.expiresAt > now);
    const more = gear.length > BADGE_ITEMS ? ` +${gear.length - BADGE_ITEMS}` : "";
    return [
        lock ? `🔒 ${lock.level === "helpless" ? "Helpless" : "Strict"} lock ${describeEnd(lock, now, false)}` : gagged ? "Gagged" : "",
        gear.length ? `${gear.slice(0, BADGE_ITEMS).join(", ")}${more}` : "",
        collar && state.collar ? `⛓ Collared${state.collarUntil ? `, off in ${formatLong(state.collarUntil - now)}` : ""}` : "",
        lock?.strikes ? `Strikes ${lock.strikes}` : "",
        attention(state, now),
        budgetMeter(state, now),
        toyBadge(state, now),
        state.penance ? `Lines owed ${state.penance.left}` : "",
        state.counting ? `Counting: next ${state.counting.next} of ${state.counting.to}` : ""
    ].filter(Boolean).join("\n");
}

/** the attention bar, in five blocks */
function attention(state: GagState, now: number): string {
    const level = meterLevel(state, now);
    if (level === undefined) return "";
    const full = Math.ceil(level / 20);
    return `Attention ${"▮".repeat(full)}${"▯".repeat(5 - full)} ${level}%`;
}

/** What the day's allowance and the talk budget have left. */
function budgetMeter(state: GagState, now: number): string {
    const allowed = allowanceNow(state, now);
    const used = usedToday(state, now);
    const minutes = (ms: number) => Math.floor(ms / MINUTE);
    return [
        allowed?.messages !== undefined ? `Messages ${used.messages}/${allowed.messages}` : "",
        allowed?.voiceMin !== undefined ? `Voice ${minutes(used.voiceMs)}/${allowed.voiceMin}m` : "",
        allowed?.screenMin !== undefined ? `Screen ${minutes(used.screenMs)}/${allowed.screenMin}m` : "",
        effectiveRestraints(state, now).talkbudget ? `Talk ${formatDuration(talkLeft(state, now))} left` : ""
    ].filter(Boolean).join(" · ");
}

export function logCard(state: GagState): string {
    const events = state.log.events.slice(0, 8).map(e => `<t:${Math.round(e.at / 1000)}:t> ${e.text}`);
    return ["**Recent**", ...bullets(events.length ? events : ["Nothing yet."])].join("\n");
}

/** Each button is a reaction and the command it stands for. Discord allows twenty on a message. */
export const BOARD: [emoji: string, command: string][] = [
    ["🤐", "!restrain silenced"], ["🙈", "!restrain blindfold"], ["👂", "!restrain earmuffs"], ["🧤", "!restrain mitts"],
    ["⛓️", "!restrain cuffs"], ["👁️", "!restrain blinkers"], ["🎭", "!restrain hood"], ["🧥", "!restrain straitjacket"],
    ["💪", "!restrain armbinder"], ["🔇", "!restrain voice"], ["📵", "!restrain callban"], ["🌑", "!restrain lights"],
    ["🐕", "!restrain bark"], ["🙋", "!restrain mayi"], ["📖", "!restrain phrasebook"], ["⬆️", "!tighten"],
    ["⬇️", "!loosen"], ["❓", "!status"]
];

export const BOARD_TITLE = "**Voicebox board**";

/** The whole log as plain text, for saving to a file. */
export function logText(state: GagState): string {
    const at = (time: number) => new Date(time).toISOString().replace("T", " ").slice(0, 16);
    const { log } = state;
    return [
        "Voicebox log (times in UTC)",
        `Messages gagged: ${log.messages}. Penalties: ${log.penalties}. Time gagged: ${formatDuration(log.gaggedMs)}.`,
        "",
        "Locks",
        ...log.history.map(h => `${at(h.at)}  ${h.level} ${h.padlock} lock, ${formatDuration(h.durationMs)}, ended by ${h.endedBy}`),
        "",
        "Events",
        ...log.events.map(e => `${at(e.at)}  ${e.text}`)
    ].join("\n");
}

export function boardText(state: GagState, now: number): string {
    const on = effectiveRestraints(state, now);
    const rows = BOARD.map(([emoji, command]) => {
        const key = command.split(" ")[1] as Restraint | undefined;
        if (!key) return `${emoji} ${command.slice(1)}`;
        return `${emoji} ${RESTRAINT_NAMES[key]} ${on[key] ? "**on**" : "off"}`;
    });
    const running = allEffects(state, now).length;
    return `${BOARD_TITLE} · react to switch\n${rows.join("\n")}${running ? `\n-# ${plural(running, "temporary effect")} running` : ""}`;
}
