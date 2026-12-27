/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Lock templates, the wheel, penalty profiles, the safeword switch and the keyholder's dashboard.

import { Button } from "@components/Button";
import { FormSwitch } from "@components/FormSwitch";
import { Paragraph } from "@components/Paragraph";
import { ChannelStore, IconUtils, showToast, TextInput, useEffect, UserStore, useState } from "@webpack/common";

import { Outcome } from "../core/actions";
import { CODE_HINT } from "../core/emergency";
import { randomGags } from "../core/events";
import { isWearing } from "../core/lock";
import { wheelFace } from "../core/looks";
import { lookOf, lookSummary, WearerRow, wearerRows } from "../core/peer";
import { parseLadder } from "../core/penalties";
import { BUILT_IN_TEMPLATES, LockTemplate, PENALTY_PROFILES } from "../core/templates";
import { formatDuration } from "../core/text";
import { GagState, MINUTE, PUNISHMENTS, RESTRAINTS, VERSION, WHEEL_MINUTES } from "../core/types";
import { notify, safewordAvailable, setEmergencyCode, setSafeword, tryEmergency } from "../engine";
import { changeSetting } from "../owner";
import { syncAll, syncButton } from "../peer";
import { subscribeReplies, wearerReplies } from "../remote";
import { saveTemplates, saveWearers, settings } from "../settings";
import { playSound } from "../sound";
import { getState } from "../state";
import { useCollarDecoration } from "./collar";
import { Section } from "./controls";
import { QUICK, sendQuick } from "./quick";
import { openRemote } from "./Remote";

type Ask = (request: NonNullable<Outcome["confirm"]>) => void;

const fromTemplate = (t: LockTemplate): NonNullable<Outcome["confirm"]> => ({
    level: t.level, padlock: t.padlock, durationMs: t.minutes * MINUTE, styles: t.layers, restraints: t.restraints
});

const wornNow = () => RESTRAINTS.filter(key => getState().restraints[key]);

/** One click opens the confirmation, filled in. Nothing locks you without that screen. */
export function TemplateSection({ locked, ask }: { locked: boolean; ask: Ask; }) {
    const { lockTemplates } = settings.use(["lockTemplates"]);
    const [name, setName] = useState("");
    const [minutes, setMinutes] = useState("30");
    const all = { ...BUILT_IN_TEMPLATES, ...lockTemplates };

    return (
        <Section title="Lock templates">
            <div className="vc-voicebox-row">
                {Object.entries(all).map(([key, template]) => (
                    <Button key={key} variant="dangerSecondary" disabled={locked} onClick={() => ask(fromTemplate(template))}>{key}</Button>
                ))}
            </div>
            <Paragraph>Save your own, using your default gag and the restraints you have on now:</Paragraph>
            <TextInput value={name} onChange={setName} placeholder="Template name" />
            <TextInput value={minutes} onChange={setMinutes} placeholder="Minutes" />
            <div className="vc-voicebox-row">
                {(["strict", "helpless"] as const).map(level => (
                    <Button key={level} variant="secondary" disabled={!name.trim() || !Number(minutes)} onClick={() => {
                        saveTemplates({
                            ...settings.store.lockTemplates,
                            [name.trim()]: { level, padlock: "timer", minutes: Number(minutes), layers: [settings.store.defaultGagType ?? "muffled"], restraints: wornNow() }
                        });
                        setName("");
                    }}>Save as {level}</Button>
                ))}
                {Object.keys(lockTemplates).map(key => (
                    <Button key={key} size="xs" variant="secondary" onClick={() => {
                        const { [key]: _, ...rest } = settings.store.lockTemplates;
                        saveTemplates(rest);
                    }}>Delete {key}</Button>
                ))}
            </div>
        </Section>
    );
}

const SLICES = ["#5865f2", "#eb459e", "#57f287", "#fee75c", "#ed4245", "#9b59b6"];

