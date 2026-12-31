/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import * as DataStore from "@api/DataStore";
import { Button } from "@components/Button";
import { FormSwitch } from "@components/FormSwitch";
import { Paragraph } from "@components/Paragraph";
import { copyToClipboard } from "@utils/clipboard";
import { relaunch } from "@utils/native";
import { chooseFile, saveFile } from "@utils/web";
import { ChannelStore, TextInput, useEffect, UserStore, useState } from "@webpack/common";

import { addonHealth } from "../addons";
import { clashesWith } from "../core/clock";
import { writeLine } from "../core/drills";
import { parseSchedule } from "../core/events";
import { logText } from "../core/help";
import { openSends } from "../core/outbox";
import { linkLine as entryLine } from "../core/peer";
import { PUNISHMENT_LABELS, strikeForecast } from "../core/penalties";
import { formatDuration } from "../core/text";
import { GagState, PUNISHMENTS } from "../core/types";
import { askMercy, lockDefaults, notify, writeOffLines } from "../engine";
import { guardRequestCount } from "../guard";
import { Check, runHealthChecks, runSelfCheck, watchdogForPanel } from "../health";
import { applyBackup, BACKUP_KEY, takeBackup } from "../owner";
import { clearLinkLog, getLinkLog, subscribeLink } from "../peer";
import { problemReport } from "../readout";
import { syncRestraints } from "../restraints";
import { checkSending, forgetSends, retrySend, sendList, subscribeSends } from "../send";
import { settings } from "../settings";
import { getState, setState } from "../state";
import { deviceStatus } from "../toyDevice";
import { buildAgain, checkUpdate, installUpdate, needsRestart, updateNews, updateStatus, updateStep } from "../update";
import { redrawCollars } from "./collar";
import { Pick, Section, useClock } from "./controls";
import { StylePacks } from "./Packs";

type TextKey =
    | "forbiddenWords" | "requiredEnding" | "requiredOpening" | "requiredTitle" | "curfew" | "schedule" | "workPhrase" | "phrasebook" | "petNameServers"
    | "statusCollarText" | "blindfoldLine";
type NumberKey =
    | "blindfoldHeavyPercent"
    | "slowModeSeconds" | "wordLimit" | "messageRation" | "creepMinutes"
    | "penaltyUngagMinutes" | "penaltyDeviceMinutes" | "penaltySwitchOffMinutes" | "penaltyForbiddenMinutes"
    | "penaltyBlockedMinutes" | "penaltyRuleMinutes" | "penaltyUnmuteMinutes" | "penaltyConfinementMinutes"
    | "penaltyCapMinutes" | "penaltyEffectEvery" | "penaltyEffectMinutes" | "workLines" | "workRewardMinutes"
    | "shuffleMinutes" | "surpriseMinutes" | "surpriseDurationMinutes" | "lateSeconds"
    | "letterRation" | "strikeBurstSeconds" | "strikeFadeMinutes";
type SwitchKey =
    | "penaltyEscalate" | "surpriseGag" | "surpriseBlindfold" | "surpriseEarmuffs" | "surpriseVoice"
    | "protocolThirdPerson" | "protocolNoQuestions" | "protocolPlease"
    | "surpriseMitts" | "surpriseCuffs" | "surpriseBlinkers" | "surpriseHood" | "surpriseStraitjacket" | "surpriseLights"
    | "surpriseSack" | "surpriseArmbinder" | "surpriseDeafen" | "surpriseShackles" | "surpriseHobble" | "surpriseBlindtype" | "surpriseNameshuffle" | "surprisePetspeak"
    | "regagOtherDevice" | "phoneLeash" | "tellKeyholder" | "twoKeys" | "lockedTheme" | "tunnelVision"
    | "blindfoldHideAvatars" | "blindfoldShowKeyholders" | "blindfoldSounds" | "soundEffects" | "statusBadge" | "strikeHeat" | "collarTag"
    | "collarHolderOnly" | "collarReport" | "noTakeBacks" | "pingPull" | "summonBell" | "collarMotion"
    | "noEdits" | "livePreview" | "holderChime" | "phoneReactions";

