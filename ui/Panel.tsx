/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Button } from "@components/Button";
import ErrorBoundary from "@components/ErrorBoundary";
import { FormSwitch } from "@components/FormSwitch";
import { Paragraph } from "@components/Paragraph";
import { copyToClipboard } from "@utils/clipboard";
import { RenderModalProps } from "@vencord/discord-types";
import { Modal, openModal, SelectedChannelStore, TextInput, UserStore, useState } from "@webpack/common";

import { addonHealth } from "../addons";
import { COLLAR_HELD, Outcome } from "../core/actions";
import { anythingOn, loosens, notePut, setChoker, setRestraint, tryOn } from "../core/binding";
import { DARK_KEPT, keptDark } from "../core/dark";
import { effectiveRules, sentLastHour } from "../core/events";
import { allGags, garble, intensityLabel, MYSTERY, textRestraints } from "../core/gags";
import { cornered, describeState, isWearing } from "../core/lock";
import { decodeGag, encodeGag } from "../core/mouth";
import { openSends } from "../core/outbox";
import { ROLE_NAMES, roleOf, ROLES } from "../core/roles";
import { formatDuration, parseDuration, splitList } from "../core/text";
import {
    CHOKER_LIMITS, CORSET_WORDS, DEFAULT_PERMISSIONS, GagSetup, GagState, LockLevel, MAX_INTENSITY, MINUTE, Padlock,
    Permissions, Place, Restraint, RESTRAINT_NAMES, RESTRAINTS, Rules, ScopeKind, VERSION
} from "../core/types";
import { Thing } from "../core/undo";
import { versionNote } from "../core/update";
import { applyPreset, customGag, defaultSetup, lockDefaults, notify, placeOf, runCommand, safeword, safewordAvailable, savePreset, scopeFor, startSelfCorner, startSelfLock } from "../engine";
import { changeSetting, giveRole, sendWelcome } from "../owner";
import { inviteButton } from "../peer";
import { sendList } from "../send";
import { defaultGag, saveKeyholders, settings } from "../settings";
import { setState, useGagState } from "../state";
import { updateWaiting } from "../update";
import { AddonsTab } from "./Addons";
import { AllSettingsTab } from "./AllSettings";
import { Pick, Section, useClock } from "./controls";
import { DialSection } from "./Dial";
import { Dashboard, EmergencyExit, ProfileSection, SafetySection, TemplateSection, WheelSection } from "./Extras";
import { HomeTab } from "./Home";
import { MyCollarTab } from "./MyCollar";
import { MySideTab } from "./MySide";
import { SearchResults } from "./Search";
import { BackupSection, HealthSection, PenaltySection, PhoneSection, RulesSection } from "./Sections";
import { ToysTab } from "./Toys";
import { UndoSection } from "./Undo";
import { UsageTab } from "./Usage";
import { Wardrobe } from "./Wardrobe";
import { WebRemoteSection } from "./WebRemote";

