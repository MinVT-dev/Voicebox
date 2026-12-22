# Style packs

A style pack is a small file with gags and colour themes that you can pass on. Add one in the panel, under Phone & looks,
Style packs. It holds letters, noises and colours and never code, so adding one can't run anything. All of it is checked
first, and a pack with anything wrong in it is not added at all.

## An example

Save this as `pirate.voicebox.json` and add it:

```json
{
    "voicebox": 1,
    "name": "pirate",
    "about": "Talk like you've been at sea too long.",
    "gags": [
        {
            "id": "pirate",
            "label": "Pirate",
            "about": "Rolling r's and a lot of arr",
            "swaps": { "r": "rrr", "th": "d", "v": "w" },
            "noises": ["*arr*", "yo ho"],
            "ending": "arr"
        },
        {
            "id": "seagull",
            "label": "Seagull",
            "words": ["mine", "kraa", "kree"]
        }
    ],
    "themes": [
        { "id": "deepsea", "label": "Deep sea", "accent": "#4fc3f7", "back": "#06202b" }
    ]
}
```

`!gag pirate` then works for you and for your keyholders, like any other gag. The theme is on the My collar tab.

## What goes in it

| Field | What it takes |
|---|---|
| `voicebox` | Always `1` |
| `name` | Up to 20 letters or numbers, without spaces |
| `about` | A line about it, if you like: up to 120 characters |
| `gags` | Up to 12 |
| `themes` | Up to 6 |

A gag:

| Field | What it takes |
|---|---|
| `id` | What you type after `!gag`: 3 to 16 small letters, and not the name of a gag there is already |
| `label` | How it is shown: up to 30 characters |
| `swaps` | Letters and what they become: up to 3 letters into up to 4, up to 40 pairs |
| `words` | Each word becomes one of these: up to 12, of up to 20 letters. Used instead of `swaps` |
| `noises` | Dropped in between words, up to 12. A star on each side makes one slanted: `*arr*` |
| `ending` | Put at the end of each message |

A gag needs `swaps` or `words`, or it would change nothing.

A theme has an `id`, a `label`, an `accent` and a `back`, both colours like `#4fc3f7`. The background has to be dark enough
for light words to be read on it.

## Good to know

- You can have 8 packs. A pack can't be removed while you wear one of its gags.
- Your own custom gag (the swaps and noises in the settings) can be saved as a pack with a button in the same place.
- Backups hold your packs.
