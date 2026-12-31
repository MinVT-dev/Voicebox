/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Little synthesised noises, played only on this computer. No sound files needed.

import { JINGLES } from "./core/companion";
import { packTone } from "./core/soundPacks";
import { DarkSound, Noise } from "./core/types";
import { quiet, settings } from "./settings";

export type Sound =
    "gag" | "penalty" | "lock" | "unlock" | "buckle" | "unbuckle" | "corner" | "tug" | "bark" | "denied" | "pet" | "scold" | "bell" | "summon"
    | "ringing" | "tinkle" | "chime" | "deep" | "link" | "zap" | "arrive" | "meow" | "woof" | "squeak" | "click" | "smack" | "heart" | "tick" | "crackle"
    // the put-on animations
    | "cinch" | "thud" | "zip" | "clink" | "snap" | "spring";

/** start and end pitch in Hz, length in seconds, low pass cutoff */
const SOUNDS: Record<Sound, [number, number, number, number]> = {
    gag: [190, 120, 0.22, 500],
    // a strap pulled tight, something heavy landing, a quick zip, two bits of metal, a snap shut and a spring
    cinch: [700, 160, 0.3, 2500],
    thud: [180, 60, 0.25, 500],
    zip: [400, 1600, 0.25, 3500],
    clink: [2200, 1500, 0.12, 5000],
    snap: [1400, 300, 0.08, 4000],
    spring: [300, 900, 0.2, 2500],
    penalty: [320, 90, 0.45, 900],
    lock: [140, 70, 0.18, 1800],
    unlock: [300, 620, 0.25, 2400],
    buckle: [900, 220, 0.09, 3000],
    unbuckle: [260, 780, 0.1, 3000],
    corner: [420, 110, 0.7, 700],
    tug: [110, 520, 0.2, 1500],
    bark: [520, 150, 0.14, 1100],
    denied: [160, 140, 0.16, 600],
    pet: [420, 560, 0.35, 900],
    scold: [240, 70, 0.55, 1400],
    // the little bell on a collar, and the one your holder rings
    bell: [1500, 1480, 0.3, 4000],
    summon: [880, 1180, 0.5, 3000],
    // the tones a holder can give the bell
    tinkle: [2000, 1950, 0.22, 5000],
    chime: [1050, 1040, 0.65, 3500],
    deep: [420, 400, 0.7, 1800],
    // one link of a rattling chain, and a zap
    link: [1300, 500, 0.05, 2200],
    zap: [70, 45, 0.5, 2600],
    // your holder walking into your call
    arrive: [660, 990, 0.35, 3000],
    // what each kind of pet sounds like as it speaks
    meow: [760, 520, 0.28, 2200],
    woof: [230, 140, 0.16, 1200],
    squeak: [1700, 2300, 0.12, 4200],
    click: [1100, 900, 0.04, 2600],
    // a toy paddle
    smack: [240, 50, 0.08, 4500],
    // the dark: a knock of a heartbeat, and the tick of a clock
    heart: [60, 40, 0.16, 220],
    tick: [1800, 1500, 0.03, 4000],
    crackle: [2600, 900, 0.025, 5000],
    // ears after the muffs come off
    ringing: [3600, 3500, 2.5, 6000]
};

const soundLevel = () => Math.min(100, Math.max(0, settings.store.soundVolume)) / 100;

/** two seconds of noise, round and round, on its way to somewhere */
function loopedNoise(audio: AudioContext, to: AudioNode) {
    const buffer = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(to);
    source.start();
}

/** a sound that keeps going until the function it hands back is called */
type Ambient = Exclude<Noise, "off" | "white" | "purr">;

