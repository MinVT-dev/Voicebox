/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The screen restraints that need rules naming people, or that act on the page itself.

import { ChannelStore, MessageStore, SelectedChannelStore, UserStore } from "@webpack/common";

import { effectiveRestraints } from "./core/events";
import { cssString, cursorValue, isShortcut, shuffled } from "./core/screen";
import { GagState, Restraints } from "./core/types";
import { settings } from "./settings";
import { getState } from "./state";
import { wallpaperData } from "./wallpaper";

const DIGITS = /^\d+$/;
/** how many people at most have their names moved about */
const SHUFFLE_LIMIT = 50;

/** the name itself sits in a span inside the element that carries the id */
const NAME = '[id^="message-username-"] > span';

const nameFor = (id: string): string | undefined => {
    const user = UserStore.getUser(id) as { username?: string; globalName?: string; } | undefined;
    return user?.globalName || user?.username;
};

/** keyholders and yourself stay as they are */
const stays = (id: string) => id === UserStore.getCurrentUser()?.id || id in settings.store.keyholders;

function nameRules(channelId: string): string[] {
    const messages: { author?: { id: string; }; }[] = (MessageStore as any).getMessages?.(channelId)?.toArray?.() ?? [];
    const authors = [...new Set(messages.map(message => message.author?.id ?? ""))]
        .filter(id => DIGITS.test(id) && !stays(id) && nameFor(id))
        .sort()
        .slice(0, SHUFFLE_LIMIT);
    return shuffled(authors, authors.map(id => nameFor(id)!)).flatMap(([id, name]) => [
        `[data-author-id="${id}"] ${NAME} { font-size: 0 !important; }`,
        `[data-author-id="${id}"] ${NAME}::after { content: "${cssString(name)}"; font-size: 1rem; }`
    ]);
}

/** The rules for whatever of these is on. */
export function screenCss(state: GagState, restraints: Restraints, channelId: string | undefined, here: boolean): string[] {
    const rules: string[] = [];
    const holders = Object.keys(settings.store.keyholders).filter(id => DIGITS.test(id));
    const dms = (ids: string[]) => ids.map(id => ChannelStore.getDMFromUserId(id)).filter((id): id is string => !!id && DIGITS.test(id));

    // these lift rules of the fixed stylesheet, so each is a notch more specific than the rule it lifts
    if (restraints.faceless) {
        for (const id of [...holders, UserStore.getCurrentUser()?.id].filter((id): id is string => !!id && DIGITS.test(id))) {
            const mine = `body.vc-voicebox-faceless [data-author-id="${id}"]`;
            rules.push(`${mine} ${NAME} { font-size: inherit !important; }`);
            rules.push(`${mine} ${NAME}::after { content: none !important; }`);
            rules.push(`${mine} img[class*="avatar"] { visibility: visible !important; }`);
        }
    }
    if (restraints.narrow) {
        for (const id of dms(holders))
            rules.push(`body.vc-voicebox-narrow [data-list-item-id][data-list-item-id$="___${id}"] { visibility: visible !important; }`);
    }
    if (restraints.spotlight) {
        // your collar's holder, or without a collar all your keyholders
        for (const id of dms(state.collar ? [state.collar, state.collarCo, state.collarCo2].filter(Boolean) as string[] : holders))
            rules.push(`.vc-voicebox-spotlight [data-list-item-id$="___${id}"] { opacity: 1 !important; box-shadow: inset 3px 0 0 #d4a017; }`);
    }
    if (restraints.nameshuffle && channelId && !here) rules.push(...nameRules(channelId));
    if (restraints.cursor) rules.push(`body, body * { cursor: ${cursorValue(state.cursor ?? "paw")} !important; }`);
    const picture = state.wallpaper ? wallpaperData() : undefined;
    if (picture) rules.push(`[class*="chatContent"] { background-image: url("${picture}"); background-size: cover; background-position: center; }`);
    return rules;
}

type Excluded = (channelId: string | null | undefined) => boolean;

/** whether a restraint is on where you are looking */
const onHere = (key: keyof Restraints, excluded: Excluded) =>
    effectiveRestraints(getState(), Date.now())[key] && !excluded(SelectedChannelStore.getChannelId());

/** Held at the bottom: whatever scrolls the chat up is undone at once. */
export function holdBottom(event: Event, excluded: Excluded) {
    const scroller = event.target as HTMLElement | null;
    if (!scroller?.closest?.('[class*="messagesWrapper"]') || !onHere("heldbottom", excluded)) return;
    const bottom = scroller.scrollHeight - scroller.clientHeight;
    if (bottom - scroller.scrollTop > 40) scroller.scrollTop = bottom;
}

/** Gloves: Discord's keyboard shortcuts do nothing. True if this press was stopped. */
export function stopShortcut(event: KeyboardEvent, excluded: Excluded): boolean {
    if (!isShortcut(event) || !onHere("gloves", excluded)) return false;
    event.preventDefault();
    event.stopImmediatePropagation();
    return true;
}
