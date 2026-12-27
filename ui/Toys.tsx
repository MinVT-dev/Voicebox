/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// "Toys" in the panel: what's running and your stop for it, what your keyholders set up, your choices, and the
// real-device beta.

import { Button } from "@components/Button";
import { FormSwitch } from "@components/FormSwitch";
import { Paragraph } from "@components/Paragraph";
import { TextInput, useEffect, UserStore, useState } from "@webpack/common";

import { describeToys, revealedName, stopAllToys } from "../core/toys";
import { GagState, METER_FULL } from "../core/types";
import { notify } from "../engine";
import { settings } from "../settings";
import { getState, setState } from "../state";
import { deviceStatus, stopPattern, testDevice } from "../toyDevice";
import { NumberBox, Pick, Section } from "./controls";

const named = (id: string) => id === UserStore.getCurrentUser()?.id ? "you" : UserStore.getUser(id)?.username ?? id;
const steps = (from: number, to: number, by: number, unit: string) =>
    Array.from({ length: Math.floor((to - from) / by) + 1 }, (_, i) => [String(from + i * by), `${from + i * by}${unit}`] as [string, string]);

function Running({ state, now }: { state: GagState; now: number; }) {
    const { toyMeter, toySurprise, toyReward, toyJar, clickStreak } = state;
    return (
        <Section title="Toys now">
            <Paragraph>{describeToys(state, now, true) || "Nothing is running."}</Paragraph>
            {toyMeter && <Paragraph>Tease meter {Math.min(100, Math.round(100 * toyMeter.fill / METER_FULL))}%, set by {named(toyMeter.by)}.</Paragraph>}
            {toySurprise && <Paragraph>Surprise toys during a lock{toySurprise.hours ? `, ${toySurprise.hours}` : ""}, set by {named(toySurprise.by)}.</Paragraph>}
            {toyReward && <Paragraph>For an approved task: {revealedName(toyReward.name)}.</Paragraph>}
            {toyJar && <Paragraph>For a full penalty jar: {revealedName(toyJar.name)}.</Paragraph>}
            {clickStreak && <Paragraph>Clicks in a row: {clickStreak.now}. Best: {clickStreak.best}.</Paragraph>}
            <Button variant="dangerPrimary" onClick={() => { setState(stopAllToys(getState())); stopPattern(); }}>Stop every toy</Button>
            <Paragraph>It also ends surprises, the meter and the rest. Sending !toy stop does the same, safeword on or off.</Paragraph>
        </Section>
    );
}

function Made({ state }: { state: GagState; }) {
    const made = state.customToys ?? [];
    if (!made.length) return null;
    return (
        <Section title="Toys made for you">
            {made.map(toy => (
                <div key={toy.name} className="vc-voicebox-row">
                    <Paragraph>{toy.name} by {named(toy.by)}: sound {toy.sound}, effect {toy.effect}, says {toy.words.join(", ")}</Paragraph>
                    <Button size="small" variant="secondary" onClick={() => {
                        const left = (getState().customToys ?? []).filter(other => other.name !== toy.name);
                        setState({ ...getState(), customToys: left.length ? left : undefined });
                    }}>Remove</Button>
                </div>
            ))}
        </Section>
    );
}

function Device() {
    const { toyDevice, toyDeviceUrl, toyDeviceStrength, toyDeviceMinutes } =
        settings.use(["toyDevice", "toyDeviceUrl", "toyDeviceStrength", "toyDeviceMinutes"]);
    // what the last try said stays for a moment only; after that, and as the connection changes, the line is the live status
    const [said, setSaid] = useState("");
    const [, redraw] = useState(0);
    useEffect(() => {
        const timer = setInterval(() => redraw(n => n + 1), 2000);
        return () => clearInterval(timer);
    }, []);
    return (
        <Section title="Real device (beta)">
            <Paragraph>
                For a vibrating toy of your own, through the free app Intiface Central on this computer: start its server,
                pair your toy there, then switch this on. Any Intiface version works: the protocol it speaks (3, 4, 2 or 1) is found by trying them in turn.
                Never tried on real hardware yet, so try it in your hand first and keep the toy's own off button in reach.
            </Paragraph>
            <FormSwitch title="Let toys move my device" hideBorder value={toyDevice} onChange={v => { settings.store.toyDevice = v; }} />
            <TextInput value={toyDeviceUrl} onChange={v => { settings.store.toyDeviceUrl = v; }} placeholder="ws://127.0.0.1:12345" />
            <Paragraph>The strongest it ever runs:</Paragraph>
            <Pick label="The strongest my device ever runs" value={String(toyDeviceStrength)} options={steps(5, 100, 5, "%")} onChange={v => { settings.store.toyDeviceStrength = Number(v); }} />
            <Paragraph>The longest it runs without a rest, in minutes:</Paragraph>
            <NumberBox label="The longest my device runs without a rest, in minutes" value={toyDeviceMinutes} min={1} onChange={v => { settings.store.toyDeviceMinutes = v; }} />
            <Paragraph>{said || deviceStatus()}</Paragraph>
            <Button size="small" variant="secondary" disabled={!toyDevice} onClick={() => { const result = testDevice(); setSaid(result); notify(result); setTimeout(() => setSaid(""), 2500); }}>
                Connect and try gently
            </Button>
        </Section>
    );
}

export function ToysTab({ state, now }: { state: GagState; now: number; }) {
    const { toyEffects, toySounds, toyWords, toyWordsNsfw } = settings.use(["toyEffects", "toySounds", "toyWords", "toyWordsNsfw"]);
    return (
        <>
            <Running state={state} now={now} />
            <Made state={state} />
            <Section title="How toys show">
                <Paragraph>Nothing shows, sounds or moves while your screen is shared, or in excluded places. Give a keyholder the Toys permission under Keys.</Paragraph>
                <FormSwitch title="Effects over my screen" hideBorder value={toyEffects} onChange={v => { settings.store.toyEffects = v; }} />
                <FormSwitch title="Toy sounds (only I hear them)" hideBorder value={toySounds} onChange={v => { settings.store.toySounds = v; }} />
                <FormSwitch title="Little sounds in my messages, in my keyholders' DMs" hideBorder value={toyWords} onChange={v => { settings.store.toyWords = v; }} />
                <FormSwitch title="...and in age-restricted channels" hideBorder value={toyWordsNsfw} disabled={!toyWords} onChange={v => { settings.store.toyWordsNsfw = v; }} />
            </Section>
            <Device />
        </>
    );
}
