# Changelog

Newest first. What the plugin does today is in the [README](README.md).

## V10.7

Everything new starts switched off and needs the permission named in `!help effects`. Numbers and times have no highest
value, and all of it ends with a release or your safeword.

- **Light mode** for slower computers: `!set lightMode light` stops everything that moves, `lightest` also leaves out sounds,
  blurs and glows. What hides something hides it as much as before. The switch is on the Usage tab, next to what it saves.
- **Who can undo it:** in the panel, tap anything you wear to see who put it on, who may take it off and with which
  command, when it ends, and whether your safeword ends it. It tries the command for each of them, so the answer is right.
- **Web remote:** a page with buttons and a slider for a keyholder without Voicebox. It opens in any browser on your own
  network or Tailscale, and nowhere else. You choose whose it is; it has that keyholder's permissions and only fixed
  buttons, and while you're locked or collared it only adds. Off until you switch it on (Phone tab).
- **Update from the panel:** each step is shown while it runs, **Build the files I have** works for a copy you replaced by
  hand, and a button restarts Discord afterwards.
- **Curses:** `!cursed hood 10m 3d` puts a piece back 10 minutes after it comes off, for 3 days. `!fx spread 1d` lets the
  curse take one more piece each day. Every curse leaves a mark on your collar, which glows when it is nearly over.
- **The master dial:** `!dial 7`, or the slider in the panel and the keyholder's remote, moves gear and toys together.
  `!dial 7 gear` leaves the toys as they are.
- **More effects:**
  - `!fx name swap` turns every word for yourself into your pet name; `strict` holds the message back instead.
  - `!fx halfheard 30%` muffles what others write, except near your name.
  - `!fx follow` ties the leash where the collar's holder writes, types or calls. It never joins a call for you.
  - `!fx doubleknot` needs a second keyholder before the leash comes off.
  - `!fx spiral 6% 1m` draws a faint, slow spiral behind the chat.
- **Looks:** fourteen pride flags for your collar and leash, and a padlock that springs open when a lock ends. Both are on
  the My collar tab.
- **Commands:** `!help now` shows only what fits this moment. A few letters of a command are enough when only one fits, and
  a typing mistake gets a "did you mean".
- **Link previews:** blinkers and covered pictures also cover Discord's newer previews.
- **Held means held:** a test now tries every command while you're locked and collared. It found these, all closed: a milder
  toy setup of your own replaced a keyholder's, your words replaced theirs on a blindfold, new lines replaced the longer
  set you still owed, and a collar of your own kept a keyholder out.
- **Alerts off means off:** an alert held through quiet hours no longer reaches you after you switched alerts off.
- Inside: the largest files are split by subject, and a test loads the plugin in the order Discord does.

## V10.6.1

- **Held means held:** while you're locked or collared, your own `!strength` and `!fx` make nothing lighter, and what you
  added yourself stays on until you're free. If you have "own commands" switched on, they still undo what your safeword
  could. Before, `!strength all 1` or `!fx gagslip 100%` weakened a gag somebody else had locked.
- `!fx patterns` and `!fx notches` count as making things lighter too, so on a steel collar only its holder sets them.
- `!punish` from a keyholder without the Toys permission no longer starts a toy from a strike ladder or a full strike card.
  The rest of that rung still lands, and the card waits. A lock's own rules work as before.

## V10.6

Everything here starts switched off, needs the permission named in `!help effects`, stays on your own screen or in
messages you send yourself, and ends with a release or your safeword. Numbers and times have no highest value; only
percentages and the strength from 1 to 10 do. Calm mode leaves out what shakes, flashes or makes a sound.

- **Effects:** `!fx name` switches one on, `!fx name off` ends it, and `!fx` alone lists them.
  - Wearing: `strain`, `fight` (a bar that fills as you struggle), `numb`, `chains`, `steps`, `slip`, `dust`, `fog`,
    `hood open/eyes/closed`, `ringing`, `joined` (send takes two presses), `pull`, `display`, `number`, `memory`,
    `tangled` and `order`.
  - Gags: `gagslip`, `drool`, `clumsy`, `learn` and `bite`.
  - Collar: `react`, `leash`, `voice soft/strict/playful/cold`, `clicks` and `notches`.
  - Sound and toys: `key` and `patterns`.
