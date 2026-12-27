/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Every setting you can change, in one place: search by name or by what it says, star the ones you use, and keep a whole
// set of settings under a name. A change here goes through the same checks as a command would.

import { Button } from "@components/Button";
import { Paragraph } from "@components/Paragraph";
import { copyToClipboard } from "@utils/clipboard";
import { showToast, TextInput, useState } from "@webpack/common";

import { PRESETS } from "../core/bundles";
import { exampleOf } from "../core/intro";
import { OWN_SETTINGS, SettingGroup, settingsView, SettingValue, toggleStar } from "../core/ownSettings";
import { qrImage } from "../core/qr";
import { applyBundle, changeSetting, deleteBundleNamed, importSetup, mayChange, saveBundleAs, shareSetup, whyHeld } from "../owner";
import { settings } from "../settings";
import { Info, Section } from "./controls";

const describe = (key: string): string => (settings.def as Record<string, { description?: string; }>)[key]?.description ?? "";

const GROUP_TITLES: Record<SettingGroup, string> = {
    gags: "Gags", lock: "Locks and collars", rules: "Rules", penalties: "Penalties", surprises: "Surprises",
    phone: "Phone, alerts and addons", looks: "Looks and sounds", toys: "Toys"
};

/** how a value reads on a button or in a box */
const written = (value: unknown): string => typeof value === "boolean" ? (value ? "on" : "off") : String(value ?? "");

function Row({ name, starred, onChange }: { name: string; starred: boolean; onChange(): void; }) {
    const spec = OWN_SETTINGS[name];
    const current = (settings.store as unknown as Record<string, SettingValue>)[name];
    const [draft, setDraft] = useState(written(current));
    const held = whyHeld(name);
    const apply = (raw: string) => {
        const result = changeSetting(name, raw);
        showToast({ text: `Voicebox: ${result.text}`, variant: result.ok ? "success" : "critical" });
        onChange();
    };
    return (
        <div>
            <Paragraph><b>{name}</b> <Info text={exampleOf(name)} />: {describe(name)}</Paragraph>
            {held && <Paragraph className="vc-voicebox-held-why">🔒 {held}</Paragraph>}
            <div className="vc-voicebox-row">
                <Button size="xs" aria-label={`Star ${name}`} aria-pressed={starred} variant={starred ? "positive" : "secondary"} onClick={() => {
                    settings.store.starredSettings = toggleStar(settings.store.starredSettings ?? [], name);
                    onChange();
                }}>{starred ? "★" : "☆"}</Button>
                {spec.kind === "switch" && (
                    <Button size="xs" aria-label={`${name}: ${current ? "on" : "off"}`} aria-pressed={!!current} variant={current ? "positive" : "secondary"} disabled={!mayChange(name, !current)} onClick={() => apply(current ? "off" : "on")}>{current ? "On" : "Off"}</Button>
                )}
                {spec.kind === "choice" && spec.options.map(option => (
                    <Button key={option} size="xs" aria-pressed={current === option} variant={current === option ? "positive" : "secondary"} disabled={current !== option && !mayChange(name, option)} onClick={() => apply(option)}>{option}</Button>
                ))}
                {(spec.kind === "number" || spec.kind === "words") && <>
                    <TextInput aria-label={name} value={draft} onChange={setDraft} />
                    <Button size="xs" variant="secondary" onClick={() => apply(draft === "" && spec.kind === "words" ? "off" : draft)}>Set</Button>
                </>}
            </div>
        </div>
    );
}

/** A code as a picture, for a friend with a phone, or why there is none. */
function CodePicture({ code }: { code: string; }) {
    const picture = qrImage(code);
    return picture ? <img className="vc-voicebox-qr" src={picture} alt="The setup code as a QR picture" />
        : <Paragraph>That setup is too long for a picture that can be scanned. The copied code still works.</Paragraph>;
}

