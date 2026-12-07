# Voicebox

A Vencord userplugin. Drop this folder into `src/userplugins/`, then build and inject Vencord.

The safeword can be switched on or off only while nothing is on you: no gag, restraint, lock or collar. While off, a lock ends only by
its timer, a keyholder or the hard release. It works again by itself if a message can't be gagged or state can't be saved.

Consensual gag roleplay for Vencord: outgoing messages are garbled, with locks, keyholders, penalties and restraints.
Only use it with people who have agreed to it.

## Getting out

While the safeword is on (the default), `/safeword`, `!safeword`, or the safeword button in the panel or the plugin
settings releases every gag, lock and restraint at once, with no penalty. The one thing it can leave on is a steel
collar you chose beforehand to keep (safeword-proof steel); removing its holder as keyholder takes that off at once.
Whether the safeword is on or off, every lock ends at its hard release (24 hours by default, as long as you set it).

## Using it

- The chat bar button opens the control panel. Right-click it to toggle a casual gag.
- `/gag help` lists commands and gags.
- Right-click a user to make them your keyholder, or to send them a command if you hold their key.
- Keyholders type `!help` (mentioning you in servers) to see what they may do.

## Intensity and restraints

Intensity 1-5 sets how much is garbled. Each step above adds to it: 6 noises between words, 7 no capitals or
punctuation, 8 words swallowed, 9 words clipped, 10 nothing but m. A creeping gag climbs all the way to 10.

Restraints: voice, deafen, blindfold, earmuffs, mitts, cuffs, sealed, corset, meek, blankface, blinkers, hood. All can
be switched in the panel, handed out by the punishment ladder, or set by a keyholder you allow "Restraints"
(`!restrain cuffs hood on`). Cuffs, sealed, corset, meek, blankface and mitts only act where you're gagged.

## Speech rules, the corner and more

- **Gags:** inflatable (swells per message, eases with silence), panel, pony, latex, muzzle.
- **Rules** (settings, or a keyholder you allow "Rules"): `!ration 10` messages an hour with `!grant 3` on top;
  `!protocol thirdperson noquestions please`; `!title Sir`; `!order ...` pins a standing order on your screen.
- **Restraints:** choker (160, 80, 40 characters; `!choker 2`), blinders, spreader bar (held in one server, DMs stay
  open), chastity belt (age-restricted channels), bark collar, voice permission (`!speak 30s`).
- **Corner** (`!corner 10m`, needs "Punish"): chat blacked out, nothing sent, at most an hour, runs on the clock.
- **Layering** keeps inner restraints on until the outer ones are off. **Predicament** puts another item on for ten
  minutes whenever one comes off. You can switch either only while no restraint is on.

The corner, spreader bar and chastity belt act without a gag or lock; places you excluded are left alone. The safeword,
a lock ending and the hard release clear all of these (without a lock, the corner ends within the hour).

## Phone and other devices

The desktop can only react after the fact. Your exact `!` commands work from the phone and answer there. Anything else
sent while gagged or held is re-gagged, cut to your limits or replaced with "mmph"; blocked attachments are edited off;
edits are checked too. **Phone lockdown** (off) also deletes what can't be gagged: permanent. The keyholder gets one
summary at most every five minutes. Nothing happens while desktop Discord is closed.

## Your own commands

Typed by you on any device, during a lock too. Keyholders using them are ignored; in servers only changes are answered.

- `!help`, `!status`, `!log`, and `!health` (is the desktop enforcing, and is anything broken?)
- `!set` lists groups, `!set rules` shows values, `!set wordLimit 10` changes one. Every setting is there. Text values
  count as words: on the desktop they're gagged; from the phone they apply and the message is re-gagged without a
  strike. A running lock keeps what it started with, except two or three keys.
- `!set safeword on` or `off` only works while you aren't gagged, restrained, locked or collared.
- `!keyholder add` or `remove` (with a mention, or in their DM)
- `!permit rename` or `!revoke release gag` (in their DM, or with their mention); `all` means every permission
- `!petserver on` or `off` where your pet name applies
- `!backup save` or `restore`: settings and keyholders, never the lock (the panel can also use a file)

## New in V4

- Restraints: `blindtype`, `heavycuffs`, `isolation` (only keyholder DMs), `latehearing`, `petspeak`, `waxseal`
  (others see a "gagged" line).
- Keyholders: `!lock still 1h` (only quiet time counts), `!opening Yes Sir`, `!swap yes = yes Miss`, `!presence idle`
  and `!bio ...` (need "Rename"; yours are put back), `!pet` and `!scold`.
- A status badge and darkening screen edges for strikes (both switchable).

## Speech, movement and ownership

- Gags: cleave, stuffed, doll, mime, drowsy.
- Speech: silenced, mayi (`!allow 3`), spoken, phrasebook (`!phrase hello`), review (`!ok 2`), nopings, shrink,
  `!kneel 10m yes Sir`.
- Movement: `!kennel 30m`, `!leash`, `!tug`, shackles, hobble, `!mummify 5m`.
- Screen: straitjacket, armbinder, callban, lights, shortsight, eyesdown.
- Padlocks: `!lock code 4821` (opened with `!code`), `quota 20`, `ice 1h`, `dice 10m 1h`, `roulette 1h`.
- Ownership (needs "Rename"): `!petname`, `!statustext`; `!collar`, `!board`, `!log`; two keys (setting).