function TextSetting({ setting, label, disabled }: { setting: TextKey; label: string; disabled?: boolean; }) {
    const value = settings.use([setting])[setting];
    return (
        <label>
            <Paragraph>{label}</Paragraph>
            <TextInput value={value} disabled={disabled} onChange={(v: string) => { settings.store[setting] = v; }} />
        </label>
    );
}

function NumberSetting({ setting, label, disabled }: { setting: NumberKey; label: string; disabled?: boolean; }) {
    const value = settings.use([setting])[setting];
    return (
        <label className="vc-voicebox-number">
            <Paragraph>{label}</Paragraph>
            <input type="number" min={0} value={value} disabled={disabled}
                onChange={e => { settings.store[setting] = Math.max(0, Math.floor(Number(e.currentTarget.value) || 0)); }} />
        </label>
    );
}

function SwitchSetting({ setting, label, disabled }: { setting: SwitchKey; label: string; disabled?: boolean; }) {
    const value = settings.use([setting])[setting];
    return <FormSwitch title={label} value={value} disabled={disabled} hideBorder onChange={v => { settings.store[setting] = v; }} />;
}

/** Typed here and sent nowhere. Pasting is switched off, or it would be no work at all. */
function Lines({ state }: { state: GagState; }) {
    const { lock } = state;
    const [typed, setTyped] = useState("");
    const [done, setDone] = useState(0);
    if (!lock || lock.remainingMs === null || !lock.work.lines) return null;

    const owed = lock.penaltyMs - lock.workedMs;
    if (owed <= 0) return <Paragraph>No penalty time to work off.</Paragraph>;
    const { phrase, lines, rewardMs } = lock.work;

    const submit = () => {
        if (typed.trim() !== phrase) {
            setDone(0);
            setTyped("");
            return notify("That line was wrong. Start again.", "critical");
        }
        setTyped("");
        if (done + 1 < lines) return setDone(done + 1);
        setDone(0);
        notify(writeOffLines(), "success");
    };

    return (
        <div className="vc-voicebox-section">
            <Paragraph>
                {formatDuration(owed)} of penalty time. Type "{phrase}" {lines} times, pressing Enter each time, to remove {formatDuration(rewardMs)}. Done: {done}.
            </Paragraph>
            <input className="vc-voicebox-line" aria-label="Type the line here" value={typed} spellCheck={false} autoComplete="off"
                onChange={e => setTyped(e.currentTarget.value)}
                onPaste={e => e.preventDefault()} onDrop={e => e.preventDefault()}
                onKeyDown={e => { if (e.key === "Enter") submit(); }} />
        </div>
    );
}

/** Lines a keyholder set. Typed here and sent nowhere. */
function Penance({ state }: { state: GagState; }) {
    const [typed, setTyped] = useState("");
    const { penance } = state;
    if (!penance) return null;

    const submit = () => {
        const result = writeLine(getState(), typed, Date.now());
        setState(result.state);
        setTyped("");
        if (result.summary) notify(result.summary, result.state.penance ? "critical" : "success");
    };

    return (
        <div className="vc-voicebox-section">
            <Paragraph>You owe lines. Type "{penance.line}" and press Enter, {penance.left} more of {penance.total}.</Paragraph>
            <input className="vc-voicebox-line" aria-label="Type the line here" value={typed} spellCheck={false} autoComplete="off"
                onChange={e => setTyped(e.currentTarget.value)}
                onPaste={e => e.preventDefault()} onDrop={e => e.preventDefault()}
                onKeyDown={e => { if (e.key === "Enter") submit(); }} />
        </div>
    );
}

