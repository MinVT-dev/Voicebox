/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// "Usage" in the panel: what Discord's processes use, as Discord's main process counts them, and how much of that is
// this plugin's own code, timed where it runs.

import { Button } from "@components/Button";
import { Paragraph } from "@components/Paragraph";
import { useEffect, useState } from "@webpack/common";

import { formatDuration } from "../core/text";
import { PART_LABELS, percent, ProcessRow, processRows, usageGraph, usageRows } from "../core/usage";
import { readout } from "../readout";
import { clearUsage, discordProcesses, usageNow } from "../usage";
import { Section, useClock } from "./controls";
import { LightMode } from "./Sections";

const Bar = ({ share, top }: { share: number; top: number; }) =>
    <div className="vc-voicebox-bar"><div style={{ width: `${Math.min(100, share / Math.max(top, 0.01) * 100)}%` }} /></div>;

function Processes() {
    const [rows, setRows] = useState<ProcessRow[] | null | undefined>(undefined);
    useEffect(() => {
        let before: Awaited<ReturnType<typeof discordProcesses>>;
        let gone = false;
        const look = async () => {
            const now = await discordProcesses();
            if (gone) return;
            setRows(now ? processRows(before, now) : null);
            before = now;
        };
        void look();
        const timer = setInterval(() => void look(), 3000);
        return () => {
            gone = true;
            clearInterval(timer);
        };
    }, []);
    if (rows === undefined) return <Paragraph>Counting…</Paragraph>;
    if (rows === null) return <Paragraph>Discord's own numbers aren't available here (they need the desktop app, and a full restart after installing).</Paragraph>;
    return (
        <table className="vc-voicebox-table">
            <thead><tr><th>Part of Discord</th><th>Processor</th><th>Memory</th></tr></thead>
            <tbody>{rows.map(row => <tr key={row.pid}>
                <td>{row.label}</td>
                <td>{row.share === undefined ? "counting…" : `${row.share.toFixed(0)}% of a core`}</td>
                <td>{row.memoryMb.toFixed(0)} MB</td>
            </tr>)}</tbody>
        </table>
    );
}

/** few enough cores that blurs and moving pictures can be felt */
const smallComputer = () => (globalThis.navigator?.hardwareConcurrency ?? 99) <= 4;

export function UsageTab() {
    const now = useClock(true, 2000);
    const { usage, since } = usageNow();
    const rows = usageRows(usage, now, since);
    const total = rows.reduce((sum, row) => sum + row.share, 0);
    const graph = usageGraph(usage, now);
    const top = Math.max(...graph, 0.01);
    return (<>
        <Section title="Voicebox's own code">
            <Paragraph><b>{percent(total)} of one processor core</b> over the last minute. Counted for {formatDuration(now - since)}.</Paragraph>
            <div className="vc-voicebox-graph" title="The last ten minutes, half a minute each">
                {graph.map((share, i) => <div key={i} style={{ height: `${Math.max(2, share / top * 100)}%` }} />)}
            </div>
            <table className="vc-voicebox-table">
                <thead><tr><th>Part</th><th>Now</th><th>Runs</th><th>Average</th><th>Longest</th></tr></thead>
                <tbody>{rows.map(row => <tr key={row.part}>
                    <td>{PART_LABELS[row.part]}<Bar share={row.share} top={rows[0].share} /></td>
                    <td>{percent(row.share)}</td><td>{row.n}</td><td>{row.average.toFixed(2)} ms</td><td>{row.max.toFixed(1)} ms</td>
                </tr>)}</tbody>
            </table>
            <Paragraph>This is the time its code runs. What Discord spends drawing its effects isn't in it: to see that, compare the window's number below with the plugin on and off.</Paragraph>
            <div className="vc-voicebox-row"><Button size="small" variant="secondary" onClick={clearUsage}>Start counting again</Button></div>
        </Section>
        <Section title="Use less of this computer">
            {smallComputer() && <Paragraph>This computer has {navigator.hardwareConcurrency} processor cores. If Discord feels slow while you wear something, try the lightest one.</Paragraph>}
            <LightMode />
        </Section>
        <Section title="All of Discord">
            <Processes />
        </Section>
        <Section title="What the plugin holds">
            {readout().map((line, i) => <Paragraph key={i}>{line}</Paragraph>)}
        </Section>
    </>);
}