export function AllSettingsTab({ find = "" }: { find?: string; }) {
    const { starredSettings, modes } = settings.use(["starredSettings", "modes"]);
    const [search, setSearch] = useState(find);
    const [shown, setShown] = useState("");
    const [name, setName] = useState("");
    const [code, setCode] = useState("");
    const [, redraw] = useState(0);
    /** groups start folded away: all of them at once is hundreds of controls */
    const [open, setOpen] = useState<readonly string[]>([]);
    const stars = starredSettings ?? [];
    const view = settingsView(search, stars, describe);
    const again = () => redraw(n => n + 1);
    const say = (text: string) => showToast({ text: `Voicebox: ${text}`, variant: "default" });

    return (<>
        <Section title="Setups">
            <Paragraph>A setup is every setting as it is now, kept under a name. Putting one back changes setting by setting, and leaves alone what your lock or collar holds.</Paragraph>
            {Object.keys(modes ?? {}).map(saved => (
                <div className="vc-voicebox-row" key={saved}>
                    <Paragraph>{saved}</Paragraph>
                    <Button size="small" onClick={() => {
                        const result = applyBundle(saved);
                        say(result ? `${saved}: ${result.changed} changed${result.held ? `, ${result.held} held back` : ""}.` : "That setup is gone.");
                        again();
                    }}>Put back</Button>
                    <Button size="small" variant="secondary" onClick={() => {
                        const shared = shareSetup(saved);
                        if (shared) void copyToClipboard(shared).then(() => say(`Code for ${saved} copied. Chats, servers and addresses are left out.`));
                    }}>Copy code</Button>
                    <Button size="small" variant="secondary" onClick={() => setShown(shown === saved ? "" : saved)}>{shown === saved ? "Hide picture" : "QR picture"}</Button>
                    <Button size="small" variant="dangerSecondary" onClick={() => say(deleteBundleNamed(saved))}>Delete</Button>
                    {shown === saved && <CodePicture code={shareSetup(saved) ?? ""} />}
                </div>
            ))}
            {Object.entries(PRESETS).map(([key, preset]) => (
                <div className="vc-voicebox-row" key={key}>
                    <Paragraph><b>{preset.label}</b> (starting point): {preset.about}</Paragraph>
                    <Button size="small" onClick={() => {
                        const result = applyBundle(key);
                        say(result ? `${preset.label}: ${result.changed} changed${result.held ? `, ${result.held} held back` : ""}.` : "That starting point is gone.");
                        again();
                    }}>Put on</Button>
                </div>
            ))}
            <div className="vc-voicebox-row">
                <TextInput value={code} placeholder="Paste a setup code from somebody" onChange={setCode} />
                <Button size="small" variant="secondary" onClick={() => {
                    const result = importSetup(code);
                    say(result.text);
                    if (result.ok) setCode("");
                    again();
                }}>Keep this setup</Button>
            </div>
            <div className="vc-voicebox-row">
                <TextInput value={name} placeholder="a name" onChange={setName} />
                <Button size="small" variant="secondary" onClick={() => say(saveBundleAs(name.trim()))}>Keep my settings as this</Button>
            </div>
        </Section>
        <Section title="Settings">
            <TextInput value={search} placeholder="Search by name or by what it says" onChange={setSearch} />
            {!view.starred.length && !view.groups.length && <Paragraph>Nothing matches.</Paragraph>}
            {!!view.starred.length && <Paragraph><b>Starred</b></Paragraph>}
            {view.starred.map(key => <Row key={key} name={key} starred onChange={again} />)}
            {view.groups.map(({ group, keys }) => {
                // a search shows what it found, wherever that is
                const shown = !!search.trim() || open.includes(group);
                return (
                    <div key={group}>
                        <Button size="small" variant="secondary" aria-expanded={shown} disabled={!!search.trim()}
                            onClick={() => setOpen(shown ? open.filter(each => each !== group) : [...open, group])}>
                            {shown ? "▾" : "▸"} {GROUP_TITLES[group]} ({keys.length})
                        </Button>
                        {shown && keys.map(key => <Row key={key} name={key} starred={false} onChange={again} />)}
                    </div>
                );
            })}
        </Section>
    </>);
}
