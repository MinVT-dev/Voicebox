/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The web remote's own small server. It runs in Discord's main process, only while you have it switched on, answers only
// your own network, and knows two questions: what is on, and "this button was pressed". What a press does is decided in
// the plugin (webRemote.ts), never here.

import { IpcMainInvokeEvent } from "electron";
import type { IncomingMessage, Server, ServerResponse } from "http";

import { hostOk, KEY_PATTERN, ownNetwork, portOk, webHeaders, webPage } from "./core/webRemote";

/** one question from the page, waiting for the plugin to answer it */
export interface Asked { n: number; kind: "state" | "press"; id?: string; value?: number; }

/** a body can hold one button and one number, and nothing near this */
const BODY_LIMIT = 200;
const ANSWER_MS = 8000;
/** wrong keys from one address in a minute, after which it isn't listened to until that minute is over */
const WRONG_LIMIT = 10;
const WAITING_LIMIT = 20;

let server: Server | undefined;
let count = 0;
let queue: Asked[] = [];
let taker: ((asked: Asked[]) => void) | undefined;
let takerTimer: ReturnType<typeof setTimeout> | undefined;
const answers = new Map<number, (body: unknown) => void>();
const wrong = new Map<string, { n: number; until: number; }>();

function handOver() {
    if (!taker || !queue.length) return;
    clearTimeout(takerTimer);
    const give = taker;
    taker = undefined;
    give(queue.splice(0));
}

function readBody(request: IncomingMessage): Promise<Record<string, unknown> | null> {
    return new Promise(resolve => {
        let text = "";
        request.setEncoding("utf8");
        request.on("data", (part: string) => {
            text += part;
            if (text.length > BODY_LIMIT) {
                resolve(null);
                request.destroy();
            }
        });
        request.on("end", () => {
            try {
                const body = JSON.parse(text || "{}");
                resolve(body && typeof body === "object" && !Array.isArray(body) ? body : null);
            } catch {
                resolve(null);
            }
        });
        request.on("error", () => resolve(null));
    });
}

export async function webStart(_: IpcMainInvokeEvent, port: number, key: string): Promise<{ ok: boolean; port?: number; addresses?: string[]; error?: string; }> {
    await webStop(_);
    if (!portOk(port)) return { ok: false, error: "the port has to be a number from 1024 to 65535" };
    if (typeof key !== "string" || !KEY_PATTERN.test(key)) return { ok: false, error: "the key isn't right" };
    const { createServer } = await import("http");
    const { createHash, randomBytes, timingSafeEqual } = await import("crypto");
    const { networkInterfaces } = await import("os");
    const digest = (text: string) => createHash("sha256").update(text).digest();
    const expected = digest(key);

    const handle = async (request: IncomingMessage, response: ServerResponse) => {
        const nonce = randomBytes(16).toString("hex");
        const send = (status: number, type: string, body: string) => {
            if (response.writableEnded) return;
            response.writeHead(status, { ...webHeaders(nonce), "content-type": `${type}; charset=utf-8` });
            response.end(body);
        };
        const json = (status: number, body: unknown) => send(status, "application/json", JSON.stringify(body));
        const from = request.socket.remoteAddress ?? "";
        if (!ownNetwork(from) || !hostOk(request.headers.host, port)) return void request.socket.destroy();
        if (request.method === "GET" && request.url === "/") return send(200, "text/html", webPage(nonce));
        if (request.method !== "POST" || (request.url !== "/state" && request.url !== "/press")) return json(404, { error: "Not here." });

        const now = Date.now();
        const tries = wrong.get(from);
        if (tries && now < tries.until && tries.n >= WRONG_LIMIT) return json(429, { error: "Too many wrong keys. Wait a minute." });
        const given = request.headers["x-voicebox-key"];
        // compared in the same time however much of it is right
        if (typeof given !== "string" || !timingSafeEqual(digest(given), expected)) {
            if (wrong.size > 200) wrong.clear();
            wrong.set(from, tries && now < tries.until ? { ...tries, n: tries.n + 1 } : { n: 1, until: now + 60_000 });
            return json(403, { error: "This address isn't right, or it was changed. Ask for the new one." });
        }
        const body = await readBody(request);
        if (!body) return json(400, { error: "That can't be read." });
        if (answers.size >= WAITING_LIMIT) return json(429, { error: "Too many at once. Try again in a moment." });
        const n = ++count;
        const kind = request.url === "/state" ? "state" as const : "press" as const;
        const timer = setTimeout(() => answer({ error: "Discord isn't answering right now." }, 504), ANSWER_MS);
        const answer = (said: unknown, status = 200) => {
            clearTimeout(timer);
            answers.delete(n);
            // a press nobody took isn't carried out later, when it is no longer expected
            queue = queue.filter(asked => asked.n !== n);
            json(status, said);
        };
        answers.set(n, answer);
        queue.push({
            n, kind,
            ...typeof body.id === "string" ? { id: body.id.slice(0, 20) } : {},
            ...typeof body.value === "number" && Number.isFinite(body.value) ? { value: body.value } : {}
        });
        handOver();
    };

    return new Promise(resolve => {
        const made = createServer({ requestTimeout: 10_000, headersTimeout: 5_000 }, (request, response) => {
            handle(request, response).catch(() => request.socket.destroy());
        });
        made.maxConnections = 20;
        made.once("error", (error: { code?: string; }) => resolve({ ok: false, error: error?.code === "EADDRINUSE" ? "another program already uses that port" : "the page couldn't be opened" }));
        made.listen(port, "0.0.0.0", () => {
            server = made;
            made.on("error", () => { });
            const addresses = Object.values(networkInterfaces()).flat().filter(one => one && one.family === "IPv4" && !one.internal && ownNetwork(one.address)).map(one => one!.address);
            resolve({ ok: true, port, addresses: [...addresses, "127.0.0.1"] });
        });
    });
}

export async function webStop(_: IpcMainInvokeEvent): Promise<void> {
    const open = server;
    server = undefined;
    queue = [];
    for (const answer of [...answers.values()]) answer({ error: "The remote was switched off." });
    clearTimeout(takerTimer);
    taker?.([]);
    taker = undefined;
    if (!open) return;
    await new Promise<void>(resolve => {
        open.close(() => resolve());
        open.closeAllConnections();
    });
}

/** What the page asked since the last time: waits for something, but never long, so a reloaded Discord starts afresh. */
export function webTake(_: IpcMainInvokeEvent): Promise<Asked[]> {
    clearTimeout(takerTimer);
    taker?.([]);
    taker = undefined;
    if (!server) return Promise.resolve([]);
    return new Promise(resolve => {
        taker = resolve;
        takerTimer = setTimeout(() => {
            if (taker !== resolve) return;
            taker = undefined;
            resolve([]);
        }, 10_000);
        handOver();
    });
}

export function webAnswer(_: IpcMainInvokeEvent, n: number, body: unknown): void {
    answers.get(n)?.(body);
}
