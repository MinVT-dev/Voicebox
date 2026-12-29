/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// What other people see: the pet name, the status collar and the control board. Whatever is changed
// is noted first, so it can be put back.

import { getUserSettingLazy } from "@api/UserSettings";
import { Logger } from "@utils/Logger";
import { ChannelStore, GuildMemberStore, RestAPI, UserStore } from "@webpack/common";

import { effectiveBlockers } from "./core/events";
import { fxOn } from "./core/fx";
import { boardText } from "./core/help";
import { splitList } from "./core/text";
import { internalRequest } from "./guard";
import { settings } from "./settings";
import { getState, setState } from "./state";

const logger = new Logger("Voicebox");
const NAME_GAP_MS = 3000;
const STATUS_GAP_MS = 10_000;
const RETRY_MS = 60_000;

const CustomStatus = getUserSettingLazy<any>("status", "customStatus");
const OnlineStatus = getUserSettingLazy<string>("status", "status");
const BIO_GAP_MS = 10_000;

let running = false;
let nameTimer: ReturnType<typeof setTimeout> | undefined;
let statusTimer: ReturnType<typeof setTimeout> | undefined;
let bioTimer: ReturnType<typeof setTimeout> | undefined;
let lastName = 0;
let lastStatus = 0;
let lastBio = 0;
/** the bio last sent, so it isn't sent again on every sync */
let sentBio: string | undefined;
/** how you looked when the display stand went on: a change by hand is put back. Never saved, so a restart looks again */
let posed: { status: any; presence?: string; } | undefined;
/** what was last asked for per server, so a change that doesn't take isn't repeated at once */
const asked = new Map<string, { nick: string; at: number; }>();

export const startIdentity = () => void (running = true);

export function stopIdentity() {
    running = false;
    clearTimeout(nameTimer);
    clearTimeout(statusTimer);
    clearTimeout(bioTimer);
    nameTimer = statusTimer = bioTimer = undefined;
    lastName = lastStatus = lastBio = 0;
    sentBio = undefined;
    posed = undefined;
    boardTimers.forEach(clearTimeout);
    boardTimers.clear();
}

/** Brings the nickname and status in line with what's worn, a step at a time. */
export function syncIdentity() {
    if (!running) return;
    nameTimer ??= setTimeout(syncName, Math.max(0, lastName + NAME_GAP_MS - Date.now()));
    statusTimer ??= setTimeout(syncStatus, Math.max(0, lastStatus + STATUS_GAP_MS - Date.now()));
    bioTimer ??= setTimeout(syncBio, Math.max(0, lastBio + BIO_GAP_MS - Date.now()));
}

/** Online, idle or do not disturb, while a keyholder keeps it; yours again afterwards. */
async function syncPresence() {
    const { presence, presenceBefore } = getState();
    if (!OnlineStatus || (!presence && !presenceBefore)) return;
    const current = OnlineStatus.getSetting();
    if (presence) {
        if (!presenceBefore) setState({ ...getState(), presenceBefore: current || "online" });
        if (current !== presence) await OnlineStatus.updateSetting(presence);
        return;
    }
    await OnlineStatus.updateSetting(presenceBefore!);
    setState({ ...getState(), presenceBefore: undefined });
}

/** On a display stand your status stays as it was. One a keyholder keeps for you is looked after elsewhere. */
async function holdPose() {
    const state = getState();
    if (!fxOn(state, "display", Date.now())) {
        posed = undefined;
        return;
    }
    const status = CustomStatus?.getSetting(), presence = OnlineStatus?.getSetting();
    if (!posed) {
        posed = { status, presence };
        return;
    }
    if (OnlineStatus && !state.presence && !state.presenceBefore && posed.presence && presence !== posed.presence) await OnlineStatus.updateSetting(posed.presence);
    const over = Number(posed.status?.expiresAtMs ?? 0);
    // one that ran out by itself is let go
    if (over && over <= Date.now()) posed.status = status;
    if (!CustomStatus || wantedStatus() !== undefined || state.statusBefore || (status?.text ?? "") === (posed.status?.text ?? "")) return;
    lastStatus = Date.now();
    await CustomStatus.updateSetting(posed.status ?? undefined);
}

