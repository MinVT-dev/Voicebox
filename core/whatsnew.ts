/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// What changed in this version, as one card: shown once after an update, and any time with !whatsnew. !whatsnew all adds
// every version before. Pure.

import { bullets, small } from "./format";
import { VERSION } from "./types";

const NEW: string[] = [
    "Light mode for slower computers: `!set lightMode light`, or `lightest` to leave out sounds, blurs and glows too. What hides something still hides it",
    "In the panel, tap anything you wear to see who put it on, who may take it off, and whether your safeword does",
    "A web remote for a keyholder without Voicebox: a page with buttons on your own network, off until you switch it on (Phone tab)",
    "Curses: `!cursed hood 10m 3d` brings a piece back after it comes off, `!fx spread 1d` takes more with it, and each leaves a mark on your collar",
    "`!dial 7` or the slider moves gear and toys together, and `!dial 7 gear` leaves the toys",
    "`!fx name swap`, `!fx halfheard 30%`, `!fx follow`, `!fx doubleknot` and `!fx spiral 6% 1m`",
    "Pride flags on your collar and leash (My collar tab), and a padlock that springs open when a lock ends",
    "`!help now` shows only what fits this moment. A few letters of a command are enough, and a typing mistake is asked about",
    "Update from the panel: every step is shown, it can build the files you have, and a button restarts Discord",
    "While you're locked or collared, your own commands make nothing lighter: a test now tries every one of them"
];

const V106: string[] = [
    "In 10.6.1: while you're held, your own `!strength` and `!fx` only add. `!punish` starts no toy for a keyholder without the Toys permission",
    "Effects: about 30 of them, all off until a keyholder sends `!fx`, like `!fx dust 30m`, `!fx numb 1h` or `!fx chains`. `!fx` alone shows what is on",
    "`!plan corner 5m-40m for 2m-10m`: something at a random time and length, by chance, when you're mentioned, or at a secret word",
    "`!strength 1` to `10` for every effect at once or one by one; keyholders with Voicebox get arrows under your messages",
    "Knots, buckles, fit checks and roped-off channels: `!knots`, `!buckles`, `!fitcheck`, `!velvet`",
    "Strikes by kind with their own ladders (`!strikes`), a strike card (`!strikecard`), and marks on your collar",
    "Gags that slip, drool, learn your words or get pumped up (`!pump`)",
    "Your collar can react, speak, close notch by notch and grow along a path (`!path`, `!notch`); nine new designs",
    "For keyholders: `!surprise` picks something fitting, `!suggest` gives three ideas",
    "Your safeword and every release clear all of it"
];

const V105: string[] = [
    "The safeword: an owner of your collar can switch it on at any time with `!config safeword on` (before, nobody could while you were collared), and off too if you allow it with `ownerSafeword`",
    "One status chip you can drag anywhere; it fades while you type and hides in full screen. Bubbles no longer slide under your avatar",
    "The panel: one search box for everything, marks on tabs that need you, ⓘ with an example at each setting, and why a setting is held",
    "A Usage tab: how much of the processor the plugin and each part of Discord use",
    "Messages that don't get through are tried again, never twice; the Health tab shows them",
    "Speech: numbers garble too, punctuation follows the gag, `!set tiredMouth on`, links and code per gag, and your own gag as a code",
    "Looks: seven collar styles (rope, lace, pearl, padded, studded, vine, neon), gear materials, tag lettering, and the gag fitted to your picture",
    "Add-ons: Telegram, a webhook and MQTT, and a test that says exactly where it stops"
];

const V104: string[] = [
    "Emergency code: with the safeword off, `!safeword your-code` still ends everything, once. Set it in the panel, under Safety",
    "`!onlyif here !slow 30`: a rule for one chat, one server, a keyholder's own chat or some hours",
    "`!why`, or a press on the note that appears: which rule stopped something, who set it and when it ends",
    "Roles: `!permit caretaker`, `trainer` or `owner` sets everything a keyholder may do, and `!keyholder welcome` sends them a card to start with",
    "Hotkeys (My side tab) run your own commands",
    "Style packs: gags and themes from a file, checked before they are added (PACKS.md in the repo)",
    "Calm mode: no flashing, shaking or sounds. Every control in the panel has a name for screen readers, and All settings is folded into groups",
    "A new look: a logo, an icon that shows free, gagged or locked by its shape, and everything worn redrawn",
    "When a Discord update breaks something, only that part stops, and you are told which"
];

