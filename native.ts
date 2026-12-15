/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The half that runs in Discord's main process. It lets the real-toy beta reach Intiface Central on this computer,
// and nothing further away, and keeps Windows pop-ups from showing messages while you're blindfolded.

import { ConnectSrc, CspPolicies } from "@main/csp";
import { BrowserWindow, IpcMainInvokeEvent, Notification } from "electron";

import { allowedUrl, CONNECTOR_IDS, ConnectorId } from "./core/addons";
import { DARK_TOAST } from "./core/dark";
import { readVersion, UPDATE_URL } from "./core/update";

CspPolicies["ws://127.0.0.1:*"] = ConnectSrc;
CspPolicies["ws://localhost:*"] = ConnectSrc;

let dark = false;
let watching = false;

/** Attached at the first blindfold, not while Discord is starting, where a fault would stop it from opening. */
function watchPopups() {
    if (watching) return;
    const { show } = Notification.prototype;
    Notification.prototype.show = function (this: Notification) {
        if (dark) {
            // Discord's own pop-ups are written as Windows toasts; anything else has a title and a text
            if (this.toastXml) this.toastXml = DARK_TOAST;
            else Object.assign(this, { title: "Discord", subtitle: "", body: "You're blindfolded." });
        }
        return show.call(this);
    };
    watching = true;
}

export function setDarkPopups(_: IpcMainInvokeEvent, on: boolean) {
    dark = on === true;
    if (dark) watchPopups();
}

/** how much of your timer is left, as a progress bar on the taskbar icon; anything outside 0 to 1 takes it off.
 *  A bar rather than an overlay icon, so it never covers Discord's own mention badge. */
export function setTaskbar(event: IpcMainInvokeEvent, share: number) {
    const valid = typeof share === "number" && share >= 0 && share <= 1;
    BrowserWindow.fromWebContents(event.sender)?.setProgressBar(valid ? share : -1);
}

// ---- the watchdog: only looked at, never changed ----

/**
 * What the watchdog leaves in its own folder: when it last touched its heartbeat, whether it is paused, and the last line
 * of its log. Read only: nothing is written, and nothing but those three small facts comes back.
 */
export async function watchdogStatus(_: IpcMainInvokeEvent): Promise<{ ok: boolean; beatAt?: number; paused?: boolean; last?: string; lastRestart?: string; }> {
    try {
        const { readFile, stat } = await import("fs/promises");
        const { join } = await import("path");
        const base = process.env.LOCALAPPDATA;
        if (!base) return { ok: false };
        const folder = join(base, "Discord-watchdog");
        const beatAt = await stat(join(folder, "heartbeat")).then(s => s.mtimeMs, () => undefined);
        const paused = await stat(join(folder, "pause")).then(() => true, () => false);
        const log = await readFile(join(folder, "watchdog.log"), "utf8").catch(() => "");
        const lines = log.trim().split(/\r?\n/);
        const last = lines.at(-1)?.slice(0, 160);
        const lastRestart = [...lines].reverse().find(line => /: restarted\b/.test(line))?.slice(0, 160);
        return { ok: true, beatAt, paused, last: last || undefined, lastRestart };
    } catch {
        return { ok: false };
    }
}

/** Whether Tailscale is connected: its network card has an address from Tailscale's own range. Nothing else is told. */
export async function tailscaleUp(_: IpcMainInvokeEvent): Promise<boolean | undefined> {
    try {
        const { networkInterfaces } = await import("os");
        return Object.entries(networkInterfaces()).some(([name, list]) => /tailscale|^utun/i.test(name) && (list ?? []).some(({ address }) => {
            const second = Number(/^100\.(\d+)\./.exec(address)?.[1]);
            return second >= 64 && second <= 127;
        }));
    } catch {
        return undefined;
    }
}

// ---- updates: one fixed address, read for one number ----