export function WheelSection({ locked, ask }: { locked: boolean; ask: Ask; }) {
    const [turn, setTurn] = useState(0);
    const [result, setResult] = useState<NonNullable<Outcome["confirm"]> | null>(null);
    const [spinning, setSpinning] = useState(false);

    const spin = () => {
        const slice = Math.floor(Math.random() * WHEEL_MINUTES.length);
        // several full turns, ending with the chosen slice under the pointer at the top
        setTurn(Math.ceil(turn / 360) * 360 + 5 * 360 - (slice * 60 + 30));
        setSpinning(true);
        setResult(null);
        setTimeout(() => {
            setSpinning(false);
            setResult({
                level: Math.random() < 0.5 ? "strict" : "helpless",
                padlock: "timer",
                durationMs: WHEEL_MINUTES[slice] * MINUTE,
                styles: randomGags(1, Math.random)
            });
        }, 3000);
    };

    return (
        <Section title="Spin the wheel">
            <div className="vc-voicebox-pointer" />
            <div className="vc-voicebox-spinner" style={{ background: wheelFace(SLICES), transform: `rotate(${turn}deg)` }} />
            <Button variant="dangerSecondary" disabled={locked || spinning} onClick={spin}>Spin</Button>
            {result && (
                <>
                    <Paragraph>{result.durationMs! / MINUTE} minutes, {result.level}, {result.styles[0]}.</Paragraph>
                    <Button variant="dangerPrimary" disabled={locked} onClick={() => ask(result)}>Accept it</Button>
                </>
            )}
        </Section>
    );
}

export function ProfileSection({ locked }: { locked: boolean; }) {
    const { penaltyLadder } = settings.use(["penaltyLadder"]);
    const bad = parseLadder(penaltyLadder).errors;
    return (
        <Section title="Penalty profiles and ladder">
            <div className="vc-voicebox-row">
                {Object.entries(PENALTY_PROFILES).map(([name, profile]) => (
                    <Button key={name} variant="secondary" disabled={locked} onClick={() => {
                        Object.assign(settings.store, profile);
                        notify(`${name} penalties set.`, "success");
                    }}>{name}</Button>
                ))}
            </div>
            <Paragraph>Ladder: "strike: punishments". They stack, and the last step repeats. Choose from {PUNISHMENTS.join(", ")}.</Paragraph>
            <TextInput aria-label="The penalty ladder" value={penaltyLadder} disabled={locked} onChange={(v: string) => { settings.store.penaltyLadder = v; }} />
            {!!bad.length && <Paragraph>Not understood: {bad.join("; ")}</Paragraph>}
        </Section>
    );
}

