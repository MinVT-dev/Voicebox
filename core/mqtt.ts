/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The few packets it takes to publish to an MQTT broker (version 3.1.1): hello, a message or more, goodbye. Publish
// only: nothing is ever subscribed to, so nothing a broker sends can do anything here. Pure.

import { isPrivateHost } from "./addons";

const bytesOf = (text: string) => new TextEncoder().encode(text);
const joined = (...parts: (Uint8Array | number[])[]) => Uint8Array.from(parts.flatMap(part => [...part]));
/** a text with its length in front */
const field = (text: string) => {
    const bytes = bytesOf(text);
    return joined([bytes.length >> 8, bytes.length & 255], bytes);
};

function packet(type: number, body: Uint8Array): Uint8Array {
    const length: number[] = [];
    let left = body.length;
    do {
        const byte = left % 128;
        left = Math.floor(left / 128);
        length.push(left ? byte | 128 : byte);
    } while (left);
    return joined([type], length, body);
}

export interface MqttMessage { topic: string; payload: string; retain?: boolean; }

export function connectPacket(clientId: string, user?: string, password?: string): Uint8Array {
    const flags = 2 | (user ? 128 : 0) | (user && password ? 64 : 0);
    return packet(0x10, joined(field("MQTT"), [4, flags, 0, 30], field(clientId), user ? field(user) : [], user && password ? field(password) : []));
}
export const publishPacket = ({ topic, payload, retain }: MqttMessage): Uint8Array => packet(retain ? 0x31 : 0x30, joined(field(topic), bytesOf(payload)));
export const GOODBYE = Uint8Array.from([0xe0, 0]);

/** what a broker's first answer means: nothing when it let you in */
export function readWelcome(bytes: Uint8Array): string | undefined {
    if (bytes.length < 4 || bytes[0] !== 0x20) return "that isn't an MQTT broker";
    return ["", "it doesn't speak MQTT 3.1.1", "it refused the name", "the broker isn't available", "the name or password was refused", "you aren't allowed in"][bytes[3]] ?? "it refused the connection";
}

/** "mqtt://host:1883" or "mqtts://host": plain only on your own network, never a login in the address */
export function mqttAddress(raw: string): { host: string; port: number; tls: boolean; } | null {
    let url: URL;
    try {
        url = new URL(raw.trim().replace(/^mqtt(s?):/i, "http$1:"));
    } catch {
        return null;
    }
    const tls = /^mqtts:/i.test(raw.trim());
    if (!/^mqtts?:/i.test(raw.trim()) || url.username || url.password || (url.pathname !== "/" && url.pathname) || url.search) return null;
    if (!tls && !isPrivateHost(url.hostname)) return null;
    const port = Number(/:(\d+)\/?$/.exec(raw.trim())?.[1]) || (tls ? 8883 : 1883);
    return port > 65535 ? null : { host: url.hostname.replace(/^\[|\]$/g, ""), port, tls };
}

/** a topic to put things under: plain words with slashes, no wildcards */
export const mqttTopicOk = (topic: string): boolean => /^[\w-]+(?:\/[\w-]+){0,6}$/.test(topic) && topic.length <= 120;