const RESTRAINT_LABELS: Record<Restraint, string> = {
    voice: "Voice gag: mute my mic in calls",
    deafen: "Deafen me in calls",
    blindfold: "Blindfold: darken the window and blur incoming messages",
    earmuffs: "Earmuffs: garble incoming messages",
    mitts: "Mitts: typos in what I type (while gagged)",
    cuffs: "Cuffs: no reactions or soundboard (while gagged)",
    sealed: "Sealed lips: no editing sent messages (while gagged)",
    corset: `Corset: only my first ${CORSET_WORDS} words get out (while gagged)`,
    meek: "Meek: no capitals or exclamation marks (while gagged)",
    blankface: "Poker face: no emoji or stickers (while gagged)",
    blinkers: "Blinkers: black out other people's pictures and videos",
    hood: "Hood: blur other people's names and avatars",
    choker: "Choker: a character limit on my messages (while gagged)",
    blinders: "Blinders: hide the server icons (not home) and member list",
    spreader: "Spreader bar: hold me in the server I'm in (DMs stay open)",
    chastity: "Chastity belt: lock age-restricted channels",
    bark: "Bark collar: three quick messages tighten my gag (while gagged)",
    hush: "Voice permission: my mic stays muted until a keyholder allows it",
    silenced: "Silenced: no messages at all, only reactions",
    mayi: "Permission to speak: a keyholder allows each message",
    spoken: "Speak when spoken to: a few answers after a keyholder writes",
    phrasebook: "Phrasebook: only approved phrases, as whole messages",
    review: "Speech review: a keyholder approves each message first",
    nopings: "No pings: only my keyholders may be mentioned",
    shrink: "Shrinking choker: every message leaves less room",
    straitjacket: "Straitjacket: no pictures, stickers, GIFs or their buttons",
    armbinder: "Armbinder: no pasting, dropping or attaching files",
    callban: "Call ban: calls hang up as I join",
    hobble: "Hobble: a channel I switch to stays blurred for a moment",
    lights: "Lights out: Discord goes dark",
    shortsight: "Short sight: only the newest five messages are readable",
    eyesdown: "Eyes down: no member list or profiles",
    shackles: "Shackles: ten channel changes an hour",
    petspeak: "Pet speech: I and me become my pet name (while gagged)",
    waxseal: "Wax seal: a \"gagged\" line others can see under my messages",
    blindtype: "Blind typing: what I type is blurred",
    heavycuffs: "Heavy cuffs: my letters appear late as I type",
    isolation: "Isolation: only my keyholders' DMs are open",
    latehearing: "Late hearing: others' new messages appear after a delay",
    cooldown: "Cool-down lips: five quick messages silence me for five minutes",
    bell: "Collar bell: a bell rings for every message I send",
    letterban: "Banned letter: one letter I can't use",
    vocabulary: "Shrinking vocabulary: each strike takes a word from me",
    notyping: "Hidden typing: nobody sees me typing",
    nosearch: "No searching: search, pins and inbox are put away",
    muffled: "Muffled ears: calls are turned down",
    ptt: "Push-to-talk lock: I have to hold my key to speak",
    talkbudget: "Talk budget: a few minutes of mic an hour",
    nocamera: "No camera: no video or screen share",
    strikemuffle: "Strike muffle: each strike makes my gag a step stronger",
    thinkfirst: "Think first: messages wait 30 seconds, and pulling one back is a strike",
    noretype: "No retyping: I can't delete part of what I typed",
    muzzledmic: "Muzzled mic: my mic is turned far down",
    soundonly: "Soundboard voice: muted, only allowed sounds",
    faceless: "Faceless: everyone but keyholders is someone",
    narrow: "Narrow world: server and DM lists are hidden",
    covered: "Picture cover: pictures stay covered",
    peephole: "Peephole: only the message under my mouse is readable",
    nameshuffle: "Name shuffle: names are swapped around",
    noreactions: "Hidden reactions: I can't see reactions",
    heldbottom: "Held at the bottom: I can't scroll back",
    slowwalk: "Slow walk: switching chats goes blank for a moment",
    spotlight: "Spotlight: my holder's DM stands out, the rest dim",
    gloves: "Gloves: no keyboard shortcuts",
    quietworld: "Their sounds only: only keyholders make Discord ring",
    cursor: "Paw cursor: my pointer is a paw",
    answerpull: "Answer the pull: I reply within 2 minutes or take a strike",
    stayput: "Stay put: after a pull I stay until I reply",
    sack: "Sack: a hood, mitts and muffled ears in one"
};

const PERMISSION_LABELS: Record<keyof Permissions, string> = {
    gag: "Gag", adjust: "Adjust", release: "Release", lock: "Strict lock", helpless: "Helpless lock",
    punish: "Punish", rules: "Rules", restrain: "Restraints", rename: "Rename", toys: "Toys", settings: "Settings"
};

const NO_RULES: Rules = { forbidden: [], forbiddenAction: "block", ending: "", slowSeconds: 0, wordLimit: 0 };

const TABS = [["home", "Home"], ["gag", "Gag"],["locks", "Locks"], ["collar", "My collar"], ["toys", "Toys"], ["penalties", "Penalties"], ["rules", "Rules"], ["side", "My side"], ["phone", "Phone & looks"], ["addons", "Addons"], ["keys", "Keys"], ["all", "All settings"], ["safety", "Safety"], ["usage", "Usage"], ["health", "Health"], ["log", "Log"]] as const;
type Tab = typeof TABS[number][0];

