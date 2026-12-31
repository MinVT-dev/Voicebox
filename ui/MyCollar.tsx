/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// "My collar" in the panel: what's on, how long, who may do what, today, and the choices that go with it.

import { Button } from "@components/Button";
import { FormSwitch } from "@components/FormSwitch";
import { Paragraph } from "@components/Paragraph";
import { IconUtils, TextInput, UserStore, useState } from "@webpack/common";

import { collarImage, readFit } from "../core/collarArt";
import { Command } from "../core/commands";
import { effectiveRestraints, effectiveRules } from "../core/events";
import { FLAGS } from "../core/flags";
import { plural } from "../core/format";
import { todayCard } from "../core/help";
import { isWearing } from "../core/lock";
import { endText, formatDuration, TimeStyle } from "../core/text";
import { COLOURS, DAY, emptyState, Fit, GagState, Material, MATERIALS, NOISES, PERMISSION_NAMES, Place, RESTRAINT_NAMES, RESTRAINTS, Rules, TAG_FONTS, THEMES } from "../core/types";
import { notify, runCommand, setCollarLock, setProofSteel } from "../engine";
import { stylePacks } from "../packs";
import { syncRestraints } from "../restraints";
import { saveGagFits, saveKeyholderColours, settings } from "../settings";
import { pictureKey, redrawCollars } from "./collar";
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
                {state.collarUntil ? ` Comes off ${endText(state.collarUntil, now, settings.store.timeStyle as TimeStyle)}.` : ""} It may last {plural(settings.store.collarMaxDays, "day")} at most.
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

const SLIDERS: [key: keyof Fit, label: string, min: number, max: number][] =
    [["x", "Left or right", -80, 80], ["y", "Up or down", -110, 60], ["size", "Size (%)", 40, 180], ["turn", "Turn (degrees)", -60, 60]];

/** Moves the drawn gag to where the mouth is on this picture of yours. Each picture keeps its own. */
function FitSection() {
    const { gagFits } = settings.use(["gagFits"]);
    const user = UserStore.getCurrentUser();
    const key = pictureKey();
    const fit = readFit(gagFits?.[key]) ?? { x: 0, y: 0, size: 100, turn: 0 };
    const save = (next: Fit | undefined) => {
        const { [key]: _, ...others } = settings.store.gagFits ?? {};
        saveGagFits(next ? { ...others, [key]: next } : others);
        redrawCollars();
    };
    const sample = collarImage({ ...emptyState(), soft: [{ scope: { kind: "everywhere" }, layers: [settings.store.defaultGagType], intensity: 5 }] }, { motion: false, fit, material: settings.store.gearMaterial });
    return (
        <Section title="Fit the gag to my picture">
            <Paragraph>Move it to where the mouth is. This is kept for the picture you have now; another picture starts again.</Paragraph>
            <div className="vc-voicebox-row">
                <div className="vc-voicebox-face vc-voicebox-face-large">
                    {user && <img className="vc-voicebox-avatar" src={IconUtils.getUserAvatarURL(user, false, 256)} alt="" />}
                    {sample && <img className="vc-voicebox-worn" src={sample} alt="The gag as it is drawn" />}
                </div>
                <div>
                    {SLIDERS.map(([name, label, min, max]) => <label className="vc-voicebox-slider" key={name}>
                        <Paragraph>{label}: {fit[name]}</Paragraph>
                        <input type="range" min={min} max={max} value={fit[name]} onChange={e => save({ ...fit, [name]: Number(e.currentTarget.value) })} />
                    </label>)}
                    <Button size="small" variant="secondary" onClick={() => save(undefined)}>Put it back</Button>
                </div>
            </div>
        </Section>
    );
}

export function MyCollarTab({ state, now, place }: { state: GagState; now: number; place: Place; }) {
    const { collarMaxDays, ownCommands, threeKeys, theme, hushNoise, collarVow, keyholders, keyholderColours, packTheme, tagFont, gearMaterial, collarFlag, lockOpening } = settings.use(
        ["collarMaxDays", "ownCommands", "threeKeys", "theme", "hushNoise", "collarVow", "keyholders", "keyholderColours", "packTheme", "stylePacks", "tagFont", "gearMaterial", "collarFlag", "lockOpening"]);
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
                <Paragraph>Lettering on my tag:</Paragraph>
                <Pick label="Lettering on my tag" value={tagFont ?? "plain"} options={choices(Object.keys(TAG_FONTS))} onChange={v => { settings.store.tagFont = v; redrawCollars(); }} />
                <Paragraph>What my gear is made of:</Paragraph>
                <Pick label="What my gear is made of" value={gearMaterial ?? "plain"} options={choices(MATERIALS)} onChange={v => { settings.store.gearMaterial = v as Material; redrawCollars(); }} />
                <Paragraph>Flag on my collar and leash:</Paragraph>
                <Pick label="Flag on my collar and leash" value={collarFlag ?? "none"} options={choices(Object.keys(FLAGS))} onChange={v => { settings.store.collarFlag = v; redrawCollars(); syncRestraints(); }} />
                <FormSwitch title="A padlock springs open on my screen when a lock ends" hideBorder value={lockOpening} onChange={v => { settings.store.lockOpening = v; }} />
                <Paragraph>Noise under earmuffs (only you hear it):</Paragraph>
                <Pick label="Noise under earmuffs" value={hushNoise ?? "off"} options={choices(NOISES)} onChange={v => { settings.store.hushNoise = v as typeof NOISES[number]; syncRestraints(); }} />
            </Section>
            <FitSection />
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