/** "About me". Yours is read first, and without it nothing is changed. */
async function syncBio() {
    bioTimer = undefined;
    try {
        const { bioText, bioBefore } = getState();
        const me = UserStore.getCurrentUser()?.id;
        if (!me || (bioText === undefined && bioBefore === undefined) || (bioText !== undefined && bioText === sentBio)) return;
        const write = (bio: string) => (RestAPI as any).patch(internalRequest({ url: "/users/%40me/profile", body: { bio } }));
        lastBio = Date.now();

        if (bioText === undefined) {
            await write(bioBefore!);
            sentBio = undefined;
            setState({ ...getState(), bioBefore: undefined });
            return;
        }
        if (bioBefore === undefined) {
            const response = await (RestAPI as any).get({ url: `/users/${me}/profile` });
            const own = response?.body?.user_profile?.bio ?? response?.body?.user?.bio;
            if (typeof own !== "string") return logger.warn("Could not read your bio, so it was left alone");
            setState({ ...getState(), bioBefore: own });
        }
        sentBio = bioText;
        await write(bioText);
    } catch (error) {
        sentBio = undefined;
        logger.warn("Could not change your bio", error);
    }
}

function setNick(guildId: string, nick: string) {
    const last = asked.get(guildId);
    if (last && last.nick === nick && Date.now() - last.at < RETRY_MS) return false;
    asked.set(guildId, { nick, at: Date.now() });
    lastName = Date.now();
    const request = (RestAPI as any).patch(internalRequest({ url: `/guilds/${guildId}/members/@me`, body: { nick: nick || null } }));
    Promise.resolve(request).catch(error => logger.warn("Could not change a nickname", error));
    return true;
}

/** why an ID can't be a pet name server: only a server has a nickname of your own to change */
export function notAServer(id: string): string | undefined {
    const channel = ChannelStore.getChannel(id);
    if (!channel) return;
    return channel.guild_id
        ? `That's a channel in a server, not the server itself. Use the server's ID: \`${channel.guild_id}\`.`
        : "That's a group chat or a direct chat. Only servers have a nickname of your own to change (Discord lets a group chat nickname be set only as someone is added), so it can't be a pet name server.";
}

function syncName() {
    nameTimer = undefined;
    try {
        const state = getState();
        const me = UserStore.getCurrentUser()?.id;
        if (!me) return;

        const servers = splitList(settings.store.petNameServers).filter(id => !notAServer(id));
        // a server taken off the list gets its old nickname back
        const dropped = state.petName && Object.keys(state.nickBefore ?? {}).find(guildId => !servers.includes(guildId));
        if (dropped) {
            if (!setNick(dropped, state.nickBefore![dropped])) return;
            const { [dropped]: _, ...rest } = state.nickBefore!;
            setState({ ...getState(), nickBefore: Object.keys(rest).length ? rest : undefined });
            return syncIdentity();
        }

        if (state.petName) {
            for (const guildId of servers) {
                const current: string = GuildMemberStore.getMember(guildId, me)?.nick ?? "";
                if (current === state.petName) continue;
                const before = getState().nickBefore ?? {};
                if (!(guildId in before)) setState({ ...getState(), nickBefore: { ...before, [guildId]: current } });
                if (setNick(guildId, state.petName)) return syncIdentity();
            }
            return;
        }

        const entry = Object.entries(state.nickBefore ?? {})[0];
        if (!entry) return;
        const [guildId, previous] = entry;
        if (!setNick(guildId, previous)) return;
        const { [guildId]: _, ...rest } = getState().nickBefore!;
        const more = Object.keys(rest).length > 0;
        setState({ ...getState(), nickBefore: more ? rest : undefined });
        if (more) syncIdentity();
    } catch (error) {
        logger.error("Could not sync the pet name", error);
    }
}

/**
 * "Owned by name since date". The name is the account name first seen for that keyholder, never a
 * display name, which they could fill with any words they like.
 */