/** What the coming strikes bring, so there are no surprises about the surprises. */
function Forecast({ state }: { state: GagState; }) {
    settings.use(["penaltyEffect", "penaltyEffectEvery", "penaltyLadder"]);
    const rules = state.lock?.penalties ?? lockDefaults("strict", { channelId: "" }).penalties;
    const ahead = strikeForecast(rules, state.lock?.strikes ?? 0, 12);
    return (
        <Paragraph>
            {ahead.length ? `Coming strikes: ${ahead.map(step => `${step.strike} ${step.brings}`).join("; ")}.` : "Strikes bring nothing extra."}
        </Paragraph>
    );
}

export function PenaltySection({ state }: { state: GagState; }) {
    const locked = !!state.lock;
    const { penaltyEffect } = settings.use(["penaltyEffect"]);
    return (
        <Section title="Penalties">
            <Penance state={state} />
            <Forecast state={state} />
            {state.lock && (
                <>
                    <Paragraph>
                        Strikes: {state.lock.strikes}. Penalty time: {formatDuration(state.lock.penaltyMs)} of {state.lock.penalties.capMin}m allowed.
                    </Paragraph>
                    <Lines state={state} />
                    <Button variant="secondary" onClick={() => notify(askMercy())}>Ask my keyholder for mercy</Button>
                </>
            )}
            <Paragraph>Minutes added per offence (0 = off). A lock keeps the values it started with.</Paragraph>
            <NumberSetting disabled={locked} setting="penaltyUngagMinutes" label="Trying to ungag" />
            <NumberSetting disabled={locked} setting="penaltyBlockedMinutes" label="Trying something blocked" />
            <NumberSetting disabled={locked} setting="penaltyRuleMinutes" label="Breaking a message rule" />
            <NumberSetting disabled={locked} setting="penaltyForbiddenMinutes" label="Forbidden word" />
            <NumberSetting disabled={locked} setting="penaltyConfinementMinutes" label="Leaving confinement" />
            <NumberSetting disabled={locked} setting="penaltyUnmuteMinutes" label="Unmuting" />
            <NumberSetting disabled={locked} setting="penaltyDeviceMinutes" label="Another device" />
            <NumberSetting disabled={locked} setting="penaltySwitchOffMinutes" label="Switching the plugin off" />
            <NumberSetting disabled={locked} setting="penaltyCapMinutes" label="Most penalty minutes per lock" />
            <SwitchSetting disabled={locked} setting="penaltyEscalate" label="Repeats cost more" />
            <NumberSetting disabled={locked} setting="strikeBurstSeconds" label="One strike for repeats within (seconds)" />
            <NumberSetting disabled={locked} setting="strikeFadeMinutes" label="A strike fades after quiet (minutes)" />
            <Pick label="Something extra every few strikes" disabled={locked} value={penaltyEffect ?? "none"} onChange={v => { settings.store.penaltyEffect = v as any; }}
                options={[["none", "Nothing extra"], ["ladder", "The punishment ladder"], ["random", "Random extra"],
                    ...PUNISHMENTS.map(p => [p, PUNISHMENT_LABELS[p]] as [string, string])]} />
            <NumberSetting disabled={locked} setting="penaltyEffectEvery" label="Strikes needed for the extra" />
            <NumberSetting disabled={locked} setting="penaltyEffectMinutes" label="Minutes the extra lasts" />
            <TextSetting disabled={locked} setting="workPhrase" label="Lines phrase" />
            <NumberSetting disabled={locked} setting="workLines" label="Times to type it" />
            <NumberSetting disabled={locked} setting="workRewardMinutes" label="Minutes removed per round" />
        </Section>
    );
}

