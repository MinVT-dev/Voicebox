/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// What a command is carried out with, and what comes of it: the shapes the rest of the plugin passes around.

import { AddonTest, Intent } from "./addons";
import { Command, CommandName } from "./commands";
import { ContractTerms } from "./help";
import { LockRequest } from "./lock";
import { TestResult } from "./profile";
import { GagState, LockLevel, Outfit, Padlock, Permissions, Place, Restraint } from "./types";

export type Actor =
    /** typed: a "!" command of the wearer's own, which may do more than their buttons and slash commands */
    | { kind: "self"; typed?: boolean; id?: string; }
    | { kind: "keyholder"; id: string; perms: Permissions; };

/** Everything a command needs from the settings, so this file never reads them itself. */
export interface CommandConfig {
    defaultGag: string;
    intensity: number;
    helplessDefaultMs: number;
    sharedCooldownMs: number;
    sharedCapMs: number;
    creepMs?: number;
    /** how long the wearer lets a collar last, at most */
    collarMaxMs?: number;
    /** the wearer's own vow, asked for when the holder wrote none */
    vow?: string;
    /** the wearer's typed commands work on themselves, gagged or collared */
    ownCommands?: boolean;
    /** under any collar, only its holder may loosen or unlock */
    holderOnly?: boolean;
    /** the two keyholders who own a collar together when either puts it on */
    collarPair?: string;
    /** the saved outfits, by name */
    presets?: Record<string, Outfit>;
    /** the macros of whoever is sending the command */
    macros?: Record<string, string[]>;
    /** what the wearer allowed keyholders to ask of their addons, like "ntfy.ping, toy" */
    addonIntents?: string;
    /** your favourite treat, for the pet passport, and how many hours a full care bar of food lasts */
    petTreat?: string;
    careDrainHours?: number;
    /** the wearer lets their mood average show in the status */
    shareMood?: boolean;
    /** your looks on cards: a title line, the pet name, extra lines from addons, and short cards in servers */
    cardTitle?: string;
    petNameCards?: boolean;
    cardExtra?: string[];
    shortInServers?: boolean;
    /** the test scores you share on !profile; none when you don't */
    profileTests?: TestResult[];
    /** your side of the collar contract, from your settings */
    contract?: ContractTerms;
    /** which accessories each pet wears, like "kitten=ears,bell" */
    petAccessories?: string;
    /** the wearer's keyholders, for copying a macro to one of them */
    holders?: string[];
    /** which commands need a second keyholder to agree, like "release, unlock" */
    twoPerson?: string;
    /** the lock settings the wearer chose in advance */
    lockDefaults(level: LockLevel): Omit<LockRequest, "level" | "padlock" | "durationMs" | "gag" | "startedBy">;
}

export interface CommandContext {
    state: GagState;
    command: Command;
    actor: Actor;
    place: Place;
    now: number;
    config: CommandConfig;
    newId(): string;
    rng(): number;
    /** a picture that came with the command */
    picture?: string;
    /** the wearer, working on themselves with their own command */
    own?: boolean;
}

export interface Outcome {
    state: GagState;
    reply: string;
    refused?: boolean;
    /** the wearer asked for a lock and has to confirm it first */
    confirm?: { level: LockLevel; durationMs?: number; styles: string[]; intensity?: number; padlock?: Padlock; restraints?: Restraint[]; };
    /** the wearer tried to get out of a lock */
    escapeAttempt?: boolean;
    /** the wearer reported a task as done; the keyholder who set it should hear */
    taskDone?: string;
    /** the wearer asked to be sent to the corner and has to confirm it first */
    confirmCorner?: number;
    /** words shown on your own screen only, never posted: a riddle's question */
    private?: string;
    /** the gag wheel spun: what was on it and where it stopped, for the animation on your screen */
    wheel?: { options: string[]; picked: string; };
    /** shake the wearer's screen */
    zap?: boolean;
    /** a picture to fetch and put behind the chats */
    wallpaper?: string;
    /** an outfit to save under a name */
    preset?: [name: string, outfit: Outfit];
    /** the sender's macros as they should now be saved */
    macros?: Record<string, string[]>;
    /** a macro's commands, to be run one after another as the sender */
    run?: Command[];
    /** the command a menu number turned into, so it is told and answered like that one */
    as?: CommandName;
    /** the colour the sender wants their messages edged in; null drops it */
    myColour?: string | null;
    /** jump the wearer's client to this channel */
    tug?: { channelId: string; guildId?: string; };
    /** post the control board where the command was sent */
    board?: boolean;
    /** a speech review decision */
    review?: { n: number; ok: boolean; };
    /** hide the command message on this screen */
    hide?: boolean;
    /** praise or a telling off to show the wearer */
    praise?: "pet" | "scold";
    /** words for the wearer's own screen only: never posted, since a keyholder chose them */
    notice?: string;
    /** the piece a struggle failed to get off, for its shake on screen */
    struggled?: Restraint;
    /** something an addon is to do, or a dry run of one: it happens outside, and its answer is for the wearer's screen */
    addon?: Intent | AddonTest;
    /** a macro to copy over to another keyholder's own */
    macroCopy?: { to: string; name: string; lines: string[]; };
}
