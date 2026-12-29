/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// A keyholder's one-click commands, used by the dashboard and the menu on a wearer's message.

import { internalMarks } from "../guard";
import { postThroughGuard } from "../send";

export const QUICK: [label: string, command: string][] = [
    ["Status", "!status"], ["Board", "!board"], ["Gag", "!gag"], ["Ungag", "!ungag"], ["+15m", "!addtime 15m"],
    ["Tighten", "!tighten"], ["Punish", "!punish"], ["Corner 5m", "!corner 5m"], ["Leash", "!leash"], ["Tug", "!tug"],
    ["Surprise them", "!surprise"], ["Three suggestions", "!suggest"]
];

/** Sends a command that names the wearer, so it works in a server as well as in their DM. */
export function sendQuick(channelId: string, userId: string, command: string) {
    const content = command.replace(/^(!\w+)/, `$1 <@${userId}>`);
    internalMarks.add(channelId, content, Date.now());
    postThroughGuard(channelId, content);
}