/** A length nobody sees, somewhere between the two ends. */
function mysteryLength(): number | undefined {
    const { mysteryMinMinutes: min, mysteryMaxMinutes: max } = settings.store;
    const low = Math.max(1, Math.min(min, max));
    const high = Math.max(low, min, max);
    return Math.round(low + Math.random() * (high - low)) * MINUTE;
}

function describeLock(level: LockLevel, padlock: Padlock, durationMs: number | undefined, place: Place) {
    const defaults = lockDefaults(level, place);
    const where = { channel: "this channel", server: "this server", everywhere: "everywhere" }[defaults.scope.kind];
    const { mysteryMinMinutes, mysteryMaxMinutes } = settings.store;
    const length = formatDuration(durationMs ?? 0);
    const ENDS: Partial<Record<Padlock, string>> = {
        keyholder: "only a keyholder ends it early",
        both: `it ends after ${length} or when a keyholder releases it`,
        mystery: `it lasts somewhere between ${mysteryMinMinutes} and ${mysteryMaxMinutes} minutes, and you won't be told`,
        ice: `it ends after ${length} of Discord running, and you only see how much of the ice has melted`,
        dice: `the dice roll between ${mysteryMinMinutes} and ${mysteryMaxMinutes} minutes`,
        roulette: `it starts at ${length}, and the time jumps up or down every ten minutes`,
        quota: "it ends once you've sent that many messages",
        still: `it needs ${length} of quiet: the timer stops for five minutes whenever you say something`
    };
    const ends = ENDS[padlock] ?? `it ends after ${length} of Discord running`;

    return [
        `A ${level} gag applies in ${where}; ${ends}.`,
        "You can't ungag, change the gag or edit your way out.",
        level === "helpless" ? "Gag settings and the plugin's off switch are greyed out." : "",
        defaults.blockers.length ? `Blocked while locked: ${defaults.blockers.join(", ")}.` : "",
        defaults.confinement.length ? "You can only talk in your confinement channels." : "",
        defaults.shuffleMs ? `The gag changes every ${formatDuration(defaults.shuffleMs)}.` : "",
        defaults.surprise?.everyMs ? "Surprises can happen along the way." : "",
        defaults.penalties.capMin ? `Penalties can add up to ${defaults.penalties.capMin} minutes.` : "",
        `Whatever happens it ends after ${formatDuration(defaults.hardMs)}.`,
        settings.store.state?.safewordOff
            ? `Your safeword is off. Only the timer, a keyholder${settings.store.state?.emergency ? ", your emergency code" : ""} or the hard release ends this lock.`
            : "Getting out in an emergency: /safeword, !safeword, or the safeword button. No penalty."
    ].filter(Boolean);
}