- **Plans:** `!plan corner 5m-40m for 2m-10m` lets something happen at a random moment for a random length. It can also go
  by chance per message (`10%`), a chance that grows (`grow 2%`), a mention (`called 10%`) or a secret word (`word
  please`), with `warn` or `hint` before it and `anyone` to sign it with a random keyholder's name. You choose the odds:
  `!odds light`, `even` or `strong`. `!rare 1000 words` is a message that almost never comes.
- **Strength:** `!strength 7`, `up` or `down`, for everything or one effect. `!fx back` makes it stronger after a break,
  `!fx typing` lets it follow how fast you type, `!fx attention` ties it to the attention bar, and `!fx dial 2h` only lets
  it go up. Keyholders who run Voicebox see arrows when they point at your messages.
- **Pieces:** `!knots cuffs 4` (a small task for each), `!buckles hood 3 2m`, `!fitcheck hood`, and `!velvet here not before
  your chores` to rope a channel off. You answer with `!untie`, `!unbuckle` and `!fits`.
- **Strikes:** `!strikes on` counts them by kind (speech, manners, movement, tasks), each with a ladder of its own;
  `!strikecard 10 corner 10m` punches a hole for each; `!fx fitting` picks a penalty that suits what was done.
- **Gags:** `!pump 2 10m` pumps an inflatable gag that leaks again, with a gauge on your screen; `!pushin` for one that
  slipped.
- **Collar:** `!path 7d 30d` earns steel and then custom, `!notch 2 meek` ties a rule to a notch. New designs: posture,
  O-ring, tech, maid, cat, corset, harness, band and fur.
- **For keyholders:** `!surprise` picks something that fits, `!suggest` names three. Both are in the menu on a wearer's
  message too.
- **Toys:** the patterns `words` (a pulse for each word a keyholder writes) and `tune`, and `!pattern wave` to guess one.
- **Fixed:** a custom gag no longer stumbles over letters whose small form is written differently, like İ, and a sack from a weekend outfit counts as the
  hood, mitts and muffled ears it stands for.

## V10.5

