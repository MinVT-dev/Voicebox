/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// "My collar" in the panel: what's on, how long, who may do what, today, and the choices that go with it.

import { Button } from "@components/Button";
import { FormSwitch } from "@components/FormSwitch";
import { Paragraph } from "@components/Paragraph";
import { TextInput, UserStore, useState } from "@webpack/common";

import { Command } from "../core/commands";
import { effectiveRestraints, effectiveRules } from "../core/events";
import { plural } from "../core/format";
import { todayCard } from "../core/help";
import { isWearing } from "../core/lock";
import { formatDuration } from "../core/text";
import { COLOURS, DAY, GagState, NOISES, PERMISSION_NAMES, Place, RESTRAINT_NAMES, RESTRAINTS, Rules, THEMES } from "../core/types";
import { notify, runCommand, setCollarLock, setProofSteel } from "../engine";
import { stylePacks } from "../packs";
import { syncRestraints } from "../restraints";
import { saveKeyholderColours, settings } from "../settings";
import { NumberBox, Pick, Section } from "./controls";

const NO_RULES: Rules = { forbidden: [], forbiddenAction: "block", ending: "", slowSeconds: 0, wordLimit: 0 };
const named = (id: string) => id === UserStore.getCurrentUser()?.id ? "you" : UserStore.getUser(id)?.username ?? id;
const choices = (values: readonly string[]) => values.map(value => [value, value[0].toUpperCase() + value.slice(1)] as [string, string]);
/** Discord's time marks, written out for the panel */
const readable = (line: string) => line.replace(/<t:(\d+):\w>/g, (_, at) => new Date(Number(at) * 1000).toLocaleString()).replace(/\*\*|`/g, "");
/** a colour name or #rrggbb, as a colour */
const colourOf = (typed: string) => {
    const word = typed.trim().toLowerCase();
    return COLOURS[word] ?? (/^#[0-9a-f]{6}$/.test(word) ? word : undefined);
};

function ColourInput({ label, apply }: { label: string; apply(colour: string | undefined): void; }) {
    const [typed, setTyped] = useState("");
    return (
        <div className="vc-voicebox-row">
            <TextInput value={typed} onChange={setTyped} placeholder={`${label}: pink or #aa00ff`} />
            <Button size="small" variant="secondary" disabled={!colourOf(typed)} onClick={() => apply(colourOf(typed))}>Set</Button>
            <Button size="small" variant="secondary" onClick={() => apply(undefined)}>Clear</Button>
        </div>
    );
}

function Collar({ state, now, place }: { state: GagState; now: number; place: Place; }) {
    const send = (command: Omit<Command, "styles">) => {
        const outcome = runCommand({ ...command, styles: [] }, { kind: "self" }, place);
        notify(outcome.reply.split("\n")[0], outcome.refused ? "critical" : "success");
    };
    if (!state.collar) return <Section title="My collar"><Paragraph>No collar is on.</Paragraph></Section>;

    const days = Math.floor((state.collarDays?.[state.collar]?.ms ?? 0) / DAY);
    const on = effectiveRestraints(state, now);
    const gear = RESTRAINTS.filter(key => on[key]).map(key => RESTRAINT_NAMES[key]);
    const rules = effectiveRules(state, state.lock?.rules ?? NO_RULES, now);
    const spoken = [
        ...rules.protocol ?? [], rules.title ? "a required title" : "", rules.opening ? "a required opening" : "",
        rules.ending ? "a required ending" : "", rules.forbidden.length ? plural(rules.forbidden.length, "forbidden word") : "",
        state.bedtime ? `bedtime ${state.bedtime}` : ""
    ].filter(Boolean);
    return (
        <Section title="My collar">
            <Paragraph>
                Held by {named(state.collar)}{state.collarCo && <> and {named(state.collarCo)}</>}{state.collarCo2 && <> and {named(state.collarCo2)}</>}:{state.collarLevel ?? "leather"}{state.collarProof ? ", stays through your safeword" : ""}.
                {state.collarUntil ? ` Comes off in ${formatDuration(state.collarUntil - now)}.` : ""} It may last {plural(settings.store.collarMaxDays, "day")} at most.
            </Paragraph>
            <Paragraph>Days in this collar: {days}. Obedience rings filled: {state.ringsFilled ?? 0}.</Paragraph>
            <Paragraph>Wearing: {gear.length ? gear.join(", ") : "nothing else"}.</Paragraph>
            <Paragraph>Rules: {spoken.length ? spoken.join(", ") : "none"}.</Paragraph>
            <div className="vc-voicebox-row">
                <Button size="small" variant="secondary" onClick={() => send({ name: "extend", durationMs: DAY })}>Extend by a day</Button>
                {state.renewal && <>
                    <Button size="small" onClick={() => send({ name: "renew", action: "accept" })}>Accept renewal ({formatDuration(state.renewal.ms)})</Button>
                    <Button size="small" variant="secondary" onClick={() => send({ name: "renew", toggle: false })}>Turn it down</Button>
                </>}
            </div>
        </Section>
    );
}

