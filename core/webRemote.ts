/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// The web remote: a page on your own network with a fixed set of buttons, for a keyholder without Voicebox. What a button
// sends stands here and nowhere else, so nothing typed on the page can ever become a command. Pure.

import { Permissions } from "./types";

export interface WebButton {
    id: string;
    label: string;
    group: string;
    /** the command, with # where the slider's number goes */
    line: string;
    /** every permission the command asks for */
    needs: (keyof Permissions)[];
    slider?: { min: number; max: number; start: number; };
}

export const WEB_BUTTONS: WebButton[] = [
    { id: "dial", label: "Gear and toys together", group: "The dial", line: "!dial #", needs: ["adjust", "toys"], slider: { min: 1, max: 10, start: 5 } },
    { id: "gear", label: "Gear only", group: "The dial", line: "!dial # gear", needs: ["adjust"], slider: { min: 1, max: 10, start: 5 } },
    { id: "gag", label: "Gag", group: "Gag", line: "!gag", needs: ["gag"] },
    { id: "ungag", label: "Ungag", group: "Gag", line: "!ungag", needs: ["release"] },
    { id: "tighten", label: "Tighten", group: "Gag", line: "!tighten", needs: ["adjust"] },
    { id: "loosen", label: "Loosen", group: "Gag", line: "!loosen", needs: ["adjust"] },
    { id: "blindfold", label: "Blindfold on", group: "Gear", line: "!restrain blindfold on", needs: ["restrain"] },
    { id: "blindfoldoff", label: "Blindfold off", group: "Gear", line: "!restrain blindfold off", needs: ["restrain"] },
    { id: "earmuffs", label: "Earmuffs on", group: "Gear", line: "!restrain earmuffs on", needs: ["restrain"] },
    { id: "earmuffsoff", label: "Earmuffs off", group: "Gear", line: "!restrain earmuffs off", needs: ["restrain"] },
    { id: "mitts", label: "Mitts on", group: "Gear", line: "!restrain mitts on", needs: ["restrain"] },
    { id: "mittsoff", label: "Mitts off", group: "Gear", line: "!restrain mitts off", needs: ["restrain"] },
    { id: "hood", label: "Hood on", group: "Gear", line: "!restrain hood on", needs: ["restrain"] },
    { id: "hoodoff", label: "Hood off", group: "Gear", line: "!restrain hood off", needs: ["restrain"] },
    { id: "corner", label: "Corner, 5 min", group: "Gear", line: "!corner 5m", needs: ["punish"] },
    { id: "lock", label: "Lock, 30 min", group: "Lock", line: "!lock 30m", needs: ["lock"] },
    { id: "add5", label: "Add 5 min", group: "Lock", line: "!addtime 5m", needs: ["adjust"] },
    { id: "add30", label: "Add 30 min", group: "Lock", line: "!addtime 30m", needs: ["adjust"] },
    { id: "unlock", label: "Unlock", group: "Lock", line: "!unlock", needs: ["release"] },
    { id: "wand", label: "Wand, 5 min", group: "Toys", line: "!toy wand 2 5m", needs: ["toys"] },
    { id: "feather", label: "Feather, 5 min", group: "Toys", line: "!toy feather 2 5m", needs: ["toys"] },
    { id: "toystop", label: "Stop toys", group: "Toys", line: "!toy stop", needs: ["toys"] },
    { id: "pet", label: "Pet", group: "Now", line: "!pet", needs: ["adjust"] },
    { id: "scold", label: "Scold", group: "Now", line: "!scold", needs: ["punish"] },
    { id: "zap", label: "Zap", group: "Now", line: "!zap", needs: ["punish"] },
    { id: "spin", label: "Spin the wheel", group: "Now", line: "!spin", needs: ["lock"] },
    { id: "surprise", label: "Surprise", group: "Now", line: "!surprise", needs: ["restrain"] }
];

/** The command a press stands for, or null for anything that isn't on the page. */
export function webLine(id: unknown, value?: unknown): string | null {
    const button = WEB_BUTTONS.find(each => each.id === id);
    if (!button) return null;
    if (!button.slider) return button.line;
    const { min, max } = button.slider;
    return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max ? button.line.replace("#", String(value)) : null;
}

/** what the page shows: only the buttons this keyholder may use */
export const webButtons = (perms: Permissions): WebButton[] => WEB_BUTTONS.filter(button => button.needs.every(need => perms[need]));