The safeword, a release and the hard release clear all of these, and put your nickname and status back.

## The drone gag

`!gag drone` sends one of its programmed lines instead of your words ("Toy is free to be used.", "Drone will listen
to master." and others, in `core/gags.ts`). Pings and links stay. It speaks over other gags; spoiler and whisper still
wrap it. People reading see the line wherever the gag applies.

## V4.1

- Collar: `!collar steel` or `leather`. Steel adds choker 2, meek, third person, keyholder pings only, and only the
  holder loosens or unlocks, so your other keyholders can only add (switch `collarHolderOnly` does that last part for
  leather). A collar stays when a lock
  ends. Its holder can send `!attention`, `!program ...` and `!greeting ...` (your first message to them each day is
  that greeting, on its own); a daily report goes to them
  (`collarReport`).
- Rules: `!repeat ...`, `!restrain hood on 30m` (nobody takes it off sooner), `!curfew 23:00-07:00` and setting
  `curfew`, `!letters 500` and `letterRation`, `!pass` for the spreader bar, restraint `cooldown`.
- `pingPull`: a keyholder's @mention, ping-reply or DM to you switches Discord to that message. Not while you share
  your screen or use streamer mode, not into excluded places, and at most once in ten seconds. It doesn't count as a
  shackled channel change; other restraints still apply where you land. `!set pingPull off` stops it.
- `!help collar` explains the collar, to keyholders and to you.
- `noTakeBacks`: no deleting your messages while locked or collared. `blockNewContacts`: new locks block new DMs,
  friend requests and joining servers; blocking someone and leaving always work.
- Quick replies wait their turn. `strikeBurstSeconds` counts a burst once and `strikeFadeMinutes` fades strikes
  (new locks). `!try hood` tries an item for 30 seconds.

## V4.2

New restraints, on and off with `!restrain` like the others: `bell`, `letterban` (`!letter e`), `vocabulary`
(a strike takes a word; `!words ...`), `notyping`, `nosearch`, `muffled` (`!volume 30`), `ptt` (needs a push-to-talk
key), `talkbudget` (`!talk 5`) and `nocamera` (leaves the call if video can't be switched off).

- `!count 100` counts in the keyholder's DM. `!lines 20 ...` holds you to your keyholders' DMs until the lines are
  typed in the panel. A missed call starts a count to 20. Both give up after a day.
- `!wheel ...` fills a wheel of punishments and `!wheel` draws one. `!draw on` and `!deck ...` deal three each
  morning at 05:00.
- `!allowance messages 100`, `voice 30`, `screen 120`: a day's budget, shown on the badge.
- The collar is drawn on your own avatar as leather or steel, in the colour its holder picks with `!colour`.
  `summonBell` rings when they ping or DM you. Nobody else sees the drawing.
- A lock that ends leaves a summary in the log.

Typing, search, voice, camera and the drawn collar rest on Discord's insides: a Discord update can stop them.

## V4.3: the collar

- Drawn on it: a name tag (`!nametag`), the holder's charm, `!style velvet|ribbon|spiked|chain`, a chain while
  leashed, your gag, blindfold and earmuffs, a red glow with strikes, a padlock while locked, a swinging bell and the
  obedience ring. `collarMotion` stills it. A holder with the plugin sees the collar on your avatar too, learned from
  your `!status` and replies.
- `!tone tinkle|chime|deep`, `!tone rattle on`, `!zap`, `!collar tight 1-3`, `!mode quiet|play|formal`,
  `!heel 10m`, `!present on`, `!extend 1d` (never past your collar limit from when it went on) and `!reward 2h 15m`.
- All but `!zap` are the holder's alone and leave with the collar. Each still needs a permission: heel and attention
  "punish"; tight, mode (formal also "rules"), present, extend, greeting and drone lines "restrain"; a reward with
  time off "adjust", checked again when it pays out, never more than it took to earn and never under two keys.
- `!collar 1d` puts it on for less than your collar limit; extending stops at that limit, from when it went on.

## V5.0

Switched like other restraints with `!restrain`, or in the panel (a drawn figure there does it too):
`strikemuffle`, `thinkfirst` (30s wait; pulling a message back is a strike), `noretype`, `muzzledmic`, `soundonly`,
`faceless`, `narrow`, `covered`, `peephole`, `nameshuffle`, `noreactions`, `heldbottom`, `slowwalk`, `spotlight`,
`gloves`, `quietworld`, `cursor`, `answerpull`, `stayput`.

- **Speech:** gags `hum`, `echo` and `built` (`!gagrule r=w`); `!emoji`, `!signoff`, `!titles`, `!mytitle`, `!pack`,
  `!keep`. Your keyholders' names, as first seen, stay readable. A preview shows what the gag will say
  (`livePreview`); `noEdits` stops editing your messages while locked or collared.
- **Screen and sound:** `!show 5m`, `!sounds`, `!cursor`, `!wallpaper` (picture attached); a chime when your holder
  joins your call.
- **Gear and places:** `!outfit`, `!outfit save`, `!outfit total 30m`, `!weekend`, `!pair`, `!box`, `!bedtime`, the
  `mirror` padlock. Hood, mitts, cuffs and corset are drawn on your avatar.
- **Keyholders:** `!macro`, `!quiet`, commands on a wearer's message menu, cards in the panel, suggestions while
  typing, mistyped commands explained, and in your panel what each strike brings.
- **Collar and games:** styles `gold`, `crystal`, `heart` earned with obedience rings; days collared and milestones;
  `!owned on` (your status, others see it), `!card`, `!dare`, `!jar`, `!struggle`. `sealedSwitches` (off) lets your
  own settings only get tighter while locked or collared.
- **Tools:** the panel's self-check (also `!health`) tries every block without sending anything; save the log to a
  file; `phoneReactions` takes back reactions from other devices while reactions are blocked.

Under a holder-only or steel collar, the other keyholders can only add: what loosens or rewrites stays the holder's.
The screen, sound and phone parts rest on Discord's insides, and `quietworld` also patches how sounds are played.

## V6.0

- **Collar time:** `collarMaxDays` (7 by default, no maximum) limits a collar, counted from when it went on. `!extend` works for
  its holder, any keyholder with "Restraints" and you. In its last day the holder can offer `!renew 7d`, which you
  accept with `!renew accept`.
- **Safeword-proof steel** (on by default since 6.1; `!set proofSteel off` while free): a keyholder's steel collar and
  its steel rules stay through the safeword. Everything else goes. It still ends at its time limit, by its holder, when
  you remove that keyholder, when the plugin is off, or if the software breaks.
- **Collar lock** (6.1, on by default; `!set collarLock off` while free): your own commands can't take a keyholder's
  collar off, shorten it or take steel down a level, from any device. Restoring a backup keeps your holder as keyholder.
- **Locks:** `!hidetimer`, `!overtime`, `!releaseline`, and `threeKeys`. Every keyholder with "Release" can turn a
  key, also under a holder-only collar; there their keys open the lock only, and what you wear stays. Keys can't be
  added to a running lock under such a collar.
- **Your own commands** (`ownCommands`, on): typed `!` commands work on you while gagged, locked or collared, from
  the desktop or phone. In a straitjacket or armbinder only `!safeword`, `!help`, `!status`, `!revoke` and
  `!keyholder remove` do. They never undo more than your safeword could: switched off, they only add. A
  keyholder's collar and locks under keys stay. A command with words runs on your screen and isn't sent. In the DM
  of somebody you hold keys for, a command without a mention is theirs. Switching `ownCommands` back on waits until
  you're free; buttons and slash commands are as strict as before.
- **Quick:** `!menu` (answer with a number), `!+15` `!-15` `!+1h`, `!s`, `!today`.
- **Looks:** `!colour` (your own), `!collar custom` with `!build`, `!vow`, `!mycolour`, `!gearcolour`, `!wear ears
  tail`, a theme, every gag drawn, bars while kennelled, buckle-on and collaring animations, a "My collar" tab.
- **Pets:** `!pettype`, `!meter`, `!noise`, `!actions`, `!mystery`.

## V7.0: toys

A keyholder needs the new "Toys" permission (off until you give it). Any keyholder with it may use toys, not only your
collar's holder. `!help toys` lists everything.

- `!toy wand 3 5m`: toys are wand, feather, paddle, icecube and candle (up to three at once, 30 minutes at most), with
  patterns pulse, wave, tease, random, voice, mic, typing and still. `!toy clicker`, `!toy mystery 3m`, `!toy stop`,
  `!toy surprise 20m 18:00-23:00`, `!toy reward feather`, `!toy jar paddle`, `!teasemeter ...`, `!clickline ...` and
  `!maketoy ...` for toys of their own.
- Toys also work as punishments (ladder, wheel, deck, `!punish`). "random" never picks one.
- On your screen they pulse, jitter, shake, frost or glow, and make their sounds; the paddle and candle leave fading
  marks on your avatar. While one runs, your words stutter and pick up little sounds in your keyholders' DMs
  (`toyWords`), and in age-restricted channels only if you switch `toyWordsNsfw` on.
- Everything holds still while your screen is shared and in excluded places.
- **Your stop:** `!toy stop`, or the button on the Toys tab, ends everything at any time, safeword on or off. The
  safeword, a lock ending, the hard release and a collar running out do too. Taking a keyholder's permission away ends
  what they set going.
- **Real device (beta, off):** `toyDevice` drives a vibrating toy through the free app Intiface Central on this
  computer. Local address only, vibration only, never above `toyDeviceStrength` (30%) or past `toyDeviceMinutes` (10)
  without a rest. It stops on every stop above, a shared screen, switching it or the plugin off, and Discord closing.
  After a lost connection or a restart only a new toy moves it. **Never tried on real hardware.**

Voice and mic patterns, typing, the effects and the sounds rest on Discord's insides and haven't been seen live.

## V7.1: no way past your own gag

Your own commands no longer give your words a way past what holds you.

- `!ending`, `!opening`, `!keep`, `!gagrule`, `!phrase`, `!kneel` and `!releaseline` take words from keyholders only.
  Taking one away (`!ending off`) works as before.
- While you're held (gagged, locked, in the corner, kneeling or restrained in speech), your own `!actions`, `!petname`,
  `!statustext` and `!bio` are refused. Actions you chose while free stay off gagged messages.
- While held, `!set` refuses new words for `phrasebook`, `statusCollarText`, `collarVow` and `excludedPlaces`; under a
  casual gag also `requiredEnding`, `requiredOpening`, `vocabulary`, `customSwaps` and `customFillers` (a lock keeps
  its own copy of those). Restoring a backup leaves the same ones as they are.
- A collar of your own asks no vow while you're held.
- A command with words for somebody you hold keys for goes out only where you could say those words yourself.
  Commands without words still go.
- From another device, a refused command counts like any other message.

Still open on purpose: the Vencord settings screen and the panel can change gag settings (switch `sealedSwitches` on
to stop loosening while locked or collared), and commands that work, typed on your phone, post as typed (re-gagged
when `regagOtherDevice` is on).

## V7.2: the blackout blindfold

- A blindfold darkens the whole Discord window: light 20%, medium 50%, heavy `blindfoldHeavyPercent` (80-100, default
  100), and still blurs other people's messages. Typing and clicks go through. A running lock's excluded places stay
  lit.
- Heavy shows a line: the keyholder's, else your `blindfoldLine`.
- `!blindfold 15m` ends by itself; `!blindfold on` stays until a keyholder lifts it; add words for the line.
- `!darktimer real` shows the time left (or time spent), `!darktimer troll 3h` a countdown that jumps and never ends,
  `!darktimer off` none. `!peek 10s` lifts it for a moment. Both are for keyholders with "Adjust".
- A keyholder's blindfold stays on: your commands, panel and presets can't take it off. The safeword (when on) and a
  lock ending do, and so does removing that keyholder or taking away their Adjust, Restraints and Punish.
- It only gets darker while it's on. Surprises and punishments can black you out too.
- Running toys shimmer through. Windows pop-ups read "You're blindfolded" for every chat while it's on.
- `!ungag` now takes off every casual gag, wherever it was put on.
- Your number settings have no maximum, except percentages and gag intensity (a typed `!set` takes up to nine digits).
  Locks, collars and the blindfold stop counting at 100 years.

## V8.0: alerts on your phone, and punishments for rudeness and chance

**Alerts as messages.** Put your second account's id in the settings (`alertAccount`: only there, never typed into a
chat). Every alert that pops up on your screen is also sent to that account as a direct message from this one, so a
phone or another device shows it. `alertLevel` says how much: none, important ones (default: locks, timers, commands,
dares, toys) or everything. `alertQuiet` (like `22:00-08:00`) holds them back and sends one message when it ends.
At most three messages a minute; a flood is merged. `/gag alerttest` sends one test. `!alerts` lists the last twenty.
Your second account can send `!status`, `!log`, `!today` or `!alerts` in that chat and gets the card back; nothing else
it writes does anything. Alerts carry whatever your screen shows, a keyholder's words included, but only to that account.

**Rudeness** (all need "Punish"; they work under a collar with no lock, and the collar's holder sets them up):
- `!rude` (or a 😠 reaction on your message, with reaction controls on) fills the sass jar and charges the tax.
  `!sass 5 corner 30m` makes five rude strikes fill the jar, then ten minutes of corner time (or `chaos` for the dice);
  one strike drains per 30 minutes of quiet (an hour if no time is given). `!tax 5m` adds that to the collar's time
  per strike, never past your own collar limit; `!tax cap 30m` stops it for the day. Each of them has `off`.
- `!chaos 3` rolls 1 to 5 severity: one effect for 5-10 minutes up to three for up to an hour, from the existing
  punishments (never toys). `!reroll` (yours) swaps the last roll once a day within five minutes.
- `!curse 30m` (at most an hour, or `off`) puts a new random effect on every few minutes until it ends.
- **Double or dare:** `!dares add stand on one leg` (or `!dares on`, `clear`, `off`) lets you take a dare when punished.
  `!dodare` halves your longest punishment at once and shows you a dare on your screen; send `!dared` before the
  punishment's first end, or it comes back at its full length. Needs your safeword to work, like your other own commands
  that ease things.
- The safeword, a hard release, the collar limit and removing the keyholder clear all of it. Under a holder-only collar
  other keyholders can add (`!rude`, `!chaos`, `!curse`) but not ease or set up.
- None of this has been seen in real Discord yet; the alert messages are the part that most needs a live look.

**Put-on animations.** When a piece goes on (by a keyholder, a timer, a punishment or yourself) its drawing arrives in
the middle of your window for about two and a half seconds, over a sweep across the window: straitjacket and armbinder
are cinched tight with straps, a hood drops from above, a blindfold wraps across, mitts, cuffs and shackles slam shut,
a sack is pulled down and dims the window, padlocks, chokers and gags buckle. Several pieces at once play the heaviest
one with a "+2" for the rest. Nothing plays when something comes off. Cuffs, mitts, hood and blindfold use the colour
chosen for them. `putOnMotion` (on, in Looks, never sealed) switches it off; with reduced motion set in the system,
the drawing only fades.
**Sack:** `!restrain sack on` is a hood, mitts and muffled ears in one piece, and comes off as one.

## V9: more animations, strikes under a collar, phone extras, games

- **Animations:** a piece coming off plays a short release (about 1.2s), a failed `!struggle` shakes the piece, a mummify
  start plays a bandage; every move has a sound; a sack adds a coarse weave over the window while worn, a jacket or
  binder shows straps at the edges; jacket, binder and sack are drawn on the avatar; `!gearcolour` now takes jacket,
  binder, sack, shackles and choker.
- **Conduct strikes** (Punish; work under a collar with no lock): the collar's holder sets a ladder, `!conduct 1: whisper; 3: corner`
  (`!conduct fade 30m`, `!conduct off`); any keyholder with Punish adds a strike with `!strike` (or a rude strike when a
  ladder is set), and what the ladder says lands for ten minutes. A toy on the ladder only starts when whoever strikes
  also holds Toys. `!good` takes one back (and one unit out of the sass jar), for whoever set it up or the collar's
  holder. One strike fades per hour of quiet unless the holder changed it. Strikes show in `!status`.
- **More to punish with and surprise with:** a sack is a punishment too, and surprises can now also use a sack,
  armbinder, deafening, shackles, hobble, blind typing, shuffled names or pet speech (each with its own switch, all off).
- **Phone:** `alertMuted` (like `toy, rude`) mutes kinds; `alertSummaryHour` sends a morning summary once a day;
  `alertLive` keeps one live status message in the chat with your second account, edited once a minute without a buzz;
  `!confirm` from that account answers a lock you asked for on the computer.
- **Games:** `!inspect` lists every piece with its time; `!roulette 3 10m` puts that many random pieces on for that
  long; `!race 2m Please stop` puts a piece on every two minutes (mitts, cuffs, hood, armbinder, blindfold,
  straitjacket, thirty minutes each) until you type the line, or the six are on.
- **Tools:** `!set find motion` looks settings up by part of a name; `!help sass` shows one command's examples.
- Not built: a keyholder-side animation (it would run in their plugin), the escape game, a separate scene feature
  (`!macro` already saves a keyholder's commands under a name), and the keyholder digest and viewer for the second account.

## V9.4: Addons

The **Addons** tab reaches outside services you choose. Everything is off until you switch it on, each addon has its own
switch, keys and status, and if one fails (it says so once) nothing else in the plugin is touched. Local only: the plugin
code goes nowhere; an addon only sends the small request its service needs.

- **Where keys live:** typed in the Addons tab, kept in your saved settings, hidden from the settings list, left out of
  backups and exports, and impossible to set or read from a chat (`!set` has no such name). The panel shows only the last
  four characters. "Forget its keys" wipes them.
- **One road out:** every call goes through Discord's main process, which checks the address again against that addon's own
  host (Chaster: `api.chaster.app`; EmlaLock: `api.emlalock.com/info`; ntfy and Home Assistant: your own server, https, or
  plain http on your own network only), sends three headers, follows no redirect and reads a small answer.
- **Pace and log:** each addon has its own calls-a-minute limit and waits out a refusal (a "too many requests" answer, then
  doubling waits up to 15 minutes). "What was called" lists host, path and answer; never a key, a query or a body.
- **ntfy push:** alerts reach your phone through the ntfy app, sharing your alert level, muted kinds, quiet hours and the
  three-a-minute limit with the second account. Pick a topic nobody could guess (8+ characters).
- **Chaster** (your own developer token; the API is in beta and its answers were read from its docs, not from a real
  account): shows your lock, tells you what happens on it, and can link a gag to it: while a lock runs a gag of your chosen
  level is held on a five-minute lease (two levels tighter while the lock is frozen). A real lock, someone else's gag or
  taking the gag off (safeword, `!ungag`) pauses the link for an hour. Every strike can add minutes to your real lock; that
  is the one thing here that changes something outside, so it is off by default and held to your cap for one ask
  (`addonChasterMaxMinutes`, 30) and a day (`addonChasterDayMinutes`, 120). Time is only ever added, and counted only once
  Chaster took it.
- **EmlaLock:** shows your session, read only.
- **Home Assistant (admins only):** needs a long-lived token of an administrator account. The plugin checks that by asking
  for something only an admin may read (the error log, only its status), and until that is confirmed the lights, the
  reminders and the keyholders' light asks stay off and out of the panel. Only the lights you name and notify services are
  ever called. Lights show how you're held (red locked, purple collared, orange bound, yellow gagged; optionally off when free);
  a dare is told to your phone.
- **Device patterns:** `addonPatterns` ("dare=pulse, rude=tick") plays tick, pulse, wave, heartbeat or long on your real
  device when that kind of alert comes up. A pattern is a share of your device's own cap, lasts at most ten seconds, comes at most
  six in ten minutes (20 s apart), holds still while your screen is shared, and ends at once on `!toy stop`, the panel's
  stop and the safeword. Any alert of a chosen kind plays it, whoever caused it.
- **Intiface, any version:** the device speaks protocol 3 first, then 4, 2 and 1, with a remembered choice per address;
  vibration only, as before. The live status message also shows the device.
- **`!addon` for keyholders:** `!addon ntfy ping`, `!addon ha flash|on|off`, `!addon chaster addtime 10m`,
  `!addon toy pulse`. Only what you allowed in `addonIntents` (empty = nothing), with Adjust (Toys for the device), never for
  yourself, never past a holder-only collar for anyone else, and nothing they type is ever repeated. `!addon test chaster`
  (or ntfy, emlalock, homeassistant) is your own dry run.
- **Profile card:** paste the scores of a test (`96% Experimentalist` lines) and its result link; a dedicated row takes your
  bdsmtest.org result (`https://bdsmtest.org/r/…`). Nothing is fetched from any site: links are only shown and opened in your
  browser, and the card stays on this computer. "APIs I'd like" is a notes list for planning; nothing in it is ever called.
- **Not seen live:** none of the real services was called for real (no accounts were used); the requests follow their docs and
  are tested against stand-ins. Try each with "Test it now" before relying on it.

## V9.5: one look, your own side, commands that wait, upkeep

- **One look for everything it says.** Cards are grouped under headers (🎀 Worn, 🎲 Fun, ⛓️ Collar, ⏱️ Time …) with bullets, quotes
  for what a keyholder set, `-#` small print, `<t:…>` times that show in your own timezone, one progress bar (`▰▰▱▱▱ 2/5`),
  and a long card is cut at a header so no part passes 1,900 characters. A short answer gets ✅ or ⚠️ in front. What other
  plugins read stays as it was: the first line of the status (`**Strict lock** …`, `**Gagged**`, `**Not gagged**`), the
  `**Collar** held by <@…>` line, `Collar off.` and every `[Voicebox]` line.
- **`!status short|full`, `!rules`** (what limits you now, in groups, by kind and count only: no forbidden word is ever
  repeated), `!help <command>` (usage in a code block, what it does, what it needs), commands a keyholder lacks are struck
  through in their help, and `!menu` ends with `!rules`.
- **Your own side** (nothing here is sent to anyone): `!mood 1-5` (the average shows in your status only with `shareMood`),
  streaks and badges (cosmetic), a weekly report (`weeklyReport`), `/gag note`, `/gag notes [number to remove]`,
  `/gag nick @holder Name` (your alerts use it), `/gag week`, `/gag calendar`, `!exclude here 2h|off|list` (only while you are
  free, since leaving a place alone loosens things), bundles of settings (`!bundle save night`, `!bundle night`, `!bundle list`,
  `!bundle delete night`; a bundle never loosens what a lock or collar holds, and a value that no longer fits is left out),
  `modeSchedule` ("weekday=mon-fri, weekend=sat+sun" puts a bundle on by itself once a day), put-on sound packs
  (`putOnSounds`: default, leather, metal, silk).
- **New "My side" tab** in the panel: the calendar of what is dated in the next seven days, notes, a name for each keyholder,
  bundles, and a preview of each card as it will look in Discord.
- **For keyholders:** `!handover words` leaves a note for the next keyholder (read only with `!handover` in their own DM, never
  by who wrote it), `!at 21:00 !gag ball 1h` / `!at 30m …` and `!when strikes 3 !corner 10m` (up to five each, a day ahead at
  most; they run as that keyholder with what they may do *then*, and you see which command and when, never its words;
  `!at` and `!when` alone list yours, `!at cancel` clears them), `!macro copy name @other` between your keyholders, and the
  wearer's `twoPerson` ("release, unlock") makes those commands wait for `!agree` from a second keyholder within five minutes
  (who must be allowed the command too). Unbinding drops what was queued, and so does removing the keyholder who queued it.
- **Upkeep:** `!health` is a card with your addons' own status lines and the watchdog; `!health live` adds this session's
  numbers; with `startReport` one card says what started 20 seconds after each start; a backup now carries bundles and nicknames
  (still never a key, token or topic); the panel's Health shows whether the watchdog is running (it reads the watchdog's
  heartbeat, read only).
- **Not seen live:** the new cards, the My side tab and the sound packs have only been tested, not looked at in Discord.

## V9.6: help pages, your looks, wheel, riddle, mystery box, upkeep

- **Help and cards:** your `!help` has three pages (`!help 2`, `!help 3`; the eight commands you use most come first, topics one
  per line). Counts read "1 day", never "day(s)". `!card` names which kinds of rules are kept. `cardIcons` (default, soft, steel,
  neko) swaps the header icons only. `cardTitle` (your words) and the pet name head cards under the first line, which stays as
  other plugins read it (`petNameCards`). A lock shows a progress bar. `!status` is short in servers and full in DMs
  (`shortInServers`; `!status full|short` still asks for either). Chaster's end shows on the status as a time in your timezone.
- **`!profile`** (collar, badges; test scores only with `profileShareScores`, and never while anything holds your words) and
  **`!contract`** (their side, yours, how it ends: kinds and switches only).
- **Play:** `!gagwheel [styles] [time]` picks a gag and puts it on like `!gag` (a wheel spins on your screen, unless
  `putOnMotion` is off or your screen is shared). `!riddle 15m question = answer` (Adjust, timed lock; the question is told only
  to you, like your other alerts; five misses close it; it never opens the lock by itself, a minute is left); you answer with `!solve word` (up
  to three words, and only while a riddle is open). `!mysterybox 1h` draws one common or two rare pieces, said when it opens.
- **Screen:** `hoodFog` fogs the window's edges under a hood; `leashTrail` draws a chain behind your pointer on a leash;
  `petAccessories` ("kitten=ears,bell; puppy=tail": ears, tail, bow, bell) chooses what each pet type wears.
- **Phone and addons:** each kind of alert has its own ntfy priority and icon (`addonNtfyPriority` "dare=5, toy=1" overrides the
  priority). Beside the Home Assistant test, a Tailscale address shows whether Tailscale is connected, and when it comes back
  Home Assistant is tried again by itself.
- **Upkeep:** a Home tab in the panel; what's new once after an update (`showWhatsNew`) and `!whatsnew`; Health shows the
  watchdog's last restart and how to start it; `!usage` lists your most used commands. The version now reads 9.6.
- **Not seen live:** the wheel, fog, leash trail, Home tab and the new accessories have only been tested, not looked at.
- **Result pictures:** a saved test can have a picture you choose from your files (a screenshot, or the one the site saves;
  png, jpg, gif, webp or avif up to 8 MB). It shows in Addons and in My side's Profile preview, is kept in Vencord's local
  store, never goes into chat or a backup, and is removed with its test. Nothing is fetched from bdsmtest.org, which refuses
  automated requests. A Chaster lock whose time has run out now says it is waiting to be unlocked.

## V9.7: companions, moments, little games, looks and the phone

- **Pets:** `!pettype fox|wolf` bring their own speech, ears and tail. `!care on` gives food, water and play meters
  (`careDrainHours`: how long a full food bar lasts; water lasts half as long, play half again as long); `!feed`, `!water`,
  `!play` top them up, and one under 25% ends your messages. `!naming Bunny Mochi Pip`: react 1️⃣ 2️⃣ or 3️⃣ on that message to
  pick. `!trick sit` is answered with the one word; five times makes it mastered, with a badge, and missing one costs nothing.
  `!passport` shows kind, name, tricks and `petTreat`.
- **Moments:** `!nap 20m` (a blanket on your avatar, drowsy endings); `!statue 10m` (silenced and stay put, with a plaque;
  `!plaque` reads it); `!ootd black hoodie` logs your outfit (only you, and never while anything holds your words) and `!ootd`
  shows it; a day without a strike adds a sticker to `!profile`.
- **Games and cards:** `!hilo 10m` then `!higher` or `!lower` (right takes the time off, wrong adds it); `!guessgame 20m` hides
  the timer for one `!guess 1h20m` (within 5% takes it all off, within 20% half). Neither opens a lock: a minute is left.
  `!mine` lists the kinds of things a keyholder has set, never the words. A `!hilo` stake is never more than that keyholder
  may still add to the lock (`sharedCapMinutes`), and `!statue` lasts a week at most. In `twoPerson`, `restrain` also covers
  `!statue`, `petname` covers `!naming`, and `hidetimer` covers `!guessgame`.
- **Looks and sound:** `avatarFrame` (chains, ribbons, sparkles), `gagPattern` (dots, stripes, hearts), `screenBorder` (bars,
  lace, neon), `gearTyping` (cuffs clink, mitts thud, a collar bell tinkles; needs sound effects), `!jingle trill` (a
  keyholder's own notes when they message you), and an ID badge on the panel's Home tab.
- **Status on your phone:** in Addons under ntfy, give the status line a second topic and subscribe to it. It goes out quietly
  (priority 1) when something changes, and every half hour while a timer runs. The ntfy docs describe no home-screen widget of
  its own; for one, have an automation app copy the message into a widget (below).
- **Android Tasker:** switch on "Tag pushes by kind". In Tasker make a profile with Event, System, Intent Received, action
  `io.heckel.ntfy.MESSAGE_RECEIVED`. The task gets `%topic`, `%title`, `%message` and `%tags`; run it when `%tags` contains
  `voicebox-dare`, `voicebox-rude`, `voicebox-dice`, `voicebox-toy`, `voicebox-lock`, `voicebox-other` or `voicebox-status`.
  Muting the topic in the ntfy app stops the popups. (From docs.ntfy.sh/subscribe/phone.)
- **Not seen live:** none of this has been looked at or heard in Discord, and the Tasker side has not been tried on a phone.

## V9.8: pets that grow, capture, a dashboard, pictures

- **Pets:** `!pettype deer` or `raccoon`. Days in the collar move you through New, Settled (7), Trusted (30) and Devoted (100):
  the stage shows on `!passport`, the collar's tag colour and the ID badge. At 7, 30 and 100 days you get an anniversary notice
  on your screen and a line on `!profile`; nothing is posted.
- **Pet bed:** `!bed plushie` (cushion, blanket, plushie, bone, yarn, lantern, ribbon, star, or off) shows on your profile.
- **Keyholder:** `!dash` puts your state and numbered actions on one card. `!capture 20m` (or off; needs "Restrain", a week at
  most) adds cuffs and stay put; you get three `!escape` tries at 1 in 4 each. `!double` offers double or nothing on the open
  task, and your `!double` takes it. In `twoPerson`, `restrain` also covers `!capture` and `removetime` covers `!double`.
- **On your screen, all off by default:** `screenPadlock` (a padlock that fills as the timer runs), `gagBubbles` (bubbles round
  your messages while locked or gagged), `taskbarTime` (time left as a bar on the taskbar icon; restart Discord fully once). A
  hidden timer shows neither the padlock nor the bar.
- **Files:** the Home tab saves your ID badge as a PNG and a scrapbook of your collar history as an HTML page, on your PC.
- **Push icons:** `addonNtfyHolderTags` like `123456789012345678=crown` swaps in that icon for pushes about their commands.
- **Not seen live:** none of this has been looked at in Discord, on the taskbar or on a phone.

## Two collar owners

Put two keyholder ids in `collarPair`. A collar from either one makes both its owners until it comes off: the collar line
reads "held by A and B", both have the holder's say over it (including taking it off), and its days count for each. Their
other permissions stay as you set them. The setting is greyed out while a collar is on, and a change counts from the next
collar. Collar reports and the contract's permission list still follow whoever put it on. Not seen live.

While a collar is already on, whoever put it on can send `!coowner` with another keyholder's mention or id (needs
"Restrain"; `!coowner off` ends it). Only they can: not you, and not the second owner. With your mention too, yours comes
first. In `twoPerson`, `collar` also covers `!coowner`.

## V7.3: torch, dark sounds, sensory set, reaction toys

- `!torch 3 30s` (size 1-5, time optional; `!torch off`): on a heavy blindfold, a circle around your pointer shows
  through the black, and the blur on messages is lifted so it can be read. Needs "Adjust".
- `!darksound heartbeat|rain|clock` (or off): plays only on your computer while the screen is black: not while
  peeking, in a lock's excluded places or while your screen is shared. `blindfoldSounds` (on) is your switch; your
  sound volume applies, the sound effects switch doesn't. Needs "Adjust".
- `!deprive 15m Quiet now`: blindfold, earmuffs and voice gag together; with a time all three lift together, without
  one until `!deprive off`. Needs "Adjust" and "Restraints". The blindfold is theirs like any other.
- **Reaction toys:** with `reactionControls` on, a keyholder who holds "Toys" reacts to one of your messages: 🪄 wand,
  🪶 feather, 🏓 paddle, 🧊 ice cube, 🕯️ candle (three minutes), 🛑 stops their own toys at once.
- **More under the earmuffs:** `!noise` now takes rain, ocean, wind, heartbeat, clock and fire as well as white and
  purr; `hushNoise` has the same list.
- None of the new screen or sound parts has been seen in real Discord yet.

## The collar

`!collar` from a keyholder with "Restraints" (or typed by you, for a collar of your own). It stays when a lock ends. It
comes off when its holder takes it off, at its own time limit, with a safeword (leather and custom; steel only if you
switched safeword-proof off), or when you remove that keyholder. While it's on the safeword can't be switched, and buttons take
nothing off. On your screen: a ring round your avatar, their messages edged in colour, a banner and the badge.
`collarTag` (off) puts "collared by ..." under your gagged messages.

## Standalone

Voicebox is standalone on purpose: it talks to no other userplugins and to nothing on the internet beyond Discord. The
exceptions are yours to switch on, one by one: the real-device beta connects to Intiface Central on this computer, and
each addon (see "V9.4: Addons") reaches the one service you gave it keys for. All are off until you switch them on. It only
needs the parts of Vencord it lists as dependencies.

## What it cannot enforce

Removing Vencord, editing its files while Discord is closed, another account, and messages from another device while
desktop Discord is closed. Client mods are against Discord's terms, and automatic replies or edits add to the risk.

## Tests

    node tests/run.mjs

## Round 19 (V9.9)
Owners: `!owners` (week, log), `!ownerrole strict|soft`, a task of two owners needs both `!approve` (one yes pays half), a joint anniversary at 30 days.
Keyholders: `!pin`, `!snooze`, `!howareyou`, `!flip`, `!diceduel`, `!rps`, `!praisejar` (opens on Sundays), `!treats`, `!toybox`, `!licence renew`.
You: `!remind`, `!treat`, `!walk`, `!shop`/`!buy`, `!diary`, `!quiz`, `!quests`, `!kind`, `!petshow`, `!level`, `!badges`, `!season`. `!whatsnew all` shows every version.
Addons: **OpenShock** (`!addon openshock vibrate|sound|shock`): the wearer's own token and device id stay in hidden settings; the keyholder needs the Toys permission and your allow-list entry; strength, time and the rest between actions are yours, never the keyholder's; the shock is off until switched on; only `api.openshock.app` and two paths are reachable. **Tested only against a stand-in:** no real account was used, so the control address and body follow the service's public notes and may need a fix on first real use (try `!addon test openshock`, then a vibrate on yourself). Intiface's settings moved to the Addons tab.
Conduct ladder: a rung like `3: days2` (or `3: hood, days1`) adds days to the collar when that strike lands; only the collar's holder gets them, only while the collar is on, never past its limit. `!strike` needs no gag or lock.
Forbidden words now apply with no gag on as well (blocked or timed as you set it, edits included; commands and excluded places are left alone).
Co-owners: a collar can have two co-owners besides whoever put it on (`!coowner @x` fills the next slot, `!coowner off` frees the latest); all three have the same perks, tasks need every owner to `!approve` (some yes pays half).
Round 20: `!spank 5` (a keyholder with Punish gives spanks, counted, no game), `!uniform a, b, c` (a keyholder with Rules sets today's outfit list; you see it with `!uniform` and `!uniform tick 2`; the last tick pays one coin), `!book` (keyholders write, spanks write themselves, only you read it; keeps the last 40), and an ntfy status line option that adds your level, theme and walking streak for a phone widget.
