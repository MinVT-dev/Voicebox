/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Switching the web remote on, choosing whose it is, and its address to pass on.

import { Button } from "@components/Button";
import { FormSwitch } from "@components/FormSwitch";
import { Paragraph } from "@components/Paragraph";
import { copyToClipboard } from "@utils/clipboard";
import { TextInput, useEffect, useState } from "@webpack/common";

import { qrImage } from "../core/qr";
import { portOk, webAddress } from "../core/webRemote";
import { nameOf, notify } from "../engine";
import { settings } from "../settings";
import { newKey, onWebChange, startWeb, stopWeb, webState } from "../webRemote";
import { Pick, Section } from "./controls";

export function WebRemoteSection() {
    const { webRemote, webRemoteAs, webRemotePort, webRemoteKey, keyholders } = settings.use(["webRemote", "webRemoteAs", "webRemotePort", "webRemoteKey", "keyholders"]);
    const [state, setState] = useState(webState());
    const [port, setPort] = useState(String(webRemotePort));
    const [shown, setShown] = useState("");
    useEffect(() => onWebChange(() => setState(webState())), []);
    const ids = Object.keys(keyholders);
    const ready = ids.includes(webRemoteAs);
    const again = () => void startWeb();
    const picture = shown && state.on ? qrImage(shown) : null;
    return (
        <Section title="Web remote">
            <Paragraph>A small page with buttons, for a keyholder without Voicebox. It opens in any browser on your own network or Tailscale, and nowhere else. While you're locked or collared its buttons only add.</Paragraph>
            <Pick label="Whose remote it is" value={ready ? webRemoteAs : ""} onChange={id => { settings.store.webRemoteAs = id; }}
                options={[["", "Pick a keyholder"], ...ids.map(id => [id, nameOf(id)] as [string, string])]} />
            <FormSwitch title="Open the page while Discord runs" value={webRemote} disabled={!webRemote && !ready} hideBorder onChange={on => {
                settings.store.webRemote = on;
                void (on ? startWeb() : stopWeb());
            }} />
            <div className="vc-voicebox-row">
                <TextInput aria-label="Port of the page" value={port} onChange={setPort} placeholder="Port, like 8377" />
                <Button size="small" variant="secondary" disabled={Number(port) === webRemotePort} onClick={() => {
                    if (!portOk(Number(port))) return notify("A port is a number from 1024 to 65535.", "critical");
                    settings.store.webRemotePort = Number(port);
                    if (webRemote) again();
                }}>Use this port</Button>
            </div>
            <Paragraph>{state.said}</Paragraph>
            {state.on && <>
                {state.addresses.map(address => (
                    <div className="vc-voicebox-row" key={address}>
                        <Paragraph>{address === "127.0.0.1" ? "On this computer" : /^100\./.test(address) ? "Over Tailscale" : "On your network"}: {address}:{state.port}</Paragraph>
                        <Button size="small" variant="secondary" onClick={() => void copyToClipboard(webAddress(address, state.port!, webRemoteKey))
                            .then(() => notify("Address copied. Whoever has it can use the buttons, so send it to your keyholder only.", "success"))}>Copy the address</Button>
                        <Button size="small" variant="secondary" aria-expanded={shown === webAddress(address, state.port!, webRemoteKey)}
                            onClick={() => setShown(old => old ? "" : webAddress(address, state.port!, webRemoteKey))}>QR picture</Button>
                    </div>
                ))}
                {picture && <img className="vc-voicebox-qr" src={picture} alt="The page's address as a QR picture" />}
                <div className="vc-voicebox-row">
                    <Button size="small" variant="secondary" onClick={() => {
                        settings.store.webRemoteKey = newKey();
                        setShown("");
                        again();
                    }}>New address (the old one stops working)</Button>
                </div>
                <Paragraph>Windows may ask once whether Discord may be reached on private networks. The page isn't encrypted on a home network; over Tailscale it is.</Paragraph>
            </>}
        </Section>
    );
}
