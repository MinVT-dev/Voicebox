/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The panel's front page: how you are now, the next thing coming, a few quick buttons and what you use most.

import { Button } from "@components/Button";
import { Paragraph } from "@components/Paragraph";
import { saveFile } from "@utils/web";
import { UserStore } from "@webpack/common";

import { Command } from "../core/commands";
import { badgeImage, badgeOf } from "../core/companion";
import { effectiveRestraints } from "../core/events";
import { scrapbookPage } from "../core/extras";
import { GAGS } from "../core/gags";
import { statusCard } from "../core/help";
import { setupSteps, showSetup } from "../core/setup";
import { addMood, badgesOf, calendarLine, upcoming } from "../core/stats";
import { GagState, MINUTE, Place } from "../core/types";
import { cardLooks, notify, runCommand } from "../engine";
import { settings } from "../settings";
import { setState } from "../state";
import { Pick, Section } from "./controls";
import { Preview } from "./Preview";

/** your badge drawn to a PNG at twice its size, and offered as a file */
function saveBadge(source: string) {
    const picture = new Image();
    picture.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = 720;
        canvas.height = 440;
        canvas.getContext("2d")?.drawImage(picture, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(blob => blob && saveFile(new File([blob], "voicebox-badge.png", { type: "image/png" })));
    };
    picture.onerror = () => notify("The badge could not be drawn.", "critical");
    picture.src = source;
}

/** your collar history as one page, saved on your PC and nowhere else */
function saveScrapbook(state: GagState, name: string) {
    const now = Date.now();
    const holders = Object.fromEntries(Object.keys(state.collarDays ?? {}).map(id => [id, UserStore.getUser(id)?.username ?? "A keyholder"]));
    const page = scrapbookPage(state, now, name, holders, badgesOf(state, now));
    saveFile(new File([page], "voicebox-scrapbook.html", { type: "text/html" }));
}

export function HomeTab({ state, now, place, open }: { state: GagState; now: number; place: Place; open(tab: "side" | "addons" | "keys" | "health"): void; }) {
    const name = state.petName || UserStore.getCurrentUser()?.username || "You";
    const badge = badgeImage(badgeOf(
        state, now, name,
        state.collar ? ([state.collar, state.collarCo, state.collarCo2].filter(Boolean) as string[]).map(id => UserStore.getUser(id)?.username ?? "your keyholder").join(" and ") : "",
        effectiveRestraints(state, now)
    ));
    const next = upcoming(state, now)[0];
    const used = Object.entries(state.usage ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const send = (command: Omit<Command, "styles">) => {
        const outcome = runCommand({ ...command, styles: [] }, { kind: "self" }, place);
        if (outcome.reply) notify(outcome.reply.split("\n")[0], outcome.refused ? "critical" : "success");
    };

    const { keyholders, defaultGagType } = settings.use(["keyholders", "defaultGagType"]);
    const steps = setupSteps(state, { gagType: defaultGagType ?? "muffled", keyholders });
    const mark = (done: NonNullable<GagState["setup"]>) => setState({ ...state, setup: { ...state.setup, ...done } });

    return (
        <>
            {showSetup(state, steps) && <Section title="Getting started">
                {steps.map(step => (
                    <div key={step.id}>
                        <Paragraph>{step.done ? "✔" : "○"} {step.label}</Paragraph>
                        {!step.done && <div className="vc-voicebox-row">
                            {step.id === "gag" && <>
                                <Pick label="My usual gag" value={defaultGagType ?? "muffled"} onChange={v => { settings.store.defaultGagType = v; mark({ gag: true }); }}
                                    options={GAGS.map(gag => [gag.id, gag.label] as [string, string])} />
                                <Button size="small" variant="secondary" onClick={() => mark({ gag: true })}>Keep it</Button>
                            </>}
                            {(step.id === "keyholder" || step.id === "permissions") && <Button size="small" variant="secondary" onClick={() => open("keys")}>Open Keys</Button>}
                            {step.id === "permissions" && Object.keys(keyholders).length > 0 && <Button size="small" variant="secondary" onClick={() => mark({ permissions: true })}>It's right as it is</Button>}
                            {step.id === "try" && <Button size="small" variant="secondary" onClick={() => send({ name: "gag", durationMs: MINUTE })}>Gag me for a minute</Button>}
                        </div>}
                    </div>
                ))}
                <Paragraph>Your way out is always /safeword (or !safeword), unless you switch it off yourself. An emergency code (Safety tab) works even then.</Paragraph>
                <div className="vc-voicebox-row">
                    <Button size="small" variant="secondary" onClick={() => mark({ hidden: true })}>Put this away</Button>
                </div>
            </Section>}
            <Section title="Right now">
                <Preview text={statusCard(state, place, now, undefined, "short", false, cardLooks())} now={now} />
            </Section>
            <Section title="Your ID badge">
                <img width={360} height={220} alt="Your status as an ID badge" src={badge} />
                <div className="vc-voicebox-row">
                    <Button size="small" variant="secondary" onClick={() => saveBadge(badge)}>Save badge as a picture</Button>
                    <Button size="small" variant="secondary" onClick={() => saveScrapbook(state, name)}>Save my scrapbook</Button>
                </div>
            </Section>
            <Section title="Next">
                <Preview text={next ? calendarLine(next, now) : "Nothing dated is coming."} now={now} />
            </Section>
            <Section title="Quick buttons">
                <div className="vc-voicebox-row">
                    <Button size="small" variant="secondary" onClick={() => send({ name: "gag", durationMs: 30 * MINUTE })}>Gag me 30m</Button>
                    <Button size="small" variant="secondary" onClick={() => send({ name: "ungag" })}>Take my gag off</Button>
                    <Button size="small" variant="secondary" onClick={() => open("side")}>My side</Button>
                    <Button size="small" variant="secondary" onClick={() => open("addons")}>Addons</Button>
                    <Button size="small" variant="secondary" onClick={() => open("health")}>Health</Button>
                </div>
                <Paragraph>How do you feel?</Paragraph>
                <div className="vc-voicebox-row">
                    {[1, 2, 3, 4, 5].map(mood => (
                        <Button key={mood} size="small" variant="secondary" onClick={() => {
                            setState(addMood(state, mood, Date.now()));
                            notify(`Noted: ${mood}/5.`);
                        }}>{mood}</Button>
                    ))}
                </div>
            </Section>
            <Section title="Your most used commands">
                <Paragraph>{used.length ? used.map(([name, count]) => `!${name} ×${count}`).join(", ") : "Nothing counted yet."}</Paragraph>
            </Section>
        </>
    );
}
