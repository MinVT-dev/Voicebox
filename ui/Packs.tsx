/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// "Style packs" in the panel: gags and themes from a file, and your own custom gag as a file to pass on.

import { Button } from "@components/Button";
import { Paragraph } from "@components/Paragraph";
import { chooseFile, saveFile } from "@utils/web";
import { TextInput, useState } from "@webpack/common";

import { PACK_BYTES } from "../core/packs";
import { customGag, notify } from "../engine";
import { addPack, exportCustom, removePack, stylePacks } from "../packs";
import { syncRestraints } from "../restraints";
import { settings } from "../settings";
import { Section } from "./controls";

export function StylePacks() {
    // redraws the list when a pack comes or goes
    settings.use(["stylePacks"]);
    const [name, setName] = useState("");
    const said = ({ ok, text }: { ok: boolean; text: string; }) => {
        notify(text, ok ? "success" : "critical");
        syncRestraints();
    };

    return (
        <Section title="Style packs">
            <Paragraph>Gags and colour themes from a file somebody made. A pack holds letters, noises and colours, never code, and is checked before it is added. A keyholder can use its gags by name.</Paragraph>
            {stylePacks().map(pack => (
                <div key={pack.name} className="vc-voicebox-row">
                    <Paragraph>
                        <b>{pack.name}</b>{pack.about ? `: ${pack.about}` : ""}
                        {pack.gags.length ? ` Gags: ${pack.gags.map(gag => gag.id).join(", ")}.` : ""}
                        {pack.themes.length ? ` Themes: ${pack.themes.map(theme => theme.label).join(", ")} (My collar tab).` : ""}
                    </Paragraph>
                    <Button size="small" variant="dangerSecondary" onClick={() => said(removePack(pack.name))}>Remove</Button>
                </div>
            ))}
            {!stylePacks().length && <Paragraph>None added yet.</Paragraph>}
            <div className="vc-voicebox-row">
                <Button size="small" variant="secondary" onClick={async () => {
                    const file = await chooseFile("application/json");
                    if (!file) return;
                    if (file.size > PACK_BYTES) return said({ ok: false, text: "That file is too big for a style pack." });
                    said(addPack(await file.text()));
                }}>Add a pack from a file</Button>
            </div>
            <div className="vc-voicebox-row">
                <TextInput value={name} onChange={setName} placeholder="A name for your custom gag, like pirate" />
                <Button size="small" variant="secondary" disabled={!name.trim()} onClick={() => {
                    const made = exportCustom(name.trim(), customGag());
                    if ("reason" in made) return said({ ok: false, text: made.reason });
                    saveFile(new File([made.file], `${name.trim()}.voicebox.json`, { type: "application/json" }));
                }}>Save my custom gag as a pack</Button>
            </div>
        </Section>
    );
}
