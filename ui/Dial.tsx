/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The master dial: one slider that moves the strength of everything at once, toys too unless they are left out.

import { Button } from "@components/Button";
import { FormSwitch } from "@components/FormSwitch";
import { Paragraph } from "@components/Paragraph";
import { useState } from "@webpack/common";

import { PLAIN_STRENGTH } from "../core/fx";
import { GagState, Place } from "../core/types";
import { notify, runCommand } from "../engine";
import { Section } from "./controls";

/** The slider by itself, for the panel and for the remote. */
export function DialSlider({ value, gear, onChange, onGear }: { value: number; gear: boolean; onChange(value: number): void; onGear(gear: boolean): void; }) {
    return (<>
        <label className="vc-voicebox-dial">
            <span>{gear ? "Gear" : "Gear and toys"}: {value} of 10</span>
            <input type="range" min={1} max={10} step={1} value={value} onChange={e => onChange(Number(e.currentTarget.value))} />
        </label>
        <FormSwitch title="Leave toys as they are" value={gear} onChange={onGear} hideBorder />
    </>);
}

export function DialSection({ state, place }: { state: GagState; place: Place; }) {
    const now = state.fx?.strength?.all ?? PLAIN_STRENGTH;
    const toys = state.fx?.strength?.toys ?? now;
    const [picked, setPicked] = useState<number | undefined>(undefined);
    const [gear, setGear] = useState(false);
    const value = picked ?? now;
    return (
        <Section title="Master dial">
            <Paragraph>How strong everything is. What stands higher or lower than the rest keeps its distance. Now: gear {now}, toys {toys}.</Paragraph>
            <DialSlider value={value} gear={gear} onChange={setPicked} onGear={setGear} />
            <div className="vc-voicebox-row">
                <Button size="small" onClick={() => {
                    const outcome = runCommand({ name: "dial", styles: [], fx: { count: value, ...gear ? { choice: "gear" } : {} } }, { kind: "self" }, place);
                    notify(outcome.reply, outcome.refused ? "critical" : "success");
                    setPicked(undefined);
                }}>Turn the dial to {value}</Button>
            </div>
        </Section>
    );
}