export function SafetySection({ state }: { state: GagState; }) {
    const [asking, setAsking] = useState(false);
    const { tellOnSafeword, reactionControls, soundEffects, ownerSafeword } = settings.use(["tellOnSafeword", "reactionControls", "soundEffects", "ownerSafeword"]);
    const wearing = isWearing(state, Date.now());
    const change = (on: boolean) => {
        const problem = setSafeword(on);
        if (problem) notify(problem, "critical");
        setAsking(false);
    };

    return (
        <Section title="Safeword and controls">
            <Paragraph>
                Safeword: {state.safewordOff ? "switched off" : "on"}{state.safewordOff && safewordAvailable() ? " (working again because something broke)" : ""}.
                {wearing ? ` You can only switch it when you aren't gagged, restrained or collared.${state.collar ? ` An owner of your collar can switch it ${ownerSafeword ? "at any time" : "on at any time"}, with !config safeword on.` : ""}` : ""}
            </Paragraph>
            {state.safewordOff
                ? <Button variant="positive" disabled={wearing} onClick={() => change(true)}>Switch the safeword on</Button>
                : !asking && <Button variant="dangerSecondary" disabled={wearing} onClick={() => setAsking(true)}>Switch the safeword off…</Button>}
            {asking && (
                <>
                    <Paragraph>
                        With it off, /safeword, !safeword and every safeword button do nothing during your next gags and locks, including
                        locks your keyholders start. A lock then ends only by its timer, a keyholder, or the hard release
                        ({settings.store.hardReleaseHours} hours). Outside this app you can still use your phone or browser, or remove Vencord.
                        It comes back by itself if Voicebox breaks.
                        {state.emergency ? " Your emergency code still works." : " Set an emergency code below first if you want a way out of your own."}
                    </Paragraph>
                    <div className="vc-voicebox-row">
                        <Button variant="dangerPrimary" disabled={wearing} onClick={() => change(false)}>I understand, switch it off</Button>
                        <Button variant="secondary" onClick={() => setAsking(false)}>Keep it on</Button>
                    </div>
                </>
            )}
            <EmergencyCode state={state} wearing={wearing} />
            <FormSwitch title="An owner of my collar may also switch my safeword off at any time (they can always switch it on). I can take this back whenever I like" value={ownerSafeword} hideBorder
                disabled={wearing && !ownerSafeword} onChange={v => {
                    const result = changeSetting("ownerSafeword", v ? "on" : "off");
                    if (!result.ok) notify(result.text, "critical");
                }} />
            <FormSwitch title="Tell my keyholders when I use my safeword" value={tellOnSafeword} hideBorder
                onChange={v => { settings.store.tellOnSafeword = v; }} />
            <FormSwitch title="Keyholders can control me by reacting: 🤐 🔓 🔒 ⏱️ 🙈 🔇 ⬆️ ⬇️ ⚡ ❓ ⛓️ 👂 🧤 👁️ 🎭 🧥 💪 📵 🌑 🐕 🙋 📖 🤫, toys (🪄 🪶 🏓 🧊 🕯️ 🛑, with the Toys permission), and the board" value={reactionControls} hideBorder
                disabled={!!state.lock} onChange={v => { settings.store.reactionControls = v; }} />
            <FormSwitch title="Sound effects" value={soundEffects} hideBorder onChange={v => {
                settings.store.soundEffects = v;
                playSound("gag");
            }} />
        </Section>
    );
}

/** Shown by the safeword button while that is switched off: the way out set up beforehand. */
export function EmergencyExit() {
    const [code, setCode] = useState("");
    const use = () => {
        const said = tryEmergency(code.trim());
        setCode("");
        notify(said);
    };
    return (
        <div className="vc-voicebox-row">
            <TextInput value={code} onChange={setCode} placeholder="Your emergency code" />
            <Button size="small" variant="dangerSecondary" disabled={!code.trim()} onClick={use}>End everything</Button>
        </div>
    );
}

/** A code set while free, which ends everything once even with the safeword off. */
function EmergencyCode({ state, wearing }: { state: GagState; wearing: boolean; }) {
    const [draft, setDraft] = useState("");
    const save = (code: string | undefined) => {
        const problem = setEmergencyCode(code);
        notify(problem ?? (code ? "Emergency code set. Write it down: it can't be shown again." : "Emergency code removed."), problem ? "critical" : "success");
        if (!problem) setDraft("");
    };
    return (
        <>
            <Paragraph>
                Emergency code: {state.emergency ? "set" : "none yet"}. A code ends everything at once, a steel collar too, even with your safeword off.
                Type !safeword and the code, or enter it at the top of this panel. It works once.
                {wearing ? " It can only be changed when you aren't gagged, restrained or collared." : ""}
            </Paragraph>
            {!wearing && <div className="vc-voicebox-row">
                <TextInput value={draft} onChange={setDraft} placeholder={`${state.emergency ? "A new code" : "A code"}: ${CODE_HINT}`} />
                <Button size="small" variant="secondary" disabled={!draft.trim()} onClick={() => save(draft.trim())}>{state.emergency ? "Change the code" : "Set the code"}</Button>
                {state.emergency && <Button size="small" variant="secondary" onClick={() => save(undefined)}>Remove the code</Button>}
            </div>}
        </>
    );
}

