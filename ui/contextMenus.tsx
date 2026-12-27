/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { NavContextMenuPatchCallback } from "@api/ContextMenu";
import { Channel, Guild, Message, User } from "@vencord/discord-types";
import { Menu, SelectedChannelStore, UserStore } from "@webpack/common";

import { ROLE_NAMES, roleOf, ROLES } from "../core/roles";
import { splitList } from "../core/text";
import { DEFAULT_PERMISSIONS, Permissions } from "../core/types";
import { notify } from "../engine";
import { giveRole, sendWelcome } from "../owner";
import { inviteButton, syncButton } from "../peer";
import { saveKeyholders, settings } from "../settings";
import { getState } from "../state";
import { QUICK, sendQuick } from "./quick";
import { openRemote } from "./Remote";

type ListSetting = "excludedPlaces" | "confinementChannels" | "petNameServers";

const PERMISSIONS: [keyof Permissions, string][] = [
    ["gag", "May gag me"],
    ["adjust", "May adjust gags and time"],
    ["release", "May release me"],
    ["lock", "May start a Strict lock"],
    ["helpless", "May start a Helpless lock"],
    ["punish", "May punish me"],
    ["rules", "May set rules"],
    ["restrain", "May restrain me at any time"],
    ["rename", "May set my pet name and status"],
    ["toys", "May use toys on me"],
    ["settings", "May change some of my settings"]
];

function UserMenu(user: User) {
    const { keyholders } = settings.store;
    const perms = keyholders[user.id];
    // who holds the keys can't change in the middle of a lock
    const disabled = !!getState().lock;
    const save = (next: Permissions | null) => {
        const { [user.id]: _, ...rest } = settings.store.keyholders;
        saveKeyholders(next ? { ...rest, [user.id]: next } : rest);
    };

    return (
        <Menu.MenuItem id="vc-voicebox-user" key="vc-voicebox-user" label="Voicebox">
            <Menu.MenuCheckboxItem
                id="vc-voicebox-keyholder"
                label="Keyholder"
                checked={!!perms}
                disabled={disabled}
                action={() => save(perms ? null : { ...DEFAULT_PERMISSIONS })}
            />
            {perms && PERMISSIONS.map(([key, label]) => (
                <Menu.MenuCheckboxItem
                    id={`vc-voicebox-perm-${key}`}
                    key={key}
                    label={label}
                    checked={perms[key]}
                    disabled={disabled}
                    action={() => save({ ...perms, [key]: !perms[key] })}
                />
            ))}
            {perms && ROLE_NAMES.map(role => (
                <Menu.MenuItem id={`vc-voicebox-role-${role}`} key={role} label={`Make them ${ROLES[role].label}`} disabled={disabled || roleOf(perms) === role} action={() => giveRole(user.id, role)} />
            ))}
            {perms && <Menu.MenuItem id="vc-voicebox-welcome" label="Send a welcome card" action={() => {
                const { ok, text } = sendWelcome(user.id);
                notify(text, ok ? "success" : "critical");
            }} />}
            <Menu.MenuItem id="vc-voicebox-sync" label="Sync their look (ask their plugin)" action={() => syncButton(user.id)} />
            {perms && <Menu.MenuItem id="vc-voicebox-invite" label="Invite their plugin to sync" action={() => inviteButton(user.id)} />}
        </Menu.MenuItem>
    );
}

function placeToggle(setting: ListSetting, id: string, label: string) {
    const list = splitList(settings.store[setting]);
    const checked = list.includes(id);
    return (
        <Menu.MenuCheckboxItem
            id={`vc-voicebox-${setting}`}
            key={`vc-voicebox-${setting}`}
            label={label}
            checked={checked}
            // a pet name server may still be added under a lock
            disabled={!!getState().lock && (setting !== "petNameServers" || checked)}
            action={() => {
                settings.store[setting] = (checked ? list.filter(x => x !== id) : [...list, id]).join(", ");
            }}
        />
    );
}

// settings.use sits before any return, so the ticks redraw as soon as something is toggled
const userMenu: NavContextMenuPatchCallback = (children, { user }: { user?: User; }) => {
    settings.use(["keyholders"]);
    if (!user || user.bot || user.id === UserStore.getCurrentUser().id) return;
    children.push(
        <Menu.MenuGroup key="vc-voicebox">
            {UserMenu(user)}
            <Menu.MenuItem id="vc-voicebox-remote" label="Send Voicebox command…" action={() => openRemote(user)} />
        </Menu.MenuGroup>
    );
};

const channelMenu: NavContextMenuPatchCallback = (children, { channel }: { channel?: Channel; }) => {
    settings.use(["excludedPlaces", "confinementChannels"]);
    if (!channel) return;
    children.push(
        <Menu.MenuGroup key="vc-voicebox-channel">
            {placeToggle("excludedPlaces", channel.id, "Never gag-lock this channel")}
            {placeToggle("confinementChannels", channel.id, "Confinement: may talk here")}
        </Menu.MenuGroup>
    );
};

const guildMenu: NavContextMenuPatchCallback = (children, { guild }: { guild?: Guild; }) => {
    settings.use(["excludedPlaces", "petNameServers"]);
    if (!guild) return;
    children.push(
        <Menu.MenuGroup key="vc-voicebox-guild">
            {placeToggle("excludedPlaces", guild.id, "Never gag-lock this server")}
            {placeToggle("petNameServers", guild.id, "Keyholders may set my pet name here")}
        </Menu.MenuGroup>
    );
};

/** On a message from somebody whose key you hold: commands to send them, right there. */
const messageMenu: NavContextMenuPatchCallback = (children, { message }: { message?: Message; }) => {
    settings.use(["wearers"]);
    const author = message?.author;
    if (!author || !(author.id in settings.store.wearers) || author.id === UserStore.getCurrentUser().id) return;
    const channelId = message.channel_id ?? SelectedChannelStore.getChannelId();
    children.push(
        <Menu.MenuGroup key="vc-voicebox-message">
            <Menu.MenuItem id="vc-voicebox-quick" label="Voicebox">
                {QUICK.map(([label, command]) => {
                    const id = `vc-voicebox-quick-${command.slice(1).split(" ")[0]}`;
                    return <Menu.MenuItem id={id} key={id} label={label} action={() => sendQuick(channelId, author.id, command)} />;
                })}
                <Menu.MenuItem id="vc-voicebox-quick-more" label="Send a command…" action={() => openRemote(author as unknown as User)} />
            </Menu.MenuItem>
        </Menu.MenuGroup>
    );
};

export const contextMenus = {
    "message": messageMenu,
    "user-context": userMenu,
    "channel-context": channelMenu,
    "guild-context": guildMenu
};