function ownedLine(holder: string, since?: number, ...co: (string | undefined)[]): string {
    const nameOf = (id: string) => settings.store.keyholderNames?.[id]?.[0] ?? UserStore.getUser(id)?.username ?? "my keyholder";
    const names = [holder, ...co.filter(Boolean) as string[]].map(nameOf).join(" and ");
    const date = since ? ` since ${new Date(since).toISOString().slice(0, 10)}` : "";
    return `Owned by ${names}${date}`;
}

/** undefined: the status is yours, leave it alone */
function wantedStatus(): string | undefined {
    const state = getState();
    // this collar's date: with two owners, each one's own history may differ
    if (state.owned && state.collar) return ownedLine(state.collar, state.collarDays?.[state.collar]?.since ?? state.collarStart, state.collarCo, state.collarCo2);
    if (state.statusText) return state.statusText;
    const collar = settings.store.statusCollarText.trim();
    if (collar && (state.lock || state.collar)) {
        const owner = [state.collar, state.collarCo, state.collarCo2].map(id => id && UserStore.getUser(id)?.username).filter(Boolean).join(" and ");
        return collar.replaceAll("{owner}", owner || "my keyholder").slice(0, 128);
    }
    // a lock that blocks profile changes keeps whatever the status was when it started
    if (state.lock && effectiveBlockers(state, Date.now(), true).includes("profile")) {
        const before = state.statusBefore ? state.statusBefore.value : CustomStatus?.getSetting();
        return (before as any)?.text ?? "";
    }
    return undefined;
}

async function syncStatus() {
    statusTimer = undefined;
    try {
        await syncPresence();
        await holdPose();
    } catch (error) {
        logger.error("Could not sync your online status", error);
    }
    try {
        const state = getState();
        const wanted = wantedStatus();
        // with nothing to change and nothing to put back, the status is never even read
        if (!CustomStatus || (wanted === undefined && !state.statusBefore)) return;
        const current = CustomStatus.getSetting();

        if (wanted === undefined) {
            if (!state.statusBefore) return;
            lastStatus = Date.now();
            await CustomStatus.updateSetting(state.statusBefore.value ?? undefined);
            setState({ ...getState(), statusBefore: undefined });
            return;
        }
        if (!state.statusBefore) setState({ ...getState(), statusBefore: { value: current ?? null } });
        if ((current?.text ?? "") === wanted) return;
        lastStatus = Date.now();
        await CustomStatus.updateSetting(wanted ? { emojiId: "0", emojiName: "", expiresAtMs: "0", ...current, text: wanted } : undefined);
    } catch (error) {
        logger.error("Could not sync the status", error);
    }
}

// ---- the control board ----

const boardTimers = new Set<ReturnType<typeof setTimeout>>();

/** Posts the board and puts its buttons on it, slowly enough not to trip Discord's limits. */
export async function postBoard(channelId: string, emojis: string[]) {
    try {
        const body = { content: boardText(getState(), Date.now()), nonce: String(Date.now()), allowed_mentions: { parse: [] } };
        const response = await (RestAPI as any).post(internalRequest({ url: `/channels/${channelId}/messages`, body }));
        const id = response?.body?.id;
        if (!id) return;
        emojis.forEach((emoji, i) => {
            const timer = setTimeout(() => {
                boardTimers.delete(timer);
                const url = `/channels/${channelId}/messages/${id}/reactions/${encodeURIComponent(emoji)}/@me`;
                Promise.resolve((RestAPI as any).put(internalRequest({ url }))).catch(error => logger.warn("Could not add a board button", error));
            }, 700 * (i + 1));
            boardTimers.add(timer);
        });
    } catch (error) {
        logger.warn("Could not post the board", error);
    }
}

export function updateBoard(channelId: string, messageId: string) {
    const body = { content: boardText(getState(), Date.now()), allowed_mentions: { parse: [] } };
    const request = (RestAPI as any).patch(internalRequest({ url: `/channels/${channelId}/messages/${messageId}`, body }));
    Promise.resolve(request).catch(error => logger.warn("Could not update the board", error));
}