- **Safeword and collar owners:** an owner of your collar can now switch your safeword on at any time with
  `!config safeword on`. Before, nobody could while you were collared, so a safeword switched off beforehand stayed off
  for the whole collar. With `ownerSafeword` (off by default, chosen while you're free, taken back whenever you like) they
  can switch it off at any time as well. A lock that is running is told too, and you get an alert that names who did it. Refusals now speak to whoever typed the command, and `!config` says what is possible.
- **One status chip:** the badge and the collar line are one chip that rests on the message box, clear of Discord's
  buttons. Drag it by its handle, double-click the handle to put it back. It fades while you type or point under it
  (`chipFade`) and hides in full screen (`chipFullscreen`). Long times read as "2y 11mo"; `timeStyle` picks what is left,
  the date, or both.
- **Bubbles:** your avatar no longer covers the start of your own messages.
- **Panel:** a search box for tabs, settings, commands and your log; a mark on tabs that need you; ⓘ with an example at
  each setting, and why a setting is held and who can change it; setup codes as a QR picture.
- **Usage tab:** the processor share of the plugin's own code, by part, and of each of Discord's processes. The plugin
  does less when many events arrive at once, and nothing of it moves while Discord is hidden.
- **Sending:** a message of the plugin's own that doesn't get through is tried five more times within two minutes, with
  Discord's own check against doubles. The Health tab lists what is waiting or failed, and can check the connection.
- **Speech:** numbers are said as words first so they garble (`gagNumbers`), punctuation follows the gag
  (`gagPunctuation`), a tired mouth (`tiredMouth`), links and code garbled under gags you name (`gagReach`), and your own
  gag as a code.
- **Looks:** collar styles rope, lace, pearl, padded, studded, vine and neon; gear materials (`gearMaterial`); lettering on
  the tag (`tagFont`); buckles that show how tight; and the drawn gag moved to fit, kept for each picture of yours.
  Keyholders who run V10.4 see them too.
- **Add-ons:** Telegram, a webhook and MQTT; **Test it now** says which piece is missing or what was refused, and one
  button tests all that are on.
- **Also:** a notice when the computer's clock jumps, a list of other plugins that touch the same things, a coloured dot
  for how fresh each wearer's look is, and what is new in an update with a
  button that installs it for git installs.

## V10.4

- **Emergency code:** for when the safeword is switched off. Set one beforehand in the panel, under Safety. Then
  `!safeword your-code`, `/safeword` with the code, or the box at the top of the panel ends everything at once, a steel
  collar too, also from your phone. It works once. Only a hash of it is kept, and a code typed on your PC is never sent.
  Five wrong tries mean a wait of 30 seconds, never longer.
- **Rules for some places and times:** `!onlyif here !slow 30`, `!onlyif server mon-fri 21:00-23:00 !ending Miss`,
  `!onlyif dm !title Sir`. `!onlyif` lists them, `!onlyif off 2` removes one. They work with forbidden words, endings,
  openings, slow mode, a word limit, protocols, titles, an emoji and a sign-off, and need the Rules permission.
- **Why was that blocked?** A note appears beside the message. Press it, or type `!why`, to read which rule it was, who
  set it, when it ends, and whether your safeword ends it.
- **Roles:** Caretaker, Trainer and Owner set everything a keyholder may do in one go: buttons on the Keys tab, the
  right-click menu, or `!permit trainer`. Single permissions can still be changed after.
- **Welcome card:** `!keyholder welcome`, or a button on the Keys tab, sends a keyholder one message with what they may do,
  how to start, and how a lock can end.
- **Hotkeys:** up to 12 key combinations for your own commands and macros, in the My side tab. A press runs the same checks as
  typing. Gloves stop them, except `!safeword` and `!toy stop`.
- **Style packs:** gags and colour themes from a file, up to 8 packs. A pack holds letters, noises and colours, never code,
  and one with anything wrong in it is not added. Your own custom gag can be saved as one. The format is in
  [PACKS.md](PACKS.md).
- **Calm mode:** one switch for no flashing, shaking, moving pictures or sounds from the plugin. What you wear still works.
- **Labels:** every choice and number in the panel has a name a screen reader can say.
- **A new look:** a logo, and a chat bar icon that says how you are by its shape: an empty speech bubble when you're free, an open
  lock when you're gagged, a shut one when you're locked. Everything drawn on your avatar, the big pictures when something goes
  on, the wheel, the ID badge, the pointers and the ice, candle and wand effects are redrawn. They are still drawn by the plugin
  itself: no picture files are loaded.
- **All settings:** the groups are folded until you open one or search.
- **One broken part stays one broken part:** when a Discord update breaks something, that part is left off, tried again every
  ten minutes, and you are told which. The rest goes on, and a lock's clock always runs. A damaged save is repaired at the
  start instead of stopping the plugin.

**Fixed**

- A lock could outlive its hard release when something else in the plugin failed.
- Typing `!rank @somebody` for another bot made them a wearer, and the link then wrote to them. Now only an answer from their
  plugin does. A plugin that leaves two automatic questions unanswered is asked only when you press the button.
- A lock that was only counting down was sent to every keyholder each minute.
- The safeword now comes back when the check on what leaves your PC fails, not only the check on what you type.
- Mystery and ice locks no longer show their time on some cards or over the link.
- Words inside `!at`, `!when` and `!naming` could get past a gag.
- The wheel in the Locks tab was in the wrong place, and the ID badge had the plugin's old name.

## V10.3.1

- **Version nudge:** every link message says which version sent it. The keyholder dashboard and the Keys tab say when
  somebody's plugin is older than yours, so some things may not sync.
- **Group chats:** the link works in a group made only of your keyholders (and your second account). Opening a group
  with somebody you hold asks once for all of them; their answer is kept. A keyholder's question there is answered
  there. With `circleChannel` set to such a group, the weekly invitation is one message instead of one per keyholder.
  A group with anybody else in it is never used.
- **Gag of the day:** `!set gagOfDay daily` (or `start`) puts on a random casual gag everywhere, from `gagOfDayPool`,
  between `gagOfDayMin` and `gagOfDayMax`. A daily gag ends at midnight. It is never put on under a lock and never
  replaces a gag you chose.
- **Wearing in:** `!set gagAdapt clearer` or `tighter`, with `gagAdaptHours` hours for each step. A lock is never made
  looser by it; your own casual gag may get clearer.
- **Setup codes:** `!bundle share name` (or **Copy code** in the All settings tab) gives a short code; a friend pastes it
  in the All settings tab to keep your setup, which is not put on until they do it. Only what you changed is in it, and
  chats, servers and addresses never are. Every value is checked again when pasted.
- **Starting points:** `!bundle starter-wearer`, `starter-keyholder` and `quiet`, also in the All settings tab.
- **Health tab:** what the plugin holds and how long its regular beat takes, and a **Copy a problem report** button. The
  report has the version, which settings you changed (names only), the checks and the link log, with every account, chat
  and server number replaced.
- **Repository:** an AI disclosure in the README, tests that run on GitHub for every push, and a release with a zip for
  every tagged version.

## V10.3

- **Link log:** the Health tab lists what the link sent and heard since it started, with who and why when something was
  ignored.
- **Keyholder dashboard:** your wearers by how lately their plugin was heard, what each says they wear, a **Sync all**
  button (three at a time), and a side-by-side view for two people who hold each other's keys.
- **Keyholder circle:** `!set circleChannel <id>` names a group chat or channel with all your keyholders. What would go
  to one of them (the obedience ring, collar reports, notices, your safeword, asking for mercy) goes there instead, with
  each keyholder pinged, and not your second account.
- **Update check:** once a day your plugin reads the version number on GitHub and tells you once for each new one;
  `!set updateCheck off` stops it, and the Health tab has a button.
- **All settings tab:** every setting, found by name or by what it says, with stars and named setups kept in one
  place. A change there follows the same rules as `!set`, including sealed switches.
- **Home Assistant scenes:** name a scene for how you are held (`collared=scene.pink_room, free=scene.normal`); it is
  switched on when that changes. Scenes only, and only for an admin's token.

## V10.2

- **The link:** a keyholder's plugin now learns your collar and what you wear even when it went on before they installed
  Voicebox. Your plugin invites theirs when you start collared or locked (once a week each); opening your chat makes
  theirs ask; yours answers and keeps them up to date for two days. Silent messages in your direct chat with them,
  deleted again seconds later. Only keyholders get an answer, and only what you share: `!set peerShare` is `off`,
  `collar` or `everything`. `peerHello` and `peerAsk` switch the invitation and the asking.
- **What they see:** the whole look drawn on your avatar (collar, gag, gear, colours, accessories) where it used to be
  the collar alone, and a "Synced" line with a "Sync now" button on each wearer card.
- **Buttons:** right-click someone → Voicebox → **Sync their look** and **Invite to sync**; **Invite to sync** also on
  each keyholder in the Keys tab; the Health tab shows who last shared.
- **Two keyholders of each other:** a command with nobody named is no longer run by both plugins. It is for nobody until
  it says `@me` or `@them`; the other side is told once an hour. Questions and your own words work as before.
- **Docs:** [UPDATING.md](UPDATING.md) says how to update a git install, and the README has a section on using it with
  other people.

## V10.1

- **Gags:** yawning, robot stutter and sing-song, and a `silly` word pack (`!pack silly`).
- **Whisper budget:** `!whisper 5` (a keyholder with "Rules") lets the wearer say five words an hour clearly, each
  written `~like` this. Only the marked word, only in new messages. `!whisper off` ends it.
- **`!month`:** time gagged, messages, penalties, longest lock and favourite gag; `!month last` for the one before.
  Counting starts with this version. Collar time shows as a bar in `!status`, beside the lock's.
- **Easier to get right:** a mistyped setting name gets "did you mean"; your own mistyped command is pointed out on your
  screen only; refusals are marked as refusals; `!config` reads about "they", not "I" and "my".
- **Panel:** a "Getting started" card on the Home tab until it is done or put away, and a Health tab with the self-check
  and what each add-on last had to say.
- **Pet name servers:** a group chat or a channel ID is refused, with the reason.
- **Since V10.0:** `!loosen` takes off one level whatever the gag and its strength; `!config <name>` explains each
  setting; a keyholder may set the helpless default time and the mystery maximum again; pet name servers can be added
  while switches are sealed; a lost struggle tightens a loosened gag too.

## V10.0

- **Scenes:** `!scene office 30m` (also tavern, vet, crew, keep), `!sayings`, and a closing card with aftercare.
- **`!rank`** from Novice to Favourite; `!plead` and `!ask` open as you climb.
- `!checkup` inspections, `!confess` with a `!verdict`, `!pact` contracts, `!morning` and `!evening` streaks.
- `!auction` and `!bid`, `!d20`, `!aftercare`.
- Renamed to **Voicebox**; settings and saved data carry over.

## V9.9

Owners: `!owners` (week, log), `!ownerrole strict|soft`, a task of two owners needs both `!approve` (one yes pays half), a joint anniversary at 30 days.
Keyholders: `!pin`, `!snooze`, `!howareyou`, `!flip`, `!diceduel`, `!rps`, `!praisejar` (opens on Sundays), `!treats`, `!toybox`, `!licence renew`.
You: `!remind`, `!treat`, `!walk`, `!shop`/`!buy`, `!diary`, `!quiz`, `!quests`, `!kind`, `!petshow`, `!level`, `!badges`, `!season`. `!whatsnew all` shows every version.
Addons: **OpenShock** (`!addon openshock vibrate|sound|shock`): the wearer's own token and device id stay in hidden settings; the keyholder needs the Toys permission and your allow-list entry; strength, time and the rest between actions are yours, never the keyholder's; the shock is off until switched on; only `api.openshock.app` and two paths are reachable. **Tested only against a stand-in:** no real account was used, so the control address and body follow the service's public notes and may need a fix on first real use (try `!addon test openshock`, then a vibrate on yourself). Intiface's settings moved to the Addons tab.
Conduct ladder: a rung like `3: days2` (or `3: hood, days1`) adds days to the collar when that strike lands; only the collar's holder gets them, only while the collar is on, never past its limit. `!strike` needs no gag or lock.
Forbidden words now apply with no gag on as well (blocked or timed as you set it, edits included; commands and excluded places are left alone).
Co-owners: a collar can have two co-owners besides whoever put it on (`!coowner @x` fills the next slot, `!coowner off` frees the latest); all three have the same perks, tasks need every owner to `!approve` (some yes pays half).
Round 20: `!spank 5` (a keyholder with Punish gives spanks, counted, no game), `!uniform a, b, c` (a keyholder with Rules sets today's outfit list; you see it with `!uniform` and `!uniform tick 2`; the last tick pays one coin), `!book` (keyholders write, spanks write themselves, only you read it; keeps the last 40), and an ntfy status line option that adds your level, theme and walking streak for a phone widget.

## V9.8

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

### Two collar owners

Put two keyholder ids in `collarPair`. A collar from either one makes both its owners until it comes off: the collar line
reads "held by A and B", both have the holder's say over it (including taking it off), and its days count for each. Their
other permissions stay as you set them. The setting is greyed out while a collar is on, and a change counts from the next
collar. Collar reports and the contract's permission list still follow whoever put it on. Not seen live.

While a collar is already on, whoever put it on can send `!coowner` with another keyholder's mention or id (needs
"Restrain"; `!coowner off` ends it). Only they can: not you, and not the second owner. With your mention too, yours comes
first. In `twoPerson`, `collar` also covers `!coowner`.

## V9.7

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

## V9.6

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

## V9.5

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

## V9.4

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

## V9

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

## V8.0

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

## V7.3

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

## V7.2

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

## V7.1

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

## V7.0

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

## V4.3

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

## V4

- Restraints: `blindtype`, `heavycuffs`, `isolation` (only keyholder DMs), `latehearing`, `petspeak`, `waxseal`
  (others see a "gagged" line).
- Keyholders: `!lock still 1h` (only quiet time counts), `!opening Yes Sir`, `!swap yes = yes Miss`, `!presence idle`
  and `!bio ...` (need "Rename"; yours are put back), `!pet` and `!scold`.
- A status badge and darkening screen edges for strikes (both switchable).

### Speech, movement and ownership

- Gags: cleave, stuffed, doll, mime, drowsy.
- Speech: silenced, mayi (`!allow 3`), spoken, phrasebook (`!phrase hello`), review (`!ok 2`), nopings, shrink,
  `!kneel 10m yes Sir`.
- Movement: `!kennel 30m`, `!leash`, `!tug`, shackles, hobble, `!mummify 5m`.
- Screen: straitjacket, armbinder, callban, lights, shortsight, eyesdown.
- Padlocks: `!lock code 4821` (opened with `!code`), `quota 20`, `ice 1h`, `dice 10m 1h`, `roulette 1h`.
- Ownership (needs "Rename"): `!petname`, `!statustext`; `!collar`, `!board`, `!log`; two keys (setting).

The safeword, a release and the hard release clear all of these, and put your nickname and status back.

### The drone gag

`!gag drone` sends one of its programmed lines instead of your words ("Toy is free to be used.", "Drone will listen
to master." and others, in `core/gags.ts`). Pings and links stay. It speaks over other gags; spoiler and whisper still
wrap it. People reading see the line wherever the gag applies.
