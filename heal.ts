/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The one healer the running plugin uses: see core/heal.ts for what it does.

import { Logger } from "@utils/Logger";

import { createHealer } from "./core/heal";

const logger = new Logger("Voicebox");

/** Filled in by the engine, which imports this file. */
export const healHooks = {
    tell(_title: string, _text: string) { }
};

const healer = createHealer({
    onError: (label, error) => logger.error(`${label} failed`, error),
    onOff: label => healHooks.tell("Something stopped working", `${label} stopped working and was switched off. Everything else carries on, and it is tried again every ten minutes.`),
    onBack: label => healHooks.tell("Working again", `${label} works again.`)
});

/** Runs one part by itself. keep: never left off, whatever happens. */
export const part = <T>(label: string, work: () => T, keep = false): T | undefined => healer.run(label, work, Date.now(), keep);
export const { faults, wake: wakeParts, clear: clearParts } = healer;
