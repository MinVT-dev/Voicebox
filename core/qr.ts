/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// A QR picture of a short text, made here so nothing has to be sent anywhere. Byte mode, the lowest error correction
// (it is read off a clean screen), up to version 25: larger ones are too fine to scan. Pure.

const EC_PER_BLOCK = [0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26];
const BLOCKS = [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12];
const LARGEST = 25;

function rawModules(version: number): number {
    let count = (16 * version + 128) * version + 64;
    if (version >= 2) {
        const aligns = Math.floor(version / 7) + 2;
        count -= (25 * aligns - 10) * aligns - 55;
        if (version >= 7) count -= 36;
    }
    return count;
}
const dataWords = (version: number) => Math.floor(rawModules(version) / 8) - EC_PER_BLOCK[version] * BLOCKS[version];

/** multiplying in the field QR's error correction is counted in */
function times(x: number, y: number): number {
    let z = 0;
    for (let i = 7; i >= 0; i--) {
        z = (z << 1) ^ ((z >>> 7) * 0x11d);
        z ^= ((y >>> i) & 1) * x;
    }
    return z;
}

function divisor(degree: number): number[] {
    const out = [...Array(degree - 1).fill(0), 1];
    let root = 1;
    for (let i = 0; i < degree; i++) {
        for (let j = 0; j < degree; j++) {
            out[j] = times(out[j], root);
            if (j + 1 < degree) out[j] ^= out[j + 1];
        }
        root = times(root, 2);
    }
    return out;
}

function remainder(data: number[], by: number[]): number[] {
    const out = by.map(() => 0);
    for (const byte of data) {
        const factor = byte ^ out.shift()!;
        out.push(0);
        by.forEach((value, i) => { out[i] ^= times(value, factor); });
    }
    return out;
}

/** the message with its error correction, the blocks woven together */
function codewords(bytes: Uint8Array, version: number): number[] {
    const bits: number[] = [];
    const add = (value: number, length: number) => { for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1); };
    add(4, 4);
    add(bytes.length, version < 10 ? 8 : 16);
    bytes.forEach(byte => add(byte, 8));
    const room = dataWords(version) * 8;
    add(0, Math.min(4, room - bits.length));
    add(0, (8 - bits.length % 8) % 8);
    for (let pad = 0xec; bits.length < room; pad ^= 0xec ^ 0x11) add(pad, 8);
    const data = Array.from({ length: bits.length / 8 }, (_, i) => bits.slice(i * 8, i * 8 + 8).reduce((sum, bit) => sum << 1 | bit, 0));

    const blocks = BLOCKS[version];
    const ec = EC_PER_BLOCK[version];
    const total = Math.floor(rawModules(version) / 8);
    const short = blocks - total % blocks;
    const shortLength = Math.floor(total / blocks) - ec;
    const by = divisor(ec);
    const parts: { data: number[]; ec: number[]; }[] = [];
    for (let i = 0, at = 0; i < blocks; i++) {
        const part = data.slice(at, at += shortLength + (i < short ? 0 : 1));
        parts.push({ data: part, ec: remainder(part, by) });
    }
    const out: number[] = [];
    for (let i = 0; i <= shortLength; i++) for (const part of parts) if (i < part.data.length) out.push(part.data[i]);
    for (let i = 0; i < ec; i++) for (const part of parts) out.push(part.ec[i]);
    return out;
}