function ambience(kind: Ambient): () => void {
    const level = soundLevel();
    if (kind === "heartbeat" || kind === "clock" || kind === "fire") {
        const timers = new Set<ReturnType<typeof setTimeout>>();
        const later = (run: () => void, ms: number) => {
            const timer = setTimeout(() => {
                timers.delete(timer);
                run();
            }, ms);
            timers.add(timer);
        };
        const stop = () => {
            timers.forEach(clearTimeout);
            timers.clear();
        };
        if (kind === "fire") {
            // crackles at uneven moments
            const crackle = () => {
                playSound("crackle", true);
                later(crackle, 80 + Math.random() * 380);
            };
            crackle();
        } else {
            const sound = kind === "clock" ? "tick" : "heart";
            const beat = () => {
                playSound(sound, true);
                // a heartbeat is two knocks close together
                if (kind === "heartbeat") later(() => playSound(sound, true), 190);
                later(beat, kind === "clock" ? 1000 : 1100);
            };
            beat();
        }
        return stop;
    }
    const audio = new AudioContext();
    const volume = audio.createGain();
    const filter = audio.createBiquadFilter();
    filter.type = kind === "wind" ? "bandpass" : "lowpass";
    filter.frequency.value = { rain: 1400, ocean: 500, wind: 450 }[kind];
    volume.gain.value = level * { rain: 0.06, ocean: 0.09, wind: 0.1 }[kind];
    filter.connect(volume).connect(audio.destination);
    loopedNoise(audio, filter);
    if (kind !== "rain") {
        // the sea and the wind swell and fall, slowly
        const swell = audio.createOscillator();
        const depth = audio.createGain();
        swell.frequency.value = kind === "ocean" ? 0.12 : 0.17;
        depth.gain.value = level * 0.07;
        swell.connect(depth).connect(volume.gain);
        swell.start();
    }
    return () => void audio.close();
}

/** what is playing under the earmuffs */
let hush: { kind: Noise; stop(): void; } | undefined;

function stopHush() {
    hush?.stop();
    hush = undefined;
}

/** A noise, a purr or a scene's sound for as long as it is asked for. Its own switch, at the sound volume. */
export function setHush(wanted: Noise) {
    const kind = quiet() ? "off" : wanted;
    if ((hush?.kind ?? "off") === kind) return;
    stopHush();
    if (kind === "off") return;
    try {
        if (kind !== "white" && kind !== "purr") {
            hush = { kind, stop: ambience(kind) };
            return;
        }
        const audio = new AudioContext();
        const volume = audio.createGain();
        const level = soundLevel();
        volume.connect(audio.destination);
        if (kind === "white") {
            volume.gain.value = level * 0.08;
            loopedNoise(audio, volume);
        } else {
            // a low hum that swells and falls some twenty-five times a second
            const hum = audio.createOscillator();
            const beat = audio.createOscillator();
            const depth = audio.createGain();
            hum.type = "triangle";
            hum.frequency.value = 55;
            beat.frequency.value = 25;
            volume.gain.value = level * 0.14;
            depth.gain.value = level * 0.12;
            beat.connect(depth).connect(volume.gain);
            hum.connect(volume);
            hum.start();
            beat.start();
        }
        hush = { kind, stop: () => void audio.close() };
    } catch {
        // a missing sound is not worth interrupting anything for
    }
}

/** what plays under a heavy blindfold, until it is told to stop */
let darkSound: { kind: DarkSound; stop(): void; } | undefined;

/**
 * A heartbeat, rain or a ticking clock for as long as it is asked for. They have their own switch, not the sound
 * effects one, and the sound volume.
 */
export function setDarkSound(wanted: DarkSound | "off") {
    const kind = quiet() ? "off" : wanted;
    if ((darkSound?.kind ?? "off") === kind) return;
    darkSound?.stop();
    darkSound = undefined;
    if (kind === "off") return;
    try {
        darkSound = { kind, stop: ambience(kind) };
    } catch {
        // a missing sound is not worth interrupting anything for
    }
}

/** A collar closing hole by hole, then its lock. */
export function closeByClicks(clicks: number) {
    for (let i = 0; i < clicks; i++) setTimeout(() => playSound("click"), i * 600);
    setTimeout(() => playSound("lock"), clicks * 600);
}

/** A key turning this many times, and the lock. */
export function turnKey(clicks: number, end: "lock" | "unlock") {
    for (let i = 0; i < clicks; i++) setTimeout(() => playSound("tick"), i * 130);
    setTimeout(() => playSound(end), clicks * 130);
}

/** A chain shaken: three links, one after another. */
export const rattle = () => [0, 70, 150].forEach(delay => setTimeout(() => playSound("link"), delay));

