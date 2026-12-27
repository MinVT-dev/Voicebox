/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The search box over the panel's tabs: finds tabs, settings, commands and lines of the log, and takes you there.

import { Button } from "@components/Button";
import { Paragraph } from "@components/Paragraph";
import { copyToClipboard } from "@utils/clipboard";
import { showToast } from "@webpack/common";

import { logText, ownHelp } from "../core/help";
import { OWN_SETTINGS } from "../core/ownSettings";
import { Findable, findAll, HitKind } from "../core/search";
import { GagState, HELP_TOPICS } from "../core/types";
import { settings } from "../settings";
import { Section } from "./controls";

const KINDS: Record<HitKind, string> = { tab: "Tabs", setting: "Settings", command: "Commands", log: "Your log" };

/** every command the help knows, a line each; the help doesn't change while Discord runs */
let commands: Findable[] | undefined;
const commandLines = (): Findable[] => commands ??= [...new Set(HELP_TOPICS.flatMap(topic => ownHelp(topic).split("\n")).filter(line => line.includes("`!")))].map((line, i) => {
    const text = line.replace(/^[-•\s]+/, "").replace(/`|\*\*/g, "");
    return { kind: "command", id: `command${i}`, title: text.split(" ")[0], about: text };
});

export function SearchResults({ typed, tabs, state, open }: {
    typed: string; tabs: readonly (readonly [id: string, label: string])[]; state: GagState; open(tab: string, setting?: string): void;
}) {
    const items: Findable[] = [
        ...tabs.map(([id, label]) => ({ kind: "tab" as const, id, title: label })),
        ...Object.keys(OWN_SETTINGS).map(key => ({ kind: "setting" as const, id: key, title: key, about: (settings.def as Record<string, { description?: string; }>)[key]?.description })),
        ...commandLines(),
        ...logText(state).split("\n").filter(Boolean).reverse().map((line, i) => ({ kind: "log" as const, id: `log${i}`, title: line }))
    ];
    const hits = findAll(items, typed);
    if (!hits.length) return <Paragraph>Nothing matches "{typed}".</Paragraph>;
    const copy = (hit: Findable) => void copyToClipboard(/![a-z0-9]+[^,;(]*/i.exec(hit.about ?? "")?.[0].trim() ?? hit.title)
        .then(() => showToast({ text: "Voicebox: copied, paste it into a chat.", variant: "default" }));
    return <>{(Object.keys(KINDS) as HitKind[]).map(kind => {
        const found = hits.filter(hit => hit.kind === kind);
        return !!found.length && <Section key={kind} title={KINDS[kind]}>
            {found.map(hit => <div className="vc-voicebox-row" key={hit.id}>
                {kind === "tab" && <Button size="small" variant="secondary" onClick={() => open(hit.id)}>{hit.title}</Button>}
                {kind === "setting" && <><Button size="small" variant="secondary" onClick={() => open("all", hit.id)}>{hit.title}</Button><Paragraph>{hit.about}</Paragraph></>}
                {kind === "command" && <><Button size="small" variant="secondary" onClick={() => copy(hit)}>Copy</Button><Paragraph>{hit.about}</Paragraph></>}
                {kind === "log" && <Paragraph>{hit.title}</Paragraph>}
            </div>)}
        </Section>;
    })}</>;
}