const MASKS: ((x: number, y: number) => boolean)[] = [
    (x, y) => (x + y) % 2 === 0, (_, y) => y % 2 === 0, x => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => x * y % 2 + x * y % 3 === 0,
    (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0
];

/** long runs and flat patches make a code hard to read: the mask with the fewest wins */
function roughness(grid: boolean[][]): number {
    const size = grid.length;
    let bad = 0;
    for (let turn = 0; turn < 2; turn++) for (let a = 0; a < size; a++) for (let b = 0, run = 0, last: boolean | undefined; b < size; b++) {
        const dark = turn ? grid[b][a] : grid[a][b];
        run = dark === last ? run + 1 : 1;
        last = dark;
        if (run === 5) bad += 3;
        else if (run > 5) bad++;
    }
    for (let y = 0; y < size - 1; y++) for (let x = 0; x < size - 1; x++)
        if (grid[y][x] === grid[y][x + 1] && grid[y][x] === grid[y + 1][x] && grid[y][x] === grid[y + 1][x + 1]) bad += 3;
    return bad;
}

/** The text as rows of dark (true) and light squares, or nothing when it is too long to scan off a screen. */
export function qrCode(text: string): boolean[][] | null {
    const bytes = new TextEncoder().encode(text);
    let version = 1;
    while (version <= LARGEST && 4 + (version < 10 ? 8 : 16) + bytes.length * 8 > dataWords(version) * 8) version++;
    if (version > LARGEST) return null;

    const size = version * 4 + 17;
    const grid = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
    const fixed = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
    const set = (x: number, y: number, dark: boolean) => {
        grid[y][x] = dark;
        fixed[y][x] = true;
    };
    for (let i = 0; i < size; i++) {
        set(6, i, i % 2 === 0);
        set(i, 6, i % 2 === 0);
    }
    for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const [x, y, far] = [cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy))];
        if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, far !== 2 && far !== 4);
    }
    if (version > 1) {
        const count = Math.floor(version / 7) + 2;
        const step = Math.floor((version * 8 + count * 3 + 5) / (count * 4 - 4)) * 2;
        const at = [6, ...Array.from({ length: count - 1 }, (_, i) => size - 7 - (count - 2 - i) * step)];
        at.forEach((cx, i) => at.forEach((cy, j) => {
            if ((i === 0 && j === 0) || (i === 0 && j === count - 1) || (i === count - 1 && j === 0)) return;
            for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }));
    }
    const format = (mask: number) => {
        const data = 1 << 3 | mask;
        let rest = data;
        for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
        const bits = (data << 10 | rest) ^ 0x5412;
        const bit = (i: number) => ((bits >>> i) & 1) !== 0;
        for (let i = 0; i <= 5; i++) set(8, i, bit(i));
        set(8, 7, bit(6));
        set(8, 8, bit(7));
        set(7, 8, bit(8));
        for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
        for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
        for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
        set(8, size - 8, true);
    };
    format(0);
    if (version >= 7) {
        let rest = version;
        for (let i = 0; i < 12; i++) rest = (rest << 1) ^ ((rest >>> 11) * 0x1f25);
        const bits = version << 12 | rest;
        for (let i = 0; i < 18; i++) {
            const [a, b, dark] = [size - 11 + i % 3, Math.floor(i / 3), ((bits >>> i) & 1) !== 0];
            set(a, b, dark);
            set(b, a, dark);
        }
    }
    const words = codewords(bytes, version);
    let i = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
        if (right === 6) right = 5;
        for (let step = 0; step < size; step++) for (let j = 0; j < 2; j++) {
            const x = right - j;
            const y = ((right + 1) & 2) === 0 ? size - 1 - step : step;
            if (fixed[y][x] || i >= words.length * 8) continue;
            grid[y][x] = ((words[i >>> 3] >>> (7 - (i & 7))) & 1) !== 0;
            i++;
        }
    }
    const flip = (mask: number) => {
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fixed[y][x] && MASKS[mask](x, y)) grid[y][x] = !grid[y][x];
    };
    let best = 0;
    let least = Infinity;
    for (let mask = 0; mask < 8; mask++) {
        flip(mask);
        format(mask);
        const bad = roughness(grid);
        if (bad < least) [best, least] = [mask, bad];
        flip(mask);
    }
    flip(best);
    format(best);
    return grid;
}

/** The code as one drawing, with the quiet edge readers need. */
export function qrImage(text: string): string | null {
    const grid = qrCode(text);
    if (!grid) return null;
    const side = grid.length + 8;
    const path = grid.flatMap((row, y) => row.flatMap((dark, x) => dark ? [`M${x + 4} ${y + 4}h1v1h-1z`] : [])).join("");
    return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side} ${side}" shape-rendering="crispEdges"><rect width="${side}" height="${side}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`)}`;
}
