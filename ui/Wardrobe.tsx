/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// A figure showing what you wear. Clicking a piece puts it on or takes it off, like its switch does.

import { Restraint, RESTRAINT_NAMES, Restraints } from "../core/types";
import { SPOTS } from "../core/wardrobe";

/** boxes narrower than this show their name only when pointed at */
const NAMED_WIDTH = 36;

export function Wardrobe({ worn, disabled, onToggle, onLook }: { worn: Restraints; disabled: boolean; onToggle(key: Restraint): void; onLook?(key: Restraint): void; }) {
    return (
        <svg viewBox="0 0 200 300" className="vc-voicebox-wardrobe" role="group" aria-label="Wardrobe">
            <path className="vc-voicebox-figure" d="M 100 12 a 30 30 0 1 1 -0.1 0 Z M 92 72 H 108 V 90 L 140 98 L 160 176 L 148 180 L 128 120 L 126 180 L 128 292 H 108 L 100 204 L 92 292 H 72 L 74 180 L 72 120 L 52 180 L 40 176 L 60 98 L 92 90 Z" />
            {SPOTS.map(({ key, box: [x, y, width, height] }) => (
                <g
                    key={key}
                    className={worn[key] ? "vc-voicebox-spot vc-voicebox-spot-on" : "vc-voicebox-spot"}
                    role="switch"
                    aria-checked={worn[key]}
                    aria-label={RESTRAINT_NAMES[key]}
                    aria-disabled={disabled}
                    // while they can't be changed, a piece you wear still answers: it says who can undo it
                    tabIndex={disabled && !(onLook && worn[key]) ? -1 : 0}
                    onClick={() => disabled ? worn[key] && onLook?.(key) : onToggle(key)}
                    onKeyDown={event => {
                        if (event.key !== "Enter" && event.key !== " ") return;
                        event.preventDefault();
                        if (!disabled) onToggle(key);
                        else if (worn[key]) onLook?.(key);
                    }}
                >
                    <title>{`${RESTRAINT_NAMES[key]}: ${worn[key] ? "on" : "off"}`}</title>
                    <rect x={x} y={y} width={width} height={height} rx={6} />
                    {width >= NAMED_WIDTH && <text x={x + width / 2} y={y + height / 2 + 3}>{RESTRAINT_NAMES[key]}</text>}
                </g>
            ))}
        </svg>
    );
}
