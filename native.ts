/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The half that runs in Discord's main process. It lets the real-toy beta reach Intiface Central on this computer,
// and nothing further away, and keeps Windows pop-ups from showing messages while you're blindfolded.

import { ConnectSrc, CspPolicies } from "@main/csp";
import { app, BrowserWindow, IpcMainInvokeEvent, Notification } from "electron";

import { allowedUrl, CONNECTOR_IDS, ConnectorId } from "./core/addons";
import { DARK_TOAST } from "./core/dark";
import { connectPacket, GOODBYE, mqttAddress, MqttMessage, mqttTopicOk, publishPacket, readWelcome } from "./core/mqtt";
import { cleanVersion, NOTES_URL, notesFor, readVersion, REPO, UPDATE_URL } from "./core/update";

// the web remote's server, which is a file of its own
export { webAnswer, webStart, webStop, webTake } from "./webServer";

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

/** One small text file from the repository, or nothing. */
async function repoFile(address: string, limit: number): Promise<string> {
    const response = await globalThis.fetch(address, { headers: { accept: "text/plain" }, signal: AbortSignal.timeout(ADDON_TIMEOUT_MS), redirect: "manual" });
    if (response.status !== 200) return "";
    return (await response.text()).slice(0, limit);
}

/** What a version's part of the changelog says. The address is fixed; the version only picks the part. */
export async function updateNotes(_: IpcMainInvokeEvent, version: string): Promise<string[]> {
    if (!cleanVersion(version)) return [];
    try {
        return notesFor(await repoFile(NOTES_URL, 200_000), version);
    } catch {
        return [];
    }
}

let updating = false;

/** what is being done right now, for the panel to show while it waits */
let step: { name: string; since: number; } | undefined;
const doing = (name: string) => { step = { name, since: Date.now() }; };
export const updateProgress = (_: IpcMainInvokeEvent): { name: string; since: number; } | undefined => step;

const run = async (file: string, args: string[], cwd: string, timeout = 60_000): Promise<string> => {
    const { execFile } = await import("child_process");
    return new Promise((resolve, reject) => execFile(file, args, { cwd, timeout, windowsHide: true, maxBuffer: 4 << 20 },
        (error, stdout, stderr) => error ? reject(Object.assign(error, { said: `${stderr}\n${stdout}` })) : resolve(stdout.trim())));
};

/** where Vencord's source is, and this plugin's folder in it, when they stand beside the build */
async function whereItIs(): Promise<{ root: string; folder?: string; }> {
    const { readdir, readFile } = await import("fs/promises");
    const { join } = await import("path");
    const root = join(__dirname, "..");
    const plugins = join(root, "src", "userplugins");
    let folder: string | undefined;
    for (const name of await readdir(plugins).catch(() => [] as string[])) {
        const source = await readFile(join(plugins, name, "index.tsx"), "utf8").catch(() => "");
        if (/name: "Voicebox"/.test(source)) folder = join(plugins, name);
    }
    return { root, folder };
}

const NO_SOURCE = "Vencord's source isn't on this computer beside its build, so it can't be built from here.";

