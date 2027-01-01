<img src="assets/logo.svg" width="112" align="right" alt="The Voicebox logo: a padlock whose body is a speech bubble with a voice wave in it">

# Voicebox

A [Vencord](https://vencord.dev) plugin for consensual gag and restriction roleplay on Discord. While you're gagged,
your outgoing messages come out garbled. Keyholders you choose can lock the gag on, set rules and play along.

Only use it with adults who have agreed to it. Client mods are against Discord's terms, and automatic replies and
edits add to the risk: use it at your own risk.

<p align="center"><b>Supported by</b></p>

<table align="center">
  <tr>
    <td align="center" width="150">
      <a href="https://github.com/Enholio" title="Enholio on GitHub: https://github.com/Enholio"><img src="https://github.com/Enholio.png?size=160" width="80" alt="Enholio's logo"></a><br>
      <a href="https://github.com/Enholio" title="Enholio on GitHub: https://github.com/Enholio"><b>Enholio</b></a>
    </td>
    <td align="center" width="150">
      <a href="https://github.com/MunashiKitsune" title="MunashiKitsune on GitHub: https://github.com/MunashiKitsune"><img src="https://github.com/MunashiKitsune.png?size=160" width="80" alt="MunashiKitsune's profile picture"></a><br>
      <a href="https://github.com/MunashiKitsune" title="MunashiKitsune on GitHub: https://github.com/MunashiKitsune"><b>MunashiKitsune</b></a>
    </td>
  </tr>
</table>

<p align="center">
  <sub>Thank you! 💜 <a href="https://github.com/sponsors/MinVT-dev">Become a sponsor</a></sub>
</p>

**[Features](#features)** · **[Install](#install)** · **[Updating](UPDATING.md)** · **[First steps](#first-steps)** ·
**[Using it with others](#using-it-with-other-people)** · **[Getting out](#getting-out)** · **[AI disclosure](#ai-disclosure)** · **[Changelog](CHANGELOG.md)**

## Features

**Gags**
- About 40 styles, from ball, bit and cleave to pet speech, drone, mime, robot and sing-song. Layer up to three.
- Speech with character: numbers garble too, punctuation follows the gag, a mouth can tire, and you choose which gags
  reach links and code. Your own gag can be shared as a code.
- Strength 1 to 10: more letters garbled, then noises, swallowed words, and at 10 only "mmm".
- Casual gags for one chat, a server or everywhere; or build your own with letter rules.
- **Style packs**: gags and colour themes from a file somebody made, checked before they are added. [PACKS.md](PACKS.md) has the format.
- A **gag of the day**: a random casual gag, from a list and strengths you choose, once a day or at each start. It never replaces a gag you chose.
- **Wearing in**: the longer a gag stays on unchanged, a step clearer or tighter every few hours. A lock is never made looser by it.

**Locks and keyholders**
- Timed locks, code, ice, dice, roulette, quota and mystery padlocks, with a hard release that always ends them.
- Keyholders get only the permissions you give: gag, adjust, release, lock, punish, rules, restraints, rename, toys
  and settings. Three roles (Caretaker, Trainer, Owner) set them in one go, and a welcome card tells them how to start.
- An owner of your collar can switch your safeword on with `!config safeword on`, and off too if you allowed that
  (needs the Settings and Lock permissions). You are told each time: see [Getting out](#getting-out).
- Twenty-three collar styles, gear in leather, rubber, rope, velvet or lace, lettering for the tag, and the gag moved to fit
  each picture of yours.
- Fourteen pride flags for the collar and leash.
- Tap anything you wear in the panel to see who put it on, who may take it off, and whether your safeword does.
- Collars drawn on your avatar, more than one owner if you want, contracts and an ownership card.

**Restraints and rules**
- Blindfold, earmuffs, mitts, cuffs, hood, leash, kennel and many more, each acting on your own Discord window.
- Message rations, forbidden words, required openings and endings, curfews, protocols, speech packs.
- Rules for one chat, one server, a keyholder's own chat or some hours: `!onlyif server 21:00-23:00 !slow 30`.
- Anything that gets blocked can tell you which rule it was, who set it and when it ends.
- Penalties and punishment ladders, a corner, and a whisper budget of clear words.

**Effects**
- About 30 small ones, all off until a keyholder switches one on with `!fx`: dust to wipe off your window, a visor that
  fogs as you type, chains that make scrolling heavy, numb fingers, a struggle bar, a gag that slips or learns.
- Plans for a random moment, by chance, at a mention or at a secret word. One strength from 1 to 10 for all of it.
- Curses that bring a piece back, a leash that follows its holder, and a master dial for gear and toys together.
- Knots and buckles to work through, roped-off channels, strike cards, and a collar that reacts, speaks and closes click
  by click. `!help effects` lists every command.

**Games and life**
- Scenes, ranks, check-ups, confessions, pacts, auctions and dice.
- Pets with care meters and tricks, toys with patterns, a coin shop, badges, streaks and a monthly wrap-up.

**Together**
- Your keyholders' plugins learn your collar and what you wear by themselves, even if it went on before they installed
  Voicebox, and draw it on your avatar. Silent, only between you and them, and you can switch it off.
- A command typed between two people who hold each other's keys has to say who it is for, so it never runs on both.
- The link works in a group chat made only of your keyholders, and the keyholder dashboard says when somebody's plugin is older than yours.

**Phone and extras**
- **Hotkeys** for your own commands, a **calm mode** without flashing, shaking or sounds, and a **light mode** for slower
  computers: nothing moves, and at its lightest there are no sounds, blurs or glows. What is hidden stays hidden.
- A **web remote** for a keyholder without Voicebox: a page with buttons on your own network, off until you switch it on.
- Your `!` commands work from your phone; other messages sent there while you're gagged are gagged afterwards.
- Alerts to a second account, or to a chat with all your keyholders.
- An **All settings** tab with search, stars and named setups, and an update check that reads one version number from GitHub
  once a day (`!set updateCheck off` stops it).
- **Setup codes**: copy one of your named setups as a short code for a friend to paste in, and three built-in starting points (new wearer, keyholder, quiet). Chats, servers and addresses never go in a code.
- The Health tab shows what the plugin holds and how long its beat takes, and copies a **problem report** for an issue with every account, chat and server number replaced.
- One status chip on your screen: drag it anywhere. It fades while you type and hides in full screen.
- The panel has one search box for everything, marks on tabs that need you, and a **Usage** tab: how much of the processor
  the plugin itself and each part of Discord use.
- A message that doesn't get through is tried again, without doubles; the Health tab shows what is waiting or failed.
- Optional add-ons, all off until you switch them on: ntfy push, Telegram, a webhook of your own, MQTT, Chaster, EmlaLock, Home Assistant, OpenShock and
  real toys through Intiface Central. Home Assistant can switch scenes to follow how you are held.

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

**[UPDATING.md](UPDATING.md)** has the whole guide: checking your version, updating with git, what to do when git
complains, and going back. The short version, in your `Vencord` folder, then restart Discord completely:

```sh
git -C src/userplugins/voicebox pull
pnpm build
```

Your settings, keyholders and locks stay. `!backup save` keeps a copy first if you want one. If you and a keyholder both
use Voicebox, both of you should update.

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
| `!why` | which rule stopped the last thing, who set it and when it ends |
| `!health` | is your PC enforcing, and is anything broken? |
| `!month`, `!usage`, `!whatsnew` | your month, your most used commands, what changed |
| `!config` (keyholder) | which of your settings they may change, with what each does |

## Using it with other people

Voicebox works with only you running it: your keyholders can type commands without installing anything. If they run it
too, the two plugins can talk, so their screen shows what is worn on you.

- **What happens:** when you start Discord while collared or locked, your plugin invites each keyholder's plugin (at most
  once a week each) to ask for your look. Opening your chat also makes their plugin ask, when what it knows is old. Yours
  answers, and keeps them up to date for two days. It all travels as silent messages in your direct chat with them, each
  one a tiny dot, deleted again a few seconds later.
- **Who:** only people you made keyholders, and only in a direct chat with them. Nobody else gets an answer, and a look
  from anybody you didn't ask is ignored.
- **What:** the collar (how it looks, who holds it, when it ends); and, unless you chose less, the gag, gear, colours,
  accessories and lock time. Never a word anybody wrote, never your settings.
- **See it:** the Health tab has a link log of what was sent and heard, and why when something was ignored. The Keys tab
  lists the people you hold keys for by how lately they were heard, with **Sync all** and a side-by-side view for two
  people who hold each other's keys.
- **A circle:** `!set circleChannel <id>` names a chat with all your keyholders. What would go to one of them goes there
  instead, pinging each. When that chat is a group made only of your keyholders (and your second account), the weekly
  invitation is one message there, and a keyholder's question in it is answered there once. A group with anybody else
  in it is never used.
- **Versions:** every link message says which version of Voicebox sent it, so the dashboard and the Keys tab can tell you
  when somebody's plugin is older than yours and some things may not sync.
- **Control:** `!set peerShare` is `off`, `collar` or `everything`; `!set peerHello off` stops the weekly invitation;
  `!set peerAsk off` stops your plugin asking others. Right-click someone → **Voicebox → Sync their look** asks at once;
  **Invite to sync** is on each keyholder in the Keys tab. The Health tab says what was shared and with whom.
- **Two people who hold each other's keys:** in their chat, a command with nobody named is for nobody. Say
  `!gag @them` or `!gag @me`. Questions like `!status` work as before.
- **A keyholder without Voicebox** can type commands, or use the **web remote** (Phone tab): a page with fixed buttons that
  your Discord serves on your own network while it runs. Pick whose it is, switch it on, and send them the address or its QR
  picture. They have to be on the same network, or on your Tailscale. Whoever has the address can press the buttons, so
  while you're locked or collared they only add. **New address** makes the old one stop working. On a home network the page
  isn't encrypted; over Tailscale it is.
- **Risk:** these are messages sent by your client without you typing them. They are few, silent, and only to people you
  chose, but Discord's terms don't allow client mods, and automatic messages add to that. If that worries you, set
  `peerShare` to `off`.

## Getting out

While the safeword is on (the default), `/safeword`, `!safeword`, or the safeword button in the panel or the plugin
settings releases every gag, lock and restraint at once, with no penalty. The one thing it can leave on is a steel
collar you chose beforehand to keep; removing its holder as keyholder takes that off at once.

You can switch the safeword on or off only while nothing is on you. An owner of your collar can switch it **on** at any
time, and whoever locked you can too. An owner may also switch it **off** at any time if you chose that beforehand
(`ownerSafeword` in the Safety tab, off by default). You can take that back whenever you like.

While it's off, a lock ends only by its timer, a keyholder, the hard release or your **emergency code**. That is a code you set beforehand, in the panel under Safety:
`!safeword your-code` ends everything at once, a steel collar too. It works once, and typed on your PC it is never
sent. From your phone it works too; that message can be read by whoever is in the chat, but by then the code is used up. It works again by itself if a message can't be gagged or your state can't be saved.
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
- **Privacy:** the web remote, when you switch it on, answers only addresses of your own network and Tailscale. Apart from
  that, Voicebox talks to nothing beyond Discord, except the add-ons you switch on, each to the one service you gave
  it, and the once-a-day look at the version number on GitHub. It talks to your keyholders' plugins as described [above](#using-it-with-other-people), and you can switch that off.
  Add-on keys are kept in your local settings and never typed into a chat.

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
Then only the broken part stops, and you are told which. The Health tab and `!health` show what has stopped working. The add-ons are tested against stand-ins, not real
accounts or hardware: try each yourself before relying on it.

## AI disclosure

Voicebox is built by a human maintainer with the help of an AI assistant, Anthropic's Claude, used through Claude Code.

**What the AI helped with**
- Optimizing and improving features that already existed.
- Finding and fixing bugs, writing tests, and keeping the docs up to date.
- One example is memory use: in the maintainer's own testing, the plugin went from about 4 GB of RAM to about 2 GB after
  an optimization pass. That is one example among several, not a benchmark. Your numbers will vary.

**What stays with the human**
- What the plugin is for, which features exist, and the rules it follows (consent first, the wearer stays in control).
- What gets released and when. Nothing is published without the maintainer's go-ahead.

**What that means for you**
AI-assisted code can still contain mistakes. The plugin has an automated test suite, but please report anything odd as
an issue. The Health tab can copy a problem report to paste into one.

## Tests

From the plugin folder inside a Vencord checkout with its dependencies installed:

```sh
node tests/run.mjs
```

The same tests run on GitHub for every push (see `.github/workflows/test.yml`). A tagged version such as `v10.4` gets a
release with a zip of the plugin.
