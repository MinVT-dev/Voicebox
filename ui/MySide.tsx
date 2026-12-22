/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// "My side" in the panel: what is coming, your private notes, names for your keyholders, your bundles of settings,
// and how each card will look in Discord. All of it stays on this computer and is shown only here.

import { Button } from "@components/Button";
import { Paragraph } from "@components/Paragraph";
import { TextInput, UserStore, useState } from "@webpack/common";

import { BUNDLE_LIMIT, snapshot } from "../core/bundles";
import { ownHelp, profileSummary, rulesCard, statusCard, todayCard } from "../core/help";
import { readTests } from "../core/profile";
import { addNote, calendarCard, cleanNickname, dropNote, upcoming, weeklyCard } from "../core/stats";
import { GagState, Place } from "../core/types";
import { cardLooks, notify } from "../engine";
import { applyBundle } from "../owner";
import { saveModes, saveNicknames, settings } from "../settings";
import { setState } from "../state";
import { pictureOf } from "../testPictures";
import { Section } from "./controls";
import { Hotkeys } from "./Hotkeys";
import { TestPicture, useTestPictures } from "./Pictures";
import { Preview } from "./Preview";

const named = (id: string) => UserStore.getUser(id)?.username ?? id;
const CARDS = ["Status", "Rules", "Today", "My week", "Calendar", "Profile", "Help"] as const;

function Calendar({ state, now }: { state: GagState; now: number; }) {
    return (
        <Section title="Next seven days">
            <Preview text={calendarCard(upcoming(state, now), now)} now={now} />
        </Section>
    );
}

function Notes({ state }: { state: GagState; }) {
    const [draft, setDraft] = useState("");
    const notes = state.notes ?? [];
    return (
        <Section title="Private notes">
            <Paragraph>Only for you: they are never sent, and no keyholder can read them.</Paragraph>
            {notes.map(note => (
                <div key={note.at} className="vc-voicebox-row">
                    <Paragraph>{new Date(note.at).toLocaleDateString()} · {note.text}</Paragraph>
                    <Button size="small" variant="dangerSecondary" onClick={() => setState(dropNote(state, note.at))}>Remove</Button>
                </div>
            ))}
            <div className="vc-voicebox-row">
                <TextInput value={draft} onChange={setDraft} placeholder="A thought, a limit, how today went" />
                <Button size="small" variant="secondary" disabled={!draft.trim()} onClick={() => {
                    const added = addNote(state, draft, Date.now());
                    if (added.reason) return notify(added.reason, "critical");
                    setState(added.state);
                    setDraft("");
                }}>Add</Button>
            </div>
        </Section>
    );
}

function Nickname({ id }: { id: string; }) {
    const saved = settings.use(["nicknames"]).nicknames?.[id] ?? "";
    const [draft, setDraft] = useState(saved);
    return (
        <div className="vc-voicebox-row">
            <Paragraph>{named(id)}</Paragraph>
            <TextInput value={draft} onChange={setDraft} placeholder="A name for your alerts" />
            <Button size="small" variant="secondary" onClick={() => {
                const { [id]: _, ...rest } = settings.store.nicknames ?? {};
                const called = cleanNickname(draft);
                saveNicknames(called ? { ...rest, [id]: called } : rest);
                setDraft(called);
            }}>Save</Button>
        </div>
    );
}

function Nicknames() {
    const ids = Object.keys(settings.use(["keyholders"]).keyholders ?? {});
    return (
        <Section title="Names for your keyholders">
            <Paragraph>Your alerts call each keyholder by the name you give here. Nobody else sees it.</Paragraph>
            {ids.length ? ids.map(id => <Nickname key={id} id={id} />) : <Paragraph>No keyholders yet.</Paragraph>}
        </Section>
    );
}

function Bundles() {
    const modes = settings.use(["modes"]).modes ?? {};
    const [name, setName] = useState("");
    const said = (line: string) => notify(line);
    return (
        <Section title="Bundles of settings">
            <Paragraph>Save how your settings are now under a name, and put them back with one press, or by the day (setting: Mode schedule).</Paragraph>
            {Object.entries(modes).map(([key, values]) => (
                <div key={key} className="vc-voicebox-row">
                    <Paragraph>{key} · {Object.keys(values).length} settings</Paragraph>
                    <Button size="small" variant="secondary" onClick={() => {
                        const result = applyBundle(key);
                        said(result ? `${result.changed} changed${result.held ? `, ${result.held} held back while you're locked or collared` : ""}.` : "That bundle is gone.");
                    }}>Put back</Button>
                    <Button size="small" variant="dangerSecondary" onClick={() => {
                        const { [key]: _, ...rest } = modes;
                        saveModes(rest);
                    }}>Delete</Button>
                </div>
            ))}
            <div className="vc-voicebox-row">
                <TextInput value={name} onChange={setName} placeholder="A name, like weekday" />
                <Button size="small" variant="secondary" disabled={!/^[\p{L}\p{N}_-]{1,20}$/u.test(name.trim()) || (!(name.trim() in modes) && Object.keys(modes).length >= BUNDLE_LIMIT)}
                    onClick={() => {
                        saveModes({ ...modes, [name.trim().toLowerCase()]: snapshot(key => (settings.store as any)[key]) });
                        setName("");
                    }}>Save the current ones</Button>
            </div>
        </Section>
    );
}

function Cards({ state, now, place }: { state: GagState; now: number; place: Place; }) {
    const [card, setCard] = useState<typeof CARDS[number]>("Status");
    const { shareMood } = settings.use(["shareMood"]);
    const [pictures] = useTestPictures();
    const text = card === "Status" ? statusCard(state, place, now, undefined, "full", shareMood, cardLooks())
        : card === "Rules" ? rulesCard(state, now)
            : card === "Today" ? todayCard(state, now)
                : card === "My week" ? weeklyCard(state, now)
                    : card === "Calendar" ? calendarCard(upcoming(state, now), now)
                        // here, on your own screen, your test scores always show
                        : card === "Profile" ? profileSummary(state, now, readTests(settings.store.profileTests), cardLooks())
                            : ownHelp(undefined, 1, state.usage);
    return (
        <Section title="How a card looks in Discord">
            <div className="vc-voicebox-row">
                {CARDS.map(each => <Button key={each} size="small" variant={card === each ? "primary" : "secondary"} onClick={() => setCard(each)}>{each}</Button>)}
            </div>
            <Preview text={text} now={now} />
            {card === "Profile" && readTests(settings.store.profileTests).map(test => {
                const src = pictureOf(pictures, test.name);
                return src ? <TestPicture key={test.name} src={src} name={test.name} /> : null;
            })}
        </Section>
    );
}

export function MySideTab({ state, now, place }: { state: GagState; now: number; place: Place; }) {
    return (
        <>
            <Calendar state={state} now={now} />
            <Notes state={state} />
            <Nicknames />
            <Bundles />
            <Hotkeys />
            <Cards state={state} now={now} place={place} />
        </>
    );
}
