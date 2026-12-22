/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Logger } from "@utils/Logger";
import { RestAPI } from "@webpack/common";

import { classify, createMarks, GuardDeps, guardRequest, Method, Verdict } from "./core/network";

const logger = new Logger("Voicebox");
const METHODS: Method[] = ["post", "patch", "put", "del"];

/** text our gags produced */
export const marks = createMarks();
/** the plugin's own replies, which no gag, rule or confinement applies to */
export const internalMarks = createMarks(60_000);

/** Requests the plugin makes itself. Only code holding the very object can get one past the guard. */
const internalRequests = new WeakSet<object>();
export function internalRequest<T extends object>(data: T): T {
    internalRequests.add(data);
    return data;
}

export interface GuardHooks {
    deps(): Omit<GuardDeps, "isMarked">;
    isAnythingActive(): boolean;
    /** the check itself failed, so what it should have gagged is stopped instead */
    onFailed(): void;
    onBlocked(reason: string, penalty?: "blocked"): void;
}

const wrappers: Partial<Record<Method, Function>> = {};
const originals: Partial<Record<Method, Function>> = {};
const nonces = new Set<string>();
let hooks: GuardHooks | null = null;
let seenRequests = 0;

function rememberNonce(data: any) {
    const field = data?.fields?.find((f: any) => f.name === "payload_json");
    const nonce = data?.body?.nonce ?? (field && JSON.parse(field.value).nonce);
    if (nonce == null) return;
    nonces.add(String(nonce));
    if (nonces.size > 500) nonces.delete(nonces.values().next().value!);
}

/** messages this client has just edited itself */
const edits = new Map<string, number>();
const EDIT_MEMORY_MS = 30_000;

function rememberEdit(method: Method, data: any) {
    const route = typeof data?.url === "string" ? classify(method, data.url) : null;
    if (route?.kind !== "edit") return;
    edits.set(route.messageId!, Date.now());
    if (edits.size > 300) edits.delete(edits.keys().next().value!);
}

export const sawEdit = (messageId: string) => Date.now() - (edits.get(messageId) ?? 0) < EDIT_MEMORY_MS;

function decide(method: Method, data: any): Verdict {
    const active = hooks!;
    try {
        const deps = active.deps();
        return guardRequest(method, data, {
            ...deps,
            isMarked: (channelId, content) => marks.has(channelId, content, deps.now),
            process: message => {
                if (internalMarks.has(message.place.channelId, message.content, deps.now)) return { action: "pass", content: message.content };
                const decision = deps.process(message);
                // marked so that a retry, or a second wrapper, does not gag or count it twice
                if (decision.action === "gag" || (decision.action === "pass" && decision.counted))
                    marks.add(message.place.channelId, decision.content, deps.now);
                return decision;
            }
        });
    } catch (error) {
        logger.error("Network guard failed", error);
        // fail closed for anything carrying words while a gag is on, open for everything else
        const route = typeof data?.url === "string" ? classify(method, data.url) : null;
        if (!route || !active.isAnythingActive()) return { allow: true, data };
        active.onFailed();
        return { allow: false, reason: "This couldn't be gagged, so it wasn't sent." };
    }
}

function wrap(method: Method) {
    const api = RestAPI as any;
    const original: Function = api[method];

    const wrapper = function (data: any, ...rest: any[]) {
        if (!hooks) return original.call(api, data, ...rest);
        seenRequests++;

        const own = !!data && typeof data === "object" && internalRequests.has(data);
        const verdict: Verdict = own ? { allow: true, data } : decide(method, data);
        if (verdict.allow) {
            try {
                rememberNonce(verdict.data);
                rememberEdit(method, verdict.data);
            } catch (error) {
                logger.warn("Could not read a nonce", error);
            }
            return original.call(api, verdict.data, ...rest);
        }

        if (verdict.silent) {
            const done = { ok: true, status: 204, headers: {}, body: {}, text: "" };
            const callback = rest.find(arg => typeof arg === "function");
            if (callback) setTimeout(() => callback(done), 0);
            return Promise.resolve(done);
        }
        hooks.onBlocked(verdict.reason, verdict.penalty);
        const response = { ok: false, status: 403, headers: {}, body: { code: 0, message: verdict.reason }, text: verdict.reason };
        // Discord calls some requests with a callback and some as promises
        const callback = rest.find(arg => typeof arg === "function");
        if (callback) setTimeout(() => callback(response), 0);
        const rejected = Promise.reject(response);
        rejected.catch(() => { });
        return rejected;
    };

    originals[method] = original;
    wrappers[method] = wrapper;
    api[method] = wrapper;
}

export function installGuard(newHooks: GuardHooks) {
    hooks = newHooks;
    METHODS.forEach(ensureMethod);
}

function ensureMethod(method: Method) {
    try {
        if ((RestAPI as any)[method] !== wrappers[method]) wrap(method);
    } catch (error) {
        logger.error(`Could not attach the network guard to ${method}`, error);
    }
}

/** Puts the guard back if something replaced it. Returns false when it had come off. */
export function ensureGuard(): boolean {
    if (!hooks) return false;
    const wasAttached = isGuardAttached();
    METHODS.forEach(ensureMethod);
    return wasAttached;
}

export function isGuardAttached(): boolean {
    try {
        return !!hooks && METHODS.every(m => (RestAPI as any)[m] === wrappers[m]);
    } catch {
        return false;
    }
}

export const guardRequestCount = () => seenRequests;
export const sawNonce = (nonce: string) => nonces.has(nonce);

export function uninstallGuard() {
    // a wrapper somebody else has since wrapped stays in the chain, passing straight through
    hooks = null;
    for (const method of METHODS) {
        if (wrappers[method] && (RestAPI as any)[method] === wrappers[method]) (RestAPI as any)[method] = originals[method];
        delete wrappers[method];
    }
    marks.clear();
    internalMarks.clear();
}