/** an address of your own computer or network: this device, a home network, or Tailscale's range */
export function ownNetwork(address: unknown): boolean {
    if (typeof address !== "string") return false;
    const plain = address.replace(/^::ffff:/i, "");
    if (plain === "::1") return true;
    const four = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(plain)?.slice(1).map(Number);
    if (!four || four.some(n => n > 255)) return false;
    const [a, b] = four;
    return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 100 && b >= 64 && b <= 127);
}

/** The Host a browser asked for: only an address with this port, never a name, or a web page elsewhere could borrow one. */
export function hostOk(host: unknown, port: number): boolean {
    const found = typeof host === "string" && /^(localhost|[\d.]+)(?::(\d+))?$/.exec(host);
    return !!found && Number(found[2] ?? 80) === port && (found[1] === "localhost" || ownNetwork(found[1]));
}

export const KEY_PATTERN = /^[0-9a-f]{32}$/;
/** the key stands after the #, a part of an address that a browser never sends */
export const webAddress = (address: string, port: number, key: string): string => `http://${address}:${port}/#${key}`;

/** a port a page can have: the ones under 1024 are the system's */
export const portOk = (port: unknown): port is number => typeof port === "number" && Number.isInteger(port) && port >= 1024 && port <= 65535;

const PAGE_STYLE = `:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;padding:16px;background:#1e1f22;color:#f2f3f5;font:16px/1.4 system-ui,sans-serif;max-width:560px;margin-inline:auto}
h1{font-size:20px;margin:0 0 4px}h2{font-size:14px;margin:20px 0 8px;color:#b5bac1}#now{color:#b5bac1;margin:0 0 4px;overflow-wrap:anywhere}
.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}button{min-height:48px;padding:8px 12px;border:1px solid #4e5058;border-radius:8px;background:#2b2d31;color:inherit;font:inherit;cursor:pointer}
button:hover{background:#383a40}button:active{background:#4e5058}button:focus-visible,input:focus-visible{outline:2px solid #c9a4ff;outline-offset:2px}button:disabled{opacity:.5;cursor:default}
label{display:block}input{width:100%;min-height:44px;accent-color:#c9a4ff}#said{position:sticky;bottom:0;margin:20px -16px -16px;padding:14px 16px;background:#111214;min-height:52px;overflow-wrap:anywhere}`;

// everything the answers hold is put in as text, never as markup
const PAGE_SCRIPT = `const key=location.hash.slice(1),$=id=>document.getElementById(id);let shape="";
const ask=async(path,body)=>{const r=await fetch(path,{method:"POST",headers:{"content-type":"application/json","x-voicebox-key":key},body:JSON.stringify(body||{})});const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||"No answer");return j};
const press=async(button,body)=>{button.disabled=true;$("said").textContent="Sending...";try{$("said").textContent=(await ask("/press",body)).text||"Done."}catch(e){$("said").textContent=e.message}button.disabled=false;look()};
const draw=list=>{const s=JSON.stringify(list);if(s===shape)return;shape=s;const all=$("all");all.textContent="";const groups=new Map();
for(const b of list){if(!groups.has(b.group)){const h=document.createElement("h2");h.textContent=b.group;const g=document.createElement("div");g.className=b.slider?"":"g";all.append(h,g);groups.set(b.group,g)}
const g=groups.get(b.group);if(b.slider){const l=document.createElement("label"),t=document.createElement("span"),i=document.createElement("input");i.type="range";i.min=b.slider.min;i.max=b.slider.max;i.value=b.slider.start;t.textContent=b.label+": "+i.value;i.oninput=()=>{t.textContent=b.label+": "+i.value};i.onchange=()=>press(i,{id:b.id,value:Number(i.value)});l.append(t,i);g.append(l)}
else{const e=document.createElement("button");e.type="button";e.textContent=b.label;e.onclick=()=>press(e,{id:b.id});g.append(e)}}};
const look=async()=>{try{const s=await ask("/state");$("now").textContent=s.now;draw(s.buttons)}catch(e){$("now").textContent=e.message}};
look();setInterval(()=>{if(!document.hidden)look()},5000);`;

/** The whole page. It holds nothing about anybody: without the key it stays empty. */
export const webPage = (nonce: string): string => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Voicebox remote</title><style nonce="${nonce}">${PAGE_STYLE}</style></head>`
    + `<body><h1>Voicebox remote</h1><p id="now" role="status">Looking...</p><main id="all"></main><div id="said" role="status">Pick a button.</div><script nonce="${nonce}">${PAGE_SCRIPT}</script></body></html>`;

/** headers of every answer: nothing from elsewhere loads, and nobody can put the page in a frame */
export const webHeaders = (nonce: string): Record<string, string> => ({
    "content-security-policy": `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cache-control": "no-store", "cross-origin-resource-policy": "same-origin"
});
