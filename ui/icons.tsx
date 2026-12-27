/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { IconComponent } from "@utils/types";

import { BUBBLE, SHACKLE, SHACKLE_OPEN, WAVE } from "../core/logo";

/** The logo in one colour: the bubble filled, with the wave cut out of it. */
export const VoiceboxIcon: IconComponent = ({ width = 20, height = 20, className, children }) => (
    <svg width={width} height={height} viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
        {children ?? <Lock shackle={SHACKLE} />}
    </svg>
);

const Lock = ({ shackle }: { shackle: string; }) => (
    <>
        <path d={shackle} stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" />
        <path d={`${BUBBLE} ${WAVE}`} fill="currentColor" fillRule="evenodd" />
    </>
);

/** off: an empty speech bubble, free to talk. on: a filled one with its lock open. locked: the lock shut, in red. */
export function StatusIcon({ status, size = 20 }: { status: "off" | "on" | "locked"; size?: number; }) {
    return (
        <VoiceboxIcon width={size} height={size}>
            {status === "off" ? <>
                <path d={BUBBLE} transform="translate(1.08 -0.6) scale(0.91)" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" />
                <path d={WAVE} transform="translate(1.92 0.65) scale(0.84)" fill="currentColor" />
            </> : status === "on" ? <Lock shackle={SHACKLE_OPEN} />
                : <g color="var(--status-danger, #f23f43)"><Lock shackle={SHACKLE} /></g>}
        </VoiceboxIcon>
    );
}
