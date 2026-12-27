/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ApplicationCommandInputType, ApplicationCommandOptionType, findOption, sendBotMessage } from "@api/Commands";

import { Command } from "./core/commands";
import { GAG_IDS, GAGS, MYSTERY } from "./core/gags";
import { addNote, calendarCard, cleanNickname, dropNote, notesCard, upcoming, weeklyCard } from "./core/stats";
import { parseDuration, splitList } from "./core/text";
import { LockLevel, MAX_LAYERS, RESTRAINTS, ScopeKind } from "./core/types";
import { applyPreset, askMercy, codedSafeword, engineHooks, placeOf, runCommand, safeword, safewordAvailable, safewordResult, savePreset, scopeFor, testAlert, whyCard } from "./engine";
import { saveNicknames, savePresets, settings, settingsHooks } from "./settings";
import { getState, setState } from "./state";

const HELP = [
    "**Voicebox** (only you can see this)",
    "`/safeword` or `!safeword` releases everything, unless you switched it off (panel, Safety). Your emergency code after it works even then.",
    "`/gag why` says which rule stopped the last thing, who set it and when it ends.",
    "Wearer: `!done` reports a task. Keyholders also: `!task !approve !reject !spin !forbid !unforbid !ending !slow !wordlimit !clearrules`",
    "`/gag on [styles] [time] [scope]`, `/gag off`, `/gag status`, `/gag panel`",
    "`/gag lock [level] [time] [styles]` asks you to confirm first.",
    "`/gag preset save|apply|delete <name>`, `/gag mercy`",
    "Only for you: `/gag note words`, `/gag notes`, `/gag nick @holder Name`, `/gag week`, `/gag calendar`",
    "**Keyholders** type: `!gag !ungag !lock !unlock !helpless !addtime !removetime !roll !tighten !loosen !shuffle !blindfold !mute !restrain !punish !forgive !status !help`",
    `**Restraints:** ${RESTRAINTS.join(", ")} (\`!restrain cuffs hood on\`)`,
    "**More:** `!choker !corner !speak !layering !predicament !ration !grant !protocol !title !order !clearorders`",
    "**New:** `!board !log !allow !ok !deny !phrase !kneel !kennel !leash !tug !mummify !collar !petname !statustext`",
    "From your phone: your `!` commands work and answer there. `!code 1234` opens a code lock, `!confirm` says yes.",
    "Keyholders send `!help` for topics.",
    "Holding someone else's key? Right-click them: *Send Voicebox command*.",
    "In servers they have to mention you. Example: `!helpless @you 30m ball bit`",
    "Times look like `10m` or `1h30m`.",
    `**Gags:** ${GAGS.map(g => g.id).join(", ")}, ${MYSTERY}`
].join("\n");

const option = (name: string, description: string, required = false) =>
    ({ name, description, type: ApplicationCommandOptionType.STRING, required });
const choices = (name: string, description: string, values: string[]) => ({
    ...option(name, description, name === "action"),
    choices: values.map(value => ({ name: value, label: value, value }))
});
const sub = (name: string, description: string, options: any[] = []) =>
    ({ name, description, type: ApplicationCommandOptionType.SUB_COMMAND, options });

/** Reads the style and time options, refusing anything it doesn't understand. */
function readSetup(args: any[]): { styles: string[]; durationMs?: number; error?: string; } {
    const styles = splitList(findOption<string>(args, "styles", "").toLowerCase().replace(/[+\s]+/g, ","));
    const time = findOption<string>(args, "time", "");
    const durationMs = time ? parseDuration(time) : null;
    const unknown = styles.find(s => !GAG_IDS.has(s));

    if (unknown) return { styles, error: `Unknown gag "${unknown}". See /gag help.` };
    if (styles.length > MAX_LAYERS) return { styles, error: `You can wear ${MAX_LAYERS} gags at once.` };
    if (time && durationMs === null) return { styles, error: `"${time}" isn't a time. Try 10m or 1h30m.` };
    return { styles, durationMs: durationMs ?? undefined };
}

