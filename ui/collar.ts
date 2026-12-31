/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Hands your collar to Discord as an avatar decoration on your own avatar, and on the avatar of
// somebody whose collar you hold. Only this computer sees it: nothing is sent anywhere.

import { IconUtils, useEffect, UserStore, useState } from "@webpack/common";

import { collarImage, View, wornParts } from "../core/collarArt";
import { lookState } from "../core/peer";
import { emptyState, GagState } from "../core/types";
import { settings, still } from "../settings";
import { getState, subscribe } from "../state";
import { measure } from "../usage";

/** marks a decoration as ours; Discord's own are numbers */
const SKU = "voicebox-collar";

export interface Decoration { asset: string; skuId: string; }

const redraws = new Set<() => void>();
/** counts what changed outside your own state, so a remembered picture isn't kept past it */
let version = 0;

export function redrawCollars() {
    version++;
    redraws.forEach(redraw => redraw());
}

/** holders' avatars as embedded pictures; null while one is on its way, or when it never came */
const faces = new Map<string, string | null>();

/** A picture can only load what is written inside it, so their avatar is fetched once and put there. */
function faceOf(userId: string): string | undefined {
    const known = faces.get(userId);
    if (known !== undefined) return known ?? undefined;
    const user = UserStore.getUser(userId);
    const url = user && IconUtils.getUserAvatarURL(user, false, 64);
    if (!url) return undefined;
    faces.set(userId, null);
    fetch(url)
        .then(response => response.ok ? response.blob() : Promise.reject(response.status))
        .then(blob => new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = reject;
            reader.readAsDataURL(blob);
        }))
        .then(picture => {
            faces.set(userId, picture);
            redrawCollars();
        })
        // their initial stands in for them
        .catch(() => { });
    return undefined;
}

/** a moving picture costs drawing on every frame, so nothing moves while the window is hidden */
const moving = () => settings.store.collarMotion && !still() && !document.hidden;

function viewOf(holder: string): View {
    return {
        initial: UserStore.getUser(holder)?.username.charAt(0).toUpperCase(),
        charm: faceOf(holder),
        motion: moving()
    };
}

/** which picture of yours is on, so each one keeps its own fit */
export const pictureKey = (): string => UserStore.getCurrentUser()?.avatar ?? "none";

/** your own picture, remembered until something changes: every avatar on screen asks for it */
let own: { state: GagState; key: string; image: string | null; } | undefined;

/** how long something new is drawn buckling on */
const BUCKLE_MS = 1500;
/** what you wore at the last look, and what is buckling on right now */
let seen: Set<string> | undefined;
let buckling: { parts: Set<string>; stamp: number; } | undefined;

/** Notes what has just gone on, and redraws without the movement once it has closed. */
function watchBuckles(state: GagState) {
    const parts = new Set(wornParts(state, Date.now()));
    const added = seen ? [...parts].filter(part => !seen!.has(part)) : [];
    seen = parts;
    if (!added.length || !settings.store.collarMotion || still()) return;
    const stamp = Date.now();
    buckling = { parts: new Set(added), stamp };
    setTimeout(() => {
        if (buckling?.stamp !== stamp) return;
        buckling = undefined;
        redrawCollars();
    }, BUCKLE_MS);
}

const imageFor = (userId: string | undefined) => measure("drawing", () => drawFor(userId));

function drawFor(userId: string | undefined): string | null {
    if (!userId) return null;
    const me = UserStore.getCurrentUser()?.id;
    if (userId === me) {
        const state = getState();
        // a leash or a timed blindfold runs out with the clock, so the minute is part of it
        const { gagPattern, gearMaterial, tagFont, collarFlag } = settings.store;
        // a frame moves, so calm and light mode take it off
        const avatarFrame = still() ? "none" : settings.store.avatarFrame;
        const collarMotion = moving();
        const fit = settings.store.gagFits?.[pictureKey()];
        const key = `${version} ${collarMotion} ${gagPattern} ${avatarFrame} ${gearMaterial} ${tagFont} ${collarFlag} ${fit ? [fit.x, fit.y, fit.size, fit.turn] : ""} ${Math.floor(Date.now() / 60_000)}`;
        if (own?.state !== state || own.key !== key) {
            watchBuckles(state);
            const view = state.collar ? viewOf(state.collar) : { motion: collarMotion };
            own = { state, key, image: collarImage(state, { ...view, pattern: gagPattern, frame: avatarFrame, material: gearMaterial, font: tagFont, flag: collarFlag, fit, fresh: buckling?.parts, stamp: buckling?.stamp }) };
        }
        return own.image;
    }
    const held = settings.store.heldCollars?.[userId];
    if (!me || !held || held.until <= Date.now()) return null;
    // their own plugin sent all of it: the collar and whatever else they wear
    if (held.look) {
        const holder = held.look.c?.[6] || me;
        return collarImage(lookState(held.look, me), { ...viewOf(holder), pattern: held.look.p, frame: held.look.f, material: held.look.m, font: held.look.e, flag: held.look.b, fit: held.look.t && { x: held.look.t[0], y: held.look.t[1], size: held.look.t[2], turn: held.look.t[3] } });
    }
    return collarImage(
        { ...emptyState(), collar: me, collarLevel: held.level, collarStyle: held.style, collarColour: held.colour, collarTight: held.tight },
        viewOf(me));
}

/** One avatar's picture, redrawing it when a collar changes. */
function useCollarImage(userId: string | undefined): string | null {
    const [image, setImage] = useState(imageFor(userId));
    useEffect(() => {
        const update = () => setImage(imageFor(userId));
        update();
        redraws.add(update);
        const stop = subscribe(update);
        return () => {
            redraws.delete(update);
            stop();
        };
    }, [userId]);
    return image;
}

/** For places that ask which decoration a user wears. */
export function useCollarDecoration(user?: { id?: string; } | null): Decoration | null {
    const image = useCollarImage(user?.id);
    return image ? { asset: image, skuId: SKU } : null;
}

/** For avatars that are only handed pictures: whose it is shows in its address. */
export function useCollarSrc(props?: { user?: { id?: string; }; src?: string; }): string | undefined {
    const userId = props?.user?.id ?? /\/(?:avatars|users)\/(\d+)\//.exec(props?.src ?? "")?.[1];
    return useCollarImage(userId) ?? undefined;
}

/** Where the picture of one of our decorations is. */
export function collarDecorationUrl({ avatarDecoration }: { avatarDecoration?: Decoration | null; }): string | undefined {
    return avatarDecoration?.skuId === SKU ? avatarDecoration.asset : undefined;
}
