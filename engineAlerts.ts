/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Telling you and your keyholders: notices on your screen, the alert account, summaries and the live card.

import { showNotification } from "@api/Notifications";
import { Logger } from "@utils/Logger";
import { ChannelStore, RestAPI, showToast } from "@webpack/common";

import { onAlert, pushesOn, pushEverywhere } from "./addons";
import {
    alertKind, alertText, dayKey, drain, emptyOutbox, enqueue, inQuiet, isMuted, Outbox, pushLog, summaryDue, validAccount
} from "./core/alerts";
import { plainText } from "./core/format";
import { voiced } from "./core/fx";
import { statusCard, todayCard } from "./core/help";
import { VERSION } from "./core/types";
import { placeOf } from "./engineConfig";
import { internalMarks, internalRequest } from "./guard";
import { postOwn } from "./send";
import { settings } from "./settings";
import { getState, setState } from "./state";
import { deviceStatus } from "./toyDevice";

const logger = new Logger("Voicebox");

export function notify(text: string, variant: "default" | "success" | "critical" = "default") {
    showToast({ text: `Voicebox: ${text}`, variant });
    // a toast is for the screen in front of you; the second account only hears of it when it asked for everything
    sendAlert("Voicebox", text, "all");
}

/** what the plugin says about itself never comes from the collar */
const OWN_TITLES = new Set(["What's new", "Addons", "Settings", "Safeword", "Started"]);

export function alertUser(title: string, body: string) {
    const shown = title === "What's new" ? `V${VERSION} is on. Type !whatsnew in a chat to read what changed.` : plainText(body);
    // a collar with a voice speaks on this screen only; alerts and addons get the plain words
    const said = OWN_TITLES.has(title) ? { title, body: shown } : voiced(getState(), title, shown, Date.now());
    showNotification({ title: `Voicebox: ${said.title}`, body: said.body });
    sendAlert(title, body, "important");
    // what an addon says about itself is not an event for the addons
    if (title !== "Addons") onAlert(title, body);
}

/** alerts waiting to go to the second account, and the chat that is open with it */
let outbox: Outbox = emptyOutbox();
let alertLog: { at: number; text: string; }[] | undefined;
let alertChannel: { account: string; id: string; } | undefined;
let toldUnreachable = false;
let wereOff = false;

/** Switching alerts off drops the ones still waiting. What is sent even then, like the morning summary, comes after this. */
function dropWhenOff() {
    const off = settings.store.alertLevel === "off";
    if (off && !wereOff) outbox = { ...outbox, pending: [], held: [] };
    wereOff = off;
}

/** Queues an alert for your second account as a message, when you set one up and it asked for this much. */
function sendAlert(title: string, body: string, level: "important" | "all", forced = false) {
    const { alertAccount, alertLevel } = settings.store;
    // alerts go to a second account, to a phone through ntfy, or both
    if (!validAccount(alertAccount) && !pushesOn()) return;
    if (!forced && (alertLevel === "off" || (alertLevel !== "all" && level === "all"))) return;
    if (!forced && isMuted(settings.store.alertMuted, alertKind(title, body))) return;
    dropWhenOff();
    outbox = enqueue(outbox, alertText(title, body));
    alertLog = pushLog(alertLog ?? getState().alertLog, Date.now(), body ? `${title}: ${body}` : title);
    flushAlerts();
}

/** Sends what is due: quiet hours hold alerts back, and a flood is merged. */
export function flushAlerts(now = Date.now()) {
    dropWhenOff();
    const step = drain(outbox, now, inQuiet(settings.store.alertQuiet, new Date(now)));
    outbox = step.box;
    for (const text of step.send) void deliverAlert(text);
}

/** The alert log is written down with the rest of your state, once in a while, so a burst never rewrites it again and again. */
export function syncAlertLog() {
    if (alertLog && alertLog !== getState().alertLog) setState({ ...getState(), alertLog });
}

