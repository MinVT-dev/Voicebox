/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Everything you wear as buttons. Pressing one says who put it on, who may take it off, and whether your safeword does.

import { Button } from "@components/Button";
import { Paragraph } from "@components/Paragraph";

import { GagState } from "../core/types";
import { Thing, thingLabel, thingsOn, undoLines } from "../core/undo";
import { whoUndoes } from "../engine";
import { Section } from "./controls";

export function UndoSection({ state, now, open, setOpen }: { state: GagState; now: number; open: Thing | ""; setOpen(thing: Thing | ""): void; }) {
    const on = thingsOn(state, now);
    const shown = open && on.includes(open) ? open : "";
    return (
        <Section title="Who can undo it">
            <Paragraph>{on.length ? "Tap anything you wear to see who put it on and who may take it off." : "Nothing is on you now."}</Paragraph>
            <div className="vc-voicebox-row">
                {on.map(thing => (
                    <Button key={thing} size="small" variant={shown === thing ? "primary" : "secondary"} aria-expanded={shown === thing}
                        onClick={() => setOpen(shown === thing ? "" : thing)}>{thingLabel(thing)}</Button>
                ))}
            </div>
            {shown && <div className="vc-voicebox-section vc-voicebox-card-plain" role="status">
                <Paragraph><b>{thingLabel(shown)}</b></Paragraph>
                {undoLines(whoUndoes(shown)).map(line => <Paragraph key={line}>{line}</Paragraph>)}
            </div>}
        </Section>
    );
}