/** The newest version published on GitHub. Sends nothing about you, follows no redirect, and reads a small answer only. */
export async function updateCheck(_: IpcMainInvokeEvent): Promise<{ version?: string; error?: string; }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ADDON_TIMEOUT_MS);
    try {
        const response = await globalThis.fetch(UPDATE_URL, { method: "GET", headers: { accept: "text/plain" }, signal: controller.signal, redirect: "manual" });
        if (response.status !== 200 || !response.body) return { error: `GitHub answered ${response.status}` };
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let text = "";
        for (let total = 0; ;) {
            const { done, value } = await reader.read();
            if (done) break;
            total += value.length;
            if (total > 512 * 1024) {
                await reader.cancel();
                break;
            }
            text += decoder.decode(value, { stream: true });
        }
        const version = readVersion(text);
        return version ? { version } : { error: "no version found" };
    } catch (error) {
        return { error: (error as { name?: string; })?.name === "AbortError" ? "no answer in time" : "couldn't be reached" };
    } finally {
        clearTimeout(timer);
    }
}

// ---- addons: the one place a call to an outside service is made ----

const ADDON_TIMEOUT_MS = 10_000;
const ADDON_MAX_BYTES = 256 * 1024;
const ADDON_HEADERS = /^(authorization|accept|content-type|open-shock-token|user-agent)$/i;

export interface AddonAnswer { status: number; text: string; retryAfter?: number; error?: string; }

/**
 * Makes a call for an addon. The address is checked here again against that addon's own host and nothing else, only
 * three headers go through, a redirect is never followed, and an answer is read only up to a small size.
 * Whatever goes wrong comes back as a plain status 0 with a short reason, never the address or a key.
 */
export async function addonRequest(
    _: IpcMainInvokeEvent, id: string,
    req: { method?: string; url?: string; headers?: Record<string, string>; body?: string; } | undefined,
    wantBody = true
): Promise<AddonAnswer> {
    if (!(CONNECTOR_IDS as readonly string[]).includes(id)) return { status: 0, text: "", error: "unknown addon" };
    const url = typeof req?.url === "string" ? allowedUrl(id as ConnectorId, req.url) : null;
    if (!url) return { status: 0, text: "", error: "that address isn't allowed for this addon" };
    const method = req?.method === "POST" ? "POST" : "GET";
    const headers = Object.fromEntries(Object.entries(req?.headers ?? {}).filter(([name, value]) => ADDON_HEADERS.test(name) && typeof value === "string" && value.length <= 4100));
    const body = method === "POST" && typeof req?.body === "string" && req.body.length <= 8000 ? req.body : undefined;
    // a push is only ever sent, never read back: a server that isn't ntfy gets nothing of its answer
    const read = wantBody && id !== "ntfy";
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ADDON_TIMEOUT_MS);
    try {
        const response = await globalThis.fetch(url.href, { method, headers, body, signal: controller.signal, redirect: "manual" });
        let text = "";
        if (read && response.body) {
            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            for (let total = 0; ;) {
                const { done, value } = await reader.read();
                if (done) break;
                total += value.length;
                if (total > ADDON_MAX_BYTES) {
                    await reader.cancel();
                    break;
                }
                text += decoder.decode(value, { stream: true });
            }
        } else await response.body?.cancel();
        const retryAfter = Number(response.headers.get("retry-after"));
        return { status: response.status, text, ...Number.isFinite(retryAfter) && retryAfter > 0 ? { retryAfter } : {} };
    } catch (error) {
        // only a short code like ECONNREFUSED or ETIMEDOUT is added, never the address or anything sent
        const e = error as { name?: string; code?: unknown; cause?: { code?: unknown; }; };
        const code = [e?.cause?.code, e?.code].find(c => typeof c === "string" && /^[A-Z0-9_]{3,40}$/.test(c));
        return { status: 0, text: "", error: e?.name === "AbortError" ? "no answer in time" : `couldn't be reached${code ? ` (${code})` : ""}` };
    } finally {
        clearTimeout(timer);
    }
}
