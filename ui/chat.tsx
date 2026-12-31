/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ChatBarButton, ChatBarButtonFactory } from "@api/ChatButtons";
import { MessageDecorationProps } from "@api/MessageDecorations";
import { Message } from "@vencord/discord-types";
import { Parser, Tooltip, UserStore } from "@webpack/common";

import { effectiveRestraints } from "../core/events";
import { fxOn } from "../core/fx";
import { garble } from "../core/gags";
import { activeGag, describeState, timeUntold } from "../core/lock";
import { halfHeard } from "../core/nameRule";
import { formatDuration } from "../core/text";
import { notify, originalOf, ownNames, placeOf, runCommand, wasGagged } from "../engine";
import { isExcluded } from "../restraints";
import { settings } from "../settings";
import { useGagState } from "../state";
import { useClock } from "./controls";
import { StatusIcon } from "./icons";
import { openPanel } from "./Panel";
import { sendQuick } from "./quick";

export const GagChatButton: ChatBarButtonFactory = ({ isAnyChat, channel }) => {
    const state = useGagState();
    const { lock } = state;
    const counting = lock && lock.remainingMs !== null && !timeUntold(lock);
    useClock(!!counting);
    if (!isAnyChat) return null;

    const place = placeOf(channel.id);
    const active = activeGag(state, place, Date.now());
    // the timer only moves every few seconds, so the seconds since then are taken off here
    const left = counting ? formatDuration(lock.remainingMs! - Math.min(10_000, Date.now() - lock.lastSeenAt)).split(" ")[0] : "";

    return (
        <ChatBarButton
            tooltip={`${describeState(state, place, Date.now())} Click for the panel, right-click to toggle.`}
            onClick={() => openPanel(channel.id)}
            onContextMenu={event => {
                event.preventDefault();
                // a stray right-click during a lock shouldn't count as trying to escape
                if (state.lock) return openPanel(channel.id);
                notify(runCommand({ name: active ? "ungag" : "gag", styles: [] }, { kind: "self" }, place).reply);
            }}
        >
            <span className="vc-voicebox-button">
                <StatusIcon status={active?.lock ? "locked" : active ? "on" : "off"} />
                {left && <span className="vc-voicebox-countdown">{left}</span>}
            </span>
        </ChatBarButton>
    );
};

/** A small mark on messages this plugin gagged, with the original on hover where that's allowed. */
export function GagDecoration({ message }: MessageDecorationProps) {
    const { lock } = useGagState();
    const original = originalOf(message.id);
    if ((original === undefined && !wasGagged(message.id)) || !settings.store.showDecoration) return null;

    // after a restart only the mark is left; the original text was never saved
    const peek = original !== undefined && (!lock || lock.peekAllowed);
    return (
        <Tooltip text={peek ? `Originally: ${original}` : "Gagged"}>
            {props => <span {...props} className="vc-voicebox-mark"><StatusIcon status="on" size={16} /></span>}
        </Tooltip>
    );
}

/** Under a wearer's message, for whoever holds their key: everything a step stronger or lighter. */
export function StrengthArrows({ message }: { message: Message; }) {
    const { id } = message.author;
    if (!(id in settings.store.wearers) || !message.id) return null;
    const step = (way: "up" | "down") => () => sendQuick(message.channel_id, id, `!strength ${way}`);
    return (
        <div className="vc-voicebox-arrows">
            <span>
                <button type="button" aria-label="Make their effects a step stronger" title="A step stronger" onClick={step("up")}>▲</button>
                <button type="button" aria-label="Make their effects a step lighter" title="A step lighter" onClick={step("down")}>▼</button>
            </span>
        </div>
    );
}

/** Earmuffs: the real text is hidden by CSS and this garbled copy is shown instead. */
export function EarmuffAccessory({ message }: { message: Message; }) {
    const state = useGagState();
    const restraints = effectiveRestraints(state, Date.now());
    if (!restraints.earmuffs || !message?.content || message.author.id === UserStore.getCurrentUser().id) return null;
    if (isExcluded(message.channel_id)) return null;

    const muffle = (text: string) => garble(text, { layers: ["muffled"], intensity: 5, strict: false });
    const half = fxOn(state, "halfheard", Date.now());
    const garbled = half
        ? halfHeard(message.content, half.percent ?? 30, [...ownNames(), state.petName ?? "", UserStore.getCurrentUser().id], message.id, muffle)
        : muffle(message.content);
    return <div className="vc-voicebox-earmuffed">{Parser.parse(garbled, true, { channelId: message.channel_id })}</div>;
}