/** The chat with your second account, opened if it isn't yet. Throws when it can't be. */
async function alertChat(): Promise<string | undefined> {
    const account = settings.store.alertAccount;
    if (!validAccount(account)) return undefined;
    let id = alertChannel?.account === account ? alertChannel.id : ChannelStore.getDMFromUserId(account);
    if (!id) {
        const response = await (RestAPI as any).post(internalRequest({ url: "/users/@me/channels", body: { recipient_id: account } }));
        id = response?.body?.id;
    }
    if (id) alertChannel = { account, id };
    return id;
}

/** The morning summary: what is going on, sent once a day in the hour you chose. */
export function sendSummaryIfDue(now = Date.now()) {
    if (!summaryDue(settings.store.alertSummaryHour, getState().summaryDay, now)) return;
    setState({ ...getState(), summaryDay: dayKey(now) });
    sendAlert("Good morning", todayCard(getState(), now), "important", true);
}

/** the live card: one message, posted without a buzz and then edited, at most once a minute and only when it changed */
const LIVE_MS = 60_000;
let liveCard: { channelId?: string; messageId?: string; at: number; content?: string; } | undefined;

export async function refreshLiveCard(now = Date.now()) {
    if (!settings.store.alertLive || !validAccount(settings.store.alertAccount) || (liveCard && now - liveCard.at < LIVE_MS)) return;
    // marked first, so a slow answer can't start a second one
    liveCard = { ...liveCard, at: now };
    try {
        const channelId = await alertChat();
        if (!channelId) return;
        const toy = settings.store.alertLiveToy && settings.store.toyDevice ? `\n🧸 Toy device: ${deviceStatus()}` : "";
        const content = `📌 **Live status**\n${statusCard(getState(), placeOf(channelId), now)}${toy}`.slice(0, 1900);
        if (content === liveCard.content && liveCard.channelId === channelId) return;
        internalMarks.add(channelId, content, now);
        if (liveCard.messageId && liveCard.channelId === channelId) {
            await (RestAPI as any).patch(internalRequest({ url: `/channels/${channelId}/messages/${liveCard.messageId}`, body: { content } }));
            liveCard = { ...liveCard, content };
        } else {
            const response = await (RestAPI as any).post(internalRequest({
                url: `/channels/${channelId}/messages`,
                body: { content, flags: 4096, nonce: `${now}${Math.floor(Math.random() * 1000)}`, allowed_mentions: { parse: [], replied_user: false } }
            }));
            liveCard = { channelId, messageId: response?.body?.id, at: now, content };
        }
    } catch (error) {
        logger.warn("Could not update the live card", error);
    }
}

async function deliverAlert(text: string) {
    // the phone push never waits for the second account's chat, and neither one can stop the other
    pushEverywhere(text);
    if (!validAccount(settings.store.alertAccount)) return;
    try {
        const id = await alertChat();
        if (!id) return;
        postOwn(id, text);
    } catch (error) {
        logger.warn("Could not send an alert to your second account", error);
        // told on its own, not through notify(), which would try to send this alert there too
        if (!toldUnreachable) showToast({ text: "Voicebox: Your second account couldn't be reached. Open a chat with it once, then try /gag alerttest.", variant: "critical" });
        toldUnreachable = true;
    }
}

/** One test alert, so you can see it arrives. */
export function testAlert(): string {
    if (!validAccount(settings.store.alertAccount) && !pushesOn()) return "Put your second account's id in the plugin settings first (Alerts), or switch on the ntfy addon.";
    sendAlert("Test", "If you can read this, alerts reach this account.", "important", true);
    return settings.store.alertLevel === "off" ? "Test alert sent. Alerts are switched off, so only this one goes." : "Test alert sent.";
}

/** Starts afresh: nothing waiting, nothing remembered. */
export function forgetAlerts() {
    outbox = emptyOutbox();
    alertChannel = undefined;
    alertLog = undefined;
    toldUnreachable = wereOff = false;
    liveCard = undefined;
}