export function RulesSection({ locked }: { locked: boolean; }) {
    const { forbiddenAction, schedule } = settings.use(["forbiddenAction", "schedule"]);
    const bad = parseSchedule(schedule).errors;
    return (
        <Section title="Rules and timing">
            <TextSetting disabled={locked} setting="forbiddenWords" label="Forbidden words, comma separated" />
            <Pick label="What a forbidden word does" disabled={locked} value={forbiddenAction ?? "block"} onChange={v => { settings.store.forbiddenAction = v as any; }}
                options={[["block", "Block the message"], ["time", "Send it, but add time"]]} />
            <TextSetting disabled={locked} setting="requiredEnding" label="Required ending" />
            <TextSetting disabled={locked} setting="requiredOpening" label="Required opening" />
            <TextSetting disabled={locked} setting="curfew" label="Curfew hours, like 23:00-07:00" />
            <NumberSetting disabled={locked} setting="letterRation" label="Letters an hour" />
            <NumberSetting disabled={locked} setting="slowModeSeconds" label="Slow mode seconds" />
            <NumberSetting disabled={locked} setting="wordLimit" label="Word limit" />
            <NumberSetting disabled={locked} setting="messageRation" label="Messages an hour" />
            <SwitchSetting disabled={locked} setting="protocolThirdPerson" label="Protocol: third person only" />
            <SwitchSetting disabled={locked} setting="protocolNoQuestions" label="Protocol: no questions" />
            <SwitchSetting disabled={locked} setting="protocolPlease" label="Protocol: questions need a please" />
            <TextSetting disabled={locked} setting="requiredTitle" label="Protocol: title every message must include" />
            <NumberSetting disabled={locked} setting="shuffleMinutes" label="Shuffle the gag every (minutes)" />
            <NumberSetting disabled={locked} setting="surpriseMinutes" label="A surprise roughly every (minutes)" />
            <NumberSetting disabled={locked} setting="surpriseDurationMinutes" label="Surprise lasts (minutes)" />
            <SwitchSetting disabled={locked} setting="surpriseGag" label="Surprise: extra gag" />
            <SwitchSetting disabled={locked} setting="surpriseBlindfold" label="Surprise: blindfold" />
            <SwitchSetting disabled={locked} setting="surpriseEarmuffs" label="Surprise: earmuffs" />
            <SwitchSetting disabled={locked} setting="surpriseVoice" label="Surprise: voice gag" />
            <SwitchSetting disabled={locked} setting="surpriseMitts" label="Surprise: mitts" />
            <SwitchSetting disabled={locked} setting="surpriseCuffs" label="Surprise: cuffs" />
            <SwitchSetting disabled={locked} setting="surpriseBlinkers" label="Surprise: blinkers" />
            <SwitchSetting disabled={locked} setting="surpriseHood" label="Surprise: hood" />
            <SwitchSetting disabled={locked} setting="surpriseStraitjacket" label="Surprise: straitjacket" />
            <SwitchSetting disabled={locked} setting="surpriseLights" label="Surprise: lights out" />
            <SwitchSetting disabled={locked} setting="surpriseSack" label="Surprise: sack" />
            <SwitchSetting disabled={locked} setting="surpriseArmbinder" label="Surprise: armbinder" />
            <SwitchSetting disabled={locked} setting="surpriseDeafen" label="Surprise: deafen in calls" />
            <SwitchSetting disabled={locked} setting="surpriseShackles" label="Surprise: shackles" />
            <SwitchSetting disabled={locked} setting="surpriseHobble" label="Surprise: hobble" />
            <SwitchSetting disabled={locked} setting="surpriseBlindtype" label="Surprise: blind typing" />
            <SwitchSetting disabled={locked} setting="surpriseNameshuffle" label="Surprise: shuffled names" />
            <SwitchSetting disabled={locked} setting="surprisePetspeak" label="Surprise: pet speech" />
            <TextSetting disabled={locked} setting="phrasebook" label="Phrasebook: allowed phrases, comma separated" />
            <TextSetting disabled={locked} setting="schedule" label="Schedule, like: mon-fri 22:00-23:00 ball; sat 10:00-11:00" />
            {!!bad.length && <Paragraph>Not understood: {bad.join("; ")}</Paragraph>}
        </Section>
    );
}

