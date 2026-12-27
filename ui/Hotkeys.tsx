/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// "Hotkeys" in the panel: press a combination, give it a command of your own, and take one away again.

import { Button } from "@components/Button";
import { Paragraph } from "@components/Paragraph";
import { TextInput, useState } from "@webpack/common";

import { comboLabel, comboOf, HOTKEY_LIMIT, hotkeyProblem, readHotkeys } from "../core/hotkeys";
import { notify } from "../engine";
import { CHOOSING } from "../hotkeys";
import { saveHotkeys, settings } from "../settings";
import { Section } from "./controls";

export function Hotkeys() {
    const saved = readHotkeys(settings.use(["hotkeys"]).hotkeys);
    const [combo, setCombo] = useState("");
    const [line, setLine] = useState("");
    const full = !(combo in saved) && Object.keys(saved).length >= HOTKEY_LIMIT;

    const add = () => {
        const problem = full ? `There's room for ${HOTKEY_LIMIT} hotkeys: remove one first.` : hotkeyProblem(line.trim());
        if (problem) return notify(problem, "critical");
        saveHotkeys({ ...saved, [combo]: line.trim() });
        notify(`${comboLabel(combo)} runs ${line.trim().split(" ")[0]} now.`, "success");
        setCombo("");
        setLine("");
    };

    return (
        <Section title="Hotkeys">
            <Paragraph>A key combination runs one of your own commands, with the same checks as typing it. Gloves stop them, except !safeword and !toy stop.</Paragraph>
            {Object.entries(saved).map(([keys, command]) => (
                <div key={keys} className="vc-voicebox-row">
                    <Paragraph><b>{comboLabel(keys)}</b> {command}</Paragraph>
                    <Button size="small" variant="dangerSecondary" onClick={() => {
                        const { [keys]: _, ...rest } = saved;
                        saveHotkeys(rest);
                    }}>Remove</Button>
                </div>
            ))}
            {!Object.keys(saved).length && <Paragraph>None yet.</Paragraph>}
            <div className="vc-voicebox-row">
                <input className={`vc-voicebox-line ${CHOOSING}`} readOnly value={combo && comboLabel(combo)}
                    aria-label="Key combination" placeholder="Click here, then press the keys"
                    onKeyDown={event => {
                        // moving on and closing work as anywhere else
                        if (event.key === "Tab" || event.key === "Escape") return;
                        event.preventDefault();
                        event.stopPropagation();
                        const pressed = comboOf(event.nativeEvent);
                        if (pressed) setCombo(pressed);
                    }} />
                <TextInput value={line} onChange={setLine} placeholder="A command, like !gag ball 10m" />
                <Button size="small" variant="secondary" disabled={!combo || !line.trim()} onClick={add}>{combo in saved ? "Change it" : "Add it"}</Button>
            </div>
            <Paragraph>Use Ctrl, Alt or Cmd with a letter or number, or a function key. Combinations your system needs, like Ctrl + C, stay as they are.</Paragraph>
        </Section>
    );
}