export function MyCollarTab({ state, now, place }: { state: GagState; now: number; place: Place; }) {
    const { collarMaxDays, ownCommands, threeKeys, theme, hushNoise, collarVow, keyholders, keyholderColours, packTheme } = settings.use(
        ["collarMaxDays", "ownCommands", "threeKeys", "theme", "hushNoise", "collarVow", "keyholders", "keyholderColours", "packTheme", "stylePacks"]);
    const free = !isWearing(state, now);
    const locked = !!state.lock;
    const own = (colour: string | undefined) =>
        notify(runCommand({ name: "colour", styles: [], colour, toggle: colour ? undefined : false }, { kind: "self" }, place).reply);

    return (
        <>
            <Collar state={state} now={now} place={place} />
            <Section title="Who may do what">
                {!Object.keys(keyholders).length && <Paragraph>No keyholders.</Paragraph>}
                {Object.entries(keyholders).map(([id, perms]) => (
                    <div key={id}>
                        <Paragraph>{named(id)}: {PERMISSION_NAMES.filter(name => perms[name]).join(", ") || "nothing"}</Paragraph>
                        <ColourInput label={keyholderColours?.[id] ? `Their colour is ${keyholderColours[id]}` : "Edge their messages"}
                            apply={colour => {
                                const { [id]: _, ...others } = settings.store.keyholderColours ?? {};
                                saveKeyholderColours(colour ? { ...others, [id]: colour } : others);
                                syncRestraints();
                            }} />
                    </div>
                ))}
            </Section>
            <Section title="Today">
                {todayCard(state, now).split("\n").map((line, i) => <Paragraph key={i}>{readable(line)}</Paragraph>)}
            </Section>
            <Section title="Looks">
                <ColourInput label="My collar colour (a holder's wins)" apply={own} />
                <Paragraph>Colours of the banner, badge, screen edges and panel:</Paragraph>
                <Pick label="Colour theme" value={packTheme ? `pack:${packTheme}` : theme ?? "default"}
                    options={[...choices(THEMES), ...stylePacks().flatMap(pack => pack.themes.map(each => [`pack:${each.id}`, `${each.label} (${pack.name})`] as [string, string]))]}
                    onChange={v => {
                        const [, fromPack] = /^pack:(.+)$/.exec(v) ?? [];
                        settings.store.packTheme = fromPack ?? "";
                        if (!fromPack) settings.store.theme = v as typeof THEMES[number];
                        syncRestraints();
                    }} />
                <Paragraph>Noise under earmuffs (only you hear it):</Paragraph>
                <Pick label="Noise under earmuffs" value={hushNoise ?? "off"} options={choices(NOISES)} onChange={v => { settings.store.hushNoise = v as typeof NOISES[number]; syncRestraints(); }} />
            </Section>
            <Section title="Collar and command choices">
                <Paragraph>Longest a collar may last, in days:</Paragraph>
                <NumberBox label="Longest a collar may last, in days" value={collarMaxDays} min={1} onChange={v => { settings.store.collarMaxDays = v; }} />
                <TextInput value={collarVow ?? ""} onChange={v => { settings.store.collarVow = v; }} placeholder="A vow I type before a collar closes (empty = none)" disabled={locked} />
                <FormSwitch title="Safeword-proof steel: a steel collar stays through my safeword (switch while free)" hideBorder
                    value={state.proofSteel !== false} disabled={!free} onChange={v => { const problem = setProofSteel(v); if (problem) notify(problem, "critical"); }} />
                <FormSwitch title="Collar lock: my own commands can't take a keyholder's collar off (switch while free)" hideBorder
                    value={!state.collarUnlocked} disabled={!free} onChange={v => { const problem = setCollarLock(v); if (problem) notify(problem, "critical"); }} />
                <FormSwitch title="My typed ! commands work on me while gagged or collared (not in a straitjacket or armbinder)" hideBorder
                    value={ownCommands} disabled={!ownCommands && !free} onChange={v => { settings.store.ownCommands = v; }} />
                <FormSwitch title="Three keys to end a lock early" hideBorder value={threeKeys} disabled={locked} onChange={v => { settings.store.threeKeys = v; }} />
            </Section>
        </>
    );
}
