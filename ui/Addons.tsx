/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// "Addons" in the panel: each outside service with its own switch and status, your test results, your own list of
// APIs, what keyholders may ask for, and what was called. Keys are typed here and nowhere else, and only their last
// four characters are ever shown back.

import { Button } from "@components/Button";
import { FormSwitch } from "@components/FormSwitch";
import { Paragraph } from "@components/Paragraph";
import { TextInput, useEffect, useState } from "@webpack/common";

import { addonChanged, addonHealth, addonLine, diagnoseAddon, forgetAddon, guardLine, haAccessNow, haIsAdmin, recentCalls, tailscaleLine } from "../addons";
import { API_NOTE_LIMIT, CONNECTOR_IDS, ConnectorId, dropApiNote, enabledIntents, INTENT_KEYS, INTENT_LABELS, maskSecret, putApiNote, readApiNotes } from "../core/addons";
import { NTFY_SERVER, ntfyTopicOk } from "../core/connectors";
import { PATTERN_NAMES } from "../core/patterns";
import { BDSMTEST_HOME, BDSMTEST_NAME, bdsmtestLink, dropTest, makeTest, profileCard, putTest, readTests, TestResult } from "../core/profile";
import { notify } from "../engine";
import { saveApiNotes, saveProfileTests, settings } from "../settings";
import { dropPicture, Pictures } from "../testPictures";
import { playPattern } from "../toyDevice";
import { NumberBox, Section, useClock } from "./controls";
import { PicturePicker, useTestPictures } from "./Pictures";

type Vault = "addonTelegramToken" | "addonTelegramChat" | "addonWebhookUrl" | "addonMqttUrl" | "addonMqttUser" | "addonMqttPassword" | "addonMqttTopic" | "addonNtfyServer" | "addonNtfyTopic" | "addonNtfyStatusTopic" | "addonEmlaUser" | "addonEmlaKey" | "addonChasterToken" | "addonHaUrl" | "addonHaToken" | "addonHaEntities" | "addonHaScenes" | "addonHaNotify" | "addonOpenShockToken" | "addonOpenShockShocker";

/** A key, an address or a topic: typed here, saved with its button, and shown back only by its last four characters. */
function VaultField({ label, name, id, secret = true, placeholder }: { label: string; name: Vault; id: ConnectorId; secret?: boolean; placeholder?: string; }) {
    const saved = settings.use([name])[name] as string;
    const [draft, setDraft] = useState("");
    return (
        <div className="vc-voicebox-row">
            <Paragraph>{label}: {secret ? maskSecret(saved) : saved || "not set"}</Paragraph>
            <TextInput type={secret ? "password" : "text"} value={draft} onChange={setDraft} placeholder={placeholder ?? "Type it here, then Save"} />
            <Button size="small" variant="secondary" disabled={!draft.trim()} onClick={() => {
                settings.store[name] = draft.trim();
                setDraft("");
                addonChanged(id);
            }}>Save</Button>
        </div>
    );
}

/** The switch, the status, a dry run and a way to forget everything about one service. */
/** Beside the Home Assistant test, for a Tailscale address: whether Tailscale is connected on this PC. */
function TailscaleStatus() {
    const { addonHaUrl } = settings.use(["addonHaUrl"]);
    const [line, setLine] = useState<string | undefined>(undefined);
    const tick = useClock(true, 5000);
    useEffect(() => void tailscaleLine().then(setLine), [addonHaUrl, tick]);
    return line ? <Paragraph>{line}</Paragraph> : null;
}