/** For slower computers: on the settings and the Usage tab, where you see what it saves. */
export function LightMode() {
    const { lightMode } = settings.use(["lightMode"]);
    return (<>
        <Pick label="Light mode, for slower computers" value={lightMode ?? "off"}
            options={[["off", "Off"], ["light", "Light: nothing moves"], ["lightest", "Lightest: no sounds, blurs or glows either"]]}
            onChange={v => { settings.store.lightMode = v as "off" | "light" | "lightest"; syncRestraints(); redrawCollars(); }} />
        <Paragraph>What you wear stays on and hides as much as before. It is only drawn the cheap way.</Paragraph>
    </>);
}

export function PhoneSection({ locked }: { locked: boolean; }) {
    const { phoneLockdown, sealedSwitches, blindfoldStrength, calmMode } = settings.use(["phoneLockdown", "sealedSwitches", "blindfoldStrength", "calmMode"]);
    return (
        <>
            <Section title="Other devices">
                <SwitchSetting disabled={locked} setting="regagOtherDevice" label="Gag what I send from other devices" />
                {/* switching it on is stricter, so a lock only stops it being switched off */}
                <FormSwitch title="Phone lockdown: DELETE what can't be gagged. Permanent." value={phoneLockdown} hideBorder
                    disabled={locked && phoneLockdown} onChange={v => { settings.store.phoneLockdown = v; }} />
                <SwitchSetting disabled={locked} setting="phoneLeash" label="Phone leash: tighten the gag instead of adding time" />
                <SwitchSetting disabled={locked} setting="tellKeyholder" label="Tell my keyholder (one summary at a time)" />
                <SwitchSetting disabled={locked} setting="twoKeys" label="Two keys to end a lock early" />
            </Section>
            <Section title="Seen by others">
                <TextSetting disabled={locked} setting="statusCollarText" label="Status while locked or collared ({owner} = keyholder, empty = off)" />
                <SwitchSetting disabled={locked} setting="collarTag" label="Collar tag under my gagged messages, naming whose collar I wear" />
                <SwitchSetting disabled={locked} setting="collarHolderOnly" label="While collared, only the holder loosens or unlocks" />
                <SwitchSetting disabled={locked} setting="collarReport" label="Daily report to the collar's holder" />
                <SwitchSetting disabled={locked} setting="noTakeBacks" label="No deleting my messages while locked or collared" />
                <SwitchSetting disabled={locked} setting="noEdits" label="No editing my messages while locked or collared" />
                <SwitchSetting disabled={locked} setting="phoneReactions" label="Take back reactions from other devices while reactions are blocked" />
                <SwitchSetting setting="holderChime" label="A chime when my collar's holder joins my call" />
                {/* switching it on is stricter, so being bound only stops it being switched off */}
                <FormSwitch title="Sealed switches: while locked or collared my settings can only get tighter" value={sealedSwitches} hideBorder
                    disabled={sealedSwitches && (locked || !!getState().collar)} onChange={v => { settings.store.sealedSwitches = v; }} />
                <SwitchSetting disabled={locked} setting="pingPull" label="A keyholder's ping or DM pulls me to their chat" />
                <SwitchSetting disabled={locked} setting="summonBell" label="A bell when my collar's holder pings or DMs me" />
                <SwitchSetting setting="collarMotion" label="Let the bell swing and the tag glint on avatars" />
                <TextSetting disabled={locked} setting="petNameServers" label="Server IDs where a pet name may be set (or right-click a server)" />
            </Section>
            <Section title="Looks and behaviour">
                <FormSwitch title="Calm mode: no flashing, shaking, moving pictures or sounds from this plugin" value={!!calmMode} hideBorder
                    onChange={v => { settings.store.calmMode = v; syncRestraints(); redrawCollars(); }} />
                <LightMode />
                <SwitchSetting setting="lockedTheme" label="Tint Discord while locked" />
                <SwitchSetting setting="statusBadge" label="Floating badge: time, what I wear, strikes" />
                <SwitchSetting setting="strikeHeat" label="Darken the screen edges as strikes climb" />
                <SwitchSetting disabled={locked} setting="livePreview" label="Show what the gag will say while I type" />
                <NumberSetting disabled={locked} setting="lateSeconds" label="Late hearing: seconds before messages appear" />
                <SwitchSetting setting="soundEffects" label="Sound effects (only you hear them)" />
                <SwitchSetting disabled={locked} setting="tunnelVision" label="Tunnel vision while confined" />
                <SwitchSetting disabled={locked} setting="blindfoldHideAvatars" label="Blindfold also hides avatars" />
                <SwitchSetting disabled={locked} setting="blindfoldShowKeyholders" label="Blindfold and hood leave my keyholders visible" />
                <Paragraph>Blindfold strength: light darkens the window 20%, medium 50%, heavy as below.</Paragraph>
                <Pick label="Blindfold strength" value={blindfoldStrength} options={[["light", "Light"], ["medium", "Medium"], ["heavy", "Heavy"]]}
                    onChange={v => { settings.store.blindfoldStrength = v as "light" | "medium" | "heavy"; }} />
                <NumberSetting setting="blindfoldHeavyPercent" label="Heavy blindfold: how black, in percent (80-100)" />
                <TextSetting setting="blindfoldLine" label="Heavy blindfold: my own line on the black (empty = none)" />
                <SwitchSetting setting="blindfoldSounds" label="A keyholder's heartbeat, rain or clock may play under a heavy blindfold" />
                <NumberSetting disabled={locked} setting="creepMinutes" label="Creeping gag: a step every (minutes, 0 = off)" />
            </Section>
            <StylePacks />
        </>
    );
}

