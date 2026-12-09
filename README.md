# Voicebox

A [Vencord](https://vencord.dev) plugin for consensual gag and restriction roleplay on Discord. While you're gagged,
your outgoing messages come out garbled. Keyholders you choose can lock the gag on, set rules and play along.

Only use it with adults who have agreed to it. Client mods are against Discord's terms, and automatic replies and
edits add to the risk: use it at your own risk.

**[Features](#features)** · **[Install](#install)** · **[First steps](#first-steps)** · **[Getting out](#getting-out)** ·
**[Changelog](CHANGELOG.md)**

## Features

**Gags**
- About 40 styles, from ball, bit and cleave to pet speech, drone, mime, robot and sing-song. Layer up to three.
- Strength 1 to 10: more letters garbled, then noises, swallowed words, and at 10 only "mmm".
- Casual gags for one chat, a server or everywhere; or build your own with letter rules.

**Locks and keyholders**
- Timed locks, code, ice, dice, roulette, quota and mystery padlocks, with a hard release that always ends them.
- Keyholders get only the permissions you give: gag, adjust, release, lock, punish, rules, restraints, rename, toys
  and settings.
- Collars drawn on your avatar, more than one owner if you want, contracts and an ownership card.

**Restraints and rules**
- Blindfold, earmuffs, mitts, cuffs, hood, leash, kennel and many more, each acting on your own Discord window.
- Message rations, forbidden words, required openings and endings, curfews, protocols, speech packs.
- Penalties and punishment ladders, a corner, and a whisper budget of clear words.

**Games and life**
- Scenes, ranks, check-ups, confessions, pacts, auctions and dice.
- Pets with care meters and tricks, toys with patterns, a coin shop, badges, streaks and a monthly wrap-up.

**Phone and extras**
- Your `!` commands work from your phone; other messages sent there while you're gagged are gagged afterwards.
- Alerts to a second account.
- Optional add-ons, all off until you switch them on: ntfy push, Chaster, EmlaLock, Home Assistant, OpenShock and
  real toys through Intiface Central.

## Install

Voicebox is a userplugin, so Vencord has to be built from source. If you installed Vencord with its installer app, you
still need these steps: your own build takes its place.

You need [git](https://git-scm.com/downloads), [Node.js](https://nodejs.org/) 22 or newer,
[pnpm](https://pnpm.io/installation), and the Discord desktop app (or Vesktop). The browser version of Vencord is not
supported.

### Windows

1. Install the tools in a terminal (or download them from the links above):

   ```powershell
   winget install --id Git.Git -e
   winget install --id OpenJS.NodeJS.LTS -e
   winget install --id pnpm.pnpm -e
   ```

2. Close the terminal, open a new one, and get Vencord:

   ```powershell
   cd "$HOME\Documents"
   git clone https://github.com/Vendicated/Vencord
   cd Vencord
   pnpm install --frozen-lockfile
   ```

3. Add Voicebox:

   ```powershell
   git clone https://github.com/MinVT-dev/Voicebox src/userplugins/voicebox
   ```

4. Build it, close Discord completely (also from the tray), and inject:

   ```powershell
   pnpm build
   pnpm inject
   ```

   The installer opens: choose your Discord install and patch it.

5. Start Discord, go to **Settings → Vencord → Plugins**, search for **Voicebox**, switch it on and restart when asked.

Keep the `Vencord` folder where it is. Discord loads the plugin from it.

### Linux

Vencord runs on Linux and nothing in Voicebox needs Windows to load, but **it has never been tried on Linux**.
See [what differs](#platforms).

1. Install git and Node.js 22 or newer from your package manager or nodejs.org (some distributions ship an older
   Node), then pnpm as shown on [pnpm.io](https://pnpm.io/installation).

2. Get Vencord and Voicebox, and build:

   ```sh
   cd ~
   git clone https://github.com/Vendicated/Vencord
   cd Vencord
   pnpm install --frozen-lockfile
   git clone https://github.com/MinVT-dev/Voicebox src/userplugins/voicebox
   pnpm build
   ```

3. Point Discord at your build:
   - **Discord desktop:** quit it, run `pnpm inject` and choose your install. Sandboxed packages (Flatpak, Snap) may
     need extra permissions or may not work; the .deb or .tar.gz build is the safer choice.
   - **Vesktop:** no injecting. Open **Vesktop Settings → Open Developer Settings**, change **Vencord Location** to the
     `dist` folder inside your `Vencord` folder, and restart Vesktop.

4. Switch **Voicebox** on under **Settings → Vencord → Plugins** and restart when asked.

### Updating

In your `Vencord` folder, then restart Discord:

```sh
git pull
pnpm install --frozen-lockfile
git -C src/userplugins/voicebox pull
pnpm build
```

Your settings and keyholders stay. `!backup save` keeps a copy first if you want one.

### Removing

Delete `src/userplugins/voicebox` and run `pnpm build`. `pnpm uninject` takes Vencord off Discord altogether. Locks
only exist inside the plugin, so removing it ends them.

## First steps

1. The chat bar button opens the control panel. Right-click it to toggle a casual gag. The **Home** tab has a short
   getting-started list.
2. Right-click someone to make them your keyholder, or add them on the **Keys** tab, and tick what they may do.
3. Type `!help` for your own commands, or `/gag help`. Your keyholders type `!help` too (mentioning you in servers)
   to see what they may do.

Some commands worth knowing:

| Command | What it does |
|---|---|
| `!status`, `!s` | how you are right now |
| `!rules` | what limits you |
| `!menu` | quick commands, answered with a number |
| `!set`, `!set rules`, `!set <name> <value>` | your settings; `!set find <part>` searches |
| `!health` | is your PC enforcing, and is anything broken? |
| `!month`, `!usage`, `!whatsnew` | your month, your most used commands, what changed |
| `!config` (keyholder) | which of your settings they may change, with what each does |

## Getting out

While the safeword is on (the default), `/safeword`, `!safeword`, or the safeword button in the panel or the plugin
settings releases every gag, lock and restraint at once, with no penalty. The one thing it can leave on is a steel
collar you chose beforehand to keep; removing its holder as keyholder takes that off at once.

The safeword can be switched on or off only while nothing is on you. While it's off, a lock ends only by its timer, a
keyholder or the hard release. It works again by itself if a message can't be gagged or your state can't be saved.
Whether it's on or off, every lock ends at its hard release (24 hours by default, as long as you set it).

## How it behaves

- **Where it acts:** places you exclude are left alone. Some restraints (corner, spreader bar, chastity belt) act
  without a gag.
- **Phone:** desktop Discord can only react after the fact. Messages from elsewhere are re-gagged, cut to your limits
  or replaced with "mmph". **Phone lockdown** (off by default) deletes what can't be gagged, and that is permanent.
  Nothing happens while desktop Discord is closed.
- **Your own commands** never undo more than your safeword could, and never let your words past your own gag.
- **A collar** stays when a lock ends. Its holder can take it off; so can its time limit, your safeword (unless you
  chose steel that stays) and removing that keyholder.
- **Privacy:** Voicebox talks to no other plugins and to nothing beyond Discord, except the add-ons you switch on, each
  to the one service you gave it. Their keys are kept in your local settings and never typed into a chat.

## What it cannot enforce

Removing Vencord, editing its files while Discord is closed, using another account, and messages from another device
while desktop Discord is closed.

## Platforms

| | Windows | Linux |
|---|---|---|
| Gags, locks, keyholders, commands | used | expected to work, untested |
| Screen restraints and sounds | used | untested; Vesktop's voice controls may differ from Discord's |
| Blindfold hiding pop-up notifications | written for it | untested |
| Time-left bar on the taskbar icon | yes | depends on your desktop |
| Watchdog line on the Health tab | for a separate Windows watchdog, not included | not available |

Much of the screen, sound and voice behaviour rests on Discord's insides, so a Discord update can break parts of it.
The Health tab and `!health` show what has stopped working. The add-ons are tested against stand-ins, not real
accounts or hardware: try each yourself before relying on it.

## Tests

From the plugin folder inside a Vencord checkout with its dependencies installed:

```sh
node tests/run.mjs
```