const V1031: string[] = [
    "The link says which version sends it: the dashboard and the Keys tab tell you when somebody's plugin is older, and some things may not sync",
    "The link works in a group chat of keyholders: one question there, one answer, and one invitation to the circle",
    "Gag of the day: `!set gagOfDay daily` (or `start`) puts on a random casual gag within the strengths and names you give, and never replaces one you chose",
    "Wearing in: `!set gagAdapt clearer` or `tighter`; a gag changes a step for every few hours it stays on, and a lock is never made looser",
    "Setup codes: `!bundle share name` or Copy code in the All settings tab; a friend pastes it to keep your setup. Chats, servers and addresses stay out",
    "Starting points: `!bundle starter-wearer`, `starter-keyholder` and `quiet`",
    "Health tab: what the plugin holds and how long its beat takes, and a button that copies a problem report with every number replaced"
];

const V103: string[] = [
    "Link log in the Health tab; Sync all, and a paired view, on the keyholder dashboard",
    "A keyholder circle: `circleChannel` sends what would go to one keyholder to a shared chat, pinging each",
    "Update check: once a day, from one address, with a button in the Health tab",
    "An All settings tab: search by name or by words, stars, and named setups",
    "Home Assistant scenes that follow how you are held"
];

const V102: string[] = [
    "The link: a keyholder's plugin now learns your collar and what you wear even if it went on before they installed the plugin",
    "It happens by itself, silently, only between you and your keyholders, and the messages are deleted again",
    "Right-click someone > Voicebox > Sync their look; \"Invite to sync\" on each keyholder; `!set peerShare` picks what they see",
    "Two people who hold each other's keys: a command with nobody named is for nobody, until you add @me or @them",
    "UPDATING.md in the repo says how to update the plugin, whichever way you installed it"
];

const V101: string[] = [
    "Gags: yawning, robot stutter and sing-song; a silly word pack",
    "`!whisper 5`: a keyholder grants clear words each hour, written ~like this",
    "`!month` wraps up your month; lock and collar time show as bars",
    "Mistyped settings and commands get a \"did you mean\", and `!config` reads about them, not about \"I\"",
    "A getting-started card on the Home tab, and a Health tab for your add-ons",
    "A group chat can't be a pet name server, and you're told why"
];

const V100: string[] = [
    "Scenes: `!scene office 30m` (tavern, vet, crew, keep), `!sayings`, a closing card with aftercare",
    "`!rank` from Novice to Favourite; `!plead` and `!ask` open as you climb",
    "`!checkup` inspections, `!confess` with a `!verdict`, `!pact` contracts, `!morning` and `!evening` streaks",
    "`!auction` and `!bid`, `!d20`, `!aftercare`",
    "Renamed to Voicebox; your settings and saved data carry over",
    "`!whatsnew all` shows every version"
];

const OLDER: [version: string, lines: string[]][] = [
    ["10.6", V106],
    ["10.5", V105],
    ["10.4", V104],
    ["10.3.1", V1031],
    ["10.3", V103],
    ["10.2", V102],
    ["10.1", V101],
    ["10.0", V100],
    ["9.9", ["Two owners: `!owners` (week, log), `!ownerrole`, and a task they both have to `!approve` (one yes pays half)", "A joint anniversary at 30 days, and a log of who named whom", "`!pin` a line on their status, `!snooze` waiting commands, `!howareyou`, and `!remind` on your own screen", "`!flip`, `!diceduel` and `!rps` for minutes; a `!praisejar` that opens on Sundays; a `!treats` jar", "`!shop` and `!buy` with coins from stickers, `!walk` streaks, a `!diary`, a `!toybox` and a `!licence`", "`!quiz`, `!quests`, `!kind`, `!petshow`, `!level`, 40 `!badges` and a monthly `!season`", "`!theme` worlds (maid cafe, detective, space, keep, garden, cat cafe, coven, ninja, cabin), `!memory` cards and `!party`", "An OpenShock addon (vibrate and sound by default, shock only when you switch it on), and Intiface now sits on the Addons tab"]],
    ["9.8", ["Deer and raccoon pets, a pet bed, `!dash`, `!double`, `!capture`", "A drawn padlock, bubbles and a taskbar bar; two collar owners with `!coowner`"]],
    ["9.7", ["Care, tricks, stickers, naming days and jingles"]],
    ["9.6", ["The gag wheel, fog, leash trail, Home tab and new accessories"]],
    ["9.5", ["Cards, help and a new look on every message"]],
    ["9.4", ["Addons: Home Assistant, ntfy, Intiface, Chaster and more"]],
    ["9", ["Put-on animations, phone reactions, scenes and conduct strikes"]],
    ["8", ["Alerts to your phone, `!rude`, `!sass`, `!tax`, `!chaos`, `!curse` and dares"]],
    ["7", ["Toys, the blindfold with its torch, and the sensory set"]]
];

export const whatsNewCard = (all = false): string => [
    `**What's new in V${VERSION}**`, ...bullets(NEW),
    ...all ? ["**Before that**", ...OLDER.flatMap(([version, lines]) => [`V${version}`, ...bullets(lines)])] : [],
    small("`!help` shows your commands; `!whatsnew` shows this again, `!whatsnew all` every version.")
].join("\n");