/** Your settings and keyholders, kept here or in a file. Never the lock. */
export function BackupSection({ locked }: { locked: boolean; }) {
    const restore = (backup: unknown) =>
        applyBackup(backup) ? notify("Backup restored. Your lock is untouched.", "success") : notify("That isn't a usable backup.", "critical");

    return (
        <Section title="Backup">
            <Paragraph>Settings, keyholders, presets, templates, hotkeys and style packs. Left out: what you wear, macros, message colours, how addons are reached, and your diary and progress. Restoring waits until you aren't locked.</Paragraph>
            <div className="vc-voicebox-row">
                <Button variant="secondary" onClick={() => DataStore.set(BACKUP_KEY, takeBackup()).then(() => notify("Backup saved.", "success"))}>
                    Save backup
                </Button>
                <Button variant="secondary" disabled={locked} onClick={() => DataStore.get(BACKUP_KEY).then(restore)}>Restore backup</Button>
                <Button variant="secondary"
                    onClick={() => saveFile(new File([JSON.stringify(takeBackup(), null, 4)], "voicebox-backup.json", { type: "application/json" }))}>
                    Export to a file
                </Button>
                <Button variant="secondary" disabled={locked} onClick={async () => {
                    const file = await chooseFile("application/json");
                    if (!file) return;
                    try {
                        restore(JSON.parse(await file.text()));
                    } catch {
                        notify("That file couldn't be read.", "critical");
                    }
                }}>Import from a file</Button>
            </div>
        </Section>
    );
}

/** which add-ons are on, and what each last had to say */
/** what the link between plugins is doing: what is shared, and who was last heard from */
function linkLine(): string {
    const { peerShare, peerAsk, heldCollars } = settings.store;
    const heard = Object.entries(heldCollars).filter(([, held]) => held.at).sort((a, b) => b[1].at! - a[1].at!).slice(0, 3)
        .map(([id, held]) => `${UserStore.getUser(id)?.username ?? id} ${formatDuration(Date.now() - held.at!)} ago`);
    return `Link between plugins: sharing ${peerShare === "off" ? "nothing" : peerShare === "collar" ? "my collar" : "everything I wear"}, ${peerAsk ? "asking" : "not asking"} others. ${heard.length ? `Last heard from: ${heard.join(", ")}.` : "Nobody has shared a look with you yet."}`;
}

