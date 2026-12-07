/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The Buttplug protocol, as far as a vibrating toy needs it, for every version Intiface has spoken:
// 4 (outputs and features), 3 (scalar commands), 2 and 1 (vibrate commands). All of it is pure: the device
// code decides when to say something, and this says how.

export type Version = 4 | 3 | 2 | 1;
/**
 * The order to try them in. 3 first: every server of the last years speaks it and it is what has been used so far;
 * then 4 for a server that dropped it, then the old ones.
 */
export const VERSIONS: readonly Version[] = [3, 4, 2, 1];

/** one thing that vibrates: where to address it, and the top of its range where the protocol counts in steps */
export interface Motor { index: number; top?: number; }
export interface Toy { name: string; motors: Motor[]; }
/** one message on the wire: its type and what it carries */
export type Wire = Record<string, Record<string, unknown>>;

/** The version to try after this one, or null when none are left. */
export function nextVersion(version: Version): Version | null {
    const at = VERSIONS.indexOf(version);
    return at === -1 ? null : VERSIONS[at + 1] ?? null;
}

export function handshake(version: Version, id: number): Wire {
    return version >= 4
        ? { RequestServerInfo: { Id: id, ClientName: "Voicebox", ProtocolVersionMajor: 4, ProtocolVersionMinor: 0 } }
        : { RequestServerInfo: { Id: id, ClientName: "Voicebox", MessageVersion: version } };
}

/** the version a server settled on, from its answer, or null when it didn't say */
export function serverVersion(body: any): Version | null {
    const major = Number(body?.ProtocolVersionMajor ?? body?.MessageVersion);
    return major === 4 || major === 3 || major === 2 || major === 1 ? major : null;
}

const asList = (value: unknown): any[] => Array.isArray(value) ? value : value && typeof value === "object" ? Object.values(value) : [];

/** A toy as the server described it. Vibration only: whatever else it can do is left alone. */
export function readToy(version: Version, device: any): Toy | null {
    if (typeof device?.DeviceIndex !== "number") return null;
    const name = String(device.DeviceDisplayName || device.DeviceName || "Toy");
    let motors: Motor[];
    if (version >= 4) {
        motors = asList(device.DeviceFeatures).flatMap((feature: any): Motor[] => {
            const range = feature?.Output?.Vibrate?.Value;
            return typeof feature?.FeatureIndex === "number" && Array.isArray(range) && Number(range[1]) > 0
                ? [{ index: feature.FeatureIndex, top: Number(range[1]) }] : [];
        });
    } else if (version === 3) {
        const attributes: { ActuatorType?: string; }[] = asList(device.DeviceMessages?.ScalarCmd);
        motors = attributes.flatMap((a, index) => a?.ActuatorType === "Vibrate" ? [{ index }] : []);
    } else {
        const count = Number(device.DeviceMessages?.VibrateCmd?.FeatureCount ?? 0);
        motors = Array.from({ length: Number.isFinite(count) ? Math.min(count, 16) : 0 }, (_, index) => ({ index }));
    }
    return { name, motors };
}

/** every toy in a device list; version 4 sends a map, the others an array */
export function readToys(version: Version, body: any): Map<number, Toy> {
    const toys = new Map<number, Toy>();
    for (const device of asList(body?.Devices)) {
        const toy = readToy(version, device);
        if (toy) toys.set(device.DeviceIndex, toy);
    }
    return toys;
}

/**
 * What to send to run a toy at a level from 0 to 1. Version 4 counts in whole steps and takes one command per motor;
 * a level above nothing is never rounded down to nothing.
 */
export function vibrate(version: Version, deviceIndex: number, toy: Toy, level: number, ids: () => number): Wire[] {
    const clamped = Math.min(1, Math.max(0, level));
    if (!toy.motors.length) return [];
    if (version >= 4) {
        return toy.motors.map(({ index, top = 1 }) => ({
            OutputCmd: {
                Id: ids(), DeviceIndex: deviceIndex, FeatureIndex: index,
                Command: { Vibrate: { Value: clamped > 0 ? Math.max(1, Math.min(top, Math.round(clamped * top))) : 0 } }
            }
        }));
    }
    if (version === 3) {
        return [{ ScalarCmd: { Id: ids(), DeviceIndex: deviceIndex, Scalars: toy.motors.map(({ index }) => ({ Index: index, Scalar: clamped, ActuatorType: "Vibrate" })) } }];
    }
    return [{ VibrateCmd: { Id: ids(), DeviceIndex: deviceIndex, Speeds: toy.motors.map(({ index }) => ({ Index: index, Speed: clamped })) } }];
}

/** every device stops */
export const stopAll = (version: Version, id: number): Wire =>
    version >= 4 ? { StopCmd: { Id: id, Outputs: true } } : { StopAllDevices: { Id: id } };

export const startScanning = (id: number): Wire => ({ StartScanning: { Id: id } });
export const requestDevices = (id: number): Wire => ({ RequestDeviceList: { Id: id } });
export const ping = (id: number): Wire => ({ Ping: { Id: id } });
