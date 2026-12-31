/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The words of the help: every topic a keyholder can ask for, and the pages of your own. Pure.

import { bullets, ICON } from "./format";
import { GAGS, MYSTERY } from "./gags";
import { HelpTopic, MAX_LAYERS, PERMISSION_NAMES, Permissions, Restraint, Rules } from "./types";

export const NO_RULES: Rules = { forbidden: [], forbiddenAction: "block", ending: "", slowSeconds: 0, wordLimit: 0 };

/** who may use a line: a test on the permissions, and which permissions it names (none: anyone) */
type Allow = ((p: Permissions) => boolean) & { needs?: (keyof Permissions)[]; };
type Line = [allowed: Allow, text: string];
const any = (...keys: (keyof Permissions)[]): Allow => Object.assign((p: Permissions) => keys.some(k => p[k]), { needs: keys });
export const PERMISSION_TITLES: Record<string, string> = { gag: "Gag", adjust: "Adjust", release: "Release", lock: "Lock", helpless: "Helpless", punish: "Punish", rules: "Rules", restrain: "Restrain", rename: "Rename", toys: "Toys", settings: "Settings" };
export const needsNote = (allow: Allow) => allow.needs?.length ? `needs ${allow.needs.map(k => PERMISSION_TITLES[k] ?? k).join(" or ")}` : "";
const group = (...keys: Restraint[]) => keys.join(", ");

export const TOPICS: Record<HelpTopic, { title: string; blurb: string; lines: Line[]; }> = {
    effects: {
        title: "Effects", blurb: "strength, surprises, steps, strikes",
        lines: [
            [() => true, "`!fx` shows what is on; `!fx off` clears it. Your own numbers can go after any of these:"],
            [any("restrain"), "`!fx strain`, `numb 30m`, `chains`, `steps`, `hood closed`, `ringing 1m`, `joined`, `pull`, `display 1h`, `memory 5`, `tangled 30s 5m`, `order`"],
            [any("restrain"), "`!cursed hood 10m 3d` it comes back 10m after it's taken off, for 3 days; `!fx spread 1d` takes one more piece with it each day"],
            [any("rename"), "`!fx name swap` they only call themselves by their `!petname Pip` (or strict, which holds the message back)"],
            [any("adjust"), "`!fx slip 10m` (`!straighten`), `dust 30m`, `fog`, `back 3h`, `typing`, `attention`, `dial 1h`, `gagslip 10%` (`!pushin`), `halfheard 30%`, `spiral 6% 1m`"],
            [any("gag"), "`!fx drool`, `clumsy 1h 5m`, `learn 5`, `bite 5s`; `!pump 2 10m` an inflatable gag"],
            [any("punish"), "`!fx fight 10 corner 5m`, `fitting`; `!strikes on` by kind, `!strikes speech 1: whisper; 3: corner`; `!strikecard 10 corner 10m`"],
            [any("adjust"), "`!strength all 7` (or up, down), or one: `!strength blindfold 8`; `!dial 7` moves gear and toys together (`!dial 7 gear` leaves the toys)"],
            [any("punish", "restrain", "gag"), "`!plan cuffs 5m-40m for 2m-10m warn`; or 10%, grow 2%, called 10%, word please; hint, anyone. `!plan` lists"],
            [any("restrain"), "`!knots cuffs 4`, `!buckles hood 3 2m`, `!fitcheck corset`"],
            [any("rules"), "`!rare 1000 some words`; `!velvet here not before chores` (or off)"],
            [() => true, "`!suggest` three that suit them now, `!surprise` picks one"],
            [any("rules", "restrain"), "A collar's: `!fx leash short`, `follow`, `react`, `voice soft`, `notches`; `!path 7d 30d`, `!notch 2 meek`; also `!fx clicks`, `doubleknot`, `number 417`, `key`, `patterns`"]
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

export const visible = (topic: HelpTopic, perms: Permissions) => TOPICS[topic].lines.filter(([allowed]) => allowed(perms)).map(([, text]) => text);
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

export const OWN_SIDE: Partial<Record<HelpTopic, string>> = { effects: OWN_EFFECTS, collar: OWN_COLLAR, bond: OWN_BOND, toys: OWN_TOYS };

/** the commands on your first help page */
export const FIRST_PAGE = 8;