function ConfirmLock({ modal, request, place }: { modal: RenderModalProps; request: NonNullable<Outcome["confirm"]>; place: Place; }) {
    const fallback = request.level === "helpless" ? settings.store.helplessDefaultMinutes * MINUTE : undefined;
    const [time, setTime] = useState(formatDuration(request.durationMs ?? fallback ?? 30 * MINUTE).replace(" ", ""));
    const [padlock, setPadlock] = useState<Padlock>(request.padlock ?? "timer");
    const [gag] = useState(() => {
        const setup = defaultSetup(request.styles);
        return { ...setup, intensity: request.intensity ?? setup.intensity };
    });
    const needsTime = ["timer", "both", "ice", "roulette", "still", "mirror"].includes(padlock);
    const durationMs = needsTime ? parseDuration(time) ?? undefined : undefined;
    const [count, setCount] = useState("20");

    const confirm = () => {
        const length = padlock === "mystery" || padlock === "dice" ? mysteryLength() : durationMs;
        const quota = padlock === "quota" ? Number(count) : undefined;
        const problem = startSelfLock({ level: request.level, padlock, durationMs: length, gag, quota, restraints: request.restraints }, place);
        if (problem) return notify(problem, "critical");
        modal.onClose();
    };

    return (
        <Modal
            {...modal}
            title={`Lock yourself (${request.level})?`}
            actions={[
                { text: "Cancel", variant: "secondary", onClick: modal.onClose },
                { text: "Lock me", variant: "critical-primary", onClick: confirm }
            ]}
        >
            <Section title="Padlock">
                <Pick label="Padlock" value={padlock} onChange={v => setPadlock(v as Padlock)} options={[
                    ["timer", "Timer"], ["keyholder", "Keyholder only"], ["both", "Keyholder + timer"], ["mystery", "Mystery timer"],
                    ["ice", "Ice (time melts out of sight)"], ["dice", "Dice (rolled time)"], ["roulette", "Roulette (time jumps)"],
                    ["quota", "Quota (send enough messages)"], ["still", "Stillness (only quiet time counts)"],
                    ["mirror", "Mirror (call time is added)"]
                ]} />
                {needsTime && <TextInput value={time} onChange={setTime} placeholder="30m, 1h30m" />}
                {padlock === "quota" && <TextInput value={count} onChange={setCount} placeholder="Messages" />}
                <Paragraph>Gag: {gag.hidden ? "mystery" : gag.layers.join(" + ")}</Paragraph>
                {!!request.restraints?.length && <Paragraph>With: {request.restraints.map(key => RESTRAINT_NAMES[key]).join(", ")}</Paragraph>}
            </Section>
            <ul className="vc-voicebox-list">
                {describeLock(request.level, padlock, durationMs, place).map(line => <li key={line}><Paragraph>{line}</Paragraph></li>)}
            </ul>
        </Modal>
    );
}

export function openLockConfirm(request: NonNullable<Outcome["confirm"]>, place: Place) {
    openModal(modal => <ErrorBoundary><ConfirmLock modal={modal} request={request} place={place} /></ErrorBoundary>);
}

function ConfirmCorner({ modal, ms }: { modal: RenderModalProps; ms: number; }) {
    const confirm = () => {
        const problem = startSelfCorner(ms);
        if (problem) return notify(problem, "critical");
        modal.onClose();
    };

    return (
        <Modal
            {...modal}
            title={`Corner time: ${formatDuration(ms)}?`}
            actions={[
                { text: "Cancel", variant: "secondary", onClick: modal.onClose },
                { text: "Send me to the corner", variant: "critical-primary", onClick: confirm }
            ]}
        >
            <Paragraph>Your chat goes black and you can't send anything, except in places you excluded.</Paragraph>
            <Paragraph>It runs on the clock, even with Discord closed. Only a keyholder{safewordAvailable() ? " or your safeword" : ""} ends it early.</Paragraph>
            {!safewordAvailable() && <Paragraph><b>Your safeword is off.</b></Paragraph>}
        </Modal>
    );
}

export function openCornerConfirm(ms: number) {
    openModal(modal => <ErrorBoundary><ConfirmCorner modal={modal} ms={ms} /></ErrorBoundary>);
}