/** a toy's hum while it runs, and how strong it is now */
let toyHum: { kind: "buzz" | "purr"; strength: number; audio: AudioContext; tone: OscillatorNode; volume: GainNode; } | undefined;

/** A buzz or a purr for as long as a toy runs, louder and higher the stronger it is. Toy sounds have their own switch. */
export function setToyHum(wanted: "buzz" | "purr" | "off", level = 0) {
    const kind = quiet() ? "off" : wanted;
    const strength = Math.max(0, Math.round(level));
    if (kind === "off") {
        void toyHum?.audio.close();
        toyHum = undefined;
        return;
    }
    if (toyHum?.kind === kind && toyHum.strength === strength) return;
    try {
        if (toyHum?.kind !== kind) {
            void toyHum?.audio.close();
            const audio = new AudioContext();
            const tone = audio.createOscillator();
            const volume = audio.createGain();
            tone.type = kind === "buzz" ? "sawtooth" : "triangle";
            volume.gain.value = 0;
            tone.connect(volume).connect(audio.destination);
            toyHum = { kind, strength, audio, tone, volume };
            tone.frequency.setValueAtTime(40, audio.currentTime);
            tone.start();
        }
        const { audio, tone, volume } = toyHum;
        toyHum.strength = strength;
        tone.frequency.setValueAtTime(kind === "buzz" ? 70 + 22 * strength : 45 + 4 * strength, audio.currentTime);
        volume.gain.value = strength && Math.min(100, Math.max(0, settings.store.soundVolume)) / 100 * (0.02 + 0.016 * strength);
    } catch {
        // a missing sound is not worth interrupting anything for
    }
}

/** A toy's own smack, click or chime. */
export const playToySound = (sound: string) => {
    if (sound === "smack" || sound === "click" || sound === "chime") playSound(sound, true);
};

/** how soon a keyholder's jingle may ring again */
const JINGLE_GAP_MS = 5000;
let lastJingle = 0;

/** A keyholder's own few notes, when they message you. */
export function playJingle(name: string) {
    if (quiet() || !Object.hasOwn(JINGLES, name) || !settings.store.soundEffects || Date.now() - lastJingle < JINGLE_GAP_MS) return;
    lastJingle = Date.now();
    try {
        const audio = new AudioContext();
        const volume = audio.createGain();
        volume.gain.value = Math.min(100, Math.max(0, settings.store.soundVolume)) / 500;
        volume.connect(audio.destination);
        JINGLES[name].forEach((pitch, i) => {
            const tone = audio.createOscillator();
            tone.type = "triangle";
            tone.frequency.value = pitch;
            tone.connect(volume);
            tone.start(audio.currentTime + i * 0.17);
            tone.stop(audio.currentTime + i * 0.17 + 0.15);
            if (i === JINGLES[name].length - 1) tone.onended = () => void audio.close();
        });
    } catch {
        // a missing sound is not worth interrupting anything for
    }
}

export function playSound(sound: Sound, evenWithEffectsOff = false) {
    if (quiet() || (!settings.store.soundEffects && !evenWithEffectsOff)) return;
    try {
        const { tone: [from, to, seconds, cutoff], wave } = packTone(sound, SOUNDS[sound], settings.store.putOnSounds);
        const audio = new AudioContext();
        const tone = audio.createOscillator();
        const filter = audio.createBiquadFilter();
        const volume = audio.createGain();
        const end = audio.currentTime + seconds;

        tone.type = wave;
        tone.frequency.setValueAtTime(from, audio.currentTime);
        tone.frequency.exponentialRampToValueAtTime(to, end);
        filter.type = "lowpass";
        filter.frequency.value = cutoff;
        volume.gain.setValueAtTime(Math.min(100, Math.max(0, settings.store.soundVolume)) / 400, audio.currentTime);
        volume.gain.exponentialRampToValueAtTime(0.0001, end);

        tone.connect(filter).connect(volume).connect(audio.destination);
        tone.onended = () => void audio.close();
        tone.start();
        tone.stop(end);
    } catch {
        // a missing sound is not worth interrupting anything for
    }
}