/** every silent message the link sent or heard, newest first: who, what, and why when one was ignored */
function LinkLogSection() {
    const [, redraw] = useState(0);
    useEffect(() => subscribeLink(() => redraw(n => n + 1)), []);
    const log = [...getLinkLog()].reverse().slice(0, 30);
    const name = (id: string) => settings.store.nicknames?.[id] || UserStore.getUser(id)?.username || id;
    return (
        <Section title="Link log">
            <Paragraph>What your plugin sent to and heard from other plugins since it started. Nothing here is saved.</Paragraph>
            {!log.length && <Paragraph>Nothing yet.</Paragraph>}
            {log.map((entry, i) => <Paragraph key={i}>{new Date(entry.at).toLocaleTimeString()} {entryLine(entry, name)}</Paragraph>)}
            {!!log.length && <Button size="small" variant="secondary" onClick={clearLinkLog}>Clear</Button>}
        </Section>
    );
}

function ConnectionsSection() {
    const rows = addonHealth();
    return (
        <Section title="Add-ons">
            {rows.map(row => <Paragraph key={row.name}>{!row.on ? "–" : row.ok ? "✔" : "✖"} {row.name}: {row.line}</Paragraph>)}
            <Paragraph>Device (Intiface): {deviceStatus()}</Paragraph>
            <Paragraph>{linkLine()}</Paragraph>
        </Section>
    );
}

const SEND_WORDS = { waiting: "⏳ trying", sent: "✔ sent", failed: "✖ not sent" };

/** What became of the plugin's own messages: which are still trying, which gave up, and a check that Discord answers. */
function SendingSection() {
    const [, redraw] = useState(0);
    useEffect(() => subscribeSends(() => redraw(n => n + 1)), []);
    const now = useClock(true, 1000);
    const [said, setSaid] = useState("");
    const { waiting, failed } = openSends(sendList());
    const recent = [...sendList()].reverse().filter(entry => entry.state !== "sent" || entry.tries > 1).slice(0, 10);
    const where = (id: string) => {
        const channel = ChannelStore.getChannel(id);
        return channel?.name || UserStore.getUser(channel?.recipients?.[0] ?? "")?.username || "a chat";
    };
    return (
        <Section title="Sending">
            <Paragraph>{said || (waiting.length || failed.length ? `${waiting.length} still trying, ${failed.length} not sent.` : "Everything the plugin sent has arrived.")}</Paragraph>
            {recent.map(entry => <div className="vc-voicebox-row" key={entry.id}>
                <Paragraph>{SEND_WORDS[entry.state]} to {where(entry.channelId)}, {new Date(entry.at).toLocaleTimeString()}, {entry.tries} {entry.tries === 1 ? "try" : "tries"}{entry.why ? ` (${entry.why})` : ""}{entry.nextAt ? `, again in ${formatDuration(entry.nextAt - now)}` : ""}</Paragraph>
                {entry.state === "failed" && <Button size="xs" variant="secondary" onClick={() => retrySend(entry.id)}>Try again</Button>}
            </div>)}
            <div className="vc-voicebox-row">
                <Button size="small" variant="secondary" onClick={() => void checkSending().then(setSaid)}>Check sending (sends nothing)</Button>
                {!!failed.length && <Button size="small" variant="secondary" onClick={forgetSends}>Forget those that failed</Button>}
            </div>
        </Section>
    );
}