export const gagCommands = [
    {
        name: "safeword",
        description: "Release every gag, lock and restraint at once",
        inputType: ApplicationCommandInputType.BUILT_IN,
        options: [option("code", "Your emergency code, for when the safeword is switched off")],
        execute: (args: any[] | undefined, ctx: any) => {
            const code = args?.length ? findOption<string>(args, "code", "").trim() : "";
            const coded = code ? codedSafeword(`!safeword ${code}`) : null;
            if (coded !== null) return void sendBotMessage(ctx.channel.id, { content: coded });
            const works = safewordAvailable();
            safeword();
            sendBotMessage(ctx.channel.id, { content: works ? safewordResult() : "Your safeword is switched off. If you set an emergency code, add it: `/safeword code`." });
        }
    },
    {
        name: "gag",
        description: "Voicebox",
        inputType: ApplicationCommandInputType.BUILT_IN,
        options: [
            sub("on", "Gag yourself", [
                option("styles", "Up to three gag names"),
                option("time", "How long, like 10m or 1h30m"),
                choices("scope", "Where", ["channel", "server", "everywhere"])
            ]),
            sub("off", "Remove your gag here"),
            sub("status", "What you're wearing"),
            sub("why", "Which rule stopped the last thing, and who set it"),
            sub("help", "Commands and gag names"),
            sub("panel", "Open the control panel"),
            sub("mercy", "Ask your keyholder to let you off"),
            sub("alerttest", "Send one test alert to your second account"),
            sub("note", "Write a private note, only for you", [option("text", "What to write", true)]),
            sub("notes", "Your private notes, or remove one by its number", [option("remove", "The number to remove")]),
            sub("nick", "Give a keyholder a name in your alerts (empty clears it)", [option("holder", "Their mention or id", true), option("name", "The name")]),
            sub("week", "Your week: numbers, streak, badges and mood"),
            sub("calendar", "What is dated in the next seven days"),
            sub("lock", "Lock yourself (asks first)", [
                choices("level", "How strict", ["strict", "helpless"]),
                option("time", "How long, like 30m or 2h"),
                option("styles", "Up to three gag names")
            ]),
            sub("preset", "Save or use a loadout", [
                choices("action", "What to do", ["save", "apply", "delete"]),
                option("name", "Preset name", true)
            ])
        ],
        execute: (args: any[], ctx: any) => {
            const { id } = ctx.channel;
            const place = placeOf(id);
            const { name, options } = args[0];
            const say = (content: string) => void sendBotMessage(id, { content });
            const run = (command: Command) => {
                const outcome = runCommand(command, { kind: "self" }, place);
                if (outcome.reply) say(outcome.reply);
            };

            if (name === "help") return say(HELP);
            if (name === "panel") return settingsHooks.openPanel();
            if (name === "why") return say(whyCard());
            if (name === "mercy") return say(askMercy());
            if (name === "alerttest") return say(testAlert());
            if (name === "off") return run({ name: "ungag", styles: [] });
            if (name === "status") return run({ name: "status", styles: [] });
            if (name === "week") return say(weeklyCard(getState(), Date.now()));
            if (name === "calendar") return say(calendarCard(upcoming(getState(), Date.now()), Date.now()));

            // all of this is kept on this computer and shown only here: nothing is sent to anybody
            if (name === "note") {
                const added = addNote(getState(), findOption<string>(options, "text", ""), Date.now());
                if (added.reason) return say(added.reason);
                setState(added.state);
                return say("Noted. Only you see it.");
            }
            if (name === "notes") {
                const remove = Number(findOption<string>(options, "remove", ""));
                const target = Number.isInteger(remove) ? getState().notes?.[remove - 1] : undefined;
                if (target) {
                    setState(dropNote(getState(), target.at));
                    return say("Removed.");
                }
                return say(notesCard(getState()));
            }
            if (name === "nick") {
                const holder = /\d{5,25}/.exec(findOption<string>(options, "holder", ""))?.[0];
                if (!holder || !(holder in settings.store.keyholders)) return say("That isn't one of your keyholders.");
                const called = cleanNickname(findOption<string>(options, "name", ""));
                const { [holder]: _, ...rest } = settings.store.nicknames ?? {};
                saveNicknames(called ? { ...rest, [holder]: called } : rest);
                return say(called ? "Named. Your alerts use it." : "Name cleared.");
            }

            if (name === "preset") {
                const preset = findOption<string>(options, "name", "").trim();
                const action = findOption<string>(options, "action", "");
                if (!preset) return say("Give the preset a name.");
                if (action === "apply") return say(applyPreset(preset, place));
                if (action === "save") {
                    savePreset(preset);
                    return say(`Preset "${preset}" saved.`);
                }
                const { [preset]: removed, ...rest } = settings.store.presets;
                savePresets(rest);
                return say(removed ? `Preset "${preset}" deleted.` : `No preset called "${preset}".`);
            }

            const setup = readSetup(options);
            if (setup.error) return say(setup.error);

            if (name === "lock") {
                const level = findOption<string>(options, "level", "strict") as LockLevel;
                return engineHooks.askToConfirm({ level, durationMs: setup.durationMs, styles: setup.styles }, place);
            }
            const scope = scopeFor(findOption<string>(options, "scope", "channel") as ScopeKind, place);
            run({ name: "gag", styles: setup.styles, durationMs: setup.durationMs, scope });
        }
    }
];