/** One wearer: their picture with your collar on it, what their plugin says they wear, and what they last said. */
function WearerCard({ id, row }: { id: string; row: WearerRow; }) {
    const dm = ChannelStore.getDMFromUserId(id);
    const user = UserStore.getUser(id);
    const last = wearerReplies.get(id);
    const collar = useCollarDecoration({ id });
    const me = UserStore.getCurrentUser();
    const mine = useCollarDecoration(me);
    const now = Date.now();

    return (
        <div className="vc-voicebox-section vc-voicebox-card">
            <div className="vc-voicebox-face">
                {user && <img className="vc-voicebox-avatar" src={IconUtils.getUserAvatarURL(user, false, 80)} alt="" />}
                {collar && <img className="vc-voicebox-worn" src={collar.asset} alt="Your collar" />}
            </div>
            <div>
                <Paragraph><span className={`vc-voicebox-dot vc-voicebox-dot-${row.at ? row.stale ? "old" : "fresh" : "never"}`} title={row.at ? row.stale ? "What you see is old: sync to refresh it" : "Up to date" : "Their plugin hasn't answered yet"} /> <b>{user?.username ?? id}</b>{row.mutual ? " · paired: you hold each other's keys" : ""}</Paragraph>
                <Paragraph>{row.summary}{row.at ? ` · heard ${formatDuration(now - row.at)} ago${row.stale ? ", old" : ""}` : ""}{row.versionNote ? ` · ${row.versionNote}` : ""}</Paragraph>
                {row.mutual && (
                    <div className="vc-voicebox-row">
                        <div className="vc-voicebox-face">
                            <img className="vc-voicebox-avatar" src={IconUtils.getUserAvatarURL(me, false, 80)} alt="" />
                            {mine && <img className="vc-voicebox-worn" src={mine.asset} alt="You" />}
                        </div>
                        <Paragraph>You: {lookSummary(lookOf(getState(), now, "everything"), now)}</Paragraph>
                    </div>
                )}
                <Paragraph>{last ? `${new Date(last.at).toLocaleTimeString()}: ${last.text}` : "No reply yet."}</Paragraph>
                <div className="vc-voicebox-row">
                    {QUICK.map(([label, command]) => (
                        <Button key={label} size="small" variant="secondary" disabled={!dm} onClick={() => sendQuick(dm!, id, command)}>{label}</Button>
                    ))}
                    <Button size="small" variant="secondary" disabled={!dm} onClick={() => syncButton(id)}>Sync now</Button>
                    {user && <Button size="small" onClick={() => openRemote(user)}>More…</Button>}
                    <Button size="small" variant="dangerSecondary" onClick={() => {
                        const { [id]: _, ...rest } = settings.store.wearers;
                        saveWearers(rest);
                    }}>Remove</Button>
                </div>
            </div>
        </div>
    );
}

/** For the keyholder: everyone whose key you've used, what their plugins say they wear, and quick commands. */
export function Dashboard() {
    const { wearers, heldCollars, keyholders, peerVersions } = settings.use(["wearers", "heldCollars", "keyholders", "peerVersions"]);
    const [, redraw] = useState(0);
    useEffect(() => subscribeReplies(() => redraw(n => n + 1)), []);
    const rows = wearerRows(wearers, heldCollars, Object.keys(keyholders), Date.now(), peerVersions, VERSION);

    return (
        <Section title="Keys I hold">
            {!rows.length && <Paragraph>Nobody yet. Right-click someone and choose "Send Voicebox command".</Paragraph>}
            {!!rows.length && (
                <div className="vc-voicebox-row">
                    <Button size="small" variant="secondary" onClick={() => {
                        const count = syncAll();
                        showToast({ text: count ? `Voicebox: asking ${count} plugin${count === 1 ? "" : "s"}, a few seconds apart.` : "Voicebox: nobody to ask: open a direct chat with them first.", variant: "default" });
                    }}>Sync all (up to three at a time)</Button>
                </div>
            )}
            {rows.map(row => <WearerCard key={row.id} id={row.id} row={row} />)}
        </Section>
    );
}