export function HealthSection() {
    const [full, setFull] = useState<Check[] | null>(null);
    const [watchdog, setWatchdog] = useState<{ line: string; lastRestart?: string; hint?: string; }>({ line: "Looking…" });
    // looked at when this opens, and again when the self-check is run
    const look = () => void watchdogForPanel().then(setWatchdog);
    useEffect(look, []);
    const [updates, setUpdates] = useState(updateStatus());
    const [sure, setSure] = useState(false);
    const [busy, setBusy] = useState(false);
    const [step, setStep] = useState("");
    const [done, setDone] = useState<string[]>([]);
    /** runs one of the two, and shows each step while it does */
    const work = async (what: () => Promise<string>) => {
        setSure(false);
        setBusy(true);
        setDone([]);
        let last = "";
        const look = async () => {
            const now = await updateStep();
            if (now && last && now.name !== last) setDone(names => [...names, last]);
            last = now?.name ?? last;
            setStep(now ? `${now.name}, ${Math.round((Date.now() - now.since) / 1000)} s` : "");
        };
        const timer = setInterval(() => void look(), 400);
        const said = await what();
        clearInterval(timer);
        if (last) setDone(names => [...names, last]);
        setStep("");
        setUpdates(said);
        setBusy(false);
    };
    const news = updateNews();
    const clashes = clashesWith(name => !!(globalThis as any).Vencord?.Plugins?.isPluginEnabled?.(name));
    return (<>
        <Section title="Health">
            {(full ?? runHealthChecks()).map(check => (
                <Paragraph key={check.name}>{check.ok ? "✔" : "✖"} {check.name}: {check.detail}</Paragraph>
            ))}
            <Paragraph>Requests checked by the guard: {guardRequestCount()}.</Paragraph>
            <Paragraph>Watchdog (restarts Discord if it freezes or crashes): {watchdog.line}</Paragraph>
            <Paragraph>Last restart by the watchdog: {watchdog.lastRestart ?? "none in its log"}</Paragraph>
            {watchdog.hint && <Paragraph>{watchdog.hint}</Paragraph>}
            <Paragraph>{updates}</Paragraph>
            {(busy || !!done.length) && <ul className="vc-voicebox-list" role="status">
                {done.map(name => <li key={name}><Paragraph>✔ {name}</Paragraph></li>)}
                {step && <li><Paragraph>… {step}</Paragraph></li>}
            </ul>}
            {needsRestart(updates) && <div className="vc-voicebox-row"><Button size="small" onClick={relaunch}>Restart Discord now</Button></div>}
            {news && <div className="vc-voicebox-section vc-voicebox-card-plain">
                <Paragraph><b>New in V{news.version}</b></Paragraph>
                <ul className="vc-voicebox-list">{news.lines.map((line, i) => <li key={i}><Paragraph>{line}</Paragraph></li>)}</ul>
                <div className="vc-voicebox-row">
                    <Button size="small" variant={sure ? "dangerPrimary" : "secondary"} disabled={busy} onClick={async () => {
                        if (!sure) return setSure(true);
                        await work(installUpdate);
                    }}>{busy ? "Updating…" : sure ? "Yes: get it and build Vencord" : "Update now (git installs)"}</Button>
                    {sure && <Button size="small" variant="secondary" onClick={() => setSure(false)}>Not now</Button>}
                </div>
            </div>}
            <div className="vc-voicebox-row">
                <Button variant="secondary" onClick={() => void copyToClipboard(problemReport()).then(() => notify("Problem report copied. Account, chat and server numbers are replaced in it: paste it into an issue.", "success"))}>
                    Copy a problem report
                </Button>
                <Button variant="secondary" disabled={busy} onClick={() => void checkUpdate(true).then(setUpdates)}>Check for updates now</Button>
                <Button variant="secondary" disabled={busy} onClick={() => void work(buildAgain)}>{busy ? "Working…" : "Build the files I have"}</Button>
                <Button variant="secondary" onClick={() => {
                    setFull(runSelfCheck());
                    look();
                }}>Run the self-check (sends nothing)</Button>
                <Button variant="secondary"
                    onClick={() => saveFile(new File([logText(getState())], "voicebox-log.txt", { type: "text/plain" }))}>
                    Save the log to a file
                </Button>
            </div>
        </Section>
        <SendingSection />
        {!!clashes.length && <Section title="Other plugins that touch the same things">
            <Paragraph>Nothing here has to be switched off. It is where to look first when something seems odd.</Paragraph>
            {clashes.map(line => <Paragraph key={line}>{line}.</Paragraph>)}
        </Section>}
        <ConnectionsSection />
        <LinkLogSection />
    </>);
}
