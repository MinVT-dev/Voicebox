/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Pride flags as their stripes, from the top down, for the collar and the leash.

export const FLAGS: Record<string, readonly string[]> = {
    none: [],
    pride: ["#e40303", "#ff8c00", "#ffed00", "#008026", "#24408e", "#732982"],
    trans: ["#5bcefa", "#f5a9b8", "#ffffff", "#f5a9b8", "#5bcefa"],
    bisexual: ["#d60270", "#d60270", "#9b4f96", "#0038a8", "#0038a8"],
    pansexual: ["#ff218c", "#ffd800", "#21b1ff"],
    lesbian: ["#d52d00", "#ff9a56", "#ffffff", "#d362a4", "#a30262"],
    gay: ["#078d70", "#26ceaa", "#98e8c1", "#ffffff", "#7bade2", "#5049cc", "#3d1a78"],
    asexual: ["#000000", "#a3a3a3", "#ffffff", "#800080"],
    aromantic: ["#3da542", "#a7d379", "#ffffff", "#a9a9a9", "#000000"],
    nonbinary: ["#fcf434", "#ffffff", "#9c59d1", "#2c2c2c"],
    genderfluid: ["#ff76a4", "#ffffff", "#c011d7", "#000000", "#2f3cbe"],
    genderqueer: ["#b57edc", "#ffffff", "#4a8123"],
    agender: ["#000000", "#bcc4c7", "#ffffff", "#b7f684", "#ffffff", "#bcc4c7", "#000000"],
    intersex: ["#ffd800", "#7902aa", "#ffd800"],
    leather: ["#000000", "#1c2a8a", "#000000", "#1c2a8a", "#ffffff", "#1c2a8a", "#000000", "#1c2a8a", "#000000"]
};

/** the stripes of a flag, or none for a name that isn't one */
export const stripesOf = (name: string | undefined): readonly string[] =>
    name && Object.hasOwn(FLAGS, name) ? FLAGS[name] : [];

/** one stripe of a leash: what is drawn of the line, and where it starts, so the stripes follow each other along it */
export const leashStripe = (at: number, stripes: number, link = 9, gap = 4) =>
    ({ dash: `${link} ${stripes * (link + gap) - link}`, offset: -at * (link + gap) });