/** The restraint switches, with the settings for how they behave. */
function Restraints({ state, now, locked }: { state: GagState; now: number; locked: boolean; }) {
    const worn = anythingOn(state, now);
    const [trial, setTrial] = useState<Restraint>("blindfold");
    const [open, setOpen] = useState<Thing | "">("");
    const change = (result: ReturnType<typeof setRestraint>) => {
        if (!result.ok) return notify(result.reason, "critical");
        if (state.collar && loosens(state, result.value)) return notify(COLLAR_HELD, "critical");
        if (keptDark(state, result.value)) return notify(DARK_KEPT, "critical");
        setState(notePut(state, result.value, "self"));
    };

    return (<>
        <UndoSection state={state} now={now} open={open} setOpen={setOpen} />
        <Section title="Restraints">
            <Wardrobe worn={state.restraints} disabled={locked} onToggle={key => change(setRestraint(state, key, !state.restraints[key], Date.now()))}
                onLook={key => setOpen(`piece:${key}`)} />
            {(Object.keys(RESTRAINT_LABELS) as Restraint[]).map(key => (
                <FormSwitch key={key} title={RESTRAINT_LABELS[key]} value={state.restraints[key]} disabled={locked}
                    onChange={value => change(setRestraint(state, key, value, Date.now()))} hideBorder />
            ))}
            {state.restraints.choker && (
                <Pick label="Choker level" disabled={locked} value={String(state.chokerLevel ?? 1)} onChange={v => change(setChoker(state, Number(v), Date.now()))}
                    options={CHOKER_LIMITS.map((limit, i) => [String(i + 1), `Choker level ${i + 1}: ${limit} characters`] as [string, string])} />
            )}
            <FormSwitch title="Layering: what went on first can only come off last" value={!!state.layering} disabled={locked || worn || !!state.collar}
                onChange={layering => setState({ ...state, layering })} hideBorder />
            <FormSwitch title="Predicament: taking one thing off puts another on for ten minutes" value={!!state.predicament} disabled={locked || worn || !!state.collar}
                onChange={predicament => setState({ ...state, predicament })} hideBorder />
            <div className="vc-voicebox-row">
                <Pick label="A piece to try" value={trial} onChange={v => setTrial(v as Restraint)} options={RESTRAINTS.map(key => [key, RESTRAINT_NAMES[key]] as [string, string])} />
                <Button size="small" variant="secondary" onClick={() => setState(tryOn(state, [trial], Date.now()))}>Try for 30 seconds</Button>
            </div>
            <div className="vc-voicebox-row">
                {[5, 15, 30].map(minutes => (
                    <Button key={minutes} size="small" variant="dangerSecondary" disabled={!!cornered(state, now)}
                        onClick={() => openCornerConfirm(minutes * MINUTE)}>Corner: {minutes}m</Button>
                ))}
            </div>
        </Section>
    </>);
}

/** Which gags reach into links and code, and your own gag as a code to pass on. */
function GagExtras({ chosen }: { chosen: string[]; }) {
    const { gagReach } = settings.use(["gagReach", "customSwaps", "customFillers"]);
    const [code, setCode] = useState("");
    const reach = splitList(gagReach ?? "").map(id => id.toLowerCase());
    const say = (result: { ok: boolean; text: string; }) => notify(result.text, result.ok ? "success" : "critical");
    const own = customGag();
    return (
        <Section title="More about gags">
            {chosen.filter(id => id !== MYSTERY).map(id => <FormSwitch key={id} title={`${allGags().find(gag => gag.id === id)?.label ?? id}: garble links and code blocks too`} hideBorder value={reach.includes(id)}
                onChange={on => say(changeSetting("gagReach", (on ? [...reach, id] : reach.filter(other => other !== id)).join(", ") || "off"))} />)}
            <Paragraph>Your own gag (the "custom" one): {own.swaps.length} swaps, {own.fillers.length} sounds.</Paragraph>
            <div className="vc-voicebox-row">
                <Button size="small" variant="secondary" disabled={!own.swaps.length && !own.fillers.length}
                    onClick={() => void copyToClipboard(encodeGag(own)).then(() => notify("Your gag's code is copied.", "success"))}>Copy its code</Button>
                <TextInput value={code} onChange={setCode} placeholder="Paste a gag code from somebody (VG1.…)" />
                <Button size="small" variant="secondary" disabled={!code.trim()} onClick={() => {
                    const found = decodeGag(code);
                    if (!found) return notify("That isn't a gag code, or nothing in it fits.", "critical");
                    const swaps = changeSetting("customSwaps", found.swaps || "off");
                    const fillers = swaps.ok ? changeSetting("customFillers", found.fillers || "off") : swaps;
                    if (!fillers.ok) return say(fillers);
                    setCode("");
                    notify("It is your custom gag now. !gag custom puts it on.", "success");
                }}>Use it</Button>
            </div>
        </Section>
    );
}

/** What in each tab is waiting for you, in words. */
function tabNeeds(state: GagState): Partial<Record<Tab, string>> {
    const { failed, waiting } = openSends(sendList());
    const broken = addonHealth().filter(row => row.on && !row.ok).map(row => row.name);
    const health = [
        failed.length ? `${failed.length} message${failed.length === 1 ? "" : "s"} didn't go out` : "", waiting.length ? `${waiting.length} still trying` : "",
        updateWaiting() ? "a newer version is out" : ""
    ].filter(Boolean).join(", ");
    return {
        ...state.lock?.task && !state.lock.task.done ? { locks: "You have a task to do." } : {},
        ...state.renewal ? { collar: "Your collar's renewal waits for your answer." } : {},
        ...broken.length ? { addons: `Not working: ${broken.join(", ")}.` } : {},
        ...health ? { health: `${health[0].toUpperCase()}${health.slice(1)}.` } : {}
    };
}

