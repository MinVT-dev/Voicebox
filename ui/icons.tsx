/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { IconComponent } from "@utils/types";

export const VoiceboxIcon: IconComponent = ({ width = 20, height = 20, className, children }) => (
    <svg width={width} height={height} viewBox="0 0 200 200" className={className} fill="none" style={{ scale: "1.1" }}>
        {["M 35 105 C 35 70, 165 70, 165 105", "M 35 105 C 35 140, 165 140, 165 105"].map(d => (
            <g key={d}>
                <path d={d} stroke="currentColor" strokeWidth={12} />
                <path d={d} stroke="#ffffff" strokeWidth={4} />
            </g>
        ))}
        <path d="M 70 110 L 70 150 M 130 110 L 130 150" stroke="currentColor" strokeWidth={8} strokeLinecap="round" />
        <circle cx={100} cy={130} r={20} fill="#ffffff" stroke="currentColor" strokeWidth={8} />
        {children}
    </svg>
);

/** off: a red strike. locked: a small padlock. */
export function StatusIcon({ status, size = 20 }: { status: "off" | "on" | "locked"; size?: number; }) {
    return (
        <VoiceboxIcon width={size} height={size}>
            {status === "off" && <line x1="20" y1="180" x2="180" y2="20" stroke="red" strokeWidth="12" strokeLinecap="round" />}
            {status === "locked" && (
                <g stroke="var(--status-danger, red)" strokeWidth="12">
                    <rect x="120" y="125" width="70" height="55" rx="8" fill="var(--status-danger, red)" />
                    <path d="M 137 125 V 108 a 18 18 0 0 1 36 0 V 125" fill="none" />
                </g>
            )}
        </VoiceboxIcon>
    );
}
