/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Heading } from "@components/Heading";
import { Select, useEffect, useState } from "@webpack/common";

export function Pick({ value, options, onChange, disabled }: { value: string; options: [string, string][]; onChange(value: string): void; disabled?: boolean; }) {
    return (
        <Select
            options={options.map(([v, label]) => ({ value: v, label }))}
            isSelected={v => v === value}
            select={onChange}
            serialize={String}
            isDisabled={disabled}
            closeOnSelect
        />
    );
}

/** A whole number with no top of its own: anything from min up. */
export function NumberBox({ value, min = 0, onChange, disabled }: { value: number; min?: number; onChange(value: number): void; disabled?: boolean; }) {
    return (
        <label className="vc-voicebox-number">
            <input type="number" min={min} value={value} disabled={disabled}
                onChange={e => onChange(Math.max(min, Math.floor(Number(e.currentTarget.value) || min)))} />
        </label>
    );
}

export const Section = ({ title, children }: { title: string; children: any; }) => (
    <section className="vc-voicebox-section">
        <Heading tag="h5">{title}</Heading>
        {children}
    </section>
);

/** Keeps countdowns moving. Pass false to stop ticking when nothing is counting down. */
export function useClock(active = true, everyMs = 1000) {
    const [now, setNow] = useState(Date.now());
    useEffect(() => {
        if (!active) return;
        const id = setInterval(() => setNow(Date.now()), everyMs);
        return () => clearInterval(id);
    }, [active, everyMs]);
    return now;
}