function Panel({ modal, channelId }: { modal: RenderModalProps; channelId: string; }) {
    const state = useGagState();
    const now = useClock();
    const place = placeOf(channelId);
    const { keyholders, presets, peerVersions } = settings.use(["keyholders", "presets", "peerVersions"]);
    const locked = !!state.lock;
    const { ration } = effectiveRules(state, state.lock?.rules ?? { ...NO_RULES, ration: settings.store.messageRation }, now);

    const [layers, setLayers] = useState<string[]>([defaultGag(), "", ""]);
    const [intensity, setIntensity] = useState<number>(settings.store.intensity);
    const [scope, setScope] = useState<ScopeKind>("channel");
    const [time, setTime] = useState("");
    const [sample, setSample] = useState("Hello there, I can speak perfectly fine.");
    const [presetName, setPresetName] = useState("");
    const [tab, setTab] = useState<Tab>("home");
    const [typed, setTyped] = useState("");
    const [setting, setSetting] = useState("");
    const needs = tabNeeds(state);
    const ask = (request: NonNullable<Outcome["confirm"]>) => openLockConfirm(request, place);

    const chosen = layers.filter(Boolean);
    const gagOptions: [string, string][] = [...allGags().map(g => [g.id, g.label] as [string, string]), [MYSTERY, "Mystery"]];
    const previewSetup: GagSetup = { layers: chosen.filter(id => id !== MYSTERY), intensity };

    const gagMe = () => {
        const durationMs = time ? parseDuration(time) : null;
        if (time && durationMs === null) return notify(`"${time}" isn't a time. Try 10m or 1h30m.`, "critical");
        const outcome = runCommand(
            { name: "gag", styles: chosen, intensity, durationMs: durationMs ?? undefined, scope: scopeFor(scope, place) },
            { kind: "self" }, place
        );
        notify(outcome.reply, outcome.refused ? "critical" : "success");
    };

    const setPermission = (id: string, permission: keyof Permissions, value: boolean) => {
        saveKeyholders({ ...keyholders, [id]: { ...keyholders[id], [permission]: value } });
    };

    return (
        <Modal {...modal} title="Voicebox" size="md" actions={[{ text: "Close", variant: "secondary", onClick: modal.onClose }]}>
            {/* themes colour whatever is in here */}
            <div className="vc-voicebox-panel">
            <Section title="Status">
                <Paragraph>{describeState(state, place, now)}</Paragraph>
                {!!ration && <Paragraph>Messages left this hour: {Math.max(0, ration - sentLastHour(state, now)) + (state.granted ?? 0)}.</Paragraph>}
                {!!state.orders?.length && (
                    <>
                        <Paragraph>Standing orders: {state.orders.map(order => order.text).join(" / ")}</Paragraph>
                        <Button size="small" variant="secondary" disabled={locked} onClick={() => setState({ ...state, orders: [] })}>Clear orders</Button>
                    </>
                )}
                <Button variant="dangerPrimary" disabled={!safewordAvailable()} onClick={safeword}>
                    {safewordAvailable() ? "Safeword: release everything" : "Safeword is switched off"}
                </Button>
                {!safewordAvailable() && !!state.emergency && isWearing(state, now) && <EmergencyExit />}
            </Section>

            <TextInput value={typed} onChange={setTyped} placeholder="Search everything: tabs, settings, commands, your log" />
            <nav className="vc-voicebox-tabs" aria-label="Voicebox pages">
                {TABS.map(([id, label]) => (
                    <Button key={id} size="small" aria-current={tab === id ? "page" : undefined} variant={tab === id && !typed.trim() ? "primary" : "secondary"} onClick={() => { setTab(id); setTyped(""); setSetting(""); }}>
                        {label}{needs[id] && <span className="vc-voicebox-needs" title={needs[id]}>!</span>}
                    </Button>
                ))}
            </nav>
            {needs[tab] && !typed.trim() && <Paragraph className="vc-voicebox-held-why">{needs[tab]}</Paragraph>}
            {!!typed.trim() && <SearchResults typed={typed} tabs={TABS} state={state} open={(id, key) => { setTab(id as Tab); setSetting(key ?? ""); setTyped(""); }} />}
            <div style={typed.trim() ? { display: "none" } : undefined}>

            {tab === "gag" && <>
            <Section title="Gag">
                {[0, 1, 2].map(i => (
                    <Pick
                        key={i}
                        label={i ? `Gag, layer ${i + 1}` : "Gag"}
                        disabled={locked}
                        value={layers[i]}
                        options={i ? [["", `Layer ${i + 1}: none`], ...gagOptions] : gagOptions}
                        onChange={v => setLayers(layers.map((old, j) => i === j ? v : old))}
                    />
                ))}
                <Pick label="Intensity" disabled={locked} value={String(intensity)} onChange={v => setIntensity(Number(v))}
                    options={Array.from({ length: MAX_INTENSITY }, (_, i) => [String(i + 1), intensityLabel(i + 1)] as [string, string])} />
                <Pick label="Where the gag applies" disabled={locked} value={scope} onChange={v => setScope(v as ScopeKind)}
                    options={[["channel", "This channel"], ["server", "This server"], ["everywhere", "Everywhere"]]} />
                <TextInput value={time} onChange={setTime} placeholder="Time (optional): 10m, 1h30m" disabled={locked} />
                <div className="vc-voicebox-row">
                    <Button disabled={locked} onClick={gagMe}>Gag me</Button>
                    <Button variant="secondary" disabled={locked}
                        onClick={() => notify(runCommand({ name: "ungag", styles: [] }, { kind: "self" }, place).reply)}>
                        Ungag
                    </Button>
                    {(["strict", "helpless"] as const).map(level => (
                        <Button key={level} variant="dangerSecondary" disabled={locked}
                            onClick={() => openLockConfirm({ level, styles: chosen, intensity, durationMs: parseDuration(time) ?? undefined }, place)}>
                            Lock: {level}
                        </Button>
                    ))}
                </div>
            </Section>

            <GagExtras chosen={chosen} />

            <Section title="Preview">
                <TextInput aria-label="Words to try the gag on" value={sample} onChange={setSample} />
                <Paragraph className="vc-voicebox-preview">
                    {previewSetup.layers.length
                        ? garble(sample, { ...previewSetup, custom: customGag(), vocabulary: splitList(settings.store.vocabulary), ...textRestraints(state.restraints) })
                        : "The mystery gag has no preview."}
                </Paragraph>
            </Section>

            </>}
            {tab === "penalties" && <>
                <PenaltySection state={state} />
                <ProfileSection locked={locked} />
            </>}
            {tab === "gag" && <>

            <Restraints state={state} now={now} locked={locked || !!cornered(state, now)} />
            <DialSection state={state} place={place} />

            </>}
            {tab === "collar" && <MyCollarTab state={state} now={now} place={place} />}
            {tab === "toys" && <><DialSection state={state} place={place} /><ToysTab state={state} now={now} /></>}
            {tab === "rules" && <RulesSection locked={locked} />}
            {tab === "phone" && <><PhoneSection locked={locked} /><WebRemoteSection /></>}
            {tab === "home" && <HomeTab state={state} now={now} place={place} open={setTab} />}
            {tab === "side" && <MySideTab state={state} now={now} place={place} />}
            {tab === "addons" && <AddonsTab />}
            {tab === "safety" && <SafetySection state={state} />}
            {tab === "keys" && <>

            <Section title="Keyholders">
                {!Object.keys(keyholders).length && <Paragraph>Nobody. Right-click a user and pick Voicebox to add one.</Paragraph>}
                {Object.entries(keyholders).map(([id, perms]) => (
                    <div key={id}>
                        <div className="vc-voicebox-row">
                            <Paragraph>{UserStore.getUser(id)?.username ?? id}{versionNote(peerVersions?.[id], VERSION) ? ` · ${versionNote(peerVersions?.[id], VERSION)}` : ""}</Paragraph>
                            <Button size="small" variant="secondary" onClick={() => {
                                const { ok, text } = sendWelcome(id);
                                notify(text, ok ? "success" : "critical");
                            }}>Send a welcome card</Button>
                            <Button size="small" variant="secondary" onClick={() => inviteButton(id)}>Invite to sync</Button>
                            <Button size="small" variant="secondary" disabled={locked} onClick={() => {
                                const { [id]: _, ...rest } = keyholders;
                                saveKeyholders(rest);
                            }}>Remove</Button>
                        </div>
                        <Paragraph>{(role => role ? `${ROLES[role].label}: ${ROLES[role].about}.` : "A mix of your own. A role sets them all at once:")(roleOf(perms))}</Paragraph>
                        <div className="vc-voicebox-row">
                            {ROLE_NAMES.map(role => (
                                <Button key={role} size="xs" title={ROLES[role].about} aria-pressed={roleOf(perms) === role} variant={roleOf(perms) === role ? "primary" : "secondary"} disabled={locked}
                                    onClick={() => giveRole(id, role)}>{ROLES[role].label}</Button>
                            ))}
                        </div>
                        <div className="vc-voicebox-row">
                            {(Object.keys(DEFAULT_PERMISSIONS) as (keyof Permissions)[]).map(permission => (
                                <Button key={permission} size="xs" aria-pressed={!!perms[permission]} variant={perms[permission] ? "positive" : "secondary"} disabled={locked}
                                    onClick={() => setPermission(id, permission, !perms[permission])}>
                                    {PERMISSION_LABELS[permission]}: {perms[permission] ? "yes" : "no"}
                                </Button>
                            ))}
                        </div>
                    </div>
                ))}
            </Section>

            <Dashboard />
            </>}
            {tab === "locks" && <>
            {state.lock?.task && (
                <Section title="Your task">
                    <Paragraph>{state.lock.task.text} ({formatDuration(state.lock.task.rewardMs)} off){state.lock.task.done ? ", waiting for approval" : ""}</Paragraph>
                    <Button disabled={state.lock.task.done}
                        onClick={() => notify(runCommand({ name: "done", styles: [] }, { kind: "self" }, place).reply)}>I've done it</Button>
                </Section>
            )}
            <TemplateSection locked={locked} ask={ask} />
            <WheelSection locked={locked} ask={ask} />
            <Section title="Presets">
                <div className="vc-voicebox-row">
                    {Object.keys(presets).map(name => (
                        <Button key={name} variant="secondary" disabled={locked} onClick={() => notify(applyPreset(name, place))}>{name}</Button>
                    ))}
                </div>
                <TextInput value={presetName} onChange={setPresetName} placeholder="Name for what you're wearing now" />
                <Button variant="secondary" disabled={!presetName.trim()} onClick={() => {
                    savePreset(presetName.trim());
                    setPresetName("");
                }}>Save preset</Button>
            </Section>

            </>}
            {tab === "safety" && <BackupSection locked={locked} />}
            {tab === "all" && <AllSettingsTab key={setting} find={setting} />}
            {tab === "usage" && <UsageTab />}
            {tab === "health" && <HealthSection />}
            {tab === "log" && <>
            <Section title="Wear log">
                <Paragraph>
                    Time worn: {formatDuration(state.log.gaggedMs)}. Messages gagged: {state.log.messages}. Penalties: {state.log.penalties}.
                </Paragraph>
                {state.log.history.slice(0, 5).map(h => (
                    <Paragraph key={h.at}>{new Date(h.at).toLocaleString()}: {h.level} {h.padlock} lock, {formatDuration(h.durationMs)}, ended by {h.endedBy}</Paragraph>
                ))}
                {state.log.events.slice(0, 8).map(e => (
                    <Paragraph key={`${e.at}-${e.text}`}>{new Date(e.at).toLocaleString()}: {e.text}</Paragraph>
                ))}
            </Section>
            </>}
            </div>
            </div>
        </Modal>
    );
}

export function openPanel(channelId = SelectedChannelStore.getChannelId()) {
    openModal(modal => <ErrorBoundary><Panel modal={modal} channelId={channelId} /></ErrorBoundary>);
}