function Controls({ id, title, enabled, set, children }: { id: ConnectorId; title: string; enabled: boolean; set(on: boolean): void; children?: any; }) {
    useClock(true, 2000);
    const [said, setSaid] = useState("");
    const [steps, setSteps] = useState<string[]>([]);
    return (
        <Section title={title}>
            <FormSwitch title={`Use ${title}`} hideBorder value={enabled} onChange={set} />
            {children}
            <Paragraph>{said || addonLine(id)}</Paragraph>
            <Paragraph>{guardLine(id)}</Paragraph>
            {steps.map(step => <Paragraph key={step}>{step}</Paragraph>)}
            {id === "homeassistant" && <TailscaleStatus />}
            <div className="vc-voicebox-row">
                <Button size="small" variant="secondary" onClick={async () => {
                    setSteps(["Checking…"]);
                    setSteps(await diagnoseAddon(id));
                }}>Test it now</Button>
                <Button size="small" variant="dangerSecondary" onClick={() => { forgetAddon(id); setSaid("Forgotten: its keys and addresses are gone."); }}>Forget its keys</Button>
            </div>
        </Section>
    );
}

function Ntfy() {
    const { addonNtfy, addonNtfyTopic, addonNtfyStatus, addonNtfyStatusTopic, addonNtfyTasker, addonNtfyWidget } = settings.use(["addonNtfy", "addonNtfyTopic", "addonNtfyStatus", "addonNtfyStatusTopic", "addonNtfyTasker", "addonNtfyWidget"]);
    return (
        <Controls id="ntfy" title="ntfy push" enabled={addonNtfy} set={on => { settings.store.addonNtfy = on; }}>
            <Paragraph>
                Your alerts reach your phone through the free ntfy app, on the same quiet hours and the same limits as your second account.
                Pick a topic nobody could guess (at least 8 letters, digits, - or _), and subscribe to it in the app. Anyone who knows it can read it.
            </Paragraph>
            <VaultField label="Topic" name="addonNtfyTopic" id="ntfy" />
            {!!addonNtfyTopic && !ntfyTopicOk(addonNtfyTopic) && <Paragraph>That topic is too short or has characters ntfy doesn't allow.</Paragraph>}
            <VaultField label={`Server (empty keeps ${NTFY_SERVER})`} name="addonNtfyServer" id="ntfy" secret={false} placeholder={NTFY_SERVER} />
            <FormSwitch title="Tag pushes by kind, for Android Tasker" hideBorder value={addonNtfyTasker} onChange={on => { settings.store.addonNtfyTasker = on; }} />
            <FormSwitch title="Send my status line to a second topic, for a phone widget" hideBorder value={addonNtfyStatus} onChange={on => { settings.store.addonNtfyStatus = on; }} />
            {addonNtfyStatus && <>
                <Paragraph>One quiet line (lock, gear and times, never your words) goes there when something changes, and every half hour while a timer runs. Use a topic of its own.</Paragraph>
                <VaultField label="Status topic" name="addonNtfyStatusTopic" id="ntfy" />
                <FormSwitch title="Add my level, theme and walking streak to that line" hideBorder value={addonNtfyWidget} onChange={on => { settings.store.addonNtfyWidget = on; }} />
                {!!addonNtfyStatusTopic && !ntfyTopicOk(addonNtfyStatusTopic) && <Paragraph>That topic is too short or has characters ntfy doesn't allow.</Paragraph>}
            </>}
        </Controls>
    );
}

function Telegram() {
    const { addonTelegram } = settings.use(["addonTelegram"]);
    return (
        <Controls id="telegram" title="Telegram" enabled={addonTelegram} set={on => { settings.store.addonTelegram = on; }}>
            <Paragraph>
                Your alerts, from a bot of your own. In Telegram, ask @BotFather for a new bot and copy its token here; then write anything to your bot once,
                or it can't write to you. Your chat id is a number: @userinfobot tells you yours. Messages pass through Telegram's servers.
            </Paragraph>
            <VaultField label="Bot token" name="addonTelegramToken" id="telegram" />
            <VaultField label="Chat id" name="addonTelegramChat" id="telegram" />
        </Controls>
    );
}

function Webhook() {
    const { addonWebhook } = settings.use(["addonWebhook"]);
    return (
        <Controls id="webhook" title="Webhook" enabled={addonWebhook} set={on => { settings.store.addonWebhook = on; }}>
            <Paragraph>
                Your alerts as a small JSON message (from, kind, title, text, at) to an address of your own. It has to be https, or on your own network.
                Whoever runs that address can read them.
            </Paragraph>
            <VaultField label="Address" name="addonWebhookUrl" id="webhook" placeholder="https://my.server/voicebox" />
        </Controls>
    );
}

function Mqtt() {
    const { addonMqtt } = settings.use(["addonMqtt"]);
    return (
        <Controls id="mqtt" title="MQTT" enabled={addonMqtt} set={on => { settings.store.addonMqtt = on; }}>
            <Paragraph>
                For a smart home. Your status (gagged, locked, collared, how much gear, strikes, minutes left) is published when it changes, and the kind of each alert:
                never a word anybody wrote, nor who. It only publishes; nothing a broker sends does anything here.
            </Paragraph>
            <VaultField label="Broker" name="addonMqttUrl" id="mqtt" secret={false} placeholder="mqtt://homeassistant.local:1883 or mqtts://my.broker" />
            <VaultField label="Name (if it needs one)" name="addonMqttUser" id="mqtt" secret={false} />
            <VaultField label="Password (if it needs one)" name="addonMqttPassword" id="mqtt" />
            <VaultField label="Topic everything goes under" name="addonMqttTopic" id="mqtt" secret={false} placeholder="voicebox" />
        </Controls>
    );
}

/** Tests every add-on that is on, one after the other, and says where each stops. */
function TestAll() {
    const [lines, setLines] = useState<string[]>([]);
    return (<>
        <Button size="small" variant="secondary" onClick={async () => {
            const said: string[] = [];
            const on = addonHealth().map((row, i) => [row, CONNECTOR_IDS[i]] as const).filter(([row]) => row.on);
            if (!on.length) return setLines(["No add-on is switched on."]);
            for (const [row, id] of on) {
                setLines([...said, `${row.name}: checking…`]);
                said.push(`${row.name}: ${(await diagnoseAddon(id)).at(-1)}`);
            }
            setLines(said);
        }}>Test all that are on</Button>
        {lines.map(line => <Paragraph key={line}>{line}</Paragraph>)}
    </>);
}

function Emla() {
    const { addonEmla } = settings.use(["addonEmla"]);
    return (
        <Controls id="emlalock" title="EmlaLock" enabled={addonEmla} set={on => { settings.store.addonEmla = on; }}>
            <Paragraph>Shows your session's state. Read only: nothing here changes it. From EmlaLock's settings, API tab.</Paragraph>
            <VaultField label="User id" name="addonEmlaUser" id="emlalock" secret={false} />
            <VaultField label="API key" name="addonEmlaKey" id="emlalock" />
        </Controls>
    );
}

function Chaster() {
    const s = settings.use(["addonChaster", "addonChasterGag", "addonChasterGagLevel", "addonChasterFeed", "addonChasterTime", "addonChasterStrikeMinutes", "addonChasterMaxMinutes", "addonChasterDayMinutes"]);
    return (
        <Controls id="chaster" title="Chaster" enabled={s.addonChaster} set={on => { settings.store.addonChaster = on; }}>
            <Paragraph>
                With your own developer token (from your Chaster application page) the plugin reads your lock once a minute. The token acts as your account:
                keep it here only. Chaster's API is in beta and may change.
            </Paragraph>
            <VaultField label="Developer token" name="addonChasterToken" id="chaster" />
            <FormSwitch title="A gag follows my lock, two levels tighter while it is frozen" hideBorder value={s.addonChasterGag} onChange={v => { settings.store.addonChasterGag = v; }} />
            <Paragraph>The gag's level while my lock runs:</Paragraph>
            <NumberBox label="The gag's level while my Chaster lock runs" value={s.addonChasterGagLevel} min={1} onChange={v => { settings.store.addonChasterGagLevel = v; }} />
            <FormSwitch title="Tell me what happens on my lock" hideBorder value={s.addonChasterFeed} onChange={v => { settings.store.addonChasterFeed = v; }} />
            <FormSwitch title="Every strike adds time to my real lock" hideBorder value={s.addonChasterTime} onChange={v => { settings.store.addonChasterTime = v; }} />
            <Paragraph>Minutes one strike adds:</Paragraph>
            <NumberBox label="Minutes a strike adds to my Chaster lock" value={s.addonChasterStrikeMinutes} min={1} onChange={v => { settings.store.addonChasterStrikeMinutes = v; }} />
            <Paragraph>The most that is ever added at once, in minutes (0 = nothing):</Paragraph>
            <NumberBox label="Most minutes added to my Chaster lock at once" value={s.addonChasterMaxMinutes} onChange={v => { settings.store.addonChasterMaxMinutes = v; }} />
            <Paragraph>The most added in a day, in minutes (0 = nothing):</Paragraph>
            <NumberBox label="Most minutes added to my Chaster lock in a day" value={s.addonChasterDayMinutes} onChange={v => { settings.store.addonChasterDayMinutes = v; }} />
            <Paragraph>This is the one thing here that changes something real. Time is only ever added, never taken off, and only inside these limits.</Paragraph>
        </Controls>
    );
}

function HomeAssistant() {
    const s = settings.use(["addonHa", "addonHaLights", "addonHaLightsOff", "addonHaRemind", "addonHaEntities", "addonHaNotify"]);
    useClock(true, 2000);
    const admin = haIsAdmin();
    return (
        <Controls id="homeassistant" title="Home Assistant" enabled={s.addonHa} set={on => { settings.store.addonHa = on; }}>
            <Paragraph>
                Needs a long-lived access token from an administrator account of your Home Assistant. Anything else is left off: the lights and reminders
                below only show once the token is confirmed as an admin's. Only lights you name, and notify services, are ever called.
            </Paragraph>
            <VaultField label="Address (like http://homeassistant.local:8123)" name="addonHaUrl" id="homeassistant" secret={false} />
            <VaultField label="Long-lived access token" name="addonHaToken" id="homeassistant" />
            {!admin && <Paragraph>{haAccessNow() === "not-admin" ? "This token isn't an admin's, so nothing below is available." : "Press Test it now to check the token."}</Paragraph>}
            {admin && <>
                <VaultField label="Status lights (like light.desk, light.shelf)" name="addonHaEntities" id="homeassistant" secret={false} />
                <FormSwitch title="My lights show how I'm held (red locked, purple collared, orange bound, yellow gagged)" hideBorder value={s.addonHaLights} onChange={v => { settings.store.addonHaLights = v; }} />
                <FormSwitch title="...and go off when I'm free" hideBorder value={s.addonHaLightsOff} onChange={v => { settings.store.addonHaLightsOff = v; }} />
                <VaultField label="Scenes for how I'm held (like collared=scene.pink_room, locked=scene.red_room, free=scene.normal)" name="addonHaScenes" id="homeassistant" secret={false} />
                <VaultField label="Notify service for my phone (like notify.mobile_app_phone)" name="addonHaNotify" id="homeassistant" secret={false} />
                <FormSwitch title="Tell my phone when a dare comes" hideBorder value={s.addonHaRemind} onChange={v => { settings.store.addonHaRemind = v; }} />
            </>}
        </Controls>
    );
}

// ---- profile: test results ----

function TestCard({ test, remove, pictures, take }: { test: TestResult; remove(): void; pictures: Pictures; take(next: Promise<Pictures>): void; }) {
    return (
        <>
            <div className="vc-voicebox-row">
                <Paragraph>{profileCard([{ ...test, link: undefined }])}</Paragraph>
                {test.link && <Paragraph><a href={test.link} target="_blank" rel="noreferrer noopener">{test.link}</a></Paragraph>}
                <Button size="small" variant="secondary" onClick={remove}>Remove</Button>
            </div>
            <PicturePicker name={test.name} pictures={pictures} take={take} />
        </>
    );
}

function OpenShock() {
    const s = settings.use(["addonOpenShock", "addonOpenShockShock", "addonOpenShockIntensity", "addonOpenShockSeconds", "addonOpenShockCooldown"]);
    return (
        <Controls id="openshock" title="OpenShock" enabled={s.addonOpenShock} set={on => { settings.store.addonOpenShock = on; }}>
            <Paragraph>
                For your own OpenShock device. Your token (from your OpenShock account's API tokens) and your device's id stay here; a keyholder can only send vibrate, sound or shock
                and only when you allowed that under "What keyholders may ask for" and they hold the Toys permission. They never choose the strength or the time: yours are used.
                This was only tested against a stand-in, not a real account: try "Test it now" first, then a vibrate on yourself.
            </Paragraph>
            <VaultField label="Token" name="addonOpenShockToken" id="openshock" />
            <VaultField label="Device id" name="addonOpenShockShocker" id="openshock" secret={false} placeholder="The device's id, a long code with dashes" />
            <Paragraph>The strongest action ever sent, in percent (1-100):</Paragraph>
            <NumberBox label="Strongest OpenShock action, in percent" value={s.addonOpenShockIntensity} min={1} onChange={v => { settings.store.addonOpenShockIntensity = Math.min(100, v); }} />
            <Paragraph>How long one action lasts, in seconds:</Paragraph>
            <NumberBox label="Seconds one OpenShock action lasts" value={s.addonOpenShockSeconds} min={1} onChange={v => { settings.store.addonOpenShockSeconds = v; }} />
            <Paragraph>The rest between two actions, in seconds (at least 5):</Paragraph>
            <NumberBox label="Seconds of rest between OpenShock actions" value={s.addonOpenShockCooldown} min={5} onChange={v => { settings.store.addonOpenShockCooldown = v; }} />
            <FormSwitch title="Also allow the shock action (off unless I switch it on)" hideBorder value={s.addonOpenShockShock} onChange={v => { settings.store.addonOpenShockShock = v; }} />
        </Controls>
    );
}

function Intiface() {
    const s = settings.use(["toyDevice", "toyDeviceUrl", "toyDeviceStrength", "toyDeviceMinutes"]);
    return (
        <Section title="Intiface (a real toy device)">
            <Paragraph>Beta: let toys move a real device through Intiface Central, running on this computer. It never runs stronger than your cap or longer than your rest rule.</Paragraph>
            <FormSwitch title="Let toys move my device" hideBorder value={s.toyDevice} onChange={v => { settings.store.toyDevice = v; }} />
            <Paragraph>Intiface server address (this computer only):</Paragraph>
            <TextInput value={s.toyDeviceUrl} onChange={v => { settings.store.toyDeviceUrl = v; }} placeholder="ws://127.0.0.1:12345" />
            <Paragraph>The strongest the device ever runs, in percent (5-100):</Paragraph>
            <NumberBox label="The strongest my device ever runs, in percent" value={s.toyDeviceStrength} min={5} onChange={v => { settings.store.toyDeviceStrength = Math.min(100, v); }} />
            <Paragraph>The longest it runs without a rest, in minutes:</Paragraph>
            <NumberBox label="The longest my device runs without a rest, in minutes" value={s.toyDeviceMinutes} min={1} onChange={v => { settings.store.toyDeviceMinutes = v; }} />
        </Section>
    );
}

function Profile() {
    const { profileTests } = settings.use(["profileTests"]);
    const tests = readTests(profileTests);
    const [pictures, take] = useTestPictures();
    const [name, setName] = useState("");
    const [link, setLink] = useState("");
    const [taken, setTaken] = useState("");
    const [pasted, setPasted] = useState("");
    const [bdsmLink, setBdsmLink] = useState("");
    const [bdsmTaken, setBdsmTaken] = useState("");
    const [bdsmPasted, setBdsmPasted] = useState("");

    const save = (made: ReturnType<typeof makeTest>, done: () => void) => {
        if (!made.ok) return notify(made.reason, "critical");
        const put = putTest(tests, made.test);
        if (put.full) return notify("There's room for 8 tests: remove one first.", "critical");
        saveProfileTests(put.list);
        done();
        notify(`${made.test.name} saved.`, "success");
    };

    return (
        <>
            <Section title="BDSM test (bdsmtest.org)">
                <Paragraph>
                    Take the test on <a href={BDSMTEST_HOME} target="_blank" rel="noreferrer noopener">bdsmtest.org</a>, then paste its result link and the scores here.
                    Nothing is fetched from the site: the link is only shown and opened in your browser, and the card stays on this computer.
                    You can add a picture of your result to a saved test (a screenshot, or the one the site saves for you); it is only shown here.
                </Paragraph>
                <TextInput value={bdsmLink} onChange={setBdsmLink} placeholder="https://bdsmtest.org/r/… (your result link)" />
                <TextInput value={bdsmTaken} onChange={setBdsmTaken} placeholder="Date taken, like 2026-12-02 (optional)" />
                <textarea className="vc-voicebox-paste" style={{ width: "100%" }} rows={5} value={bdsmPasted} onChange={e => setBdsmPasted(e.currentTarget.value)}
                    placeholder={"Paste the scores, one to a line:\n96% Experimentalist\n80% Rigger"} />
                <Button size="small" variant="primary" onClick={() => {
                    if (bdsmLink.trim() && !bdsmtestLink(bdsmLink)) return notify("That isn't a bdsmtest.org result link. It looks like https://bdsmtest.org/r/abc123.", "critical");
                    save(makeTest(BDSMTEST_NAME, bdsmPasted, bdsmtestLink(bdsmLink) ?? "", bdsmTaken), () => { setBdsmLink(""); setBdsmTaken(""); setBdsmPasted(""); });
                }}>Save my BDSM test</Button>
            </Section>

            <Section title="My profile card">
                {tests.length ? tests.map(test => <TestCard key={test.name} test={test} pictures={pictures} take={take} remove={() => {
                    saveProfileTests(dropTest(tests, test.name));
                    take(dropPicture(test.name));
                }} />) : <Paragraph>No test results saved yet.</Paragraph>}
                <Paragraph>Another test, or the same one again under a different name:</Paragraph>
                <TextInput value={name} onChange={setName} placeholder="Name of the test" />
                <TextInput value={link} onChange={setLink} placeholder="Link to the result (https://…, optional)" />
                <TextInput value={taken} onChange={setTaken} placeholder="Date taken, like 2026-12-02 (optional)" />
                <textarea className="vc-voicebox-paste" style={{ width: "100%" }} rows={4} value={pasted} onChange={e => setPasted(e.currentTarget.value)} placeholder="Scores, one to a line (optional)" />
                <Button size="small" variant="secondary" onClick={() => save(makeTest(name, pasted, link, taken), () => { setName(""); setLink(""); setTaken(""); setPasted(""); })}>Save this test</Button>
            </Section>
        </>
    );
}

// ---- your own list of APIs ----

function ApiNotes() {
    const { addonApis } = settings.use(["addonApis"]);
    const notes = readApiNotes(addonApis);
    const [name, setName] = useState("");
    const [link, setLink] = useState("");
    const [about, setAbout] = useState("");
    return (
        <Section title="APIs I'd like">
            <Paragraph>A list for planning only: nothing here is ever called. Note a service, its link and what you'd want it for ({API_NOTE_LIMIT} at most).</Paragraph>
            {notes.map(note => (
                <div key={note.name} className="vc-voicebox-row">
                    <Paragraph>{note.name}{note.about ? `: ${note.about}` : ""}</Paragraph>
                    {note.link && <Paragraph><a href={note.link} target="_blank" rel="noreferrer noopener">{note.link}</a></Paragraph>}
                    <Button size="small" variant="secondary" onClick={() => saveApiNotes(dropApiNote(notes, note.name))}>Remove</Button>
                </div>
            ))}
            <TextInput value={name} onChange={setName} placeholder="Name of the service" />
            <TextInput value={link} onChange={setLink} placeholder="Link (https://…, optional)" />
            <TextInput value={about} onChange={setAbout} placeholder="What I'd want it for (optional)" />
            <Button size="small" variant="secondary" onClick={() => {
                const made = putApiNote(notes, name, link, about);
                if (made.reason) return notify(made.reason, "critical");
                saveApiNotes(made.list);
                setName("");
                setLink("");
                setAbout("");
            }}>Add to my list</Button>
        </Section>
    );
}

// ---- what keyholders may ask for, and what the device plays ----

function Intents() {
    const { addonIntents, addonPatterns } = settings.use(["addonIntents", "addonPatterns"]);
    const allowed = enabledIntents(addonIntents);
    const toggle = (key: string, on: boolean) => {
        settings.store.addonIntents = INTENT_KEYS.filter(k => k === key ? on : allowed.includes(k)).join(", ");
    };
    const [said, setSaid] = useState("");
    return (
        <Section title="What keyholders may ask for">
            <Paragraph>
                A keyholder sends !addon with one of these names, and only if you switched it on here and they hold the permission (Toys for the device, Adjust for the rest).
                Nothing they type is ever repeated back. All off by default.
            </Paragraph>
            {INTENT_KEYS.map(key => <FormSwitch key={key} title={`May ${INTENT_LABELS[key]}`} hideBorder value={allowed.includes(key)} onChange={on => toggle(key, on)} />)}
            <Paragraph>What my device plays when something happens, like dare=pulse, rude=tick (events: lock, toy, dice, dare, rude, other; patterns: {PATTERN_NAMES.join(", ")}):</Paragraph>
            <TextInput value={addonPatterns} onChange={v => { settings.store.addonPatterns = v; }} placeholder="dare=pulse, rude=tick" />
            <div className="vc-voicebox-row">
                {PATTERN_NAMES.map(pattern => (
                    <Button key={pattern} size="small" variant="secondary" onClick={() => {
                        const why = playPattern(pattern);
                        setSaid(why || `Playing ${pattern}.`);
                    }}>Try {pattern}</Button>
                ))}
            </div>
            {!!said && <Paragraph>{said}</Paragraph>}
            <Paragraph>Patterns are never stronger than your device's own cap, last at most ten seconds, and come at most six in ten minutes. Your stop and your safeword end one at once.</Paragraph>
        </Section>
    );
}

function Calls() {
    const now = useClock(true, 3000);
    const lines = recentCalls(now);
    return (
        <Section title="What was called">
            <Paragraph>Each call an addon made: when, which service, the host and path, and what came back. Never a key, an address's query or anything said.</Paragraph>
            {lines.length ? lines.slice(0, 15).map((line, i) => <Paragraph key={i}>{line}</Paragraph>) : <Paragraph>Nothing yet this session.</Paragraph>}
        </Section>
    );
}

export function AddonsTab() {
    return (
        <>
            <Section title="Addons">
                <Paragraph>
                    Addons reach outside services you choose. All are off until you switch them on, each has its own switch and keys, nothing is sent anywhere else,
                    and if one fails the rest of the plugin carries on. Keys stay on this computer and are never shown whole.
                </Paragraph>
                <TestAll />
            </Section>
            <Ntfy />
            <Telegram />
            <Webhook />
            <Mqtt />
            <Chaster />
            <Emla />
            <HomeAssistant />
            <Intiface />
            <OpenShock />
            <Profile />
            <Intents />
            <ApiNotes />
            <Calls />
        </>
    );
}