/** Builds Vencord. Returns nothing when it worked, else what went wrong, without anything about where it is on the disk. */
async function build(root: string): Promise<string | undefined> {
    doing("Building Vencord");
    try {
        await run("node", ["scripts/build/build.mjs"], root, 180_000);
        return undefined;
    } catch (error) {
        const said = String((error as { said?: string; }).said ?? "");
        const line = /\[ERROR\] ([^\n]+)/.exec(said)?.[1] ?? /^\w*Error: ([^\n]+)/m.exec(said)?.[1] ?? "it gave no reason";
        return line.replace(/(?:[A-Za-z]:)?[\\/](?:[^\s"'\\/]+[\\/])+/g, "").slice(0, 200);
    }
}

/** One thing at a time, and the step is cleared however it ends. */
async function alone(work: () => Promise<string>, failed: string): Promise<string> {
    if (updating) return "An update is already running.";
    updating = true;
    try {
        return await work();
    } catch {
        return failed;
    } finally {
        updating = false;
        step = undefined;
    }
}

/**
 * Updates a git install: finds this plugin's own folder, checks that it came from its own repository and that nothing in
 * it was changed by hand, takes the new files (forward only) and builds Vencord. Nothing it runs comes from the caller.
 */
export const updateInstall = (_: IpcMainInvokeEvent): Promise<string> => alone(async () => {
    const { stat } = await import("fs/promises");
    const { join } = await import("path");
    doing("Looking at your copy");
    const { root, folder } = await whereItIs();
    if (!folder) return NO_SOURCE;
    if (!await stat(join(folder, ".git")).then(() => true, () => false)) return "This isn't a git install: download the new version and replace the folder, as UPDATING.md shows.";
    const origin = await run("git", ["remote", "get-url", "origin"], folder).catch(() => "");
    if (!REPO.test(origin)) return "This copy doesn't come from the Voicebox repository, so it is left alone.";
    if (await run("git", ["status", "--porcelain"], folder)) return "Files in this copy were changed by hand, so it is left alone. UPDATING.md shows how to keep or drop them.";
    const before = await run("git", ["rev-parse", "HEAD"], folder);
    doing("Getting the new files");
    await run("git", ["pull", "--ff-only"], folder, 120_000);
    if (await run("git", ["rev-parse", "HEAD"], folder) === before) return "Already the newest version.";
    const wrong = await build(root);
    return wrong ? `The new files are here, but building didn't work: ${wrong}. Run "pnpm build" in the Vencord folder, then restart Discord.` : "Updated. Restart Discord to use it.";
}, "The update didn't work. UPDATING.md shows how to do it by hand.");

/** Builds the files as they are now, for a copy that was changed or replaced by hand. Fetches nothing. */
export const updateBuild = (_: IpcMainInvokeEvent): Promise<string> => alone(async () => {
    doing("Looking at your copy");
    const { root, folder } = await whereItIs();
    if (!folder) return NO_SOURCE;
    const wrong = await build(root);
    return wrong ? `Building didn't work: ${wrong}. What runs now stays as it is.` : "Built. Restart Discord to use it.";
}, "Building didn't work. What runs now stays as it is.");

// ---- what Discord's own processes use ----

export function processUsage(_: IpcMainInvokeEvent): { pid: number; kind: string; cpuSeconds?: number; memoryKb: number; }[] {
    return app.getAppMetrics().map(({ pid, type, cpu, memory }) => ({
        pid, kind: type, cpuSeconds: (cpu as { cumulativeCPUUsage?: number; }).cumulativeCPUUsage, memoryKb: memory.workingSetSize
    }));
}

// ---- MQTT: publish and leave ----

/** Publishes a few small messages to your own broker. It never subscribes, and what a broker says is only read as yes or no. */
export async function mqttPublish(_: IpcMainInvokeEvent, broker: string, login: { user?: string; password?: string; } | undefined, messages: MqttMessage[]): Promise<{ ok: boolean; error?: string; }> {
    const to = typeof broker === "string" ? mqttAddress(broker) : null;
    if (!to) return { ok: false, error: "that address isn't allowed" };
    const fine = Array.isArray(messages) && messages.length <= 5 && messages.every(m => typeof m?.topic === "string" && mqttTopicOk(m.topic) && typeof m.payload === "string" && m.payload.length <= 4000);
    if (!fine) return { ok: false, error: "that can't be published" };
    const connect = (to.tls ? (await import("tls")).connect : (await import("net")).connect) as (options: object) => import("net").Socket;
    return new Promise(resolve => {
        const socket = connect({ host: to.host, port: to.port, ...to.tls ? { servername: to.host } : {} });
        let done = false;
        const end = (result: { ok: boolean; error?: string; }) => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            if (!result.ok) socket.destroy();
            resolve(result);
        };
        const timer = setTimeout(() => end({ ok: false, error: "no answer in time" }), ADDON_TIMEOUT_MS);
        const text = (value: unknown) => typeof value === "string" && value.length <= 200 ? value : undefined;
        socket.once(to.tls ? "secureConnect" : "connect", () => socket.write(connectPacket(`voicebox-${process.pid}`, text(login?.user), text(login?.password))));
        socket.once("data", (bytes: Buffer) => {
            const refused = readWelcome(bytes);
            if (refused) return end({ ok: false, error: refused });
            messages.forEach(message => socket.write(publishPacket(message)));
            socket.end(GOODBYE, () => end({ ok: true }));
        });
        socket.on("error", (error: { code?: string; }) => end({ ok: false, error: `couldn't be reached${/^[A-Z_]{3,40}$/.test(error?.code ?? "") ? ` (${error.code})` : ""}` }));
        socket.once("close", () => end({ ok: false, error: "the broker closed the connection" }));
    });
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
