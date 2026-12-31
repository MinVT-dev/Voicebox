# Updating Voicebox

For everyone who installed Voicebox with git, as the [README](README.md#install) describes: a copy of this repository
inside your Vencord folder, in `src/userplugins/voicebox` (the folder may have another name; it doesn't matter).

Your settings, keyholders and any lock are saved by Vencord, not in that folder, so updating does not reset them and
does not release you. If you want a copy anyway, type `!backup save` first.

> **From V10.4 on:** when a new version is out, the Health tab shows what changed and has an **Update now** button for git
> installs. It only takes files from this repository, leaves a copy you changed by hand alone, and builds Vencord for you.
> From V10.7 on it shows each step while it runs, has a button that restarts Discord, and **Build the files I have** builds
> a copy you replaced by hand without fetching anything. The steps below do the same by hand.

## What version have I got?

Open **Settings → Vencord → Plugins**: the line under **Voicebox** says `Voicebox V10.3` or whatever you have. In
Discord, `!whatsnew` shows what the latest version changed.

Voicebox also looks once a day on GitHub and tells you when a newer version is out (the **Health** tab has a button, and
`!set updateCheck off` stops it). To check yourself, in your Vencord folder:

```sh
git -C src/userplugins/voicebox fetch
git -C src/userplugins/voicebox status -sb
```

The first line says `behind 3` (or similar) when there is something new. [CHANGELOG.md](CHANGELOG.md) lists what.

## The quick way

Close nothing yet. In a terminal, in your **Vencord** folder (the one with `package.json` and `src` in it):

```sh
git -C src/userplugins/voicebox pull
pnpm build
```

Windows: use PowerShell, and `cd` to the folder first, for example `cd "$HOME\Documents\Vencord"`. Linux: for example
`cd ~/Vencord`.

Then **restart Discord completely**: quit it from the tray icon, not only the window, and start it again. (Vesktop:
restart Vesktop.) A restart is needed because part of the plugin runs outside the page, and `Ctrl+R` does not reload that
part.

## Updating Vencord too

Vencord itself changes often, and Discord changes under it. If the plugin stops loading or shows "patch failed" lines
after Discord updates, update both:

```sh
git pull
pnpm install --frozen-lockfile
git -C src/userplugins/voicebox pull
pnpm build
```

- **Discord desktop** replaces its own files when it updates, which takes Vencord off again. Quit Discord and run
  `pnpm inject` once more, choose your install, then start Discord.
- **Vesktop** needs no inject: restart it. If it was pointed at your build, it still is.

## Two people using it together

Both of you should update. The link that draws a collar on the right avatar only works between two plugins that both
have it. Until the other person updates, nothing breaks: their plugin just doesn't answer, and a tiny dot from yours may
show in the chat for a few seconds before it is deleted.

## If something goes wrong

**`error: Your local changes to the following files would be overwritten by merge`** — you (or an editor) changed files
in the plugin folder. To keep the changes:

```sh
git -C src/userplugins/voicebox stash
git -C src/userplugins/voicebox pull
git -C src/userplugins/voicebox stash pop
```

To throw them away and match the repository exactly (this deletes your edits to those files):

```sh
git -C src/userplugins/voicebox fetch origin
git -C src/userplugins/voicebox reset --hard origin/main
```

**`fatal: not a git repository`** — the folder came from a downloaded zip, not from `git clone`. Delete it and clone
again; your settings are not in it:

```sh
git clone https://github.com/MinVT-dev/Voicebox src/userplugins/voicebox
pnpm build
```

**Voicebox is missing from the plugin list** — `index.tsx` has to sit directly in the plugin folder
(`src/userplugins/voicebox/index.tsx`), not one folder deeper. Check with `ls src/userplugins/voicebox`.

**`pnpm build` fails** — check `node -v` says 22 or higher, then run `pnpm install --frozen-lockfile` and build again.
Read the first error line: it names the file.

**Everything is slower or odd after an update** — switch the plugin off and on under Plugins, then restart Discord.
`!health` (or the **Health** tab in the panel) says what Voicebox thinks is wrong.

## Going back to an older version

```sh
git -C src/userplugins/voicebox log --oneline -10
git -C src/userplugins/voicebox checkout <the short code of the version you want>
pnpm build
```

To come back to the newest: `git -C src/userplugins/voicebox checkout main`, then `git -C src/userplugins/voicebox pull`
and `pnpm build`.
