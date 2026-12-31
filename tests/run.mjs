// @ts-nocheck
// Voicebox tests: bundles the real plugin against stand-in Discord modules.
// Run from the plugin folder: node tests/run.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const slashes = path => path.replaceAll("\\", "/");
const plugdir = slashes(resolve(fileURLToPath(import.meta.url), "../.."));
// src/userplugins/gagSpeakMeV2 sits three levels below the Vencord checkout
const root = process.env.VENCORD_DIR ?? slashes(resolve(plugdir, "../../.."));
const esbuild = createRequire(`${root}/package.json`)("esbuild");

const stubs = {
    // Vencord's real settings proxy, saved the way the client does it: the whole tree is copied
    // to another process, which fails for good once anything uncopyable is stored in it
    "@api/Settings": `import { SettingsStore } from "VENCORD/src/shared/SettingsStore.ts";
    export const migratePluginSettings = () => {};
    export function definePluginSettings(def) {
        const values = {};
        for (const [k, v] of Object.entries(def)) {
            if (v.type === "COMPONENT") continue;
            values[k] = v.default !== undefined ? structuredClone(v.default) : v.options?.find(o => o.default)?.value;
        }
        const root = new SettingsStore({ plugins: { Voicebox: values } });
        root.addGlobalChangeListener(() => {
            if (globalThis.failSaves) throw new Error("An object could not be cloned.");
            structuredClone(root.plain);
        });
        const api = { def, get store() { return root.store.plugins.Voicebox; }, get plain() { return values; }, use: () => api.store };
        globalThis.store = api.store;
        globalThis.def = def;
        globalThis.settingsPlain = root.plain;
        return api;
    }`,
    "@api/DataStore": "export const get = async k => globalThis.db.get(k); export const set = async (k, v) => void globalThis.db.set(k, structuredClone(v));",
    "@api/Commands": `export const ApplicationCommandInputType = { BUILT_IN: 0 }; export const ApplicationCommandOptionType = { SUB_COMMAND: 1, STRING: 3 };
        export const findOption = (args, name, fallback) => args.find(a => a.name === name)?.value ?? fallback;
        export const sendBotMessage = (channel, m) => globalThis.local.push(m.content);`,
    "@api/ChatButtons": "export const ChatBarButton = () => null;",
    "@api/MessageEvents": `export const addMessagePreSendListener = l => void globalThis.sendListeners.add(l);
        export const removeMessagePreSendListener = l => void globalThis.sendListeners.delete(l);
        export const addMessagePreEditListener = l => void globalThis.editListeners.add(l);
        export const removeMessagePreEditListener = l => void globalThis.editListeners.delete(l);`,
    "@api/MessageDecorations": "", "@api/ContextMenu": "", "@api/MessagePopover": "",
    // the main process: its policy list, and a Windows pop-up that only notes what it would show
    "@main/csp": "export const CspPolicies = {}; export const ConnectSrc = [];",
    "electron": `class Notification {
        constructor(options) { Object.assign(this, options); }
        show() { globalThis.shownPopups.push({ toastXml: this.toastXml, title: this.title, body: this.body }); }
    }
    class BrowserWindow { static fromWebContents(sender) { return sender?.window; } }
    globalThis.electron = { Notification };
    const app = { getAppMetrics: () => [{ pid: 7, type: "Tab", cpu: { percentCPUUsage: 1, cumulativeCPUUsage: 12.5 }, memory: { workingSetSize: 2048 } }] };
    export { app, BrowserWindow, Notification };`,
    "@api/UserSettings": `export const getUserSettingLazy = (group, name) => {
        const key = name === "status" ? "presence" : "customStatus";
        return { getSetting: () => globalThis[key], updateSetting: async value => { globalThis[key] = value; } };
    };`,
    "@api/Notifications": "export const showNotification = n => globalThis.alerts.push(n.title);",
    "@components/Button": "export const Button = () => null;", "@components/ErrorBoundary": "export default () => null;",
    "@components/FormSwitch": "export const FormSwitch = () => null;", "@components/Heading": "export const Heading = () => null;",
    "@components/Paragraph": "export const Paragraph = () => null;",
    // like Discord's own send queue: unless told otherwise, a message waits until its chat has been loaded here
    "@utils/discord": `import { RestAPI } from "@webpack/common";
        export const insertTextIntoChatInputBox = text => void globalThis.typed.push(text);
        export const sendMessage = (id, data, waitForChannelReady = true) => {
            if (waitForChannelReady && globalThis.loaded && !globalThis.loaded.has(id)) return void globalThis.queued.push(id);
            return RestAPI.post({ url: "/channels/" + id + "/messages", body: { ...data, nonce: String(Math.random()) } });
        };`,
    "@utils/Logger": "export class Logger { info() {} warn() {} error(...a) { globalThis.errors.push(a); } }",
    "@utils/react": "export const useForceUpdater = () => () => {};",
    "@utils/web": "export const saveFile = () => {}; export const chooseFile = async () => null;",
    "@utils/types": `export default p => p; export const OptionType = { STRING: "STRING", NUMBER: "NUMBER", BOOLEAN: "BOOLEAN", SELECT: "SELECT", SLIDER: "SLIDER", COMPONENT: "COMPONENT", CUSTOM: "CUSTOM" };`,
    "@vencord/discord-types/enums": "export const ChannelType = { DM: 1, GROUP_DM: 3 };",
    "@utils/native": "export const relaunch = () => void (globalThis.relaunched = true);",
    "@utils/clipboard": "export const copyToClipboard = async text => void (globalThis.copied = text);",
    "@webpack": `export const findByPropsLazy = () => globalThis.voice;
        export const findStoreLazy = () => ({ getSoundById: id => globalThis.soundNames?.[id] });`,
    "@webpack/patcher": "export const patches = new Proxy([], { get: (_, key) => { const list = globalThis.patches ?? []; return typeof list[key] === 'function' ? list[key].bind(list) : list[key]; } });",
    "@webpack/common": `export const RestAPI = globalThis.rest;
        export const MessageActions = { editMessage: (c, m, body) => RestAPI.patch({ url: "/channels/" + c + "/messages/" + m, body }) };
        export const ChannelStore = { getChannel: id => globalThis.channels[id], getDMFromUserId: id => globalThis.dmOf ? globalThis.dmOf[id] : "900" };
        export const UserStore = { getCurrentUser: () => ({ id: "1", premiumType: 0 }), getUser: id => globalThis.users?.[id] };
        export const PermissionsBits = { VIEW_CHANNEL: 1024n };
        export const PermissionStore = { can: (bit, channel) => !channel.hidden };
        export const SelectedChannelStore = { getChannelId: () => globalThis.channel ?? "100", getVoiceChannelId: () => globalThis.call };
        export const MessageStore = { getMessage: () => ({ content: "old text", author: { id: "1" } }),
            getMessages: () => ({ toArray: () => globalThis.messages ?? [] }) };
        export const MediaEngineStore = { isSelfMute: () => globalThis.muted, isSelfDeaf: () => false,
            getOutputVolume: () => globalThis.volume, getInputVolume: () => globalThis.inputVolume,
            getMode: () => globalThis.voiceMode, getModeOptions: () => ({ shortcut: globalThis.pttKeys }),
            isVideoEnabled: () => globalThis.video };
        export const FluxDispatcher = { addInterceptor: fn => void globalThis.interceptors.push(fn),
            get _interceptors() { return globalThis.interceptors; }, dispatch: event => {
            if (event.type === "AUDIO_SET_INPUT_VOLUME") globalThis.inputVolume = event.volume;
            if (event.type === "AUDIO_SET_OUTPUT_VOLUME") globalThis.volume = event.volume;
            if (event.type === "AUDIO_SET_MODE") globalThis.voiceMode = event.mode;
            if (event.type === "MEDIA_ENGINE_SET_VIDEO_ENABLED" && !globalThis.stubbornCamera) globalThis.video = event.enabled;
        } };
        export const SnowflakeUtils = { extractTimestamp: () => Date.now() };
        export const showToast = t => globalThis.toasts.push(t.text);
        export const Menu = {}, Parser = {}, Tooltip = null, Modal = null, Select = null, TextInput = null;
        export const openModal = () => {}, useEffect = () => {}, useState = v => [v, () => {}];
        export const NavigationRouter = { transitionTo: path => void globalThis.nav.push(path) };
        export const IconUtils = { getUserAvatarURL: () => "" };
        export const ApplicationStreamingStore = { getCurrentUserActiveStream: () => globalThis.streaming ?? null };
        export const StreamerModeStore = { get enabled() { return !!globalThis.streamerMode; } };
        export const RelationshipStore = { isFriend: id => !!globalThis.friends?.includes(id) };
        export const GuildMemberStore = { getMember: guild => ({ nick: globalThis.nicks[guild] ?? null }) };`
};

const entry = `
export * as text from "${plugdir}/core/text.ts";
export * as drills from "${plugdir}/core/drills.ts";
export * as collarArt from "${plugdir}/core/collarArt.ts";
export * as budget from "${plugdir}/core/budget.ts";
export * as gags from "${plugdir}/core/gags.ts";
export * as commands from "${plugdir}/core/commands.ts";
export * as lock from "${plugdir}/core/lock.ts";
export * as actions from "${plugdir}/core/actions.ts";
export * as outgoing from "${plugdir}/core/outgoing.ts";
export * as network from "${plugdir}/core/network.ts";
export * as types from "${plugdir}/core/types.ts";
export * as penalties from "${plugdir}/core/penalties.ts";
export * as events from "${plugdir}/core/events.ts";
export * as templates from "${plugdir}/core/templates.ts";
export * as binding from "${plugdir}/core/binding.ts";
export * as phone from "${plugdir}/core/phone.ts";
export * as help from "${plugdir}/core/help.ts";
export * as ownSettings from "${plugdir}/core/ownSettings.ts";
export * as words from "${plugdir}/core/words.ts";
export * as lag from "${plugdir}/core/lag.ts";
export * as calls from "${plugdir}/core/calls.ts";
export * as wardrobe from "${plugdir}/core/wardrobe.ts";
export * as sealed from "${plugdir}/core/sealed.ts";
export * as selfcheck from "${plugdir}/core/selfcheck.ts";
export * as permits from "${plugdir}/core/permits.ts";
export * as pets from "${plugdir}/core/pets.ts";
export * as toys from "${plugdir}/core/toys.ts";
export * as toyTick from "${plugdir}/core/toyTick.ts";
export * as pastGag from "${plugdir}/core/pastGag.ts";
export * as dark from "${plugdir}/core/dark.ts";
export * as conduct from "${plugdir}/core/conduct.ts";
export * as pieces from "${plugdir}/core/pieces.ts";
export * as play from "${plugdir}/core/play.ts";
export * as alerts from "${plugdir}/core/alerts.ts";
export * as bp from "${plugdir}/core/buttplug.ts";
export * as pat from "${plugdir}/core/patterns.ts";
export * as addonCore from "${plugdir}/core/addons.ts";
export * as setup from "${plugdir}/core/setup.ts";
export * as peer from "${plugdir}/core/peer.ts";
export * as peerRt from "${plugdir}/peer.ts";
export * as update from "${plugdir}/core/update.ts";
export * as chipCore from "${plugdir}/core/chip.ts";
export * as usageCore from "${plugdir}/core/usage.ts";
export * as usageRt from "${plugdir}/usage.ts";
export * as outbox from "${plugdir}/core/outbox.ts";
export * as sendRt from "${plugdir}/send.ts";
export * as qr from "${plugdir}/core/qr.ts";
export * as mqtt from "${plugdir}/core/mqtt.ts";
export * as search from "${plugdir}/core/search.ts";
export * as clockCore from "${plugdir}/core/clock.ts";
export * as mouth from "${plugdir}/core/mouth.ts";
export * as intro from "${plugdir}/core/intro.ts";
export * as adapt from "${plugdir}/core/adapt.ts";
export * as heal from "${plugdir}/core/heal.ts";
export * as backupCore from "${plugdir}/core/backup.ts";
export * as emergency from "${plugdir}/core/emergency.ts";
export * as logo from "${plugdir}/core/logo.ts";
export * as screenCore from "${plugdir}/core/screen.ts";
export * as looksCore from "${plugdir}/core/looks.ts";
export * as condRules from "${plugdir}/core/condRules.ts";
export * as roles from "${plugdir}/core/roles.ts";
export * as welcome from "${plugdir}/core/welcome.ts";
export * as hotkeys from "${plugdir}/core/hotkeys.ts";
export * as styles from "${plugdir}/core/packs.ts";
export * as packsRt from "${plugdir}/packs.ts";
export * as why from "${plugdir}/core/why.ts";
export * as whyNote from "${plugdir}/whyNote.ts";
export * as soundRt from "${plugdir}/sound.ts";
export * as healRt from "${plugdir}/heal.ts";
export * as repair from "${plugdir}/core/repair.ts";
export * as report from "${plugdir}/core/report.ts";
export * as readoutRt from "${plugdir}/readout.ts";
export * as updateRt from "${plugdir}/update.ts";
export * as fmt from "${plugdir}/core/format.ts";
export * as stats from "${plugdir}/core/stats.ts";
export * as queue from "${plugdir}/core/queue.ts";
export * as bundles from "${plugdir}/core/bundles.ts";
export * as packs from "${plugdir}/core/soundPacks.ts";
export * as preview from "${plugdir}/core/preview.ts";
export * as looks from "${plugdir}/core/looks.ts";
export * as companion from "${plugdir}/core/companion.ts";
export * as life from "${plugdir}/core/life.ts";
export * as fx from "${plugdir}/core/fx.ts";
export * as fxAct from "${plugdir}/core/fxAct.ts";
export * as fxLook from "${plugdir}/core/fxLook.ts";
export * as scenes from "${plugdir}/core/scenes.ts";
export * as extras from "${plugdir}/core/extras.ts";
export * as testPictures from "${plugdir}/testPictures.ts";
export * as liveCards from "${plugdir}/core/live.ts";
export { watchdogLine } from "${plugdir}/health.ts";
export * as conn from "${plugdir}/core/connectors.ts";
export * as prof from "${plugdir}/core/profile.ts";
export * as addonRt from "${plugdir}/addons.ts";
export * as nativeSide from "${plugdir}/native.ts";
export { saveKeyholders } from "${plugdir}/settings.tsx";
export * as device from "${plugdir}/toyDevice.ts";
export { ToysTab } from "${plugdir}/ui/Toys.tsx";
import { UsageTab } from "${plugdir}/ui/Usage.tsx";
import { AllSettingsTab } from "${plugdir}/ui/AllSettings.tsx";
import { HealthSection } from "${plugdir}/ui/Sections.tsx";
import { AddonsTab } from "${plugdir}/ui/Addons.tsx";
import { MyCollarTab } from "${plugdir}/ui/MyCollar.tsx";
import { SafetySection } from "${plugdir}/ui/Extras.tsx";
import { SearchResults } from "${plugdir}/ui/Search.tsx";
export const screens = { UsageTab, AllSettingsTab, HealthSection, AddonsTab, MyCollarTab, SafetySection, SearchResults };
export { applyBackup, takeBackup } from "${plugdir}/owner.ts";
export * as ownerRt from "${plugdir}/owner.ts";
export * as screenRules from "${plugdir}/core/screen.ts";
export { runSelfCheck } from "${plugdir}/health.ts";
export * as phoneActions from "${plugdir}/phoneActions.ts";
export { extraCss, syncRestraints as restraintsSync } from "${plugdir}/restraints.ts";
export * as flags from "${plugdir}/core/flags.ts";
export * as undoing from "${plugdir}/core/undo.ts";
export * as webCore from "${plugdir}/core/webRemote.ts";
export * as webRt from "${plugdir}/webRemote.ts";
export { UndoSection } from "${plugdir}/ui/Undo.tsx";
export { DialSection } from "${plugdir}/ui/Dial.tsx";
export { WebRemoteSection } from "${plugdir}/ui/WebRemote.tsx";
export * as nameRule from "${plugdir}/core/nameRule.ts";
export { halfHeard } from "${plugdir}/core/nameRule.ts";
export { nowHelp } from "${plugdir}/core/nowHelp.ts";
export { thinking } from "${plugdir}/thinkFirst.ts";
export * as state from "${plugdir}/state.ts";
export * as engine from "${plugdir}/engine.ts";
export { default as plugin } from "${plugdir}/index.tsx";
`;

const bundling = {
    stdin: { contents: entry, resolveDir: plugdir, loader: "ts" },
    bundle: true, write: false, format: "esm", jsx: "transform", jsxFactory: "__h", jsxFragment: "__f",
    // elements keep their props, so tests can press menu items
    banner: { js: "const __h = (type, props, ...children) => ({ type, props: { ...props, children } }), __f = null;" },
    plugins: [{
        name: "stubs",
        setup(b) {
            // the main process half uses these from node itself
            b.onResolve({ filter: /^(?:net|tls|http|crypto|child_process|path|os|fs\/promises)$/ }, a => ({ path: a.path, external: true }));
            b.onResolve({ filter: /^@|\?managed$|^electron$/ }, a => ({ path: a.path, namespace: "stub" }));
            b.onLoad({ filter: /.*/, namespace: "stub" }, a => ({
                contents: a.path.endsWith("?managed") ? "export default 'style'"
                    : stubs[a.path]?.replace("VENCORD", root) ?? `throw new Error("no stub for ${a.path}")`,
                loader: "js", resolveDir: plugdir
            }));
        }
    }]
};
const bundle = await esbuild.build(bundling);
// the plugin by itself, its files in the order Discord loads them: with files that need each other, that order matters
const asDiscord = await esbuild.build({ ...bundling, stdin: { ...bundling.stdin, contents: `export { default as plugin } from "${plugdir}/index.tsx";` } });

// ---- stand-in client ----
const sent = [];
const original = Object.fromEntries(["post", "patch", "put", "del"].map(m => [m, data => { sent.push({ m, ...data }); return Promise.resolve({ ok: true, body: { id: "9" + sent.length } }); }]));
Object.assign(globalThis, {
    rest: { ...original, get: () => Promise.resolve({ body: { user_profile: { bio: globalThis.bio } } }) },
    db: new Map(), toasts: [], alerts: [], local: [], errors: [], call: null, muted: false,
    channels: { 100: { guild_id: "50", type: 0 }, 200: { guild_id: "60", type: 0 }, 900: { type: 1, recipients: ["7"] } },
    voice: {
        toggleSelfMute: () => { globalThis.muted = !globalThis.muted; }, toggleSelfDeaf: () => {},
        selectVoiceChannel: id => { globalThis.call = id; }, stopStream: () => { globalThis.streaming = undefined; }
    },
    nav: [], nicks: {}, customStatus: { text: "just me" }, presence: "online", bio: "my own bio",
    volume: 100, voiceMode: "VOICE_ACTIVITY", pttKeys: [], video: false, focused: true, tones: [],
    // sounds are only noted down: each one by the pitch it starts on
    AudioContext: class {
        currentTime = 0; destination = {};
        createOscillator() {
            return { type: "", frequency: { setValueAtTime: f => globalThis.tones.push(f), exponentialRampToValueAtTime() {} }, connect: node => node, start() {}, stop() {} };
        }
        createBiquadFilter() { return { type: "", frequency: {}, connect: node => node }; }
        createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: node => node }; }
        sampleRate = 100;
        createBuffer(channels, length) { return { getChannelData: () => new Float32Array(length) }; }
        // noise on a loop is noted by whose it is, so it can be told when it was let go
        createBufferSource() { return { connect: node => node, start: () => globalThis.rains?.push(this), stop() {} }; }
        close() { this.closed = true; }
    },
    // null: every chat counts as loaded
    loaded: null, queued: [],
    // elements the plugin puts on the page stay listed until it removes them
    elements: [], classes: {}, styles: [], keys: [], typed: [],
    document: {
        body: {
            classList: { toggle: (name, on) => void (globalThis.classes[name] = on), remove: (...names) => names.forEach(n => delete globalThis.classes[n]) },
            appendChild: el => globalThis.elements.push(el)
        },
        querySelector: () => null,
        hasFocus: () => globalThis.focused !== false,
        createElement: () => {
            const without = list => list.filter(e => e !== el);
            const painted = [];
            const paint = { globalCompositeOperation: "source-over", fillRect: () => painted.push(["fillRect"]), beginPath() { }, fill() { }, arc: () => painted.push(["arc", paint.globalCompositeOperation]) };
            const el = { painted, getContext: () => paint, textContent: "", style: {}, children: [], appendChild: child => void el.children.push(child), setAttribute: (name, value) => void (el[name] = value), remove: () => { globalThis.elements = without(globalThis.elements); globalThis.styles = without(globalThis.styles); } };
            return el;
        },
        head: { appendChild: el => globalThis.styles.push(el) },
        addEventListener: (type, listener) => {
            if (type === "keydown") globalThis.keys.push(listener);
            else (globalThis.listeners[type] ??= []).push(listener);
        },
        removeEventListener: (type, listener) => {
            if (type === "keydown") globalThis.keys = globalThis.keys.filter(l => l !== listener);
            else globalThis.listeners[type] = (globalThis.listeners[type] ?? []).filter(l => l !== listener);
        },
        getSelection: () => ({ toString: () => globalThis.selection ?? "" })
    },
    listeners: {},
    sendListeners: new Set(), editListeners: new Set(), interceptors: [], inputVolume: 100,
    // what the plugin tells its main-process half about pop-ups
    popups: [], shownPopups: [],
    VencordNative: { pluginHelpers: { Voicebox: { setDarkPopups: async on => void globalThis.popups.push(on), updateCheck: async () => { globalThis.updateCalls = (globalThis.updateCalls ?? 0) + 1; return globalThis.updateAnswer ?? { error: "off" }; }, addonRequest: async () => ({ status: 0, text: "", error: "not available here" }) } } }
});

const loadedAlone = await import("data:text/javascript;base64," + Buffer.from(asDiscord.outputFiles[0].text).toString("base64")).then(({ plugin }) => plugin.name, error => error);
const m = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
const { nameRule, halfHeard, nowHelp, fx, fxAct, fxLook, backupCore, logo, screenCore, looksCore, emergency, condRules, roles, welcome, hotkeys, styles, packsRt, why, whyNote, soundRt, heal, healRt, repair, ownerRt, peer, peerRt, update, updateRt, adapt, report, readoutRt, chipCore, usageCore, usageRt, outbox, sendRt, qr, mqtt, search, clockCore, mouth, intro, screens, life, scenes, extras, text, gags, commands,lock, actions, outgoing, network, types, penalties, events, templates, binding, phone, help, ownSettings, words, lag, calls, wardrobe, sealed, selfcheck, permits, pets, toys, toyTick, pastGag, dark, conduct, pieces, play, alerts, bp, pat, addonCore, setup, fmt, stats, queue, bundles, packs, preview, looks, companion, testPictures, liveCards, watchdogLine, conn, prof, addonRt, nativeSide, saveKeyholders, device,ToysTab, applyBackup, takeBackup, screenRules, runSelfCheck, drills, budget, collarArt, phoneActions, restraintsSync, extraCss, thinking, state, engine, plugin } = m;

// nothing checks for updates on its own while the tests run
updateRt.updateTuning.firstMs = 1e9;
updateRt.updateTuning.everyMs = 1e9;
let passed = 0;
const failures = [];
async function test(name, fn) {
    // ONLY=addons runs just the tests whose names match, for working on one thing
    if (process.env.ONLY && !new RegExp(process.env.ONLY).test(name)) return;
    // SKIP=late hearing leaves some out, so the slow ones can be shared between runs at the same time
    if (process.env.SKIP && new RegExp(process.env.SKIP).test(name)) return;
    const from = performance.now();
    // a refused request rejects with a plain object, which has no message of its own
    try { await fn(); passed++; } catch (error) {
        // the line of this file that failed, so a failure can be found without hunting
        const where = String(error?.stack ?? "").split("\n").find(line => line.includes("run.mjs:"))?.trim() ?? "";
        failures.push(`${name}\n    ${String(error.message ?? JSON.stringify(error)).split("\n").slice(0, 8).join("\n    ")}${where ? `\n    at ${where.replace(/^at /, "")}` : ""}`);
    }
    // TIMES=1 lists what takes long, for sharing the tests out evenly
    if (process.env.TIMES && performance.now() - from > 400) console.log(`${Math.round(performance.now() - from)} ms ${name}`);
}

const NOW = 1_800_000_000_000;
const { MINUTE, HOUR } = types;
const here = { channelId: "100", guildId: "50" };
const noRules = { forbidden: [], forbiddenAction: "block", ending: "", slowSeconds: 0, wordLimit: 0 };
const config = { rules: noRules, custom: { swaps: [], fillers: [] }, vocabulary: ["yes"], limit: 2000 };
const request = (extra = {}) => ({
    level: "strict", padlock: "timer", durationMs: 30 * MINUTE, hardMs: 24 * HOUR, gag: { layers: ["muffled"], intensity: 5 },
    scope: { kind: "everywhere" }, excluded: [], blockers: [], confinement: [], rules: noRules,
    penalties: { ungagMin: 5, otherDeviceMin: 5, switchOffMin: 5, forbiddenMin: 5, capMin: 12 },
    peekAllowed: true, startedBy: "self", hasKeyholders: true, custom: { swaps: [], fillers: [] }, vocabulary: ["yes"], ...extra
});
const locked = (extra = {}) => ({ ...types.emptyState(), lock: lock.createLock(request(extra), NOW, "L1").value });
const gagged = (extra = {}) => lock.putSoftGag(types.emptyState(), { scope: { kind: "channel", id: "100" }, layers: ["muffled"], intensity: 5, ...extra });
const out = (s, content, extra = {}, cfg = config) => outgoing.processOutgoing(s, { place: here, content, now: NOW, ...extra }, cfg);
const g = (content, layers = ["muffled"], extra = {}) => gags.garble(content, { layers, intensity: 5, ...extra });

// ---- text and gags ----
await test("durations accept words and combinations, refuse the rest", () => {
    assert.equal(text.parseDuration("10min"), 10 * MINUTE);
    assert.equal(text.parseDuration("1h30m"), 90 * MINUTE);
    for (const bad of ["0s", "10", "10minz", "m", "-5m", "5constructor"]) assert.equal(text.parseDuration(bad), null, bad);
});
await test("links, mentions, emoji and code survive a soft gag", () => {
    const input = "see https://example.com/page <@123> <:pepelove:45> <t:99:R> `const a = 1`";
    const result = g(input);
    for (const token of ["https://example.com/page", "<@123>", "<:pepelove:45>", "<t:99:R>", "`const a = 1`"]) assert.ok(result.includes(token), token);
    assert.ok(result.startsWith("smm "));
});
await test("strict gags code", () => assert.ok(!g("`hello`", ["muffled"], { strict: true }).includes("hello")));
await test("accents gagged, capitals kept", () => {
    assert.equal(g("café über"), "cmfm mbmr");
    assert.equal(g("Really LOUD", ["uwu"]), "Weawwy WOUD ~ uwu");
});
await test("reverse keeps emoji and mentions whole", () => {
    const result = g("hi \u{1F600} <@123>", ["reverse-dildo"]);
    assert.ok(result.includes("\u{1F600}") && result.includes("<@123>"), result);
});
await test("cat keeps line breaks", () => assert.ok(g("line one\nline two", ["cat"]).includes("\n")));
await test("anti-cheat folds disguises", () => {
    for (const [input, want] of [["ｈｅｌｌｏ", "hello"], ["h\u200bel\u200blo", "hello"], ["h3ll0", "hello"], ["\u{1F1ED}\u{1F1EE}", "hi"], ["h\u0435llo", "hello"], ["ʜᴇʟʟᴏ", "hello"], ["𝐡𝐞𝐥𝐥𝐨", "hello"], ["h̸e̸l̸l̸o̸", "hello"]])
        assert.equal(text.antiCheat(input), want, JSON.stringify(input));
    assert.equal(text.antiCheat("привет"), "mmmmmm");
});
await test("every gag runs, keeps tokens, and layering is capped", () => {
    for (const gag of gags.GAGS) {
        const result = g("Hello <@123>, this is my sentence with several words I said", [gag.id], { vocabulary: [], custom: { swaps: [["l", "w"]], fillers: ["mm"] } });
        assert.ok(result.includes("<@123>"), `${gag.id} lost the mention: ${result}`);
    }
    // you can pick three; punishments may pile further layers on top
    assert.equal(gags.resolveLayers(["muffled", "muffled", "muffled", "uwu"], "muffled").layers.length, 3);
    assert.ok(g("a perfectly ordinary sentence", ["bit"], {}) !== undefined);
});
await test("intensity changes how much is garbled, deterministically", () => {
    const input = "a quite long sentence with plenty of vowels in it indeed";
    const low = g(input, ["muffled"], { intensity: 1 }), full = g(input);
    assert.notEqual(low, full);
    assert.equal(low, g(input, ["muffled"], { intensity: 1 }));
});
await test("mystery resolves once to a real, hidden gag", () => {
    const setup = gags.resolveLayers(["mystery"], "muffled", () => 0.3);
    assert.equal(setup.hidden, true);
    assert.ok(gags.getGag(setup.layers[0]));
});

// ---- commands ----
await test("only exact commands are exempt", () => {
    assert.equal(commands.parseCommand("!gag 30m uwu ball").ok, true);
    assert.equal(commands.parseCommand("!helpless <@1> 30m").command.target, "1");
    for (const bad of ["!gag tell them everything", "!gag 10minz", "!addtime", "!ungag please", "!status ok"]) assert.equal(commands.parseCommand(bad).ok, false, bad);
    for (const plain of ["!gaggle", "hello !gag", "!toString"]) assert.equal(commands.parseCommand(plain), null, plain);
    assert.equal(commands.parseCommand("!help me escape").ok, false);
});

// ---- locks ----
await test("keyholder locks need a keyholder and timers need a time", () => {
    assert.equal(lock.createLock(request({ padlock: "keyholder", hasKeyholders: false }), NOW, "x").ok, false);
    assert.equal(lock.createLock(request({ durationMs: undefined }), NOW, "x").ok, false);
});
await test("the hard release is whatever you chose, and caps the timer", () => {
    const made = lock.createLock(request({ hardMs: 20 * 24 * HOUR, durationMs: 999 * 24 * HOUR }), NOW, "x").value;
    assert.equal(made.hardReleaseAt - NOW, 20 * 24 * HOUR);
    assert.equal(made.remainingMs, 20 * 24 * HOUR);
});
await test("timer counts active time only; hard release is wall clock", () => {
    const later = lock.tickState(locked(), NOW + 5 * HOUR, 10_000);
    assert.equal(later.lock.remainingMs, 30 * MINUTE - 10_000);
    assert.equal(lock.tickState(locked({ padlock: "keyholder" }), NOW + 24 * HOUR, 0).lock, null);
    assert.equal(lock.tickState(locked(), NOW, 31 * MINUTE).log.history[0].endedBy, "timer");
});
await test("backup copy restores a removed lock but never a released one", () => {
    const stored = locked().lock;
    assert.equal(lock.reconcileLock(null, stored, [], NOW).restored, true);
    assert.equal(lock.reconcileLock(null, stored, ["L1"], NOW).lock, null);
    assert.equal(lock.reconcileLock("garbage", undefined, [], NOW).lock, null);
});
await test("hand-edited deadlines are pulled back in range", () => {
    const edited = { ...locked().lock, hardReleaseAt: Number.MAX_VALUE };
    assert.ok(lock.sanitizeLock(edited, NOW).hardReleaseAt <= NOW + types.LONGEST_MS);
});
await test("penalties stop at the cap", () => {
    let s = locked();
    for (let i = 0; i < 5; i++) s = penalties.addPenalty(s, "ungag", NOW).state;
    assert.equal(s.lock.penaltyMs, 12 * MINUTE);
    assert.equal(s.lock.strikes, 5);
});
const rulesWith = extra => ({ ungagMin: 2, otherDeviceMin: 0, switchOffMin: 0, forbiddenMin: 0, capMin: 60, ...extra });
await test("an offence without minutes gives no strike", () => assert.equal(penalties.addPenalty(locked(), "blocked", NOW).applied, false));
await test("repeats cost more when escalation is on", () => {
    let s = locked({ penalties: rulesWith({ escalate: true }) });
    for (let i = 0; i < 3; i++) s = penalties.addPenalty(s, "ungag", NOW).state;
    assert.equal(s.lock.penaltyMs, (2 + 4 + 6) * MINUTE);
});
await test("every few strikes the extra lands, then expires", () => {
    let s = locked({ penalties: rulesWith({ effect: "blindfold", effectEvery: 2, effectMin: 5 }) });
    s = penalties.addPenalty(s, "ungag", NOW).state;
    assert.equal(events.effectiveRestraints(s, NOW).blindfold, false);
    s = penalties.addPenalty(s, "ungag", NOW).state;
    assert.equal(events.effectiveRestraints(s, NOW).blindfold, true);
    assert.equal(events.effectiveRestraints(s, NOW + 6 * MINUTE).blindfold, false);
    assert.equal(events.tickEvents(s, NOW + 6 * MINUTE, () => 0.5).state.lock.effects.length, 0);
});
await test("a lock without a timer still collects strikes", () => {
    const result = penalties.addPenalty(locked({ padlock: "keyholder" }), "ungag", NOW);
    assert.ok(result.applied);
    assert.equal(result.state.lock.remainingMs, null);
});
await test("lines work off penalty time and nothing more", () => {
    let s = locked({ penalties: rulesWith({ ungagMin: 8 }), work: { phrase: "x", lines: 3, rewardMs: 5 * MINUTE } });
    assert.equal(penalties.workOff(s, NOW).ok, false);
    s = penalties.addPenalty(s, "ungag", NOW).state;
    s = penalties.workOff(s, NOW).value.state;
    s = penalties.workOff(s, NOW).value.state;
    assert.equal(s.lock.remainingMs, 30 * MINUTE);
    assert.equal(penalties.workOff(s, NOW).ok, false);
});
await test("forgiving clears strikes and penalty time but never releases", () => {
    let s = locked({ penalties: rulesWith({ ungagMin: 8, effect: "earmuffs", effectEvery: 1 }) });
    s = penalties.addPenalty(s, "ungag", NOW).state;
    const kind = penalties.forgive(s, undefined, NOW).value.state.lock;
    assert.deepEqual([kind.strikes, kind.effects.length, kind.remainingMs], [0, 0, 30 * MINUTE]);
    assert.ok(penalties.forgive({ ...s, lock: { ...s.lock, remainingMs: MINUTE } }, undefined, NOW).value.state.lock.remainingMs > 0);
});
await test("breaking rules and blockers name their penalty", () => {
    const s = locked({ blockers: ["attachments"], rules: { ...noRules, wordLimit: 1 } });
    assert.equal(out(s, "", { hasAttachments: true }).penalty, "blocked");
    assert.equal(out(s, "two words").penalty, "rule");
    assert.equal(out(locked({ confinement: ["300"] }), "hi").penalty, "confinement");
});

// ---- effects, shuffle, surprises, schedules ----
await test("temporary layers stack up to six", () => {
    const effects = [1, 2, 3, 4, 5, 6, 7, 8].map(() => ({ type: "layer", layer: "cat", until: NOW + 1, source: "penalty" }));
    assert.equal(events.effectiveGag({ layers: ["muffled"], intensity: 5 }, effects, NOW).layers.length, 6);
    assert.equal(events.effectiveGag({ layers: ["muffled"], intensity: 5 }, effects, NOW + 2).layers.length, 1);
});
await test("shuffle changes the gag on its interval only", () => {
    const s = locked({ shuffleMs: 5 * MINUTE });
    assert.deepEqual(events.tickEvents(s, NOW + MINUTE, () => 0.5).state.lock.gag.layers, ["muffled"]);
    assert.notDeepEqual(events.tickEvents(s, NOW + 5 * MINUTE, () => 0.5).state.lock.gag.layers, ["muffled"]);
});
await test("surprises stay inside the chosen kinds", () => {
    const s = locked({ surprise: { everyMs: MINUTE, durationMs: MINUTE, kinds: ["blindfold"] } });
    const next = events.tickEvents(s, NOW + MINUTE, () => 0);
    assert.equal(next.state.lock.effects[0].restraint, "blindfold");
    assert.equal(next.notices.length, 1);
});
await test("schedules parse, span midnight and respect days", () => {
    const parsed = events.parseSchedule("mon-fri 22:00-01:00 ball; sat 10:00-11:00; nonsense; 25:00-26:00");
    assert.deepEqual([parsed.windows.length, parsed.errors.length], [2, 2]);
    const at = (day, hour) => events.activeWindow(parsed.windows, new Date(2026, 10, day, hour, 30));
    assert.ok(at(30, 22));          // Monday 30 November
    assert.ok(at(28, 10));          // Saturday
    assert.equal(at(29, 10), null); // Sunday
    assert.ok(at(28, 0));           // early Saturday belongs to Friday night
    assert.equal(at(30, 0), null);  // early Monday would belong to Sunday
});
await test("a scheduled gag goes on once, can be removed, and never touches a lock", () => {
    const now = new Date(2026, 10, 30, 22, 30).getTime();
    const options = { defaultGag: "muffled", intensity: 5, excluded: ["50"], rng: () => 0.5 };
    const on = events.tickSchedule(types.emptyState(), "22:00-23:00 ball", now, options);
    assert.deepEqual(on.soft[0].layers, ["ball"]);
    assert.equal(out(on, "hello", { now }).action, "pass", "excluded server");
    const off = lock.removeSoftGags(on, { channelId: "200" });
    assert.equal(events.tickSchedule(off, "22:00-23:00 ball", now + MINUTE, options).soft.length, 0);
    assert.equal(events.tickSchedule(locked(), "22:00-23:00 ball", now, options).soft.length, 0);
});

await test("letter emoji can't spell past a strict gag", () => {
    const spelled = "<:letter_h:1><:i:2> <:pepelove:3>";
    assert.equal(g(spelled, ["muffled"], { strict: true }).trim(), "<:pepelove:3>");
    assert.ok(g(spelled).includes("<:i:2>"));
    assert.equal(out(locked(), "<:h:1><:i:2>").content, "mmph");
});
await test("new gag replaces the old timer", () => {
    const s = lock.putSoftGag(gagged({ expiresAt: 1 }), { scope: { kind: "channel", id: "100" }, layers: ["cat"], intensity: 5 });
    assert.equal(s.soft.length, 1);
    assert.equal(s.soft[0].expiresAt, undefined);
});

// ---- command effects ----
const cmdConfig = { defaultGag: "muffled", intensity: 5, helplessDefaultMs: 30 * MINUTE, sharedCooldownMs: 5 * MINUTE, sharedCapMs: HOUR, lockDefaults: () => request() };
const run = (s, line, actor = { kind: "self" }, extra = {}) =>
    actions.executeCommand({ state: s, command: commands.parseCommand(line).command, actor, place: here, now: NOW, config: cmdConfig, newId: () => "N", rng: () => 0.9, ...extra });
const holder = (perms = {}) => ({ kind: "keyholder", id: "7", perms: { ...types.DEFAULT_PERMISSIONS, ...perms } });
/** your own help is in pages: all of them together */
const allOwnHelp = () => [1, 2, 3].map(page => help.ownHelp(undefined, page)).join("\n");

await test("a locked wearer cannot get out, except by safeword", () => {
    for (const line of ["!ungag", "!unlock", "!gag cat", "!loosen", "!removetime 1h", "!blindfold off"]) {
        const result = run(locked(), line);
        assert.ok(result.refused && result.state.lock, line);
    }
    assert.equal(run(locked(), "!ungag").escapeAttempt, true);
    assert.equal(run(locked(), "!safeword").state.lock, null);
});
await test("keyholder permissions are enforced", () => {
    assert.equal(run(types.emptyState(), "!helpless 30m", holder()).state.lock, null);
    assert.equal(run(types.emptyState(), "!helpless 30m", holder({ helpless: true })).state.lock.level, "helpless");
    assert.ok(run(locked(), "!ungag", holder({ release: false })).state.lock);
    assert.ok(run(locked(), "!removetime 5h", holder({ release: false })).state.lock);
    assert.equal(run(locked(), "!removetime 5h", holder()).state.lock, null);
    assert.equal(run(locked(), "!unlock", holder()).state.lock, null);
});
await test("shared time has a cooldown and a per-person cap", () => {
    const first = run(locked(), "!addtime 5h", holder());
    assert.equal(first.state.lock.remainingMs, 90 * MINUTE);
    assert.ok(run(first.state, "!addtime 1m", holder()).refused);
    assert.ok(run(first.state, "!addtime 1m", holder(), { now: NOW + 6 * MINUTE }).refused);
});
await test("self lock asks for confirmation instead of locking", () => {
    const result = run(types.emptyState(), "!helpless 20m");
    assert.equal(result.confirm.level, "helpless");
    assert.equal(result.state.lock, null);
});

// ---- new commands ----
await test("keyholders get help that matches their permissions", () => {
    assert.equal(commands.parseCommand("!gag help").command.name, "help");
    const index = run(types.emptyState(), "!help", holder()).reply;
    // what they may use is plain; what they may not is struck through, so they know it exists
    assert.ok(index.includes("- `!help locks`") && index.includes("~~`!help punish`"), index);
    assert.ok(run(types.emptyState(), "!help locks", holder()).reply.includes("!addtime"));
    const shut = run(types.emptyState(), "!help punish", holder()).reply;
    assert.ok(shut.includes("~~`!punish") && !/^- `!punish /m.test(shut) && shut.includes("(needs Punish)"), "not allowed, and said what it needs");
    assert.equal(run(types.emptyState(), "!help").reply, "");
});
await test("keyholder help names every gag type, and still fits in one message", () => {
    const everything = Object.fromEntries(Object.keys(types.DEFAULT_PERMISSIONS).map(k => [k, true]));
    const nothing = Object.fromEntries(Object.keys(types.DEFAULT_PERMISSIONS).map(k => [k, false]));
    const full = run(types.emptyState(), "!help gags", holder(everything)).reply;
    for (const id of gags.GAG_IDS) assert.match(full, new RegExp(`(^|[ ,])${id}(,|$)`, "m"), id);
    for (const permission of ["gag", "lock", "helpless"])
        assert.ok(run(types.emptyState(), "!help gags", holder({ ...nothing, [permission]: true })).reply.includes("reverse-dildo"), permission);
    assert.match(run(types.emptyState(), "!help gags", holder(nothing)).reply, /~~[^~]*reverse-dildo[^~]*~~/, "nothing to use them with: struck through");
    for (const topic of ["", ...help.HELP_TOPICS]) {
        const reply = run(types.emptyState(), `!help ${topic}`, holder(everything)).reply;
        assert.ok(reply.length > 40 && fmt.splitCard(reply).every(part => part.length <= 2000), `${topic}: ${reply.length}`);
        assert.ok(!reply.includes("|"), `${topic} uses pipes`);
    }
});
await test("punishing needs its own permission", () => {
    assert.ok(run(locked(), "!punish 10m", holder()).refused);
    const result = run(locked({ penalties: rulesWith({}) }), "!punish 10m", holder({ punish: true }));
    assert.equal(result.state.lock.strikes, 1);
    assert.equal(result.state.lock.remainingMs, 40 * MINUTE);
});

// ---- outgoing pipeline ----
await test("former bypasses are gagged", () => {
    for (const content of ["!hey this is clear", "Gagged <@ this is clear", "this is clear GagSpeakMeV3 Help"])
        assert.equal(out(gagged(), content).action, "gag", content);
    assert.equal(out(gagged(), "!ungag").action, "pass");
});
await test("edits are gagged unless unchanged", () => {
    assert.equal(out(gagged(), "new words", { isEdit: true, previousContent: "old" }).action, "gag");
    assert.equal(out(gagged(), "old", { isEdit: true, previousContent: "old" }).action, "pass");
});
await test("other places pass; confinement and exclusions", () => {
    assert.equal(out(gagged(), "hello", { place: { channelId: "200" } }).action, "pass");
    assert.equal(out(locked({ confinement: ["300"] }), "hello").action, "block");
    assert.equal(out(locked({ confinement: ["300"], excluded: ["50"] }), "hello").action, "pass");
});
await test("blockers", () => {
    const s = locked({ blockers: ["attachments", "links", "gifs", "stickers", "forwarding"] });
    assert.equal(out(s, "", { hasAttachments: true }).action, "block");
    assert.equal(out(s, "", { hasStickers: true }).action, "block");
    assert.equal(out(s, "", { isForward: true }).action, "block");
    assert.equal(out(s, "https://tenor.com/view/x").action, "block");
});
await test("message rules", () => {
    const with_ = rules => ({ ...config, rules: { ...noRules, ...rules } });
    assert.equal(out(gagged(), "one two three", {}, with_({ wordLimit: 2 })).action, "block");
    assert.equal(out(gagged(), "say secret now", {}, with_({ forbidden: ["secret"] })).action, "block");
    assert.equal(out(gagged(), "say s3cr3t now", {}, with_({ forbidden: ["secret"] })).action, "block");
    assert.equal(out(gagged(), "secretly", {}, with_({ forbidden: ["secret"] })).action, "gag");
    assert.equal(out(gagged(), "hi", { lastSentAt: NOW - 1000 }, with_({ slowSeconds: 5 })).action, "block");
    assert.equal(out(gagged(), "hello", {}, with_({ ending: "please" })).action, "block");
    assert.equal(out(gagged(), "hello please", {}, with_({ ending: "please" })).content, "hmllm please");
});
await test("too long once gagged is blocked", () => assert.equal(out(gagged({ layers: ["loose"] }), "ae ".repeat(300)).action, "block"));

await test("a lock keeps its own word lists", () => {
    const loose = { ...config, vocabulary: ["hello"] };
    assert.equal(out(locked({ gag: { layers: ["vocabulary"], intensity: 5 } }), "hello yes", {}, loose).content, "mmph yes");
    assert.notEqual(out(locked({ gag: { layers: ["custom"], intensity: 5 } }), "hello", {}, loose).content, "hello");
});
await test("threads belong to their channel", () => {
    const thread = { channelId: "101", parentId: "100", guildId: "50" };
    assert.equal(out(gagged(), "hello", { place: thread }).action, "gag");
    assert.equal(out(locked({ excluded: ["100"] }), "hello", { place: thread }).action, "pass");
    assert.equal(out(locked({ confinement: ["100"] }), "hello", { place: thread }).action, "gag");
});

// ---- network guard ----
const guard = (s, method, data, marked = false) => network.guardRequest(method, data, {
    state: s, now: NOW, place: id => ({ channelId: id, guildId: "50" }), isMarked: () => marked,
    process: msg => outgoing.processOutgoing(s, msg, config)
});
await test("sends, edits, forum posts and polls are gagged", () => {
    const s = locked();
    assert.equal(guard(s, "post", { url: "/channels/100/messages", body: { content: "hello" } }).data.body.content, "hmllm");
    assert.equal(guard(s, "patch", { url: "/channels/100/messages/5", body: { content: "hello" } }).data.body.content, "hmllm");
    const forum = guard(s, "post", { url: "/channels/100/threads?use_nested_fields=true", body: { name: "title", message: { content: "hello" } } }).data.body;
    assert.deepEqual([forum.name, forum.message.content], ["tmtlm", "hmllm"]);
    const poll = guard(s, "post", { url: "/channels/100/messages", body: { content: "", poll: { question: { text: "yes" }, answers: [{ poll_media: { text: "okay" } }] } } }).data.body.poll;
    assert.deepEqual([poll.question.text, poll.answers[0].poll_media.text], ["yms", "mkmy"]);
    const multi = guard(s, "post", { url: "/channels/100/messages", fields: [{ name: "payload_json", value: JSON.stringify({ content: "hello" }) }] });
    assert.equal(JSON.parse(multi.data.fields[0].value).content, "hmllm");
});
await test("marked text is not gagged twice but blockers still apply", () => {
    const data = { url: "/channels/100/messages", body: { content: "hmllm", attachments: [{}] } };
    assert.equal(guard(locked(), "post", data, true).data.body.content, "hmllm");
    assert.equal(guard(locked({ blockers: ["attachments"] }), "post", data, true).allow, false);
});
await test("saving a channel's settings never renames it", () => {
    assert.equal(guard(locked(), "patch", { url: "/channels/100", body: { name: "general", topic: "x" } }).data.body.name, "general");
});
await test("a guard that cannot read a message blocks it only while gagged", () => {
    const broken = { url: "/channels/100/messages", fields: [{ name: "payload_json", value: "{oops" }] };
    assert.throws(() => guard(locked(), "post", broken));
});
await test("reactions, soundboard, nickname and bot text are blocked by a lock", () => {
    const s = locked({ blockers: ["reactions", "soundboard", "nickname", "botCommands"] });
    assert.equal(guard(s, "put", { url: "/channels/100/messages/5/reactions/x/@me" }).allow, false);
    assert.equal(guard(s, "post", { url: "/channels/100/send-soundboard-sound", body: {} }).allow, false);
    assert.equal(guard(s, "patch", { url: "/guilds/50/members/@me", body: { nick: "free" } }).allow, false);
    const bot = options => guard(s, "post", { url: "/interactions", body: { type: 2, channel_id: "100", data: { options } } }).allow;
    assert.equal(bot([{ type: 1, options: [{ type: 3, value: "hi" }] }]), false);
    assert.equal(bot([{ type: 4, value: 3 }]), true);
    assert.equal(guard(gagged(), "put", { url: "/channels/100/messages/5/reactions/x/@me" }).allow, true);
});

// editing while locked is how many of the tests below work, so "no edits" is tested on its own
globalThis.store.noEdits = false;
// the card that says what started comes 20 seconds after each start: out of the way here, and asked for directly where it is tested
globalThis.store.startReport = false;

// ---- the whole plugin ----
const wait = () => new Promise(resolve => setTimeout(resolve, 5));
const post = (content, channel = "100", extra = {}) => globalThis.rest.post({ url: `/channels/${channel}/messages`, body: { content, ...extra } });
let id = 0;
const incoming = (content, from, extra = {}) => plugin.flux.MESSAGE_CREATE({ message: { id: String(++id), channel_id: "100", content, author: { id: from }, mentions: [{ id: "1" }], ...extra } });
const type = async content => {
    const msg = { content };
    let result;
    for (const listener of globalThis.sendListeners) {
        result = await listener("100", msg, {}, {});
        if (result?.cancel) break;
    }
    return { msg, result };
};

globalThis.store.gaggedChannelsJson = JSON.stringify({ 100: { type: "bubble" } });
await plugin.start();

await test("old gags carry over", () => {
    assert.deepEqual(state.getState().soft[0].layers, ["bubble"]);
    assert.equal(globalThis.store.gaggedChannelsJson, "{}");
});
await test("typed message is gagged once across both nets", async () => {
    const { msg } = await type("hello");
    assert.equal(msg.content, "hhllh");
    sent.length = 0;
    await post(msg.content);
    assert.equal(sent[0].body.content, "hhllh");
    await post("another way out", "100");
    assert.notEqual(sent[1].body.content, "another way out");
});
await test("strangers and unmentioned commands are ignored", async () => {
    state.setState(types.emptyState());
    incoming("!gag <@1>", "666");
    globalThis.store.keyholders = { 7: { ...types.DEFAULT_PERMISSIONS, helpless: true } };
    incoming("!gag", "7", { mentions: [] });
    incoming("!gag <@999>", "7");
    assert.equal(state.getState().soft.length, 0);
});
await test("keyholder starts a helpless lock, gets an ungagged reply, off switch greys out", async () => {
    sent.length = 0;
    incoming("!helpless <@1> 30m cat", "7");
    await wait();
    assert.equal(state.getState().lock?.level, "helpless");
    assert.equal(plugin.required, true);
    assert.match(sent[0].body.content, /^✅ Locked \(helpless\)/);
});
await test("locked: self ungag refused, reactions blocked, voice restraint mutes", async () => {
    // the stricter way, with your own commands not reaching past the lock
    globalThis.store.ownCommands = false;
    incoming("!ungag", "1", { nonce: "n1" });
    assert.ok(state.getState().lock);
    await assert.rejects(globalThis.rest.put({ url: "/channels/100/messages/5/reactions/x/@me" }));
    globalThis.call = "100";
    incoming("!mute <@1> on", "7");
    await wait();
    assert.equal(globalThis.muted, true);
});
await test("blocked send calls Discord's callback", async () => {
    let response;
    await globalThis.rest.post({ url: "/channels/100/send-soundboard-sound", body: {} }, r => { response = r; }).catch(() => {});
    await wait();
    assert.equal(response.status, 403);
});
await test("message from another device is recorded; own client's is not", async () => {
    const events = () => state.getState().log.events.filter(e => e.text.includes("another device")).length;
    // the "!ungag" above never passed through this client, so it already counts as one
    const before = events();
    await post("hello", "100", { nonce: "n2" });
    incoming(sent.at(-1).body.content, "1", { nonce: "n2" });
    assert.equal(events(), before);
    incoming("typed on my phone", "1", { nonce: "phone" });
    assert.equal(events(), before + 1);
});
await test("switching off leaves the lock, restores Discord and the mic; switching on penalises", async () => {
    globalThis.store.penaltySwitchOffMinutes = 5;
    state.setState({ ...state.getState(), lock: { ...state.getState().lock, penalties: { ...state.getState().lock.penalties, switchOffMin: 5 }, penaltyMs: 0 } });
    const before = state.getState().lock.remainingMs;
    await new Promise(r => setTimeout(r, 1600));
    plugin.stop();
    assert.equal(globalThis.rest.post, original.post);
    assert.equal(globalThis.muted, false);
    assert.equal(plugin.required, false);
    assert.ok(state.getState().lock.stoppedAt);
    await plugin.start();
    assert.ok(state.getState().lock.remainingMs > before + 4 * MINUTE);
    assert.equal(plugin.required, true);
});
await test("wiping the settings does not remove the lock", async () => {
    await wait();
    plugin.stop();
    globalThis.store.state = null;
    await plugin.start();
    assert.equal(state.getState().lock?.level, "helpless");
});
await test("typed !safeword releases everything and is not sent", async () => {
    const { result } = await type("!safeword");
    assert.deepEqual(result, { cancel: true });
    assert.equal(state.getState().lock, null);
    assert.equal(plugin.required, false);
    await wait();
    plugin.stop();
    await plugin.start();
    assert.equal(state.getState().lock, null, "a released lock came back");
});
await test("an unreadable message is not sent while gagged, and is while not", async () => {
    const broken = { url: "/channels/100/messages", fields: [{ name: "payload_json", value: "{oops" }] };
    state.setState(locked());
    sent.length = 0;
    await assert.rejects(globalThis.rest.post(broken));
    assert.equal(sent.length, 0);
    state.setState(types.emptyState());
    await globalThis.rest.post(broken);
    assert.equal(sent.length, 1);
    globalThis.errors.length = 0; // both logged on purpose
});
await test("local-only messages are not another device", () => {
    state.setState(locked());
    incoming("preview", "1", { flags: 64 });
    assert.equal(state.getState().log.events.length, 0);
    state.setState(types.emptyState());
});
await test("slash commands run", async () => {
    const gag = plugin.commands.find(c => c.name === "gag");
    const call = (name, options = []) => gag.execute([{ name, options }], { channel: { id: "100" } });
    call("on", [{ name: "styles", value: "ball+cat" }, { name: "time", value: "5m" }, { name: "scope", value: "everywhere" }]);
    assert.deepEqual(state.getState().soft[0].scope, { kind: "everywhere" });
    call("on", [{ name: "time", value: "soon" }]);
    assert.match(globalThis.local.at(-1), /isn't a time/);
    call("preset", [{ name: "action", value: "save" }, { name: "name", value: "p" }]);
    call("off");
    assert.equal(state.getState().soft.length, 0);
    call("preset", [{ name: "action", value: "apply" }, { name: "name", value: "p" }]);
    assert.deepEqual(state.getState().soft[0].layers, ["ball", "cat"]);
});
await test("a lock is refused when the network guard is off", () => {
    state.setState(types.emptyState());
    const theirs = () => Promise.resolve();
    globalThis.rest.post = theirs;
    const outcome = engine.runCommand(commands.parseCommand("!helpless 5m").command, { kind: "keyholder", id: "7", perms: { ...types.DEFAULT_PERMISSIONS, helpless: true } }, here);
    assert.ok(outcome.refused && !state.getState().lock);
});
await test("the settings safeword releases a lock while the plugin is switched off", async () => {
    globalThis.rest.post = original.post;
    await plugin.start();
    state.setState(locked());
    // keep it inside the real clock, or reloading would expire it before the safeword runs
    state.setState({ ...state.getState(), lock: { ...state.getState().lock, startedAt: Date.now(), hardReleaseAt: Date.now() + HOUR, lastSeenAt: Date.now() } });
    plugin.stop();
    assert.ok(state.getState().lock);
    plugin.settings.store.state = JSON.parse(JSON.stringify(state.getState()));
    engine.safeword();
    await wait();
    assert.equal(state.getState().lock, null);
    await plugin.start();
    assert.equal(state.getState().lock, null);
});
const keyholder = extra => ({ 7: { ...types.DEFAULT_PERMISSIONS, helpless: true, ...extra } });
const liveLock = (extra = {}) => lock.createLock(request(extra), Date.now(), "live" + ++id).value;

await test("gagging runs after text rewriting plugins, and only once", async () => {
    plugin.stop();
    const starting = plugin.start();
    const rewrite = (_, msg) => { msg.content = msg.content.replace("brb", "be right back"); };
    globalThis.sendListeners.add(rewrite);
    await starting;
    await wait();
    state.setState(lock.putSoftGag(types.emptyState(), { scope: { kind: "channel", id: "100" }, layers: ["cat"], intensity: 5 }));
    const { msg } = await type("brb");
    assert.equal(msg.content, "be nya~ right nya~ back meow!");
    const [ours] = [...globalThis.sendListeners].slice(-1);
    ours("100", msg, {}, {});
    assert.equal(msg.content, "be nya~ right nya~ back meow!");
    globalThis.sendListeners.delete(rewrite);
});
await test("an unreadable keyholder command never echoes their words", async () => {
    globalThis.store.keyholders = keyholder();
    sent.length = 0;
    globalThis.alerts.length = 0;
    incoming("!gag <@1> @everyone", "7", { channel_id: "900" });
    await wait();
    assert.equal(sent.length, 1);
    assert.ok(!sent[0].body.content.includes("everyone"), sent[0].body.content);
});
await test("a keyholder's action raises an alert", async () => {
    state.setState(types.emptyState());
    globalThis.alerts.length = 0;
    incoming("!gag <@1> ball", "7");
    assert.ok(globalThis.alerts.some(a => a.includes("!gag")), String(globalThis.alerts));
});
await test("mercy goes to the keyholder's DM, then has to wait", async () => {
    globalThis.store.keyholders = keyholder();
    state.setState({ ...types.emptyState(), lock: liveLock() });
    await new Promise(r => setTimeout(r, 3100)); // the reply limiter
    sent.length = 0;
    assert.match(engine.askMercy(), /Asked/);
    await wait();
    assert.equal(sent[0].url, "/channels/900/messages");
    assert.match(engine.askMercy(), /again in/);
});
await test("breaking confinement and a keyholder's punishment both give strikes", async () => {
    state.setState({ ...types.emptyState(), lock: liveLock({ penalties: rulesWith({ confinementMin: 1 }), confinement: ["300"] }) });
    assert.deepEqual((await type("let me out")).result, { cancel: true });
    assert.equal(state.getState().lock.strikes, 1);
    incoming("!punish <@1>", "7");
    assert.equal(state.getState().lock.strikes, 1, "no punish permission yet");
    globalThis.store.keyholders = keyholder({ punish: true });
    incoming("!punish <@1>", "7");
    assert.equal(state.getState().lock.strikes, 2);
    engine.safeword();
    assert.equal(state.getState().lock, null);
});
const findItem = (node, itemId) => {
    if (Array.isArray(node)) return node.map(n => findItem(n, itemId)).find(Boolean);
    if (!node?.props) return;
    return node.props.id === itemId ? node : findItem(node.props.children, itemId);
};
const pressUserMenu = (userId, itemId) => {
    const children = [];
    plugin.contextMenus["user-context"](children, { user: { id: userId } });
    findItem(children, itemId).props.action();
};
const savable = () => structuredClone(globalThis.settingsPlain);

await test("several keyholders can be added, changed and removed and still save", () => {
    state.setState(types.emptyState());
    globalThis.store.keyholders = {};
    pressUserMenu("7", "vc-voicebox-keyholder");
    pressUserMenu("8", "vc-voicebox-keyholder");
    pressUserMenu("9", "vc-voicebox-keyholder");
    pressUserMenu("8", "vc-voicebox-perm-lock");
    pressUserMenu("7", "vc-voicebox-keyholder");
    assert.deepEqual(Object.keys(savable().plugins.Voicebox.keyholders).sort(), ["8", "9"]);
    assert.equal(savable().plugins.Voicebox.keyholders["8"].lock, true);
});
await test("several presets can be saved and deleted and still save", () => {
    const gag = plugin.commands.find(c => c.name === "gag");
    const preset = (action, name) => gag.execute([{ name: "preset", options: [{ name: "action", value: action }, { name: "name", value: name }] }], { channel: { id: "100" } });
    globalThis.store.presets = {};
    for (const name of ["a", "b", "c"]) preset("save", name);
    preset("delete", "a");
    assert.deepEqual(Object.keys(savable().plugins.Voicebox.presets).sort(), ["b", "c"]);
});
/** a fresh reply queue: answers wait their turn, so earlier tests would otherwise hold this one up */
const freshReplies = async () => { plugin.stop(); await plugin.start(); };
await test("a save that fails never blocks a message, a reply or switching off", async () => {
    globalThis.store.keyholders = keyholder();
    state.setState(types.emptyState());
    await freshReplies();
    globalThis.failSaves = true;
    try {
        sent.length = 0;
        globalThis.toasts.length = 0;
        incoming("!gag <@1> muffled 1m", "7", { channel_id: "100" });
        await wait();
        assert.equal(sent.length, 1, "the keyholder got no reply");
        const { msg, result } = await type("I'll tickle you");
        assert.equal(result, undefined, "the message was cancelled");
        assert.equal(msg.content, "M'll tmcklm ymm");
        assert.ok(globalThis.toasts.some(t => t.includes("couldn't be saved")), String(globalThis.toasts));
        assert.doesNotThrow(() => plugin.stop());
    } finally {
        globalThis.failSaves = false;
        globalThis.errors.length = 0; // logged on purpose
    }
    await plugin.start();
});
// ---- V3 ----
await test("new gags garble and keep mentions", () => {
    assert.ok(g("hello <@1>", ["emoji"]).includes("<@1>") && !g("hello", ["emoji"]).includes("hello"));
    assert.equal(g("string apple", ["piglatin"]), "ingstray appleyay");
    assert.ok(g("hi there", ["parrot"]).endsWith("there, there!"));
    assert.equal(g("Hi\nYou", ["whisper"]), "-# hi\n-# you");
    assert.equal(g("a||b", ["spoiler"]), "||ab||");
});
await test("creeping gags climb", () => {
    const worn = { layers: ["muffled"], intensity: 1, creep: { since: NOW, everyMs: MINUTE } };
    assert.equal(events.effectiveGag(worn, [], NOW + 3 * MINUTE).intensity, 4);
    assert.equal(events.effectiveGag(worn, [], NOW + HOUR).intensity, 10);
});

// ---- more intensity ----
const SAID = "Hello there, how are you doing today? Absolutely wonderful! <@1> https://x.y/Ab";
const hard = intensity => g(SAID, ["bit"], { intensity });
const typed = out => out.replace("<@1>", "").replace("https://x.y/Ab", "");
await test("each intensity above five bites harder", () => {
    assert.ok(/[A-Z]/.test(typed(hard(5))) && /[,?!]/.test(typed(hard(5))), "five is the old full strength");
    assert.ok(hard(6).split(" ").length > hard(5).split(" ").length, "six adds noises");
    assert.ok(!/[A-Z.,;:!?"]/.test(typed(hard(7))), `seven flattens: ${hard(7)}`);
    assert.ok(hard(8).includes("…"), `eight swallows words: ${hard(8)}`);
    assert.ok(typed(hard(9)).match(/\p{L}+/gu).every(w => w.length <= 3), `nine clips: ${hard(9)}`);
    assert.ok(typed(hard(10)).match(/\p{L}+/gu).every(w => /^m+$/.test(w)), `ten is only m: ${hard(10)}`);
});
await test("links and mentions survive the top intensity, and nothing goes past it", () => {
    assert.ok(hard(10).includes("<@1>") && hard(10).includes("https://x.y/Ab"));
    assert.equal(hard(15), hard(10));
});
await test("tightening reaches ten and stops", () => {
    const tight = run(gagged(), "!tighten 9").state;
    assert.equal(tight.soft[0].intensity, 10);
    const stacked = [1, 2, 3].map(() => ({ type: "intensity", amount: 3, until: NOW + 1, source: "penalty" }));
    assert.equal(events.effectiveGag({ layers: ["muffled"], intensity: 5 }, stacked, NOW).intensity, 10);
});

// ---- more restrictions ----
const wearing = (...keys) => ({ ...gagged(), restraints: { ...types.noRestraints(), ...Object.fromEntries(keys.map(k => [k, true])) } });
await test("a corset lets only the first six words out", () => {
    const said = out(wearing("corset"), "one two three four five six seven eight").content;
    assert.ok(said.endsWith("…"), said);
    assert.equal(said.replace("…", "").trim().split(/\s+/).length, 6);
    assert.ok(!out(wearing("corset"), "one two").content.includes("…"));
});
await test("meek removes capitals and exclamation marks", () => assert.ok(!/[A-Z!]/.test(out(wearing("meek"), "HELLO There!!").content)));
await test("a poker face strips emoji and blocks stickers", () => {
    const said = out(wearing("blankface"), "hi 😀 <:smile:123> ❤️ 🇳🇱 1️⃣ 👨‍👩‍👧 ©").content;
    assert.ok(!/\p{Emoji_Presentation}|smile|️|⃣|‍/u.test(said), said);
    assert.ok(said.includes("©"), said);
    assert.equal(out(wearing("blankface"), "", { hasStickers: true }).action, "block");
});
await test("sealed lips stop edits, but not the plugin's own", () => {
    const edit = { isEdit: true, previousContent: "old" };
    assert.equal(out(wearing("sealed"), "new", edit).action, "block");
    assert.notEqual(out(wearing("sealed"), "new", { ...edit, alreadyGagged: true }).action, "block");
    assert.notEqual(out(gagged(), "new", edit).action, "block");
    assert.notEqual(out({ ...wearing("sealed"), soft: [] }, "new", edit).action, "block", "only while gagged");
});
await test("cuffs stop reactions and the soundboard while gagged", () => {
    const react = s => guard(s, "put", { url: "/channels/100/messages/5/reactions/x/@me" }).allow;
    const sound = s => guard(s, "post", { url: "/channels/100/send-soundboard-sound", body: {} }).allow;
    assert.deepEqual([react(wearing("cuffs")), sound(wearing("cuffs"))], [false, false]);
    assert.deepEqual([react(gagged()), react({ ...wearing("cuffs"), soft: [] })], [true, true]);
});
await test("a casual gag does not inherit a lock's blockers", () => {
    const s = { ...gagged(), lock: locked({ scope: { kind: "channel", id: "200" }, blockers: ["reactions"] }).lock };
    assert.ok(guard(s, "put", { url: "/channels/100/messages/5/reactions/x/@me" }).allow);
});
await test("new restrictions arrive on the ladder", () => {
    let s = locked({ penalties: rulesWith({ effect: "ladder", effectEvery: 1, effectMin: 5, ladder: "1: cuffs, hood; 2: corset, sealed, meek, blankface, blinkers" }) });
    s = penalties.addPenalty(s, "ungag", NOW).state;
    s = penalties.addPenalty(s, "ungag", NOW).state;
    const on = events.effectiveRestraints(s, NOW);
    for (const key of ["cuffs", "hood", "corset", "sealed", "meek", "blankface", "blinkers"]) assert.ok(on[key], key);
    assert.ok(events.effectiveBlockers(s, NOW).includes("reactions"));
});
await test("every profile's ladder is understood, and Extreme goes past ten strikes", () => {
    for (const [name, profile] of Object.entries(templates.PENALTY_PROFILES))
        assert.deepEqual(penalties.parseLadder(profile.penaltyLadder).errors, [], name);
    assert.ok(penalties.parseLadder(templates.PENALTY_PROFILES.Extreme.penaltyLadder).tiers.length >= 10);
});
await test("!restrain needs its own permission and takes several at once", () => {
    assert.equal(commands.parseCommand("!restrain").ok, false);
    assert.equal(commands.parseCommand("!restrain handcuffs").ok, false);
    assert.ok(run(types.emptyState(), "!restrain cuffs", holder()).refused);
    const done = run(types.emptyState(), "!restrain cuffs hood on", holder({ restrain: true }));
    assert.ok(done.state.restraints.cuffs && done.state.restraints.hood, done.reply);
    assert.equal(run(done.state, "!restrain cuffs off", holder({ restrain: true })).state.restraints.cuffs, false);
    assert.ok(run(types.emptyState(), "!restrain meek").state.restraints.meek);
    assert.ok(run(locked(), "!restrain meek off").refused);
});
await test("the ladder hands out punishments that stack", () => {
    let s = locked({ penalties: rulesWith({ effect: "ladder", effectEvery: 1, effectMin: 5, ladder: "1: blindfold; 2: slow, nomedia, layer" }) });
    s = penalties.addPenalty(s, "ungag", NOW).state;
    assert.ok(events.effectiveRestraints(s, NOW).blindfold);
    s = penalties.addPenalty(s, "ungag", NOW).state;
    s = penalties.addPenalty(s, "ungag", NOW).state;
    assert.equal(events.effectiveRules(s, noRules, NOW).slowSeconds, 30);
    assert.ok(events.effectiveBlockers(s, NOW).includes("links"));
    const slow = s.lock.effects.filter(e => e.type === "rule");
    assert.deepEqual([slow.length, slow[0].until - NOW], [1, 10 * MINUTE], "the repeat made it longer");
    assert.ok(s.lock.effects.filter(e => e.type === "layer").length >= 1);
});
await test("keyholder rules need permission, never echo, and apply", () => {
    assert.ok(run(locked(), "!ending sir", holder()).refused);
    const made = run(locked(), "!ending sir", holder({ rules: true }));
    assert.ok(!made.reply.includes("sir"));
    assert.equal(out(made.state, "hello").action, "block");
    assert.equal(commands.parseCommand("!ending <@1> @everyone").ok, false);
    assert.equal(commands.parseCommand("!ending see https://x.y").ok, false);
});
await test("a command carrying words is gagged when the wearer types it", () => assert.equal(out(gagged(), "!ending hello there").action, "gag"));
await test("tasks: set, report, approve", () => {
    let s = run(locked(), "!task 10m say hi", holder()).state;
    const reported = run(s, "!done");
    assert.equal(reported.taskDone, "7");
    s = run(reported.state, "!approve", holder()).state;
    assert.equal(s.lock.remainingMs, 20 * MINUTE);
});
await test("the wheel needs the lock permission", () => {
    assert.ok(run(types.emptyState(), "!spin", holder()).refused);
    assert.ok(run(types.emptyState(), "!spin", holder({ lock: true })).state.lock);
});
await test("a switched-off safeword refuses, and only moves while wearing nothing", async () => {
    state.setState(types.emptyState());
    assert.equal(engine.setSafeword(false), null);
    state.setState({ ...state.getState(), lock: liveLock({ noSafeword: true }) });
    assert.ok(engine.setSafeword(true));
    await type("!safeword");
    assert.ok(state.getState().lock, "released anyway");
    assert.ok(run(state.getState(), "!safeword").refused);
});
await test("it works again when saving breaks", async () => {
    globalThis.failSaves = true;
    state.setState({ ...state.getState() });
    globalThis.failSaves = false;
    globalThis.errors.length = 0;
    await type("!safeword");
    assert.equal(state.getState().lock, null);
});
await test("replies answer the command", async () => {
    globalThis.store.keyholders = keyholder();
    await freshReplies();
    sent.length = 0;
    incoming("!status <@1>", "7");
    await wait();
    assert.equal(sent.length, 1);
});
await test("sealed lips don't stop the plugin re-gagging another device's message", async () => {
    state.setState({ ...gagged(), restraints: { ...types.noRestraints(), sealed: true } });
    sent.length = 0;
    phoneActions.resetQueue();
    globalThis.store.regagOtherDevice = true;
    phoneActions.handleDevice({ id: "55", channel_id: "100", content: "hello there" }, false);
    await wait();
    assert.deepEqual(sent.map(s => [s.m, s.body.content]), [["patch", "hmllm thmrm"]]);
});
// ---- V3.7: gags ----
await test("the panel gag lets only first letters out", () => assert.equal(g("Hello there <@1>", ["panel"]), "Hmm tmm <@1>"));
await test("muzzle, pony bit and latex hood each sound different", () => {
    assert.ok(g("please let me speak", ["muzzle"]).split(" ").every(w => /^(grr+|hnn|whrr|\*whine\*)$/.test(w)));
    const pony = g("sister says this is super nice today friend", ["pony"]);
    assert.ok(/\*(snort|huff)\*/.test(pony) && pony.includes("th") && !pony.includes("sis"), pony);
    const latex = g("hello there friend how are you today", ["latex"]);
    assert.ok(latex.includes("mm") && /\*(hhhfff|sssh|creak)\*/.test(latex), latex);
});
await test("the inflatable gag swells with messages and eases with silence", () => {
    const worn = { layers: ["inflatable"], intensity: 2 };
    const s = { ...types.emptyState(), sent: [NOW - 3000, NOW - 2000, NOW - 1000] };
    assert.equal(events.wornGag(s, worn, false, NOW).intensity, 5);
    assert.equal(events.wornGag(s, worn, false, NOW + 4 * 90_000).intensity, 2);
    assert.equal(events.wornGag(s, { layers: ["muffled"], intensity: 2 }, false, NOW).intensity, 2);
    assert.notEqual(g("hello", ["inflatable"]), "hello");
});

// ---- V3.7: speech ----
const all = Object.fromEntries(Object.keys(types.DEFAULT_PERMISSIONS).map(k => [k, true]));
const boss = holder(all);
const ruled = extra => ({ ...config, rules: { ...noRules, ...extra } });
await test("the choker limits characters, tighter at each level", () => {
    const at = level => ({ ...wearing("choker"), chokerLevel: level });
    for (const [level, limit] of [[1, 160], [2, 80], [3, 40]]) {
        assert.equal(out(at(level), "a".repeat(limit)).action, "gag", `level ${level}`);
        assert.equal(out(at(level), "a".repeat(limit + 1)).action, "block", `level ${level}`);
    }
});
await test("choker punishments pile up into higher levels", () => {
    let s = locked({ penalties: rulesWith({ effect: "choker", effectEvery: 1 }) });
    for (const level of [1, 2, 3, 3]) {
        s = penalties.addPenalty(s, "ungag", NOW).state;
        assert.equal(events.chokerLevel(s, NOW), level);
    }
});
await test("!choker sets the level", () => {
    assert.ok(run(types.emptyState(), "!choker 2", holder()).refused);
    const on = run(types.emptyState(), "!choker 2", boss).state;
    assert.deepEqual([on.restraints.choker, events.chokerLevel(on, NOW)], [true, 2]);
    assert.equal(run(on, "!choker off", boss).state.restraints.choker, false);
    assert.equal(commands.parseCommand("!choker 7").ok, false);
});
await test("a ration stops messages once the hour's allowance is used", () => {
    const used = { ...gagged(), sent: [NOW - 2000, NOW - 1000] };
    assert.equal(out(used, "hi", {}, ruled({ ration: 3 })).action, "gag");
    assert.equal(out(used, "hi", {}, ruled({ ration: 2 })).action, "block");
    assert.equal(out(used, "hi", { isEdit: true }, ruled({ ration: 2 })).action, "gag", "edits aren't messages");
    assert.equal(out({ ...used, granted: 1 }, "hi", {}, ruled({ ration: 2 })).action, "gag");
    assert.equal(out({ ...gagged(), sent: [NOW - 2 * HOUR, NOW - HOUR - 1] }, "hi", {}, ruled({ ration: 1 })).action, "gag");
});
await test("granted messages are only spent beyond the ration", () => {
    let s = { ...gagged(), granted: 2 };
    s = binding.recordSend(s, 1, NOW).state;
    assert.deepEqual([s.sent.length, s.granted], [1, 2]);
    s = binding.recordSend(s, 1, NOW + 1).state;
    assert.deepEqual([s.sent.length, s.granted], [2, 1]);
});
await test("keyholders set and top up a ration", () => {
    assert.ok(run(types.emptyState(), "!ration 5", holder()).refused);
    const made = run(types.emptyState(), "!ration 5", boss).state;
    assert.equal(events.effectiveRules(made, noRules, NOW).ration, 5);
    assert.equal(events.effectiveRules(made, { ...noRules, ration: 3 }, NOW).ration, 3, "the strictest wins");
    assert.equal(run(made, "!grant 4", boss).state.granted, 4);
    assert.equal(events.effectiveRules(run(made, "!ration off", boss).state, noRules, NOW).ration, 0);
});
await test("third person protocol", () => {
    const rules = ruled({ protocol: ["thirdperson"] });
    for (const line of ["I am here", "give it to me", "that's my cup", "i'm tired", "1'm sneaky"])
        assert.equal(out(gagged(), line, {}, rules).action, "block", line);
    assert.equal(out(gagged(), "this one is here, in time", {}, rules).action, "gag");
});
await test("a required title, which third person doesn't trip over", () => {
    const rules = ruled({ title: "my Lady", protocol: ["thirdperson"] });
    assert.equal(out(gagged(), "good evening", {}, rules).action, "block");
    assert.equal(out(gagged(), "good evening, my Lady", {}, rules).action, "gag");
    assert.equal(out(gagged(), "<@1>", {}, rules).action, "gag", "nothing was said");
});
await test("question protocols", () => {
    assert.equal(out(gagged(), "why?", {}, ruled({ protocol: ["noquestions"] })).action, "block");
    assert.equal(out(gagged(), "see https://x.y/a?b=1", {}, ruled({ protocol: ["noquestions"] })).action, "gag");
    assert.equal(out(gagged(), "may this one go?", {}, ruled({ protocol: ["please"] })).action, "block");
    assert.equal(out(gagged(), "may this one go, please?", {}, ruled({ protocol: ["please"] })).action, "gag");
});
await test("keyholders set protocol and title, and replies never repeat the title", () => {
    assert.ok(run(types.emptyState(), "!protocol noquestions", holder()).refused);
    let s = run(types.emptyState(), "!protocol thirdperson please", boss).state;
    s = run(s, "!protocol please off", boss).state;
    assert.deepEqual(events.effectiveRules(s, noRules, NOW).protocol, ["thirdperson"]);
    const titled = run(s, "!title Mistress", boss);
    assert.ok(!titled.reply.includes("Mistress"), titled.reply);
    assert.equal(events.effectiveRules(titled.state, noRules, NOW).title, "Mistress");
    assert.equal(run(titled.state, "!title off", boss).state.keyRules.title, undefined);
    assert.equal(commands.parseCommand("!protocol").ok, false);
    assert.equal(commands.parseCommand("!title @everyone").ok, false);
});

// ---- V3.7: corner, collar, spreader, belt ----
const there = { channelId: "200", guildId: "60" };
await test("corner time stops all sending, gagged or not, but never commands", () => {
    assert.ok(run(types.emptyState(), "!corner 10m", holder()).refused);
    const s = run(types.emptyState(), "!corner 10m", boss).state;
    assert.equal(out(s, "hello").action, "block");
    assert.equal(out(s, "", { hasAttachments: true }).action, "block");
    assert.equal(out(s, "hello", { place: there }).action, "block");
    assert.equal(out(s, "!safeword").action, "pass");
    assert.equal(out(s, "hello", {}, { ...config, excluded: ["50"] }).action, "pass", "excluded places stay open");
    assert.equal(out(s, "hello", { now: NOW + 11 * MINUTE }).action, "pass");
    assert.ok(lock.isWearing(s, NOW));
    assert.equal(guard(s, "post", { url: "/interactions", body: { type: 2, channel_id: "100", data: { options: [{ type: 3, value: "hi" }] } } }).allow, false);
});
await test("the corner is capped, can be ended by a keyholder, and not by the wearer", () => {
    const s = run(types.emptyState(), "!corner 5h", boss).state;
    assert.equal(lock.cornered(s, NOW), NOW + 60 * MINUTE);
    assert.ok(run(s, "!corner off").refused);
    assert.ok(run(s, "!restrain meek").refused);
    assert.equal(lock.cornered(run(s, "!corner off", boss).state, NOW), 0);
    assert.equal(lock.cornered(run(s, "!safeword").state, NOW), 0);
    assert.equal(lock.cornered(lock.tickState(s, NOW + HOUR + 1, 0), NOW), 0);
});
await test("sending yourself to the corner asks first", () => {
    const asked = run(types.emptyState(), "!corner 5m");
    assert.equal(asked.confirmCorner, 5 * MINUTE);
    assert.equal(lock.cornered(asked.state, NOW), 0);
});
await test("corner time can come from the punishment ladder and stays capped", () => {
    let s = locked({ penalties: rulesWith({ effect: "corner", effectEvery: 1, effectMin: 40 }) });
    s = penalties.addPenalty(s, "ungag", NOW).state;
    s = penalties.addPenalty(s, "ungag", NOW).state;
    assert.equal(lock.cornered(s, NOW), NOW + 60 * MINUTE);
    assert.equal(lock.cornered(lock.releaseLock(s, "keyholder", NOW), NOW), 0);
});
await test("the bark collar tightens the gag after three quick messages", () => {
    let s = wearing("bark");
    for (const [at, barked] of [[0, false], [1000, false], [2000, true], [3000, false], [4000, false], [5000, true]]) {
        const result = binding.recordSend(s, 0, NOW + at);
        assert.equal(result.barked, barked, `at ${at}`);
        s = result.state;
    }
    assert.equal(events.wornGag(s, { layers: ["muffled"], intensity: 5 }, false, NOW + 5000).intensity, 7);
    let slow = wearing("bark");
    for (const at of [0, 30_000, 60_000]) slow = binding.recordSend(slow, 0, NOW + at).state;
    assert.equal(slow.timed?.length ?? 0, 0);
});
await test("the spreader bar holds you to one server, leaving DMs open", () => {
    const s = { ...wearing("spreader"), anchor: "50" };
    assert.equal(out(s, "hi").action, "gag");
    assert.equal(out(s, "hi", { place: there }).action, "block");
    assert.equal(out(s, "hi", { place: { channelId: "900", guildId: null } }).action, "pass");
    assert.equal(out(wearing("spreader"), "hi", { place: there }).action, "pass", "nowhere to hold you yet");
});
await test("the chastity belt locks age-restricted channels", () => {
    const place = { ...here, nsfw: true };
    assert.equal(out(wearing("chastity"), "hi", { place }).action, "block");
    assert.equal(out(wearing("chastity"), "hi").action, "gag");
    assert.equal(out(gagged(), "hi", { place }).action, "gag");
});

// ---- V3.7: layering, predicament, voice permission, orders ----
const put = (s, line, actor) => run(s, line, actor).state;
await test("with layering, inner items stay on until the outer ones are off", () => {
    let s = put(types.emptyState(), "!layering on", boss);
    s = put(put(s, "!restrain cuffs on", boss), "!restrain hood on", boss);
    const refused = run(s, "!restrain cuffs off", boss);
    assert.ok(refused.refused && refused.state.restraints.cuffs, refused.reply);
    assert.match(refused.reply, /Hood/);
    assert.ok(run(s, "!restrain cuffs off").refused, "the wearer too");
    const both = run(s, "!restrain cuffs hood off", boss).state.restraints;
    assert.deepEqual([both.cuffs, both.hood], [false, false]);
    assert.equal(put(put(s, "!restrain hood off", boss), "!restrain cuffs off", boss).restraints.cuffs, false);
});
await test("a predicament tightens something else for ten minutes", () => {
    let s = put(put(types.emptyState(), "!predicament on", boss), "!restrain cuffs on", boss);
    s = put(s, "!restrain cuffs off");
    assert.deepEqual([events.effectiveRestraints(s, NOW).cuffs, events.effectiveRestraints(s, NOW).meek], [false, true]);
    assert.equal(events.effectiveRestraints(s, NOW + 11 * MINUTE).meek, false, "never a trap");
    const loosened = put({ ...gagged(), predicament: true }, "!loosen");
    assert.ok(events.effectiveRestraints(loosened, NOW).mitts);
});
await test("the wearer only switches layering or predicament while nothing is on", () => {
    const s = put(put(types.emptyState(), "!predicament on"), "!restrain meek on");
    assert.ok(s.predicament);
    assert.ok(run(s, "!predicament off").refused);
    assert.ok(run(s, "!layering on").refused);
});
await test("voice permission holds the mic until a window is granted", () => {
    const s = wearing("hush");
    assert.ok(events.micHeld(s, NOW));
    assert.ok(run(s, "!speak 30s", holder()).refused);
    assert.ok(run(s, "!speak 30s").refused, "not yourself");
    const open = put(s, "!speak 30s", boss);
    assert.deepEqual([events.micHeld(open, NOW), events.micHeld(open, NOW + 31_000)], [false, true]);
    assert.equal(events.micHeld(put(s, "!speak 3h", boss), NOW + 11 * MINUTE), true, "capped at ten minutes");
    assert.ok(run(gagged(), "!speak", boss).refused);
    assert.ok(events.micHeld({ ...open, restraints: { ...open.restraints, voice: true } }, NOW), "the voice gag still holds");
});
await test("standing orders are pinned, capped, never echoed and never ping", () => {
    assert.ok(run(types.emptyState(), "!order kneel", holder()).refused);
    let s = types.emptyState();
    for (const n of [1, 2, 3, 4, 5, 6]) {
        const made = run(s, `!order stay on your knees ${n}`, boss);
        assert.ok(!made.reply.includes("knees"), made.reply);
        s = made.state;
    }
    assert.deepEqual([s.orders.length, s.orders[4].text], [5, "stay on your knees 6"]);
    assert.equal(commands.parseCommand("!order @everyone look").ok, false);
    assert.equal(commands.parseCommand("!order see https://x.y").ok, false);
    assert.equal(put(s, "!clearorders", boss).orders.length, 0);
    assert.equal(out(gagged(), "!order stay on your knees").action, "gag", "no way to speak clearly");
});
await test("release and safeword clear every new restriction", () => {
    let s = locked();
    for (const line of ["!layering on", "!predicament on", "!choker 3", "!corner 10m", "!order wait", "!ration 3", "!grant 2"]) s = put(s, line, boss);
    for (const free of [lock.releaseLock(s, "keyholder", NOW), lock.releaseEverything(s, NOW)]) {
        assert.deepEqual(
            [free.layering, free.predicament, free.restraints.choker, free.timed.length, free.orders.length, free.keyRules, free.granted, free.anchor],
            [false, false, false, 0, 0, undefined, 0, undefined]);
    }
});
await test("every new restriction can arrive on the ladder", () => {
    const list = "choker, blinders, spreader, chastity, bark, hush, corner";
    const s = penalties.addPenalty(locked({ penalties: rulesWith({ effect: "ladder", effectEvery: 1, effectMin: 5, ladder: `1: ${list}` }) }), "ungag", NOW).state;
    const on = events.effectiveRestraints(s, NOW);
    for (const key of ["choker", "blinders", "spreader", "chastity", "bark", "hush"]) assert.ok(on[key], key);
    assert.ok(lock.cornered(s, NOW));
});

await test("free words can't be sent as a command while gagged or held", () => {
    const free = (s, place = here) => events.speaksFreely(s, place, NOW, []);
    assert.equal(free(types.emptyState()), true);
    assert.equal(free(gagged()), false);
    assert.equal(free(run(types.emptyState(), "!corner 5m", boss).state), false);
    assert.equal(free({ ...types.emptyState(), restraints: { ...types.noRestraints(), chastity: true } }, { ...here, nsfw: true }), false);
});

// ---- V3.7: in the client ----
await test("sent messages are counted, and age-restricted channels are recognised", async () => {
    state.setState(gagged());
    await type("one");
    assert.equal(state.getState().sent.length, 1);
    globalThis.channels[300] = { guild_id: "50", type: 0, nsfw: true };
    assert.equal(engine.placeOf("300").nsfw, true);
    assert.equal(engine.placeOf("100").nsfw, false);
});
await test("the spreader bar picks up the server you're in, and orders appear on screen", async () => {
    state.setState({ ...gagged(), restraints: { ...types.noRestraints(), spreader: true }, orders: [{ text: "wait here", by: "7", at: 1 }] });
    await wait();
    assert.equal(state.getState().anchor, "50");
    assert.ok(globalThis.elements.some(e => e.textContent.includes("wait here")), "no orders box");
    state.setState(types.emptyState());
    await wait();
    assert.equal(state.getState().anchor, undefined);
    // the gag going on plays its animation for a moment, which is not the box
    assert.ok(!globalThis.elements.filter(e => !/^vc-voicebox-(piece|sweep)/.test(e.className ?? "")).length, "the box was left behind");
});
await test("voice permission mutes in calls and lets go for a granted window", async () => {
    await new Promise(r => setTimeout(r, 1600)); // the mic toggle limiter
    globalThis.muted = false;
    globalThis.call = "100";
    state.setState({ ...types.emptyState(), restraints: { ...types.noRestraints(), hush: true } });
    assert.equal(globalThis.muted, true);
    await new Promise(r => setTimeout(r, 1600));
    state.setState(binding.allowSpeech(state.getState(), 30_000, Date.now()));
    assert.equal(globalThis.muted, false);
    state.setState(types.emptyState());
    globalThis.call = null;
});
// ---- V3.9: phone ----
const lockdown = { ...config, lockdown: true };
const judge = (s, content, extra = {}, cfg = config) => phone.phoneVerdict(s, { place: here, content, now: NOW, ...extra }, cfg);
const fullLock = (extra = {}) => locked({ blockers: [...types.BLOCKERS], ...extra });
await test("a rule-breaking phone message is gagged and cut, never left clear", () => {
    const v = judge(fullLock({ rules: { ...noRules, wordLimit: 3 } }), "one two three four five");
    assert.equal(v.action, "edit");
    assert.ok(v.content.split(/\s+/).length <= 3 && !/one|five/.test(v.content), v.content);
    const long = judge(fullLock({ gag: { layers: ["muted"], intensity: 5 } }), "a ".repeat(900));
    assert.ok(long.action === "edit" && long.content.length <= 2000, String(long.content?.length));
    const choked = judge({ ...fullLock(), restraints: { ...types.noRestraints(), choker: true }, chokerLevel: 3 }, "x".repeat(100));
    assert.ok([...choked.content].length <= 40, choked.content);
});
await test("blocked pictures and GIF links are edited away", () => {
    const pic = judge(fullLock(), "", { hasAttachments: true });
    assert.deepEqual([pic.action, pic.dropAttachments, pic.content], ["edit", true, "mmph"]);
    const gif = judge(fullLock(), "look https://tenor.com/view/x-1");
    assert.ok(gif.action === "edit" && !gif.content.includes("tenor"), gif.content);
    assert.equal(judge(locked(), "https://tenor.com/view/x-1").action, "keep", "allowed GIFs stay");
});
await test("what can't be gagged is only deleted with phone lockdown on", () => {
    assert.equal(judge(fullLock(), "", { stickers: true }).action, "keep");
    for (const extra of [{ stickers: true }, { poll: true }, { forward: true }, { hasAttachments: true }])
        assert.equal(judge(fullLock(), "", extra, lockdown).action, "delete", JSON.stringify(extra));
    assert.equal(judge(fullLock(), "plain words", {}, lockdown).action, "edit");
});
await test("held phone messages are replaced or deleted, and edits are never deleted", () => {
    const corner = put(types.emptyState(), "!corner 5m", boss);
    assert.deepEqual([judge(corner, "hello").action, judge(corner, "hello").content], ["edit", "mmph"]);
    assert.equal(judge(corner, "hello", {}, lockdown).action, "delete");
    assert.equal(judge(corner, "hello", { isEdit: true }, lockdown).action, "edit");
    assert.equal(judge(fullLock(), "", { isEdit: true, stickers: true }, lockdown).action, "keep");
});
await test("casual gags count on the phone; excluded places and free places don't", () => {
    assert.equal(judge(gagged(), "hello there").action, "edit");
    assert.equal(judge(types.emptyState(), "hello there").action, "ignore");
    assert.equal(judge(fullLock({ excluded: ["50"] }), "hello there").action, "ignore");
    assert.equal(judge(locked(), "😀").action, "keep", "nothing to change, no edit");
});

// ---- V3.9: leaks ----
await test("greet stickers, voice status and bios are blocked, other account changes aren't", () => {
    const s = fullLock();
    assert.equal(guard(s, "post", { url: "/channels/100/greet", body: { sticker_ids: ["1"] } }).allow, false);
    assert.equal(guard(s, "put", { url: "/channels/100/voice-status", body: { status: "hi" } }).allow, false);
    for (const url of ["/users/@me/profile", "/users/%40me/profile", "/guilds/50/profile/@me"])
        assert.equal(guard(s, "patch", { url, body: { bio: "hi" } }).allow, false, url);
    assert.equal(guard(s, "patch", { url: "/users/@me", body: { global_name: "x" } }).allow, false);
    assert.ok(guard(s, "patch", { url: "/users/@me", body: { password: "x" } }).allow, "never in the way of account safety");
    assert.ok(guard(locked(), "put", { url: "/channels/100/voice-status", body: { status: "hi" } }).allow);
});
await test("the emoji blocker and wider GIF detection", () => {
    const s = locked({ blockers: ["emoji"] });
    assert.equal(out(s, "hi 😀").action, "block");
    assert.equal(out(s, "hi <:a:1>").action, "block");
    assert.equal(out(s, "hi there ©").action, "gag");
    for (const link of ["https://cdn.discordapp.com/attachments/1/2/a.gif", "https://media.discordapp.net/x/y.gif?ex=1", "https://i.imgur.com/a.gifv", "https://gfycat.com/abc"])
        assert.ok(text.containsGifLink(link), link);
});

// ---- V3.9: speech ----
const only = (...keys) => ({ ...types.emptyState(), restraints: { ...types.noRestraints(), ...Object.fromEntries(keys.map(k => [k, true])) } });
await test("silenced stops every message, commands aside", () => {
    assert.equal(out(only("silenced"), "hi").action, "block");
    assert.equal(out(only("silenced"), "", { hasStickers: true }).action, "block");
    assert.equal(out(only("silenced"), "!status").action, "pass");
});
await test("permission to speak is granted a message at a time", () => {
    assert.equal(out(only("mayi"), "hi").action, "block");
    const allowed = put(only("mayi"), "!allow 2", boss);
    assert.ok(out(allowed, "hi").counted);
    let s = allowed;
    for (const n of [1, 2]) s = binding.recordSend(s, 0, NOW + n, "100").state;
    assert.equal(out(s, "hi").action, "block");
});
await test("speak only when spoken to", () => {
    assert.equal(out(only("spoken"), "hi").action, "block");
    let s = binding.spokenTo(only("spoken"), "100");
    assert.equal(out(s, "hi").counted, true);
    assert.equal(out(s, "hi", { place: there }).action, "block");
    for (const n of [1, 2, 3]) s = binding.recordSend(s, 0, NOW + n, "100").state;
    assert.equal(out(s, "hi").action, "block");
});
await test("kneeling allows one phrase, as it is", () => {
    const s = put(gagged(), "!kneel 5m yes Sir", boss);
    assert.equal(out(s, "no").action, "block");
    assert.deepEqual([out(s, "Yes sir!").action, out(s, "Yes sir!").content], ["pass", "Yes sir!"]);
    assert.equal(out(s, "no", { now: NOW + 6 * MINUTE }).action, "gag");
    assert.ok(run(types.emptyState(), "!kneel 5m hi", holder()).refused);
});
await test("the phrasebook allows only listed phrases", () => {
    const s = put(only("phrasebook"), "!phrase good evening", boss);
    assert.equal(out(s, "Good evening.").action, "pass");
    assert.equal(out(s, "bye").action, "block");
    assert.equal(out(put(s, "!unphrase good evening", boss), "good evening").action, "block");
});
await test("review holds messages until approved", () => {
    assert.equal(out(only("review"), "may I?").action, "hold");
    assert.notEqual(out(only("review"), "may I?", { reviewed: true }).action, "hold");
    assert.equal(out(only("review"), "x", { isEdit: true, previousContent: "y" }).action, "block");
});
await test("no pinging anyone but keyholders", () => {
    const cfg = { ...config, keyholders: ["7"] };
    assert.equal(out(only("nopings"), "hi <@1234>", {}, cfg).action, "block");
    assert.equal(out(only("nopings"), "hi @everyone", {}, cfg).action, "block");
    assert.notEqual(out(only("nopings"), "hi <@7>", {}, cfg).action, "block");
});
await test("a shrinking choker loses room with every message and recovers", () => {
    const s = { ...only("shrink"), sent: [1, 2, 3, 4, 5].map(n => NOW - n * 1000).reverse() };
    assert.equal(out(s, "x".repeat(111)).action, "block");
    assert.notEqual(out(s, "x".repeat(110)).action, "block");
    assert.notEqual(out(s, "x".repeat(160), { now: NOW + HOUR }).action, "block");
});
await test("five more gags", () => {
    const said = "please listen to what I am saying now friend";
    assert.ok(g(said, ["cleave"]).split(" ").length < said.split(" ").length);
    assert.match(g(said, ["stuffed"]), /^(m+f*h* ?)+$/i);
    assert.ok(g("I WANT this!", ["doll"]).startsWith("this doll want") && g("hi", ["doll"]).endsWith("*click*"));
    assert.match(g(said, ["mime"]), /\*(nods|points|shrugs|waves|tilts head|gestures)\*/);
    assert.ok(g(said, ["drowsy"]).includes("…"));
});

// ---- V3.9: gear and movement ----
await test("kennel and leash hold you to one channel", () => {
    assert.ok(run(types.emptyState(), "!kennel 30m", holder()).refused);
    const kennel = put(types.emptyState(), "!kennel 30m", boss);
    assert.equal(out(kennel, "hi", { place: there }).action, "block");
    assert.equal(out(kennel, "hi").action, "pass");
    assert.equal(out(kennel, "hi", { place: there, now: NOW + HOUR }).action, "pass");
    const leashed = put(types.emptyState(), "!leash", boss);
    assert.equal(out(leashed, "hi", { place: there }).action, "block");
    assert.equal(out(put(leashed, "!leash off", boss), "hi", { place: there }).action, "pass");
    assert.ok(run(leashed, "!leash off").refused || events.pinnedTo(run(leashed, "!leash off").state, NOW), "the wearer can't slip it");
});
await test("a tug asks the client to jump", () => assert.deepEqual(run(types.emptyState(), "!tug", boss).tug, { channelId: "100", guildId: "50" }));
await test("shackles allow ten channel changes an hour", () => {
    let s = only("shackles");
    for (let i = 0; i < 12; i++) s = binding.shackleHop(s, String(500 + i), NOW + i);
    assert.equal(s.shackledAt, "509");
    assert.equal(out(s, "hi", { place: { channelId: "511", guildId: "50" } }).action, "block");
    assert.equal(out(s, "hi", { place: { channelId: "509", guildId: "50" } }).action, "pass");
    assert.equal(out(s, "hi", { place: there, now: NOW + 2 * HOUR }).action, "pass");
});
await test("mummification wraps one item at a time", () => {
    const s = put(types.emptyState(), "!mummify 5m", boss);
    const count = at => Object.values(events.effectiveRestraints(s, at)).filter(Boolean).length;
    assert.deepEqual([count(NOW), count(NOW + 5 * MINUTE), count(NOW + 10 * MINUTE)], [1, 2, 3]);
    assert.equal(count(NOW + 25 * HOUR), 0, "never past a day");
    assert.equal(Object.values(events.effectiveRestraints(put(s, "!mummify off", boss), NOW + 10 * MINUTE)).filter(Boolean).length, 0);
});
await test("straitjacket and armbinder block what their buttons would send", () => {
    assert.ok(events.effectiveBlockers(only("straitjacket"), NOW).includes("gifs"));
    assert.equal(out(only("armbinder"), "", { hasAttachments: true }).action, "pass", "only while gagged");
    assert.equal(out({ ...gagged(), restraints: only("armbinder").restraints }, "", { hasAttachments: true }).action, "block");
});

// ---- V3.9: padlocks ----
const lockWith = line => run(types.emptyState(), line, boss, { rng: () => 0.5 }).state;
await test("a code lock opens with its code only", () => {
    const s = lockWith("!lock code 4821");
    assert.deepEqual([s.lock.padlock, s.lock.remainingMs], ["code", null]);
    assert.ok(!JSON.stringify(s).includes("4821"), "the code is not stored as typed");
    let wrong = s;
    for (let i = 0; i < 3; i++) wrong = run(wrong, "!code 1111").state;
    assert.ok(wrong.lock && run(wrong, "!code 4821").refused, "three misses cool off");
    assert.equal(run(s, "!code 4821").state.lock, null);
});
await test("ice, dice, roulette and quota locks", () => {
    const ice = lockWith("!lock ice 1h");
    assert.match(lock.describeState(ice, here, NOW + 1), /melted/);
    assert.ok(!lock.describeState(ice, here, NOW).includes("1h"));
    const dice = lockWith("!lock dice 10m 30m");
    assert.equal(dice.lock.remainingMs, 20 * MINUTE);
    const spin = lock.tickState(lockWith("!lock roulette 1h"), NOW + 10 * MINUTE, 0, () => 0.9);
    assert.notEqual(spin.lock.remainingMs, HOUR);
    let quota = lockWith("!lock quota 2");
    for (const n of [1, 2]) quota = binding.recordSend(quota, 0, NOW + n, "100").state;
    assert.equal(quota.lock, null);
    for (const kind of ["ice", "dice", "roulette", "quota", "code"])
        assert.ok(lockWith(`!lock ${kind} ${kind === "quota" || kind === "code" ? "1234" : "1h"}`).lock, kind);
});
await test("two keys need two different keyholders", () => {
    const s = locked({ twoKeys: true });
    const first = run(s, "!unlock", boss);
    assert.ok(first.state.lock, first.reply);
    assert.ok(run(first.state, "!unlock", boss).state.lock, "the same key twice");
    assert.equal(run(first.state, "!unlock", { ...boss, id: "8" }).state.lock, null);
    assert.ok(run(first.state, "!removetime 1d", boss).state.lock);
    assert.ok(run(first.state, "!unlock", { ...boss, id: "8" }, { now: NOW + 11 * MINUTE }).state.lock, "too late");
});

// ---- V3.9: keyholder ----
await test("renaming needs its own permission and release undoes it", () => {
    const plain = holder({ ...all, rename: false });
    assert.ok(run(types.emptyState(), "!petname Bunny", plain).refused);
    assert.ok(run(types.emptyState(), "!statustext owned", plain).refused);
    const s = put(put(types.emptyState(), "!petname Good Bunny", boss), "!statustext Property", boss);
    assert.deepEqual([s.petName, s.statusText], ["Good Bunny", "Property"]);
    const free = lock.releaseEverything(put(s, "!collar", boss), NOW);
    assert.deepEqual([free.petName, free.statusText, free.collar], [undefined, undefined, undefined]);
    assert.equal(commands.parseCommand("!petname @everyone").ok, false);
});
await test("status is a short card that lists what is worn", () => {
    const s = { ...fullLock(), restraints: { ...types.noRestraints(), cuffs: true, hood: true }, collar: "7" };
    const card = run(s, "!status", boss).reply;
    for (const part of ["**Strict lock**", "**Gag**", "**Wearing**", "Cuffs", "Hood", "**Safeword**", "<t:", "Collar"]) assert.ok(card.includes(part), `${part}\n${card}`);
    assert.ok(run(types.emptyState(), "!status", boss).reply.includes("Not gagged"));
});
await test("the log lists recent events without commands' own words", () => {
    const s = lock.addEvent(types.emptyState(), "Strike 1 for another device.", NOW);
    assert.ok(run(s, "!log", boss).reply.includes("Strike 1"));
});
await test("the board lists items and each button is a command", () => {
    assert.ok(run(types.emptyState(), "!board", holder({ adjust: false })).refused);
    assert.equal(run(types.emptyState(), "!board", boss).board, true);
    assert.ok(help.BOARD.length <= 20);
    for (const [emoji, line] of help.BOARD) assert.ok(commands.parseCommand(line)?.ok, `${emoji} ${line}`);
    const text = help.boardText({ ...types.emptyState(), restraints: { ...types.noRestraints(), cuffs: true } }, NOW);
    assert.ok(text.startsWith(help.BOARD_TITLE) && text.length <= 2000);
});
await test("a phone leash tightens instead of adding time", () => {
    const s = locked({ penalties: rulesWith({ otherDeviceMin: 30, phoneLeash: true }) });
    const result = penalties.addPenalty(s, "otherDevice", NOW);
    assert.deepEqual([result.state.lock.penaltyMs, result.state.lock.strikes], [0, 0]);
    assert.equal(events.wornGag(result.state, { layers: ["muffled"], intensity: 5 }, true, NOW).intensity, 6);
});
await test("surprises know the newer restraints, and every profile still parses", () => {
    assert.ok(types.SURPRISES.includes("hood") && types.SURPRISES.includes("cuffs"));
});

// ---- V3.9: in the client ----
const fromPhone = (content, extra = {}) => plugin.flux.MESSAGE_CREATE({ message: { id: String(++id), channel_id: "100", content, type: 0, nonce: "phone" + id, author: { id: "1" }, ...extra } });
const liveFull = (extra = {}) => ({ ...types.emptyState(), lock: liveLock({ blockers: [...types.BLOCKERS], ...extra }) });
const deviceEvents = () => state.getState().log.events.filter(e => e.text.includes("another device")).length;
await test("commands from the phone run, answer there and cost nothing", async () => {
    Object.assign(globalThis.store, { regagOtherDevice: true, keyholders: keyholder(), tellKeyholder: false });
    await new Promise(r => setTimeout(r, 3100)); // the reply limiter
    state.setState(liveFull());
    sent.length = 0;
    const before = deviceEvents();
    fromPhone("!status");
    await wait();
    assert.equal(deviceEvents(), before);
    assert.ok(sent.some(s => s.m === "post" && s.url === "/channels/100/messages" && s.body.content.includes("**")), JSON.stringify(sent));
});
await test("phone messages are queued, not dropped, and lockdown deletes stickers", async () => {
    state.setState(liveFull());
    phoneActions.resetQueue();
    sent.length = 0;
    fromPhone("first one");
    fromPhone("second one");
    await new Promise(r => setTimeout(r, 2600));
    assert.equal(sent.filter(s => s.m === "patch").length, 2);
    globalThis.store.phoneLockdown = true;
    sent.length = 0;
    fromPhone("", { sticker_items: [{ id: "1" }] });
    await new Promise(r => setTimeout(r, 2600));
    assert.equal(sent.filter(s => s.m === "del").length, 1);
    globalThis.store.phoneLockdown = false;
});
await test("an edit made on the phone is gagged again", async () => {
    phoneActions.resetQueue();
    sent.length = 0;
    plugin.flux.MESSAGE_UPDATE({ message: { id: "70001", channel_id: "100", content: "let me speak", author: { id: "1" }, edited_timestamp: new Date().toISOString() } });
    await new Promise(r => setTimeout(r, 200));
    assert.ok(sent.some(s => s.m === "patch" && s.body.content !== "let me speak"), JSON.stringify(sent));
});
await test("old edits, desktop edits and desktop posts are left alone", async () => {
    state.setState(liveFull());
    phoneActions.resetQueue();
    sent.length = 0;
    const edit = (messageId, content, at) => plugin.flux.MESSAGE_UPDATE({ message: { id: messageId, channel_id: "100", content, author: { id: "1" }, edited_timestamp: new Date(at).toISOString() } });
    edit("70002", "an old message", Date.now() - 3_600_000);
    // an edit this client sends, even one the gag doesn't change
    await globalThis.rest.patch({ url: "/channels/100/messages/70003", body: { content: "!status" } });
    edit("70003", "typed here", Date.now());
    await wait();
    assert.deepEqual(sent.filter(s => s.m === "patch").map(s => s.url), ["/channels/100/messages/70003"], "only the desktop's own edit went out");
    // a post from this client that carries no nonce, like the first message of a forum thread
    await globalThis.rest.post({ url: "/channels/100/messages", body: { content: "from the desktop" } });
    const gaggedHere = sent.at(-1).body.content;
    sent.length = 0;
    const before = deviceEvents();
    incoming(gaggedHere, "1", { nonce: undefined });
    await wait();
    assert.deepEqual([sent.length, deviceEvents() - before], [0, 0], JSON.stringify(sent));
});
await test("a phone command in a server isn't answered with a refusal for everyone to read", async () => {
    globalThis.store.ownCommands = false;
    await new Promise(r => setTimeout(r, 3100));
    state.setState(liveFull());
    sent.length = 0;
    fromPhone("!title something");
    fromPhone("!tug");
    await wait();
    assert.equal(sent.filter(s => s.url === "/channels/100/messages").length, 0, JSON.stringify(sent));
});
await test("phone use is reported to the keyholder as one summary", async () => {
    globalThis.store.tellKeyholder = true;
    state.setState(liveFull({ startedBy: "7" }));
    phoneActions.resetQueue();
    sent.length = 0;
    for (let i = 0; i < 5; i++) fromPhone("burst " + i);
    phoneActions.flushDigest();
    await wait();
    const notices = sent.filter(s => s.url === "/channels/900/messages");
    assert.equal(notices.length, 1, JSON.stringify(notices));
    assert.match(notices[0].body.content, /5 messages/);
    phoneActions.resetQueue();
    globalThis.store.tellKeyholder = false;
});
// ---- replies from a PC nobody is sitting at ----
const unattended = async () => {
    state.setState(types.emptyState());
    plugin.stop();
    await plugin.start();
    Object.assign(globalThis.store, { regagOtherDevice: true, keyholders: keyholder(), tellKeyholder: false });
    phoneActions.resetQueue();
    globalThis.loaded = new Set();
    globalThis.queued.length = 0;
    state.setState(liveFull());
    sent.length = 0;
};
const postsTo = channel => sent.filter(s => s.m === "post" && s.url === `/channels/${channel}/messages`);
await test("replies go out although this client never opened the chat", async () => {
    await unattended();
    fromPhone("!status", { channel_id: "900" });
    const asked = String(id + 1);
    incoming("!status", "7", { channel_id: "100", mentions: [{ id: "1" }] });
    await wait();
    assert.deepEqual([postsTo("900").length, postsTo("100").length, globalThis.queued.length], [1, 1, 0], JSON.stringify([sent, globalThis.queued]));
    const { body } = postsTo("100")[0];
    assert.match(body.content, /^\*\*Helpless lock\*\*|^\*\*Strict lock\*\*/);
    assert.deepEqual([body.message_reference.message_id, body.allowed_mentions.parse], [asked, []]);
    // the command may already be gone, deleted by phone lockdown; the answer still goes out
    assert.equal(body.message_reference.fail_if_not_exists, false);
    assert.ok(body.nonce && body.nonce.length <= 25);
    globalThis.loaded = null;
});
await test("the plugin's own reply is never taken for something from the phone", async () => {
    await unattended();
    fromPhone("!status", { channel_id: "900" });
    await wait();
    const { body } = postsTo("900")[0];
    sent.length = 0;
    const before = deviceEvents();
    incoming(body.content, "1", { channel_id: "900", nonce: undefined });
    await wait();
    assert.deepEqual([sent.length, deviceEvents() - before], [0, 0], JSON.stringify(sent));
    globalThis.loaded = null;
});
await test("summaries and approved messages don't wait for the chat either", async () => {
    await unattended();
    assert.ok(engine.sendPlain("7", "[Voicebox] a summary"));
    state.setState({ ...gagged(), held: [{ n: 1, channelId: "100", content: "may I", at: Date.now() }], restraints: { ...types.noRestraints(), review: true } });
    assert.match(engine.decideReview(1, true), /sent/);
    await wait();
    assert.deepEqual([postsTo("900").length, postsTo("100").length, globalThis.queued.length], [1, 1, 0], JSON.stringify([sent, globalThis.queued]));
    assert.notEqual(postsTo("100")[0].body.content, "may I", "an approved message still goes out gagged");
    globalThis.loaded = null;
});
// ---- permissions from another device ----
const permitting = async () => {
    await unattended();
    globalThis.loaded = null;
    globalThis.local.length = 0;
};
const perms = (userId = "7") => globalThis.store.keyholders[userId];
const answers = channel => postsTo(channel).map(s => s.body.content);
await test("permit and revoke read permission names and all", () => {
    const one = commands.parseCommand("!permit <@7> rename gag");
    assert.deepEqual([one.ok, one.command.target, one.command.permissions], [true, "7", ["rename", "gag"]]);
    assert.equal(commands.parseCommand("!revoke all").command.permissions.length, Object.keys(types.DEFAULT_PERMISSIONS).length);
    assert.equal(commands.parseCommand("!permit <@7> helpless").command.permissions[0], "helpless");
    assert.equal(commands.parseCommand("!permit").ok, true);
    assert.equal(commands.parseCommand("!permit me everything").ok, false, "free words are not a command");
});
await test("from the phone a permission is granted during a lock, and costs nothing", async () => {
    await permitting();
    const before = deviceEvents();
    assert.equal(perms().rename, false);
    fromPhone("!permit rename", { channel_id: "900" });
    await wait();
    assert.equal(perms().rename, true);
    assert.deepEqual([deviceEvents() - before, sent.filter(s => s.m === "patch").length, answers("900").length], [0, 0, 1], JSON.stringify(sent));
    assert.match(answers("900")[0], /<@7> may: .*rename/);
    assert.ok(state.getState().lock);
});
await test("from the phone a permission is removed during a lock, with a mention in a server", async () => {
    await permitting();
    fromPhone("!revoke <@7> gag adjust");
    await wait();
    assert.deepEqual([perms().gag, perms().adjust, perms().release], [false, false, true]);
    assert.match(answers("100")[0], /may not: .*gag.*adjust/i);
    // the keyholder is refused at once
    sent.length = 0;
    const refused = actions.executeCommand({ state: state.getState(), command: commands.parseCommand("!gag cat").command, actor: { kind: "keyholder", id: "7", perms: perms() }, place: here, now: Date.now(), config: engine.commandConfig(here), newId: () => "n", rng: Math.random });
    assert.ok(refused.refused);
});
await test("removing the last release says what that means for the lock", async () => {
    await permitting();
    fromPhone("!revoke release", { channel_id: "900" });
    await wait();
    assert.equal(perms().release, false);
    assert.match(answers("900")[0], /No keyholder may release you now/);
});
await test("a keyholder can never change permissions", async () => {
    await permitting();
    const saved = JSON.stringify(globalThis.store.keyholders);
    incoming("!permit <@1> all", "7", { channel_id: "900" });
    incoming("!permit rename", "7", { channel_id: "900" });
    incoming("!revoke <@1> nonsense", "7", { channel_id: "900" });
    await wait();
    assert.deepEqual([JSON.stringify(globalThis.store.keyholders), sent.length], [saved, 0], JSON.stringify(sent));
    const direct = run(types.emptyState(), "!permit all", holder());
    assert.ok(direct.refused);
});
await test("permit never adds a keyholder", async () => {
    await permitting();
    fromPhone("!permit <@999> rename", { channel_id: "900" });
    await wait();
    assert.equal(perms("999"), undefined);
    assert.match(answers("900")[0], /isn't one of your keyholders/);
});
await test("a mistyped permit explains itself without repeating the words", async () => {
    await permitting();
    fromPhone("!permit zebra", { channel_id: "900" });
    await wait();
    assert.equal(perms().rename, false);
    assert.ok(answers("900").some(a => a.includes("!permit rename") && !a.includes("zebra")), JSON.stringify(sent));
});
await test("listing and mistakes stay quiet in a server, which other bots share", async () => {
    await permitting();
    fromPhone("!permit <@7>");
    fromPhone("!permit <@999> rename");
    fromPhone("!permit <@7> zebra");
    await wait();
    assert.equal(answers("100").length, 0, JSON.stringify(sent));
});
await test("typed on the desktop it answers only on this screen", async () => {
    await permitting();
    await globalThis.rest.post({ url: "/channels/900/messages", body: { content: "!permit rename", nonce: "desk1" } });
    sent.length = 0;
    incoming("!permit rename", "1", { channel_id: "900", nonce: "desk1" });
    await wait();
    assert.equal(perms().rename, true);
    assert.deepEqual([sent.length, globalThis.local.length], [0, 1], JSON.stringify([sent, globalThis.local]));
});
await test("only your own help mentions permit", async () => {
    await permitting();
    fromPhone("!help 2", { channel_id: "900" });
    await wait();
    assert.match(answers("900")[0], /!permit/);
    assert.ok(!run(types.emptyState(), "!help", holder()).reply.includes("!permit"));
});
// ---- V4: everything from the phone ----
const dm = content => fromPhone(content, { channel_id: "900" });
await test("every setting can be reached by name, with the right kind", () => {
    const elsewhere = ["collarPair", "panel", "lockTemplates", "wearers", "heldCollars", "keyholders", "presets", "keyholderNames", "keyholderColours", "macros", "state", "gaggedChannelsJson", "alertAccount",
        // how to reach a service is never set from a chat: addresses, keys, tokens and what was saved from them
        "addonNtfyServer", "addonNtfyTopic", "addonNtfyStatusTopic", "addonEmlaUser", "addonEmlaKey", "addonChasterToken", "webRemote", "webRemoteAs", "webRemotePort", "webRemoteKey", "addonHaUrl", "addonHaToken", "addonHaEntities", "addonHaNotify", "addonOpenShockToken", "addonOpenShockShocker",
        "addonTally", "profileTests", "addonApis", "modes", "nicknames", "peerHelloAt", "peerVersions", "peerSilent", "hotkeys", "stylePacks", "packTheme", "updateInfo", "chipPlace", "gagFits", "addonTelegramToken", "addonTelegramChat", "addonWebhookUrl", "addonMqttUrl", "addonMqttUser", "addonMqttPassword", "addonMqttTopic", "starredSettings", "addonHaScenes"];
    const kinds = { BOOLEAN: "switch", NUMBER: "number", SLIDER: "number", SELECT: "choice", STRING: "words" };
    for (const [key, setting] of Object.entries(globalThis.def)) {
        if (elsewhere.includes(key)) continue;
        const spec = ownSettings.OWN_SETTINGS[key];
        assert.ok(spec, key + " can't be set from the phone");
        assert.equal(spec.kind, kinds[setting.type], key);
        if (spec.kind === "choice") assert.deepEqual([...spec.options].sort(), setting.options.map(o => o.value).sort(), key);
    }
    for (const key of Object.keys(ownSettings.OWN_SETTINGS)) assert.ok(key in globalThis.def, key + " has no setting");
});
await test("the new wearer commands parse, and free words count as words", () => {
    const parsed = line => commands.parseCommand(line);
    assert.equal(parsed("!set phonelockdown on").command.setting, "phoneLockdown");
    assert.deepEqual([parsed("!set phonelockdown on").command.settingValue, parsed("!set phonelockdown on").command.text], [true, undefined]);
    assert.deepEqual([parsed("!set requiredEnding yes Sir").command.settingValue, parsed("!set requiredEnding yes Sir").command.text], ["yes Sir", "yes Sir"]);
    assert.equal(parsed("!set requiredEnding off").command.text, undefined);
    assert.equal(parsed("!set intensity 99").ok, false);
    assert.equal(parsed("!set nonsense on").ok, false);
    assert.equal(parsed("!set safeword on").command.setting, "safeword");
    assert.equal(parsed("!set rules").command.group, "rules");
    assert.equal(parsed("!petserver on 123456789012345678").command.serverId, "123456789012345678");
    assert.deepEqual([parsed("!keyholder add <@9>").command.action, parsed("!keyholder add <@9>").command.target], ["add", "9"]);
    assert.equal(parsed("!backup restore").command.action, "restore");
    assert.equal(parsed("!health").ok, true);
});
await test("a setting changes from the phone during a lock, without a strike", async () => {
    await permitting();
    globalThis.store.phoneLockdown = true;
    const before = deviceEvents();
    dm("!set phoneLockdown off");
    await wait();
    assert.equal(globalThis.store.phoneLockdown, false);
    assert.deepEqual([deviceEvents() - before, sent.filter(s => s.m === "patch").length, answers("900").length], [0, 0, 1], JSON.stringify(sent));
    assert.ok(state.getState().log.events.some(e => /phoneLockdown/.test(e.text)));
});
await test("free words set from the phone apply, are re-gagged, cost nothing and are not repeated", async () => {
    await permitting();
    const before = deviceEvents();
    dm("!set requiredEnding hello there");
    await wait();
    assert.equal(globalThis.store.requiredEnding, "hello there");
    assert.equal(deviceEvents() - before, 0);
    const edit = sent.find(s => s.m === "patch");
    assert.ok(edit && !edit.body.content.includes("hello there"), JSON.stringify(sent));
    assert.ok(answers("900").length === 1 && !answers("900")[0].includes("hello"), JSON.stringify(sent));
    await permitting();
    globalThis.store.requiredEnding = "hello there";
    dm("!set requiredEnding");
    await wait();
    assert.ok(!answers("900")[0].includes("hello"), answers("900")[0]);
    globalThis.store.requiredEnding = "";
});
await test("a wrong value is an ordinary message that gets an explanation", async () => {
    await permitting();
    dm("!set intensity lots of words");
    await wait();
    assert.equal(state.getState().lock.strikes, 1);
    assert.ok(answers("900").some(a => a.includes("!set")) && answers("900").every(a => !a.includes("lots")), JSON.stringify(sent));
});
await test("on the desktop, setting free words while gagged is gagged like anything else", () => {
    const result = out(gagged(), "!set requiredEnding hello");
    assert.equal(result.action, "gag");
    assert.equal(out(gagged(), "!set sounds on").action, "gag", "an unknown name is ordinary text");
    assert.equal(out(gagged(), "!set soundEffects on").action, "pass");
});
await test("two keys reaches the lock that is running", async () => {
    await permitting();
    globalThis.store.keyholders = { ...keyholder(), 8: { ...types.DEFAULT_PERMISSIONS } };
    dm("!set twoKeys on");
    await wait();
    assert.equal(state.getState().lock.twoKeys, true);
});
await test("the safeword can't be switched on from the phone during a lock", async () => {
    await permitting();
    state.setState({ ...liveFull(), safewordOff: true, lock: { ...liveFull().lock, noSafeword: true } });
    dm("!set safeword on");
    await wait();
    assert.deepEqual([state.getState().lock.noSafeword, state.getState().safewordOff], [true, true]);
    assert.match(answers("900")[0], /gagged, restrained or collared/);
});
await test("the safeword only switches when you are completely free", async () => {
    await permitting();
    const free = types.emptyState();
    const soon = Date.now() + HOUR;
    const bound = {
        lock: liveFull(), gag: gagged(), restraint: only("blindfold"),
        leash: { ...free, timed: [{ type: "pin", pin: "leash", channelId: "100", until: soon, source: "command" }] },
        kneel: { ...free, timed: [{ type: "kneel", phrase: "yes", until: soon, source: "command" }] },
        corner: { ...free, timed: [{ type: "corner", until: soon, source: "command" }] },
        wrapping: { ...free, timed: [{ type: "restraint", restraint: "hood", from: soon, until: soon + HOUR, source: "binding" }] },
        collar: { ...free, collar: "7", collarUntil: soon }
    };
    for (const [name, worn] of Object.entries(bound)) {
        for (const wanted of [true, false]) {
            state.setState({ ...worn, safewordOff: wanted });
            assert.match(engine.setSafeword(wanted) ?? "", /gagged, restrained or collared/, `${name} ${wanted}`);
            assert.equal(state.getState().safewordOff, wanted, name);
        }
    }
    state.setState({ ...free, timed: [{ type: "speak", until: soon, source: "command" }] });
    assert.equal(engine.setSafeword(false), null);
    assert.equal(engine.setSafeword(true), null);
    dm("!set safeword off");
    await wait();
    assert.equal(state.getState().safewordOff, true);
    state.setState(types.emptyState());
});
await test("keyholders are added and removed from the phone, and it is logged", async () => {
    await permitting();
    dm("!keyholder add <@9>");
    await wait();
    assert.deepEqual(perms("9"), types.DEFAULT_PERMISSIONS);
    dm("!keyholder remove <@9>");
    await wait();
    assert.equal(perms("9"), undefined);
    assert.ok(state.getState().log.events.filter(e => e.text.includes("<@9>")).length >= 2);
    await permitting();
    dm("!keyholder remove");
    await wait();
    assert.equal(perms("7"), undefined);
    assert.match(answers("900")[0], /No keyholder may release you now/);
});
await test("permission changes show up in the log", async () => {
    await permitting();
    dm("!permit rename");
    await wait();
    assert.ok(state.getState().log.events.some(e => /rename/.test(e.text) && e.text.includes("<@7>")), JSON.stringify(state.getState().log.events));
});
await test("pet name servers are added and removed from where you are", async () => {
    await permitting();
    globalThis.store.petNameServers = "";
    fromPhone("!petserver on");
    await wait();
    assert.equal(globalThis.store.petNameServers, "50");
    dm("!petserver off 123456789012345678");
    dm("!petserver on 123456789012345678");
    await wait();
    assert.equal(globalThis.store.petNameServers, "50, 123456789012345678");
    fromPhone("!petserver off");
    await wait();
    assert.equal(globalThis.store.petNameServers, "123456789012345678");
    globalThis.store.petNameServers = "";
});
await test("health tells whether the desktop is enforcing, in DMs only", async () => {
    await permitting();
    fromPhone("!health");
    await wait();
    assert.equal(answers("100").length, 0);
    dm("!health");
    await wait();
    assert.match(answers("900")[0], new RegExp(`Voicebox ${types.VERSION}.*running`));
    assert.match(answers("900")[0], /Network guard/);
    assert.match(answers("900")[0], /lock/i);
});
await test("a backup brings settings and keyholders back, never the lock", async () => {
    await permitting();
    Object.assign(globalThis.store, { wordLimit: 7, requiredEnding: "kept" });
    dm("!backup save");
    await wait();
    Object.assign(globalThis.store, { wordLimit: 0, requiredEnding: "", keyholders: {} });
    await permitting();
    globalThis.store.keyholders = {};
    const lockId = state.getState().lock.id;
    dm("!backup restore");
    await wait();
    assert.deepEqual([globalThis.store.wordLimit, globalThis.store.requiredEnding, !!perms("7")], [7, "kept", true]);
    assert.equal(state.getState().lock.id, lockId);
    Object.assign(globalThis.store, { wordLimit: 0, requiredEnding: "" });
});
await test("keyholders can't use the wearer's commands", async () => {
    await permitting();
    const saved = JSON.stringify([globalThis.store.keyholders, globalThis.store.phoneLockdown]);
    for (const line of ["!set phoneLockdown on", "!keyholder add <@9>", "!health", "!backup restore", "!petserver on", "!set safeword off"])
        incoming(line, "7", { channel_id: "900" });
    await wait();
    assert.deepEqual([JSON.stringify([globalThis.store.keyholders, globalThis.store.phoneLockdown]), sent.length], [saved, 0], JSON.stringify(sent));
});
await test("your own help is written to you", async () => {
    await permitting();
    dm("!help");
    await wait();
    assert.match(answers("900")[0], /your commands/);
    for (const name of ["!set", "!health", "!log"]) assert.ok(answers("900")[0].includes(name), name);
    for (const name of ["!backup", "!keyholder", "!petserver"]) assert.ok(allOwnHelp().includes(name), name);
    assert.ok(!answers("900")[0].includes("mention me"));
});
// ---- V4: stillness, openings and word swaps ----
const rulesBoss = holder({ rules: true, lock: true, rename: true, punish: true, restrain: true });
const plainGag = (extra = {}) => ({ ...gagged({ layers: [], intensity: 1 }), ...extra });
const wearingAll = (...keys) => ({ ...types.noRestraints(), ...Object.fromEntries(keys.map(k => [k, true])) });
await test("a stillness lock only counts down while you stay quiet", () => {
    assert.equal(commands.parseCommand("!lock still 30m").command.padlock, "still");
    const start = locked({ padlock: "still" });
    assert.equal(lock.tickState(start, NOW + MINUTE, MINUTE).lock.remainingMs, 29 * MINUTE, "quiet from the start");
    const talked = lock.spoke(start, here, NOW);
    assert.equal(lock.tickState(talked, NOW + 4 * MINUTE, MINUTE).lock.remainingMs, 30 * MINUTE);
    assert.equal(lock.tickState(talked, NOW + 5 * MINUTE, MINUTE).lock.remainingMs, 29 * MINUTE);
    assert.equal(lock.tickState(talked, NOW + 25 * HOUR, MINUTE).lock, null, "the hard release still applies");
    assert.match(lock.describeEnd(talked.lock, NOW, false), /quiet/);
    assert.equal(lock.spoke(locked({ padlock: "still", excluded: ["100"] }), here, NOW).lock.lastSpokeAt, undefined);
});
await test("talking anywhere stirs a stillness lock, commands don't", async () => {
    await permitting();
    state.setState(liveFull({ padlock: "still" }));
    fromPhone("!status");
    await wait();
    assert.equal(state.getState().lock.lastSpokeAt, undefined);
    fromPhone("hello");
    await wait();
    assert.ok(state.getState().lock.lastSpokeAt);
});
await test("a required opening must start the message and stays readable", () => {
    const set = run(types.emptyState(), "!opening Yes Sir", rulesBoss);
    assert.equal(set.state.keyRules.opening, "Yes Sir");
    assert.ok(!set.reply.includes("Yes Sir"));
    const s = plainGag({ keyRules: set.state.keyRules });
    assert.equal(out(s, "hello there").action, "block");
    const sent2 = out({ ...gagged(), keyRules: set.state.keyRules }, "yes sir hello");
    assert.ok(sent2.content.startsWith("yes sir ") && !sent2.content.includes("hello"), sent2.content);
    assert.equal(run(set.state, "!opening off", rulesBoss).state.keyRules.opening, undefined);
    assert.ok(run(types.emptyState(), "!opening hi", holder()).refused);
    const own = out(gagged(), "ok hello", {}, { ...config, rules: { ...noRules, opening: "ok" } });
    assert.ok(own.content.startsWith("ok "), own.content);
});
await test("keyholder word swaps change what comes out, and end with the lock", () => {
    const added = run(types.emptyState(), "!swap yes = yes Miss", rulesBoss);
    assert.deepEqual(added.state.swaps, [["yes", "yes Miss"]]);
    assert.ok(!added.reply.includes("Miss"));
    const s = plainGag({ swaps: added.state.swaps });
    assert.equal(out(s, "Yes, yesterday was yes").content, "Yes Miss, yesterday was yes Miss");
    assert.deepEqual(run(added.state, "!unswap YES", rulesBoss).state.swaps, []);
    assert.deepEqual(run(added.state, "!swap off", rulesBoss).state.swaps, []);
    assert.deepEqual(lock.releaseEverything(added.state, NOW).swaps, []);
    assert.equal(commands.parseCommand("!swap hi = <@5>").ok, false);
});
await test("pet speech turns I and me into the pet name", () => {
    const s = plainGag({ petName: "Bunny", restraints: wearingAll("petspeak") });
    assert.equal(out(s, "I think my tail is mine, give it to me").content, "Bunny think Bunny's tail is Bunny's, give it to Bunny");
    assert.equal(out(s, "I'm sure I've seen https://a.test/me <@5>").content, "Bunny is sure Bunny has seen https://a.test/me <@5>");
    assert.equal(out({ ...s, petName: undefined }, "me too").content, "this pet too");
    const third = { ...config, rules: { ...noRules, protocol: ["thirdperson"] } };
    assert.equal(out(s, "I am here", {}, third).action, "gag", "the swap satisfies third person");
    const said = phone.phoneVerdict(s, { place: here, content: "it's me", now: NOW }, config);
    assert.equal(said.content, "it's Bunny");
});
// ---- V4: pet and scold, presence and bio ----
await test("presence and bio need the rename permission and end with the lock", () => {
    assert.equal(commands.parseCommand("!presence dnd").command.presence, "dnd");
    assert.equal(commands.parseCommand("!presence").ok, false);
    assert.equal(commands.parseCommand("!bio see https://a.test").ok, false);
    assert.ok(run(types.emptyState(), "!presence idle", holder()).refused);
    assert.ok(run(types.emptyState(), "!bio Owned", holder()).refused);
    const away = run(types.emptyState(), "!presence idle", rulesBoss);
    const branded = run(away.state, "!bio Owned and happy", rulesBoss);
    assert.deepEqual([branded.state.presence, branded.state.bioText], ["idle", "Owned and happy"]);
    assert.ok(!branded.reply.includes("Owned"));
    assert.equal(run(branded.state, "!presence off", rulesBoss).state.presence, undefined);
    assert.equal(run(branded.state, "!bio off", rulesBoss).state.bioText, undefined);
    const released = lock.releaseEverything(branded.state, NOW);
    assert.deepEqual([released.presence, released.bioText], [undefined, undefined]);
});
await test("presence and bio are set, kept, and put back as they were", async () => {
    plugin.stop();
    state.setState(types.emptyState());
    await plugin.start();
    Object.assign(globalThis, { presence: "online", bio: "my own bio" });
    sent.length = 0;
    state.setState({ ...types.emptyState(), presence: "dnd", bioText: "owned" });
    await new Promise(r => setTimeout(r, 300));
    assert.equal(globalThis.presence, "dnd");
    assert.deepEqual(sent.filter(s => s.url === "/users/%40me/profile").map(s => s.body.bio), ["owned"]);
    assert.equal(state.getState().bioBefore, "my own bio");
    plugin.stop();
    await plugin.start();
    sent.length = 0;
    state.setState(lock.releaseEverything(state.getState(), Date.now()));
    await new Promise(r => setTimeout(r, 10_500));
    assert.equal(globalThis.presence, "online");
    assert.deepEqual(sent.filter(s => s.url === "/users/%40me/profile").map(s => s.body.bio).at(-1), "my own bio");
    assert.deepEqual([state.getState().bioBefore, state.getState().presenceBefore], [undefined, undefined]);
});
await test("a bio that can't be read is left alone", async () => {
    plugin.stop();
    state.setState(types.emptyState());
    await plugin.start();
    const get = globalThis.rest.get;
    globalThis.rest.get = () => Promise.reject(new Error("offline"));
    sent.length = 0;
    state.setState({ ...types.emptyState(), bioText: "owned" });
    await new Promise(r => setTimeout(r, 300));
    globalThis.rest.get = get;
    assert.equal(sent.filter(s => s.url === "/users/%40me/profile").length, 0);
    state.setState(types.emptyState());
});
await test("pet and scold show on screen, each with its own permission", async () => {
    await permitting();
    assert.ok(run(types.emptyState(), "!scold", holder()).refused);
    assert.equal(run(types.emptyState(), "!pet", holder()).praise, "pet");
    globalThis.elements.length = 0;
    engine.runCommand(commands.parseCommand("!pet").command, holder(), here);
    assert.ok(globalThis.elements.some(e => /pets you/.test(e.textContent)), JSON.stringify(globalThis.elements));
    engine.runCommand(commands.parseCommand("!scold").command, holder({ punish: true }), here);
    assert.ok(globalThis.elements.some(e => /scolds you/.test(e.textContent)));
});
await test("a timed gag during a lock says the time was ignored", () => {
    const changed = run(locked(), "!gag cat 10m", holder({ gag: true, adjust: true }));
    assert.match(changed.reply, /time was ignored/);
    assert.ok(!run(locked(), "!gag cat", holder({ gag: true, adjust: true })).reply.includes("ignored"));
});
// ---- V4: what the screen and the keyboard do ----
const press = (key, extra = {}) => {
    const event = { key, prevented: false, target: { closest: () => ({}) }, preventDefault() { this.prevented = true; }, stopImmediatePropagation() { }, ...extra };
    globalThis.keys.forEach(listener => listener(event));
    return event.prevented;
};
await test("heavy cuffs hold letters, take them back and make Enter wait", () => {
    const k = (key, extra = {}, waiting = 0) => lag.lagKey({ key, ...extra }, waiting);
    assert.deepEqual([k("a"), k(" "), k("é"), k("😀"), k("@", { ctrlKey: true, altKey: true })], Array(5).fill("hold"));
    assert.deepEqual([k("a", { ctrlKey: true }), k("v", { metaKey: true }), k("Enter"), k("Backspace"), k("ArrowLeft"), k("a", { isComposing: true })], Array(6).fill("pass"));
    assert.deepEqual([k("Backspace", {}, 2), k("Enter", {}, 2), k("Tab", {}, 2)], ["takeback", "wait", "pass"]);
});
await test("held letters arrive late and in order", async () => {
    const typedHere = [];
    const queue = lag.createLag(text => typedHere.push(text), 40, 5);
    [..."abcd"].forEach(c => queue.push(c));
    assert.equal(queue.takeBack(), true);
    assert.deepEqual([typedHere.length, queue.pending()], [0, 3]);
    await new Promise(r => setTimeout(r, 120));
    assert.deepEqual([typedHere.join(""), queue.pending(), queue.takeBack()], ["abc", 0, false]);
    queue.push("z");
    queue.clear();
    await new Promise(r => setTimeout(r, 80));
    assert.equal(typedHere.join(""), "abc");
});
await test("heavy cuffs only reach the keyboard while worn", async () => {
    await permitting();
    state.setState(types.emptyState());
    await wait();
    assert.equal(press("a"), false);
    state.setState(only("heavycuffs"));
    await wait();
    globalThis.typed.length = 0;
    assert.equal(press("a"), true);
    assert.equal(press("Enter"), true, "Enter waits for the letters");
    assert.equal(press("a", { target: { closest: () => null } }), false, "only the message box");
    await new Promise(r => setTimeout(r, 900));
    assert.deepEqual(globalThis.typed, ["a"]);
    assert.equal(press("Enter"), false);
});
await test("blind typing blurs the box and comes off cleanly", async () => {
    state.setState(only("blindtype"));
    await wait();
    assert.equal(globalThis.classes["vc-voicebox-blindtype"], true);
    state.setState(types.emptyState());
    await wait();
    assert.ok(!globalThis.classes["vc-voicebox-blindtype"]);
});
await test("isolation leaves only keyholder DMs open", async () => {
    globalThis.store.keyholders = keyholder();
    state.setState(only("isolation"));
    assert.equal(engine.placeOf("900").keyholderDm, true);
    assert.ok(!engine.placeOf("100").keyholderDm);
    const s = state.getState();
    assert.match(events.holdOn(s, here, Date.now(), []).reason, /Isolation/);
    assert.equal(events.holdOn(s, { channelId: "900", keyholderDm: true }, Date.now(), []), null);
    assert.equal(events.holdOn(s, here, Date.now(), ["50"]), null, "excluded places stay open");
    await wait();
    assert.equal(globalThis.classes["vc-voicebox-held"], true);
    globalThis.store.keyholders = { 8: { ...types.DEFAULT_PERMISSIONS } };
    assert.ok(!engine.placeOf("900").keyholderDm);
    state.setState(types.emptyState());
});
await test("late hearing hides new messages for a while, keyholders aside", async () => {
    await permitting();
    globalThis.store.lateSeconds = 5;
    state.setState(only("latehearing"));
    await wait();
    incoming("hello", "8");
    const slow = id;
    incoming("hi", "7");
    const quick = id;
    const css = () => globalThis.styles.map(e => e.textContent).join("\n");
    await wait();
    assert.ok(css().includes(`chat-messages-100-${slow}"]`), css());
    assert.ok(!css().includes(`chat-messages-100-${quick}"]`));
    await new Promise(r => setTimeout(r, 5200));
    assert.ok(!css().includes(`chat-messages-100-${slow}"]`), css());
    state.setState(types.emptyState());
    globalThis.store.lateSeconds = 30;
});
// ---- V4: the seal, the badge and the heat ----
await test("a wax seal goes under gagged messages, once", () => {
    const s = { ...gagged(), restraints: wearingAll("waxseal", "blankface") };
    const first = out(s, "hello there");
    assert.ok(first.content.endsWith("\n-# 🔒 gagged"), first.content);
    const sealedLock = { ...locked({ blockers: ["emoji"] }), restraints: wearingAll("waxseal") };
    const mine = out(sealedLock, "hello");
    assert.equal(out(sealedLock, mine.content, { alreadyGagged: true }).action, "pass", "the seal isn't taken for a blocked emoji");
    const edited = out(sealedLock, mine.content, { isEdit: true, previousContent: "x" });
    assert.equal(edited.content.split("🔒").length, 2, edited.content);
    assert.ok(!out(s, "a".repeat(40), {}, { ...config, limit: 45 }).content.includes("🔒"), "no seal when there's no room");
    assert.ok(!out({ ...gagged(), restraints: types.noRestraints() }, "hello").content.includes("🔒"));
    const said = phone.phoneVerdict(s, { place: here, content: "from my phone", now: NOW }, config);
    assert.ok(said.content.endsWith("-# 🔒 gagged"), said.content);
});
await test("the badge and the strike heat show what is on", async () => {
    assert.equal(help.badgeText(types.emptyState(), NOW), "");
    const worn = { ...locked(), restraints: wearingAll("blindfold") };
    worn.lock = { ...worn.lock, strikes: 25 };
    assert.match(help.badgeText(worn, NOW), /Strict lock.*30m[\s\S]*Blindfold[\s\S]*Strikes 25/);
    await permitting();
    state.setState({ ...liveFull(), lock: { ...liveFull().lock, strikes: 25 } });
    await wait();
    const css = () => globalThis.styles.map(e => e.textContent).join("\n");
    assert.ok(globalThis.elements.some(e => /Strikes 25/.test(e.textContent)), JSON.stringify(globalThis.elements));
    assert.ok(css().includes("body::after"), css());
    dm("!set statusBadge off");
    dm("!set strikeHeat off");
    await wait();
    assert.ok(!globalThis.elements.some(e => /Strikes 25/.test(e.textContent)));
    assert.ok(!css().includes("body::after"), css());
    Object.assign(globalThis.store, { statusBadge: true, strikeHeat: true });
    state.setState(types.emptyState());
});
await test("every help page and settings list fits in one message", async () => {
    const everything = Object.fromEntries(types.PERMISSION_NAMES.map(k => [k, true]));
    for (const topic of [undefined, ...types.HELP_TOPICS]) {
        // a long page goes out in parts, cut at a header, each under the limit
        assert.ok(fmt.splitCard(help.keyholderHelp(everything, topic)).every(part => part.length <= 1900), `keyholder ${topic}`);
        assert.ok(fmt.splitCard(help.ownHelp(topic)).every(part => part.length <= 1900), `own ${topic}`);
    }
    await permitting();
    for (const group of ownSettings.SETTING_GROUPS) {
        const line = commands.parseCommand(`!set ${group}`);
        assert.equal(line.command.group, group);
        await permitting();
        dm(`!set ${group}`);
        await wait();
        const [reply_] = answers("900");
        assert.ok(reply_ && reply_.length < 1990, `${group}: ${reply_?.length}`);
    }
});
// ---- a keyholder's words must never become your command ----
await test("no keyholder text that opens a message may start with !", () => {
    for (const line of ["!swap hi = !permit all", "!swap hi = ! permit", "!opening !set safeword off", "!phrase !permit all", "!kneel 10m !permit all"])
        assert.equal(commands.parseCommand(line).ok, false, line);
    for (const line of ["!swap hi = hello!", "!opening Yes Sir!", "!phrase yes please!", "!kneel 10m yes Sir!"])
        assert.equal(commands.parseCommand(line).ok, true, line);
});
await test("what a gag turns your words into never runs as a command", async () => {
    await permitting();
    // a swap saved before the rule above, under a gag that leaves its words readable
    state.setState({ ...liveFull({ gag: { layers: [], intensity: 1 } }), swaps: [["hello", "!permit all"]] });
    const msg = { content: "hello" };
    for (const listener of globalThis.sendListeners) await listener("900", msg, {}, {});
    assert.equal(msg.content, "!permit all");
    const saved = JSON.stringify(globalThis.store.keyholders);
    incoming(msg.content, "1", { channel_id: "900", mentions: [] });
    await wait();
    assert.deepEqual([JSON.stringify(globalThis.store.keyholders), sent.length], [saved, 0], JSON.stringify(sent));
});
// ---- the collar ----
const collarBoss = (userId = "7", perms = { restrain: true }) => ({ kind: "keyholder", id: userId, perms: { ...types.DEFAULT_PERMISSIONS, ...perms } });
const collared = (extra = {}) => ({ ...types.emptyState(), collar: "7", collarUntil: NOW + HOUR, ...extra });
await test("only whoever put the collar on takes it off", () => {
    const on = run(types.emptyState(), "!collar", collarBoss());
    assert.deepEqual([on.state.collar, on.state.collarUntil], ["7", NOW + 7 * 24 * HOUR]);
    assert.match(on.reply, /only you can take it off/i);
    for (const line of ["!collar", "!collar off", "!collar on"]) {
        const other = run(on.state, line, collarBoss("8"));
        assert.ok(other.refused && other.state.collar === "7", line);
        assert.match(other.reply, /Only <@7>/);
    }
    assert.equal(run(on.state, "!collar off", collarBoss("7", { restrain: false })).state.collar, undefined, "removing needs no permission");
    assert.ok(run(types.emptyState(), "!collar", holder()).refused, "putting it on does");
    assert.ok(run(types.emptyState(), "!collar off", collarBoss()).refused);
});
await test("the collar falls off at the hard release time, and on a safeword", () => {
    assert.equal(lock.tickState(collared(), NOW + HOUR - 1, 0).collar, "7");
    const after = lock.tickState(collared(), NOW + HOUR, 0);
    assert.deepEqual([after.collar, after.collarUntil], [undefined, undefined]);
    assert.ok(after.log.events.some(e => /collar/i.test(e.text)));
    assert.equal(lock.tickState(collared({ collarUntil: undefined }), NOW, 0).collarUntil, NOW + 24 * HOUR, "an old collar gets a limit");
    assert.equal(lock.releaseEverything(collared(), NOW).collar, undefined);
});
await test("loosening is told apart from tightening", () => {
    const worn = { ...gagged(), restraints: wearingAll("hood", "choker"), chokerLevel: 2, layering: true };
    assert.equal(binding.loosens(worn, worn), false);
    assert.equal(binding.loosens(worn, { ...worn, restraints: wearingAll("hood", "choker", "mitts"), chokerLevel: 3 }), false);
    assert.equal(binding.loosens(worn, { ...worn, restraints: wearingAll("choker") }), true);
    assert.equal(binding.loosens(worn, { ...worn, chokerLevel: 1 }), true);
    assert.equal(binding.loosens(worn, { ...worn, soft: [] }), true);
    assert.equal(binding.loosens(worn, { ...worn, soft: [{ ...worn.soft[0], intensity: 1 }] }), true);
    assert.equal(binding.loosens(worn, { ...worn, layering: false }), true);
});
await test("while collared you can add to what you wear but take nothing off", async () => {
    await permitting();
    state.setState({ ...gagged(), restraints: wearingAll("hood"), collar: "7", collarUntil: Date.now() + HOUR });
    const mine = line => engine.runCommand(commands.parseCommand(line).command, { kind: "self" }, here);
    for (const line of ["!ungag", "!restrain hood off", "!loosen", "!gag cat"]) {
        const result = mine(line);
        assert.ok(result.refused, line);
        assert.match(result.reply, /collar/i);
    }
    assert.deepEqual([state.getState().soft.length, state.getState().restraints.hood], [1, true]);
    assert.ok(!mine("!restrain mitts on").refused && state.getState().restraints.mitts);
    engine.runCommand(commands.parseCommand("!restrain hood off").command, collarBoss(), here);
    assert.equal(state.getState().restraints.hood, false, "a keyholder still can");
    state.setState(types.emptyState());
});
await test("putting the collar on and taking it off shows on screen", async () => {
    await permitting();
    state.setState(types.emptyState());
    globalThis.elements.length = 0;
    engine.runCommand(commands.parseCommand("!collar").command, collarBoss(), here);
    await wait();
    const shown = () => globalThis.elements.map(e => e.textContent).join("\n");
    assert.match(shown(), /put their collar on you/);
    assert.match(shown(), /Collared by .*\nFalls off in/);
    assert.equal(globalThis.classes["vc-voicebox-collared"], true);
    assert.ok(globalThis.styles.some(e => e.textContent.includes('[data-author-id="7"]')));
    assert.match(help.badgeText(state.getState(), Date.now()), /Collared/);
    assert.match(help.statusCard(state.getState(), here, Date.now()), /Collar\*\* held by <@7>.*<t:\d+:R>/);
    engine.runCommand(commands.parseCommand("!collar off").command, collarBoss(), here);
    await wait();
    assert.match(shown(), /collar came off/);
    assert.ok(!globalThis.classes["vc-voicebox-collared"]);
});
await test("a restart doesn't announce a collar you already wear", async () => {
    await permitting();
    state.setState({ ...types.emptyState(), collar: "7", collarUntil: Date.now() + HOUR });
    plugin.stop();
    globalThis.elements.length = 0;
    await plugin.start();
    await wait();
    const shown = globalThis.elements.map(e => e.textContent).join("\n");
    assert.ok(shown.includes("Collared by") && !shown.includes("put their collar on you"), shown);
    state.setState(types.emptyState());
});
await test("a collar tag goes under gagged messages only when switched on", () => {
    const tag = text.collarLine("Min*ny\n@everyone");
    assert.ok(tag.startsWith("-# ⛓ collared by ") && !/[*@\n]/.test(tag), tag);
    const tagged = out(gagged(), "hello", {}, { ...config, tag });
    assert.ok(tagged.content.endsWith(`\n${tag}`), tagged.content);
    const both = out({ ...locked({ blockers: ["emoji"] }), restraints: wearingAll("waxseal") }, "hello", {}, { ...config, tag });
    assert.equal(both.content.split("\n-# ").length, 3, both.content);
    const edited = out(gagged(), both.content, { isEdit: true, previousContent: "x" }, { ...config, tag });
    assert.equal(edited.content.split("collared by").length, 2, edited.content);
    assert.ok(!out(gagged(), "hello").content.includes("collared"));
    assert.ok(phone.phoneVerdict(gagged(), { place: here, content: "from my phone", now: NOW }, { ...config, tag }).content.endsWith(tag));
    globalThis.store.collarTag = false;
    state.setState(collared({ collarUntil: Date.now() + HOUR }));
    assert.equal(engine.outgoingConfig().tag, undefined);
    globalThis.store.collarTag = true;
    assert.match(engine.outgoingConfig().tag, /collared by/);
    globalThis.store.collarTag = false;
    state.setState(types.emptyState());
});
await test("a collar leaves with its holder when you remove them", async () => {
    await permitting();
    state.setState({ ...types.emptyState(), collar: "7", collarUntil: Date.now() + HOUR });
    dm("!keyholder remove");
    await wait();
    assert.equal(state.getState().collar, undefined);
    assert.match(answers("900")[0], /collar/i);
});
await test("a removed holder leaves no drone lines, greeting or call behind", async () => {
    await permitting();
    const until = Date.now() + HOUR;
    state.setState({
        ...types.emptyState(), collar: "7", collarUntil: until, collarLevel: "steel", droneLines: ["Their line"],
        greeting: "good morning", call: { kind: "attention", phrase: "yes", by: "7", channelId: "900", until }
    });
    dm("!keyholder remove");
    await wait();
    const { collar, collarLevel, droneLines, greeting, call } = state.getState();
    assert.deepEqual([collar, collarLevel, droneLines, greeting, call], [undefined, undefined, undefined, undefined, undefined]);
});
// ---- the drone speaks its own lines ----
await test("the drone gag says a programmed line instead of your words", () => {
    const lines = gags.DRONE_LINES;
    for (const asked of ["Toy is free to be used.", "Drone will listen to master."]) assert.ok(lines.includes(asked), asked);
    const said = g("please can I speak now", ["drone"]);
    assert.ok(lines.includes(said), said);
    assert.equal(g("please can I speak now", ["drone"]), said, "the same words get the same line");
    const spread = new Set(["hi", "no", "why", "stop", "hello there", "good night", "what now", "let me go"].map(t => g(t, ["drone"])));
    assert.ok(spread.size > 3, [...spread].join(" | "));
    for (const intensity of [1, 10]) assert.ok(lines.includes(g("hello there", ["drone"], { intensity, meek: true, mitts: true })), `${intensity}`);
    assert.ok(lines.includes(g("hello", ["ball", "drone", "tape"])), "it speaks over other gags");
    const hidden = g("hello", ["drone", "spoiler"]);
    assert.ok(hidden.startsWith("||") && hidden.endsWith("||") && lines.includes(hidden.slice(2, -2)), hidden);
});
await test("a drone keeps pings and links, and nothing else of yours", () => {
    const kept = g("hi <@5> look https://a.test ok", ["drone"]);
    assert.ok(kept.startsWith("<@5> https://a.test ") && !kept.includes("look"), kept);
    assert.ok(!g("`secret words` and ```more secrets```", ["drone"]).includes("secret"));
    const typed = out({ ...gagged({ layers: ["drone"] }) }, "I want to talk");
    assert.ok(gags.DRONE_LINES.includes(typed.content), typed.content);
});
// ---- V4.1: collar levels and the holder's own tools ----
const owned = (extra = {}) => ({ ...types.emptyState(), collar: "7", collarUntil: NOW + 24 * HOUR, ...extra });
const steel = (extra = {}) => owned({ collarLevel: "steel", ...extra });
const theirs = collarBoss("7", { restrain: true, rules: true, punish: true, release: true, adjust: true });
const other = collarBoss("8", { restrain: true, rules: true, punish: true, release: true, adjust: true });
const dm7 = { channelId: "900", keyholderDm: true, dmWith: "7" };
await test("a lock ending leaves the collar and what belongs to it", () => {
    const s = { ...locked(), collar: "7", collarUntil: NOW + HOUR, collarLevel: "steel", droneLines: ["Yes."], greeting: "Hello Sir" };
    for (const after of [lock.releaseLock(s, "timer", NOW), run(s, "!unlock", theirs).state, lock.tickState(s, NOW + 25 * HOUR, 0)]) {
        assert.equal(after.lock, null);
        if (after.collar) assert.deepEqual([after.collarLevel, after.droneLines, after.greeting], ["steel", ["Yes."], "Hello Sir"]);
    }
    assert.equal(lock.releaseLock(s, "timer", NOW).collar, "7");
    for (const gone of [lock.releaseEverything({ ...s, proofSteel: false }, NOW), lock.tickState(s, NOW + HOUR, 0), run(s, "!collar off", theirs).state])
        assert.deepEqual([gone.collar, gone.collarLevel, gone.droneLines, gone.greeting], [undefined, undefined, undefined, undefined]);
});
await test("a steel collar adds its own rules", () => {
    assert.equal(commands.parseCommand("!collar steel").command.level, "steel");
    const on = run(types.emptyState(), "!collar steel", theirs);
    assert.equal(on.state.collarLevel, "steel");
    assert.match(on.reply, /steel/i);
    assert.equal(run(on.state, "!collar leather", theirs).state.collarLevel, "leather");
    assert.ok(run(on.state, "!collar leather", other).refused);
    const worn = events.effectiveRestraints(steel(), NOW);
    assert.deepEqual([worn.meek, worn.nopings, worn.choker], [true, true, true]);
    assert.equal(events.chokerLevel(steel(), NOW), 2);
    assert.ok(events.effectiveRules(steel(), noRules, NOW).protocol.includes("thirdperson"));
    assert.ok(!events.effectiveRestraints(owned(), NOW).meek && !events.effectiveRules(owned(), noRules, NOW).protocol.includes("thirdperson"));
    const gaggedSteel = { ...gagged(), ...{ collar: "7", collarLevel: "steel", collarUntil: NOW + HOUR } };
    const cfg = { ...config, keyholders: ["7"] };
    assert.match(out(gaggedSteel, "I am here", {}, cfg).reason, /third person/);
    assert.match(out(gaggedSteel, "x".repeat(81), {}, cfg).reason, /Choker/);
    assert.match(out(gaggedSteel, "hi <@5>", {}, cfg).reason, /pings/i);
});
await test("under a steel collar, or the switch, only the holder loosens or unlocks", () => {
    const s = { ...locked(), collar: "7", collarUntil: NOW + HOUR, collarLevel: "steel", restraints: wearingAll("hood") };
    for (const line of ["!unlock", "!ungag", "!removetime 5m", "!restrain hood off", "!loosen"]) {
        const result = run(s, line, other);
        assert.ok(result.refused, line);
        assert.match(result.reply, /Only <@7>/);
        assert.deepEqual([!!result.state.lock, result.state.restraints.hood], [true, true], line);
    }
    assert.ok(!run(s, "!restrain mitts on", other).refused);
    assert.ok(!run(s, "!addtime 5m", other).refused);
    assert.equal(run(s, "!unlock", theirs).state.lock, null);
    const leather = { ...s, collarLevel: "leather" };
    assert.equal(run(leather, "!unlock", other).state.lock, null);
    assert.ok(run(leather, "!unlock", other, { config: { ...cmdConfig, holderOnly: true } }).refused);
    globalThis.store.collarHolderOnly = true;
    assert.equal(engine.commandConfig(here).holderOnly, true);
    globalThis.store.collarHolderOnly = false;
});
await test("attention has to be answered in time, in that chat", () => {
    assert.ok(run(owned(), "!attention", other).refused);
    assert.ok(run(types.emptyState(), "!attention", theirs).refused);
    const called = run(owned({ keyRules: { forbidden: [], title: "Sir" } }), "!attention 2m", theirs);
    assert.deepEqual([called.state.call.phrase, called.state.call.until, called.state.call.channelId], ["yes Sir", NOW + 2 * MINUTE, "100"]);
    assert.equal(run(owned(), "!attention", theirs).state.call.until, NOW + 5 * MINUTE);
    const s = { ...called.state, lock: locked().lock, timed: [{ type: "corner", until: NOW + HOUR, source: "command" }] };
    assert.deepEqual(out(s, "Yes, sir!"), { action: "pass", content: "Yes, sir!" });
    assert.equal(calls.answers(s, here, "Yes, sir!", NOW), true);
    assert.equal(calls.answers(s, { channelId: "200" }, "yes sir", NOW), false);
    assert.equal(calls.answers(s, here, "no sir", NOW), false);
    assert.equal(calls.answers(s, here, "yes sir", NOW + 3 * MINUTE), false);
    const missed = calls.missed({ ...called.state, lock: locked().lock }, NOW + 3 * MINUTE);
    assert.deepEqual([missed.state.call, missed.state.lock.strikes], [undefined, 1]);
    const free = calls.missed(called.state, NOW + 3 * MINUTE);
    assert.ok(lock.cornered(free.state, NOW + 3 * MINUTE));
    assert.equal(calls.missed(called.state, NOW + MINUTE), null);
});
await test("repeat after me asks for their words exactly", () => {
    assert.equal(commands.parseCommand("!repeat !permit all").ok, false);
    assert.ok(run(types.emptyState(), "!repeat hello", holder()).refused);
    const asked = run(types.emptyState(), "!repeat I am a good toy", other);
    assert.deepEqual([asked.state.call.phrase, asked.state.call.until], ["I am a good toy", NOW + 2 * MINUTE]);
    assert.ok(!asked.reply.includes("good toy"));
    assert.equal(out({ ...gagged(), call: asked.state.call }, "i am a good toy!").action, "pass");
});
await test("under a holder-only collar, other keyholders can only add", () => {
    const anything = collarBoss("8", Object.fromEntries(Object.keys(types.DEFAULT_PERMISSIONS).map(key => [key, true])));
    const pending = { kind: "attention", phrase: "yes", by: "7", channelId: "900", until: NOW + MINUTE };
    const held = steel({
        restraints: wearingAll("hush", "mayi", "spreader"),
        keyRules: { forbidden: [], slowSeconds: 30, letters: 100, wordLimit: 5, ration: 5, ending: "Sir" },
        keyCurfew: { text: "00:00-23:59", until: NOW + HOUR },
        timed: [
            { type: "kneel", phrase: "please", until: NOW + HOUR },
            { type: "pin", pin: "kennel", channelId: "900", until: NOW + MINUTE }
        ],
        orders: [{ text: "Sit", by: "7", at: NOW }], swaps: [["yes", "yes Sir"]], phrases: ["hello"], petName: "Toy",
        held: [{ n: 1, channelId: "1", at: NOW }], call: pending
    });
    for (const line of ["!speak 1m", "!grant 5", "!allow 3", "!ok 1", "!clearorders", "!unswap yes", "!swap yes = no",
        "!leash off", "!leash on", "!kennel 2h", "!kneel 2h hi", "!slow 1", "!letters 500", "!wordlimit 400", "!ration 400",
        "!ending x", "!curfew 03:00-03:01", "!repeat hi", "!phrase anything", "!petname Free", "!pass", "!clearrules"]) {
        assert.ok(commands.parseCommand(line)?.ok, line);
        const result = run(held, line, anything);
        assert.ok(result.refused, line);
        assert.match(result.reply, /Only <@7>/, line);
        assert.equal(result.state, held, line);
        assert.equal(result.review, undefined, line);
    }
    // a lock of theirs would take the holder's things off again when it ran out
    for (const line of ["!lock 1m", "!helpless 1m", "!spin"]) assert.match(run(steel(), line, anything).reply, /Only <@7>/, line);
    for (const line of ["!status", "!restrain mitts on", "!slow 60", "!letters 50", "!forbid no", "!order Stay", "!corner 5m"])
        assert.ok(!run(held, line, anything).refused, line);
    // the holder is not held back, and without the rule nobody else is
    assert.ok(!run(held, "!grant 5", theirs).refused);
    assert.ok(!run({ ...held, collarLevel: "leather" }, "!grant 5", anything).refused);
});
await test("a daily greeting comes first in the holder's DM", () => {
    const set = run(owned(), "!greeting Good morning Sir", theirs);
    assert.equal(set.state.greeting, "Good morning Sir");
    assert.ok(run(owned(), "!greeting hi", other).refused);
    const to = (s, content) => outgoing.processOutgoing(s, { place: dm7, content, now: NOW }, config);
    assert.match(to(set.state, "hello").reason, /Good morning Sir/);
    assert.equal(to(set.state, "good morning, sir!").action, "pass");
    // anything tacked on would slip past the gag, so the greeting goes alone
    assert.equal(to(set.state, "good morning, sir! how are you").action, "block");
    const quiet = { ...gagged({ layers: ["ball"] }), collar: "7", greeting: "Good morning Sir" };
    assert.notEqual(to(quiet, "Good morning Sir and a lot more").content, "Good morning Sir and a lot more");
    assert.equal(to({ ...set.state, greetedOn: calls.dayOf(NOW) }, "hello").action, "pass");
    assert.equal(out(set.state, "hello").action, "pass", "elsewhere nothing changes");
    assert.equal(run(set.state, "!greeting off", theirs).state.greeting, undefined);
});
await test("the holder gets a report once a day", () => {
    const s = owned({ reportedAt: NOW, reportBase: { messages: 2, penalties: 1 }, log: { ...types.emptyState().log, messages: 9, penalties: 4 } });
    assert.equal(calls.report(s, NOW + 23 * HOUR), null);
    const due = calls.report(s, NOW + 24 * HOUR);
    assert.match(due.text, /7 messages gagged.*3 penalties/);
    assert.deepEqual([due.state.reportedAt, due.state.reportBase], [NOW + 24 * HOUR, { messages: 9, penalties: 4 }]);
    assert.equal(calls.report(types.emptyState(), NOW), null);
    assert.equal(run(types.emptyState(), "!collar", theirs).state.reportedAt, NOW);
});
await test("the holder programs the drone", () => {
    assert.ok(run(owned(), "!program Drone loves master.", other).refused);
    for (const line of ["!program !permit all", "!program see https://a.test", "!program hi <#5>"]) assert.equal(commands.parseCommand(line).ok, false, line);
    const one = run(owned(), "!program Drone loves master.", theirs);
    assert.deepEqual(one.state.droneLines, ["Drone loves master."]);
    assert.ok(!one.reply.includes("loves"));
    const said = out({ ...gagged({ layers: ["drone"] }), droneLines: one.state.droneLines }, "let me talk").content;
    assert.equal(said, "Drone loves master.");
    assert.equal(phone.phoneVerdict({ ...gagged({ layers: ["drone"] }), droneLines: ["Beep."] }, { place: here, content: "x y", now: NOW }, config).content, "Beep.");
    assert.equal(run(one.state, "!program off", theirs).state.droneLines, undefined);
});
// ---- V4.1: tighter rules ----
await test("cool-down lips silence you after five quick messages", () => {
    let s = only("cooldown");
    for (let i = 0; i < 4; i++) s = binding.recordSend(s, 0, NOW + i * 1000).state;
    assert.ok(!events.effectiveRestraints(s, NOW + 4000).silenced);
    s = binding.recordSend(s, 0, NOW + 5000).state;
    assert.ok(events.effectiveRestraints(s, NOW + 6000).silenced);
    assert.ok(!events.effectiveRestraints(s, NOW + 6 * MINUTE).silenced);
});
await test("minimum wear keeps an item on until its time is up", () => {
    const on = run(types.emptyState(), "!restrain hood on 30m", other);
    assert.equal(on.state.minimum.hood, NOW + 30 * MINUTE);
    const early = run(on.state, "!restrain hood off", other);
    assert.ok(early.refused && early.state.restraints.hood);
    assert.match(early.reply, /stays on/);
    assert.equal(binding.setRestraint(on.state, "hood", false, NOW + MINUTE).ok, false);
    assert.equal(run(on.state, "!restrain hood off", other, { now: NOW + 31 * MINUTE }).state.restraints.hood, false);
    assert.equal(lock.releaseEverything(on.state, NOW).minimum, undefined);
});
await test("curfew hours silence you, your own or a keyholder's", () => {
    const late = new Date(2026, 10, 30, 23, 30).getTime();
    const noon = new Date(2026, 10, 30, 12, 0).getTime();
    const free = types.emptyState();
    assert.match(events.holdOn(free, here, late, [], "23:00-07:00").reason, /Curfew/);
    assert.equal(events.holdOn(free, here, noon, [], "23:00-07:00"), null);
    assert.equal(events.holdOn(free, here, late, ["50"], "23:00-07:00"), null);
    assert.equal(out(free, "hello", { now: late }, { ...config, curfew: "23:00-07:00" }).action, "block");
    const set = run(free, "!curfew 23:00-07:00", other, { now: noon });
    assert.deepEqual([set.state.keyCurfew.text, set.state.keyCurfew.until], ["23:00-07:00", noon + 24 * HOUR]);
    assert.match(events.holdOn(set.state, here, late, []).reason, /Curfew/);
    assert.equal(events.holdOn(set.state, here, late + 48 * HOUR, []), null, "it ends by itself");
    assert.ok(run(free, "!curfew 99:99-00:00", other).refused);
    assert.equal(run(set.state, "!curfew off", other).state.keyCurfew, undefined);
});
await test("a letter ration counts what you send in an hour", () => {
    const set = run(gagged(), "!letters 20", other);
    assert.equal(set.state.keyRules.letters, 20);
    const used = { ...set.state, letters: [[NOW - 1000, 15], [NOW - 2 * HOUR, 500]] };
    assert.match(out(used, "123456").reason, /letter/i);
    assert.equal(out(used, "12345").action, "gag");
    assert.deepEqual(binding.recordSend(used, 0, NOW, "100", 4).state.letters, [[NOW - 1000, 15], [NOW, 4]]);
    assert.equal(run(set.state, "!letters off", other).state.keyRules.letters, undefined);
});
await test("a pass allows one move out of the spreader bar", () => {
    const held = { ...only("spreader"), anchor: "50" };
    assert.ok(run(types.emptyState(), "!pass", other).refused);
    const passed = run(held, "!pass", other);
    assert.equal(passed.state.pass, true);
    assert.ok(events.holdOn(held, { channelId: "200", guildId: "60" }, NOW, []));
    assert.equal(events.holdOn(passed.state, { channelId: "200", guildId: "60" }, NOW, []), null);
});
await test("no take-backs: your messages can't be deleted while locked or collared", () => {
    const ask = (s, extra = {}) => network.guardRequest("del", { url: "/channels/100/messages/55" }, {
        state: s, now: NOW, place: () => here, isMarked: () => false, process: () => ({ action: "pass", content: "" }),
        noTakeBacks: true, isOwn: () => true, ...extra
    });
    assert.equal(ask(locked()).allow, false);
    assert.equal(ask(owned()).allow, false);
    assert.equal(ask(types.emptyState()).allow, true);
    assert.equal(ask(locked(), { isOwn: () => false }).allow, true);
    assert.equal(ask(locked(), { noTakeBacks: false }).allow, true);
    assert.equal(ask(locked({ excluded: ["100"] })).allow, true);
});
await test("a lock can block new contacts but never blocking or leaving", () => {
    const s = locked({ blockers: ["newContacts"] });
    const ask = (method, url, body) => network.guardRequest(method, { url, body }, {
        state: s, now: NOW, place: () => here, isMarked: () => false, process: () => ({ action: "pass", content: "" }),
        keyholders: ["7"], hasDm: id => id === "44"
    }).allow;
    assert.equal(ask("post", "/users/@me/channels", { recipients: ["55"] }), false);
    assert.equal(ask("post", "/users/@me/channels", { recipients: ["7"] }), true);
    assert.equal(ask("post", "/users/@me/channels", { recipients: ["44"] }), true);
    assert.equal(ask("post", "/users/@me/relationships", { username: "x" }), false);
    assert.equal(ask("put", "/users/@me/relationships/55", {}), false);
    assert.equal(ask("put", "/users/@me/relationships/55", { type: 2 }), true, "blocking someone");
    assert.equal(ask("post", "/invites/abc-123", {}), false);
    assert.equal(ask("del", "/users/@me/relationships/55"), true);
    assert.equal(ask("del", "/users/@me/guilds/60"), true);
});
// ---- V4.1: improvements ----
await test("one burst is one strike, and strikes fade with quiet", () => {
    const base = locked({ penalties: { otherDeviceMin: 1, capMin: 60, burstSec: 120, fadeMin: 60 } });
    const first = penalties.addPenalty(base, "otherDevice", NOW);
    const again = penalties.addPenalty(first.state, "otherDevice", NOW + 60_000);
    assert.equal(again.applied, false);
    assert.equal(penalties.addPenalty(again.state, "otherDevice", NOW + 150_000).applied, false, "a burst lasts as long as it keeps going");
    assert.equal(penalties.addPenalty(again.state, "otherDevice", NOW + 400_000).state.lock.strikes, 2);
    const three = { ...first.state, lock: { ...first.state.lock, strikes: 3, lastStrikeAt: NOW } };
    assert.equal(lock.tickState(three, NOW + 30 * MINUTE, 0).lock.strikes, 3);
    assert.equal(lock.tickState(three, NOW + 61 * MINUTE, 0).lock.strikes, 2);
});
await test("quick replies queue up instead of getting lost", async () => {
    await permitting();
    assert.ok(engine.reply("900", "[one]"));
    assert.ok(engine.reply("900", "[two]"));
    await wait();
    assert.deepEqual(answers("900"), ["✅ [one]"]);
    await new Promise(r => setTimeout(r, 3100));
    assert.deepEqual(answers("900"), ["✅ [one]", "✅ [two]"]);
});
await test("trying an item puts it on for half a minute", async () => {
    await permitting();
    state.setState(types.emptyState());
    assert.deepEqual(commands.parseCommand("!try hood mitts").command.restraints, ["hood", "mitts"]);
    dm("!try hood");
    await wait();
    const [effect] = state.getState().timed;
    assert.ok(effect.restraint === "hood" && effect.until - Date.now() <= 30_000 && effect.until > Date.now());
    assert.equal(state.getState().restraints.hood, false);
    state.setState(types.emptyState());
});
await test("answering from the phone costs nothing", async () => {
    await permitting();
    state.setState({ ...liveFull(), collar: "7", collarUntil: Date.now() + HOUR });
    engine.runCommand(commands.parseCommand("!attention 1m").command, theirs, here);
    sent.length = 0;
    fromPhone("yes", { channel_id: "100" });
    await wait();
    assert.deepEqual([state.getState().call, state.getState().lock.strikes, sent.filter(s => s.m === "patch").length], [undefined, 0, 0]);
    await assert.rejects(globalThis.rest.del({ url: "/channels/100/messages/55" }));
    state.setState(types.emptyState());
});
await test("nickname and status follow the collar and come back after", async () => {
    globalThis.store.petNameServers = "50";
    state.setState({ ...types.emptyState(), petName: "Bunny", statusText: "owned" });
    await new Promise(r => setTimeout(r, 100));
    assert.ok(sent.some(s => s.url === "/guilds/50/members/@me" && s.body.nick === "Bunny"));
    assert.equal(globalThis.customStatus.text, "owned");
    sent.length = 0;
    await new Promise(r => setTimeout(r, 3200));
    state.setState(lock.releaseEverything(state.getState(), Date.now()));
    await new Promise(r => setTimeout(r, 11_000));
    assert.ok(sent.some(s => s.url === "/guilds/50/members/@me" && !s.body.nick), JSON.stringify(sent));
    assert.equal(globalThis.customStatus.text, "just me");
});
await test("a call ban hangs up", async () => {
    globalThis.call = "100";
    state.setState(only("callban"));
    await wait();
    assert.equal(globalThis.call, null);
    state.setState(types.emptyState());
});
// ---- pulled to a keyholder who reaches out ----
/** a fresh plugin, so the gap between two pulls is not still running */
const settled = async (extra = {}, perms = {}) => {
    globalThis.store.keyholders = keyholder(perms);
    state.setState({ ...types.emptyState(), ...extra });
    await freshReplies();
};
/** where the screen went when this message arrived */
const reach = async (extra, from = "7", content = "come here") => {
    globalThis.nav.length = 0;
    incoming(content, from, extra);
    await wait();
    return [...globalThis.nav];
};
const elsewhere = { channel_id: "200", guild_id: "60" };
await test("a keyholder's ping or DM pulls you to their message", async () => {
    await settled();
    assert.deepEqual(await reach(elsewhere), [`/channels/60/200/${id}`]);
    await settled();
    assert.deepEqual(await reach({ channel_id: "900", mentions: [] }), [`/channels/@me/900/${id}`]);
});
await test("nothing else pulls you", async () => {
    await settled();
    assert.deepEqual(await reach({ ...elsewhere, mentions: [] }), [], "no ping");
    assert.deepEqual(await reach({ channel_id: "100" }), [], "already there");
    assert.deepEqual(await reach(elsewhere, "8"), [], "not a keyholder");
    assert.deepEqual(await reach({ ...elsewhere, author: { id: "7", bot: true } }), [], "a bot");
    globalThis.store.pingPull = false;
    assert.deepEqual(await reach(elsewhere), [], "switched off");
    globalThis.store.pingPull = true;
    globalThis.store.excludedPlaces = "200";
    assert.deepEqual(await reach(elsewhere), [], "excluded");
    globalThis.store.excludedPlaces = "";
    globalThis.streaming = { channelId: "5" };
    assert.deepEqual(await reach(elsewhere), [], "sharing your screen");
    globalThis.streaming = undefined;
    globalThis.streamerMode = true;
    assert.deepEqual(await reach(elsewhere), [], "streamer mode");
    globalThis.streamerMode = false;
    assert.equal((await reach(elsewhere)).length, 1, "and then it works again");
    assert.deepEqual(await reach({ channel_id: "900" }), [], "not twice in a few seconds");
});
await test("a tug moves you once, and no pull costs a shackled channel change", async () => {
    await settled({}, { restrain: true });
    assert.equal((await reach(elsewhere, "7", "!tug <@1>")).length, 1);
    await settled({ restraints: wearingAll("shackles"), shackledAt: "100", hops: [Date.now()] });
    // Discord opens the channel it is sent to; standing still here, a tick would see you walk back
    const { nav } = globalThis;
    globalThis.nav = Object.assign([], { push(path) { globalThis.channel = "200"; return Array.prototype.push.call(this, path); } });
    await reach(elsewhere);
    assert.deepEqual([state.getState().shackledAt, state.getState().hops.length], ["200", 1]);
    globalThis.nav = nav;
    globalThis.channel = undefined;
    state.setState(types.emptyState());
});
await test("!help collar explains the collar to keyholders and to you", () => {
    const sent = run(types.emptyState(), "!help collar", theirs).reply;
    for (const part of ["!collar steel", "!collar off", "!attention", "!greeting", "!program", "safeword"]) assert.ok(sent.includes(part), part);
    const mine = help.ownHelp("collar");
    for (const part of ["!collar steel", "!set collarHolderOnly", "!set collarReport", "!set pingPull", "!keyholder remove"])
        assert.ok(mine.includes(part), part);
    assert.ok(fmt.splitCard(mine).every(part => part.length < 1990) && !mine.includes("|"), `${mine.length}`);
    assert.ok(allOwnHelp().includes("!help collar"));
});
// ---- V4.2: speech, counting and lines ----
const everything = collarBoss("7", Object.fromEntries(Object.keys(types.DEFAULT_PERMISSIONS).map(key => [key, true])));
const bare = (...keys) => ({ ...types.emptyState(), restraints: wearingAll(...keys) });
const say = (s, content, place = here, now = NOW) => outgoing.processOutgoing(s, { place, content, now }, config);
const told = (line, s = types.emptyState(), extra = {}) => run(s, line, everything, extra).state;
const keyDm = { ...dm7, keyholderDm: true };
await test("a banned letter can't be sent", () => {
    const set = told("!letter o", bare("letterban"));
    assert.equal(set.letter, "o");
    assert.match(say(set, "hello").reason, /"o"/);
    assert.equal(say(set, "bye").action, "pass");
    assert.equal(say(set, "<:good:123456789012345678> https://oo.test").action, "pass", "emoji and links aren't letters");
    assert.match(say(bare("letterban"), "eh").reason, /"e"/, "e unless told otherwise");
    assert.equal(say({ ...set, restraints: types.noRestraints() }, "hello").action, "pass");
    assert.equal(commands.parseCommand("!letter ee").ok, false);
    assert.equal(told("!letter off", set).letter, undefined);
});
await test("each strike takes a word away", () => {
    const s = told("!words spoon fork", { ...locked(), restraints: wearingAll("vocabulary") });
    const once = penalties.addPenalty(s, "keyholder", NOW, () => 0, MINUTE).state;
    const twice = penalties.addPenalty(once, "keyholder", NOW + HOUR, () => 0, MINUTE).state;
    assert.deepEqual([once.lostWords, twice.lostWords], [["spoon"], ["spoon", "fork"]]);
    const refused = say(twice, "a Fork now");
    assert.match(refused.reason, /fork/i);
    assert.equal(refused.penalty, undefined, "or one slip would take every word");
    assert.notEqual(say(twice, "a knife").action, "block");
    const built = penalties.addPenalty({ ...locked(), restraints: wearingAll("vocabulary") }, "keyholder", NOW, () => 0, MINUTE).state;
    assert.ok(types.WORD_POOL.includes(built.lostWords[0]));
    const landing = penalties.addPenalty(locked(), "keyholder", NOW, () => 0, MINUTE, ["vocabulary"]).state;
    assert.equal(landing.lostWords.length, 1, "the strike that puts it on counts");
});
await test("counting goes in order, and a mistake starts again", () => {
    const set = told("!count 3");
    assert.deepEqual([set.counting.to, set.counting.next, set.counting.by], [3, 1, "7"]);
    const quiet = { ...gagged({ layers: ["ball"] }), counting: set.counting };
    assert.deepEqual([say(quiet, "1", dm7).action, say(quiet, "1", dm7).content], ["pass", "1"]);
    assert.equal(say(quiet, "1").action, "gag", "only in their DM");
    const one = drills.counted(set, dm7, "1", NOW).state;
    assert.equal(one.counting.next, 2);
    assert.equal(drills.counted(one, dm7, "5", NOW).state.counting.next, 1);
    assert.equal(drills.counted(one, here, "hello", NOW), null);
    assert.equal(drills.counted(one, dm7, "!status", NOW), null);
    const done = drills.counted(drills.counted(one, dm7, "2", NOW).state, dm7, "3", NOW);
    assert.equal(done.state.counting, undefined);
    assert.match(done.summary, /3/);
    assert.equal(told("!count off", set).counting, undefined);
    assert.ok(run(types.emptyState(), "!count 3", collarBoss("7", {})).refused);
    assert.equal(drills.tickDrills(set, NOW + 25 * HOUR, () => 0).state.counting, undefined);
});
await test("owed lines shut every chat but your keyholders'", () => {
    const set = told("!lines 3 I will behave");
    assert.deepEqual([set.penance.line, set.penance.left, set.penance.by], ["I will behave", 3, "7"]);
    assert.match(say(set, "hi").reason, /lines/i);
    assert.equal(say(set, "hi", keyDm).action, "pass");
    let s = drills.writeLine(set, "I will behave", NOW).state;
    assert.equal(drills.writeLine(s, "i will behave!", NOW).state.penance.left, 3, "a wrong line starts again");
    for (let i = 0; i < 2; i++) s = drills.writeLine(s, "I will behave", NOW).state;
    assert.equal(s.penance, undefined);
    assert.equal(say(s, "hi").action, "pass");
    assert.equal(drills.tickDrills(set, NOW + 25 * HOUR, () => 0).state.penance, undefined);
});
// ---- V4.2: punishments ----
await test("their wheel draws one punishment", () => {
    const set = told("!wheel hood count lines");
    assert.deepEqual(set.wheel, ["hood", "count", "lines"]);
    assert.ok(told("!wheel", set, { rng: () => 0 }).timed.some(e => e.type === "restraint" && e.restraint === "hood"));
    assert.equal(told("!wheel", set, { rng: () => 0.5 }).counting.to, 20);
    assert.equal(told("!wheel", set, { rng: () => 0.99 }).penance.left, 10);
    const held = told("!wheel", { ...locked(), wheel: ["hood"] }, { rng: () => 0 });
    assert.ok(held.lock.effects.some(e => e.type === "restraint" && e.restraint === "hood"));
    assert.ok(run(types.emptyState(), "!wheel", everything).refused, "nothing on it");
    assert.equal(told("!wheel off", set).wheel, undefined);
});
await test("counting and lines can be punishments, and a missed call starts a count", () => {
    const struck = penalties.addPenalty(locked(), "keyholder", NOW, () => 0, MINUTE, ["lines"]).state;
    assert.equal(struck.penance.left, 10);
    const worn = penalties.addPenalty(owned({ lock: locked().lock }), "keyholder", NOW, () => 0, MINUTE, ["count"]).state;
    assert.equal(worn.counting.by, "7");
    const call = { kind: "attention", phrase: "yes", by: "7", channelId: "900", until: NOW };
    assert.deepEqual(Object.values(calls.missed(owned({ call }), NOW).state.counting).slice(0, 3), [20, 1, "7"]);
    for (const name of ["count", "lines", "letterban", "vocabulary", "nocamera"]) assert.ok(types.PUNISHMENTS.includes(name), name);
});
// ---- V4.2: allowances ----
await test("a daily allowance runs out, and your keyholders stay reachable", () => {
    const set = told("!allowance voice 30", told("!allowance screen 60", told("!allowance messages 2")));
    assert.deepEqual([set.allowance.messages, set.allowance.voiceMin, set.allowance.screenMin], [2, 30, 60]);
    const spent = budget.spend(budget.spend(set, { messages: 1 }, NOW), { messages: 1 }, NOW);
    assert.match(say(spent, "hi").reason, /messages/i);
    assert.equal(say(spent, "hi", keyDm).action, "pass");
    assert.equal(say(spent, "hi", here, NOW + 24 * HOUR).action, "pass", "a new day");
    assert.equal(say(set, "hi").counted, true, "ungagged messages count too");
    assert.equal(events.micHeld(budget.spend(set, { voiceMs: 29 * MINUTE }, NOW), NOW), false);
    assert.equal(events.micHeld(budget.spend(set, { voiceMs: 30 * MINUTE }, NOW), NOW), true);
    const watched = budget.spend(set, { screenMs: 60 * MINUTE }, NOW);
    assert.match(events.holdOn(watched, here, NOW, []).reason, /screen time/i);
    assert.equal(events.holdOn(watched, keyDm, NOW, []), null);
    assert.match(help.badgeText(spent, NOW), /Messages 2\/2.*Voice 0\/30m.*Screen 0\/60m/s);
    assert.equal(told("!allowance voice off", set).allowance.voiceMin, undefined);
    assert.equal(told("!allowance off", set).allowance, undefined);
    assert.equal(commands.parseCommand("!allowance 5").ok, false);
});
await test("a talk budget mutes you until the hour moves on", () => {
    const set = told("!talk 2", bare("talkbudget"));
    const used = budget.spend(set, { voiceMs: 2 * MINUTE }, NOW);
    assert.equal(events.micHeld(set, NOW), false);
    assert.equal(events.micHeld(used, NOW), true);
    assert.equal(events.micHeld(used, NOW + HOUR + 1), false);
    assert.equal(events.micHeld(budget.spend(bare("talkbudget"), { voiceMs: 5 * MINUTE }, NOW), NOW), true, "five minutes unless told");
    assert.match(help.badgeText(used, NOW), /Talk 0s left|Talk 0/);
});
// ---- V4.2: colour, draw and wrap-up ----
await test("only the holder colours the collar, and the colour leaves with it", () => {
    const set = run(owned(), "!colour purple", everything).state;
    assert.match(set.collarColour, /^#[0-9a-f]{6}$/);
    assert.equal(run(owned(), "!color #AA00ff", everything).state.collarColour, "#aa00ff");
    assert.ok(run(owned(), "!colour red", other).refused);
    assert.equal(run(set, "!colour off", everything).state.collarColour, undefined);
    assert.equal(run(set, "!collar off", everything).state.collarColour, undefined);
    assert.equal(commands.parseCommand("!colour url(x)").ok, false);
});
await test("the daily draw deals three cards each morning from their deck", () => {
    const deck = told("!draw on", told("!deck hood mitts cuffs corset"));
    const morning = new Date(2027, 0, 20, 6, 0).getTime();
    const on = { ...deck, draw: { until: morning + 7 * 24 * HOUR } };
    const dealt = drills.tickDrills(on, morning, () => 0);
    assert.equal(dealt.state.timed.length, 3);
    assert.equal(new Set(dealt.state.timed.map(e => e.restraint)).size, 3);
    assert.ok(dealt.state.timed.every(e => e.until === new Date(2027, 0, 21, 5, 0).getTime()));
    assert.match(dealt.notices[0], /Today/);
    assert.equal(drills.tickDrills(dealt.state, morning + HOUR, () => 0).state, dealt.state, "once a day");
    assert.equal(drills.tickDrills(on, new Date(2027, 0, 20, 4, 0).getTime(), () => 0).state.timed.length, 3, "the day before's");
    assert.equal(drills.tickDrills(on, morning + 8 * 24 * HOUR, () => 0).state.draw, undefined);
    assert.equal(told("!draw off", deck).draw, undefined);
    assert.equal(commands.parseCommand("!draw").ok, false);
});
await test("a lock ending leaves a summary", () => {
    const s = locked();
    const struck = penalties.addPenalty(s, "keyholder", s.lock.startedAt + MINUTE, () => 0, 5 * MINUTE).state;
    const text = drills.wrapUp(struck.lock, "timer", s.lock.startedAt + HOUR);
    for (const part of [/1h/, /1 strike/, /5m/, /timer/]) assert.match(text, part);
});
await test("release takes every V4.2 thing off", () => {
    const all = ["!letter o", "!words spoon", "!count 3", "!lines 3 ok", "!wheel hood", "!deck hood", "!draw on", "!allowance messages 5", "!talk 2", "!volume 20"]
        .reduce((s, line) => told(line, s), { ...locked(), restraints: wearingAll("spreader") });
    const out_ = lock.releaseEverything(all, NOW);
    for (const key of ["letter", "wordPool", "lostWords", "counting", "penance", "wheel", "deck", "draw", "allowance", "used", "talkMinutes", "muffleLevel"])
        assert.equal(out_[key], undefined, key);
});
await test("under a holder-only collar the new commands only ever add", () => {
    const set = steel({ letter: "o", wordPool: ["a"], wheel: ["hood"], deck: ["hood"], muffleLevel: 40, talkMinutes: 5, allowance: { messages: 10, until: NOW + HOUR }, counting: { to: 9, next: 2, by: "7", until: NOW + HOUR } });
    const guest = collarBoss("8", everything.perms);
    for (const line of ["!letter e", "!words b", "!wheel mitts", "!wheel off", "!deck mitts", "!volume 90", "!talk 30", "!allowance messages 500", "!allowance off", "!count 2", "!count off", "!colour red", "!draw off"])
        assert.ok(run(set, line, guest).refused, line);
    for (const line of ["!volume 20", "!talk 2", "!allowance messages 5", "!allowance voice 10", "!wheel", "!draw on", "!lines 3 ok"])
        assert.ok(!run(set, line, guest).refused, line);
});
// ---- V4.2: typing, search, camera and voice, in the running plugin ----
/** a fresh plugin wearing these, with Discord's stand-ins back to how they started */
const dressed = async (extra = {}) => {
    Object.assign(globalThis, { call: null, channel: undefined, messages: undefined, inputVolume: 100, muted: false, volume: 100, voiceMode: "VOICE_ACTIVITY", pttKeys: [], video: false, stubbornCamera: false, streaming: undefined, focused: true });
    globalThis.store.keyholders = keyholder({ restrain: true, rules: true, punish: true });
    state.setState({ ...types.emptyState(), ...extra });
    await freshReplies();
};
const strip = (...keys) => state.setState({ ...state.getState(), restraints: types.noRestraints() });
await test("hidden typing never leaves, quietly", async () => {
    const ask = (s, url = "/channels/100/typing") => network.guardRequest("post", { url }, { state: s, now: NOW, place: () => here, isMarked: () => false, process: () => ({ action: "pass" }) });
    assert.equal(ask(bare()).allow, true);
    assert.deepEqual([ask(bare("notyping")).allow, ask(bare("notyping")).silent], [false, true]);
    await dressed({ restraints: wearingAll("notyping") });
    const before = sent.length, said = globalThis.toasts.length;
    const answer = await globalThis.rest.post({ url: "/channels/100/typing" });
    assert.deepEqual([answer.ok, sent.length, globalThis.toasts.length], [true, before, said]);
});
await test("no searching hides it and swallows the shortcuts", async () => {
    await dressed({ restraints: wearingAll("nosearch") });
    assert.equal(globalThis.classes["vc-voicebox-nosearch"], true);
    const press = key => {
        let stopped = false;
        for (const listener of globalThis.keys) listener({ key, ctrlKey: true, preventDefault: () => { stopped = true; }, stopImmediatePropagation() {}, target: null });
        return stopped;
    };
    assert.deepEqual(["f", "p", "i", "c"].map(press), [true, true, true, false]);
    strip();
    assert.equal(press("f"), false);
});
await test("muffled ears turn calls down and give the volume back", async () => {
    await dressed();
    globalThis.volume = 90;
    state.setState({ ...state.getState(), restraints: wearingAll("muffled") });
    assert.equal(globalThis.volume, 30);
    state.setState({ ...state.getState(), muffleLevel: 15 });
    restraintsSync();
    assert.equal(globalThis.volume, 15);
    strip();
    assert.deepEqual([globalThis.volume, state.getState().volumeBefore], [90, undefined]);
});
await test("a push-to-talk lock needs your key, and gives the old mode back", async () => {
    await dressed();
    const put = () => engine.runCommand(commands.parseCommand("!restrain ptt on").command, collarBoss("7", { restrain: true }), here);
    assert.match(put().reply, /push-to-talk key/i);
    assert.equal(state.getState().restraints.ptt, false);
    globalThis.pttKeys = [1];
    put();
    assert.equal(globalThis.voiceMode, "PUSH_TO_TALK");
    strip();
    assert.deepEqual([globalThis.voiceMode, state.getState().voiceModeBefore], ["VOICE_ACTIVITY", undefined]);
});
await test("a volume that won't change is given up on, and a quieter one is left alone", async () => {
    await dressed();
    globalThis.volume = 10;
    state.setState({ ...state.getState(), restraints: wearingAll("muffled") });
    assert.deepEqual([globalThis.volume, state.getState().volumeBefore], [10, undefined]);
    let asked = 0;
    Object.defineProperty(globalThis, "volume", { configurable: true, get: () => 90, set: () => { asked++; } });
    for (let i = 0; i < 8; i++) restraintsSync();
    assert.equal(asked, 3);
    Object.defineProperty(globalThis, "volume", { configurable: true, writable: true, value: 100 });
    strip();
});
await test("a number counted from your phone is left as it is", () => {
    const counting = { to: 5, next: 3, by: "7", until: NOW + HOUR };
    const quiet = { ...gagged({ layers: ["ball"] }), counting };
    assert.equal(phone.phoneVerdict(quiet, { place: dm7, content: "3", now: NOW }, config).action, "keep");
    assert.notEqual(phone.phoneVerdict(quiet, { place: dm7, content: "hello", now: NOW }, config).action, "keep");
});
await test("no camera switches it off, or takes you out of the call", async () => {
    await dressed({ restraints: wearingAll("nocamera") });
    Object.assign(globalThis, { call: "555", video: true });
    restraintsSync();
    assert.deepEqual([globalThis.video, globalThis.call], [false, "555"]);
    Object.assign(globalThis, { video: true, stubbornCamera: true });
    for (let i = 0; i < 4; i++) restraintsSync();
    assert.equal(globalThis.call, null);
    strip();
});
await test("time in calls and on screen is counted against budgets", async () => {
    await dressed({ restraints: wearingAll("talkbudget"), talkMinutes: 1, allowance: { screenMin: 5, until: Date.now() + HOUR } });
    globalThis.call = "555";
    // one moment for all of it, so a millisecond ticking over between two looks can't change the sums
    const at = Date.now();
    engine.meter(MINUTE, at);
    const s = state.getState();
    // a few milliseconds of real time may be counted on top, as the clock keeps running while the plugin looks
    const near = (value, wanted) => Math.abs(value - wanted) < 50;
    assert.ok(near(s.used.voiceMs, MINUTE) && near(s.used.screenMs, MINUTE), JSON.stringify(s.used));
    assert.equal(events.micHeld(s, at), true);
    Object.assign(globalThis, { muted: true, focused: false });
    engine.meter(MINUTE, at);
    assert.ok(near(state.getState().used.voiceMs, MINUTE) && near(state.getState().used.screenMs, MINUTE), "muted and away cost nothing");
    state.setState(types.emptyState());
    globalThis.call = null;
});
// ---- V4.2: counting, bells and colour, in the running plugin ----
/** the starting pitch of each sound played since the last look */
const heard = () => globalThis.tones.splice(0);
await test("numbers typed in their DM move the count along", async () => {
    await dressed({ counting: { to: 2, next: 1, by: "7", until: Date.now() + HOUR } });
    incoming("1", "1", { channel_id: "900", mentions: [] });
    await wait();
    assert.equal(state.getState().counting.next, 2);
    incoming("oops", "1", { channel_id: "900", mentions: [] });
    await wait();
    assert.equal(state.getState().counting.next, 1);
    for (const n of ["1", "2"]) incoming(n, "1", { channel_id: "900", mentions: [] });
    await wait();
    assert.equal(state.getState().counting, undefined);
});
await test("the collar bell rings as you send, and your holder's bell as they reach you", async () => {
    await dressed({ restraints: wearingAll("bell"), collar: "7", collarUntil: Date.now() + HOUR });
    globalThis.store.soundEffects = true;
    heard();
    incoming("hello", "1", { channel_id: "100", mentions: [] });
    await wait();
    assert.ok(heard().includes(1500), "the collar bell");
    incoming("come", "7", { channel_id: "900", mentions: [] });
    await wait();
    assert.ok(heard().includes(880), "their bell");
    globalThis.store.summonBell = false;
    incoming("come", "7", { channel_id: "900", mentions: [] });
    await wait();
    assert.ok(!heard().includes(880));
    Object.assign(globalThis.store, { soundEffects: false, summonBell: true });
    state.setState(types.emptyState());
});
await test("a collar's colour tints your screen until it comes off", async () => {
    await dressed({ collar: "7", collarUntil: Date.now() + HOUR });
    const shown = () => globalThis.styles.map(e => e.textContent).join("\n");
    state.setState({ ...state.getState(), collarColour: "#9b59ff" });
    assert.match(shown(), /155 89 255/);
    state.setState({ ...state.getState(), ...types.noCollar() });
    assert.doesNotMatch(shown(), /155 89 255/);
});
await test("a lock that ends tells you what it came to", async () => {
    await dressed();
    state.setState(liveFull());
    globalThis.toasts.length = 0;
    engine.runCommand(commands.parseCommand("!unlock").command, collarBoss("7", { release: true }), here);
    await wait();
    assert.ok(state.getState().log.events.some(e => /Your lock ended \(keyholder\)/.test(e.text)));
    state.setState(types.emptyState());
});
// ---- V4.2: a collar drawn on your own avatar ----
await test("the collar is drawn as leather or steel, in the holder's colour", () => {
    const draw = (extra = {}) => collarArt.collarImage(owned(extra));
    const read = image => decodeURIComponent(image.split(",")[1]);
    assert.equal(collarArt.collarImage(types.emptyState()), null);
    assert.match(draw(), /^data:image\/svg\+xml,/);
    assert.notEqual(draw(), draw({ collarLevel: "steel" }));
    assert.ok(read(draw({ collarColour: "#9b59ff" })).includes("#9b59ff"));
    assert.ok(read(draw({ collarLevel: "steel", collarColour: "#9b59ff" })).includes("#9b59ff"));
    assert.equal(draw(), draw(), "the same collar is the same picture");
    assert.ok(!read(draw({ collarColour: "\"/><script>" })).includes("script"), "only real colours are drawn");
});
await test("your avatar wears it wherever Discord draws decorations, and nobody else's does", async () => {
    await dressed({ collar: "7", collarUntil: Date.now() + HOUR });
    const mine = plugin.useCollarDecoration({ id: "1" });
    assert.equal(plugin.collarDecorationUrl({ avatarDecoration: mine }), mine.asset);
    assert.equal(plugin.useCollarDecoration({ id: "2" }), null);
    assert.equal(plugin.collarDecorationUrl({ avatarDecoration: { asset: "a", skuId: "1" } }), undefined);
    assert.equal(plugin.useCollarSrc({ user: { id: "1" } }), mine.asset);
    assert.equal(plugin.useCollarSrc({ src: "https://cdn.discordapp.com/avatars/1/abc.webp" }), mine.asset);
    assert.equal(plugin.useCollarSrc({ user: { id: "2" }, src: "https://cdn.discordapp.com/avatars/2/abc.webp" }), undefined);
    state.setState(types.emptyState());
    assert.deepEqual([plugin.useCollarDecoration({ id: "1" }), plugin.useCollarSrc({ user: { id: "1" } })], [null, undefined]);
    // six places draw the collar, and one asks how loud a sound may be
    assert.equal(plugin.patches.length, 7);
});
// ---- V4.3: the holder's collar controls ----
const mine = (extra = {}) => ({ ...owned(extra), collarStart: NOW });
const hold = (line, s = mine(), place = here, extra = {}) =>
    run(s, line, everything, { place, ...extra });
await test("only the holder dresses and controls the collar", () => {
    const set = ["!nametag Bunny", "!style velvet", "!tone chime", "!tone rattle on", "!collar tight 2", "!present on", "!mode formal", "!reward 2h 15m good toy"]
        .reduce((s, line) => hold(line, s).state, mine());
    assert.deepEqual([set.collarName, set.collarStyle, set.bellTone, set.rattle, set.collarTight, set.presentation, set.collarMode],
        ["Bunny", "velvet", "chime", true, 2, true, "formal"]);
    assert.deepEqual([set.obedience.goalMs, set.obedience.offMs, set.obedience.text, set.obedience.doneMs], [2 * HOUR, 15 * MINUTE, "good toy", 0]);
    for (const line of ["!nametag x", "!style chain", "!tone deep", "!collar tight 1", "!present on", "!mode play", "!renew 1d", "!reward 1h", "!heel 5m"])
        assert.ok(run(mine(), line, other, { place: dm7 }).refused, line);
    const cleared = ["!nametag off", "!style off", "!tone rattle off", "!collar tight off", "!present off", "!mode off", "!reward off"]
        .reduce((s, line) => hold(line, s).state, set);
    assert.deepEqual([cleared.collar, cleared.collarName, cleared.collarStyle, cleared.rattle, cleared.collarTight, cleared.collarMode, cleared.obedience],
        ["7", undefined, undefined, false, undefined, undefined, undefined]);
    const gone = hold("!collar off", set).state;
    for (const key of ["collarName", "collarStyle", "bellTone", "rattle", "collarTight", "presentation", "collarMode", "obedience", "collarStart"])
        assert.equal(gone[key], undefined, key);
    for (const line of ["!style plaid", "!mode loud", "!nametag <@5>", "!reward 2h !permit all", "!heel", "!extend"])
        assert.equal(commands.parseCommand(line).ok, false, line);
});
await test("tightening and modes hold you to more", () => {
    assert.equal(events.chokerLevel(mine({ collarTight: 3 }), NOW), 3);
    const worn = mode => events.effectiveRestraints(mine({ collarMode: mode }), NOW);
    assert.ok(worn("quiet").meek && worn("quiet").nopings && worn("quiet").cooldown);
    assert.ok(worn("play").bell && worn("play").petspeak);
    assert.deepEqual(events.effectiveRules(mine({ collarMode: "formal" }), noRules, NOW).protocol, ["thirdperson", "please"]);
    assert.equal(events.effectiveRestraints({ ...mine({ collarMode: "play" }), collar: undefined }, NOW).bell, false);
    const loosened = hold("!collar tight 1", mine({ collarTight: 3 })).state;
    assert.equal(loosened.collarTight, 1);
});
await test("heel pins you to their DM, from their DM", () => {
    assert.ok(hold("!heel 10m", mine(), here).refused);
    const result = hold("!heel 3h", mine(), dm7);
    assert.deepEqual(result.tug, { channelId: "900", guildId: undefined });
    const pinned = events.pinnedTo(result.state, NOW);
    assert.deepEqual([pinned.pin, pinned.channelId, pinned.until], ["kennel", "900", NOW + HOUR]);
});
await test("presentation holds every chat but theirs until you've been", () => {
    const due = mine({ presentation: true, presentDue: true });
    assert.match(events.holdOn(due, here, NOW, []).reason, /Present/i);
    assert.equal(events.holdOn(due, dm7, NOW, []), null);
    assert.equal(events.holdOn({ ...due, presentDue: false }, here, NOW, []), null);
});
await test("a collar extends no further than your limit, counted from when it went on", () => {
    const s = mine({ collarUntil: NOW + HOUR });
    assert.equal(hold("!extend 2h", s).state.collarUntil, NOW + 3 * HOUR);
    assert.equal(hold("!extend 30d", s).state.collarUntil, NOW + 7 * 24 * HOUR, "your limit, from when it went on");
    assert.ok(hold("!extend 1h", mine({ collarUntil: NOW + 7 * 24 * HOUR })).refused);
    const shorter = { config: { ...cmdConfig, collarMaxMs: 2 * 24 * HOUR } };
    assert.equal(hold("!extend 30d", s, here, shorter).state.collarUntil, NOW + 2 * 24 * HOUR);
    // one from before this was kept counts as having gone on as early as it could have
    const older = lock.tickState(owned(), NOW, 0);
    assert.equal(older.collarStart, older.collarUntil - types.HARD_MAX_MS);
    assert.ok(hold("!extend 1d", older).refused);
});
await test("a collar can be put on for a shorter time, so there is room to extend it", () => {
    const worn = ruled => run(types.emptyState(), ruled, theirs).state;
    assert.equal(worn("!collar 1h").collarUntil, NOW + HOUR);
    assert.equal(worn("!collar steel 30d").collarUntil, NOW + 7 * 24 * HOUR);
    const again = run(worn("!collar 1h"), "!collar 2h", theirs);
    assert.ok(again.refused && again.state.collar, "a time never takes it off");
});
await test("a holder's tools still need the permission behind them", () => {
    const only = (...names) => collarBoss("7", { ...Object.fromEntries(types.PERMISSION_NAMES.map(n => [n, false])), ...Object.fromEntries(names.map(n => [n, true])) });
    // an hour left, so there is room to extend
    const worn = mine({ lock: locked().lock, collarUntil: NOW + HOUR });
    const may =(line, ...names) => !run(worn, line, only(...names), { place: dm7 }).refused;
    for (const [line, ...needed] of [["!heel 5m", "punish"], ["!attention 5m", "punish"], ["!collar tight 2", "restrain"], ["!mode quiet", "restrain"],
        ["!mode formal", "restrain", "rules"], ["!present on", "restrain"], ["!extend 1h", "restrain"], ["!greeting hi there", "restrain"],
        ["!program Good toy.", "restrain"], ["!reward 1h 15m", "adjust"], ["!reward 1h good toy", "restrain"]]) {
        assert.ok(may(line, ...needed), line);
        for (const missing of needed) assert.ok(!may(line, ...types.PERMISSION_NAMES.filter(n => n !== missing)), `${line} without ${missing}`);
    }
    // letting go needs nothing
    for (const line of ["!collar tight off", "!mode off", "!present off", "!reward off", "!greeting off", "!program off", "!nametag off", "!collar off"])
        assert.ok(may(line), line);
});
await test("the ring takes time off only while its holder may, and never under two keys", () => {
    const ringed = hold("!reward 1h 15m", mine({ lock: locked().lock })).state;
    const left = ringed.lock.remainingMs;
    assert.equal(drills.tickObedience(ringed, HOUR, NOW).state.lock.remainingMs, left, "no say, no time off");
    assert.equal(drills.tickObedience({ ...ringed, lock: { ...ringed.lock, twoKeys: true } }, HOUR, NOW, true).state.lock.remainingMs, left);
    assert.equal(drills.tickObedience(ringed, HOUR, NOW, true).state.lock.remainingMs, left - 15 * MINUTE);
    assert.equal(hold("!reward 10m 5h", mine()).state.obedience.offMs, 10 * MINUTE, "no more off than it took to earn");
});
await test("the obedience ring fills without strikes and pays out without unlocking", () => {
    const ringed = hold("!reward 1h 15m good toy", mine({ lock: locked().lock })).state;
    const part = drills.tickObedience(ringed, 40 * MINUTE, NOW, true);
    assert.equal(part.state.obedience.doneMs, 40 * MINUTE);
    assert.equal(part.notice, undefined);
    const struck = penalties.addPenalty(part.state, "keyholder", NOW, () => 0, MINUTE).state;
    assert.equal(struck.obedience.doneMs, 0);
    const full = drills.tickObedience(part.state, 20 * MINUTE, NOW, true);
    assert.equal(full.state.lock.remainingMs, part.state.lock.remainingMs - 15 * MINUTE);
    assert.equal(full.state.obedience.doneMs, 0);
    assert.match(full.notice, /good toy/);
    const short = { ...part.state, lock: { ...part.state.lock, remainingMs: MINUTE } };
    assert.equal(drills.tickObedience(short, 20 * MINUTE, NOW, true).state.lock.remainingMs, 1000);
});
await test("a zap needs the punish permission, and others under a steel collar may still send it", () => {
    assert.deepEqual(hold("!zap").zap, true);
    assert.equal(run(steel(), "!zap", other).zap, true);
    assert.ok(run(types.emptyState(), "!zap", collarBoss("7", {})).refused);
    assert.match(run(steel(), "!style chain", other).reply, /Only <@7>/);
});
// ---- V4.3: what the drawing shows ----
const picture = (s, view = {}) => {
    const image = collarArt.collarImage(s, { now: NOW, ...view });
    return image && decodeURIComponent(image.split(",")[1]);
};
const has = (svg, part) => new RegExp(`data-part="${part}"`).test(svg ?? "");
await test("the tag shows the engraving, else your pet name, else their initial", () => {
    assert.match(picture(owned({ collarName: "Bunny", petName: "Toy" }), { initial: "K" }), />Bunny</);
    assert.match(picture(owned({ petName: "Toy" }), { initial: "K" }), />Toy</);
    assert.match(picture(owned(), { initial: "K" }), />K</);
    assert.ok(!picture(owned({ collarName: "<script>" })).includes("<script>"));
});
await test("their charm hangs on it, as a picture or their initial", () => {
    const face = "data:image/png;base64,AAAA";
    assert.ok(picture(owned(), { initial: "K", charm: face }).includes(face));
    assert.ok(has(picture(owned(), { initial: "K" }), "charm"));
    assert.ok(!picture(owned(), { charm: "https://example.test/x.png" }).includes("example.test"), "only embedded pictures");
});
await test("each style looks different", () => {
    const looks = [undefined, ...types.COLLAR_STYLES].map(collarStyle => picture(owned({ collarStyle })));
    assert.equal(new Set(looks).size, looks.length);
    for (const style of types.COLLAR_STYLES) assert.ok(has(picture(owned({ collarStyle: style })), style), style);
    assert.notEqual(picture(owned({ collarTight: 3 })), picture(owned()));
});
await test("it shows what is happening to you", () => {
    const leashed = owned({ timed: [{ type: "pin", pin: "leash", channelId: "1", until: NOW + HOUR }] });
    assert.ok(has(picture(leashed), "leash") && !has(picture(owned()), "leash"));
    for (const [part, key] of [["blindfold", "blindfold"], ["earmuffs", "earmuffs"], ["bell", "bell"]]) {
        assert.ok(has(picture(owned({ restraints: wearingAll(key) })), part), part);
        assert.ok(!has(picture(owned()), part), part);
    }
    assert.ok(has(picture(owned({ soft: gagged({ layers: ["ball"] }).soft })), "gag"));
    assert.ok(has(picture(owned({ lock: locked().lock })), "padlock") && has(picture(owned({ lock: locked().lock })), "gag"));
    assert.ok(has(picture(owned({ lock: { ...locked().lock, strikes: 4 } })), "glow") && !has(picture(owned({ lock: locked().lock })), "glow"));
    assert.ok(has(picture(owned({ obedience: { goalMs: HOUR, doneMs: 30 * MINUTE, by: "7" } })), "ring"));
});
await test("gear is drawn without a collar too, and nothing at all draws nothing", () => {
    const blind = { ...types.emptyState(), restraints: wearingAll("blindfold") };
    assert.ok(has(picture(blind), "blindfold"));
    assert.equal(collarArt.collarImage(types.emptyState(), { now: NOW }), null);
});
await test("the bell swings and the tag glints, unless movement is off", () => {
    const s = owned({ restraints: wearingAll("bell"), collarName: "Bunny" });
    assert.match(picture(s, { motion: true }), /<animate/);
    assert.doesNotMatch(picture(s, { motion: false }), /<animate/);
});
// ---- V4.3: in the running plugin ----
await test("a holder's plugin learns the collar they hold, and forgets it", async () => {
    await dressed();
    globalThis.store.wearers = { 5: Date.now() };
    const until = Math.round((Date.now() + HOUR) / 1000);
    const card = look => `**Collar** held by <@1> (${look}) · off <t:${until}:R>`;
    incoming(`Collar coloured.\n${card("steel, spiked, #9b59ff, tight 2")}`, "5");
    await wait();
    assert.deepEqual(globalThis.store.heldCollars[5], { level: "steel", style: "spiked", colour: "#9b59ff", tight: 2, until: until * 1000 });
    assert.ok(plugin.useCollarDecoration({ id: "5" }));
    incoming(card("leather"), "6");
    await wait();
    assert.equal(globalThis.store.heldCollars[6], undefined, "not somebody you hold a key for");
    for (const over of ["Collar off.", "[Voicebox] I used my safeword.", "**Not gagged** here\n**Safeword** on", card("leather").replace("<@1>", "<@2>")]) {
        incoming(card("leather"), "5");
        incoming(over, "5");
        await wait();
        assert.equal(globalThis.store.heldCollars[5], undefined, over);
    }
    assert.equal(plugin.useCollarDecoration({ id: "5" }), null);
});
await test("a zap shakes the screen, but not twice in a breath", async () => {
    await dressed();
    globalThis.store.soundEffects = true;
    heard();
    const zap = () => engine.runCommand(commands.parseCommand("!zap").command, collarBoss("7", { punish: true }), here);
    zap();
    assert.equal(globalThis.classes["vc-voicebox-jolt"], true);
    zap();
    assert.equal(heard().filter(pitch => pitch === 70).length, 1);
    globalThis.store.soundEffects = false;
});
await test("their chosen bell tone is the one that rings", async () => {
    await dressed({ restraints: wearingAll("bell"), collar: "7", collarUntil: Date.now() + HOUR, bellTone: "chime" });
    globalThis.store.soundEffects = true;
    heard();
    incoming("hello", "1", { channel_id: "100", mentions: [] });
    await wait();
    assert.ok(heard().includes(1050));
    globalThis.store.soundEffects = false;
});
await test("presentation starts with Discord, takes you there and ends when you write", async () => {
    await permitting();
    globalThis.store.keyholders = keyholder();
    state.setState({ ...types.emptyState(), collar: "7", collarUntil: Date.now() + HOUR, presentation: true });
    globalThis.nav.length = 0;
    await freshReplies();
    assert.equal(state.getState().presentDue, true);
    assert.ok(globalThis.nav.some(path => path.startsWith("/channels/@me/900")));
    incoming("here I am", "1", { channel_id: "900", mentions: [] });
    await wait();
    assert.equal(state.getState().presentDue, false);
    state.setState(types.emptyState());
});
// ---- V5 batch A: gags and speech ----
await test("hum, echo and a gag built from their letter rules", () => {
    const hummed = g("please let me go now", ["hum"], { intensity: 5 });
    assert.ok(!/please|let|now/.test(hummed) && /m/.test(hummed), hummed);
    assert.equal(hummed.split(" ").length, 5);
    const echoed = g("help me please", ["echo"], { intensity: 5 });
    assert.match(echoed, /please\.\. plea\.\. pl\.\.$/);
    const set = told("!gagrule r=w l=w");
    assert.deepEqual(set.gagRules, [["r", "w"], ["l", "w"]]);
    assert.equal(g("really", ["built"], { letterRules: set.gagRules }), "weawwy");
    assert.notEqual(g("really", ["built"]), "really", "with no rules it still gags");
    for (const bad of ["!gagrule a=!permit", "!gagrule abcd=x", "!gagrule a=x y"]) assert.equal(commands.parseCommand(bad).ok, false, bad);
    assert.equal(told("!gagrule off", set).gagRules, undefined);
});
await test("kept words stay readable through any gag", () => {
    const out_ = g("yes Mistress right now", ["ball"], { intensity: 10, strict: true, keep: ["mistress"] });
    assert.ok(out_.includes("Mistress") && !out_.includes("right"), out_);
    assert.deepEqual(told("!keep Mommy Sir").keep, ["mommy", "sir"]);
    assert.ok(run(types.emptyState(), "!keep x", collarBoss("7", { adjust: false })).refused, "loosening needs adjust");
});
await test("a strike muffle gags harder with every strike", () => {
    const s = { ...locked({ gag: { layers: ["muffled"], intensity: 2 } }), restraints: wearingAll("strikemuffle") };
    s.lock = { ...s.lock, strikes: 3 };
    assert.equal(events.wornGag(s, s.lock.gag, true, NOW).intensity, 5);
    assert.equal(events.wornGag({ ...s, restraints: types.noRestraints() }, s.lock.gag, true, NOW).intensity, 2);
});
await test("emoji, sign-off and titles are all asked of you", () => {
    const s = ["!emoji 🐾", "!signoff m"].reduce((st, line) => told(line, st), { ...gagged({ layers: ["ball"] }) });
    assert.match(say(s, "hello").reason, /🐾/);
    assert.match(say(s, "🐾 hello there").reason, /"m"/);
    assert.equal(say(s, "🐾 for you ma'am").action, "gag");
    assert.equal(told("!emoji off", s).keyRules.emoji, undefined);
    const own = told("!mytitle Sir");
    assert.deepEqual(own.myTitles, { 7: "Sir" });
    const inTheirDm = { ...own, soft: gagged({ layers: ["ball"], scope: { kind: "everywhere" } }).soft };
    assert.match(say(inTheirDm, "hello", dm7).reason, /"Sir"/);
    assert.equal(say(inTheirDm, "hello").action, "gag", "elsewhere nothing changes");
});
await test("a title of the day is drawn from their list each morning", () => {
    const set = told("!titles Sir, Master, Ma'am");
    assert.deepEqual(set.titlePool, ["Sir", "Master", "Ma'am"]);
    const morning = new Date(2027, 0, 20, 6).getTime();
    const dealt = drills.tickDrills(set, morning, () => 0.5).state;
    assert.equal(dealt.dayTitle.title, "Master");
    assert.equal(drills.tickDrills(dealt, morning + HOUR, () => 0).state.dayTitle.title, "Master");
    assert.equal(drills.tickDrills(dealt, morning + 24 * HOUR, () => 0).state.dayTitle.title, "Sir");
    assert.equal(events.effectiveRules(dealt, noRules, morning).title, "Master");
});
await test("speech packs swap words, and come off", () => {
    const set = told("!pack puppy");
    assert.equal(set.pack, "puppy");
    const out_ = say({ ...set, soft: gagged({ layers: [], intensity: 1 }).soft }, "yes hello friend").content;
    assert.match(out_, /woof/i);
    assert.equal(told("!pack off", set).pack, undefined);
    assert.equal(commands.parseCommand("!pack dragon").ok, false);
});
await test("no edits while locked or collared", () => {
    const edit = (s, extra = {}) => outgoing.processOutgoing(s, { place: here, content: "new", previousContent: "old", isEdit: true, now: NOW }, { ...config, noEdits: true, ...extra });
    assert.equal(edit(locked()).action, "block");
    assert.equal(edit(owned()).action, "block");
    assert.notEqual(edit(types.emptyState()).action, "block");
    assert.notEqual(edit(locked(), { noEdits: false }).action, "block");
    assert.notEqual(edit(locked(), { excluded: ["100"] }).action, "block");
});
// ---- V5 batch A: typing in the running plugin ----
const fire = (type, event) => (globalThis.listeners[type] ?? []).forEach(listener => listener(event));
const box = text => ({ textContent: text, closest: () => ({ textContent: text }) });
await test("no retyping, unless you clear it all", async () => {
    await dressed({ restraints: wearingAll("noretype") });
    const erase = selected => {
        globalThis.selection = selected;
        let stopped = false;
        fire("beforeinput", { inputType: "deleteContentBackward", target: box("hello there"), preventDefault: () => { stopped = true; }, stopImmediatePropagation() {} });
        return stopped;
    };
    assert.deepEqual([erase(""), erase("there"), erase("hello there")], [true, true, false]);
    strip();
    assert.equal(erase(""), false);
});
await test("your gag shows what it will say as you type", async () => {
    await dressed({ soft: gagged({ layers: ["muffled"] }).soft });
    const shown = () => globalThis.elements.find(e => e.className?.includes("banner-preview"))?.textContent ?? "";
    fire("keyup", { target: box("hello") });
    await new Promise(r => setTimeout(r, 220));
    assert.match(shown(), /m/);
    assert.ok(!shown().includes("hello"), shown());
    globalThis.store.livePreview = false;
    fire("keyup", { target: box("hello again") });
    await new Promise(r => setTimeout(r, 220));
    assert.equal(shown(), "");
    globalThis.store.livePreview = true;
    state.setState(types.emptyState());
});
await test("think first holds a message, which can be pulled back at the cost of a strike", async () => {
    await dressed();
    thinking.delayMs = 40;
    state.setState({ ...liveFull(), restraints: wearingAll("thinkfirst") });
    const before = sent.length;
    assert.equal((await type("let me think")).result?.cancel, true);
    assert.equal(sent.length, before);
    await new Promise(r => setTimeout(r, 90));
    assert.equal(sent.length, before + 1);
    assert.ok(!sent.at(-1).body.content.includes("think"), "it went out gagged");
    await type("never mind");
    const strikes = state.getState().lock.strikes;
    globalThis.elements.find(e => e.className?.includes("vc-voicebox-held")).onclick();
    await new Promise(r => setTimeout(r, 90));
    assert.deepEqual([sent.length, state.getState().lock.strikes], [before + 1, strikes + 1]);
    assert.equal((await type("!status")).result?.cancel, undefined, "commands never wait");
    thinking.delayMs = 30_000;
    state.setState(types.emptyState());
});
// ---- V5: gaps the security review found ----
await test("under a holder-only collar, the others can't reshape your gag or the title it asks for", () => {
    const anything = collarBoss("8", Object.fromEntries(Object.keys(types.DEFAULT_PERMISSIONS).map(key => [key, true])));
    for (const line of ["!gagrule q=q", "!titles Pal", "!mytitle Pal", "!pack puppy"]) {
        const result = run(steel(), line, anything);
        assert.ok(result.refused, line);
        assert.match(result.reply, /Only <@7>/, line);
    }
});
await test("changing the rules of a gag you're locked in counts as an adjustment", () => {
    const built = locked({ gag: { layers: ["built"], intensity: 5 } });
    assert.ok(run(built, "!gagrule q=q", collarBoss("7", { gag: true, adjust: false })).refused);
    assert.deepEqual(run(built, "!gagrule q=q", collarBoss("7", { gag: true, adjust: true })).state.gagRules, [["q", "q"]]);
});
await test("a keyholder who renames themselves frees no words", async () => {
    await dressed({ soft: gagged({ layers: ["ball"], intensity: 10, scope: { kind: "everywhere" } }).soft });
    globalThis.users = { 7: { username: "boss", globalName: "Warden" } };
    const first = (await type("Warden")).msg.content;
    assert.equal(first, "Warden");
    globalThis.users = { 7: { username: "boss", globalName: "release" } };
    assert.notEqual((await type("release")).msg.content, "release");
    assert.equal((await type("Warden")).msg.content, "Warden", "the name you knew them by stays");
    globalThis.users = undefined;
    state.setState(types.emptyState());
});
// ---- V5 batch B: screen, sound and voice ----
const covering = name => globalThis.classes[`vc-voicebox-${name}`];
await test("a muzzled mic is turned down, and given back", async () => {
    await dressed({ restraints: wearingAll("muzzledmic") });
    assert.equal(globalThis.inputVolume, 10);
    strip();
    assert.equal(globalThis.inputVolume, 100);
    assert.equal(state.getState().inputBefore, undefined);
});
await test("their chime sounds when your holder joins your call", async () => {
    await dressed({ collar: "7", collarUntil: Date.now() + HOUR });
    globalThis.store.soundEffects = true;
    globalThis.call = "500";
    const arrive = (userId, channelId, oldChannelId) => plugin.flux.VOICE_STATE_UPDATES({ voiceStates: [{ userId, channelId, oldChannelId }] });
    const rang = () => heard().includes(660);
    heard();
    arrive("8", "500"); assert.equal(rang(), false, "only the holder");
    arrive("7", "501"); assert.equal(rang(), false, "only your call");
    arrive("7", "500", "500"); assert.equal(rang(), false, "already there");
    arrive("7", "500"); assert.equal(rang(), true);
    globalThis.store.holderChime = false;
    arrive("7", "500"); assert.equal(rang(), false);
    Object.assign(globalThis.store, { holderChime: true, soundEffects: false });
    state.setState(types.emptyState());
});
await test("a soundboard voice is muted and answers only with the sounds they allow", () => {
    const listed = told("!sounds Yes Sir, No", bare("soundonly"));
    assert.deepEqual(listed.sounds, ["yes sir", "no"]);
    assert.ok(events.micHeld(bare("soundonly"), NOW));
    const play = (s, name) => network.guardRequest("post", { url: "/channels/100/send-soundboard-sound", body: { sound_id: "5" } },
        { state: s, now: NOW, place: () => here, isMarked: () => false, soundName: () => name, process: () => ({ action: "pass" }) }).allow;
    assert.deepEqual([play(listed, "Yes Sir"), play(listed, "Airhorn"), play(listed, undefined)], [true, false, false]);
    assert.equal(play(bare("soundonly"), "Airhorn"), true, "with no list any sound will do");
    assert.equal(play({ ...listed, restraints: types.noRestraints() }, "Airhorn"), true);
    const other = collarBoss("8", { rules: true });
    assert.ok(!run(steel(), "!sounds No", other).refused, "naming them only adds");
    for (const line of ["!sounds Airhorn", "!sounds off"]) assert.ok(run({ ...steel(), sounds: ["no"] }, line, other).refused, line);
});
await test("screen restraints put their cover on, and keyholders stay in sight", async () => {
    const names = ["faceless", "narrow", "covered", "peephole", "noreactions", "spotlight"];
    await dressed({ restraints: wearingAll(...names), collar: "7", collarUntil: Date.now() + HOUR });
    assert.deepEqual(names.map(covering), names.map(() => true));
    const css = extraCss();
    assert.match(css, /vc-voicebox-faceless \[data-author-id="7"\]/);
    assert.match(css, /vc-voicebox-narrow [^{]*\$="___900"\]/);
    assert.match(css, /vc-voicebox-spotlight \[data-list-item-id\$="___900"\]/);
    strip();
    assert.deepEqual(names.map(covering), names.map(() => false));
    state.setState(types.emptyState());
});
await test("covered pictures show only for as long as they allow", async () => {
    const shown = told("!show 5m", bare("covered"));
    assert.equal(shown.shownUntil, NOW + 5 * MINUTE);
    assert.ok(run(steel(), "!show 5m", collarBoss("8", { restrain: true })).refused);
    await dressed({ restraints: wearingAll("covered"), shownUntil: Date.now() + HOUR });
    assert.equal(covering("covered"), false);
    state.setState({ ...state.getState(), shownUntil: Date.now() - 1 });
    assert.equal(covering("covered"), true);
    state.setState(types.emptyState());
});
await test("names are swapped around, but not your keyholders'", async () => {
    await dressed({});
    globalThis.users = { 7: { username: "boss" }, 8: { username: "ann" }, 9: { username: 'b"o\\b' } };
    globalThis.messages = ["7", "8", "9", "8", "1"].map(author => ({ author: { id: author } }));
    state.setState({ ...types.emptyState(), restraints: wearingAll("nameshuffle") });
    const css = extraCss();
    assert.match(css, /data-author-id="8"\][^{]*::after \{ content: "b\\"o\\\\b"/);
    assert.match(css, /data-author-id="9"\][^{]*::after \{ content: "ann"/);
    assert.ok(!/data-author-id="(7|1)"/.test(css), css);
    globalThis.users = undefined;
    state.setState(types.emptyState());
});
await test("held at the bottom, and shortcuts do nothing in gloves", async () => {
    await dressed({ restraints: wearingAll("heldbottom", "gloves") });
    const scroller = { scrollTop: 0, scrollHeight: 1000, clientHeight: 400, closest: () => ({}) };
    fire("scroll", { target: scroller });
    assert.equal(scroller.scrollTop, 600);
    const press = key => {
        let stopped = false;
        globalThis.keys.forEach(listener => listener({ target: null, preventDefault: () => { stopped = true; }, stopImmediatePropagation() {}, ...key }));
        return stopped;
    };
    assert.deepEqual([press({ ctrlKey: true, key: "k" }), press({ altKey: true, key: "ArrowDown" })], [true, true]);
    for (const fine of [{ ctrlKey: true, key: "c" }, { ctrlKey: true, key: "a" }, { key: "k" }, { ctrlKey: true, altKey: true, key: "€" }, { ctrlKey: true, key: "ArrowLeft" }])
        assert.equal(press(fine), false, JSON.stringify(fine));
    strip();
    scroller.scrollTop = 0;
    fire("scroll", { target: scroller });
    assert.deepEqual([scroller.scrollTop, press({ ctrlKey: true, key: "k" })], [0, false]);
});
await test("slow walk blanks each chat you arrive in", async () => {
    await dressed({ restraints: wearingAll("slowwalk") });
    assert.ok(!covering("walking"));
    globalThis.channel = "200";
    restraintsSync();
    assert.equal(covering("walking"), true);
    globalThis.channel = undefined;
    state.setState(types.emptyState());
});
await test("in a quiet world only your keyholders ring", async () => {
    await dressed({ restraints: wearingAll("quietworld") });
    const hear = (type, extra) => globalThis.interceptors.forEach(intercept => intercept({ type, ...extra }));
    const said = from => hear("MESSAGE_CREATE", { message: { author: { id: from }, channel_id: "100" } });
    said("8");
    assert.deepEqual([plugin.soundGate("message1"), plugin.soundGate("mute")], [0, 1]);
    said("7");
    assert.equal(plugin.soundGate("message1"), 1);
    said("8");
    assert.equal(plugin.soundGate("message1"), 0);
    hear("CALL_CREATE", { channelId: "900" });
    assert.equal(plugin.soundGate("call_ringing"), 1);
    strip();
    said("8");
    assert.equal(plugin.soundGate("message1"), 1);
    state.setState(types.emptyState());
});
await test("a paw or a chain for a pointer", async () => {
    const pawed = told("!cursor paw");
    assert.deepEqual([pawed.cursor, pawed.restraints.cursor], ["paw", true]);
    assert.equal(told("!cursor off", pawed).restraints.cursor, false);
    assert.equal(commands.parseCommand("!cursor sword").ok, false);
    await dressed(pawed);
    assert.match(extraCss(), /cursor: url\("data:image\/svg\+xml/);
    state.setState(types.emptyState());
});
await test("their wallpaper goes behind your chats, from Discord's own pictures only", async () => {
    const real = globalThis.fetch;
    const asked = [];
    globalThis.fetch = async url => { asked.push(url); return { ok: true, blob: async () => new Blob(["pic"], { type: "image/png" }) }; };
    await dressed({});
    globalThis.store.keyholders = keyholder({ adjust: true });
    await freshReplies();
    const hang = url => incoming("!wallpaper", "7", { channel_id: "900", attachments: [{ url, content_type: "image/png", size: 100 }] });
    hang("https://example.com/a.png");
    await wait();
    assert.deepEqual([asked.length, state.getState().wallpaper], [0, undefined]);
    hang("https://cdn.discordapp.com/attachments/1/2/a.png");
    await new Promise(r => setTimeout(r, 60));
    assert.equal(state.getState().wallpaper, "7");
    assert.match(extraCss(), /background-image: url\("data:image\/png;base64,cGlj"\)/);
    state.setState(types.emptyState());
    assert.ok(!extraCss().includes("background-image"));
    globalThis.fetch = real;
});
// ---- V5 batch C: gear, outfits, locks and places ----
const onAvatar = s => decodeURIComponent(collarArt.collarImage(s, { now: NOW }) ?? "");
await test("a hood, mitts, cuffs and a corset are drawn on you", () => {
    for (const key of ["hood", "mitts", "cuffs", "corset"]) {
        assert.ok(onAvatar(bare(key)).includes(`data-part="${key}"`), key);
        assert.ok(!onAvatar(bare("earmuffs")).includes(`data-part="${key}"`), key);
    }
});
const saved = { maid: { layers: ["muffled"], intensity: 3, restraints: wearingAll("corset", "mitts") } };
const withOutfits = { config: { ...cmdConfig, presets: saved } };
await test("a keyholder puts a saved outfit on, and keeps what you wear as one", () => {
    const dressedUp = run(bare("cuffs"), "!outfit maid", everything, withOutfits);
    assert.deepEqual([dressedUp.state.restraints.corset, dressedUp.state.restraints.mitts, dressedUp.state.restraints.cuffs], [true, true, false]);
    assert.deepEqual(dressedUp.state.soft[0].layers, ["muffled"]);
    const noGag = run(types.emptyState(), "!outfit maid", collarBoss("7", { restrain: true, gag: false }), withOutfits);
    assert.deepEqual([noGag.state.soft.length, noGag.state.restraints.corset], [0, true]);
    assert.ok(run(types.emptyState(), "!outfit nope", everything, withOutfits).refused);
    const kept = run(bare("hood"), "!outfit save quiet", everything, withOutfits);
    assert.equal(kept.preset[0], "quiet");
    assert.deepEqual([kept.preset[1].restraints.hood, kept.preset[1].by], [true, "7"]);
    for (const line of ["!outfit save maid", "!outfit save total"]) assert.ok(run(bare("hood"), line, everything, withOutfits).refused, line);
    assert.ok(run(steel(), "!outfit maid", other, withOutfits).refused, "holder-only: swapping gear takes things off");
});
await test("total lockdown puts nearly everything on for a while, and leaves their DMs open", () => {
    const total = run(types.emptyState(), "!outfit total 1h", everything).state;
    const on = events.effectiveRestraints(total, NOW);
    assert.ok(on.hood && on.mitts && on.cuffs && on.corset && on.isolation && !on.silenced && !on.shackles);
    assert.ok(!events.effectiveRestraints(total, NOW + HOUR + 1).hood);
    assert.equal(events.holdOn(total, keyDm, NOW, []), null);
    assert.match(events.holdOn(total, here, NOW, []).reason, /Isolation/);
    assert.ok(run(types.emptyState(), "!outfit total 1h", collarBoss("7", { restrain: true, helpless: false })).refused);
    assert.ok(run(types.emptyState(), "!outfit total", everything).refused, "it needs a time");
    assert.ok(!run(steel(), "!outfit total 1h", collarBoss("8", { helpless: true })).refused, "it only adds");
});
await test("paired pieces only come off together", () => {
    const paired = told("!pair hood mitts", bare("hood", "mitts"));
    assert.deepEqual(paired.pairs, [["hood", "mitts"]]);
    assert.match(binding.setRestraint(paired, "hood", false, NOW).reason, /Mitts/);
    const both = binding.changeRestraints(paired, [["hood", false], ["mitts", false]], NOW).state;
    assert.deepEqual([both.restraints.hood, both.restraints.mitts], [false, false]);
    assert.equal(told("!pair off", paired).pairs, undefined);
    assert.ok(run({ ...steel(), pairs: paired.pairs }, "!pair off", other).refused);
    assert.equal(commands.parseCommand("!pair hood").ok, false);
});
await test("a mystery box opens at its time", () => {
    const boxed = run(types.emptyState(), "!box 2h hood cuffs", everything);
    assert.equal(boxed.state.box.at, NOW + 2 * HOUR);
    assert.ok(!/hood|cuffs/i.test(boxed.reply), boxed.reply);
    assert.ok(run(boxed.state, "!box 1h mitts", everything).refused, "one box at a time");
    assert.equal(drills.tickDrills(boxed.state, NOW + HOUR, () => 0).state.restraints.hood, false);
    const opened = drills.tickDrills(boxed.state, NOW + 2 * HOUR, () => 0);
    assert.deepEqual([opened.state.restraints.hood, opened.state.restraints.cuffs, opened.state.box], [true, true, undefined]);
    assert.match(opened.notices.join(" "), /box/i);
    assert.equal(told("!box off", boxed.state).box, undefined);
});
await test("a mirror lock grows with the time you spend in calls", async () => {
    assert.equal(commands.parseCommand("!lock mirror 1h").command.padlock, "mirror");
    const mirrored = locked({ padlock: "mirror" });
    assert.equal(lock.mirrorCall(mirrored, MINUTE, NOW).lock.remainingMs, 31 * MINUTE);
    assert.equal(lock.mirrorCall(locked(), MINUTE, NOW).lock.remainingMs, 30 * MINUTE);
    const full = locked({ padlock: "mirror", hardMs: 30 * MINUTE });
    assert.equal(lock.mirrorCall(full, HOUR, NOW).lock.remainingMs, 30 * MINUTE, "never past the hard release");
    await dressed();
    state.setState(liveFull({ padlock: "mirror" }));
    const before = state.getState().lock.remainingMs;
    globalThis.call = "500";
    engine.meter(MINUTE, Date.now());
    assert.equal(state.getState().lock.remainingMs, before + MINUTE);
    globalThis.call = null;
    state.setState(types.emptyState());
});
await test("a weekend outfit is worn from Saturday to Monday morning", () => {
    const set = told("!weekend maid", types.emptyState(), withOutfits);
    const wornAt = (day, hour) => events.effectiveRestraints(set, new Date(2027, 0, day, hour).getTime()).corset;
    assert.deepEqual([wornAt(22, 23), wornAt(23, 4), wornAt(23, 6), wornAt(24, 12), wornAt(25, 4), wornAt(25, 6)], [false, false, true, true, true, false]);
    assert.equal(told("!weekend off", set).weekend, undefined);
    assert.ok(run(types.emptyState(), "!weekend nope", everything, withOutfits).refused);
});
await test("after bedtime only your keyholders' DMs are open", () => {
    const set = told("!bedtime 23:00-07:00");
    const at = hour => new Date(2027, 0, 20, hour, 30).getTime();
    assert.match(events.holdOn(set, here, at(23), []).reason, /Bedtime/);
    assert.equal(events.holdOn(set, keyDm, at(23), []), null);
    assert.equal(events.holdOn(set, here, at(12), []), null);
    assert.equal(told("!bedtime off", set).bedtime, undefined);
    assert.ok(run(types.emptyState(), "!bedtime later", everything).refused);
});
await test("a pull wants an answer in two minutes", () => {
    const asked = calls.pulled(bare("answerpull"), "100", "7", NOW);
    assert.deepEqual([asked.call.kind, asked.call.until], ["pull", NOW + 2 * MINUTE]);
    assert.equal(calls.answers(asked, here, "yes?", NOW + MINUTE), true);
    assert.equal(calls.answers(asked, { ...here, channelId: "200" }, "yes?", NOW + MINUTE), false);
    const lapsed = calls.missed({ ...asked, lock: locked().lock }, NOW + 3 * MINUTE);
    assert.equal(lapsed.state.lock.strikes, 1);
    assert.equal(calls.pulled(types.emptyState(), "100", "7", NOW).call, undefined);
});
await test("after a pull you stay until you reply", () => {
    const stuck = calls.pulled(bare("stayput"), "200", "7", NOW);
    assert.deepEqual(stuck.stay, { channelId: "200", until: NOW + 5 * MINUTE });
    assert.match(events.holdOn(stuck, here, NOW, []).reason, /Stay put/);
    assert.equal(events.holdOn(stuck, { ...here, channelId: "200" }, NOW, []), null);
    assert.equal(events.holdOn(stuck, here, NOW + 6 * MINUTE, []), null);
    assert.equal(calls.replied(stuck, { ...here, channelId: "200" }).stay, undefined);
    assert.ok(calls.replied(stuck, here).stay);
});
await test("a ping holds you there until you answer it", async () => {
    await dressed({ restraints: wearingAll("stayput") });
    globalThis.nav.length = 0;
    incoming("here, now", "7", { channel_id: "200" });
    await wait();
    assert.equal(state.getState().stay?.channelId, "200");
    // arriving, then wandering off
    globalThis.channel = "200";
    restraintsSync();
    globalThis.nav.length = 0;
    globalThis.channel = "100";
    restraintsSync();
    assert.ok(globalThis.nav.some(path => path.startsWith("/channels/60/200")), String(globalThis.nav));
    // a chat that won't open is tried once, and the rest of you is still looked after
    globalThis.nav.length = 0;
    state.setState({ ...state.getState(), restraints: wearingAll("stayput", "lights") });
    restraintsSync();
    assert.deepEqual([globalThis.nav.length, globalThis.classes["vc-voicebox-lights"]], [0, true]);
    incoming("coming", "1", { channel_id: "200", mentions: [] });
    await wait();
    assert.equal(state.getState().stay, undefined);
    globalThis.channel = undefined;
    state.setState(types.emptyState());
});
await test("the wardrobe figure only offers pieces that exist", () => {
    const keys = wardrobe.SPOTS.map(spot => spot.key);
    for (const key of keys) assert.ok(types.RESTRAINTS.includes(key), key);
    for (const key of ["hood", "blindfold", "earmuffs", "choker", "mitts", "cuffs", "corset"]) assert.ok(keys.includes(key), key);
    assert.equal(new Set(keys).size, keys.length);
});
// ---- V5 batch D: keyholder tools ----
await test("a macro is a list of commands, each of which has to be a good one", () => {
    const saved_ = commands.parseCommand("!macro save bed !restrain hood on ; !slow 30");
    assert.deepEqual([saved_.ok, saved_.command.action, saved_.command.macroName, saved_.command.lines], [true, "save", "bed", ["!restrain hood on", "!slow 30"]]);
    for (const bad of ["!macro save x !macro y", "!macro save x !safeword", "!macro save x !set wordLimit 1", "!macro save x hello",
        "!macro save x !slow banana", "!macro save save !slow 3", "!macro save x"]) assert.equal(commands.parseCommand(bad).ok, false, bad);
    assert.ok(commands.parseCommand("!macro save x !order Sit still").command.text, "its words count as words");
    assert.deepEqual([commands.parseCommand("!macro bed").command.action, commands.parseCommand("!macro delete bed").command.action], ["run", "delete"]);
    const kept = run(types.emptyState(), "!macro save bed !slow 30", everything);
    assert.deepEqual(kept.macros, { bed: ["!slow 30"] });
    const withMacro = { config: { ...cmdConfig, macros: kept.macros } };
    assert.equal(run(types.emptyState(), "!macro bed", everything, withMacro).run[0].name, "slow");
    assert.deepEqual(run(types.emptyState(), "!macro delete bed", everything, withMacro).macros, {});
    assert.ok(run(types.emptyState(), "!macro nope", everything, withMacro).refused);
    assert.ok(!run(types.emptyState(), "!macro", everything, withMacro).reply.includes("bed"), "names are never said back");
});
await test("a macro runs with the sender's own permissions", async () => {
    await dressed({});
    globalThis.store.keyholders = keyholder({ restrain: true, rules: false });
    await freshReplies();
    const tell = content => incoming(content, "7", { channel_id: "900" });
    tell("!macro save bed !restrain hood on ; !slow 30");
    await wait();
    assert.deepEqual(globalThis.store.macros["7"].bed, ["!restrain hood on", "!slow 30"]);
    await freshReplies();
    sent.length = 0;
    tell("!macro bed");
    await wait();
    assert.equal(state.getState().restraints.hood, true);
    assert.equal(state.getState().keyRules?.slowSeconds, undefined, "no permission for that one");
    assert.match(answers("900")[0], /Macro/);
    state.setState(types.emptyState());
});
await test("a quiet keyholder gets a reaction instead of a reply", async () => {
    await dressed({});
    const tell = async content => {
        await freshReplies();
        sent.length = 0;
        incoming(content, "7", { channel_id: "900" });
        await wait();
        return { posts: answers("900"), reactions: sent.filter(s => s.m === "put").map(s => decodeURIComponent(s.url)) };
    };
    const on = await tell("!quiet on");
    assert.deepEqual([on.posts.length, on.reactions.length], [0, 1]);
    assert.match(on.reactions[0], /\/channels\/900\/messages\/\d+\/reactions\/✅\/@me$/);
    assert.match((await tell("!restrain hood on")).reactions[0], /✅/);
    assert.match((await tell("!restrain hood banana")).reactions[0], /❌/);
    assert.equal((await tell("!status")).posts.length, 1, "questions are still answered");
    assert.equal((await tell("!quiet off")).posts.length, 1);
    state.setState(types.emptyState());
});
await test("a mistyped command is explained without saying their words back", async () => {
    assert.deepEqual([commands.closestCommand("slwo"), commands.closestCommand("restrian"), commands.closestCommand("zzzzzzz")], ["slow", "restrain", undefined]);
    assert.notEqual(commands.closestCommand("permlt"), "permit", "the wearer's own commands aren't offered");
    await dressed({});
    const tell = async (content, extra = { channel_id: "900" }) => {
        await freshReplies();
        sent.length = 0;
        incoming(content, "7", extra);
        await wait();
        return sent.filter(s => s.m === "post").map(s => s.body.content);
    };
    const typo = await tell("!slwo 30");
    assert.ok(typo[0].includes("!slow") && !typo[0].includes("slwo") && !typo[0].startsWith("!"), typo[0]);
    const bad = await tell("!slow banana");
    assert.ok(bad[0].includes("!slow") && !bad[0].includes("banana") && !bad[0].startsWith("!"), bad[0]);
    assert.equal((await tell("!zzzzzzz")).length, 0);
    assert.equal((await tell("!slwo 30", { channel_id: "100", mentions: [] })).length, 0, "in a server only when it names you");
    state.setState(types.emptyState());
});
await test("a keyholder is offered commands as they type one", async () => {
    assert.ok(help.hints("!sl").some(line => line.includes("!slow")));
    assert.deepEqual([help.hints("hello"), help.hints("!zz")], [[], []]);
    assert.ok(help.hints("!").length <= 5);
    await dressed({});
    const shown = () => globalThis.elements.find(e => e.className?.includes("banner-hints"))?.textContent ?? "";
    const typing = async text => { fire("keyup", { target: box(text) }); await new Promise(r => setTimeout(r, 220)); };
    globalThis.store.wearers = {};
    await typing("!sl");
    assert.equal(shown(), "");
    globalThis.store.wearers = { 8: Date.now() };
    await typing("!sl");
    assert.match(shown(), /!slow/);
    await typing("hello");
    assert.equal(shown(), "");
});
await test("a wearer's message has your quick commands on it", async () => {
    await dressed({});
    globalThis.store.wearers = { 8: Date.now() };
    const items = author => {
        const children = [];
        plugin.contextMenus.message(children, { message: { author: { id: author } }, channel: { id: "100" } });
        return children;
    };
    assert.equal(items("5").length, 0);
    sent.length = 0;
    findItem(items("8"), "vc-voicebox-quick-tighten").props.action();
    await wait();
    assert.equal(answers("100")[0], "!tighten <@8>");
    globalThis.store.wearers = {};
});
await test("you can see what each strike will bring", () => {
    const rules_ = { ...request().penalties, effect: "ladder", ladder: "2: hood; 4: corner", effectEvery: 2 };
    const ahead = penalties.strikeForecast(rules_, 0, 6);
    assert.deepEqual(ahead.map(step => step.strike), [2, 4, 6]);
    assert.match(ahead[0].brings, /Hood/i);
    assert.deepEqual(penalties.strikeForecast({ ...rules_, effect: "none" }, 0, 6), []);
    assert.match(penalties.strikeForecast({ ...rules_, effect: "random", effectEvery: 3 }, 1, 3)[0].brings, /random/i);
});
// ---- V5 batch E: collar, tasks, penalties and games ----
await test("finer collars are earned with full obedience rings", () => {
    const ringing = { ...owned(), obedience: { goalMs: HOUR, doneMs: HOUR - 1000, by: "7" } };
    assert.equal(drills.tickObedience(ringing, 2000, NOW).state.ringsFilled, 1);
    const style = (rings, name) => !run({ ...owned(), ringsFilled: rings }, `!style ${name}`, everything).refused;
    assert.deepEqual([style(0, "gold"), style(1, "gold"), style(2, "crystal"), style(3, "crystal"), style(4, "heart"), style(5, "heart")],
        [false, true, false, true, false, true]);
    assert.equal(style(0, "velvet"), true);
    for (const name of ["gold", "crystal", "heart"])
        assert.ok(onAvatar({ ...owned(), collarStyle: name }).includes(`data-part="${name}"`), name);
    assert.equal(lock.releaseEverything({ ...owned(), ringsFilled: 3 }, NOW).ringsFilled, 3, "earned is kept");
});
await test("the days you've worn each collar are counted and kept", () => {
    const DAY = 24 * HOUR;
    let s = { ...types.emptyState(), collar: "7", collarStart: NOW, collarUntil: NOW + 7 * DAY };
    s = lock.tickState(s, NOW + DAY, 0);
    s = lock.tickState(s, NOW + 2 * DAY, 0);
    assert.deepEqual([s.collarDays["7"].ms, s.collarDays["7"].since], [2 * DAY, NOW]);
    const off = lock.releaseEverything(s, NOW + 2 * DAY);
    assert.equal(off.collarDays["7"].ms, 2 * DAY);
    const later = NOW + 10 * DAY;
    const again = lock.tickState({ ...off, collar: "7", collarStart: later, collarUntil: later + DAY }, later + HOUR, 0);
    assert.equal(again.collarDays["7"].ms, 2 * DAY + HOUR, "time off the neck isn't counted");
    assert.match(help.statusCard(again, here, later + HOUR), /2 day/);
    assert.ok(onAvatar({ ...again }).includes('data-part="milestones"'));
    assert.ok(!onAvatar(owned()).includes('data-part="milestones"'));
});
await test("owned since: their status says whose you are", async () => {
    assert.ok(run(owned(), "!owned on", collarBoss("8", { rename: true })).refused);
    assert.ok(run(owned(), "!owned on", collarBoss("7", { rename: false })).refused);
    assert.equal(run(owned(), "!owned on", collarBoss("7", { rename: true })).state.owned, true);
    await dressed({});
    globalThis.customStatus = { text: "just me" };
    globalThis.store.keyholderNames = { 7: ["boss", "Run away"] };
    state.setState({ ...types.emptyState(), collar: "7", collarStart: Date.UTC(2027, 0, 5, 12), collarUntil: Date.now() + HOUR, owned: true });
    await new Promise(r => setTimeout(r, 80));
    await freshReplies();
    await new Promise(r => setTimeout(r, 80));
    assert.match(globalThis.customStatus.text, /^Owned by boss since 2027-01-05$/);
    state.setState(types.emptyState());
});
await test("an ownership card shows the collar and what's worn, and none of their words", () => {
    const s = { ...owned(), collarName: "Bunny", restraints: wearingAll("hood", "mitts"), keyRules: { forbidden: ["banana"], ending: "Sir" } };
    const card = run(s, "!card", collarBoss("8", {})).reply;
    assert.match(card, /<@7>/);
    assert.match(card, /Hood/);
    assert.ok(!/Bunny|banana|Sir/.test(card), card);
    assert.equal(run(s, "!card").refused, undefined, "you can ask for your own");
});
await test("a dare: stay gagged without a strike, and be rewarded", () => {
    const started = run(locked(), "!dare 1h 10m", everything).state;
    assert.deepEqual([started.dare.until, started.dare.offMs], [NOW + HOUR, 10 * MINUTE]);
    assert.ok(run(types.emptyState(), "!dare 1h", everything).refused, "a gag has to be on");
    assert.ok(run(locked(), "!dare 1h 10m", collarBoss("7", { punish: true, adjust: false })).refused);
    assert.ok(!run(locked(), "!dare 1h", collarBoss("7", { punish: true, adjust: false })).refused);
    const longer = { ...started, lock: { ...started.lock, remainingMs: 2 * HOUR, hardReleaseAt: NOW + 5 * HOUR } };
    const won = drills.tickDare(longer, NOW + HOUR, true);
    assert.deepEqual([won.state.dare, won.state.lock.remainingMs], [undefined, 2 * HOUR - 10 * MINUTE]);
    assert.match(won.notice, /dare/i);
    assert.equal(drills.tickDare(longer, NOW + HOUR, false).state.lock.remainingMs, 2 * HOUR, "only while they may still take time off");
    const struck = drills.tickDare({ ...longer, lock: { ...longer.lock, strikes: 1 } }, NOW + MINUTE, true);
    assert.deepEqual([struck.state.dare, struck.state.lock.remainingMs], [undefined, 2 * HOUR]);
    assert.equal(drills.tickDare({ ...longer, lock: null }, NOW + MINUTE, true).state.dare, undefined);
    assert.equal(drills.tickDare(started, NOW + MINUTE, true).state, started);
    assert.ok(!run({ ...steel(), soft: gagged({}).soft }, "!dare 1h", other).refused);
    assert.ok(run({ ...steel(), lock: locked().lock }, "!dare 1h 10m", other).refused, "time off is loosening");
});
await test("sealed switches: bound, your own settings only get tighter", async () => {
    const ok = sealed.changeAllowed;
    assert.deepEqual([ok("blockLinks", false, true), ok("blockLinks", true, false), ok("allowPeek", true, false), ok("allowPeek", false, true)], [true, false, true, false]);
    assert.deepEqual([ok("penaltyRuleMinutes", 5, 10), ok("penaltyRuleMinutes", 5, 0), ok("wordLimit", 0, 20), ok("wordLimit", 20, 30), ok("wordLimit", 20, 0)],
        [true, false, true, false, false]);
    assert.deepEqual([ok("hardReleaseHours", 168, 1), ok("soundVolume", 50, 0), ok("forbiddenWords", "a", ""), ok("sealedSwitches", true, false)], [true, true, false, false]);
    await dressed({});
    Object.assign(globalThis.store, { sealedSwitches: true, blockLinks: false });
    state.setState(liveFull());
    engine.holdSeal();
    globalThis.store.blockLinks = true;
    engine.holdSeal();
    assert.equal(globalThis.store.blockLinks, true, "tighter is fine");
    globalThis.store.blockLinks = false;
    globalThis.store.sealedSwitches = false;
    engine.holdSeal();
    assert.deepEqual([globalThis.store.blockLinks, globalThis.store.sealedSwitches], [true, true]);
    await freshReplies();
    sent.length = 0;
    fromPhone("!set blockLinks off", { channel_id: "900" });
    await wait();
    assert.equal(globalThis.store.blockLinks, true);
    assert.match(answers("900")[0], /[Ss]ealed/);
    state.setState(types.emptyState());
    globalThis.store.blockLinks = false;
    engine.holdSeal();
    assert.equal(globalThis.store.blockLinks, false, "free again once nothing binds you");
    globalThis.store.sealedSwitches = false;
});
await test("strikes fill the jar, and a full jar lands everything at once", () => {
    const jarred = run(locked(), "!jar 2", everything).state;
    assert.deepEqual(jarred.jar, { every: 2, count: 0 });
    const once = penalties.addPenalty(jarred, "keyholder", NOW, () => 0, MINUTE).state;
    assert.deepEqual([once.jar.count, lock.cornered(once, NOW)], [1, 0]);
    const twice = penalties.addPenalty(once, "keyholder", NOW + 1, () => 0, MINUTE);
    assert.equal(twice.state.jar.count, 0);
    assert.ok(lock.cornered(twice.state, NOW + 2) > 0);
    const on = events.effectiveRestraints(twice.state, NOW + 2);
    assert.ok(on.hood && on.mitts && on.cuffs);
    assert.match(twice.summary, /jar/i);
    assert.equal(run(once, "!jar empty", everything).state.jar.count, 0);
    assert.equal(run(once, "!jar off", everything).state.jar, undefined);
    assert.ok(run(locked(), "!jar 2", collarBoss("7", { punish: false })).refused);
    assert.ok(run({ ...steel(), jar: { every: 5, count: 4 } }, "!jar empty", other).refused);
});
await test("a struggle can loosen one thing, or pull everything tighter", () => {
    const worn = { ...locked(), restraints: wearingAll("hood", "mitts") };
    const self = { kind: "self" };
    assert.ok(run(worn, "!struggle hood", self).refused, "not unless a keyholder allows it");
    const allowed = run(worn, "!struggle on", everything).state;
    const won = run(allowed, "!struggle hood", self, { rng: () => 0.1 }).state;
    assert.deepEqual([won.restraints.hood, won.restraints.mitts], [false, true]);
    const lost = run(allowed, "!struggle hood", self, { rng: () => 0.9 }).state;
    assert.deepEqual([lost.restraints.hood, lost.lock.gag.intensity], [true, allowed.lock.gag.intensity + 1]);
    assert.ok(run(lost, "!struggle mitts", self, { rng: () => 0.1, now: NOW + 9 * MINUTE }).refused, "ten minutes between tries");
    assert.ok(!run(lost, "!struggle mitts", self, { rng: () => 0.1, now: NOW + 10 * MINUTE }).refused);
    assert.ok(run(allowed, "!struggle corset", self).refused, "not worn");
    assert.ok(run({ ...allowed, minimum: { hood: NOW + HOUR } }, "!struggle hood", self, { rng: () => 0.1 }).refused);
    assert.ok(run({ ...steel(), restraints: wearingAll("hood") }, "!struggle on", other).refused, "allowing it loosens");
});
await test("under a collar a struggle they allowed can still win", async () => {
    await dressed({ collar: "7", collarUntil: Date.now() + HOUR, restraints: wearingAll("hood"), struggle: { allowed: true, by: "7" } });
    const random = Math.random;
    Math.random = () => 0.1;
    await type("!struggle hood");
    incoming("!struggle hood", "1", { channel_id: "100", mentions: [], nonce: "phone-struggle" });
    await wait();
    Math.random = random;
    assert.equal(state.getState().restraints.hood, false);
    state.setState(types.emptyState());
});
// ---- V5: gaps found on review ----
await test("under a collar only its holder's say-so lets you struggle", () => {
    const worn = { ...owned(), restraints: wearingAll("hood") };
    const early = { ...worn, struggle: { allowed: true, by: "8" } };
    assert.ok(run(early, "!struggle hood", { kind: "self" }, { rng: () => 0.1 }).refused);
    assert.ok(!run({ ...worn, struggle: { allowed: true, by: "7" } }, "!struggle hood", { kind: "self" }, { rng: () => 0.1 }).refused);
    assert.equal(run(worn, "!struggle on", everything).state.struggle.by, "7");
});
await test("a macro never keeps a lock's code", () => {
    assert.equal(commands.parseCommand("!macro save x !lock code 4821").ok, false);
});
await test("an outfit is only one you actually saved", () => {
    for (const line of ["!outfit constructor", "!weekend constructor", "!outfit save __proto__", "!outfit toString"])
        assert.ok(run(types.emptyState(), line, everything, withOutfits).refused, line);
});
await test("gloves leave closing Discord alone", () => {
    assert.equal(screenRules.isShortcut({ key: "F4", altKey: true }), false);
    assert.equal(screenRules.isShortcut({ key: "ArrowUp", altKey: true }), true);
});
// ---- V5: help covers it all ----
await test("every new command is in the help, and every page still fits one message", () => {
    const all = Object.fromEntries(types.PERMISSION_NAMES.map(name => [name, true]));
    const pages = types.HELP_TOPICS.map(topic => help.keyholderHelp(all, topic));
    for (const name of ["gagrule", "keep", "emoji", "signoff", "mytitle", "titles", "pack", "sounds", "show", "cursor", "wallpaper",
        "outfit", "pair", "box", "weekend", "bedtime", "macro", "quiet", "owned", "card", "dare", "jar", "struggle"])
        assert.ok(pages.some(page => page.includes(`!${name}`)), name);
    assert.match(pages.join("\n"), /mirror/);
    assert.match(allOwnHelp(), /!struggle/);
    for (const page of [...pages, help.ownHelp(), ...types.HELP_TOPICS.map(topic => help.ownHelp(topic))])
        assert.ok(fmt.splitCard(page).every(part => part.length <= 2000), `${page.length}: ${page.slice(0, 60)}`);
    assert.equal(types.VERSION, "10.7");
    assert.ok(plugin.description.includes(`V${types.VERSION}.`), "the plugin list says the same version");
});
// ---- V5 batch F: self-check, log file and phone reactions ----
await test("the self-check tries every block without sending anything", async () => {
    assert.deepEqual(selfcheck.guardDryRun(NOW), []);
    assert.ok(selfcheck.PROBES.length >= 10);
    await dressed({});
    sent.length = 0;
    globalThis.patches = [{ plugin: "Voicebox", find: "ensureAudio(){" }, { plugin: "Another", find: "elsewhere" }];
    const checks = runSelfCheck();
    assert.equal(sent.length, 0, JSON.stringify(sent));
    assert.equal(checks.find(check => check.name === "Network blocks").ok, true);
    const hooks = checks.find(check => check.name === "Discord hooks");
    assert.ok(!hooks.ok && hooks.detail.includes("ensureAudio") && !hooks.detail.includes("elsewhere"), hooks.detail);
    globalThis.patches = [];
    assert.equal(runSelfCheck().find(check => check.name === "Discord hooks").ok, true);
});
await test("your log can be written out as a file", () => {
    let s = lock.addEvent(types.emptyState(), "Something happened", NOW);
    s = lock.releaseLock({ ...s, lock: locked().lock }, "timer", NOW + HOUR);
    const written = help.logText(s);
    assert.match(written, /Something happened/);
    assert.match(written, /strict.*timer/i);
});
await test("a reaction from your phone is taken back while reactions are blocked", async () => {
    const react = (userId = "1", extra = {}) => plugin.flux.MESSAGE_REACTION_ADD({ channelId: "100", messageId: "55", userId, emoji: { name: "👍" }, ...extra });
    const removed = () => sent.filter(s => s.m === "del").map(s => s.url);
    await dressed({});
    state.setState(liveFull());
    sent.length = 0;
    react("1", { optimistic: true });
    react("8");
    assert.deepEqual(removed(), []);
    react();
    await wait();
    assert.deepEqual(removed(), [`/channels/100/messages/55/reactions/${encodeURIComponent("👍")}/@me`]);
    await freshReplies();
    sent.length = 0;
    globalThis.store.phoneReactions = false;
    react();
    globalThis.store.phoneReactions = true;
    state.setState(types.emptyState());
    react();
    await wait();
    assert.deepEqual(removed(), []);
});
await test("the plugin's own answering reaction is left alone", async () => {
    await dressed({});
    state.setState({ ...liveFull(), quiet: ["7"] });
    sent.length = 0;
    incoming("!tighten", "7", { channel_id: "900" });
    await wait();
    const answer = sent.find(s => s.m === "put");
    assert.ok(answer, JSON.stringify(sent));
    const messageId = /messages\/(\d+)\//.exec(answer.url)[1];
    const emoji = decodeURIComponent(/reactions\/([^/]+)\//.exec(answer.url)[1]);
    plugin.flux.MESSAGE_REACTION_ADD({ channelId: "900", messageId, userId: "1", emoji: { name: emoji } });
    await wait();
    assert.equal(sent.filter(s => s.m === "del").length, 0);
    state.setState(types.emptyState());
});
// ---- V6 batch A: collar time and release ----
const DAY = 24 * HOUR;
const guest = (perms = {}) => ({ kind: "keyholder", id: "8", perms: { ...types.DEFAULT_PERMISSIONS, ...perms } });
const month = { config: { ...cmdConfig, collarMaxMs: 30 * DAY } };
const steelOn = (extra = {}) => ({ ...collared({ collarLevel: "steel", collarStart: NOW }), ...extra });

await test("v6 keys: others' keys open only the lock under a holder-only collar", () => {
    const s = { ...steelOn(), lock: locked({ twoKeys: true }).lock, restraints: wearingAll("cuffs"), soft: gagged().soft, keyRules: { forbidden: ["no"] } };
    const one = run(s, "!ungag", guest({ release: true }));
    const out = run(one.state, "!ungag", { ...guest({ release: true }), id: "9" }).state;
    assert.equal(out.lock, null);
    assert.deepEqual([out.restraints.cuffs, out.soft.length, out.keyRules?.forbidden], [true, 1, ["no"]]);
    const byHolder = run(one.state, "!ungag", holder()).state;
    assert.deepEqual([byHolder.lock, byHolder.soft.length, byHolder.restraints.cuffs], [null, 0, false], "with the holder's key it is an ordinary release");
});
await test("v6 keys: they can't be added to a running lock while only the holder may loosen", () => {
    const one = { ...steelOn(), lock: locked().lock };
    assert.equal(permits.keysWouldOpen(one, false), true);
    assert.equal(permits.keysWouldOpen({ ...one, collarLevel: "leather" }, true), true);
    assert.equal(permits.keysWouldOpen({ ...one, collarLevel: "leather" }, false), false);
    assert.equal(permits.keysWouldOpen({ ...one, lock: locked({ twoKeys: true }).lock }, false), false);
    assert.equal(permits.keysWouldOpen(locked(), true), false, "no collar");
});
await test("v6 122: a collar lasts seven days unless your setting says more, and only that limits it", () => {
    const on = run(types.emptyState(), "!collar", holder({ restrain: true }));
    assert.equal(on.state.collarUntil, NOW + 7 * DAY);
    assert.equal(run(types.emptyState(), "!collar 30d", holder({ restrain: true }), month).state.collarUntil, NOW + 30 * DAY);
    const long = run(types.emptyState(), "!collar 90d", holder({ restrain: true }), { config: { ...cmdConfig, collarMaxMs: 400 * DAY } });
    assert.equal(long.state.collarUntil, NOW + 90 * DAY);
    assert.equal(run(types.emptyState(), "!collar 90d", holder({ restrain: true }), month).state.collarUntil, NOW + 30 * DAY);
});
await test("v6 122: holder, restraint keyholders and the wearer can extend, up to the cap", () => {
    const s = collared({ collarStart: NOW });
    for (const actor of [holder({ restrain: true }), guest({ restrain: true }), { kind: "self" }])
        assert.equal(run(s, "!extend 1d", actor, month).state.collarUntil, NOW + HOUR + DAY, actor.kind + actor.id);
    assert.ok(run(s, "!extend 1d", guest(), month).refused);
    assert.equal(run(s, "!extend 40d", { kind: "self" }, month).state.collarUntil, NOW + 30 * DAY);
    assert.ok(run({ ...s, collarLevel: "steel" }, "!extend 1d", guest({ restrain: true }), month).state.collarUntil > s.collarUntil);
    assert.ok(run(types.emptyState(), "!extend 1d").refused);
});
await test("v6 122: a stored collar keeps its end, and a nonsense one is pulled back to a real date", () => {
    const ticked = lock.tickState(collared({ collarStart: NOW, collarUntil: NOW + 90 * DAY }), NOW + 1000, 1000);
    assert.equal(ticked.collarUntil, NOW + 90 * DAY);
    const nonsense = lock.tickState(collared({ collarStart: NOW, collarUntil: Number.MAX_VALUE }), NOW + 1000, 1000);
    assert.equal(nonsense.collarUntil, NOW + types.LONGEST_MS);
});
await test("v6 123: a safeword-proof steel collar stays, everything else goes", () => {
    const on = run({ ...types.emptyState(), proofSteel: true }, "!collar steel", holder({ restrain: true }));
    assert.equal(on.state.collarProof, true);
    const worn = { ...on.state, lock: locked().lock, restraints: wearingAll("cuffs"), collarTight: 2, greeting: "hi", collarMode: "quiet", presentation: true };
    const after = run(worn, "!safeword").state;
    assert.deepEqual([after.lock, after.restraints.cuffs, after.collar, after.collarLevel], [null, false, "7", "steel"]);
    assert.deepEqual([after.collarTight, after.greeting, after.collarMode, after.presentation], [undefined, undefined, undefined, undefined]);
    assert.equal(lock.releaseEverything(worn, NOW, true).collar, undefined, "a fault frees everything");
    assert.equal(lock.releaseEverything({ ...worn, collarLevel: "leather" }, NOW).collar, undefined);
    assert.equal(lock.tickState(after, after.collarUntil + 1, 1000).collar, undefined, "it still ends in time");
});
await test("v6 123: with safeword-proof switched off a steel collar comes off", () => {
    const on = run({ ...types.emptyState(), proofSteel: false }, "!collar steel", holder({ restrain: true }));
    assert.equal(on.state.collarProof, false);
    assert.equal(run(on.state, "!safeword").state.collar, undefined);
});
await test("v6 123: the keyholder's plugin knows the proof collar stayed", () => {
    assert.equal(help.readCollar("[Voicebox] I used my safeword.", "1"), "off");
    assert.equal(help.readCollar("[Voicebox] I used my safeword. My steel collar stays.", "1"), null);
});
await test("v6 125: the holder offers a renewal near the end and the wearer accepts", () => {
    const s = collared({ collarStart: NOW - 6 * DAY, collarStyle: "velvet", collarName: "Pip", collarDays: { 7: { ms: 6 * DAY, since: NOW - 6 * DAY, at: NOW } } });
    assert.ok(run({ ...s, collarUntil: NOW + 3 * DAY }, "!renew 7d", holder({ restrain: true })).refused, "too early");
    assert.ok(run(s, "!renew 7d", guest({ restrain: true })).refused, "holder only");
    const offered = run(s, "!renew 7d", holder({ restrain: true })).state;
    assert.equal(offered.collarUntil, s.collarUntil, "nothing changes until accepted");
    const renewed = run(offered, "!renew accept").state;
    assert.deepEqual([renewed.collarStart, renewed.collarUntil, renewed.collarStyle, renewed.collarName, renewed.renewal],
        [NOW, NOW + 7 * DAY, "velvet", "Pip", undefined]);
    assert.equal(renewed.collarDays[7].since, NOW - 6 * DAY);
    assert.equal(run(offered, "!renew off").state.renewal, undefined);
    assert.ok(run(s, "!renew accept").refused, "nothing offered");
});
await test("v6 143: the wearer can add time to their own lock", () => {
    assert.equal(run(locked(), "!addtime 15m").state.lock.remainingMs, 45 * MINUTE);
    assert.ok(run(types.emptyState(), "!addtime 15m").refused);
});
await test("v6 144: a hidden timer shows no time left but still the hard release", () => {
    const hidden = run(locked(), "!hidetimer on", holder()).state;
    const card = lock.describeState(hidden, here, NOW);
    assert.ok(!card.includes("30m") && card.includes("hidden") && card.includes("Hard release"), card);
    assert.ok(!help.badgeText(hidden, NOW).includes("30m"));
    assert.ok(run(locked(), "!hidetimer on", holder({ adjust: false })).refused);
    assert.equal(run(hidden, "!hidetimer off", holder()).state.lock.hiddenTimer, false);
});
await test("v6 145: overtime doubles a strike in the last ten minutes", () => {
    const set = run(locked(), "!overtime on", holder({ punish: true })).state;
    assert.equal(set.lock.overtime, true);
    const early = penalties.addPenalty(set, "rule", NOW, () => 0.9, MINUTE);
    assert.equal(early.state.lock.strikes, 1);
    const late = penalties.addPenalty({ ...set, lock: { ...set.lock, remainingMs: 5 * MINUTE } }, "rule", NOW, () => 0.9, MINUTE);
    assert.equal(late.state.lock.strikes, 2);
});
await test("v6 146: with a release line the lock waits for it when the time is up", () => {
    const set = run(locked(), "!releaseline I may come out", holder()).state;
    assert.equal(set.lock.releaseLine, "I may come out");
    assert.ok(!run(locked(), "!releaseline I may come out", holder()).reply.includes("come out"), "never repeated");
    const due = lock.tickState(set, NOW + HOUR, 31 * MINUTE);
    assert.equal(due.lock.remainingMs, 0);
    assert.ok(lock.sanitizeLock(due.lock, NOW + HOUR), "survives a restart");
    assert.equal(calls.releaseLineDue(due, "i may come out"), true);
    assert.equal(calls.releaseLineDue(set, "I may come out"), false, "not before the time is up");
    assert.deepEqual(out(due, "I may come out", { now: NOW + HOUR }), { action: "pass", content: "I may come out", counted: true });
    assert.equal(lock.tickState(due, NOW + 25 * HOUR, 1000).lock, null, "hard release");
    assert.equal(lock.tickState(run(due, "!releaseline off", holder()).state, NOW + HOUR, 1000).lock, null);
    assert.ok(commands.parseCommand("!releaseline !unlock").ok === false);
});
await test("v6 keys: three keys need three different keyholders", () => {
    const three = locked({ twoKeys: true, keys: 3 });
    const k = id => ({ kind: "keyholder", id, perms: types.DEFAULT_PERMISSIONS });
    const one = run(three, "!unlock", k("7")).state;
    const again = run(one, "!unlock", k("7")).state;
    const two = run(again, "!unlock", k("8")).state;
    assert.ok(two.lock, "two of three");
    assert.equal(run(two, "!unlock", k("9")).state.lock, null);
    const late = run(two, "!unlock", k("9"), { now: NOW + 11 * MINUTE });
    assert.ok(late.state.lock, "keys go back after ten minutes");
});
await test("v6 keys: every keyholder with release can turn a key under a holder-only collar", () => {
    const s = { ...steelOn(), lock: locked({ twoKeys: true }).lock };
    const one = run(s, "!unlock", guest({ release: true }));
    assert.ok(!one.refused && one.state.lock, one.reply);
    assert.equal(run(one.state, "!unlock", holder()).state.lock, null);
    const guests = run(one.state, "!ungag", { ...guest({ release: true }), id: "9" });
    assert.equal(guests.state.lock, null, "two others can do it too");
    assert.equal(guests.state.collar, "7");
    assert.ok(run({ ...steelOn(), lock: locked().lock }, "!unlock", guest({ release: true })).refused, "one-key locks stay the holder's");
});

// ---- V6 batch B: your own commands ----
const me = { kind: "self", typed: true, id: "1" };
const own = { config: { ...cmdConfig, ownCommands: true } };
const mineRun = (s, line, extra = {}) => run(s, line, me, { ...own, ...extra });

await test("v6 own: typed commands work while locked and collared", () => {
    assert.equal(mineRun(locked(), "!unlock").state.lock, null);
    assert.equal(mineRun(locked(), "!ungag").state.lock, null);
    const worn = { ...collared({ collarStart: NOW }), restraints: wearingAll("hood") };
    assert.equal(mineRun(worn, "!restrain hood off").state.restraints.hood, false);
    assert.equal(mineRun({ ...worn, collarUnlocked: true }, "!collar off").state.collar, undefined);
    assert.ok(run(locked(), "!unlock", { kind: "self" }, own).refused, "buttons and slash commands are as before");
    assert.ok(run(locked(), "!unlock", me).refused, "and so is everything with the switch off");
});
await test("v6 own: refused with your arms bound, except the ways out and the questions", () => {
    for (const piece of ["straitjacket", "armbinder"]) {
        const s = { ...locked(), restraints: wearingAll(piece) };
        for (const line of ["!unlock", "!restrain hood on", "!addtime 5m", "!extend 1d", "!status help"]) {
            if (line === "!status help") continue;
            assert.ok(mineRun(s, line).refused, line);
        }
        assert.ok(!mineRun(s, "!status").refused);
        assert.equal(mineRun(s, "!safeword").state.lock, null);
    }
});
await test("v6 own: with the safeword off your commands only add", () => {
    const s = { ...locked({ noSafeword: true }), restraints: wearingAll("cuffs") };
    for (const line of ["!unlock", "!ungag", "!removetime 5m", "!restrain cuffs off", "!forgive", "!loosen"]) {
        const result = mineRun(s, line);
        assert.ok(result.refused && result.state.lock, line);
    }
    assert.equal(mineRun(s, "!unlock").escapeAttempt, true);
    assert.equal(mineRun(s, "!restrain hood on").state.restraints.hood, true);
    assert.ok(mineRun(s, "!addtime 5m").state.lock.remainingMs > s.lock.remainingMs);
});
await test("v6 own: a safeword-proof collar and a lock under keys stay", () => {
    const proof = steelOn({ collarProof: true });
    for (const line of ["!collar off", "!collar leather"]) assert.ok(mineRun(proof, line).refused, line);
    assert.equal(mineRun({ ...proof, restraints: wearingAll("hood") }, "!restrain hood off").state.restraints.hood, false);
    const keys = locked({ twoKeys: true });
    for (const line of ["!unlock", "!ungag", "!removetime 5h"]) assert.ok(mineRun(keys, line).state.lock, line);
});
await test("v6 own: your own collar, and what is only for keyholders", () => {
    const on = mineRun(types.emptyState(), "!collar");
    assert.equal(on.state.collar, "1");
    assert.equal(on.state.reportedAt, undefined, "nobody is reported to");
    assert.equal(mineRun(on.state, "!collar off").state.collar, undefined);
    for (const line of ["!pet", "!scold", "!quiet on", "!tug", "!approve", "!ok 1"]) assert.ok(mineRun(types.emptyState(), line).refused, line);
    assert.ok(mineRun(types.emptyState(), "!lock 20m").confirm, "a lock still asks first");
    assert.ok(mineRun(types.emptyState(), "!spin").confirm);
    assert.ok(mineRun(types.emptyState(), "!corner 5m").confirmCorner);
});
await test("v6 185/186: short commands and the one-line status", () => {
    assert.deepEqual([commands.parseCommand("!+15").command.name, commands.parseCommand("!+15").command.durationMs], ["addtime", 15 * MINUTE]);
    assert.deepEqual([commands.parseCommand("!-1h <@5>").command.name, commands.parseCommand("!-1h <@5>").command.target], ["removetime", "5"]);
    assert.equal(commands.parseCommand("!m").command.name, "menu");
    const short = commands.parseCommand("!s");
    assert.deepEqual([short.command.name, short.command.short], ["status", true]);
    assert.equal(commands.parseCommand("!+abc"), null);
    const line = run({ ...locked(), restraints: wearingAll("cuffs", "hood"), collar: "7", collarUntil: NOW + 2 * DAY }, "!s", holder()).reply;
    assert.ok(!line.includes("\n") && line.includes("30m") && line.length < 160, line);
});
await test("v6 152: a numbered menu answered with a number", () => {
    const k = holder({ lock: true, restrain: true, punish: true });
    const list = run(types.emptyState(), "!menu", k).reply;
    assert.match(list, /^\*\*Voicebox menu\*\*/);
    assert.match(list, /\n1\. !status/);
    const first = run(types.emptyState(), "!menu 1", k);
    assert.deepEqual(first.run.map(c => c.name), ["status"]);
    assert.ok(run(types.emptyState(), "!menu 99", k).refused);
    assert.ok(!run(types.emptyState(), "!menu", holder({ release: false, restrain: false })).reply.includes("!restrain"));
});
await test("v6 183: today lists what happened and what is coming", () => {
    const s = { ...lock.addEvent(locked(), "Answered a call in time.", NOW), collar: "7", collarUntil: NOW + 3 * HOUR, box: { at: NOW + HOUR, restraints: ["hood"] }, bedtime: "23:00-07:00" };
    const card = run(s, "!today", holder()).reply;
    for (const part of ["Answered a call", "Collar comes off", "box opens", "Bedtime", "Hard release"]) assert.ok(card.includes(part), part + "\n" + card);
    assert.ok(!card.includes("hood"), "a box keeps its secret");
});
await test("v6: help says which version it is", () => {
    assert.ok(help.ownHelp().includes(`V${types.VERSION}`) && help.keyholderHelp(types.DEFAULT_PERMISSIONS).includes(`V${types.VERSION}`));
});

await test("v6 own: a command with words runs here and is never sent while gagged", async () => {
    Object.assign(globalThis.store, { keyholders: keyholder(), ownCommands: true, wearers: {} });
    await freshReplies();
    state.setState({ ...types.emptyState(), soft: gagged().soft });
    const before = globalThis.local.length;
    const { result } = await type("!nametag Bunny");
    assert.ok(result?.cancel, "not sent");
    assert.ok(globalThis.local.length >= before);
    const forbid = await type("!forbid please");
    assert.ok(forbid.result?.cancel);
    assert.deepEqual(state.getState().keyRules.forbidden, ["please"]);
    const theirs = await type("!order <@7> sit nicely");
    assert.ok(!theirs.result?.cancel && theirs.msg.content !== "!order <@7> sit nicely", "words to a stranger are still gagged");
    globalThis.store.wearers = { 7: 1 };
    const held = await type("!order <@7> sit nicely");
    assert.equal(held.msg.content, "!order <@7> sit nicely", "to somebody you hold keys for they go as typed");
    globalThis.store.wearers = {};
    state.setState(types.emptyState());
});
await test("v6 own: in a wearer's DM a command without a mention is theirs", async () => {
    Object.assign(globalThis.store, { keyholders: {}, ownCommands: true, wearers: { 7: 1 } });
    await freshReplies();
    state.setState(types.emptyState());
    fromPhone("!restrain hood on", { channel_id: "900" });
    assert.equal(state.getState().restraints.hood, false);
    fromPhone("!restrain hood on", { channel_id: "100" });
    assert.equal(state.getState().restraints.hood, true);
    globalThis.store.wearers = {};
    state.setState(types.emptyState());
});

await test("v6 152: what a menu number does is shown to you like the command itself", async () => {
    Object.assign(globalThis.store, { keyholders: keyholder({ restrain: true, punish: true }), ownCommands: true });
    await freshReplies();
    state.setState(types.emptyState());
    globalThis.alerts.length = 0;
    const number = String(help.menuFor(globalThis.store.keyholders["7"]).indexOf("!restrain hood") + 1);
    incoming(`!menu <@1> ${number}`, "7");
    assert.equal(state.getState().restraints.hood, true);
    assert.ok(globalThis.alerts.some(a => a.includes("!restrain")), String(globalThis.alerts));
    globalThis.alerts.length = 0;
    incoming("!menu <@1>", "7");
    assert.equal(globalThis.alerts.length, 0, "only looking raises nothing");
    state.setState({ ...types.emptyState(), quiet: ["7"] });
    sent.length = 0;
    incoming(`!menu <@1> ${number}`, "7", { channel_id: "900" });
    await wait();
    assert.ok(sent.some(s => s.m === "put"), "quiet answers an action with a reaction");
    state.setState(types.emptyState());
});

// ---- V6 batch C: looks ----
await test("v6 124: your own colour shows unless the holder gave one", () => {
    const s = collared({ collarStart: NOW });
    const mine = run(s, "!colour #123abc").state;
    assert.equal(mine.ownColour, "#123abc");
    assert.ok(picture(mine).includes("#123abc"));
    assert.ok(help.collarSummary(mine).includes("#123abc"));
    const theirs = run(mine, "!colour red", holder()).state;
    assert.ok(picture(theirs).includes(types.COLOURS.red) && !picture(theirs).includes("#123abc"));
    assert.equal(run(theirs, "!colour off").state.ownColour, undefined);
    assert.equal(lock.releaseEverything(mine, NOW).ownColour, "#123abc", "it is yours to keep");
});
await test("v6 129: a built collar holds you to what its holder picked", () => {
    const k = holder({ restrain: true, rules: true });
    const on = run(types.emptyState(), "!collar custom", k).state;
    const built = run(on, "!build meek nopings please choker 2 hold", k).state;
    const worn = events.effectiveRestraints(built, NOW);
    assert.ok(worn.meek && worn.nopings && !worn.blindfold);
    assert.equal(events.chokerLevel(built, NOW), 2);
    assert.deepEqual(events.effectiveRules(built, noRules, NOW).protocol, ["please"]);
    assert.ok(run(built, "!ungag", guest({ release: true })).refused, "held for the holder");
    assert.ok(run(on, "!build meek", guest({ restrain: true })).refused);
    assert.ok(run(on, "!build please", holder({ restrain: true, rules: false })).refused, "speaking rules need their permission");
    const cleared = run(built, "!build off", k).state;
    assert.equal(events.effectiveRestraints(cleared, NOW).meek, false);
    assert.equal(lock.releaseEverything(built, NOW).collarRules, undefined);
});
await test("v6 130: with a vow the collar closes only once it is typed", () => {
    const k = holder({ restrain: true });
    const vowed = run(types.emptyState(), "!vow I am yours", k).state;
    const offered = run(vowed, "!collar steel 2d", k);
    assert.equal(offered.state.collar, undefined);
    assert.ok(!offered.reply.includes("I am yours"), "never repeated");
    assert.equal(calls.vowDue(offered.state, here, "i am yours", NOW), true);
    assert.equal(calls.vowDue(offered.state, here, "no", NOW), false);
    assert.equal(calls.vowDue(offered.state, here, "I am yours", NOW + 11 * MINUTE), false, "the offer lapses");
    assert.equal(out(offered.state, "I am yours").action, "pass");
    const closed = actions.closeCollar(offered.state, NOW + MINUTE, 7 * DAY);
    assert.deepEqual([closed.collar, closed.collarLevel, closed.collarUntil, closed.pendingCollar], ["7", "steel", NOW + MINUTE + 2 * DAY, undefined]);
    assert.equal(run(types.emptyState(), "!collar", k).state.collar, "7", "no vow, no wait");
});
await test("v6 133/134/136: colours for keyholders and gear, ears and a tail", () => {
    assert.deepEqual(run(types.emptyState(), "!mycolour pink", holder()).myColour, types.COLOURS.pink);
    assert.equal(run(types.emptyState(), "!mycolour off", holder()).myColour, null);
    const gear = run(bare("hood"), "!gearcolour hood #00ff00", holder({ restrain: true })).state;
    assert.ok(picture(gear).includes("#00ff00"));
    const own = run(bare("hood"), "!gearcolour hood #0000ff").state;
    assert.ok(picture(own).includes("#0000ff"));
    assert.ok(picture({ ...own, gearColours: { hood: "#00ff00" } }).includes("#00ff00"), "a keyholder's wins");
    const worn = run(types.emptyState(), "!wear ears tail", holder({ restrain: true })).state;
    assert.deepEqual(worn.accessories, ["ears", "tail"]);
    assert.ok(picture(worn).includes('data-part="ears"') && picture(worn).includes('data-part="tail"'));
    assert.equal(run(worn, "!wear off", holder({ restrain: true })).state.accessories, undefined);
});
await test("v6 135: every gag is drawn as itself", () => {
    const seen = new Set();
    for (const layer of ["ball", "ring", "bit", "tape", "mask", "pacifier", "panel", "cleave", "latex"]) {
        const drawn = picture(gagged({ layers: [layer] }));
        assert.ok(drawn.includes(`data-gag="${layer}"`), layer);
        seen.add(drawn);
    }
    assert.equal(seen.size, 9);
});
await test("v6 181: new gear buckles on, once", () => {
    const s = bare("hood");
    assert.ok(collarArt.wornParts(s, NOW).includes("hood"));
    assert.ok(picture(s, { fresh: new Set(["hood"]) }).includes("animateTransform"));
    assert.ok(!picture(s).includes("animateTransform"));
});
await test("v6 131/133/162: themes, keyholder colours and the kennel bars reach the screen", async () => {
    Object.assign(globalThis.store, { theme: "violet", keyholders: keyholder(), keyholderColours: { 7: "#ff6fb5" } });
    await freshReplies();
    state.setState({ ...types.emptyState(), timed: [{ type: "pin", pin: "kennel", channelId: "100", until: Date.now() + HOUR, source: "command" }] });
    const css = extraCss();
    assert.ok(css.includes("vc-voicebox-banner") && css.includes("repeating-linear-gradient") && css.includes('[data-author-id="7"]') && css.includes("#ff6fb5"), css);
    state.setState(types.emptyState());
    globalThis.store.theme = "default";
    assert.ok(!extraCss().includes("repeating-linear-gradient"));
    globalThis.store.keyholderColours = {};
});

// ---- V6 batch D: pet life ----
const ruler = holder({ restrain: true, rules: true, punish: true });
await test("v6 140: noise plays only under earmuffs, a keyholder's choice first", () => {
    const s = run(types.emptyState(), "!noise purr", ruler).state;
    assert.equal(s.noise, "purr");
    assert.equal(pets.hushOf(s, wearingAll("earmuffs"), "white"), "purr");
    assert.equal(pets.hushOf(types.emptyState(), wearingAll("earmuffs"), "white"), "white");
    assert.equal(pets.hushOf(s, wearingAll(), "white"), "off");
    assert.equal(run(s, "!noise off", ruler).state.noise, undefined);
});
await test("v6 147: messages end with one of the holder's actions, gagged or not", () => {
    const s = run(types.emptyState(), "!actions purrs, wiggles", ruler).state;
    assert.deepEqual(s.actions, ["purrs", "wiggles"]);
    const plain = out(s, "good morning");
    assert.match(plain.content, /^good morning \*(purrs|wiggles)\*$/);
    assert.equal(plain.tagOnly, true);
    assert.match(out({ ...s, soft: gagged().soft }, "good morning").content, / \*(purrs|wiggles)\*$/);
    assert.equal(out(s, "!status").content, "!status");
    assert.equal(out(s, "good morning", { alreadyGagged: true }).content, "good morning", "never twice");
    assert.equal(commands.parseCommand("!actions !unlock").ok, false);
    assert.equal(commands.parseCommand("!actions <@5>, hi").ok, false);
});
await test("v6 158: a mystery rule counts breaks and shows itself after three", () => {
    const s = run(types.emptyState(), "!mystery on", ruler).state;
    assert.ok(s.mystery && !s.mystery.shown);
    const set = { ...s, mystery: { rule: "noquestions", breaks: 0 } };
    assert.equal(pets.mysteryBroken(set, "why?"), true);
    assert.equal(pets.mysteryBroken(set, "because."), false);
    let next = set, told = null;
    for (let i = 0; i < 3; i++) ({ state: next, told } = pets.mysteryBreak(next, NOW));
    assert.ok(next.mystery.shown && told.includes("question"), told);
    assert.ok(penalties.addPenalty(locked(), "mystery", NOW).applied, "a strike even where no time is priced");
    assert.ok(!run(set, "!mystery on", ruler).reply.includes("question"), "kept secret");
});
await test("v6 159: a pet type is speech, ears, a tail and a pointer at once", () => {
    const s = run(types.emptyState(), "!pettype bunny", ruler).state;
    assert.deepEqual([s.petType, s.pack, s.accessories, s.restraints.cursor, s.cursor], ["bunny", "bunny", ["ears", "tail"], true, "paw"]);
    assert.ok(picture(s).includes('data-part="ears"'));
    const off = run(s, "!pettype off", ruler).state;
    assert.deepEqual([off.petType, off.pack, off.accessories, off.restraints.cursor], [undefined, undefined, undefined, false]);
    assert.ok(run(types.emptyState(), "!pettype kitten", holder({ restrain: true })).refused, "speech needs the rules permission");
});
await test("v6 160: the attention bar drains, pets fill it, and empty talks needy", () => {
    const s = run(types.emptyState(), "!meter on", ruler).state;
    assert.equal(pets.meterLevel(s, NOW), 100);
    assert.equal(pets.meterLevel(s, NOW + HOUR), 50);
    assert.equal(pets.meterLevel(s, NOW + 3 * HOUR), 0);
    const fed = run(s, "!pet", ruler, { now: NOW + 3 * HOUR }).state;
    assert.equal(pets.meterLevel(fed, NOW + 3 * HOUR), 25);
    assert.equal(out(s, "hello").content, "hello");
    assert.match(out(s, "hello", { now: NOW + 3 * HOUR }).content, /^hello .*pet/i);
    assert.ok(help.badgeText(s, NOW + HOUR).includes("50%"));
    assert.equal(lock.releaseEverything(s, NOW).meter, undefined);
});
await test("v6 130: typing the vow in the running plugin closes the collar", async () => {
    Object.assign(globalThis.store, { keyholders: keyholder({ restrain: true }), collarVow: "", ownCommands: true });
    await freshReplies();
    state.setState(types.emptyState());
    incoming("!vow <@1> I am yours", "7", { channel_id: "100" });
    incoming("!collar <@1> 1d", "7", { channel_id: "100" });
    assert.ok(state.getState().pendingCollar && !state.getState().collar);
    const { result, msg } = await type("I am yours");
    assert.ok(!result?.cancel);
    assert.equal(msg.content, "I am yours");
    fromPhone("I am yours");
    assert.equal(state.getState().collar, "7");
    state.setState(types.emptyState());
});

// ---- V6 batch E: help and switches ----
await test("v6: every new command is in the help and each page fits one message", () => {
    const every = Object.fromEntries(types.PERMISSION_NAMES.map(n => [n, true]));
    const pages = types.HELP_TOPICS.map(topic => help.keyholderHelp(every, topic));
    for (const name of ["renew", "hidetimer", "overtime", "releaseline", "build", "vow", "mycolour", "gearcolour", "wear", "noise", "actions", "mystery", "pettype", "meter", "menu", "today", "extend"])
        assert.ok(pages.some(page => page.includes(`!${name}`)), name);
    for (const topic of types.HELP_TOPICS) assert.ok(fmt.splitCard(help.ownHelp(topic)).every(part => part.length < 2000), `${topic}: ${help.ownHelp(topic).length}`);
    assert.ok(fmt.splitCard(help.ownHelp()).every(part => part.length < 2000), String(help.ownHelp().length));
    for (const example of pages.flatMap(page => page.match(/`![^`]+`/g) ?? []).filter(line => !line.includes("<name>"))) {
        const parsed = commands.parseCommand(example.slice(1, -1));
        assert.ok(parsed === null || parsed.ok || parsed.name === "macro", `${example} ${parsed?.reason}`);
    }
});
await test("v6: own commands can only be switched back on while free", async () => {
    Object.assign(globalThis.store, { ownCommands: false, keyholders: keyholder() });
    await freshReplies();
    state.setState(liveFull());
    fromPhone("!set ownCommands on", { channel_id: "900" });
    await wait();
    assert.equal(globalThis.store.ownCommands, false);
    state.setState(types.emptyState());
    fromPhone("!set ownCommands on", { channel_id: "900" });
    await wait();
    assert.equal(globalThis.store.ownCommands, true);
});

await test("v6 review: dropping your vow leaves somebody else's offer alone", () => {
    const k = holder({ restrain: true });
    const offered = run(run(types.emptyState(), "!vow I am yours", k).state, "!collar", k).state;
    assert.ok(run(offered, "!vow off", guest({ restrain: true })).state.pendingCollar);
    assert.equal(run(offered, "!vow off", k).state.pendingCollar, undefined);
});
await test("v6 review: a message that only got an action isn't marked as gagged", async () => {
    Object.assign(globalThis.store, { keyholders: keyholder(), ownCommands: true });
    await freshReplies();
    state.setState({ ...types.emptyState(), actions: ["purrs"] });
    const before = state.getState().log.messages;
    const { msg } = await type("good morning");
    assert.equal(msg.content, "good morning *purrs*");
    assert.equal(state.getState().log.messages, before);
    fromPhone(msg.content, { id: "424242" });
    assert.equal(engine.wasGagged("424242"), false);
    state.setState(types.emptyState());
});
await test("v6: a release line typed in the running plugin unlocks", async () => {
    await freshReplies();
    state.setState({ ...types.emptyState(), lock: liveLock({ releaseLine: "I may come out" }) });
    state.setState({ ...state.getState(), lock: { ...state.getState().lock, releaseLine: "I may come out", remainingMs: 0 } });
    const { result, msg } = await type("I may come out");
    assert.ok(!result?.cancel && msg.content === "I may come out");
    fromPhone("I may come out");
    assert.equal(state.getState().lock, null);
});

// ---- V6.1: a collar is locked unless you chose otherwise while free ----
await test("v6.1: your own commands can't take a keyholder's collar off or open a way to", () => {
    for (const level of ["leather", "custom", "steel"]) {
        const s = collared({ collarStart: NOW, collarLevel: level });
        const off = mineRun(s, "!collar off");
        assert.ok(off.refused && off.state.collar === "7", level);
        assert.match(off.reply, /locked/i);
    }
    const steel = steelOn();
    for (const line of ["!collar leather", "!collar custom", "!build meek", "!build off"])
        assert.equal(mineRun(steel, line).state.collarLevel, "steel", line);
    assert.equal(mineRun(collared({ collarStart: NOW }), "!collar steel").state.collarLevel, "steel", "tighter is fine");
    const lastDay = collared({ collarStart: NOW - 6 * DAY, collarUntil: NOW + HOUR });
    assert.ok(mineRun(lastDay, "!renew 1m").refused, "no shortening it by renewing");
    assert.equal(mineRun({ ...lastDay, restraints: wearingAll("hood") }, "!restrain hood off").state.restraints.hood, false, "the rest is as before");
    assert.equal(mineRun({ ...collared(), collarUnlocked: true }, "!collar off").state.collar, undefined, "switched off, it comes off");
});
await test("v6.1: steel is safeword-proof unless you switched that off", () => {
    const on = run(types.emptyState(), "!collar steel", holder({ restrain: true }));
    assert.equal(on.state.collarProof, true);
    assert.equal(run(on.state, "!safeword").state.collar, "7");
    assert.equal(run(steelOn(), "!safeword").state.collar, "7", "one already on counts too");
    assert.equal(run({ ...steelOn(), proofSteel: false }, "!safeword").state.collar, undefined);
    assert.equal(run(collared(), "!safeword").state.collar, undefined, "leather still comes off with the safeword");
});
await test("v6.1: a collar of your own stays yours to take off", () => {
    const mine = mineRun(types.emptyState(), "!collar steel").state;
    assert.equal(mine.collarProof, false);
    assert.equal(mineRun(mine, "!collar off").state.collar, undefined);
    assert.equal(run(mine, "!safeword").state.collar, undefined);
    const vowed = mineRun(types.emptyState(), "!collar steel", { config: { ...cmdConfig, ownCommands: true, vow: "mine" } }).state;
    assert.equal(actions.closeCollar(vowed, NOW + MINUTE, 7 * DAY).collarProof, false);
});
await test("v6.1: the lock on the collar is only switched while free, and a backup can't drop the holder", async () => {
    Object.assign(globalThis.store, { keyholders: { 8: { ...types.DEFAULT_PERMISSIONS } }, ownCommands: true });
    await freshReplies();
    const saved = takeBackup();
    globalThis.store.keyholders = keyholder();
    state.setState({ ...types.emptyState(), collar: "7", collarUntil: Date.now() + HOUR });
    fromPhone("!set collarLock off", { channel_id: "900" });
    fromPhone("!set proofSteel off", { channel_id: "900" });
    await wait();
    assert.deepEqual([state.getState().collarUnlocked, state.getState().proofSteel], [undefined, undefined]);
    fromPhone("!collar off");
    assert.equal(state.getState().collar, "7");
    assert.ok(applyBackup(saved));
    assert.deepEqual(Object.keys(globalThis.store.keyholders).sort(), ["7", "8"]);
    state.setState(types.emptyState());
    fromPhone("!set collarLock off", { channel_id: "900" });
    await wait();
    assert.equal(state.getState().collarUnlocked, true);
    state.setState(types.emptyState());
});

// ---- V7: toys ----
const toyBoss = holder({ toys: true });
const toyGuest = guest({ toys: true, punish: true });
const toy = (s, line, actor = toyBoss, extra = {}) => run(s, line, actor, extra);
const toysOn = s => (s.toys ?? []).map(t => `${t.name}:${t.strength}:${t.pattern}:${t.by}`);
const anyToyName = /wand|feather|paddle|ice ?cube|candle/i;
const toySetups = ["toys", "toyMeter", "click", "clickLine", "toySurprise", "toyReward", "toyJar"];
const busyToys = (base = types.emptyState()) => ["!toy wand", "!toy surprise 20m", "!toy reward feather", "!toy jar paddle", "!toy clicker", "!clickline here I am", "!teasemeter stop"]
    .reduce((s, line) => toy(s, line).state, base);

await test("v7: !toy reads a toy, a strength, a time and a pattern", () => {
    const read = line => commands.parseCommand(line);
    const c = read("!toy wand 3 5m wave").command;
    assert.deepEqual([c.name, c.toyName, c.strength, c.durationMs, c.pattern, c.text], ["toy", "wand", 3, 5 * MINUTE, "wave", undefined]);
    assert.equal(read("!toy").command.toyName, undefined);
    assert.equal(read("!toy stop").command.action, "stop");
    assert.equal(read("!toy <@1> feather").command.target, "1");
    const s = read("!toy surprise 20m 18:00-23:00").command;
    assert.deepEqual([s.action, s.durationMs, s.hours], ["surprise", 20 * MINUTE, "18:00-23:00"]);
    assert.equal(read("!toy surprise off").command.toggle, false);
    assert.deepEqual([read("!toy reward feather").command.action, read("!toy reward feather").command.toyName], ["reward", "feather"]);
    assert.equal(read("!toy jar off").command.toggle, false);
    assert.equal(read("!toy mystery 3m").command.action, "mystery");
    // a name of your own is speech, like any other words in a command
    assert.equal(read("!toy tickler").command.text, "tickler");
    for (const bad of ["!toy wand 9", "!toy wand paddle", "!toy stop now", "!toy surprise", "!toy reward", "!toy surprise 20m often", "!toy wand http://x.y"])
        assert.equal(read(bad).ok, false, bad);
});
await test("v7: toys need their own permission, which starts off", () => {
    assert.equal(types.DEFAULT_PERMISSIONS.toys, false);
    assert.ok(run(types.emptyState(), "!toy wand", holder({ punish: true, restrain: true })).refused);
    const on = toy(types.emptyState(), "!toy wand 3 5m wave");
    assert.deepEqual(toysOn(on.state), ["wand:3:wave:7"]);
    assert.equal(on.state.toys[0].until, NOW + 5 * MINUTE);
    const plain = toy(types.emptyState(), "!toy paddle").state.toys[0];
    assert.deepEqual([plain.strength, plain.pattern, plain.until - NOW], [2, "steady", 5 * MINUTE]);
    assert.equal(toy(types.emptyState(), "!toy wand 2h").state.toys[0].until, NOW + 30 * MINUTE);
    assert.match(toy(on.state, "!toy").reply, /wand/i);
});
await test("v7: three toys at most, one of a name for each sender", () => {
    let s = types.emptyState();
    for (const line of ["!toy wand", "!toy feather", "!toy wand 5"]) s = toy(s, line).state;
    assert.deepEqual(s.toys.map(t => `${t.name}:${t.strength}`).sort(), ["feather:2", "wand:5"]);
    s = toy(s, "!toy candle", toyGuest).state;
    assert.equal(s.toys.length, 3);
    assert.ok(toy(s, "!toy icecube", toyGuest).refused);
    assert.ok(toy(types.emptyState(), "!toy tickler").refused, "nothing by that name");
});
await test("v7: keyholders stop their own toys, the collar's holder all of them", () => {
    const two = toy(toy(collared({ collarStart: NOW }), "!toy wand").state, "!toy feather", toyGuest).state;
    assert.deepEqual(toy(two, "!toy stop", toyGuest).state.toys.map(t => t.name), ["wand"]);
    assert.equal(toy(two, "!toy stop").state.toys, undefined);
});
await test("v7: your own !toy stop works whatever else holds you", () => {
    const corner = { timed: [{ type: "corner", until: NOW + HOUR, source: "command" }] };
    for (const extra of [{}, { safewordOff: true }, { restraints: wearingAll("straitjacket") }, corner, { lock: locked().lock }]) {
        const stopped = run({ ...busyToys(), ...extra }, "!toy stop", me, { config: { ...cmdConfig, ownCommands: false } });
        assert.ok(!stopped.refused, JSON.stringify(Object.keys(extra)));
        assert.deepEqual(toySetups.filter(key => stopped.state[key] !== undefined), []);
    }
});
await test("v7: safeword, hard release and a collar running out clear every toy", () => {
    const busy = busyToys();
    assert.deepEqual(toySetups.filter(key => busy[key] === undefined), []);
    const gone = s => assert.deepEqual(toySetups.filter(key => s[key] !== undefined), []);
    gone(run(busy, "!safeword").state);
    gone(lock.tickState({ ...busy, lock: locked().lock }, NOW + 25 * HOUR, 0));
    gone(lock.tickState({ ...busy, collar: "7", collarUntil: NOW + HOUR, collarStart: NOW }, NOW + 2 * HOUR, 0));
});
await test("v7: under a holder-only collar others add toys but change nobody else's", () => {
    const s = toy(steelOn(), "!toy surprise 20m").state;
    assert.deepEqual(toy(s, "!toy wand", toyGuest).state.toys.map(t => t.by), ["8"]);
    assert.ok(toy(s, "!toy surprise off", toyGuest).refused);
    assert.ok(toy(s, "!toy surprise 5m", toyGuest).refused);
    assert.ok(!toy(steelOn(), "!toy surprise 20m", toyGuest).refused);
    // with no such collar a setup is still its owner's to turn off
    assert.ok(toy(toy(types.emptyState(), "!toy reward wand").state, "!toy reward off", toyGuest).refused);
    assert.equal(toy(toy(types.emptyState(), "!toy reward wand", toyGuest).state, "!toy reward off", toyGuest).state.toyReward, undefined);
});
await test("v7: a mystery toy is named only when it ends", () => {
    const started = toy(types.emptyState(), "!toy mystery 3m");
    assert.equal(started.state.toys[0].mystery, true);
    assert.ok(!anyToyName.test(started.reply), started.reply);
    assert.ok(!anyToyName.test(help.statusCard(started.state, here, NOW)));
    const ended = toyTick.tickToys(started.state, NOW + 4 * MINUTE, { rng: () => 0.9 });
    assert.equal(ended.state.toys, undefined);
    assert.match(ended.events.map(e => e.text).join(" "), anyToyName);
});
await test("v7: a keyholder can make a toy of their own", () => {
    const made = toy(types.emptyState(), "!maketoy tickler purr jitter tee hee, stop it");
    assert.deepEqual(made.state.customToys, [{ name: "tickler", sound: "purr", effect: "jitter", words: ["tee hee", "stop it"], by: "7" }]);
    assert.ok(!/tickler|tee hee/.test(made.reply), made.reply);
    const on = toy(made.state, "!toy tickler 4");
    assert.equal(on.state.toys[0].name, "tickler");
    assert.ok(!on.reply.includes("tickler"), on.reply);
    assert.equal(toy(made.state, "!maketoy tickler off").state.customToys.length, 0);
    assert.ok(toy(made.state, "!maketoy tickler off", toyGuest).refused, "not theirs");
    assert.equal(run(made.state, "!safeword").state.customToys.length, 1, "kept, like a saved outfit");
    for (const bad of ["!maketoy wand buzz pulse hi", "!maketoy a buzz pulse hi", "!maketoy tickler buzz pulse !safeword",
        "!maketoy tickler buzz pulse see http://x.y", "!maketoy tickler bang pulse hi", "!maketoy tickler buzz pulse"])
        assert.equal(commands.parseCommand(bad).ok, false, bad);
    let full = types.emptyState();
    for (const letter of "abcdefghijkl") full = toy(full, `!maketoy toy${letter} buzz pulse hi`).state;
    assert.ok(toy(full, "!maketoy onemore buzz pulse hi").refused);
});
await test("v7: a click is answered with the line in time, and streaks count", () => {
    const set = toy(types.emptyState(), "!clickline I am listening");
    assert.ok(!set.reply.includes("listening"));
    const click = toy(set.state, "!toy clicker 20s");
    assert.deepEqual(click.state.click, { by: "7", channelId: "100", until: NOW + 20_000 });
    assert.ok(!click.reply.includes("listening"));
    assert.ok(toy(click.state, "!toy clicker").refused);
    assert.ok(toys.clickDue(click.state, here, "i am listening", NOW));
    assert.ok(!toys.clickDue(click.state, { channelId: "200" }, "I am listening", NOW));
    assert.ok(!toys.clickDue(click.state, here, "I am listening", NOW + MINUTE));
    const answered = toys.answerClick(click.state);
    assert.deepEqual([answered.click, answered.clickStreak], [undefined, { now: 1, best: 1 }]);
    const late = toyTick.tickToys({ ...answered, click: click.state.click }, NOW + MINUTE, { rng: () => 0.5 });
    assert.deepEqual([late.state.click, late.state.clickStreak], [undefined, { now: 0, best: 1 }]);
    // it goes out as typed, whatever gag is on
    assert.equal(out({ ...gagged(), ...click.state, soft: gagged().soft }, "I am listening").action, "pass");
    // with no line of the keyholder's there is a plain one
    assert.ok(toys.clickDue(toy(types.emptyState(), "!toy clicker").state, here, toys.CLICK_LINE, NOW));
});
await test("v7: patterns change the strength over time", () => {
    const running = pattern => ({ name: "wand", strength: 4, pattern, from: NOW, until: NOW + HOUR, by: "7" });
    const at = (pattern, ms, signals) => toys.toyLevel(running(pattern), NOW + ms, signals);
    assert.equal(at("steady", 5000), 4);
    assert.deepEqual([at("pulse", 0), at("pulse", 1500), at("pulse", 2000)], [4, 0, 4]);
    const wave = [0, 2000, 4000, 6000].map(ms => at("wave", ms));
    assert.ok(wave[2] > wave[0] && wave.every(v => v > 0 && v <= 4), String(wave));
    assert.ok(at("tease", 11_000) > at("tease", 1000));
    assert.equal(at("tease", 15_000), 0);
    const random = [0, 3000, 6000, 9000, 12_000].map(ms => at("random", ms));
    assert.deepEqual(random, [0, 3000, 6000, 9000, 12_000].map(ms => at("random", ms)));
    assert.ok(new Set(random).size > 1 && random.every(v => v >= 1 && v <= 4), String(random));
    const talking = ids => ({ speaking: new Set(ids), me: "1" });
    assert.deepEqual([at("voice", 0, talking(["7"])), at("voice", 0, talking(["1"])), at("mic", 0, talking(["1"])), at("mic", 0, talking(["7"]))], [4, 0, 4, 0]);
    assert.deepEqual([at("typing", 5000, { typedAt: NOW + 4500 }), at("typing", 9000, { typedAt: NOW + 4500 })], [4, 0]);
    assert.deepEqual([at("still", 5000, { typedAt: NOW + 4500 }), at("still", 9000, { typedAt: NOW + 4500 })], [0, 4]);
    assert.equal(toys.toyLevel(running("steady"), NOW + 2 * HOUR), 0, "over");
});

const keyPlace = { channelId: "900", keyholderDm: true, dmWith: "7" };
const toyConfig = { ...config, keyholders: ["7"], toyWords: true };
const SAID_TOY = "I would like to sit down now please, see https://example.com/page <@7> and `some code here`";
const tickAt = (s, at, extra = {}) => toyTick.tickToys(s, at, { rng: () => 0.2, ...extra });

await test("v7: words stutter and gasp while a toy runs, only where that's allowed", () => {
    const s = toy(types.emptyState(), "!toy icecube 5").state;
    const say = (content = SAID_TOY, place = keyPlace, extra = {}, cfg = toyConfig, now = NOW) =>
        outgoing.processOutgoing(s, { place, content, now, ...extra }, cfg);
    const got = say();
    assert.deepEqual([got.action, got.tagOnly], ["gag", true]);
    assert.notEqual(got.content, SAID_TOY);
    for (const kept of ["https://example.com/page", "<@7>", "`some code here`"]) assert.ok(got.content.includes(kept), kept);
    assert.equal(say().content, got.content, "the same words come out the same");
    const quiet = {
        "an ordinary channel": say(SAID_TOY, here),
        "an adult channel not allowed": say(SAID_TOY, { ...here, nsfw: true }),
        "switched off": say(SAID_TOY, keyPlace, {}, { ...toyConfig, toyWords: false }),
        "a shared screen": say(SAID_TOY, keyPlace, {}, { ...toyConfig, toysPaused: true }),
        "an excluded place": say(SAID_TOY, keyPlace, {}, { ...toyConfig, excluded: ["900"] }),
        "no toy left": say(SAID_TOY, keyPlace, {}, toyConfig, NOW + HOUR),
        "an edit": say(SAID_TOY, keyPlace, { isEdit: true, previousContent: "x" }),
        "a command": say("!toy stop"),
        "a slash line": say("/shrug hello there")
    };
    for (const [why, decision] of Object.entries(quiet)) assert.equal(decision.action, "pass", why);
    assert.equal(say(SAID_TOY, { ...here, nsfw: true }, {}, { ...toyConfig, toyWordsNsfw: true }).action, "gag");
});
await test("v7: buzzy speech rides on a gagged message and keeps the required ending", () => {
    const worn = { ...gagged({ layers: [], intensity: 1 }), keyRules: { forbidden: [], ending: "sir" } };
    const s = toy(worn, "!toy wand 5").state;
    const got = outgoing.processOutgoing(s, { place: { ...here, keyholderDm: true }, content: "may I stay here a little longer sir", now: NOW }, toyConfig);
    assert.ok(got.action === "gag" && !got.tagOnly);
    assert.match(got.content, /sir(__)?$/);
    assert.match(got.content, /mmm|nnh|ahh|(\p{L})-\1/u);
});
await test("v7: toys work as punishments, and a keyholder needs both permissions", () => {
    const both = holder({ punish: true, toys: true });
    assert.ok(run(locked(), "!punish wand", holder({ punish: true })).refused);
    assert.ok(run(types.emptyState(), "!wheel feather", holder({ punish: true })).refused);
    assert.ok(run(types.emptyState(), "!deck candle", holder({ rules: true })).refused);
    const hit = run(locked(), "!punish 10m wand paddle", both).state;
    assert.deepEqual(hit.toys.map(t => [t.name, t.source, t.strength]), [["wand", "punishment", 2], ["paddle", "punishment", 2]]);
    assert.equal(hit.lock.effects.length, 0);
    assert.equal(run(hit, "!forgive", holder({ adjust: true })).state.toys, undefined);
    const wheel = run(types.emptyState(), "!wheel feather", both).state;
    assert.equal(run(wheel, "!wheel", both).state.toys[0].name, "feather");
    const ladder = locked({ penalties: rulesWith({ effect: "ladder", ladder: "1: candle" }) });
    assert.equal(penalties.addPenalty(ladder, "ungag", NOW, () => 0.1).state.toys[0].name, "candle");
    for (let i = 0; i < 100; i++) {
        const random = penalties.addPenalty(locked({ penalties: rulesWith({ effect: "random" }) }), "ungag", NOW, () => i / 100);
        assert.equal(random.state.toys, undefined, String(i));
    }
});
await test("v7: an approved task and a full jar set off the toy chosen for them", () => {
    const set = toy(toy(locked(), "!toy reward feather").state, "!toy jar paddle").state;
    const tasked = run(set, "!task 5m tidy", holder({ adjust: true })).state;
    const approved = run(run(tasked, "!done").state, "!approve", holder({ adjust: true })).state;
    assert.deepEqual(approved.toys.map(t => [t.name, t.source]), [["feather", "reward"]]);
    const jarred = penalties.addPenalty({ ...set, jar: { every: 1, count: 0 } }, "ungag", NOW, () => 0.1).state;
    assert.deepEqual(jarred.toys.map(t => [t.name, t.source, t.strength]), [["paddle", "jar", 3]]);
});
await test("v7: the tease meter fills while toys run and brings what the keyholder chose", () => {
    const both = holder({ toys: true, punish: true });
    assert.ok(toy(types.emptyState(), "!teasemeter blindfold").refused, "a punishment needs punish too");
    let s = toy(toy(types.emptyState(), "!teasemeter blindfold", both).state, "!toy wand 3 30m", both).state;
    const events = [];
    const until = (end, extra) => {
        for (let at = NOW + 10_000; at <= end; at += 10_000) {
            if (at <= (s.toyMeter?.at ?? 0)) continue;
            const result = tickAt(s, at, extra);
            s = result.state;
            events.push(...result.events);
        }
    };
    until(NOW + 5 * MINUTE);
    assert.equal(s.toyMeter.fill, 3 * 5 * MINUTE);
    until(NOW + 6 * MINUTE, { paused: true });
    assert.equal(s.toyMeter.fill, 3 * 5 * MINUTE, "nothing fills while the screen is shared");
    until(NOW + 11 * MINUTE);
    assert.equal(events.length, 1);
    assert.match(events[0].text, /full/);
    assert.ok(s.timed.some(e => e.restraint === "blindfold"));
    assert.equal(s.toyMeter.fill, 0);
    let stopped = toy(toy(types.emptyState(), "!teasemeter stop").state, "!toy wand 5 30m").state;
    for (let at = NOW + 10_000; at <= NOW + 7 * MINUTE; at += 10_000) stopped = tickAt(stopped, at).state;
    assert.equal(stopped.toys, undefined);
});
await test("v7: surprise toys come during a lock, inside their hours", () => {
    const set = toy(locked(), "!toy surprise 20m").state;
    const due = set.toySurprise.next;
    assert.ok(due > NOW + 10 * MINUTE && due <= NOW + 30 * MINUTE);
    assert.equal(tickAt(set, NOW + MINUTE).state, set, "nothing before it's due");
    const came = tickAt(set, due).state;
    assert.equal(came.toys[0].source, "surprise");
    assert.ok(came.toys[0].until - due >= MINUTE / 2 && came.toys[0].until - due <= 2 * MINUTE);
    assert.ok(came.toySurprise.next > due);
    assert.equal(tickAt({ ...set, lock: null }, due).state.toys, undefined);
    assert.equal(tickAt(set, due, { paused: true }).state.toys, undefined);
    const noon = new Date(2027, 0, 5, 12, 0).getTime();
    const evenings = at => tickAt({ ...set, toySurprise: { ...set.toySurprise, hours: "20:00-23:00", next: at } }, at).state.toys;
    assert.equal(evenings(noon), undefined);
    assert.equal(evenings(noon + 9 * HOUR).length, 1);
});
await test("v7: the paddle and candle leave marks that fade", () => {
    let s = toy(types.emptyState(), "!toy paddle 3 5m").state;
    s = tickAt(s, NOW).state;
    assert.deepEqual(s.toyMarks, [{ kind: "paddle", at: NOW }]);
    assert.equal(tickAt(s, NOW + 10_000).state, s);
    for (let at = NOW + 20_000; at <= NOW + 4 * MINUTE; at += 20_000) s = tickAt(s, at).state;
    assert.equal(s.toyMarks.length, 6);
    assert.equal(tickAt(s, NOW + 20 * MINUTE).state.toyMarks, undefined);
});
await test("v7: taking a keyholder's toys away ends what they set going", () => {
    const busy = busyToys();
    assert.equal(toys.pruneToys(busy, () => true), busy);
    const cut = toys.pruneToys(busy, by => by !== "7");
    assert.deepEqual(toySetups.filter(key => cut[key] !== undefined), []);
});

await test("v7 review: a wheel spun without the toys permission never lands a toy", () => {
    const both = holder({ punish: true, toys: true });
    const filled = run(types.emptyState(), "!wheel feather hood", both).state;
    const spun = run(filled, "!wheel", guest({ punish: true }), { rng: () => 0 }).state;
    assert.equal(spun.toys, undefined);
    assert.ok(spun.timed.some(e => e.restraint === "hood"));
    const only = run(types.emptyState(), "!wheel feather", both).state;
    assert.ok(run(only, "!wheel", guest({ punish: true })).refused);
    assert.equal(run(only, "!wheel", guest({ punish: true, toys: true })).state.toys[0].name, "feather");
});
await test("v7 review: losing a permission ends what rested on it", () => {
    const both = holder({ toys: true, punish: true });
    const s = toy(toy(types.emptyState(), "!teasemeter blindfold", both).state, "!toy reward wand").state;
    const noPunish = toys.pruneToys(s, (by, permission) => permission === "toys");
    assert.ok(noPunish.toyMeter === undefined && noPunish.toyReward);
    const stops = toy(types.emptyState(), "!teasemeter stop").state;
    assert.equal(toys.pruneToys(stops, (by, permission) => permission === "toys"), stops);
    // a toy handed out as a punishment is still theirs
    const handed = run(locked(), "!punish wand", both).state;
    assert.deepEqual(handed.toys.map(t => t.by), ["7"]);
    assert.equal(toys.pruneToys(handed, () => false).toys, undefined);
    const spun = run(run(types.emptyState(), "!wheel candle", both).state, "!wheel", both).state;
    assert.equal(toys.pruneToys(spun, () => false).toys, undefined);
    // one from your own ladder isn't
    const ladder = penalties.addPenalty(locked({ penalties: rulesWith({ effect: "candle" }) }), "ungag", NOW, () => 0.1).state;
    assert.equal(toys.pruneToys(ladder, () => false), ladder);
    const decked = { ...types.emptyState(), wheel: ["wand", "hood"], deck: ["candle"] };
    const stripped = toys.pruneToys(decked, () => false, true);
    assert.deepEqual([stripped.wheel, stripped.deck], [["hood"], undefined]);
    assert.equal(toys.pruneToys(decked, () => false), decked);
});

await test("v7 review: you can't give yourself words that get past your gag", () => {
    assert.ok(mineRun(types.emptyState(), "!clickline let me out").refused);
    assert.ok(mineRun(types.emptyState(), "!toy clicker").refused);
    const made = mineRun(gagged({ layers: [], intensity: 1 }), "!maketoy mine buzz pulse zebra").state;
    const running = mineRun(made, "!toy mine 5").state;
    assert.equal(running.toys[0].name, "mine");
    const said = state => Array.from({ length: 40 }, (_, i) => outgoing.processOutgoing(state,
        { place: { ...here, keyholderDm: true }, content: `please may I say a little more now ${i}`, now: NOW }, toyConfig).content);
    assert.ok(!said(running).some(content => content.includes("zebra")), "not into gagged words");
    assert.ok(said({ ...running, soft: [] }).some(content => content.includes("zebra")), "free, they're just yours");
});

const later = ms => new Promise(resolve => setTimeout(resolve, ms));
const overlay = effect => globalThis.elements.find(el => String(el.className).includes(`vc-voicebox-toy-${effect}`));
const key = () => globalThis.keys.forEach(listener => listener({
    key: "a", target: { closest: () => ({ textContent: "a" }) }, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {}
}));
const toyRoom = async () => {
    Object.assign(globalThis.store, { keyholders: { 7: { ...types.DEFAULT_PERMISSIONS, toys: true } }, ownCommands: true, excludedPlaces: "" });
    await freshReplies();
    state.setState(types.emptyState());
};

await test("v7: a running toy shows and hums, holds still while you share, and !toy stop ends it at once", async () => {
    await toyRoom();
    globalThis.tones.splice(0);
    incoming("!toy wand 4 5m", "7");
    await later(30);
    assert.equal(state.getState().toys[0].name, "wand");
    assert.ok(overlay("pulse"));
    assert.ok(globalThis.tones.length, "it hums");
    globalThis.streaming = { channelId: "200" };
    await later(260);
    assert.equal(overlay("pulse"), undefined);
    globalThis.streaming = undefined;
    await later(260);
    assert.ok(overlay("pulse"));
    globalThis.store.excludedPlaces = "100";
    await later(260);
    assert.equal(overlay("pulse"), undefined);
    globalThis.store.excludedPlaces = "";
    globalThis.store.toyEffects = false;
    await later(260);
    assert.equal(overlay("pulse"), undefined);
    globalThis.store.toyEffects = true;
    const { result, msg } = await type("!toy stop");
    assert.ok(!result?.cancel && msg.content === "!toy stop");
    assert.equal(state.getState().toys, undefined, "before it's even sent");
    await later(30);
    assert.equal(overlay("pulse"), undefined);
});
/** an overlay that can be seen: one waiting for its cue stays, see-through, so nothing flashes */
const showing = effect => Number(overlay(effect)?.style.opacity ?? 0) > 0;
await test("v7: voice and typing toys follow your call and your keys", async () => {
    await toyRoom();
    globalThis.call = "200";
    incoming("!toy icecube 3 5m voice", "7");
    await later(30);
    assert.ok(!showing("frost"));
    plugin.flux.SPEAKING({ userId: "7", speakingFlags: 1, context: "default" });
    await later(30);
    assert.ok(showing("frost"));
    const frost = overlay("frost");
    plugin.flux.SPEAKING({ userId: "7", speakingFlags: 0, context: "default" });
    await later(30);
    assert.ok(!showing("frost"));
    assert.equal(overlay("frost"), frost, "it fades out instead of being taken away");
    globalThis.call = null;
    incoming("!toy candle 3 5m typing", "7");
    await later(30);
    assert.ok(!showing("glow"));
    key();
    await later(260);
    assert.ok(showing("glow"));
    plugin.stop();
    assert.equal(state.getState().toys, undefined, "switched off, nothing runs on");
    assert.equal(overlay("glow"), undefined);
    await plugin.start();
});
await test("v7 review: a toy that stops and starts keeps its hum and its beat", async () => {
    await toyRoom();
    globalThis.call = "200";
    globalThis.tones.splice(0);
    incoming("!toy wand 4 5m voice", "7");
    await later(30);
    for (const flags of [1, 0, 1, 0, 1]) plugin.flux.SPEAKING({ userId: "7", speakingFlags: flags, context: "default" });
    await later(30);
    assert.equal(globalThis.tones.filter(pitch => pitch === 40).length, 1, "one hum, turned up and down");
    const beat = overlay("pulse").style.animationDuration;
    globalThis.call = null;
    incoming("!toy wand 4 5m wave", "7");
    await later(30);
    const first = overlay("pulse").style.animationDuration;
    await later(460);
    assert.equal(overlay("pulse").style.animationDuration, first, "the beat follows the strength, not each moment");
    assert.equal(first, beat);
    await type("!toy stop");
});
await test("v7 review: a full meter set to stop ends what runs, not what's planned", () => {
    let s = toy(toy(toy(types.emptyState(), "!teasemeter stop").state, "!toy surprise 20m").state, "!toy wand 5 30m").state;
    s = { ...s, toySurprise: { ...s.toySurprise, next: NOW + HOUR } };
    for (let at = NOW + 10_000; at <= NOW + 7 * MINUTE; at += 10_000) s = tickAt(s, at).state;
    assert.equal(s.toys, undefined);
    assert.ok(s.toySurprise && s.toyMeter);
});
await test("v7 review: revoking a keyholder's toys ends them at once", async () => {
    await toyRoom();
    incoming("!toy wand 3 5m", "7");
    incoming("!toy jar paddle", "7");
    await later(30);
    assert.ok(state.getState().toys && state.getState().toyJar);
    fromPhone("!revoke <@7> toys", { channel_id: "900" });
    await later(30);
    assert.deepEqual([state.getState().toys, state.getState().toyJar], [undefined, undefined]);
});
await test("v7: a click is answered by the line, wherever you type it", async () => {
    await toyRoom();
    incoming("!toy clicker 1m", "7");
    await later(30);
    const { msg } = await type(toys.CLICK_LINE);
    assert.equal(msg.content, toys.CLICK_LINE);
    fromPhone(msg.content);
    assert.deepEqual([state.getState().click, state.getState().clickStreak], [undefined, { now: 1, best: 1 }]);
    incoming("!toy clicker 1m", "7");
    await later(30);
    fromPhone(toys.CLICK_LINE);
    assert.equal(state.getState().clickStreak.now, 2);
    state.setState(types.emptyState());
});
await test("v7: paddle and candle marks are drawn on your picture and fade away", () => {
    const marked = { ...types.emptyState(), toyMarks: [{ kind: "paddle", at: NOW }, { kind: "candle", at: NOW + MINUTE }] };
    const fresh = picture(marked, { now: NOW + MINUTE });
    assert.ok(has(fresh, "mark-paddle") && has(fresh, "mark-candle"));
    assert.equal(picture(marked, { now: NOW + 20 * MINUTE }), null);
});

// ---- V7: a real device, against a stand-in Intiface ----
const sockets = [];
class FakeSocket {
    readyState = 0;
    sent = [];
    constructor(url) { this.url = url; sockets.push(this); }
    send(data) { this.sent.push(...JSON.parse(data)); }
    close() { this.readyState = 3; this.onclose?.(); }
    receive(message) { this.onmessage?.({ data: JSON.stringify([message]) }); }
    /** what Intiface says to a client that has just arrived */
    open() {
        this.readyState = 1;
        this.onopen?.();
        this.receive({ ServerInfo: { Id: 1, ServerName: "Intiface", MessageVersion: 3, MaxPingTime: 0 } });
        this.receive({
            DeviceList: {
                Id: 2, Devices: [{
                    DeviceName: "Test toy", DeviceIndex: 0, DeviceMessages: {
                        ScalarCmd: [{ StepCount: 20, ActuatorType: "Vibrate" }, { StepCount: 20, ActuatorType: "Constrict" }], StopDeviceCmd: {}
                    }
                }]
            }
        });
        return this;
    }
    names() { return this.sent.map(message => Object.keys(message)[0]); }
    moves() { return this.sent.filter(m => m.ScalarCmd).map(m => m.ScalarCmd.Scalars); }
    last() { return this.names().filter(name => name === "ScalarCmd" || name === "StopAllDevices").at(-1); }
}
Object.defineProperty(globalThis, "WebSocket", { value: FakeSocket, configurable: true, writable: true });
const deviceRoom = async (extra = {}) => {
    await toyRoom();
    Object.assign(globalThis.store, { toyDevice: true, toyDeviceUrl: "ws://127.0.0.1:12345", toyDeviceStrength: 40, toyDeviceMinutes: 10, ...extra });
    sockets.splice(0);
};

await test("v7: the real device stays untouched until you switch it on, and only this computer is asked", async () => {
    await deviceRoom({ toyDevice: false });
    incoming("!toy wand 5", "7");
    await later(260);
    assert.equal(sockets.length, 0);
    for (const address of ["ws://example.com:12345", "ws://127.0.0.1.evil.example:12345", "http://127.0.0.1:12345", "ws://localhost@example.com"])
        assert.equal(device.localAddress(address), null, address);
    for (const address of ["ws://127.0.0.1:12345", "ws://localhost:12345/", " ws://127.0.0.1:12345 "]) assert.ok(device.localAddress(address), address);
    globalThis.store.toyDeviceUrl = "ws://example.com:12345";
    globalThis.store.toyDevice = true;
    await later(260);
    assert.equal(sockets.length, 0);
    await type("!toy stop");
});
await test("v7: a toy moves only the vibration, never above your cap, and every way of stopping stops it", async () => {
    await deviceRoom();
    incoming("!toy wand 5 5m", "7");
    await later(260);
    assert.equal(sockets.length, 1);
    const [socket] = sockets;
    assert.equal(socket.url, "ws://127.0.0.1:12345");
    socket.open();
    assert.equal(socket.sent[0].RequestServerInfo.MessageVersion, 3);
    // the runner moves the device on its own beat: wait for that, not for a guessed time
    for (let waited = 0; !socket.moves().length && waited < 3000; waited += 20) await later(20);
    assert.deepEqual(socket.moves().at(-1), [{ Index: 0, Scalar: 0.4, ActuatorType: "Vibrate" }]);
    globalThis.streaming = { channelId: "200" };
    await later(260);
    assert.equal(socket.last(), "StopAllDevices");
    globalThis.streaming = undefined;
    await later(260);
    assert.equal(socket.last(), "ScalarCmd");
    await type("!toy stop");
    await later(30);
    assert.equal(socket.last(), "StopAllDevices");
    incoming("!toy wand 5", "7");
    await later(260);
    fromPhone("!safeword");
    await later(30);
    assert.equal(socket.last(), "StopAllDevices");
    incoming("!toy wand 5", "7");
    await later(260);
    globalThis.store.toyDevice = false;
    await later(260);
    assert.equal(socket.last(), "StopAllDevices");
    assert.equal(socket.readyState, 3);
    globalThis.store.toyDevice = true;
    await later(260);
    const next = sockets.at(-1).open();
    await later(260);
    assert.equal(next.moves().length, 0, "switched on again, an old toy doesn't move it");
    incoming("!toy feather 5", "7");
    await later(260);
    assert.ok(next.moves().length);
    plugin.stop();
    assert.equal(next.last(), "StopAllDevices");
    assert.equal(next.readyState, 3);
    await plugin.start();
    globalThis.store.toyDevice = false;
});
await test("v7: while the device may move, a background beat keeps a hidden window's clock honest", async () => {
    const beats = [];
    globalThis.Worker = class { constructor(url) { this.url = url; this.over = false; beats.push(this); } terminate() { this.over = true; } };
    await deviceRoom({ toyDevice: false });
    incoming("!toy wand 3", "7");
    await later(30);
    assert.equal(beats.length, 0, "no device, no beat");
    await type("!toy stop");
    globalThis.store.toyDevice = true;
    incoming("!toy wand 3", "7");
    await later(30);
    assert.equal(beats.length, 1);
    assert.equal(typeof beats[0].onmessage, "function");
    await type("!toy stop");
    await later(30);
    assert.equal(beats[0].over, true);
    delete globalThis.Worker;
    globalThis.store.toyDevice = false;
});
await test("v7: after its longest run, or a lost connection, only a new toy moves the device", async () => {
    await deviceRoom({ toyDeviceMinutes: 1 });
    device.stopDevice();
    const start = Date.now() + 1000;
    const playing = from => [{ toy: { name: "wand", strength: 5, pattern: "steady", from, until: from + HOUR, by: "7", source: "command" }, level: 5 }];
    device.driveDevice(playing(start), start);
    const socket = sockets.at(-1).open();
    device.driveDevice(playing(start), start + 500);
    assert.equal(socket.last(), "ScalarCmd");
    device.driveDevice(playing(start), start + MINUTE + 600);
    assert.equal(socket.last(), "StopAllDevices");
    const moves = socket.moves().length;
    device.driveDevice(playing(start), start + MINUTE + 2000);
    assert.equal(socket.moves().length, moves, "the same toy stays still");
    device.driveDevice(playing(start + MINUTE + 3000), start + MINUTE + 3200);
    assert.equal(socket.moves().length, moves + 1);
    assert.match(device.deviceStatus(), /Test toy/);
    socket.close();
    device.driveDevice(playing(start + MINUTE + 3000), start + 3 * MINUTE);
    const again = sockets.at(-1).open();
    device.driveDevice(playing(start + MINUTE + 3000), start + 3 * MINUTE + 500);
    assert.equal(again.moves().length, 0);
    assert.notEqual(again, socket);
    device.stopDevice();
    globalThis.store.toyDevice = false;
});

await test("v7: the keyholder's remote writes toy commands that read back", () => {
    const line = (pick, choices = {}) => `!toy <@1> ${toys.toyArgs(pick, { strength: "3", pattern: "wave", time: "5m", words: "", ...choices })}`.trim();
    const read = (...args) => commands.parseCommand(line(...args));
    assert.deepEqual([read("wand").command.toyName, read("wand").command.strength, read("wand").command.pattern], ["wand", 3, "wave"]);
    assert.equal(read("wand", { pattern: "steady", time: "" }).command.durationMs, undefined);
    assert.equal(read("clicker", { time: "30s" }).command.durationMs, 30_000);
    assert.equal(read("mystery").command.action, "mystery");
    assert.equal(read("custom", { words: "tickler" }).command.toyName, "tickler");
    assert.equal(read("stop").command.action, "stop");
    assert.equal(read("surprise", { time: "20m", words: "18:00-23:00" }).command.hours, "18:00-23:00");
    assert.equal(read("surprise", { words: "off" }).command.toggle, false);
    assert.equal(read("reward", { words: "feather" }).command.toyName, "feather");
    assert.equal(read("jar", { words: "off" }).command.toggle, false);
});
/** every element in a drawn tree, components left as they are */
const elementsIn = node => Array.isArray(node) ? node.flatMap(elementsIn)
    : node?.props ? [node, ...elementsIn(node.props.children)] : [];
await test("v7: the panel's Toys page stops everything and takes a made toy away", async () => {
    await toyRoom();
    incoming("!toy wand 3", "7");
    incoming("!maketoy tickler purr jitter hee", "7");
    await later(30);
    const draw = () => elementsIn(ToysTab({ state: state.getState(), now: Date.now() }));
    // a section is a component of its own, so its contents are drawn through it
    const all = () => draw().flatMap(el => typeof el.type === "function" ? [el, ...elementsIn(el.type(el.props))] : [el]);
    const button = label => all().find(el => el.props.onClick && String(el.props.children).includes(label));
    button("Stop every toy").props.onClick();
    assert.equal(state.getState().toys, undefined);
    button("Remove").props.onClick();
    assert.equal(state.getState().customToys, undefined);
});
await test("v7: version, help page and your own help name the toys", () => {
    assert.equal(types.VERSION, "10.7");
    const page = help.ownHelp("toys");
    assert.ok(page.length < 2000, String(page.length));
    assert.match(page, /!toy stop/);
    assert.match(page, /toyDevice/);
    assert.match(allOwnHelp(), /!toy stop/);
});

await test("v7 review: a strike from somebody without toys leaves the jar's toy and your rules' toy theirs", () => {
    const set = toy(locked({ penalties: rulesWith({ effect: "candle" }) }), "!toy jar paddle").state;
    const struck = run({ ...set, jar: { every: 1, count: 0 } }, "!punish 5m hood", guest({ punish: true })).state;
    assert.deepEqual(struck.toys.map(t => [t.name, t.by, !!t.given]), [["candle", "", false], ["paddle", "7", false]]);
    assert.equal(toys.pruneToys(struck, by => by === "7"), struck);
});

// ---- V7.1: your own commands don't get your words past what holds you ----
const heldBy = (extra = {}) => gagged({ layers: ["muffled"], intensity: 5, ...extra });
const silencedOnly = () => ({ ...types.emptyState(), restraints: wearingAll("silenced") });

await test("v7.1: you can't choose words that get past a gag, free or not", () => {
    for (const line of ["!ending let me out", "!opening please listen", "!keep hello there", "!gagrule e=e", "!phrase i want out",
        "!kneel 10m i want out", "!releaseline i want out"]) {
        for (const base of [types.emptyState(), heldBy(), locked()]) {
            const result = mineRun(base, line);
            assert.ok(result.refused, line);
            assert.deepEqual(result.state, base, line);
            assert.match(result.reply, /keyholders/, line);
        }
    }
    // taking one away is as before, and your keyholders' own still work
    const had = { ...types.emptyState(), keyRules: { forbidden: [], ending: "sir" } };
    assert.equal(mineRun(had, "!ending off").state.keyRules.ending, undefined);
    assert.equal(run(types.emptyState(), "!ending sir", holder({ rules: true })).state.keyRules.ending, "sir");
});
await test("v7.1: while held, your words don't leave through actions or your profile", () => {
    for (const line of ["!actions waves at you", "!petname free bird", "!statustext let me out", "!bio let me out"]) {
        assert.ok(mineRun(heldBy(), line).refused, line);
        assert.ok(mineRun(silencedOnly(), line).refused, line);
        assert.ok(!mineRun(types.emptyState(), line).refused, line);
    }
});
await test("v7.1: actions you gave yourself stay off gagged messages", () => {
    const mine = mineRun(types.emptyState(), "!actions waves").state;
    assert.equal(out(mine, "hello").content, "hello *waves*");
    const gaggedNow = { ...mine, soft: heldBy().soft };
    assert.ok(!out(gaggedNow, "hello").content.includes("waves"));
    const theirs = run(gaggedNow, "!actions purrs", holder({ rules: true })).state;
    assert.match(out(theirs, "hello").content, /\*purrs\*/);
});
await test("v7.1: your own collar asks no vow while you're held", () => {
    const vowing = { config: { ...cmdConfig, ownCommands: true, vow: "i want out" } };
    assert.ok(mineRun(types.emptyState(), "!collar", vowing).state.pendingCollar);
    const bound = mineRun(heldBy(), "!collar", vowing).state;
    assert.deepEqual([bound.collar, bound.pendingCollar], ["1", undefined]);
});
await test("v7.1: while held, words to somebody you hold keys for don't go out", () => {
    const keys = { ...config, wearers: ["55"], keyholders: ["7"] };
    const say = (s, content, place = here) => outgoing.processOutgoing(s, { place, content, now: NOW }, keys);
    assert.equal(say(types.emptyState(), "!ending sir <@55>").action, "pass");
    const refused = say(heldBy(), "!ending i want to go home <@55>");
    assert.equal(refused.action, "block");
    assert.match(refused.reason, /free/);
    assert.equal(say(heldBy(), "!gag ball 10m <@55>").action, "pass");
    assert.equal(say(silencedOnly(), "!order help me <@55>").action, "block");
    const everywhere = heldBy({ scope: { kind: "everywhere" } });
    assert.equal(say(everywhere, "!order help me", { channelId: "900", dmWith: "55" }).action, "block");
});
await test("v7.1: settings that let words through wait while they'd reach what holds you", () => {
    const why = (s, line) => pastGag.pastYourGag(s, commands.parseCommand(line).command, NOW);
    // a lock takes its own copy of these when it starts, so they only reach a casual gag
    const copied = ["!set requiredEnding let me out", "!set requiredOpening hear me", "!set vocabulary let, me, out",
        "!set customSwaps a=let me out", "!set customFillers let me out"];
    const live = ["!set phrasebook let me out", "!set statusCollarText let me out", "!set collarVow let me out", "!set excludedPlaces 100"];
    for (const line of [...copied, ...live]) {
        assert.ok(why(heldBy(), line), line);
        assert.equal(why(types.emptyState(), line), null, line);
    }
    for (const line of copied) assert.equal(why(locked(), line), null, line);
    for (const line of live) assert.ok(why(locked(), line), line);
    for (const line of ["!set requiredEnding off", "!set wordLimit 10", "!set toyWords off", "!backup restore"])
        assert.equal(why(heldBy(), line), null, line);
});
await test("v7.1: restoring a backup leaves out the word settings that would reach your gag", async () => {
    await freshReplies();
    state.setState(types.emptyState());
    Object.assign(globalThis.store, { requiredEnding: "let me out", wordLimit: 7 });
    const saved = takeBackup();
    Object.assign(globalThis.store, { requiredEnding: "", wordLimit: 0 });
    state.setState(heldBy());
    assert.ok(applyBackup(saved));
    assert.deepEqual([globalThis.store.requiredEnding, globalThis.store.wordLimit], ["", 7]);
    state.setState(types.emptyState());
    assert.ok(applyBackup(saved));
    assert.equal(globalThis.store.requiredEnding, "let me out");
    Object.assign(globalThis.store, { requiredEnding: "", wordLimit: 0 });
});
await test("v7.1: in the running plugin a held wearer's word setting stays as it was", async () => {
    Object.assign(globalThis.store, { keyholders: keyholder(), ownCommands: true, requiredEnding: "", sealedSwitches: false });
    await freshReplies();
    state.setState(heldBy());
    fromPhone("!set requiredEnding let me out", { channel_id: "900" });
    await wait();
    assert.equal(globalThis.store.requiredEnding, "");
    state.setState(types.emptyState());
    fromPhone("!set requiredEnding sir", { channel_id: "900" });
    await wait();
    assert.equal(globalThis.store.requiredEnding, "sir");
    globalThis.store.requiredEnding = "";
});
await test("v7.1: a refused command from your phone counts like any other message there", async () => {
    Object.assign(globalThis.store, { keyholders: keyholder(), ownCommands: true });
    await freshReplies();
    state.setState(liveFull());
    const before = deviceEvents();
    fromPhone("!order hush now");
    await wait();
    assert.equal(deviceEvents(), before, "one that works is not held against you");
    fromPhone("!ending let me out");
    await wait();
    assert.ok(deviceEvents() > before);
    state.setState(types.emptyState());
});
await test("v7.1: your help says so", () => assert.match(allOwnHelp(), /!keep.*keyholders/));

// ---- V7.2: !ungag ----
const gaggedElsewhere = () => gagged({ scope: { kind: "channel", id: "777" } });
await test("v7.2: !ungag takes off a gag from another chat too", () => {
    const result = run(gaggedElsewhere(), "!ungag", holder({ release: true }));
    assert.deepEqual([result.refused, result.state.soft, result.reply], [undefined, [], "Released."]);
    assert.deepEqual(mineRun(gaggedElsewhere(), "!ungag").state.soft, []);
    assert.deepEqual(run(gaggedElsewhere(), "!ungag").state.soft, []);
});
await test("v7.2: !ungag says so when there's nothing to take off", () => {
    for (const base of [types.emptyState(), gagged({ expiresAt: NOW - 1 })]) {
        for (const result of [run(base, "!ungag", holder({ release: true })), run(base, "!ungag")]) {
            assert.ok(result.refused);
            assert.equal(result.reply, "Not gagged.");
        }
    }
});
await test("v7.2: !status says when a gag is somewhere else", () => {
    assert.match(help.statusCard(gaggedElsewhere(), here, NOW), /\*\*Not gagged\*\* here · gagged in 1 other place/);
    assert.doesNotMatch(help.statusCard(types.emptyState(), here, NOW), /other place/);
});

// ---- V7.2: the blacked-out blindfold ----
const parsedLine = line => commands.parseCommand(line);
const off = () => ({ ...types.emptyState(), safewordOff: true });
const blind = (line, s = off(), actor = holder(), extra = {}) => run(s, line, actor, extra);
const isBlind = (s, at = NOW) => events.effectiveRestraints(s, at).blindfold;

await test("v7.2: light is 20% black, medium 50%, heavy what you chose from 80 to 100", () => {
    assert.deepEqual([["light", 100], ["medium", 100], ["heavy", 100], ["heavy", 85], ["heavy", 5], ["heavy", 400], ["heavy", NaN], [undefined, 100]]
        .map(([strength, heavy]) => dark.darkPercent(strength, heavy)), [20, 50, 100, 85, 80, 100, 100, 50]);
});
await test("v7.2: !blindfold takes a time and a line", () => {
    const read = line => { const { toggle, durationMs, text } = parsedLine(line).command; return [toggle, durationMs, text]; };
    assert.deepEqual(read("!blindfold"), [undefined, undefined, undefined]);
    assert.deepEqual(read("!blindfold off"), [false, undefined, undefined]);
    assert.deepEqual(read("!blindfold 15m"), [undefined, 15 * MINUTE, undefined]);
    assert.deepEqual(read("!blindfold on 15m Stay still, pet"), [true, 15 * MINUTE, "Stay still, pet"]);
    assert.deepEqual(read("!blindfold Stay on the bed"), [undefined, undefined, "Stay on the bed"]);
    assert.deepEqual(read("!blindfold Wait 5m more"), [undefined, undefined, "Wait 5m more"]);
    for (const bad of ["!blindfold off tell them everything", "!blindfold !unlock", "!blindfold see https://example.com", `!blindfold ${"a".repeat(201)}`])
        assert.equal(parsedLine(bad).ok, false, bad);
});
await test("v7.2: a timed blindfold ends by itself and its line is never repeated", () => {
    const { state: s, reply, refused } = blind("!blindfold 15m Stay still");
    assert.ok(!refused);
    assert.equal(reply, "Blindfold on for 15m.");
    assert.deepEqual([isBlind(s), isBlind(s, NOW + 16 * MINUTE), s.restraints.blindfold], [true, false, false]);
    assert.deepEqual([s.dark.by, s.dark.line], ["7", "Stay still"]);
});
await test("v7.2: without a time it stays until a keyholder lifts it, and off lifts a timed one too", () => {
    const on = blind("!blindfold on Hush");
    assert.equal(on.reply, "Blindfold on.");
    assert.ok(isBlind(on.state, NOW + 365 * 24 * HOUR));
    for (const worn of [on.state, blind("!blindfold 15m").state, blind("!blindfold 15m", on.state).state]) {
        const lifted = blind("!blindfold off", worn);
        assert.ok(!lifted.refused);
        assert.deepEqual([isBlind(lifted.state), lifted.state.dark, lifted.reply], [false, undefined, "Blindfold off."]);
    }
    assert.ok(blind("!blindfold off").refused, "nothing to take off");
    assert.ok(!isBlind(blind("!blindfold", on.state).state), "bare !blindfold still toggles");
});
await test("v7.2: you can't take a keyholder's blindfold off yourself", () => {
    for (const worn of [blind("!blindfold on").state, blind("!restrain blindfold", off(), holder({ restrain: true })).state,
        // a punishment needs a lock to ride on
        blind("!punish 10m blindfold", locked({ noSafeword: true }), holder({ punish: true })).state, blind("!blindfold 15m").state]) {
        assert.equal(worn.dark?.by, "7");
        for (const line of ["!blindfold off", "!restrain blindfold off", "!blindfold"]) {
            for (const result of [run(worn, line), mineRun(worn, line)])
                assert.ok(isBlind(result.state), `${line} left it on`);
        }
    }
    const worn = blind("!blindfold on").state;
    assert.match(run(worn, "!blindfold off").reply, /keyholder/);
    // with the safeword on, nothing changes
    assert.ok(!isBlind(run({ ...worn, safewordOff: undefined }, "!blindfold off").state));
});
await test("v7.2: a struggle your keyholder allowed can still get a blindfold off", () => {
    const worn = { ...blind("!restrain blindfold on", off(), holder({ restrain: true })).state, struggle: { by: "7", allowed: true } };
    const result = run(worn, "!struggle blindfold", { kind: "self" }, { rng: () => 0 });
    assert.ok(!result.refused, result.reply);
    assert.ok(!isBlind(result.state));
});
await test("v7.2: your own blindfold stays yours, and a keyholder takes it over by putting it on", () => {
    const mine = run(off(), "!blindfold on").state;
    assert.equal(mine.dark.by, "self");
    assert.ok(!isBlind(run(mine, "!blindfold off").state));
    const theirs = blind("!blindfold on", mine).state;
    assert.equal(theirs.dark.by, "7");
    assert.equal(run(theirs, "!blindfold on").state.dark.by, "7");
});
await test("v7.2: darkness only goes up while it is on", () => {
    const worn = blind("!blindfold on").state;
    const settled = dark.settleDark(worn, NOW, "heavy", 90);
    assert.equal(settled.dark.percent, 90);
    assert.equal(dark.settleDark(settled, NOW, "light", 100), settled, "unchanged, so nothing is saved again");
    assert.equal(dark.settleDark(settled, NOW, "heavy", 100).dark.percent, 100);
    const surprised = dark.settleDark({ ...off(), timed: [{ type: "restraint", restraint: "blindfold", until: NOW + MINUTE, source: "surprise" }] }, NOW, "medium", 100);
    assert.deepEqual([surprised.dark.by, surprised.dark.percent, surprised.dark.since], ["system", 50, NOW]);
    const done = dark.settleDark({ ...settled, restraints: types.noRestraints(), peekUntil: NOW + 5 }, NOW, "heavy", 100);
    assert.deepEqual([done.dark, done.peekUntil], [undefined, undefined]);
});
await test("v7.2: a keyholder who is no longer one takes their blindfold with them", () => {
    const worn = blind("!blindfold on").state;
    assert.equal(dark.pruneDark(worn, () => true), worn);
    const gone = dark.pruneDark(worn, id => id !== "7");
    assert.deepEqual([isBlind(gone), gone.dark], [false, undefined]);
    const mine = run(off(), "!blindfold on").state;
    assert.equal(dark.pruneDark(mine, () => false), mine);
});
await test("v7.2: under a holder-only collar nobody else changes the holder's blindfold", () => {
    const held = { ...steelOn({ collar: "7" }), safewordOff: true };
    const worn = blind("!blindfold 15m Mine", held, holder()).state;
    for (const line of ["!blindfold on Yours now", "!blindfold 1h", "!blindfold off", "!peek", "!darktimer troll"]) {
        const result = blind(line, worn, guest());
        assert.ok(result.refused, line);
        assert.deepEqual(result.state, worn, line);
    }
    assert.ok(!blind("!peek", worn, holder()).refused);
});
await test("v7.2: !peek lets them look for a moment", () => {
    const worn = blind("!blindfold on").state;
    assert.equal(blind("!peek 30s", worn).state.peekUntil, NOW + 30_000);
    const short = blind("!peek", worn);
    assert.deepEqual([short.state.peekUntil, short.reply, isBlind(short.state)], [NOW + 10_000, "They can look for 10s.", true]);
    assert.ok(blind("!peek").refused, "nobody to peek");
    assert.ok(blind("!peek", worn, holder({ adjust: false })).refused);
    assert.ok(mineRun(worn, "!peek").refused, "not one of yours");
});
await test("v7.2: !darktimer shows the real time, or none", () => {
    const timed = blind("!darktimer real", blind("!blindfold 15m").state);
    assert.equal(timed.reply, "Timer set.");
    assert.equal(dark.darkTimerText(timed.state, NOW + MINUTE), "14m left");
    const open = blind("!darktimer real", blind("!blindfold on").state).state;
    assert.equal(dark.darkTimerText(open, NOW + 3 * MINUTE), "3m in the dark");
    assert.equal(dark.darkTimerText(blind("!darktimer off", open).state, NOW), "");
    assert.equal(dark.darkTimerText(blind("!blindfold on").state, NOW), "", "no timer unless one is set");
    assert.ok(blind("!darktimer real").refused);
    assert.ok(mineRun(open, "!darktimer off").refused);
    for (const bad of ["!darktimer", "!darktimer on", "!darktimer sideways", "!darktimer off please"]) assert.equal(parsedLine(bad).ok, false, bad);
});
await test("v7.2: a troll timer looks real, jumps about and never runs out", () => {
    const troll = blind("!darktimer troll 3h", blind("!blindfold on").state);
    assert.equal(troll.reply, "Timer set.", "which kind is not told");
    assert.equal(dark.darkTimerText(troll.state, NOW), "3h left");
    const { timer } = troll.state.dark;
    let before = dark.trollLeft(timer, NOW), jumps = 0;
    for (let second = 1; second <= 6 * 3600; second++) {
        const left = dark.trollLeft(timer, NOW + second * 1000);
        assert.ok(left >= 1000, `at ${second}s`);
        if (Math.abs(before - left - 1000) > 1) jumps++;
        before = left;
    }
    assert.ok(jumps > 100, `only ${jumps} jumps`);
    assert.ok(blind("!darktimer troll", blind("!blindfold on").state).state.dark.timer.ms >= 5 * MINUTE);
});
await test("v7.2: the safeword and the end of a lock take the blackout off", () => {
    const worn = blind("!peek", blind("!darktimer troll", blind("!blindfold on X").state).state).state;
    const free = lock.releaseEverything(worn, NOW);
    assert.deepEqual([isBlind(free), free.dark, free.peekUntil], [false, undefined, undefined]);
});
await test("v7.2: help names the blackout commands, and no page promises an old maximum", () => {
    const every = Object.fromEntries(types.PERMISSION_NAMES.map(name => [name, true]));
    const pages = types.HELP_TOPICS.map(topic => help.keyholderHelp(every, topic)).join("\n");
    for (const part of ["!blindfold 15m Stay still", "!peek 10s", "!darktimer troll 3h", "!darktimer real"]) assert.ok(pages.includes(part), part);
    assert.doesNotMatch(pages, /at most 30\)/);
});
await test("v7.2: your own line waits while you're held", () => {
    assert.ok(mineRun(heldBy(), "!blindfold on let me out").refused);
    assert.ok(!mineRun(heldBy(), "!blindfold on").refused);
    assert.ok(!mineRun(types.emptyState(), "!blindfold on shh").refused);
});

const darkness = () => globalThis.elements.find(el => el.className === "vc-voicebox-darkness");
const darkLine = () => globalThis.elements.find(el => el.className === "vc-voicebox-darkline");
const darkTime = () => globalThis.elements.find(el => el.className === "vc-voicebox-darktime");
const darkRoom = async (extra = {}) => {
    Object.assign(globalThis.store, { keyholders: { 7: { ...types.DEFAULT_PERMISSIONS } }, ownCommands: true, excludedPlaces: "",
        blindfoldStrength: "heavy", blindfoldHeavyPercent: 100, blindfoldLine: "Eyes closed.", ...extra });
    await freshReplies();
    state.setState(off());
    globalThis.popups = [];
};
await test("v7.2: in Discord the whole window goes black with their line, and comes back", async () => {
    await darkRoom();
    incoming("!blindfold on Stay still", "7");
    await later(30);
    assert.equal(darkness().style.background, "rgb(0 0 0 / 100%)");
    assert.equal(darkLine().textContent, "Stay still");
    assert.equal(darkTime(), undefined);
    assert.deepEqual([globalThis.classes["vc-voicebox-dark"], globalThis.popups.at(-1)], [true, true]);
    incoming("!darktimer real", "7");
    await later(30);
    assert.match(darkTime().textContent, /in the dark/);
    incoming("!blindfold off", "7");
    await later(30);
    assert.deepEqual([darkness(), darkLine(), darkTime()], [undefined, undefined, undefined]);
    assert.deepEqual([globalThis.classes["vc-voicebox-dark"], globalThis.popups.at(-1)], [false, false]);
});
await test("v7.2: your own line shows when they give none; lighter strengths only dim", async () => {
    await darkRoom();
    incoming("!blindfold on", "7");
    await later(30);
    assert.equal(darkLine().textContent, "Eyes closed.");
    globalThis.store.blindfoldStrength = "light";
    restraintsSync();
    assert.equal(darkness().style.background, "rgb(0 0 0 / 100%)", "no lighter while it is on");
    incoming("!blindfold off", "7");
    await later(30);
    incoming("!blindfold on Look", "7");
    await later(30);
    assert.equal(darkness().style.background, "rgb(0 0 0 / 20%)");
    assert.equal(darkLine(), undefined, "a line belongs to heavy");
    incoming("!blindfold off", "7");
    await later(30);
});
await test("v7.2: peeking and the end of the time give your screen back", async () => {
    await darkRoom();
    incoming("!blindfold 1s", "7");
    await later(30);
    assert.ok(darkness());
    await later(1200);
    assert.equal(darkness(), undefined);
    incoming("!blindfold on", "7");
    await later(30);
    await freshReplies();
    incoming("!peek 1s", "7");
    await later(30);
    assert.deepEqual([darkness(), globalThis.classes["vc-voicebox-blindfold"], globalThis.popups.at(-1)], [undefined, false, false]);
    await later(1200);
    assert.ok(darkness());
    state.setState(types.emptyState());
});
await test("v7.2: excluded places stay lit, and the panel can't lift their blindfold", async () => {
    await darkRoom();
    incoming("!blindfold on", "7");
    await later(30);
    state.setState({ ...state.getState(), lock: locked({ excluded: ["100"] }).lock });
    restraintsSync();
    assert.equal(darkness(), undefined);
    state.setState({ ...state.getState(), lock: null });
    restraintsSync();
    assert.ok(darkness());
    assert.ok(dark.keptDark(state.getState(), { ...state.getState(), restraints: types.noRestraints() }, Date.now()));
    state.setState(types.emptyState());
    restraintsSync();
});
await test("v7.2: removing the keyholder lifts it", async () => {
    await darkRoom();
    incoming("!blindfold on", "7");
    await later(30);
    saveKeyholders({});
    await later(30);
    assert.deepEqual([darkness(), state.getState().restraints.blindfold], [undefined, false]);
});
await test("v7.2: a preset of yours can't take their blindfold off", async () => {
    await darkRoom({ presets: { bare: { layers: ["muffled"], intensity: 5, restraints: types.noRestraints() } } });
    incoming("!blindfold on", "7");
    await later(30);
    assert.match(engine.applyPreset("bare", here), /keyholder/);
    assert.ok(darkness());
    state.setState(types.emptyState());
    assert.match(engine.applyPreset("bare", here), /applied/);
    globalThis.store.presets = {};
    state.setState(types.emptyState());
});
await test("v7.2: pop-ups made in the window say nothing either", async () => {
    const made = [];
    globalThis.Notification = class { constructor(title, options) { made.push([title, options?.body]); } };
    await darkRoom();
    new globalThis.Notification("Katie", { body: "a secret" });
    incoming("!blindfold on", "7");
    await later(30);
    new globalThis.Notification("Katie", { body: "a secret" });
    plugin.stop();
    new globalThis.Notification("Katie", { body: "a secret" });
    assert.deepEqual(made, [["Katie", "a secret"], ["Discord", "You're blindfolded."], ["Katie", "a secret"]]);
    delete globalThis.Notification;
    await plugin.start();
    state.setState(types.emptyState());
});
await test("v7.2: removing that keyholder from your phone lifts it, safeword and own commands off", async () => {
    await darkRoom({ ownCommands: false });
    incoming("!blindfold on", "7");
    await later(30);
    assert.ok(darkness());
    fromPhone("!blindfold off", { channel_id: "900" });
    await later(30);
    assert.ok(darkness(), "your own off doesn't");
    fromPhone("!keyholder remove <@7>", { channel_id: "900" });
    await later(30);
    assert.deepEqual([darkness(), state.getState().restraints.blindfold, Object.keys(globalThis.store.keyholders)], [undefined, false, []]);
    state.setState(types.emptyState());
});
await test("v7.2: switching the plugin off or using the safeword leaves nothing behind", async () => {
    await darkRoom();
    incoming("!blindfold on", "7");
    await later(30);
    state.setState(lock.releaseEverything(state.getState(), Date.now()));
    await later(30);
    assert.deepEqual([darkness(), globalThis.popups.at(-1)], [undefined, false]);
});

const toast = '<toast><visual><binding template="ToastGeneric"><text>Katie</text><text>a secret</text></binding></visual></toast>';
await test("v7.2: Windows pop-ups say you're blindfolded instead of the message", () => {
    const { Notification } = globalThis.electron;
    const shown = options => { globalThis.shownPopups = []; new Notification(options).show(); return globalThis.shownPopups[0]; };
    nativeSide.setDarkPopups({}, true);
    const hidden = shown({ toastXml: toast });
    assert.ok(hidden.toastXml.includes("You&apos;re blindfolded") && !/Katie|secret/.test(hidden.toastXml));
    const plain = shown({ title: "Katie", body: "a secret" });
    assert.deepEqual([plain.title, plain.body], ["Discord", "You're blindfolded."]);
    nativeSide.setDarkPopups({}, false);
    assert.equal(shown({ toastXml: toast }).toastXml, toast);
});

// ---- V7.2: no top values on your own settings ----
// an hour of the day ends at 23 as well, since the clock does
const KEEP_TOPS = ["addonOpenShockIntensity", "alertSummaryHour", "blindfoldHeavyPercent", "gagOfDayMax", "gagOfDayMin", "intensity", "soundVolume", "toyDeviceStrength"];
await test("v7.2: your own settings have no top value, except percentages and gag levels", () => {
    const capped = Object.entries(ownSettings.OWN_SETTINGS).filter(([, spec]) => spec.kind === "number" && spec.max !== undefined).map(([key]) => key);
    assert.deepEqual(capped.sort(), KEEP_TOPS);
    for (const line of ["!set hardReleaseHours 10000", "!set collarMaxDays 365", "!set lateSeconds 99999999",
        "!set toyDeviceMinutes 600", "!set wordLimit 5000000", "!set messageRation 100000"]) assert.ok(parsedLine(line).ok, line);
    for (const line of ["!set hardReleaseHours 0", "!set soundVolume 101", "!set blindfoldHeavyPercent 79", "!set toyDeviceStrength 120"])
        assert.equal(parsedLine(line).ok, false, line);
    for (const [key, spec] of Object.entries(globalThis.def)) {
        if (spec.type !== "NUMBER") continue;
        if (!KEEP_TOPS.includes(key)) assert.equal(spec.max, undefined, key);
        assert.ok(KEEP_TOPS.includes(key) || !/\(\d+-\d+\)/.test(spec.description), spec.description);
    }
});
await test("v7.2: a hard release and a collar limit above the old maximums hold", () => {
    const long = lock.createLock(request({ hardMs: 1000 * HOUR, durationMs: 900 * HOUR }), NOW, "L").value;
    assert.deepEqual([long.hardReleaseAt - NOW, long.remainingMs], [1000 * HOUR, 900 * HOUR]);
    assert.equal(lock.sanitizeLock(long, NOW).hardReleaseAt, long.hardReleaseAt);
    const endless = lock.createLock(request({ hardMs: 1e19, durationMs: 1e19 }), NOW, "L").value;
    assert.equal(endless.hardReleaseAt - NOW, types.LONGEST_MS);
    const worn = mineRun(types.emptyState(), "!collar 100d", { config: { ...cmdConfig, ownCommands: true, collarMaxMs: 365 * 24 * HOUR } }).state;
    assert.equal(worn.collarUntil - NOW, 100 * 24 * HOUR);
    assert.equal(lock.tickState(worn, NOW + MINUTE, 0).collarUntil, worn.collarUntil);
});
await test("v7.2: a longer longest run for the device holds", async () => {
    await deviceRoom({ toyDeviceMinutes: 600 });
    device.stopDevice();
    // later than any moment the device was driven at before, or the toy counts as an old one
    const start = Date.now() + 24 * HOUR;
    const playing = [{ toy: { name: "wand", strength: 5, pattern: "steady", from: start, until: start + 5 * HOUR, by: "7", source: "command" }, level: 5 }];
    device.driveDevice(playing, start);
    const socket = sockets.at(-1).open();
    device.driveDevice(playing, start + 500);
    device.driveDevice(playing, start + 45 * MINUTE);
    assert.equal(socket.last(), "ScalarCmd");
    device.stopDevice();
    globalThis.store.toyDevice = false;
});

// ---- V7.3: torch ----
const heavyOn = () => blind("!blindfold on").state;
await test("v7.3: !torch lights a circle for a keyholder, sized 1 to 5, for a time or until off", () => {
    const worn = heavyOn();
    const lit = blind("!torch", worn);
    assert.equal(lit.reply, "Torch on.");
    assert.deepEqual(lit.state.dark.torch, { size: 2, by: "7" });
    assert.deepEqual(blind("!torch 5 30s", worn).state.dark.torch, { size: 5, by: "7", until: NOW + 30_000 });
    assert.equal(blind("!torch 30s", worn).reply, "Torch on for 30s.");
    assert.equal(blind("!torch off", lit.state).state.dark.torch, undefined);
    assert.equal(dark.liveTorch(blind("!torch 30s", worn).state, NOW + 31_000), undefined);
    assert.ok(blind("!torch").refused, "no blindfold");
    assert.ok(blind("!torch", worn, holder({ adjust: false })).refused);
    assert.ok(mineRun(worn, "!torch").refused, "not one of yours");
    assert.ok(blind("!torch", dark.settleDark(worn, NOW, "medium", 100)).refused, "only on heavy");
    for (const bad of ["!torch 0", "!torch 6", "!torch bright"]) assert.equal(parsedLine(bad).ok, false, bad);
});
const aim = (x, y) => (globalThis.listeners.mousemove ?? []).forEach(listener => listener({ clientX: x, clientY: y }));
await test("v7.3: the torch follows your pointer and lifts the blur while it shines", async () => {
    await darkRoom();
    incoming("!blindfold on", "7");
    await later(30);
    incoming("!torch 1", "7");
    await later(30);
    assert.match(darkness().style.background, /^radial-gradient\(circle 70px at /);
    aim(120, 340);
    assert.match(darkness().style.background, /circle 70px at 120px 340px, .*rgb\(0 0 0 \/ 100%\) 70px\)$/);
    assert.equal(globalThis.classes["vc-voicebox-blindfold"], false);
    incoming("!torch off", "7");
    await later(30);
    assert.equal(darkness().style.background, "rgb(0 0 0 / 100%)");
    assert.equal(globalThis.classes["vc-voicebox-blindfold"], true);
    incoming("!torch 1s", "7");
    await later(30);
    assert.match(darkness().style.background, /radial-gradient/);
    await later(1200);
    assert.equal(darkness().style.background, "rgb(0 0 0 / 100%)");
    state.setState(types.emptyState());
});

// ---- V7.3: dark sounds ----
await test("v7.3: !darksound is a keyholder's, on a heavy blindfold", () => {
    const worn = heavyOn();
    for (const kind of ["heartbeat", "rain", "clock"]) {
        const set = blind(`!darksound ${kind}`, worn);
        assert.deepEqual([set.state.dark.sound, set.reply], [{ kind, by: "7" }, `Sound: ${kind}.`]);
    }
    assert.equal(blind("!darksound off", blind("!darksound rain", worn).state).state.dark.sound, undefined);
    assert.ok(blind("!darksound rain").refused);
    assert.ok(blind("!darksound rain", worn, holder({ adjust: false })).refused);
    assert.ok(mineRun(worn, "!darksound rain").refused);
    assert.ok(blind("!darksound rain", dark.settleDark(worn, NOW, "light", 100)).refused);
    for (const bad of ["!darksound", "!darksound on", "!darksound thunder"]) assert.equal(parsedLine(bad).ok, false, bad);
});
const ticks = () => heard().filter(pitch => pitch === 1800).length;
await test("v7.3: the sound plays only while the screen is black, and your switch silences it", async () => {
    await darkRoom({ soundEffects: false, blindfoldSounds: true });
    incoming("!blindfold on", "7");
    await later(30);
    heard();
    incoming("!darksound clock", "7");
    await later(1300);
    assert.ok(ticks() >= 2);
    const quiet = async why => {
        restraintsSync();
        heard();
        await later(1200);
        assert.equal(ticks(), 0, why);
    };
    globalThis.streaming = { channelId: "200" };
    await quiet("while you share your screen");
    globalThis.streaming = undefined;
    restraintsSync();
    await later(30);
    assert.ok(ticks(), "back again");
    globalThis.store.blindfoldSounds = false;
    await quiet("your switch");
    globalThis.store.blindfoldSounds = true;
    incoming("!blindfold off", "7");
    await later(30);
    await quiet("nothing is black");
    state.setState(types.emptyState());
});
await test("v7.3: heartbeat and rain are heard too, and stop with the plugin", async () => {
    await darkRoom({ blindfoldSounds: true });
    incoming("!blindfold on", "7");
    await later(30);
    heard();
    incoming("!darksound heartbeat", "7");
    await later(400);
    assert.ok(heard().filter(pitch => pitch === 60).length >= 2, "two beats");
    globalThis.rains = [];
    incoming("!darksound rain", "7");
    await later(30);
    assert.equal(globalThis.rains.length, 1);
    assert.ok(!globalThis.rains[0].closed);
    plugin.stop();
    assert.ok(globalThis.rains[0].closed);
    await plugin.start();
    state.setState(types.emptyState());
});

// ---- V7.3: the sensory set ----
const SET = ["blindfold", "earmuffs", "voice"];
const setOn = (s, at = NOW) => SET.map(key => events.effectiveRestraints(s, at)[key]);
const bothKeys = () => holder({ adjust: true, restrain: true });
await test("v7.3: !deprive puts blindfold, earmuffs and voice gag on one timer", () => {
    const on = blind("!deprive 15m Quiet now", off(), bothKeys());
    assert.equal(on.reply, "Blindfold, earmuffs and voice gag on for 15m.");
    assert.deepEqual([setOn(on.state), setOn(on.state, NOW + 16 * MINUTE)], [[true, true, true], [false, false, false]]);
    assert.deepEqual([on.state.dark.by, on.state.dark.line], ["7", "Quiet now"]);
    const open = blind("!deprive", off(), bothKeys());
    assert.equal(open.reply, "Blindfold, earmuffs and voice gag on.");
    assert.deepEqual(setOn(open.state, NOW + 100 * HOUR), [true, true, true]);
    for (const worn of [on.state, open.state]) {
        const lifted = blind("!deprive off", worn, bothKeys());
        assert.deepEqual([setOn(lifted.state), lifted.state.dark, lifted.reply], [[false, false, false], undefined, "Blindfold, earmuffs and voice gag off."]);
    }
    assert.ok(blind("!deprive off", off(), bothKeys()).refused);
    assert.ok(blind("!deprive", off(), holder({ adjust: true, restrain: false })).refused);
    assert.ok(blind("!deprive", off(), holder({ adjust: false, restrain: true })).refused);
    for (const line of ["!deprive off", "!restrain blindfold off"])
        for (const result of [run(on.state, line), mineRun(on.state, line)]) assert.ok(isBlind(result.state), line);
    assert.equal(parsedLine("!deprive off tell them").ok, false);
});
await test("v7.3: !deprive off respects a piece held on for a time, like !blindfold off does", () => {
    const held = blind("!restrain blindfold on 30m", off(), bothKeys()).state;
    const worn = blind("!deprive 15m", held, bothKeys()).state;
    const result = blind("!deprive off", worn, bothKeys());
    assert.ok(result.refused);
    assert.match(result.reply, /stays on for another/);
    assert.deepEqual(result.state, worn, "nothing came off, not even the rest");
});
await test("v7.3: your own sensory set takes no words while held, and a holder-only collar keeps it", () => {
    assert.ok(mineRun(heldBy(), "!deprive 5m let me out").refused);
    assert.ok(!mineRun(types.emptyState(), "!deprive 5m").refused);
    const held = { ...steelOn({ collar: "7" }), safewordOff: true };
    const worn = blind("!deprive 15m", held, bothKeys()).state;
    const other = blind("!deprive off", worn, guest({ adjust: true, restrain: true }));
    assert.ok(other.refused);
    assert.deepEqual(other.state, worn);
});

// ---- V7.3: reaction toys ----
const reactors = Object.fromEntries(["70", "71", "72", "73", "74", "75", "76"].map(id => [id, { ...types.DEFAULT_PERMISSIONS, toys: id !== "76" }]));
const react = (emoji, userId) => plugin.flux.MESSAGE_REACTION_ADD({ channelId: "100", messageId: "55", userId, emoji: { name: emoji }, messageAuthorId: "1" });
const playing = () => (state.getState().toys ?? []).map(toy => toy.name);
await test("v7.3: a keyholder's reaction starts a toy, and a stop sign ends theirs at once", async () => {
    Object.assign(globalThis.store, { keyholders: reactors, reactionControls: false });
    await freshReplies();
    state.setState(types.emptyState());
    react("🪄", "70");
    assert.deepEqual(playing(), [], "only with your reaction controls on");
    globalThis.store.reactionControls = true;
    for (const [i, [emoji, name]] of [["🪄", "wand"], ["🪶", "feather"], ["🏓", "paddle"], ["🧊", "icecube"], ["🕯️", "candle"]].entries()) {
        state.setState(types.emptyState());
        react(emoji, `7${i}`);
        assert.deepEqual(playing(), [name], emoji);
        const [toy] = state.getState().toys;
        assert.equal(Math.round((toy.until - toy.from) / MINUTE), 3);
    }
    state.setState(types.emptyState());
    react("🪄", "75");
    react("🛑", "75");
    assert.deepEqual(playing(), []);
    react("🪄", "76");
    assert.deepEqual(playing(), [], "needs the Toys permission");
    globalThis.store.reactionControls = false;
    state.setState(types.emptyState());
});
await test("v7.3: help names them all", () => {
    const every = Object.fromEntries(types.PERMISSION_NAMES.map(name => [name, true]));
    const pages = types.HELP_TOPICS.map(topic => help.keyholderHelp(every, topic)).join("\n");
    for (const part of ["!torch 3 30s", "!darksound heartbeat", "!deprive 15m", "🪄", "🛑"]) assert.ok(pages.includes(part), part);
});

// ---- V7.3: more sounds under the earmuffs ----
const AMBIENT = ["rain", "ocean", "wind", "heartbeat", "clock", "fire"];
await test("v7.3: a keyholder can put more sounds under the earmuffs, and you can pick them too", () => {
    for (const kind of AMBIENT) {
        const set = run(types.emptyState(), `!noise ${kind}`, ruler);
        assert.deepEqual([set.state.noise, set.reply.startsWith("Under their earmuffs: ")], [kind, true], kind);
        assert.equal(pets.hushOf(set.state, wearingAll("earmuffs"), "off"), kind);
        assert.ok(ownSettings.readValue(ownSettings.OWN_SETTINGS.hushNoise, kind).ok, kind);
    }
    assert.equal(parsedLine("!noise thunder").ok, false);
    assert.equal(run(types.emptyState(), "!noise purr", ruler).reply, "Under their earmuffs: purring.");
});
await test("v7.3: each plays under the earmuffs and stops when they come off", async () => {
    Object.assign(globalThis.store, { soundEffects: false, soundVolume: 50, hushNoise: "off" });
    const under = (kind, on = true) => {
        state.setState({ ...types.emptyState(), noise: kind, restraints: on ? wearingAll("earmuffs") : types.noRestraints() });
        restraintsSync();
    };
    const knocks = { heartbeat: 60, clock: 1800, fire: 2600 };
    for (const kind of AMBIENT) {
        globalThis.rains = [];
        heard();
        under(kind);
        await later(30);
        if (kind in knocks) assert.ok(heard().includes(knocks[kind]), kind);
        else assert.equal(globalThis.rains.length, 1, kind);
        under(kind, false);
        if (kind in knocks) {
            heard();
            await later(1300);
            assert.ok(!heard().includes(knocks[kind]), `${kind} goes on`);
        } else assert.ok(globalThis.rains[0].closed, kind);
    }
    state.setState(types.emptyState());
});

// ---- V8.0: rudeness, dice, curses and dares ----
const V8_COLLAR = (extra = {}) => ({ ...types.emptyState(), collar: "7", collarStart: NOW, collarUntil: NOW + HOUR, collarLevel: "leather", ...extra });
const caller = holder({ punish: true });
const penaltyEffects = s => [...(s.timed ?? []), ...(s.lock?.effects ?? [])];
const okLine = line => { const p = commands.parseCommand(line); assert.ok(p?.ok, line); return p.command; };
const badLine = line => assert.equal(commands.parseCommand(line)?.ok, false, line);

await test("v8.0: the new commands are read, and bad ones are told what is missing", () => {
    for (const line of ["!rude", "!dodare", "!dared", "!reroll", "!alerts"]) { okLine(line); badLine(`${line} now`); }
    const sass = okLine("!sass 5 corner 30m");
    assert.deepEqual([sass.value, sass.punishments, sass.durationMs], [5, ["corner"], 30 * MINUTE]);
    assert.equal(okLine("!sass 3 chaos").action, "chaos");
    assert.equal(okLine("!sass off").toggle, false);
    for (const line of ["!sass", "!sass 5", "!sass 1 corner", "!sass 5 wand", "!sass 5 count", "!sass 5 corner hood", "!sass 5 chaos corner"]) badLine(line);
    assert.equal(okLine("!tax 5m").durationMs, 5 * MINUTE);
    const cap = okLine("!tax cap 30m");
    assert.deepEqual([cap.action, cap.durationMs], ["cap", 30 * MINUTE]);
    assert.equal(okLine("!tax off").toggle, false);
    for (const line of ["!tax", "!tax cap", "!tax 5m 6m"]) badLine(line);
    assert.ok(commands.parseCommand("!tax 2h").ok, "as long as they like");
    assert.equal(okLine("!chaos").amount, undefined);
    assert.equal(okLine("!chaos 4").amount, 4);
    for (const line of ["!chaos 6", "!chaos 0", "!chaos hard"]) badLine(line);
    assert.equal(okLine("!curse").durationMs, undefined);
    assert.equal(okLine("!curse 20m").durationMs, 20 * MINUTE);
    assert.equal(okLine("!curse off").toggle, false);
    assert.ok(commands.parseCommand("!curse 2h").ok);
    assert.equal(okLine("!dares on").toggle, true);
    assert.equal(okLine("!dares clear").action, "clear");
    assert.equal(okLine("!dares add stand on one leg for a minute").text, "stand on one leg for a minute");
    for (const line of ["!dares", "!dares add", "!dares add !shout"]) badLine(line);
});

await test("v8.0: !rude needs something set, then fills the jar until a punishment lands", () => {
    const bare = V8_COLLAR();
    assert.ok(run(bare, "!rude", caller).refused);
    assert.ok(run(bare, "!rude", holder({ punish: false })).refused, "needs Punish");
    assert.ok(mineRun(bare, "!rude").refused, "not for yourself");
    const set = run(bare, "!sass 3 corner 30m", caller);
    assert.ok(!set.refused, set.reply);
    assert.deepEqual([set.state.sass.fill, set.state.sass.every, set.state.sass.full, set.state.sass.drainMs], [0, 3, "corner", 30 * MINUTE]);
    let s = set.state;
    for (const n of [1, 2]) {
        const r = run(s, "!rude", caller);
        s = r.state;
        assert.equal(s.sass.fill, n);
        assert.match(r.reply, new RegExp(`${n}/3`));
    }
    assert.deepEqual(penaltyEffects(s), []);
    const full = run(s, "!rude", caller);
    assert.equal(full.state.sass.fill, 0);
    const [corner] = penaltyEffects(full.state);
    assert.deepEqual([corner.type, corner.source, corner.until], ["corner", "penalty", NOW + 10 * MINUTE]);
    assert.match(full.reply, /full/);
    const dice = run(run(bare, "!sass 2 chaos", caller).state, "!rude", caller, { rng: () => 0.3 });
    const diced = run(dice.state, "!rude", caller, { rng: () => 0.3 });
    assert.ok(penaltyEffects(diced.state).length >= 1, "a full jar can bring the dice");
    assert.equal(run(bare, "!sass 3 chaos", caller).state.sass.drainMs, 60 * MINUTE, "an hour of quiet per unit unless told");
    assert.equal(run(set.state, "!sass off", caller).state.sass, undefined);
});

await test("v8.0: the jar drains with quiet, at the rate the holder set", () => {
    const s = run(V8_COLLAR(), "!sass 5 corner 30m", caller).state;
    const filled = run(run(s, "!rude", caller).state, "!rude", caller).state;
    assert.equal(filled.sass.fill, 2);
    assert.equal(run(filled, "!rude", caller, { now: NOW + 65 * MINUTE }).state.sass.fill, 1, "two units drained, then one more");
    assert.equal(conduct.drainSass(filled.sass, NOW + 30 * MINUTE).fill, 1);
    assert.equal(conduct.drainSass(filled.sass, NOW + 10 * HOUR).fill, 0);
    assert.equal(conduct.tickConduct(filled, NOW + 61 * MINUTE, () => 0.5).state.sass.fill, 0);
    assert.equal(conduct.tickConduct(filled, NOW + 10 * MINUTE, () => 0.5).state, filled, "nothing yet, nothing written");
});

await test("v8.0: the tax adds collar time inside the day's cap and the collar's own limit", () => {
    assert.ok(run(types.emptyState(), "!tax 5m", caller).refused, "needs a collar");
    assert.ok(run(V8_COLLAR(), "!tax cap 7m", caller).refused, "a cap needs a tax");
    const set = run(V8_COLLAR(), "!tax 5m", caller);
    assert.deepEqual([set.state.tax.ms, set.state.tax.capMs, set.state.tax.by], [5 * MINUTE, undefined, "7"]);
    const one = run(set.state, "!rude", caller);
    assert.equal(one.state.collarUntil, NOW + HOUR + 5 * MINUTE);
    assert.match(one.reply, /5m/);
    const capped = run(set.state, "!tax cap 7m", caller).state;
    const first = run(capped, "!rude", caller).state;
    const second = run(first, "!rude", caller);
    assert.equal(second.state.collarUntil, NOW + HOUR + 7 * MINUTE, "the day's cap");
    assert.equal(run(second.state, "!rude", caller).state.collarUntil, NOW + HOUR + 7 * MINUTE);
    const tight = { config: { ...cmdConfig, collarMaxMs: HOUR + 2 * MINUTE } };
    const limited = run(set.state, "!rude", caller, tight);
    assert.equal(limited.state.collarUntil, NOW + HOUR + 2 * MINUTE, "never past the wearer's limit");
    const more = run(limited.state, "!rude", caller, tight);
    assert.equal(more.state.collarUntil, NOW + HOUR + 2 * MINUTE);
    assert.match(more.reply, /no more/i);
    assert.equal(run(set.state, "!tax off", caller).state.tax, undefined);
    assert.ok(conduct.chargeTax({ ...set.state, tax: { ...set.state.tax, capMs: 5 * MINUTE, day: 0, taken: 5 * MINUTE } }, NOW, NOW + 10 * HOUR).added === 5 * MINUTE, "a new day starts the count again");
});

await test("v8.0: under a steel collar another keyholder can report rudeness but not set or lift anything", () => {
    const steel = { ...steelOn({ collarStart: NOW }), sass: { fill: 0, every: 3, full: "corner", drainMs: HOUR, at: NOW, by: "7" } };
    assert.equal(run(steel, "!rude", other).state.sass.fill, 1);
    assert.ok(run(steel, "!sass off", other).refused);
    assert.ok(run(steel, "!sass 4 hood", other).refused);
    assert.ok(run(steel, "!tax 5m", other).refused);
    assert.ok(!run(steel, "!chaos 2", other).refused);
    const cursed = run(steel, "!curse 10m", other);
    assert.ok(!cursed.refused && cursed.state.curse);
    assert.ok(run(cursed.state, "!curse off", other).refused, "taking it off is the holder's");
});

const toyOrDrill = name => types.RUNNING_TOYS.includes(name) || ["count", "lines"].includes(name);
await test("v8.0: the dice only pick from existing punishments, never toys or drills", () => {
    for (const list of Object.values(conduct.CHAOS_CLASSES)) for (const name of list) {
        assert.ok(types.PUNISHMENTS.includes(name), name);
        assert.ok(!toyOrDrill(name), name);
    }
});

await test("v8.0: every pick makes a real effect", () => {
    const special = ["tighten", "layer", "whisper", "spoiler", "slow", "wordlimit", "nomedia", "corner"];
    for (const name of Object.values(conduct.CHAOS_CLASSES).flat()) {
        const effect = penalties.wornEffect(name, NOW + HOUR, () => 0.3);
        assert.ok(effect, name);
        if (!special.includes(name)) assert.ok(types.RESTRAINTS.includes(effect.restraint), `${name} isn't a restraint`);
    }
    assert.equal(penalties.wornEffect("count", NOW + HOUR, () => 0), null, "a drill is no effect");
    assert.equal(penalties.wornEffect("wand", NOW + HOUR, () => 0), null, "a toy is no effect");
});

await test("v8.0: !chaos rolls more and longer the higher the severity, with or without a lock", () => {
    for (let severity = 1; severity <= 5; severity++) {
        for (const r of [0, 0.5, 0.999]) {
            const result = run(V8_COLLAR(), `!chaos ${severity}`, caller, { rng: () => r });
            const effects = penaltyEffects(result.state);
            assert.ok(!result.refused, result.reply);
            assert.equal(effects.length, [1, 1, 2, 2, 3][severity - 1], `${severity}/${r}`);
            for (const e of effects) {
                assert.equal(e.source, "penalty");
                const minutes = (e.until - NOW) / MINUTE;
                assert.ok(minutes >= [5, 10, 20, 30, 40][severity - 1] && minutes <= [10, 20, 35, 50, 60][severity - 1], `${severity}: ${minutes}`);
            }
            assert.match(result.reply, /The dice say/);
        }
    }
    const withLock = run(locked(), "!chaos 2", caller, { rng: () => 0.4 });
    assert.equal(withLock.state.lock.effects.length, 1);
    assert.equal(penaltyEffects(run(V8_COLLAR(), "!chaos", caller).state).length, 2, "the default is 3");
    assert.ok(run(V8_COLLAR(), "!chaos", holder({ punish: false })).refused);
    const rolled = run(V8_COLLAR(), "!chaos 4", caller, { rng: () => 0.2 }).state;
    assert.deepEqual([rolled.lastChaos.severity, rolled.lastChaos.by, rolled.lastChaos.at], [4, "7", NOW]);
    assert.deepEqual(rolled.lastChaos.effects, penaltyEffects(rolled));
});

await test("v8.0: a re-roll swaps the dice's effects once a day, within five minutes, and only while the safeword works", () => {
    const rolled = run(V8_COLLAR(), "!chaos 3", caller, { rng: () => 0.2 }).state;
    const again = mineRun(rolled, "!reroll", { now: NOW + 2 * MINUTE, rng: () => 0.8 });
    assert.ok(!again.refused, again.reply);
    assert.equal(penaltyEffects(again.state).length, 2);
    assert.notEqual(JSON.stringify(penaltyEffects(again.state)), JSON.stringify(penaltyEffects(rolled)));
    assert.ok(mineRun(again.state, "!reroll", { now: NOW + 3 * MINUTE }).refused, "once a day");
    assert.ok(mineRun(rolled, "!reroll", { now: NOW + 6 * MINUTE }).refused, "only within five minutes");
    assert.ok(mineRun({ ...rolled, safewordOff: true }, "!reroll", { now: NOW + MINUTE }).refused, "not without a safeword");
    assert.ok(mineRun(V8_COLLAR(), "!reroll").refused, "nothing was rolled");
});

await test("v8.0: a curse re-rolls an effect every few minutes and ends by itself", () => {
    const set = run(V8_COLLAR(), "!curse 20m", caller, { rng: () => 0 });
    assert.deepEqual([set.state.curse.until, set.state.curse.by, set.state.curse.next], [NOW + 20 * MINUTE, "7", NOW + 3 * MINUTE]);
    assert.equal(run(V8_COLLAR(), "!curse", caller).state.curse.until, NOW + 30 * MINUTE);
    assert.ok(run(set.state, "!curse 10m", other).refused, "one at a time");
    assert.equal(conduct.tickConduct(set.state, NOW + MINUTE, () => 0.5).state, set.state, "nothing due");
    const stirred = conduct.tickConduct(set.state, NOW + 3 * MINUTE, () => 0.5);
    assert.equal(penaltyEffects(stirred.state).length, 1);
    assert.ok(stirred.state.curse.next > NOW + 3 * MINUTE && stirred.state.curse.next <= NOW + 9 * MINUTE);
    assert.equal(stirred.events.length, 1);
    const [fx] = penaltyEffects(stirred.state);
    assert.ok(fx.until <= stirred.state.curse.next && fx.until <= set.state.curse.until, "an effect never outlives its re-roll");
    assert.equal(fx.source, "penalty");
    const over = conduct.tickConduct(stirred.state, NOW + 21 * MINUTE, () => 0.5);
    assert.equal(over.state.curse, undefined);
    assert.match(over.events[0], /lifts/);
    assert.equal(run(set.state, "!curse off", caller).state.curse, undefined);
    assert.equal(run({ ...set.state, curse: { ...set.state.curse, by: "8" } }, "!curse off", other).state.curse, undefined);
    assert.ok(run({ ...set.state, curse: { ...set.state.curse, by: "9" } }, "!curse off", other).refused);
});

await test("v8.0: the dare list is the holder's, and its words never come back in a reply", () => {
    const on = run(V8_COLLAR(), "!dares on", caller).state;
    assert.deepEqual(on.dares, { on: true, texts: [], by: "7" });
    const added = run(on, "!dares add stand on one leg for a minute", caller);
    assert.deepEqual(added.state.dares.texts, ["stand on one leg for a minute"]);
    assert.ok(!added.reply.includes("one leg"));
    assert.deepEqual(run(added.state, "!dares clear", caller).state.dares.texts, []);
    assert.equal(run(added.state, "!dares off", caller).state.dares, undefined);
    assert.ok(run(V8_COLLAR(), "!dares add stand up", caller).state.dares.texts.length === 1, "adding turns the offer on");
    let full = on;
    for (let i = 0; i < types.DARE_LIMIT; i++) full = run(full, `!dares add dare number ${"abcdefghijkl"[i]}`, caller).state;
    assert.equal(full.dares.texts.length, types.DARE_LIMIT);
    assert.ok(run(full, "!dares add one more", caller).refused);
    assert.ok(run(on, "!dares on", other).refused, "the collar's holder only");
});

await test("v8.0: a dare halves a punishment, and failing it brings the punishment back", () => {
    const base = run(V8_COLLAR(), "!dares add stand on one leg for a minute", caller).state;
    assert.ok(mineRun(V8_COLLAR(), "!dodare").refused, "the offer has to be on");
    assert.ok(mineRun(base, "!dodare").refused, "nothing is running");
    const punished = run(base, "!chaos 1", caller, { rng: () => 0 }).state;
    const [fx] = penaltyEffects(punished);
    const taken = mineRun(punished, "!dodare", { rng: () => 0 });
    assert.ok(!taken.refused, taken.reply);
    assert.equal(taken.notice, "stand on one leg for a minute", "the dare is for your own screen only");
    assert.ok(!taken.reply.includes("one leg"));
    const [halved] = penaltyEffects(taken.state);
    assert.equal(halved.until, NOW + Math.ceil((fx.until - NOW) / 2));
    assert.deepEqual([taken.state.wager.endsAt, taken.state.wager.ms], [fx.until, fx.until - NOW]);
    assert.ok(mineRun(taken.state, "!dodare").refused, "one dare at a time");
    assert.ok(!mineRun({ ...taken.state, safewordOff: true }, "!dared").refused, "reporting is always allowed");
    const done = mineRun(taken.state, "!dared", { now: NOW + 2 * MINUTE });
    assert.equal(done.state.wager, undefined);
    assert.equal(penaltyEffects(done.state)[0].until, halved.until);
    const lost = conduct.tickConduct(taken.state, fx.until + 1000, () => 0.5);
    assert.equal(lost.state.wager, undefined);
    const back = penaltyEffects(lost.state).filter(e => e.until > fx.until + 1000);
    assert.equal(back.length, 1);
    assert.equal(back[0].until, fx.until + 1000 + (fx.until - NOW));
    assert.match(lost.events[0], /Dare lost/);
    assert.ok(mineRun(taken.state, "!dared", { now: fx.until + 1000 }).refused, "too late once the time is up");
    assert.ok(mineRun(base, "!dared").refused, "no dare was taken");
    assert.ok(mineRun({ ...punished, ...base, safewordOff: true }, "!dodare").refused, "not without a safeword");
    const builtIn = mineRun({ ...punished, dares: { on: true, texts: [], by: "7" } }, "!dodare", { rng: () => 0 });
    assert.ok(builtIn.notice && builtIn.notice.length > 5, "built-in dares when the list is empty");
});

await test("v8.0: forgiving the punishment while a dare runs cancels the dare, so nothing comes back", () => {
    const base = run(V8_COLLAR(), "!dares add stand up", caller).state;
    const punished = run(base, "!chaos 1", caller, { rng: () => 0 }).state;
    const taken = mineRun(punished, "!dodare", { rng: () => 0 }).state;
    const forgiven = { ...taken, timed: [], lock: taken.lock };
    const ticked = conduct.tickConduct(forgiven, NOW + MINUTE, () => 0.5);
    assert.equal(ticked.state.wager, undefined);
    assert.deepEqual(penaltyEffects(ticked.state), []);
    assert.deepEqual(ticked.events, []);
    const later = conduct.tickConduct(ticked.state, taken.wager.endsAt + MINUTE, () => 0.5);
    assert.deepEqual(penaltyEffects(later.state), [], "nothing was left to bring back");
});

await test("v8.0: the safeword and a collar coming off clear all of it", () => {
    const busy = {
        ...V8_COLLAR(), sass: { fill: 1, every: 3, full: "corner", drainMs: HOUR, at: NOW, by: "7" }, tax: { ms: MINUTE, by: "7" },
        dares: { on: true, texts: [], by: "7" }, curse: { until: NOW + HOUR, next: NOW + MINUTE, by: "7" },
        wager: { text: "x", endsAt: NOW + HOUR, effect: { type: "corner", until: NOW + HOUR, source: "penalty" }, ms: HOUR },
        lastChaos: { at: NOW, severity: 1, by: "7", effects: [] }, rerollDay: 3
    };
    const free = lock.releaseEverything(busy, NOW);
    for (const key of ["curse", "wager", "lastChaos", "rerollDay", "sass", "tax", "dares"]) assert.equal(free[key], undefined, key);
    for (const key of ["sass", "tax", "dares"]) assert.ok(key in types.noCollar(), key);
    for (const key of ["curse", "wager", "lastChaos", "rerollDay"]) assert.ok(key in types.unbound(), key);
});

await test("v8.0: the jar and the tax show in the status", () => {
    const s = { ...V8_COLLAR(), sass: { fill: 2, every: 5, full: "corner", drainMs: HOUR, at: NOW, by: "7" }, tax: { ms: 5 * MINUTE, capMs: 30 * MINUTE, by: "7" } };
    const reply = run(s, "!status", caller).reply;
    assert.match(reply, /Sass jar\*\* [▰▱]+ 2\/5/);
    assert.match(reply, /Tax\*\* 5m per rude strike, up to 30m a day/);
});

await test("v8.0: help names the new commands, and they all parse as written", () => {
    const every = Object.fromEntries(types.PERMISSION_NAMES.map(name => [name, true]));
    const pages = types.HELP_TOPICS.map(topic => help.keyholderHelp(every, topic)).join("\n");
    for (const part of ["!rude", "!sass 5 corner 30m", "!tax 5m", "!tax cap 30m", "!chaos 3", "!curse 30m", "!dares add stand on one leg"]) {
        assert.ok(pages.includes(part), part);
        assert.ok(commands.parseCommand(part)?.ok, `${part} doesn't parse`);
    }
    assert.match(allOwnHelp(), /!dodare[^\n]*!dared[^\n]*!reroll[^\n]*!alerts/);
});

// ---- V8.0: alerts as messages ----
await test("v8.0: an alert is a message with an icon, never long, never a ping", () => {
    assert.equal(alerts.alertText("Sir used !lock", "Locked for 1h."), "🔒 **Sir used !lock**\n> Locked for 1h.");
    const long = alerts.alertText("x", "y".repeat(5000));
    assert.ok(long.length <= 1500 && long.endsWith("…"));
    for (const [title, body, kind] of [["Sir used !toy wand", "", "toy"], ["The dice say", "", "dice"], ["Dare lost", "", "dare"], ["Sir used !rude", "", "rude"], ["Your lock", "Added 5m.", "lock"], ["Something", "", "other"]])
        assert.equal(alerts.alertKind(title, body), kind, title);
    assert.equal(alerts.alertText("@everyone", "<@123> hi").includes("@everyone"), false, "a ping is defanged");
});

await test("v8.0: the account and the quiet hours are read strictly", () => {
    assert.ok(alerts.validAccount("123456789012345678"));
    for (const bad of ["", "12345", "abc", "123456789012345678x", " 123456789012345678", "123456789012345678901234"]) assert.ok(!alerts.validAccount(bad), bad);
    assert.ok(alerts.inQuiet("22:00-08:00", new Date(2026, 0, 1, 23, 30)));
    assert.ok(alerts.inQuiet("22:00-08:00", new Date(2026, 0, 2, 3, 0)));
    assert.ok(!alerts.inQuiet("22:00-08:00", new Date(2026, 0, 1, 12, 0)));
    assert.ok(!alerts.inQuiet("", new Date(2026, 0, 1, 12, 0)));
    assert.ok(!alerts.inQuiet("nonsense", new Date(2026, 0, 1, 12, 0)));
});

await test("v8.0: quiet hours hold alerts and send one digest after", () => {
    let box = alerts.enqueue(alerts.enqueue(alerts.emptyOutbox(), "one"), "two");
    let step = alerts.drain(box, NOW, true);
    assert.deepEqual(step.send, []);
    step = alerts.drain(alerts.enqueue(step.box, "three"), NOW + MINUTE, true);
    assert.deepEqual(step.send, []);
    step = alerts.drain(step.box, NOW + HOUR, false);
    assert.equal(step.send.length, 1);
    assert.match(step.send[0], /3 alerts/);
    for (const word of ["one", "two", "three"]) assert.ok(step.send[0].includes(word), word);
    assert.deepEqual(alerts.drain(step.box, NOW + HOUR + 1000, false).send, []);
    assert.ok(step.send[0].length <= 1900);
});

await test("v8.0: a flood is merged: three DMs a minute at most, and nothing is lost", () => {
    let box = alerts.emptyOutbox();
    for (const text of ["a", "b", "c", "d", "e"]) box = alerts.enqueue(box, text);
    let step = alerts.drain(box, NOW, false);
    assert.equal(step.send.length, 3);
    assert.deepEqual(step.send.slice(0, 2), ["a", "b"]);
    assert.match(step.send[2], /and 3 more/);
    for (const word of ["c", "d", "e"]) assert.ok(step.send[2].includes(word));
    step = alerts.drain(alerts.enqueue(step.box, "f"), NOW + 1000, false);
    assert.deepEqual(step.send, [], "the minute isn't over");
    step = alerts.drain(step.box, NOW + 61_000, false);
    assert.deepEqual(step.send, ["f"]);
    assert.deepEqual(alerts.drain(alerts.emptyOutbox(), NOW, false).send, []);
});

await test("v8.0: the log keeps the last twenty alerts and !alerts lists them", () => {
    let log;
    for (let i = 0; i < 25; i++) log = alerts.pushLog(log, NOW + i * MINUTE, `alert ${i}`);
    assert.equal(log.length, 20);
    assert.equal(log[0].text, "alert 5");
    assert.equal(alerts.pushLog(undefined, NOW, "z".repeat(900))[0].text.length, 200);
    const shown = mineRun({ ...types.emptyState(), alertLog: log }, "!alerts", { now: NOW + 30 * MINUTE });
    assert.ok(!shown.refused);
    assert.match(shown.reply, /alert 24/);
    assert.equal(mineRun(types.emptyState(), "!alerts").reply, "No alerts have been sent yet.");
    assert.ok(run(types.emptyState(), "!alerts", caller).refused, "only the wearer's");
});

await test("v8.0: the second account may only ask for read-only cards", () => {
    for (const [line, name] of [["!status", "status"], ["!s", "status"], ["!log", "log"], ["!today", "today"], ["!alerts", "alerts"], ["  !STATUS ", "status"]])
        assert.equal(alerts.phoneCommand(line), name, line);
    for (const line of ["!lock 1h", "!safeword", "!status now", "status", "", "!gag", "!alerts clear", "!help"]) assert.equal(alerts.phoneCommand(line), null, line);
});

// ---- V8.0: the second account, in the running plugin ----
const ALT = "555000111222333444";
const altPosts = () => sent.filter(s => s.m === "post" && s.url === "/channels/901/messages");
const altSetup = async (extra = {}) => {
    globalThis.channels[901] = { type: 1, recipients: [ALT] };
    globalThis.dmOf = { 7: "900", [ALT]: "901" };
    Object.assign(globalThis.store, {
        keyholders: { 7: { ...types.DEFAULT_PERMISSIONS, punish: true, restrain: true } }, reactionControls: true,
        // the update card comes by itself 20 seconds after a start, and would count as an alert
        alertAccount: ALT, alertLevel: "important", alertQuiet: "", showWhatsNew: false, ...extra
    });
    await freshReplies();
    state.setState(types.emptyState());
    sent.length = 0;
};
await test("v8.0: an alert is also sent as a message to the second account, and never pings", async () => {
    await altSetup();
    engine.alertUser("Your lock", "Added 5m.");
    await later(20);
    assert.equal(altPosts().length, 1);
    assert.equal(altPosts()[0].body.content, "🔒 **Your lock**\n> Added 5m.");
    assert.deepEqual(altPosts()[0].body.allowed_mentions, { parse: [], replied_user: false });
    assert.equal(globalThis.alerts.at(-1), "Voicebox: Your lock", "the screen still gets it");
});
await test("v8.0: nothing is sent when it is off, unset or misspelt, and toasts only when asked for everything", async () => {
    await altSetup({ alertLevel: "off" });
    engine.alertUser("Your lock", "x");
    await later(20);
    assert.equal(altPosts().length, 0);
    Object.assign(globalThis.store, { alertLevel: "important" });
    engine.notify("a small thing");
    await later(20);
    assert.equal(altPosts().length, 0, "a toast is not an important alert");
    globalThis.store.alertLevel = "all";
    engine.notify("a small thing");
    await later(20);
    assert.equal(altPosts().length, 1);
    for (const alertAccount of ["", "not-an-id", "123"]) {
        sent.length = 0;
        globalThis.store.alertAccount = alertAccount;
        engine.alertUser("Your lock", "y");
        await later(20);
        assert.equal(sent.length, 0, alertAccount);
    }
});
await test("v8.0: the chat with the second account is opened when it doesn't exist yet", async () => {
    await altSetup();
    globalThis.dmOf = { 7: "900" };
    engine.alertUser("Your lock", "Added 5m.");
    await later(30);
    const open = sent.find(s => s.url === "/users/@me/channels");
    assert.deepEqual(open?.body, { recipient_id: ALT });
    const made = "9" + (sent.indexOf(open) + 1);
    assert.ok(sent.some(s => s.url === `/channels/${made}/messages`), JSON.stringify(sent.map(s => s.url)));
    globalThis.dmOf = { 7: "900", [ALT]: "901" };
});
await test("v8.0: a second account that can't be reached is told once, and nothing breaks", async () => {
    await altSetup();
    globalThis.dmOf = { 7: "900" };
    const real = globalThis.rest.post;
    globalThis.rest.post = data => data.url === "/users/@me/channels" ? Promise.reject({ status: 403 }) : real(data);
    globalThis.toasts.length = 0;
    engine.alertUser("Your lock", "a");
    engine.alertUser("Your lock", "b");
    await later(30);
    globalThis.rest.post = real;
    assert.equal(globalThis.toasts.filter(t => /second account couldn't be reached/.test(t)).length, 1, JSON.stringify(globalThis.toasts));
    assert.equal(altPosts().length, 0);
    assert.equal(globalThis.errors.length, 0);
    globalThis.dmOf = { 7: "900", [ALT]: "901" };
});
await test("v8.0: quiet hours hold alerts, and a flood is held to three a minute", async () => {
    await altSetup({ alertQuiet: "00:00-23:59" });
    engine.alertUser("Your lock", "one");
    engine.alertUser("Your lock", "two");
    await later(20);
    assert.equal(altPosts().length, 0);
    globalThis.store.alertQuiet = "";
    engine.flushAlerts();
    await later(20);
    assert.equal(altPosts().length, 1);
    assert.match(altPosts()[0].body.content, /2 alerts while you were away/);
});
await test("v8.0: a flood of alerts is held to three messages a minute", async () => {
    await altSetup();
    for (let i = 0; i < 6; i++) engine.alertUser("Your lock", `n${i}`);
    await later(20);
    assert.equal(altPosts().length, 3);
    engine.flushAlerts(Date.now() + 61_000);
    await later(20);
    assert.equal(altPosts().length, 6, "the rest follows once the minute is over");
});
await test("v8.0: the second account can ask for cards, and nothing else it writes does anything", async () => {
    await altSetup();
    incoming("!status", ALT, { channel_id: "901" });
    await later(30);
    assert.match(altPosts().map(p => p.body.content).join("\n"), /Safeword/);
    sent.length = 0;
    incoming("!lock 1h", ALT, { channel_id: "901" });
    incoming("!gag", ALT, { channel_id: "901" });
    incoming("!status", ALT, { channel_id: "100" });
    await later(30);
    assert.equal(state.getState().lock, null);
    assert.deepEqual(state.getState().soft, []);
    assert.equal(sent.length, 0, "no answer anywhere else");
    // and an account that is one of your keyholders stays one
    Object.assign(globalThis.store, { keyholders: { 7: { ...types.DEFAULT_PERMISSIONS }, [ALT]: { ...types.DEFAULT_PERMISSIONS, gag: true } } });
    incoming("!gag", ALT, { channel_id: "901" });
    await later(30);
    assert.ok(state.getState().soft.length > 0 || state.getState().lock, "a keyholder's own commands still work");
});
await test("v8.0: !alerts lists what was sent, and a dare is read to you on every screen", async () => {
    await altSetup();
    engine.alertUser("Your lock", "Added 5m.");
    const place = engine.placeOf("100");
    const out = engine.runCommand(commands.parseCommand("!alerts").command, { kind: "self" }, place);
    assert.match(out.reply, /\*\*Your last alerts\*\*\n- just now: Your lock: Added 5m\./);
    const now = Date.now();
    state.setState({
        ...types.emptyState(), collar: "7", collarUntil: now + HOUR, dares: { on: true, texts: ["touch your toes"], by: "7" },
        timed: [{ type: "restraint", restraint: "hood", until: now + 10 * MINUTE, source: "penalty" }]
    });
    sent.length = 0;
    const taken = engine.runCommand(commands.parseCommand("!dodare").command, { kind: "self", typed: true, id: "1" }, place);
    await later(20);
    assert.ok(!taken.refused, taken.reply);
    // among the last few: the update card comes by itself, 20 seconds after a start
    assert.ok(globalThis.alerts.slice(-3).includes("Voicebox: Your dare"), String(globalThis.alerts.slice(-3)));
    assert.ok(altPosts().some(p => p.body.content.includes("touch your toes")), "the second account gets the dare too");
    state.setState(types.emptyState());
});
await test("v8.0: a holder's angry reaction is a rude strike, and does nothing without a jar or tax", async () => {
    await altSetup({ keyholders: { 90: { ...types.DEFAULT_PERMISSIONS, punish: true }, 91: { ...types.DEFAULT_PERMISSIONS, punish: true } } });
    const now = Date.now();
    state.setState({ ...types.emptyState(), collar: "7", collarStart: now, collarUntil: now + HOUR });
    react("😠", "90");
    assert.equal(state.getState().sass, undefined);
    state.setState({
        ...types.emptyState(), collar: "7", collarStart: now, collarUntil: now + HOUR,
        sass: { fill: 0, every: 3, full: "corner", drainMs: HOUR, at: now, by: "7" }
    });
    react("😠", "91");
    assert.equal(state.getState().sass.fill, 1);
    state.setState(types.emptyState());
});

// ---- V8.0: put-on animations and the sack ----
const wornNow = (...keys) => ({ ...types.noRestraints(), ...Object.fromEntries(keys.map(k => [k, true])) });
await test("v8.0: pieces that went on are found, heaviest first, and nothing else shows", () => {
    const np = (before, after, extra) => pieces.newPieces(wornNow(...before), wornNow(...after), extra);
    assert.deepEqual(np([], ["straitjacket"]), ["jacket"]);
    assert.deepEqual(np([], ["armbinder"]), ["binder"]);
    assert.deepEqual(np([], ["hood", "straitjacket", "mitts", "blindfold", "cuffs"]), ["jacket", "hood", "blindfold", "cuffs", "mitts"]);
    assert.deepEqual(np([], ["sack"]), ["sack"]);
    assert.deepEqual(np(["hood"], ["hood", "mitts"]), ["mitts"], "what was on already shows nothing");
    assert.deepEqual(np(["hood"], []), [], "taking off shows nothing");
    assert.deepEqual(np([], ["slowwalk", "nopings"]), []);
    assert.deepEqual(np([], ["heavycuffs", "cuffs"]), ["cuffs"], "one drawing per kind");
    assert.deepEqual(np([], ["shackles", "choker", "voice"]), ["shackles", "choker", "gag"]);
    assert.deepEqual(np([], [], { lock: true }), ["lock"]);
    assert.deepEqual(np([], ["hood"], { gag: true, lock: true }), ["hood", "lock", "gag"]);
});

await test("v8.0: one animation is chosen with a count of the rest, and every piece has a move and its own drawing", () => {
    assert.equal(pieces.chooseAnimation([]), null);
    assert.deepEqual(pieces.chooseAnimation(["jacket", "hood", "mitts"]), { piece: "jacket", move: "cinch", more: 2 });
    assert.deepEqual(pieces.chooseAnimation(["gag"]), { piece: "gag", move: "buckle", more: 0 });
    const drawn = piece => decodeURIComponent(pieces.pieceImage(piece).split(",")[1]);
    for (const piece of pieces.PIECES) {
        assert.ok(pieces.MOVES[piece], piece);
        assert.ok(pieces.pieceImage(piece).startsWith("data:image/svg+xml,"), piece);
        assert.ok(drawn(piece).includes(`data-piece="${piece}"`), piece);
    }
    assert.equal(new Set(pieces.PIECES.map(p => pieces.pieceImage(p))).size, pieces.PIECES.length);
    assert.ok(!drawn("hood").includes("#00ff00") && decodeURIComponent(pieces.pieceImage("hood", "#00ff00").split(",")[1]).includes("#00ff00"));
    assert.ok(!decodeURIComponent(pieces.pieceImage("hood", '#ff0000"><script>').split(",")[1]).includes("script"), "only a real colour is drawn");
});

await test("v8.0: a sack is a hood, mitts and muffled ears in one piece, and comes off whole", () => {
    assert.ok(types.RESTRAINTS.includes("sack"));
    const worn = events.effectiveRestraints({ ...types.emptyState(), restraints: wornNow("sack") }, NOW);
    for (const key of ["sack", "hood", "mitts", "muffled"]) assert.ok(worn[key], key);
    assert.ok(!events.effectiveRestraints(types.emptyState(), NOW).hood);
    const keys = holder({ restrain: true });
    const put = run(types.emptyState(), "!restrain sack on", keys);
    assert.ok(put.state.restraints.sack, put.reply);
    const off = run(put.state, "!restrain sack off", keys);
    assert.ok(!off.state.restraints.sack && !events.effectiveRestraints(off.state, NOW).hood);
    assert.equal(types.RESTRAINT_NAMES.sack, "Sack");
});

const shownPieces = () => globalThis.elements.filter(e => e.className?.startsWith("vc-voicebox-piece"));
const shownSweeps = () => globalThis.elements.filter(e => e.className?.startsWith("vc-voicebox-sweep"));
await test("v8.0: a piece going on plays its animation, replaced rather than piled up", async () => {
    Object.assign(globalThis.store, { putOnMotion: true });
    await freshReplies();
    state.setState(types.emptyState());
    state.setState({ ...types.emptyState(), restraints: wornNow("straitjacket") });
    assert.equal(shownPieces().length, 1);
    assert.equal(shownPieces()[0].className, "vc-voicebox-piece vc-voicebox-move-cinch");
    assert.equal(shownSweeps()[0]?.className, "vc-voicebox-sweep vc-voicebox-sweep-cinch");
    assert.match(shownPieces()[0].style.backgroundImage, /^url\("data:image\/svg\+xml,/);
    state.setState({ ...types.emptyState(), restraints: wornNow("straitjacket", "hood", "mitts") });
    assert.equal(shownPieces().length, 1, "replaced");
    assert.equal(shownPieces()[0].className, "vc-voicebox-piece vc-voicebox-move-drop");
    assert.equal(shownPieces()[0].textContent, "+1");
    await freshReplies();
    assert.equal(shownPieces().length + shownSweeps().length, 0, "stopping the plugin clears it");
});
await test("v8.0: nothing plays when a piece comes off, when it is switched off, and timed ones and locks count", async () => {
    Object.assign(globalThis.store, { putOnMotion: true });
    await freshReplies();
    state.setState({ ...types.emptyState(), restraints: wornNow("hood") });
    await freshReplies();
    state.setState(types.emptyState());
    assert.equal(shownPieces()[0]?.className, "vc-voicebox-piece vc-voicebox-move-release", "coming off plays a short release");
    await freshReplies();
    globalThis.store.putOnMotion = false;
    state.setState({ ...types.emptyState(), restraints: wornNow("straitjacket") });
    assert.equal(shownPieces().length, 0, "switched off");
    globalThis.store.putOnMotion = true;
    state.setState(types.emptyState());
    state.setState({ ...types.emptyState(), timed: [{ type: "restraint", restraint: "blindfold", until: Date.now() + HOUR, source: "penalty" }] });
    assert.equal(shownPieces()[0]?.className, "vc-voicebox-piece vc-voicebox-move-wrap");
    state.setState(types.emptyState());
    state.setState(locked());
    assert.equal(shownPieces()[0]?.className, "vc-voicebox-piece vc-voicebox-move-buckle");
    state.setState(types.emptyState());
    await freshReplies();
});

// ---- V9.0: more animations ----
await test("v9.0: pieces that came off are found the same way and play a release; a bandage and a shake exist", () => {
    assert.deepEqual(pieces.newPieces(wornNow("hood", "mitts"), wornNow("hood")), []);
    assert.deepEqual(pieces.removedPieces(wornNow("hood", "mitts"), wornNow("hood")), ["mitts"]);
    assert.deepEqual(pieces.removedPieces(wornNow("sack", "hood", "mitts"), wornNow(), { lock: true }), ["sack", "lock"]);
    assert.deepEqual(pieces.chooseAnimation(["hood", "lock"], "release"), { piece: "hood", move: "release", more: 1 });
    assert.deepEqual(pieces.newPieces(wornNow(), wornNow(), { wrap: true }), ["bandage"]);
    assert.equal(pieces.MOVES.bandage, "wrap");
    assert.ok(decodeURIComponent(pieces.pieceImage("bandage")).includes('data-piece="bandage"'));
    for (const move of ["cinch", "drop", "wrap", "clasp", "cover", "buckle", "release", "shake"]) assert.ok(pieces.SOUND_OF[move], move);
});

await test("v9.0: the new pieces take colours, and the jacket, binder and sack are on the avatar", () => {
    for (const piece of ["jacket", "binder", "sack", "shackles", "choker"]) {
        assert.ok(types.GEAR_PIECES.includes(piece), piece);
        assert.equal(commands.parseCommand(`!gearcolour ${piece} white`).command.gear, piece);
    }
    const s = { ...collared(), restraints: wornNow("straitjacket", "armbinder", "sack") };
    const parts = collarArt.wornParts(s, NOW);
    for (const part of ["jacket", "binder", "sack"]) assert.ok(parts.includes(part), part);
    const art = decodeURIComponent(collarArt.collarImage(s, { now: NOW }).split(",")[1]);
    for (const part of ["jacket", "binder", "sack"]) assert.ok(art.includes(`data-part="${part}"`), part);
    const coloured = decodeURIComponent(collarArt.collarImage({ ...s, gearColours: { jacket: "#123456" } }, { now: NOW }).split(",")[1]);
    assert.ok(coloured.includes("#123456"));
});

await test("v9.0: a failed struggle shakes the piece, and the sack and straps show on the window", async () => {
    const worn = { ...locked(), restraints: wearingAll("hood") };
    const allowed = run(worn, "!struggle on", everything).state;
    assert.equal(run(allowed, "!struggle hood", { kind: "self" }, { rng: () => 0.9 }).struggled, "hood");
    assert.equal(run(allowed, "!struggle hood", { kind: "self" }, { rng: () => 0.1 }).struggled, undefined);
    state.setState({ ...types.emptyState(), restraints: wornNow("sack", "armbinder") });
    restraintsSync();
    assert.ok(globalThis.classes["vc-voicebox-sack"] && globalThis.classes["vc-voicebox-armbinder"]);
    state.setState(types.emptyState());
    restraintsSync();
    assert.ok(!globalThis.classes["vc-voicebox-sack"]);
});

await test("v9.0: pieces play their own sounds and colours, and a lock opening plays too", async () => {
    Object.assign(globalThis.store, { putOnMotion: true, soundEffects: true, soundVolume: 50 });
    await freshReplies();
    state.setState({ ...types.emptyState(), gearColours: { jacket: "#123456" } });
    heard();
    state.setState({ ...types.emptyState(), gearColours: { jacket: "#123456" }, restraints: wornNow("straitjacket") });
    await later(30);
    assert.ok(heard().includes(700), "the cinch");
    assert.ok(shownPieces()[0].style.backgroundImage.includes("%23123456"), "its colour");
    state.setState({ ...types.emptyState(), gearColours: { jacket: "#123456" }, lock: locked().lock });
    await freshReplies();
    state.setState({ ...types.emptyState(), gearColours: { jacket: "#123456" } });
    assert.equal(shownPieces()[0]?.className, "vc-voicebox-piece vc-voicebox-move-release", "the lock springs open");
    globalThis.store.soundEffects = false;
    state.setState(types.emptyState());
    await freshReplies();
});

await test("v9.0: !set find looks settings up by part of a name, and !help shows one command", () => {
    assert.equal(commands.parseCommand("!set find motion").command.find, "motion");
    assert.deepEqual(ownSettings.searchSettings("motion").sort(), ["collarMotion", "putOnMotion"]);
    assert.deepEqual(ownSettings.searchSettings("zzzz"), []);
    assert.equal(commands.parseCommand("!set find").ok, false);
    assert.equal(commands.parseCommand("!help sass").command.about, "sass");
    assert.equal(commands.parseCommand("!help locks").command.topic, "locks");
    assert.equal(commands.parseCommand("!help nonsense").ok, false);
    assert.ok(help.commandHelp("sass").includes("!sass 5 corner 30m"));
    assert.match(help.commandHelp("zap"), /!zap|No examples/);
    assert.equal(run(types.emptyState(), "!help sass", holder({ punish: true })).reply, help.commandHelp("sass"));
});

// ---- V9.1: conduct strikes, more punishments and surprises ----
await test("v9.1: every restraint can be a punishment, and has its name in the list", () => {
    for (const key of types.RESTRAINTS) {
        assert.ok(types.PUNISHMENTS.includes(key), `${key} isn't a punishment`);
        assert.ok(penalties.PUNISHMENT_LABELS[key], `${key} has no label`);
    }
});

await test("v9.1: more things can come as surprises, each with its own switch", () => {
    const added = ["sack", "armbinder", "deafen", "shackles", "hobble", "blindtype", "nameshuffle", "petspeak"];
    for (const kind of added) {
        assert.ok(types.SURPRISES.includes(kind), kind);
        const setting = `surprise${kind[0].toUpperCase()}${kind.slice(1)}`;
        assert.ok(setting in globalThis.def, setting);
        assert.ok(setting in ownSettings.OWN_SETTINGS, setting);
        assert.ok(types.RESTRAINTS.includes(kind), kind);
    }
    for (const kind of types.SURPRISES) assert.ok(kind === "gag" || types.RESTRAINTS.includes(kind), kind);
    assert.ok(conduct.CHAOS_CLASSES.heavy.includes("sack"));
});

const ladderOn = (s = V8_COLLAR()) => run(s, "!conduct 1: whisper; 2: hood", caller).state;
await test("v9.1: the strike commands are read", () => {
    for (const line of ["!strike", "!good"]) { okLine(line); badLine(`${line} now`); }
    assert.equal(okLine("!conduct 1: whisper; 3: corner").text, "1: whisper; 3: corner");
    assert.deepEqual([okLine("!conduct fade 30m").action, okLine("!conduct fade 30m").durationMs], ["fade", 30 * MINUTE]);
    assert.equal(okLine("!conduct off").toggle, false);
    for (const line of ["!conduct", "!conduct fade", "!conduct 1: whisper !shout", "!conduct fade 8d"]) badLine(line);
});

await test("v9.1: a conduct ladder is the holder's, checked, and its words never come back", () => {
    const set = run(V8_COLLAR(), "!conduct 1: whisper; 2: hood", caller);
    assert.ok(!set.refused, set.reply);
    assert.equal(set.state.conduct.ladder, "1: whisper; 2: hood");
    assert.ok(!set.reply.includes("whisper"));
    assert.ok(run(V8_COLLAR(), "!conduct 1: nonsense", caller).refused, "unknown punishments are refused");
    assert.ok(run(V8_COLLAR(), "!conduct 1: wand", caller).refused, "a toy needs the Toys permission");
    assert.ok(!run(V8_COLLAR(), "!conduct 1: wand", holder({ punish: true, toys: true })).refused);
    assert.ok(run(V8_COLLAR(), "!conduct 1: whisper", other).refused, "only the collar's holder");
    assert.ok(run(types.emptyState(), "!conduct 1: whisper", caller).refused, "needs a collar");
    assert.equal(run(set.state, "!conduct off", caller).state.conduct, undefined);
    assert.equal(run(set.state, "!conduct fade 30m", caller).state.conduct.fadeMs, 30 * MINUTE);
    assert.equal(set.state.conduct.fadeMs, 60 * MINUTE, "an hour of quiet per strike unless told");
});

await test("v9.1: !strike counts, and brings what the ladder says, without a lock", () => {
    const s0 = ladderOn();
    assert.ok(run(V8_COLLAR(), "!strike", caller).refused, "needs a ladder first");
    assert.ok(mineRun(s0, "!strike").refused, "not for yourself");
    assert.ok(run(s0, "!strike", holder({ punish: false })).refused);
    const one = run(s0, "!strike", caller);
    assert.equal(one.state.conduct.strikes, 1);
    assert.deepEqual(penaltyEffects(one.state).map(e => e.layer), ["whisper"]);
    assert.match(one.reply, /Strike 1/);
    assert.ok(!one.reply.includes("whisper"));
    const two = run(one.state, "!strike", other);
    assert.equal(two.state.conduct.strikes, 2);
    assert.ok(penaltyEffects(two.state).some(e => e.restraint === "hood"));
    const three = run(two.state, "!strike", caller);
    assert.equal(three.state.conduct.strikes, 3);
    assert.ok(penaltyEffects(three.state).filter(e => e.restraint === "hood").length >= 1, "past the top rung the top rung keeps landing");
    assert.equal(penaltyEffects(run(ladderOn(), "!strike", caller).state).every(e => e.source === "penalty"), true);
});

await test("v9.1: a toy on the ladder lands only when whoever strikes holds Toys", () => {
    const withToy = run(V8_COLLAR(), "!conduct 1: wand; 2: hood", holder({ punish: true, toys: true })).state;
    const plain = run(withToy, "!strike", caller);
    assert.equal((plain.state.toys ?? []).length, 0, "Punish alone doesn't start a toy");
    assert.match(plain.reply, /Strike 1/);
    // a good mark is for whoever set the ladder or the jar, or the collar's holder
    assert.ok(run({ ...withToy, conduct: { ...withToy.conduct, strikes: 2, by: "9" } }, "!good", other).refused, "not for any other keyholder");
    assert.ok(!run({ ...withToy, conduct: { ...withToy.conduct, strikes: 2, by: "8" } }, "!good", other).refused, "the one who set it may");
    assert.ok(!run({ ...withToy, conduct: { ...withToy.conduct, strikes: 2, by: "9" } }, "!good", caller).refused, "and the collar's holder");
    const toyed = run(withToy, "!strike", holder({ punish: true, toys: true }));
    assert.equal(toyed.state.toys.length, 1);
    const jar = run(run(withToy, "!sass 5 corner 30m", caller).state, "!rude", caller);
    assert.equal((jar.state.toys ?? []).length, 0, "nor does being rude");
});

await test("v9.1: !good takes a strike back, and a quiet hour fades one", () => {
    let s = ladderOn();
    for (let i = 0; i < 3; i++) s = run(s, "!strike", caller).state;
    const good = run(s, "!good", caller);
    assert.equal(good.state.conduct.strikes, 2);
    assert.ok(mineRun(s, "!good").refused);
    assert.equal(run(types.emptyState(), "!good", caller).refused, true);
    assert.equal(run(ladderOn(), "!good", caller).state.conduct.strikes, 0, "never below none");
    assert.ok(run({ ...steelOn({ collarStart: NOW }), conduct: s.conduct }, "!good", other).refused, "under a steel collar only the holder takes strikes back");
    assert.ok(run({ ...steelOn({ collarStart: NOW }), conduct: s.conduct }, "!strike", other).state.conduct.strikes > s.conduct.strikes, "but anybody may add one");
    const faded = conduct.tickConduct(s, NOW + 61 * MINUTE, () => 0.5);
    assert.equal(faded.state.conduct.strikes, 2);
    assert.equal(conduct.tickConduct(s, NOW + 30 * MINUTE, () => 0.5).state, s, "nothing yet");
    assert.equal(conduct.tickConduct(s, NOW + 3 * HOUR + MINUTE, () => 0.5).state.conduct.strikes, 0);
    const withJar = run(run(V8_COLLAR({ conduct: s.conduct }), "!sass 5 corner 30m", caller).state, "!rude", caller).state;
    assert.equal(withJar.conduct.strikes, s.conduct.strikes + 1, "rudeness is a strike too when there is a ladder");
    assert.equal(run(withJar, "!good", caller).state.sass.fill, 0, "a good mark drains the jar too");
});

await test("v9.1: strikes show in the status, and leave with the collar or the safeword", () => {
    let s = ladderOn();
    s = run(s, "!strike", caller).state;
    assert.match(run(s, "!status", caller).reply, /Strikes\*\* 1/);
    assert.ok("conduct" in types.noCollar());
    assert.equal(lock.releaseEverything(s, NOW).conduct, undefined);
});

// ---- V9.2: the phone ----
await test("v9.2: alert kinds can be muted one by one", () => {
    assert.equal(alerts.isMuted("toy, rude", "toy"), true);
    assert.equal(alerts.isMuted("Toy,RUDE", "rude"), true);
    assert.equal(alerts.isMuted("toy, rude", "dare"), false);
    assert.equal(alerts.isMuted("", "toy"), false);
    assert.equal(alerts.isMuted("nonsense, toy", "other"), false, "only the real kinds count");
});
await test("v9.2: the morning summary is due once a day, in the chosen hour", () => {
    const at = h => new Date(2026, 0, 5, h, 10).getTime();
    assert.equal(alerts.summaryDue(0, undefined, at(8)), false, "off");
    assert.equal(alerts.summaryDue(8, undefined, at(8)), true);
    assert.equal(alerts.summaryDue(8, undefined, at(9)), false, "only in its hour");
    assert.equal(alerts.summaryDue(8, alerts.dayKey(at(8)), at(8)), false, "once a day");
    assert.equal(alerts.summaryDue(8, alerts.dayKey(at(8)) - 1, at(8)), true);
});
await test("v9.2: !confirm may be sent from the second account", () => {
    assert.equal(alerts.phoneCommand("!confirm"), "confirm");
    assert.equal(alerts.phoneCommand("!confirm now"), null);
});

await test("v9.2: a muted kind isn't sent, the others are", async () => {
    await altSetup({ alertMuted: "toy" });
    engine.alertUser("Toys", "A wand starts.");
    engine.alertUser("Your lock", "Added 5m.");
    await later(20);
    assert.equal(altPosts().length, 1);
    assert.match(altPosts()[0].body.content, /Your lock/);
    globalThis.store.alertMuted = "";
});
await test("v9.2: the morning summary goes to the second account once, in its hour", async () => {
    await altSetup({ alertSummaryHour: new Date().getHours() || 1 });
    const now = new Date();
    now.setHours(globalThis.store.alertSummaryHour, 5, 0, 0);
    engine.sendSummaryIfDue(now.getTime());
    await later(20);
    assert.equal(altPosts().length, 1);
    assert.match(altPosts()[0].body.content, /Good morning/);
    assert.ok(state.getState().summaryDay !== undefined);
    engine.sendSummaryIfDue(now.getTime() + 60_000);
    await later(20);
    assert.equal(altPosts().length, 1, "once a day");
    globalThis.store.alertSummaryHour = 0;
});
await test("v9.2: !confirm from the second account is answered there", async () => {
    await altSetup();
    incoming("!confirm", ALT, { channel_id: "901" });
    await later(30);
    assert.ok(altPosts().length >= 1, JSON.stringify(sent.map(s => s.url)));
});
await test("v9.2: a live card is posted quietly once and then edited, not posted again", async () => {
    await altSetup();
    // switched on after the plugin started, so the first card is the one asked for here
    globalThis.store.alertLive = true;
    const now = Date.now();
    await engine.refreshLiveCard(now);
    const first = altPosts();
    assert.equal(first.length, 1);
    assert.match(first[0].body.content, /Live status/);
    assert.equal(first[0].body.flags, 4096, "no buzz on the phone");
    await engine.refreshLiveCard(now + 10_000);
    assert.equal(altPosts().length, 1, "not before a minute is up");
    state.setState({ ...state.getState(), restraints: { ...state.getState().restraints, hood: true } });
    await engine.refreshLiveCard(now + 70_000);
    assert.equal(altPosts().length, 1);
    const edit = sent.find(s => s.m === "patch" && /\/channels\/901\/messages\//.test(s.url));
    assert.ok(edit, "edited in place");
    assert.match(edit.body.content, /Live status/);
    state.setState(types.emptyState());
    globalThis.store.alertLive = false;
});

// ---- V9.3: play ----
await test("v9.3: !inspect lists each piece with its time, for anyone who may ask", () => {
    const s = { ...types.emptyState(), restraints: wornNow("hood"), timed: [{ type: "restraint", restraint: "mitts", until: NOW + 20 * MINUTE, source: "penalty" }] };
    const reply = run(s, "!inspect", caller).reply;
    assert.match(reply, /Hood: until it is taken off/);
    assert.match(reply, /Mitts: 20m left \(a punishment\)/);
    assert.equal(run(types.emptyState(), "!inspect", caller).reply, "Nothing is on.");
    assert.ok(!mineRun(s, "!inspect").refused);
    badLine("!inspect now");
});

await test("v9.3: the roulette puts a random outfit on for a time, never more than five, never what is on already", () => {
    const keys = holder({ restrain: true });
    const r = run(types.emptyState(), "!roulette 4 10m", keys, { rng: () => 0.3 });
    assert.ok(!r.refused, r.reply);
    assert.equal(r.state.timed.length, 4);
    assert.equal(new Set(r.state.timed.map(e => e.restraint)).size, 4);
    assert.ok(r.state.timed.every(e => e.source === "command" && e.until === NOW + 10 * MINUTE));
    assert.equal(run(types.emptyState(), "!roulette", keys).state.timed.length, 3, "three unless told");
    assert.equal(run(types.emptyState(), "!roulette 2 3h", keys).state.timed[0].until, NOW + HOUR, "an hour at most");
    const worn = run({ ...types.emptyState(), restraints: wornNow("hood", "mitts", "cuffs") }, "!roulette 5", keys, { rng: () => 0 });
    assert.ok(worn.state.timed.every(e => !["hood", "mitts", "cuffs"].includes(e.restraint)));
    assert.ok(run(types.emptyState(), "!roulette", holder({ restrain: false })).refused);
    badLine("!roulette 6");
    badLine("!roulette now");
});

await test("v9.3: a race puts a piece on every so often until the line is typed", () => {
    const keys = holder({ restrain: true });
    okLine("!race 2m Please stop");
    for (const line of ["!race", "!race Please stop", "!race 10s Please stop", "!race 2m !shout", "!race 2m"]) badLine(line);
    const set = run(types.emptyState(), "!race 2m Please stop", keys);
    assert.ok(!set.refused, set.reply);
    assert.ok(!set.reply.includes("Please stop"), "the line is never repeated");
    assert.deepEqual([set.state.race.line, set.state.race.everyMs, set.state.race.next, set.state.race.left.length], ["Please stop", 2 * MINUTE, NOW + 2 * MINUTE, 6]);
    assert.ok(mineRun(types.emptyState(), "!race 2m Please stop").refused, "not for yourself");
    assert.ok(run(types.emptyState(), "!race 2m Please stop", holder({ restrain: false })).refused);
    assert.equal(run(set.state, "!race off", keys).state.race, undefined);
    // ending it is for whoever set it, or the collar's holder
    const theirs = { ...V8_COLLAR(), race: { ...set.state.race, by: "9" } };
    assert.ok(run(theirs, "!race off", { ...other, perms: { ...other.perms, restrain: true } }).refused, "not for any other keyholder");
    assert.equal(run(theirs, "!race off", caller.perms.restrain ? caller : holder({ restrain: true })).state.race, undefined, "the collar's holder may");
    assert.equal(run({ ...theirs, race: { ...theirs.race, by: "8" } }, "!race off", { ...other, perms: { ...other.perms, restrain: true } }).state.race, undefined, "and the one who set it");
    assert.equal(play.tickRace(set.state, NOW + MINUTE).state, set.state, "nothing yet");
    const first = play.tickRace(set.state, NOW + 2 * MINUTE);
    assert.equal(first.state.timed.length, 1);
    assert.equal(first.state.race.left.length, 5);
    assert.equal(first.state.race.next, NOW + 4 * MINUTE);
    assert.equal(first.events.length, 1);
    const caughtUp = play.tickRace(set.state, NOW + 7 * MINUTE);
    assert.equal(caughtUp.state.timed.length, 3, "a pause in the plugin catches up, but only what was due");
    const all = play.tickRace(set.state, NOW + 30 * MINUTE);
    assert.equal(all.state.timed.length, 6);
    assert.equal(all.state.race, undefined, "over when every piece is on");
    assert.match(all.events.at(-1), /every piece is on/);
    assert.ok(play.raceWon(set.state, "please stop") && play.raceWon(set.state, "  Please stop  "));
    assert.ok(!play.raceWon(set.state, "please stop now") && !play.raceWon(types.emptyState(), "please stop"));
    assert.ok("race" in types.unbound());
});

// ---- Addons: the Buttplug protocol in every version, and patterns ----
const idMaker = () => { let n = 100; return () => n++; };
await test("addons: the handshake reads right for every protocol version, tried in order", () => {
    assert.deepEqual(bp.VERSIONS, [3, 4, 2, 1]);
    assert.deepEqual([3, 4, 2, 1].map(bp.nextVersion), [4, 2, 1, null]);
    assert.deepEqual(bp.handshake(4, 7), { RequestServerInfo: { Id: 7, ClientName: "Voicebox", ProtocolVersionMajor: 4, ProtocolVersionMinor: 0 } });
    assert.deepEqual(bp.handshake(3, 7).RequestServerInfo, { Id: 7, ClientName: "Voicebox", MessageVersion: 3 });
    assert.equal(bp.handshake(2, 1).RequestServerInfo.MessageVersion, 2);
    assert.equal(bp.handshake(1, 1).RequestServerInfo.MessageVersion, 1);
    assert.deepEqual([{ ProtocolVersionMajor: 4 }, { MessageVersion: 2 }, {}, { MessageVersion: 9 }].map(bp.serverVersion), [4, 2, null, null]);
});
await test("addons: toys are read from every version's device list, vibration only", () => {
    const four = bp.readToys(4, { Devices: { 0: { DeviceName: "Rabbit", DeviceIndex: 0, DeviceFeatures: {
        0: { FeatureIndex: 0, Output: { Vibrate: { Value: [0, 20] } } }, 1: { FeatureIndex: 1, Output: { Rotate: { Value: [-20, 20] } } },
        2: { FeatureIndex: 2, Output: { Vibrate: { Value: [0, 10] } } }, 3: { FeatureIndex: 3, Input: { Battery: { Value: [[0, 100]], Command: ["Read"] } } }
    } } } });
    assert.deepEqual(four.get(0), { name: "Rabbit", motors: [{ index: 0, top: 20 }, { index: 2, top: 10 }] });
    const three = bp.readToys(3, { Devices: [{ DeviceName: "Test", DeviceIndex: 3, DeviceDisplayName: "Mine", DeviceMessages: { ScalarCmd: [{ ActuatorType: "Vibrate" }, { ActuatorType: "Constrict" }, { ActuatorType: "Vibrate" }] } }] });
    assert.deepEqual(three.get(3), { name: "Mine", motors: [{ index: 0 }, { index: 2 }] });
    for (const version of [2, 1]) assert.deepEqual(bp.readToys(version, { Devices: [{ DeviceName: "Old", DeviceIndex: 0, DeviceMessages: { VibrateCmd: { FeatureCount: 2 } } }] }).get(0).motors, [{ index: 0 }, { index: 1 }]);
    assert.deepEqual(bp.readToys(4, { Devices: { 0: { DeviceName: "Stroker", DeviceIndex: 0, DeviceFeatures: {} } } }).get(0).motors, []);
    assert.equal(bp.readToys(3, { Devices: [{ DeviceName: "No index" }, null] }).size, 0, "nonsense is left out");
    assert.equal(bp.readToys(4, undefined).size, 0);
});
await test("addons: vibrate and stop messages are right for every version", () => {
    const toy4 = { name: "t", motors: [{ index: 0, top: 20 }, { index: 2, top: 10 }] };
    assert.deepEqual(bp.vibrate(4, 5, toy4, 0.4, idMaker()), [
        { OutputCmd: { Id: 100, DeviceIndex: 5, FeatureIndex: 0, Command: { Vibrate: { Value: 8 } } } },
        { OutputCmd: { Id: 101, DeviceIndex: 5, FeatureIndex: 2, Command: { Vibrate: { Value: 4 } } } }
    ]);
    assert.equal(bp.vibrate(4, 0, toy4, 0.001, idMaker())[0].OutputCmd.Command.Vibrate.Value, 1, "above nothing is never rounded down to nothing");
    assert.equal(bp.vibrate(4, 0, toy4, 0, idMaker())[0].OutputCmd.Command.Vibrate.Value, 0);
    assert.equal(bp.vibrate(4, 0, toy4, 7, idMaker())[0].OutputCmd.Command.Vibrate.Value, 20, "never above the top");
    const toy3 = { name: "t", motors: [{ index: 0 }, { index: 2 }] };
    assert.deepEqual(bp.vibrate(3, 5, toy3, 0.4, idMaker()), [{ ScalarCmd: { Id: 100, DeviceIndex: 5, Scalars: [{ Index: 0, Scalar: 0.4, ActuatorType: "Vibrate" }, { Index: 2, Scalar: 0.4, ActuatorType: "Vibrate" }] } }]);
    for (const version of [2, 1]) assert.deepEqual(bp.vibrate(version, 5, toy3, 0.4, idMaker()), [{ VibrateCmd: { Id: 100, DeviceIndex: 5, Speeds: [{ Index: 0, Speed: 0.4 }, { Index: 2, Speed: 0.4 }] } }]);
    assert.deepEqual(bp.vibrate(3, 0, { name: "none", motors: [] }, 0.5, idMaker()), []);
    assert.deepEqual(bp.stopAll(4, 9), { StopCmd: { Id: 9, Outputs: true } });
    for (const version of [3, 2, 1]) assert.deepEqual(bp.stopAll(version, 9), { StopAllDevices: { Id: 9 } });
});
await test("addons: patterns are short, shares of your cap, and paced", () => {
    for (const [name, steps] of Object.entries(pat.PATTERNS)) {
        assert.ok(pat.patternLength(steps) <= pat.PATTERN_MAX_MS, name);
        assert.ok(steps.every(step => step.level >= 0 && step.level <= 1 && step.ms > 0), name);
    }
    const pulse = pat.PATTERNS.pulse;
    assert.deepEqual([0, 350, 600, pat.patternLength(pulse), 99999].map(at => pat.patternLevel(pulse, at)), [0.8, 0, 0.8, 0, 0]);
    assert.equal(pat.patternLevel(pulse, -5), 0);
    assert.deepEqual([pat.mayPlay([], NOW), pat.mayPlay([NOW - 1000], NOW), pat.mayPlay([NOW - 30_000], NOW)], [true, false, true]);
    assert.equal(pat.mayPlay([1, 2, 3, 4, 5, 6].map(n => NOW - n * 60_000 + 30), NOW), false, "six in ten minutes is the most");
    assert.deepEqual(pat.parsePatternMap("dare=pulse, rude = TICK, other=wave, nonsense=wave, toy=zap, lock", alerts.ALERT_KINDS), { dare: "pulse", rude: "tick", other: "wave" });
    assert.deepEqual(pat.parsePatternMap(undefined, alerts.ALERT_KINDS), {});
});

// ---- Addons: a real device through servers of every version ----
const serverDevices = version => version >= 4
    ? { Id: 2, Devices: { 0: { DeviceName: "Test toy", DeviceIndex: 0, DeviceMessageTimingGap: 0, DeviceFeatures: { 0: { FeatureIndex: 0, FeatureDescription: "Motor", Output: { Vibrate: { Value: [0, 20] } } } } } } }
    : version === 3 ? { Id: 2, Devices: [{ DeviceName: "Test toy", DeviceIndex: 0, DeviceMessages: { ScalarCmd: [{ StepCount: 20, ActuatorType: "Vibrate" }], StopDeviceCmd: {} } }] }
        : { Id: 2, Devices: [{ DeviceName: "Test toy", DeviceIndex: 0, DeviceMessages: { VibrateCmd: { FeatureCount: 1, StepCount: [20] }, StopDeviceCmd: {} } }] };
/** a server that answers by itself: the versions it takes are min to max, and it either says no or hangs up on the rest */
class ServerSocket extends FakeSocket {
    static rule = { min: 1, max: 4, silent: false };
    constructor(url) {
        super(url);
        setTimeout(() => { this.readyState = 1; this.onopen?.(); }, 0);
    }
    send(data) {
        super.send(data);
        const [type, body] = Object.entries(JSON.parse(data)[0])[0];
        if (type !== "RequestServerInfo") return;
        const asked = body.ProtocolVersionMajor ?? body.MessageVersion;
        const { min, max, silent } = ServerSocket.rule;
        if (asked < min || asked > max) {
            if (silent) return void setTimeout(() => this.close(), 0);
            return this.receive({ Error: { Id: body.Id, ErrorMessage: "Unsupported protocol version", ErrorCode: 3 } });
        }
        this.receive({ ServerInfo: asked >= 4 ? { Id: body.Id, ServerName: "Intiface", MaxPingTime: 0, ProtocolVersionMajor: 4, ProtocolVersionMinor: 0 } : { Id: body.Id, ServerName: "Intiface", MessageVersion: asked, MaxPingTime: 0 } });
        this.receive({ DeviceList: serverDevices(asked) });
    }
}
// later than any moment an earlier test drove the device at, or its toys count as old ones
let deviceClock = Date.now() + 100 * HOUR;
const playingFrom = from => [{ toy: { name: "wand", strength: 5, pattern: "steady", from, until: from + HOUR, by: "7", source: "command" }, level: 5 }];
const versionsAsked = list => list.map(s => s.sent[0]?.RequestServerInfo?.ProtocolVersionMajor ?? s.sent[0]?.RequestServerInfo?.MessageVersion);
let devicePort = 20000;
const connectDevice = async (rule = { min: 1, max: 4, silent: false }) => {
    await deviceRoom();
    // each server is a different address, so what was learned about the last one doesn't carry over
    globalThis.store.toyDeviceUrl = `ws://127.0.0.1:${++devicePort}`;
    globalThis.WebSocket = ServerSocket;
    ServerSocket.rule = rule;
    device.stopDevice();
    device.driveDevice([], Date.now());
    sockets.splice(0);
    device.keepDevice(Date.now());
    await later(90);
};
const restoreSockets = () => { globalThis.WebSocket = FakeSocket; ServerSocket.rule = { min: 1, max: 4, silent: false }; device.stopDevice(); globalThis.store.toyDevice = false; };

await test("addons: a server that only speaks protocol 4 is found by trying the versions in turn", async () => {
    await connectDevice({ min: 4, max: 4, silent: false });
    assert.deepEqual(versionsAsked(sockets), [3, 4]);
    assert.equal(device.deviceVersion(), 4);
    assert.match(device.deviceStatus(), /Test toy.*Protocol 4/);
    const start = (deviceClock += HOUR);
    device.driveDevice(playingFrom(start), start);
    const live = sockets.at(-1);
    assert.deepEqual(live.sent.filter(m => m.OutputCmd).map(m => m.OutputCmd.Command), [{ Vibrate: { Value: 8 } }], "40% of 20 steps");
    device.driveDevice([], start + 500);
    assert.equal(Object.keys(live.sent.at(-1))[0], "StopCmd");
    restoreSockets();
});
await test("addons: a server that hangs up instead of answering is tried with the next version", async () => {
    await connectDevice({ min: 4, max: 4, silent: true });
    assert.deepEqual(versionsAsked(sockets), [3, 4]);
    assert.equal(device.deviceVersion(), 4);
    restoreSockets();
});
await test("addons: an old server is found, remembered, and tried from the top again once it changes", async () => {
    await connectDevice({ min: 1, max: 2, silent: false });
    for (let i = 0; i < 100 && device.deviceVersion() !== 2; i++) await later(10);
    assert.deepEqual(versionsAsked(sockets), [3, 4, 2]);
    assert.equal(device.deviceVersion(), 2);
    const start = (deviceClock += HOUR);
    device.driveDevice(playingFrom(start), start);
    assert.deepEqual(sockets.at(-1).sent.find(m => m.VibrateCmd).VibrateCmd.Speeds, [{ Index: 0, Speed: 0.4 }]);
    // next time it goes straight to what worked
    device.stopDevice();
    sockets.splice(0);
    device.keepDevice(Date.now());
    await later(60);
    assert.deepEqual(versionsAsked(sockets), [2]);
    // the server is changed to speak newer ones only: what worked no longer does, so the list starts over
    ServerSocket.rule = { min: 3, max: 4, silent: false };
    device.stopDevice();
    sockets.splice(0);
    device.keepDevice(Date.now());
    await later(90);
    assert.deepEqual(versionsAsked(sockets), [2, 3]);
    assert.equal(device.deviceVersion(), 3);
    restoreSockets();
});
await test("addons: a server that takes no version is said so, and nothing is sent to a device", async () => {
    await connectDevice({ min: 9, max: 9, silent: false });
    // a busy computer takes longer over the four of them
    for (let i = 0; i < 100 && !/accept any/.test(device.deviceStatus()); i++) await later(10);
    assert.deepEqual(versionsAsked(sockets), [3, 4, 2, 1]);
    assert.match(device.deviceStatus(), /didn't accept any protocol version/);
    assert.equal(device.deviceVersion(), null);
    restoreSockets();
});
await test("addons: a pattern plays a share of your cap, stops by itself, and isn't piled up", async () => {
    await connectDevice();
    const live = sockets.at(-1);
    assert.equal(device.playPattern("tick"), "");
    assert.deepEqual(live.moves().at(-1), [{ Index: 0, Scalar: 0.32, ActuatorType: "Vibrate" }], "80% of a 40% cap");
    await later(420);
    assert.equal(live.last(), "StopAllDevices");
    assert.match(device.playPattern("tick"), /Too soon/);
    // your stop ends one at once
    device.stopDevice();
    globalThis.store.toyDevice = true;
    sockets.splice(0);
    device.keepDevice(Date.now());
    await later(60);
    const again = sockets.at(-1);
    assert.equal(device.playPattern("long"), "");
    assert.equal(again.last(), "ScalarCmd");
    device.stopPattern();
    assert.equal(again.last(), "StopAllDevices");
    // held still, or switched off, it doesn't play
    device.deviceHooks.blocked = () => true;
    assert.match(device.playPattern("pulse"), /held still/);
    device.deviceHooks.blocked = () => false;
    globalThis.store.toyDevice = false;
    assert.match(device.playPattern("pulse"), /device is off/);
    restoreSockets();
});
await test("addons: a pattern on a protocol 4 server is made of whole steps, and a pattern never passes your cap", async () => {
    await connectDevice({ min: 4, max: 4, silent: false });
    globalThis.store.toyDeviceStrength = 10;
    const live = sockets.at(-1);
    assert.equal(device.playPattern("pulse"), "");
    const values = live.sent.filter(m => m.OutputCmd).map(m => m.OutputCmd.Command.Vibrate.Value);
    assert.deepEqual(values, [2], "80% of 10% of 20 steps, rounded");
    assert.ok(values.every(Number.isInteger));
    restoreSockets();
});

// ---- Addons: where a connector may reach, how often, and what is written down ----
await test("addons: each connector reaches its own host and nothing else, and never a login in an address", () => {
    const ok = (id, url) => addonCore.allowedUrl(id, url) !== null;
    assert.ok(ok("chaster", "https://api.chaster.app/locks?status=active"));
    for (const url of ["http://api.chaster.app/locks", "https://api.chaster.app.evil.example/locks", "https://evil.example/locks", "https://api.chaster.app:8443/locks", "https://u:p@api.chaster.app/locks", "ftp://api.chaster.app/", "not a url"])
        assert.ok(!ok("chaster", url), url);
    assert.ok(ok("emlalock", "https://api.emlalock.com/info?userid=1&apikey=2"));
    for (const url of ["https://api.emlalock.com/add?userid=1", "http://api.emlalock.com/info", "https://emlalock.com/info"]) assert.ok(!ok("emlalock", url), url);
    assert.ok(ok("ntfy", "https://ntfy.sh/") && ok("ntfy", "https://push.example.org/") && ok("ntfy", "http://192.168.1.5:8080/") && ok("ntfy", "http://ntfy.local/"));
    assert.ok(!ok("ntfy", "http://example.com/") && !ok("ntfy", "http://8.8.8.8/"), "plain http is for your own network only");
    assert.ok(ok("homeassistant", "http://homeassistant.local:8123/api/services/light/turn_on") && ok("homeassistant", "https://ha.example.net/api/") && ok("homeassistant", "http://homeassistant:8123/api/"));
    assert.ok(!ok("homeassistant", "http://ha.example.net/api/") && !ok("homeassistant", "https://ha.example.net/auth/token"), "only the api, and plain http only at home");
    for (const path of ["/api/config", "/api/states", "/api/services/script/turn_on", "/api/services/lock/unlock", "/api/services/light/toggle", "/api/services/notify/", "/api/services/notify/a/b", "/api/../auth/token", "/api/error_log/x"])
        assert.ok(!ok("homeassistant", `http://homeassistant.local:8123${path}`), path);
    for (const path of ["/api/", "/api/error_log", "/api/services/light/turn_on", "/api/services/light/turn_off", "/api/services/notify/mobile_app_phone"])
        assert.ok(ok("homeassistant", `http://homeassistant.local:8123${path}`), path);
    assert.ok(!ok("ntfy", "https://ntfy.sh/mytopic") && !ok("ntfy", "https://ntfy.sh/v1/account"), "a push goes to the root and nowhere else");
    for (const host of ["localhost", "127.0.0.1", "10.2.3.4", "172.16.0.9", "172.31.255.1", "192.168.0.1", "169.254.1.1", "ha.local", "nas", "100.115.0.110", "100.64.0.1", "100.127.255.254", "box.tail1234.ts.net"]) assert.ok(addonCore.isPrivateHost(host), host);
    for (const host of ["8.8.8.8", "172.32.0.1", "172.15.0.1", "example.com", "192.169.0.1", "100.63.255.255", "100.128.0.1", "ts.net.example.com"]) assert.ok(!addonCore.isPrivateHost(host), host);
});
await test("addons: a connector keeps to its pace, waits out a refusal, and a plain no isn't trouble", () => {
    let guards = {};
    for (let i = 0; i < 20; i++) guards = addonCore.noteCall(guards, "chaster", NOW);
    const full = addonCore.mayCall(guards, "chaster", NOW + 100);
    assert.equal(full.ok, false);
    assert.match(full.why, /too many calls/);
    assert.equal(addonCore.mayCall(guards, "chaster", NOW + 61_000).ok, true);
    assert.equal(addonCore.mayCall(guards, "ntfy", NOW).ok, true, "each has its own");
    const refused = addonCore.noteAnswer({}, "chaster", NOW, 429, 90);
    assert.equal(addonCore.mayCall(refused, "chaster", NOW + 60_000).ok, false);
    assert.equal(addonCore.mayCall(refused, "chaster", NOW + 91_000).ok, true);
    const twice = addonCore.noteAnswer(refused, "chaster", NOW + 100_000, 500);
    assert.equal(twice.chaster.blockedUntil - (NOW + 100_000), 60_000, "each failure doubles the wait");
    let many = {};
    for (let i = 0; i < 20; i++) many = addonCore.noteAnswer(many, "ntfy", NOW, 0);
    assert.ok(many.ntfy.blockedUntil - NOW <= 15 * 60_000, "never more than a quarter of an hour");
    assert.equal(addonCore.noteAnswer(twice, "chaster", NOW + 200_000, 200).chaster.blockedUntil, 0, "an answer that worked clears it");
    const plain = {};
    assert.equal(addonCore.noteAnswer(plain, "chaster", NOW, 404), plain, "a no to what was asked isn't the service being unwell");
    assert.equal(addonCore.noteAnswer(plain, "chaster", NOW, 401), plain);
});
await test("addons: the call log shows host and path, never a query, a key or a body", () => {
    assert.deepEqual(addonCore.whereOf("https://api.emlalock.com/info?userid=77&apikey=KEY123"), { host: "api.emlalock.com", what: "/info" });
    let log;
    for (let i = 0; i < 50; i++) log = addonCore.logCall(log, { at: NOW + i * 1000, id: "emlalock", host: "api.emlalock.com", what: "/info", status: i === 49 ? 0 : 200, ok: i !== 49 });
    assert.equal(log.length, addonCore.CALL_LOG_LIMIT);
    const lines = addonCore.callLines(log, NOW + 60_000);
    assert.match(lines[0], /^\d+s ago · EmlaLock · api\.emlalock\.com\/info · no answer$/, "newest first");
    assert.ok(!lines.join().includes("KEY123"));
    assert.deepEqual([addonCore.maskSecret(""), addonCore.maskSecret("short"), addonCore.maskSecret("abcd1234efgh")], ["not set", "set", "set (…efgh)"]);
    assert.equal(addonCore.scrub("token abc12345 and abc12345 again, ab too", ["abc12345", "ab", undefined]), "token … and … again, ab too");
});
await test("addons: what a keyholder may ask for is a short list, read exactly", () => {
    const read = (...words) => addonCore.parseIntent(words, text.parseDuration);
    assert.deepEqual(read("ntfy", "ping"), { connector: "ntfy", what: "ping" });
    assert.deepEqual(read("HA", "Flash"), { connector: "ha", what: "flash" });
    assert.deepEqual(read("chaster", "addtime", "10m"), { connector: "chaster", what: "addtime", durationMs: 10 * MINUTE });
    assert.deepEqual(read("toy", "pulse"), { connector: "toy", what: "pulse" });
    assert.deepEqual(read("test", "ha"), { test: "homeassistant" });
    assert.deepEqual(read("test", "emla"), { test: "emlalock" });
    assert.deepEqual(read("openshock", "vibrate"), { connector: "openshock", what: "vibrate" });
    assert.equal(typeof read("openshock", "zap"), "string");
    assert.equal(typeof read("openshock", "shock", "9"), "string");
    assert.equal(addonCore.intentPermission({ connector: "openshock", what: "vibrate" }), "toys");
    for (const bad of [[], ["ntfy"], ["ntfy", "ping", "now"], ["chaster", "addtime"], ["chaster", "addtime", "soon"], ["chaster", "removetime", "5m"], ["toy", "zap"], ["toy"], ["ha", "unlock"], ["test", "nope"], ["rm", "-rf"], ["ntfy", "ping", "a", "b"]])
        assert.equal(typeof read(...bad), "string", bad.join(" "));
    assert.deepEqual(addonCore.INTENT_KEYS.map(key => key), ["ntfy.ping", "ha.flash", "ha.on", "ha.off", "chaster.addtime", "toy", "openshock.vibrate", "openshock.sound", "openshock.shock"]);
    assert.equal(addonCore.intentEnabled("ntfy.ping, toy", { connector: "ntfy", what: "ping" }), true);
    assert.equal(addonCore.intentEnabled("ntfy.ping, toy", { connector: "toy", what: "wave" }), true, "the device is one switch for every pattern");
    assert.equal(addonCore.intentEnabled("ntfy.ping", { connector: "ha", what: "flash" }), false);
    assert.equal(addonCore.intentEnabled("", { connector: "ntfy", what: "ping" }), false);
    assert.equal(addonCore.intentEnabled("chaster", { connector: "chaster", what: "addtime", durationMs: 1 }), false, "only exact names count");
    assert.deepEqual([addonCore.intentPermission({ connector: "toy", what: "wave" }), addonCore.intentPermission({ connector: "ntfy", what: "ping" })], ["toys", "adjust"]);
});
await test("addons: time added to a real lock keeps to your cap for one ask and for a day", () => {
    const first = addonCore.chasterAllowance(undefined, NOW, 10 * MINUTE, 30 * MINUTE, 12 * MINUTE);
    assert.deepEqual([first.ms, first.tally.chasterMs], [10 * MINUTE, 10 * MINUTE]);
    const second = addonCore.chasterAllowance(first.tally, NOW, 10 * MINUTE, 30 * MINUTE, 12 * MINUTE);
    assert.equal(second.ms, 2 * MINUTE, "what is left of the day");
    const third = addonCore.chasterAllowance(second.tally, NOW, 10 * MINUTE, 30 * MINUTE, 12 * MINUTE);
    assert.equal(third.ms, 0);
    assert.match(third.why, /used up/);
    assert.equal(addonCore.chasterAllowance(undefined, NOW, 50 * MINUTE, 30 * MINUTE, 600 * MINUTE).ms, 30 * MINUTE, "never more than one ask's cap");
    assert.match(addonCore.chasterAllowance(undefined, NOW, MINUTE, 30 * MINUTE, 0).why, /set to nothing/);
    assert.match(addonCore.chasterAllowance(undefined, NOW, MINUTE, 0, 60 * MINUTE).why, /set to nothing/);
    assert.equal(addonCore.chasterAllowance(undefined, NOW, 0, 30 * MINUTE, 60 * MINUTE).ms, 0);
    const tomorrow = addonCore.chasterAllowance(second.tally, NOW + 36 * HOUR, 10 * MINUTE, 30 * MINUTE, 12 * MINUTE);
    assert.equal(tomorrow.ms, 10 * MINUTE, "a new day starts fresh");
});
await test("addons: your own list of APIs is notes only, kept short and safe", () => {
    let list = addonCore.putApiNote([], "Habitica", "https://habitica.com/apidoc", "chores and rewards").list;
    assert.deepEqual(list, [{ name: "Habitica", link: "https://habitica.com/apidoc", about: "chores and rewards" }]);
    list = addonCore.putApiNote(list, "habitica", "", "").list;
    assert.deepEqual(list, [{ name: "habitica" }], "the same name is replaced");
    for (const [name, link] of [["", ""], ["x".repeat(41), ""], ["Ok", "http://insecure.example"], ["Ok", "https://u:p@example.com"], ["Ok", "javascript:alert(1)"], ["Ok", "nonsense"]])
        assert.ok(addonCore.putApiNote(list, name, link, "").reason, `${name} ${link}`);
    let many = [];
    for (let i = 0; i < 25; i++) many = addonCore.putApiNote(many, `Api ${i}`, "", "").list;
    assert.equal(many.length, addonCore.API_NOTE_LIMIT);
    assert.deepEqual(addonCore.dropApiNote(list, "habitica"), []);
    assert.deepEqual(addonCore.readApiNotes("junk"), []);
    assert.deepEqual(addonCore.readApiNotes([{ name: "Fine" }, { name: "" }, 5, { name: "Bad", link: "http://x.example" }]), [{ name: "Fine" }]);
});

// ---- Addons: what each connector says and how it reads the answer ----
await test("addons: ntfy pushes as JSON, so a title with an emoji works, and a guessable topic isn't accepted", () => {
    const req = conn.ntfyRequest("https://ntfy.sh/", "my-topic-1234", "Voicebox", "🔒 **Your lock** @everyone: Added 5m.");
    assert.deepEqual([req.method, req.url], ["POST", "https://ntfy.sh/"]);
    assert.deepEqual(JSON.parse(req.body), { topic: "my-topic-1234", title: "Voicebox", message: "🔒 Your lock everyone: Added 5m.", priority: 3 });
    for (const header of Object.values(req.headers)) assert.ok(/^[\x20-\x7e]*$/.test(header), "headers stay plain");
    assert.equal(conn.ntfyRequest(undefined, "my-topic-1234", "t", "m").url, "https://ntfy.sh/");
    assert.equal(conn.ntfyRequest("http://192.168.1.5:8080//", "my-topic-1234", "t", "m").url, "http://192.168.1.5:8080/");
    for (const topic of ["", "short", "has space 123456", "a/b/c/d/e/f/g", "x".repeat(65)]) assert.equal(conn.ntfyRequest(undefined, topic, "t", "m"), null, topic);
    assert.ok(JSON.parse(conn.ntfyRequest(undefined, "my-topic-1234", "t", "x".repeat(900)).body).message.length <= 400);
});
await test("addons: an EmlaLock session is read from its info, in seconds or milliseconds", () => {
    const req = conn.emlaInfoRequest("u1", "key9");
    assert.equal(req.method, "GET");
    assert.equal(req.url, "https://api.emlalock.com/info?userid=u1&apikey=key9");
    for (const [user, key] of [["", "k"], ["u", ""], ["u 1", "k"], ["u", "k&x=1"], ["u".repeat(65), "k"]]) assert.equal(conn.emlaInfoRequest(user, key), null);
    assert.deepEqual(conn.parseEmla({ chastitysession: { chastitysessionid: "5", startdate: 1_700_000_000, enddate: 1_700_003_600 } }), { active: true, startedAt: 1_700_000_000_000, endsAt: 1_700_003_600_000 });
    assert.equal(conn.parseEmla({ chastitysession: { chastitysessionid: "5", enddate: "1700003600" } }).endsAt, 1_700_003_600_000);
    assert.equal(conn.parseEmla({ chastitysession: { chastitysessionid: "5", closedate: 1_700_000_100 } }).active, false);
    assert.equal(conn.parseEmla({ chastitysession: {} }).active, false);
    assert.equal(conn.parseEmla({ user: {} }).active, false);
    assert.equal(conn.parseEmla({ error: "wrong key" }).error, "wrong key");
    assert.equal(conn.parseEmla(undefined).active, false);
});
const TOKEN = "chaster-token-0123456789";
await test("addons: a Chaster lock is read, and time is added only in whole seconds within a week", () => {
    const iso = new Date(NOW + 2 * HOUR).toISOString();
    const req = conn.chasterLocksRequest(TOKEN);
    assert.deepEqual([req.method, req.url, req.headers.Authorization], ["GET", "https://api.chaster.app/locks?status=active", `Bearer ${TOKEN}`]);
    assert.equal(conn.chasterLocksRequest("short"), null);
    assert.deepEqual(conn.parseChasterLocks([{ _id: "abc12345", status: "locked", endDate: iso, isFrozen: true, title: "Weekend" }, { _id: "zzzzzz99", status: "unlocked" }]),
        { id: "abc12345", frozen: true, endsAt: NOW + 2 * HOUR, title: "Weekend" });
    assert.equal(conn.parseChasterLocks({ results: [{ _id: "abc12345", status: "locked" }] }).id, "abc12345");
    const two = conn.parseChasterLocks([{ _id: "early1234", status: "locked", endDate: new Date(NOW + HOUR).toISOString() }, { _id: "later1234", status: "locked", endDate: new Date(NOW + 5 * HOUR).toISOString() }]);
    assert.equal(two.id, "later1234", "the one that ends last is what holds you");
    for (const junk of [[], null, "x", [{ _id: "x", status: "locked" }], [{ status: "locked" }], { locks: [] }]) assert.equal(conn.parseChasterLocks(junk), null);
    const add = conn.chasterAddTimeRequest(TOKEN, "abc12345", 300);
    assert.deepEqual([add.method, add.url, add.body], ["POST", "https://api.chaster.app/locks/abc12345/update-time", '{"duration":300}']);
    for (const [id, seconds] of [["abc12345", 0], ["abc12345", -5], ["abc12345", 1.5], ["abc12345", 7 * 86_400 + 1], ["a/../b", 60], ["", 60], ["abc12345?x=1", 60]])
        assert.equal(conn.chasterAddTimeRequest(TOKEN, id, seconds), null, `${id} ${seconds}`);
    assert.equal(conn.chasterAddTimeRequest("short", "abc12345", 60), null);
    assert.ok(conn.chasterAddTimeRequest(TOKEN, "abc12345", 7 * 86_400));
    assert.equal(conn.chasterHistoryRequest(TOKEN, "abc12345").url, "https://api.chaster.app/locks/abc12345/history");
});
await test("addons: a lock's history is read oldest first, and a gag follows its lock", () => {
    const events = conn.parseChasterHistory({ results: [
        { _id: "b", createdAt: "2026-12-02T10:00:00Z", title: "Time added", description: "5 minutes" },
        { _id: "a", createdAt: "2026-12-02T09:00:00Z", type: "lock_frozen" },
        { _id: "c", createdAt: "garbage", title: "No time" }, { title: "No id", createdAt: "2026-12-02T09:00:00Z" }
    ] });
    assert.deepEqual(events.map(e => [e.id, e.text]), [["a", "lock frozen"], ["b", "Time added: 5 minutes"]]);
    assert.deepEqual(conn.parseChasterHistory(undefined), []);
    const lock = { id: "abc12345", frozen: false };
    assert.deepEqual([conn.chasterGagLevel(lock, 3, 10), conn.chasterGagLevel({ ...lock, frozen: true }, 3, 10), conn.chasterGagLevel({ ...lock, frozen: true }, 9, 10), conn.chasterGagLevel(null, 3, 10), conn.chasterGagLevel(lock, 0, 10)], [3, 5, 10, 0, 1]);
});
const HA_TOKEN = "ha-long-lived-token-0123456789";
await test("addons: Home Assistant is only trusted for an admin's token, and only lights and notifications are touched", () => {
    assert.equal(conn.haBase("http://homeassistant.local:8123/lovelace/0"), "http://homeassistant.local:8123");
    for (const bad of ["", "ftp://x.local", "http://u:p@x.local", "nonsense", undefined]) assert.equal(conn.haBase(bad), null, String(bad));
    assert.deepEqual([[200, 200], [200, 401], [200, 403], [200, 500], [200, 0], [401, 0], [403, 0], [0, 0], [500, 200]].map(([a, b]) => conn.haAccess(a, b)),
        ["admin", "not-admin", "not-admin", "unreachable", "unreachable", "bad-token", "bad-token", "unreachable", "unreachable"]);
    assert.equal(conn.haPingRequest("http://ha.local:8123", HA_TOKEN).url, "http://ha.local:8123/api/");
    assert.equal(conn.haAdminRequest("http://ha.local:8123", HA_TOKEN).url, "http://ha.local:8123/api/error_log");
    assert.deepEqual(conn.parseEntities("light.status, switch.heater LIGHT.desk; light.status, lights.x b"), ["light.status", "light.desk"]);
    assert.equal(conn.parseEntities("light.a light.b light.c light.d light.e light.f light.g").length, 6);
    const base = "http://ha.local:8123";
    const on = conn.haLightRequest(base, HA_TOKEN, ["light.status"], "on", [255, 0, 0]);
    assert.deepEqual([on.method, on.url, JSON.parse(on.body)], ["POST", `${base}/api/services/light/turn_on`, { entity_id: ["light.status"], brightness: 200, rgb_color: [255, 0, 0] }]);
    assert.deepEqual(JSON.parse(conn.haLightRequest(base, HA_TOKEN, ["light.status"], "flash").body), { entity_id: ["light.status"], flash: "short" });
    assert.equal(conn.haLightRequest(base, HA_TOKEN, ["light.status"], "off").url, `${base}/api/services/light/turn_off`);
    for (const bad of [[[], HA_TOKEN], [["switch.heater"], HA_TOKEN], [["light.ok", "lock.front_door"], HA_TOKEN], [["light.ok"], "short"]]) assert.equal(conn.haLightRequest(base, bad[1], bad[0], "on"), null, JSON.stringify(bad));
    const note = conn.haNotifyRequest(base, HA_TOKEN, "notify.mobile_app_phone", "Voicebox", "**A dare** is due");
    assert.deepEqual([note.url, JSON.parse(note.body)], [`${base}/api/services/notify/mobile_app_phone`, { title: "Voicebox", message: "A dare is due" }]);
    for (const service of ["", "notify.", "light.turn_on", "notify.a/b", "script.unlock_doors", "notify.Phone"]) assert.equal(conn.haNotifyRequest(base, HA_TOKEN, service, "t", "m"), null, service);
    assert.equal(note.headers.Authorization, `Bearer ${HA_TOKEN}`);
    assert.deepEqual([types.emptyState(), { ...types.emptyState(), soft: gagged().soft }, { ...types.emptyState(), restraints: wornNow("hood") }, V8_COLLAR(), locked()].map(s => conn.lightState(s, NOW)),
        ["free", "gagged", "bound", "collared", "locked"]);
});

// ---- Addons: your profile card ----
await test("addons: scores are read from the text a test gives, in the shapes it gives it", () => {
    const scores = prof.parseScores("96% Experimentalist\nRigger: 80%\nSadist 42\n3. Switch (12%)\n96,5% Brat\nbogus line\n150% TooMuch\n96% experimentalist\n  \n7 only a number");
    assert.deepEqual(scores, [{ label: "Experimentalist", percent: 96 }, { label: "Rigger", percent: 80 }, { label: "Sadist", percent: 42 }, { label: "Switch", percent: 12 }, { label: "Brat", percent: 96.5 }]);
    assert.deepEqual(prof.parseScores(""), []);
    assert.equal(prof.parseScores("<script>alert(1)</script> 50%").every(s => !/[<>]/.test(s.label)), true);
    assert.equal(prof.parseScores(Array.from({ length: 80 }, (_, i) => `${i}% Name${String.fromCharCode(97 + (i % 26))}${i}`).join("\n")).length, prof.SCORE_LIMIT);
});
await test("addons: test links are https only, and a bdsmtest.org result link is that and nothing else", () => {
    assert.equal(prof.cleanLink("https://example.com/x"), "https://example.com/x");
    for (const bad of ["http://example.com", "https://u:p@example.com", "javascript:alert(1)", "not a link", "", undefined, "https://nodot", `https://example.com/${"x".repeat(200)}`]) assert.equal(prof.cleanLink(bad), null, String(bad));
    assert.equal(prof.bdsmtestLink("https://bdsmtest.org/r/AbC123/"), "https://bdsmtest.org/r/AbC123");
    assert.equal(prof.bdsmtestLink("https://www.bdsmtest.org/r/ab"), "https://bdsmtest.org/r/ab");
    for (const bad of ["https://bdsmtest.org/", "https://evil.org/r/abc123", "https://bdsmtest.org.evil.org/r/abc123", "https://bdsmtest.org/r/abc/def", "https://bdsmtest.org/r/", "http://bdsmtest.org/r/abc123", "https://bdsmtest.org/r/abc123?x=1#y"]) {
        // a query or fragment is dropped, so it is the same link, not a different one
        if (bad.includes("?x=1")) assert.equal(prof.bdsmtestLink(bad), "https://bdsmtest.org/r/abc123");
        else assert.equal(prof.bdsmtestLink(bad), null, bad);
    }
    assert.equal(prof.BDSMTEST_HOME, "https://bdsmtest.org/");
});
await test("addons: a test needs a name and a link or scores, and says what is wrong", () => {
    const made = prof.makeTest("BDSM Test", "96% Experimentalist\n80% Rigger", "https://bdsmtest.org/r/abc123", "2026-12-02");
    assert.ok(made.ok);
    assert.deepEqual(made.test, { name: "BDSM Test", link: "https://bdsmtest.org/r/abc123", taken: "2026-12-02", scores: [{ label: "Experimentalist", percent: 96 }, { label: "Rigger", percent: 80 }] });
    assert.ok(prof.makeTest("Just a link", "", "https://bdsmtest.org/r/abc123", "").ok);
    assert.ok(prof.makeTest("Just scores", "50% Rigger", "", "").ok);
    for (const [name, pasted, link, taken, reason] of [
        ["", "50% A", "", "", /name/], ["x".repeat(41), "50% A", "", "", /name/], ["T", "", "", "", /link, or paste/], ["T", "50% A", "", "2026-13-45", /date/], ["T", "50% A", "", "2026-02-30", /date/],
        ["T", "50% A", "http://x.example", "", /https/], ["T", "just words", "", "", /No scores/]
    ]) {
        const result = prof.makeTest(name, pasted, link, taken);
        assert.equal(result.ok, false, name);
        assert.match(result.reason, reason);
    }
});
await test("addons: tests are kept up to eight, replaced by name, and anything saved is made safe to read", () => {
    let list = [];
    for (let i = 0; i < 8; i++) list = prof.putTest(list, { name: `Test ${i}`, scores: [{ label: "A", percent: 1 }] }).list;
    assert.equal(list.length, 8);
    assert.equal(prof.putTest(list, { name: "Ninth", scores: [] }).full, true);
    assert.equal(prof.putTest(list, { name: "test 3", scores: [{ label: "B", percent: 2 }] }).list.length, 8, "the same name is replaced");
    assert.equal(prof.dropTest(list, "Test 0").length, 7);
    assert.deepEqual(prof.readTests("nope"), []);
    assert.deepEqual(prof.readTests([{ name: "Fine", scores: [{ label: "A", percent: 50 }] }, { name: "", scores: [] }, 5, { name: "Bad link", link: "http://x.example", scores: [{ label: "A", percent: 5 }] }]).map(t => t.name), ["Fine"]);
    assert.match(prof.profileCard([{ name: "BDSM Test", taken: "2026-12-02", link: "https://bdsmtest.org/r/abc123", scores: [{ label: "Rigger", percent: 80 }] }]), /BDSM Test \(2026-12-02\)\n {2}80% Rigger\n {2}https:\/\/bdsmtest\.org\/r\/abc123/);
    assert.equal(prof.profileCard([]), "No test results saved yet.");
});

// ---- Addons: the half that runs in Discord's main process ----
await test("addons: the main process calls only the allowed host, passes three headers, follows no redirect, and never tells a key", async () => {
    const real = globalThis.fetch;
    const seen = [];
    let answer = () => new Response("[]", { status: 200 });
    globalThis.fetch = async (url, init) => { seen.push({ url, init }); return answer(); };
    try {
        const call = (id, req, wantBody) => nativeSide.addonRequest({}, id, req, wantBody);
        assert.equal((await call("nope", { url: "https://api.chaster.app/locks" })).status, 0);
        const bad = await call("chaster", { url: "https://evil.example/steal?token=SECRETKEY" });
        assert.deepEqual([bad.status, seen.length], [0, 0]);
        assert.ok(!JSON.stringify(bad).includes("evil") && !JSON.stringify(bad).includes("SECRETKEY"));
        assert.equal((await call("emlalock", { url: "https://api.emlalock.com/add?userid=1&apikey=2" })).status, 0);
        assert.equal((await call("chaster", undefined)).status, 0);
        const good = await call("chaster", { method: "GET", url: "https://api.chaster.app/locks?status=active", headers: { Authorization: "Bearer abc", Accept: "application/json", "X-Evil": "1", Cookie: "a=b", Host: "evil" } });
        assert.deepEqual([good.status, good.text], [200, "[]"]);
        assert.deepEqual(seen[0].init.headers, { Authorization: "Bearer abc", Accept: "application/json" });
        assert.equal(seen[0].init.redirect, "manual");
        assert.equal(seen[0].init.method, "GET");
        answer = () => new Response("ok", { status: 429, headers: { "retry-after": "7" } });
        const limited = await call("chaster", { method: "POST", url: "https://api.chaster.app/locks/abc12345/update-time", headers: { "Content-Type": "application/json" }, body: '{"duration":60}' });
        assert.deepEqual([limited.status, limited.retryAfter, seen.at(-1).init.method, seen.at(-1).init.body], [429, 7, "POST", '{"duration":60}']);
        const put = await call("chaster", { method: "DELETE", url: "https://api.chaster.app/locks/abc12345", body: "x" });
        assert.equal(seen.at(-1).init.method, "GET", "only a read or a post is ever sent");
        assert.equal(seen.at(-1).init.body, undefined);
        answer = () => new Response("x".repeat(400_000), { status: 200 });
        assert.ok((await call("homeassistant", { url: "http://homeassistant.local:8123/api/error_log" }, true)).text.length <= 262_144, "an answer is read only so far");
        assert.equal((await call("homeassistant", { url: "http://homeassistant.local:8123/api/error_log" }, false)).text, "", "and not at all when only the status matters");
        answer = () => new Response("private answer from whatever server this is", { status: 200 });
        assert.equal((await call("ntfy", { method: "POST", url: "https://push.example.org/", body: "{}" }, true)).text, "", "a push's answer is never read back");
        globalThis.fetch = async () => { throw new Error("connect ECONNREFUSED https://api.chaster.app/locks?Authorization=SECRETKEY"); };
        const failed = await call("chaster", { url: "https://api.chaster.app/locks" });
        assert.deepEqual([failed.status, failed.error], [0, "couldn't be reached"]);
        globalThis.fetch = (url, init) => new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(Object.assign(new Error("x"), { name: "AbortError" }))));
        const waited = nativeSide.addonRequest({}, "ntfy", { method: "POST", url: "https://ntfy.sh/" });
        assert.ok(waited instanceof Promise);
    } finally {
        globalThis.fetch = real;
    }
});

// ---- Addons: running, with a stand-in for the services ----
const addonCalls = [];
let addonAnswer = () => ({ status: 200, text: "{}" });
addonRt.addonHooks.transport = async (id, req, wantBody) => { addonCalls.push({ id, req, wantBody }); return addonAnswer(id, req); };
const ADDON_OFF = {
    addonNtfy: false, addonEmla: false, addonChaster: false, addonChasterGag: false, addonChasterFeed: false, addonChasterTime: false, addonHa: false, addonHaLights: false,
    addonHaLightsOff: false, addonHaRemind: false, addonPatterns: "", addonIntents: "", addonNtfyServer: "https://ntfy.sh", addonNtfyTopic: "", addonEmlaUser: "", addonEmlaKey: "",
    addonChasterToken: "", addonHaUrl: "", addonHaToken: "", addonHaEntities: "", addonHaNotify: "", addonTally: null, alertAccount: "", alertQuiet: "", alertLevel: "important",
    toyDevice: false, addonChasterMaxMinutes: 30, addonChasterDayMinutes: 120, addonChasterStrikeMinutes: 5, addonChasterGagLevel: 3
};
const addonRoom = async (extra = {}, holderPerms = { adjust: true }) => {
    Object.assign(globalThis.store, ADDON_OFF);
    await toyRoom();
    globalThis.store.keyholders = { 7: { ...types.DEFAULT_PERMISSIONS, ...holderPerms } };
    sent.length = 0;
    addonCalls.length = 0;
    globalThis.alerts.length = 0;
    addonAnswer = () => ({ status: 200, text: "{}" });
    Object.assign(globalThis.store, extra);
};
const said = () => sent.filter(s => s.m === "post" && s.url === "/channels/100/messages").map(s => s.body.content);
const calledUrls = id => addonCalls.filter(c => c.id === id).map(c => c.req.url);
const addonTold = () => globalThis.alerts.filter(title => title === "Voicebox: Addons").length;
const chasterLocks = (over = {}) => JSON.stringify([{ _id: "lock12345abc", status: "locked", isFrozen: false, endDate: new Date(Date.now() + 2 * HOUR).toISOString(), title: "Weekend", ...over }]);

await test("addons: an alert is pushed to your phone through ntfy, with no second account, and quiet hours hold it", async () => {
    await addonRoom({ addonNtfy: true, addonNtfyTopic: "secret-topic-1234" });
    engine.alertUser("Your lock", "Added 5m.");
    await later(40);
    const push = addonCalls.find(c => c.id === "ntfy");
    assert.ok(push, "a push went out");
    assert.equal(push.req.url, "https://ntfy.sh/");
    const body = JSON.parse(push.req.body);
    assert.deepEqual([body.topic, body.title], ["secret-topic-1234", "Voicebox"]);
    assert.match(body.message, /Your lock/);
    assert.ok(!body.message.includes("**"));
    assert.equal(sent.filter(s => /channels\/\d+\/messages/.test(s.url) && s.body?.content?.includes("Your lock")).length, 0, "no second account was set");
    addonCalls.length = 0;
    globalThis.store.alertQuiet = "00:00-23:59";
    engine.alertUser("Your lock", "again");
    await later(40);
    assert.equal(addonCalls.length, 0, "held through quiet hours");
    globalThis.store.alertLevel = "off";
    engine.flushAlerts();
    globalThis.store.alertQuiet = "";
    engine.flushAlerts();
    engine.alertUser("Your lock", "never");
    await later(40);
    assert.equal(addonCalls.length, 0, "alerts off means off");
    globalThis.store.alertSummaryHour = 9;
    state.setState({ ...state.getState(), summaryDay: undefined });
    engine.sendSummaryIfDue(new Date().setHours(9, 0));
    await later(40);
    assert.equal(addonCalls.length, 1, "the summary you asked for still comes");
    globalThis.store.alertSummaryHour = 0;
    assert.ok(!addonRt.recentCalls().join().includes("secret-topic"));
});
await test("addons: ntfy that fails is told once, and works again quietly", async () => {
    await addonRoom({ addonNtfy: true, addonNtfyTopic: "secret-topic-1234" });
    addonAnswer = () => ({ status: 500, text: "" });
    engine.alertUser("Your lock", "one");
    await later(40);
    assert.equal(addonTold(), 1);
    assert.match(globalThis.alerts.join(), /Addons/);
    engine.alertUser("Your lock", "two");
    await later(40);
    assert.equal(addonTold(), 1, "not again");
    assert.equal(globalThis.errors.length, 0);
    assert.match(addonRt.guardLine("ntfy"), /waiting after a refusal/);
    await freshReplies();
});
await test("addons: ntfy with no topic, or a guessable one, sends nothing", async () => {
    await addonRoom({ addonNtfy: true, addonNtfyTopic: "tiny" });
    engine.alertUser("Your lock", "x");
    await later(40);
    assert.equal(calledUrls("ntfy").length, 0);
    assert.equal(addonTold(), 1);
    assert.match(await addonRt.testAddon("ntfy"), /didn't go/);
});
await test("addons: a dry run calls the safest thing and says what it saw, before an addon is switched on", async () => {
    await addonRoom({ addonChasterToken: TOKEN });
    addonAnswer = () => ({ status: 200, text: chasterLocks({ isFrozen: true }) });
    const line = await addonRt.testAddon("chaster");
    assert.match(line, /Weekend.*running, frozen/);
    assert.deepEqual(calledUrls("chaster"), ["https://api.chaster.app/locks?status=active"]);
    assert.equal(addonCalls[0].req.method, "GET");
    assert.equal(addonRt.addonLine("chaster"), line);
    addonAnswer = () => ({ status: 401, text: "" });
    assert.match(await addonRt.testAddon("chaster"), /key or token was refused/);
    addonAnswer = () => ({ status: 200, text: "[]" });
    assert.equal(await addonRt.testAddon("chaster"), "No lock running.");
    await addonRoom({ addonEmlaUser: "u1", addonEmlaKey: "key9" });
    addonAnswer = () => ({ status: 200, text: JSON.stringify({ chastitysession: { chastitysessionid: "5", enddate: Math.floor(Date.now() / 1000) + 3600 } }) });
    assert.match(await addonRt.testAddon("emlalock"), /A session is running, ending/);
    assert.ok(!addonRt.recentCalls().join().includes("key9"), "the call log never shows the key that rode in the address");
    assert.match(addonRt.recentCalls()[0], /api\.emlalock\.com\/info/);
    addonAnswer = () => ({ status: 0, text: "", error: "couldn't be reached" });
    assert.match(await addonRt.testAddon("emlalock"), /couldn't read your session \(couldn't be reached\)/);
    await addonRoom();
    assert.equal(await addonRt.testAddon("chaster"), "Chaster: couldn't read your lock (not set up right).");
});
await test("addons: a gag follows the Chaster lock on a lease, tighter while it is frozen, and ends with it", async () => {
    await addonRoom({ addonChaster: true, addonChasterToken: TOKEN, addonChasterGag: true, addonChasterGagLevel: 3 });
    const leased = () => state.getState().soft.find(g => g.leased === "chaster");
    addonAnswer = () => ({ status: 200, text: chasterLocks() });
    await addonRt.testAddon("chaster");
    assert.deepEqual([leased()?.intensity, leased()?.scope, leased()?.layers], [3, { kind: "everywhere" }, ["muffled"]]);
    assert.ok(leased().expiresAt > Date.now() && leased().expiresAt <= Date.now() + 5 * MINUTE + 1000, "a short lease");
    addonAnswer = () => ({ status: 200, text: chasterLocks({ isFrozen: true }) });
    await addonRt.testAddon("chaster");
    assert.equal(leased().intensity, 5, "frozen is two tighter");
    addonAnswer = () => ({ status: 200, text: "[]" });
    await addonRt.testAddon("chaster");
    assert.equal(leased(), undefined, "no lock, no gag");
});
await test("addons: the linked gag leaves a real lock, someone else's gag and a safeword alone", async () => {
    await addonRoom({ addonChaster: true, addonChasterToken: TOKEN, addonChasterGag: true });
    addonAnswer = () => ({ status: 200, text: chasterLocks() });
    const leased = () => state.getState().soft.find(g => g.leased === "chaster");
    state.setState({ ...gagged({ layers: ["ball"], scope: { kind: "everywhere" } }) });
    await addonRt.testAddon("chaster");
    assert.equal(leased(), undefined, "somebody else's gag is theirs");
    assert.deepEqual(state.getState().soft[0].layers, ["ball"]);
    state.setState({ ...types.emptyState(), lock: { ...locked().lock, startedBy: "self" } });
    await addonRt.testAddon("chaster");
    assert.equal(leased(), undefined, "a real lock's gag is stronger");
    state.setState(types.emptyState());
    await addonRt.testAddon("chaster");
    assert.ok(leased());
    // taken off by a safeword, !ungag or a release: it rests for an hour
    state.setState({ ...state.getState(), soft: [] });
    await addonRt.testAddon("chaster");
    assert.equal(leased(), undefined, "the link rests after somebody takes the gag off");
    // and the switch off means off
    await freshReplies();
    globalThis.store.addonChasterGag = false;
    await addonRt.testAddon("chaster");
    assert.equal(leased(), undefined);
});
await test("addons: a mystery default gag is never worn as a layer by the Chaster link", async () => {
    await addonRoom({ addonChaster: true, addonChasterToken: TOKEN, addonChasterGag: true, defaultGagType: gags.MYSTERY });
    addonAnswer = () => ({ status: 200, text: chasterLocks() });
    await addonRt.testAddon("chaster");
    assert.deepEqual(state.getState().soft.find(g => g.leased === "chaster")?.layers, ["muffled"]);
    globalThis.store.defaultGagType = "muffled";
});
await test("addons: Chaster's own events are told, and the first look only learns where things stand", async () => {
    await addonRoom({ addonChaster: true, addonChasterToken: TOKEN, addonChasterFeed: true });
    addonAnswer = (id, req) => req.url.endsWith("/history") ? { status: 200, text: JSON.stringify({ results: [{ _id: "e1", createdAt: new Date(Date.now() - HOUR).toISOString(), title: "Lock started" }] }) } : { status: 200, text: chasterLocks() };
    await addonRt.testAddon("chaster");
    assert.equal(addonTold(), 0, "a lock that was already running is not news");
    addonAnswer = () => ({ status: 200, text: chasterLocks({ isFrozen: true }) });
    await addonRt.testAddon("chaster");
    assert.equal(addonTold(), 1);
    assert.match(globalThis.alerts.join(), /Addons/);
    addonAnswer = () => ({ status: 200, text: "[]" });
    await addonRt.testAddon("chaster");
    assert.equal(addonTold(), 2, "and its end");
});
await test("addons: a strike adds time to your Chaster lock, within your cap for one ask and for a day, and only once it is taken", async () => {
    await addonRoom({ addonChaster: true, addonChasterToken: TOKEN, addonChasterTime: true, addonChasterStrikeMinutes: 5, addonChasterMaxMinutes: 30, addonChasterDayMinutes: 12 });
    addonAnswer = (id, req) => req.url.endsWith("/update-time") ? { status: 200, text: "{}" } : { status: 200, text: chasterLocks() };
    await addonRt.testAddon("chaster");
    const ladder = strikes => ({ ...types.emptyState(), conduct: { strikes, lastAt: Date.now(), ladder: "1: whisper", fadeMs: 1e9, by: "7" } });
    state.setState(ladder(0));
    addonCalls.length = 0;
    state.setState(ladder(1));
    await later(40);
    const adds = () => addonCalls.filter(c => c.req.url.endsWith("/update-time")).map(c => JSON.parse(c.req.body).duration);
    assert.deepEqual(adds(), [300]);
    assert.equal(globalThis.store.addonTally.chasterMs, 5 * MINUTE);
    state.setState(ladder(3));
    await later(40);
    assert.deepEqual(adds(), [300, 420], "two strikes are ten minutes, but only seven of the day's twelve are left");
    state.setState(ladder(4));
    await later(40);
    assert.deepEqual(adds(), [300, 420], "the day's limit is used up");
    assert.match(globalThis.alerts.join(), /Addons/);
    // a strike less isn't time
    const before = adds().length;
    state.setState(ladder(2));
    await later(30);
    assert.equal(adds().length, before);
    // a refused add is not counted
    addonAnswer = () => ({ status: 403, text: "" });
    globalThis.store.addonTally = { day: alerts.dayKey(Date.now()), chasterMs: 0 };
    state.setState(ladder(3));
    await later(40);
    assert.equal(globalThis.store.addonTally.chasterMs, 0);
});
await test("addons: two asks at once can't both spend the same room, and a refused one gives its share back", async () => {
    await addonRoom({ addonChaster: true, addonChasterToken: TOKEN, addonChasterMaxMinutes: 30, addonChasterDayMinutes: 12 });
    addonAnswer = () => ({ status: 200, text: chasterLocks() });
    await addonRt.testAddon("chaster");
    addonCalls.length = 0;
    let release;
    const slow = new Promise(resolve => { release = resolve; });
    addonRt.addonHooks.transport = async (id, req) => { addonCalls.push({ id, req }); if (req.url.endsWith("/update-time")) await slow; return { status: 200, text: chasterLocks() }; };
    const both = Promise.all([addonRt.addChasterTime(10 * MINUTE, "a"), addonRt.addChasterTime(10 * MINUTE, "b")]);
    await later(20);
    release();
    await both;
    const seconds = addonCalls.filter(c => c.req.url.endsWith("/update-time")).map(c => JSON.parse(c.req.body).duration);
    assert.equal(seconds.reduce((a, b) => a + b, 0), 12 * 60, "twelve minutes in all, not twenty");
    assert.equal(globalThis.store.addonTally.chasterMs, 12 * MINUTE);
    // refused: the share comes back
    globalThis.store.addonTally = null;
    addonRt.addonHooks.transport = async (id, req) => { addonCalls.push({ id, req }); return { status: req.url.endsWith("/update-time") ? 403 : 200, text: chasterLocks() }; };
    await addonRt.addChasterTime(5 * MINUTE, "c");
    assert.equal(globalThis.store.addonTally.chasterMs, 0);
    addonRt.addonHooks.transport = async (id, req, wantBody) => { addonCalls.push({ id, req, wantBody }); return addonAnswer(id, req); };
});
await test("addons: with the switch off, or with no lock running, no strike adds anything", async () => {
    await addonRoom({ addonChaster: true, addonChasterToken: TOKEN, addonChasterTime: false });
    addonAnswer = () => ({ status: 200, text: chasterLocks() });
    await addonRt.testAddon("chaster");
    const ladder = strikes => ({ ...types.emptyState(), conduct: { strikes, lastAt: Date.now(), ladder: "1: whisper", fadeMs: 1e9, by: "7" } });
    state.setState(ladder(0));
    addonCalls.length = 0;
    state.setState(ladder(1));
    await later(40);
    assert.equal(addonCalls.filter(c => c.req.url.endsWith("/update-time")).length, 0, "switched off");
    globalThis.store.addonChasterTime = true;
    addonAnswer = () => ({ status: 200, text: "[]" });
    await addonRt.testAddon("chaster");
    state.setState(ladder(2));
    await later(40);
    assert.equal(addonCalls.filter(c => c.req.url.endsWith("/update-time")).length, 0, "no lock is running");
    assert.match(await addonRt.addChasterTime(MINUTE, ""), /no lock is running/);
    globalThis.store.addonChasterMaxMinutes = 0;
});
await test("addons: an unreachable Home Assistant says why, and asks about Tailscale for a Tailscale address", async () => {
    assert.ok(["100.115.0.110", "box.tail1.ts.net"].every(addonCore.isTailscale) && !["192.168.1.2", "100.1.2.3", "ha.local"].some(addonCore.isTailscale));
    await addonRoom({ addonHa: true, addonHaUrl: "http://100.115.0.110:8123/", addonHaToken: HA_TOKEN });
    addonAnswer = () => ({ status: 0, text: "", error: "couldn't be reached (UND_ERR_CONNECT_TIMEOUT)" });
    assert.equal(await addonRt.checkHa(), "Home Assistant: couldn't be reached (UND_ERR_CONNECT_TIMEOUT). That's a Tailscale address: is Tailscale connected on this PC?");
    await addonRoom({ addonHa: true, addonHaUrl: "http://homeassistant.local:8123", addonHaToken: HA_TOKEN });
    addonAnswer = () => ({ status: 0, text: "", error: "couldn't be reached" });
    assert.equal(await addonRt.checkHa(), "Home Assistant: couldn't be reached.");
    Object.assign(globalThis.store, ADDON_OFF);
});
await test("addons: Home Assistant lights and reminders stay off unless the token belongs to an admin", async () => {
    const ha = { addonHa: true, addonHaUrl: "http://homeassistant.local:8123", addonHaToken: HA_TOKEN, addonHaEntities: "light.status, light.desk, switch.heater", addonHaLights: true, addonHaRemind: true, addonHaNotify: "notify.mobile_app_phone" };
    await addonRoom(ha);
    addonAnswer = (id, req) => ({ status: req.url.endsWith("/api/error_log") ? 401 : 200, text: "" });
    // the addon's own check takes its turn first, so the plugin's beat can't land in the middle of what is tested
    addonRt.tickAddons(Date.now());
    await later(40);
    assert.match(await addonRt.checkHa(), /not an admin's/);
    assert.deepEqual([addonRt.haIsAdmin(), addonRt.haAccessNow()], [false, "not-admin"]);
    assert.match(addonRt.addonLine("homeassistant"), /not as an admin/);
    state.setState({ ...V8_COLLAR() });
    engine.alertUser("Dare", "Do the thing.");
    await later(40);
    assert.equal(addonCalls.filter(c => /\/api\/services\//.test(c.req.url)).length, 0, "no light and no phone for a token that isn't an admin's");
    assert.equal((await addonRt.runIntent({ connector: "ha", what: "flash" })), "That isn't allowed in your addon settings.");
    globalThis.store.addonIntents = "ha.flash, ha.on, ha.off";
    assert.match(await addonRt.runIntent({ connector: "ha", what: "flash" }), /only an admin's token/);
    assert.equal(addonCalls.filter(c => /\/api\/services\//.test(c.req.url)).length, 0);
    // the token is refused outright
    addonAnswer = () => ({ status: 401, text: "" });
    assert.match(await addonRt.checkHa(), /token was refused/);
    assert.equal(addonRt.haAccessNow(), "bad-token");
    // an admin's token turns them on
    addonAnswer = () => ({ status: 200, text: "" });
    assert.match(await addonRt.checkHa(), /belongs to an admin/);
    assert.equal(addonRt.haIsAdmin(), true);
    assert.equal(addonRt.haIsAdmin(Date.now() + 31 * MINUTE), false, "an old check no longer counts");
    state.setState({ ...state.getState(), soft: gagged().soft });
    await later(40);
    const lights = addonCalls.filter(c => c.req.url.endsWith("/light/turn_on"));
    assert.equal(lights.length, 1, JSON.stringify(lights.map(c => c.req.body)));
    assert.deepEqual(JSON.parse(lights[0].req.body), { entity_id: ["light.status", "light.desk"], brightness: 200, rgb_color: [170, 70, 255] }, "the collar's colour, on the lights only");
    assert.equal(lights[0].req.headers.Authorization, `Bearer ${HA_TOKEN}`);
    state.setState({ ...state.getState(), soft: gagged().soft.map(g => ({ ...g })) });
    await later(30);
    assert.equal(addonCalls.filter(c => c.req.url.endsWith("/light/turn_on")).length, 1, "only when what they show changes");
    engine.alertUser("Dare", "Do the thing.");
    await later(40);
    const notes = addonCalls.filter(c => c.req.url.endsWith("/notify/mobile_app_phone"));
    assert.equal(notes.length, 1);
    assert.match(JSON.parse(notes[0].req.body).message, /Do the thing/);
    engine.alertUser("Your lock", "Added 5m.");
    await later(40);
    assert.equal(addonCalls.filter(c => c.req.url.endsWith("/notify/mobile_app_phone")).length, 1, "only dares go to the phone");
    // free again: the lights go off only when you said so
    state.setState(types.emptyState());
    await later(40);
    assert.equal(addonCalls.filter(c => c.req.url.endsWith("/light/turn_off")).length, 0);
    globalThis.store.addonHaLightsOff = true;
    state.setState({ ...types.emptyState(), collar: "7", collarStart: Date.now(), collarUntil: Date.now() + HOUR, collarLevel: "leather" });
    await later(30);
    state.setState(types.emptyState());
    await later(40);
    assert.equal(addonCalls.filter(c => c.req.url.endsWith("/light/turn_off")).length, 1, JSON.stringify(addonCalls.map(c => c.req.url.split("/").slice(-2).join("/"))));
});
await test("addons: a dare goes to your phone through your Home Assistant only when switched on and set", async () => {
    await addonRoom({ addonHa: true, addonHaUrl: "http://homeassistant.local:8123", addonHaToken: HA_TOKEN, addonHaRemind: false, addonHaNotify: "notify.mobile_app_phone" });
    await addonRt.checkHa();
    engine.alertUser("Dare", "x");
    await later(30);
    assert.equal(addonCalls.filter(c => /\/notify\//.test(c.req.url)).length, 0, "switched off");
    Object.assign(globalThis.store, { addonHaRemind: true, addonHaNotify: "script.unlock_doors" });
    engine.alertUser("Dare", "x");
    await later(30);
    assert.equal(addonCalls.filter(c => /\/api\/services\//.test(c.req.url)).length, 0, "only a notify service is ever called");
});
await test("addons: forgetting an addon takes its keys and what it learned, and a changed address starts fresh", async () => {
    await addonRoom({ addonHa: true, addonHaUrl: "http://homeassistant.local:8123", addonHaToken: HA_TOKEN, addonHaEntities: "light.status", addonChaster: true, addonChasterToken: TOKEN, addonNtfy: true, addonNtfyTopic: "secret-topic-1234" });
    await addonRt.checkHa();
    assert.equal(addonRt.haIsAdmin(), true);
    addonRt.addonChanged("homeassistant");
    assert.equal(addonRt.haAccessNow(), undefined);
    await addonRt.checkHa();
    addonRt.forgetAddon("homeassistant");
    assert.deepEqual([globalThis.store.addonHaToken, globalThis.store.addonHaUrl, globalThis.store.addonHaEntities, globalThis.store.addonHa], ["", "", "", false]);
    assert.equal(addonRt.haIsAdmin(), false);
    addonRt.forgetAddon("chaster");
    addonRt.forgetAddon("ntfy");
    assert.deepEqual([globalThis.store.addonChasterToken, globalThis.store.addonChaster, globalThis.store.addonNtfyTopic, globalThis.store.addonNtfy], ["", false, "", false]);
});
await test("addons: the keys never reach a chat, a backup, or a list of your settings", () => {
    const keys = ["addonChasterToken", "addonHaToken", "addonEmlaKey", "addonEmlaUser", "addonNtfyTopic", "addonNtfyServer", "addonHaUrl", "addonHaEntities", "addonHaNotify"];
    for (const key of keys) {
        assert.ok(!(key in ownSettings.OWN_SETTINGS), key);
        assert.equal(globalThis.def[key].hidden, true, `${key} is hidden from the settings list`);
    }
    Object.assign(globalThis.store, { addonChasterToken: "TOKEN-SECRET-123456", addonHaToken: "HASECRET0123456789ab", addonEmlaKey: "emlasecret99", addonNtfyTopic: "topic-secret-9999", addonHaUrl: "http://secret-host.local:8123" });
    const backup = JSON.stringify(takeBackup());
    for (const secret of ["TOKEN-SECRET", "HASECRET", "emlasecret", "topic-secret", "secret-host"]) assert.ok(!backup.includes(secret), secret);
    for (const line of ["!set addonChasterToken abc", "!set addonHaToken abc", "!set addonNtfyTopic abc"]) assert.equal(commands.parseCommand(line).ok, false, line);
    assert.deepEqual(Object.keys(ownSettings.OWN_SETTINGS).filter(key => /token|secret|key$|topic|url$/i.test(key) && key !== "toyDeviceUrl"), []);
    Object.assign(globalThis.store, { addonChasterToken: "", addonHaToken: "", addonEmlaKey: "", addonNtfyTopic: "", addonHaUrl: "" });
});
await test("addons: a keyholder asks by name, only for what you allowed and they may, and none of their words come back", async () => {
    await addonRoom({ addonNtfy: true, addonNtfyTopic: "secret-topic-1234" });
    incoming("!addon ntfy ping", "7");
    await later(50);
    assert.match(said().at(-1), /haven't allowed that/);
    assert.equal(calledUrls("ntfy").length, 0);
    globalThis.store.addonIntents = "ntfy.ping";
    await freshReplies();
    incoming("!addon ntfy ping", "7");
    await later(60);
    assert.equal(said().at(-1), "✅ Asked.");
    const pings = addonCalls.filter(c => c.id === "ntfy" && /keyholder is asking for you/.test(JSON.parse(c.req.body).message));
    assert.equal(pings.length, 1, "one ping, however many things were told about it");
    // not allowed for what they hold
    await addonRoom({ addonNtfy: true, addonNtfyTopic: "secret-topic-1234", addonIntents: "ntfy.ping, toy, chaster.addtime" }, { adjust: false, toys: false });
    incoming("!addon ntfy ping", "7");
    await later(50);
    assert.match(said().at(-1), /permission|allowed|adjust/i);
    await freshReplies();
    incoming("!addon toy pulse", "7");
    await later(50);
    assert.match(said().at(-1), /permission|allowed|toys/i);
    assert.equal(calledUrls("ntfy").length, 0);
    // a test is the wearer's own
    await addonRoom({ addonIntents: "ntfy.ping" });
    incoming("!addon test chaster", "7");
    await later(50);
    assert.match(said().at(-1), /yours to run/);
    // reading is exact
    await freshReplies();
    incoming("!addon ntfy ping now", "7");
    await later(50);
    assert.match(said().at(-1), /!addon takes|too many/);
    assert.ok(!said().at(-1).includes("now"), "what they typed isn't repeated");
});
await test("addons: under a holder-only collar the other keyholders can't use your addons, and a keyholder can't run your dry run", () => {
    const cfg = { ...cmdConfig, addonIntents: "ntfy.ping, chaster.addtime, toy" };
    const sOwned = V8_COLLAR();
    const asked = (line, actor, config = cfg) => run(sOwned, line, actor, { config });
    // a steel collar is the holder's alone to begin with
    assert.ok(run(V8_COLLAR({ collarLevel: "steel" }), "!addon ntfy ping", collarBoss("8", { adjust: true }), { config: cfg }).refused);
    assert.equal(asked("!addon ntfy ping", collarBoss("7", { adjust: true })).addon?.what, "ping", "the holder");
    assert.equal(asked("!addon ntfy ping", collarBoss("8", { adjust: true })).addon?.what, "ping", "another keyholder, with no holder-only collar");
    assert.ok(asked("!addon ntfy ping", collarBoss("8", { adjust: true }), { ...cfg, holderOnly: true }).refused, "only the holder, once it's holder-only");
    assert.ok(asked("!addon chaster addtime 10m", collarBoss("8", { adjust: true }), { ...cfg, holderOnly: true }).refused);
    assert.ok(asked("!addon test chaster", collarBoss("7", { adjust: true })).refused, "the dry run is yours");
    assert.ok(run(types.emptyState(), "!addon test chaster", { kind: "self", typed: true, id: "1" }, { config: { ...cmdConfig, ownCommands: true } }).addon?.test === "chaster", "yours to run");
    assert.ok(run(types.emptyState(), "!addon ntfy ping", { kind: "self", typed: true, id: "1" }, { config: { ...cmdConfig, ownCommands: true, addonIntents: "ntfy.ping" } }).refused, "never for yourself");
    assert.ok(asked("!addon ntfy ping", collarBoss("7", { adjust: false })).refused, "without the permission");
    assert.ok(asked("!addon toy pulse", collarBoss("7", { adjust: true, toys: false })).refused);
    assert.equal(asked("!addon toy pulse", collarBoss("7", { adjust: false, toys: true })).addon?.what, "pulse");
    assert.ok(asked("!addon chaster addtime 10m", collarBoss("7", { adjust: true }), { ...cmdConfig }).refused, "nothing is allowed until you allow it");
});
await test("addons: a keyholder with the right permission adds Chaster time, within your caps, and the answer is for your screen only", async () => {
    await addonRoom({ addonChaster: true, addonChasterToken: TOKEN, addonIntents: "chaster.addtime", addonChasterMaxMinutes: 10, addonChasterDayMinutes: 60 });
    addonAnswer = (id, req) => req.url.endsWith("/update-time") ? { status: 200, text: "{}" } : { status: 200, text: chasterLocks() };
    await addonRt.testAddon("chaster");
    addonCalls.length = 0;
    incoming("!addon chaster addtime 25m", "7");
    await later(80);
    const adds = addonCalls.filter(c => c.req.url.endsWith("/update-time")).map(c => JSON.parse(c.req.body).duration);
    assert.deepEqual(adds, [600], "asked for 25 minutes, allowed ten");
    assert.ok(!said().some(line => /\b25\b|10 minutes/.test(line)), "nothing about it is posted");
    assert.ok(globalThis.alerts.includes("Voicebox: Addons"), "you are told");
    await freshReplies();
    incoming("!addon chaster addtime", "7");
    await later(50);
    assert.match(said().at(-1), /needs a time/);
});
await test("addons: the wearer's own dry run is typed, and nothing but a test is theirs to type", async () => {
    await addonRoom({ addonChasterToken: TOKEN });
    addonAnswer = () => ({ status: 200, text: chasterLocks() });
    fromPhone("!addon test chaster");
    await later(80);
    assert.equal(said().at(-1), "✅ Checking…");
    assert.equal(calledUrls("chaster").length, 1);
    assert.ok(globalThis.alerts.includes("Voicebox: Addons"), "what it saw is told on your screen");
    await freshReplies();
    fromPhone("!addon ntfy ping");
    await later(60);
    assert.equal(calledUrls("ntfy").length, 0, "pinging yourself is a keyholder's to send");
    assert.equal(commands.parseCommand("!addon test nowhere").ok, false);
});
await test("addons: what happens plays the pattern you chose on the device, and your stop ends it", async () => {
    await connectDevice();
    Object.assign(globalThis.store, { addonPatterns: "dare=pulse, rude=tick", toyDeviceStrength: 40 });
    const live = sockets.at(-1);
    engine.alertUser("Dare", "do it");
    assert.ok(live.moves().length, "the dare played its pattern");
    assert.deepEqual(live.moves().at(-1), [{ Index: 0, Scalar: 0.32, ActuatorType: "Vibrate" }]);
    const count = live.moves().length;
    engine.alertUser("Your lock", "nothing for this kind");
    assert.equal(live.moves().length, count, "only the kinds you chose");
    await type("!toy stop");
    assert.equal(live.last(), "StopAllDevices");
    await addonRoom({ addonIntents: "toy" }, { toys: true });
    globalThis.WebSocket = ServerSocket;
    globalThis.store.toyDevice = true;
    device.stopDevice();
    sockets.splice(0);
    device.keepDevice(Date.now());
    await later(60);
    incoming("!addon toy wave", "7");
    await later(80);
    assert.ok(sockets.at(-1).moves().length, "a keyholder with toys plays one you allowed");
    restoreSockets();
});
await test("addons: the live card shows the device when it is on, and the safeword stops a pattern", async () => {
    await connectDevice();
    assert.equal(device.playPattern("long"), "");
    const live = sockets.at(-1);
    assert.equal(live.last(), "ScalarCmd");
    engine.safeword();
    await later(40);
    assert.equal(live.last(), "StopAllDevices");
    restoreSockets();
});
await test("addons: switching the plugin off lets go of every addon and clears what they knew", async () => {
    await addonRoom({ addonChaster: true, addonChasterToken: TOKEN, addonChasterGag: true });
    addonAnswer = () => ({ status: 200, text: chasterLocks() });
    await addonRt.testAddon("chaster");
    assert.ok(addonRt.recentCalls().length);
    plugin.stop();
    assert.deepEqual(addonRt.recentCalls(), []);
    assert.equal(addonRt.addonLine("chaster"), "Not checked yet.");
    await plugin.start();
    Object.assign(globalThis.store, ADDON_OFF);
});

// ---- V9.5: one look for everything the plugin says ----
await test("style: the bar, the marks and the splitter keep to Discord's rules", () => {
    assert.deepEqual([fmt.bar(2, 5), fmt.bar(0, 3), fmt.bar(9, 5), fmt.bar(1, 20)], ["▰▰▱▱▱ 2/5", "▱▱▱ 0/3", "▰▰▰▰▰ 9/5", "▰▱▱▱▱▱▱▱▱▱ 1/20"]);
    assert.equal(fmt.spoiler("a||b"), "||ab||");
    assert.deepEqual(fmt.section("🎀", "Worn", ["", false, "one"]), ["## 🎀 Worn", "- one"]);
    assert.deepEqual(fmt.section("🎀", "Worn", ["", undefined]), [], "no lines, no header");
    assert.deepEqual([fmt.dress("Added 5m."), fmt.dress("No lock.", true), fmt.dress("**Card**\n- x"), fmt.dress("Collar off."), fmt.dress("[Voicebox] I used my safeword."),
        fmt.dress("✅ done"), fmt.dress("# Head"), fmt.dress(""), fmt.dress("> quote"), fmt.dress("-# small")],
    ["✅ Added 5m.", "⚠️ No lock.", "**Card**\n- x", "Collar off.", "[Voicebox] I used my safeword.", "✅ done", "# Head", "", "> quote", "-# small"]);
    const text = Array.from({ length: 60 }, (_, i) => `## Group ${i}\n${Array.from({ length: 4 }, (_, j) => `- line ${i}.${j} ${"x".repeat(30)}`).join("\n")}`).join("\n");
    const parts = fmt.splitCard(text);
    assert.ok(parts.length > 1 && parts.every(part => part.length <= 1900));
    assert.equal(parts.join("\n"), text, "nothing is lost or cut in the middle");
    assert.ok(parts.slice(1).every(part => part.startsWith("## ")), "a part starts at a header");
    assert.deepEqual(fmt.splitCard("short"), ["short"]);
    const wide = fmt.splitCard("y".repeat(4000));
    assert.deepEqual(wide.map(part => part.length), [1900, 1900, 200], "a line longer than a message is the only thing ever cut");
});
await test("style: the status is grouped under headers, and its first line and collar line stay as other plugins read them", () => {
    const worn = { ...locked(), collar: "7", collarStart: NOW, collarUntil: NOW + HOUR, collarLevel: "steel", restraints: wornNow("hood", "mitts"), conduct: { strikes: 2, lastAt: NOW, ladder: "1: whisper", fadeMs: 1e9, by: "7" }, sass: { fill: 2, every: 5, full: "corner", drainMs: HOUR, at: NOW, by: "7" } };
    const card = help.statusCard(worn, here, NOW);
    assert.match(card, /^\*\*Strict lock\*\* · /, "the first line is the one other plugins look for");
    for (const header of ["## 🎀 Worn", "## 🎲 Fun", "## ⛓️ Collar"]) assert.ok(card.includes(`\n${header}\n`), header);
    assert.ok(/- \*\*Wearing\*\* [^\n]*Hood[^\n]*Mitts|- \*\*Wearing\*\* [^\n]*Mitts[^\n]*Hood/.test(card) && card.includes("- **Sass jar** ▰▰▱▱▱ 2/5"), card);
    assert.equal(help.readCollar(card, "7")?.level, "steel", "their plugin still reads the collar");
    assert.ok(card.split("\n").at(-1).startsWith("-# **Safeword** "), "small print last");
    const flat = help.statusCard(worn, here, NOW, undefined, "short");
    assert.ok(!flat.includes("##") && !flat.includes("\n- ") && /\*\*Wearing\*\* [^\n]*Hood/.test(flat), flat);
    assert.equal(flat.split("\n")[0], card.split("\n")[0]);
    assert.equal(help.readCollar(flat, "7")?.level, "steel");
    const free = help.statusCard(types.emptyState(), here, NOW);
    assert.match(free, /^\*\*Not gagged\*\* here\n-# \*\*Safeword\*\* on$/, "nothing to group, no empty headers");
    assert.match(run(worn, "!status short", holder()).reply, /^\*\*Strict lock\*\*[^#]*$/);
    assert.ok(run(worn, "!status", holder()).reply.includes("## 🎀 Worn") && run(worn, "!status full", holder()).reply.includes("## 🎀 Worn"));
    assert.equal(run(worn, "!s", holder()).reply.includes("##"), false);
    assert.equal(commands.parseCommand("!status loud").ok, false);
});
await test("style: !rules lists what limits you in groups, counts and kinds only, in quotes", () => {
    const s = { ...types.emptyState(), restraints: wornNow("mitts", "blindfold", "spreader", "hood"), keyRules: { forbidden: ["secretword", "other"], ending: "yes Sir", slowSeconds: 20 }, bedtime: "23:00-07:00" };
    const card = run(s, "!rules", holder()).reply;
    assert.match(card, /^\*\*Rules\*\* · what limits you right now/);
    for (const part of ["## 🗣️ Speech", "## 🚶 Movement", "## 👁️ Senses", "## ⏱️ Time"]) assert.ok(card.includes(`\n${part}\n`), part);
    assert.ok(card.includes("> 2 forbidden words") &&card.includes("> a required ending") && card.includes("> a message every 20s at most"), card);
    assert.ok(card.includes("> Mitts") && card.includes("> Blindfold") && card.includes("> Bedtime 23:00-07:00"), card);
    assert.ok(!/secretword|yes Sir/.test(card), "what a keyholder wrote is never repeated");
    assert.ok(/^-# /m.test(card));
    assert.match(run(types.emptyState(), "!rules", holder()).reply, /Nothing limits you right now\./);
    assert.equal(run(types.emptyState(), "!rules", { kind: "self" }).refused, undefined);
    assert.ok(help.ownHelp().includes("`!rules`") && help.keyholderHelp(Object.fromEntries(types.PERMISSION_NAMES.map(k => [k, true]))).includes("`!rules`"));
});
await test("style: help shows one command as usage, what it does and what it needs", () => {
    const sass = run(types.emptyState(), "!help sass", holder({ punish: true })).reply;
    assert.match(sass, /^\*\*!sass\*\* · usage\n```\n!sass /);
    assert.ok(sass.includes("\n```\n- ") && /^-# Needs Punish/m.test(sass), sass);
    assert.match(help.commandHelp("addon"), /Needs Toys or Adjust/);
    assert.match(help.commandHelp("nonesuch"), /No examples for !nonesuch/);
    const index = run(types.emptyState(), "!help", holder()).reply;
    assert.match(index, /^\*\*Voicebox V[\d.]+\*\* · what you can do\n- `!help gags`/);
    assert.ok(/^-# In servers/m.test(index));
});
await test("style: the start and week reports are never taken for a dare, a toy or a lock", () => {
    assert.equal(alerts.alertKind("Started", "## ⚠️ Needs a look\n- Dare Toy Lock Chaster"), "other");
    assert.equal(alerts.alertKind("Your week", "A strike this week, 3 penalties, a lock, the wand"), "other");
    assert.equal(alerts.alertKind("Dare", "x"), "dare");
});
await test("style: an alert is a bold title with what it says in a quote", () => {
    assert.equal(alerts.alertText("Dare", "line one\nline two"), "🎯 **Dare**\n> line one\n> line two");
    assert.equal(alerts.alertText("Dare", ""), "🎯 **Dare**");
    assert.ok(!alerts.alertText("Dare", "@everyone now").includes("@everyone"));
});
await test("style: a long answer goes out in parts cut at a header, and a short one gets a mark", async () => {
    await permitting();
    const card = Array.from({ length: 12 }, (_, i) => `## Group ${i}\n${Array.from({ length: 4 }, (_, j) => `- line ${i}.${j} ${"x".repeat(30)}`).join("\n")}`).join("\n");
    assert.ok(engine.reply("900", card));
    await wait();
    const first = answers("900");
    assert.equal(first.length, 1);
    assert.ok(first[0].length <= 1900 && first[0].startsWith("## Group 0"));
    await new Promise(r => setTimeout(r, 3300));
    const all = answers("900");
    assert.ok(all.length >= 2 && all.join("\n") === card, `${all.length} parts of ${all.map(a => a.length)}; card ${card.length}; same ${all.join("\n") === card}`);
    await freshReplies();
    assert.ok(engine.reply("900", "No luck.", { id: "5", refused: true }));
    await wait();
    assert.deepEqual(answers("900").slice(-1), ["⚠️ No luck."]);
});

// ---- V9.5: your own side ----
await test("my side: the streak starts counting once, and resets on a strike", () => {
    const base = locked();
    const counted = stats.noteStrikes(base, base, NOW);
    assert.equal(counted.streakFrom, NOW);
    assert.equal(stats.noteStrikes(counted, counted, NOW + 5 * types.DAY).streakFrom, NOW, "counting is not restarted");
    assert.equal(stats.streakDays(counted, NOW + 3 * types.DAY + HOUR), 3);
    const struck = { ...counted, lock: { ...counted.lock, strikes: 1 } };
    const after = stats.noteStrikes(counted, struck, NOW + 3 * types.DAY);
    assert.equal(after.strikeAt, NOW + 3 * types.DAY);
    assert.equal(stats.streakDays(after, NOW + 3 * types.DAY + HOUR), 0);
    assert.equal(stats.strikesOf({ ...struck, conduct: { strikes: 2, lastAt: NOW, ladder: "1: whisper", fadeMs: 1, by: "7" } }), 3);
});
await test("my side: badges come from what is counted, and show small in the status", () => {
    const s = { ...types.emptyState(), streakFrom: NOW - 8 * types.DAY, log: { ...types.emptyState().log, gaggedMs: 25 * HOUR, messages: 120 } };
    const earned = stats.badgesOf(s, NOW);
    assert.deepEqual(earned, ["A whole day gagged", "A week without a strike", "100 messages gagged"]);
    assert.deepEqual(stats.badgesOf(types.emptyState(), NOW), []);
    const extras = stats.statusExtras(s, NOW);
    assert.equal(extras[0], "8 days without a strike");
    assert.ok(extras[1].includes("+1"), extras.join("|"));
    assert.ok(help.statusCard(s, here, NOW).includes("8 days without a strike"));
});
await test("my side: mood is kept for a week, and shown only when you share it", () => {
    let s = types.emptyState();
    s = stats.addMood(stats.addMood(s, 4, NOW - 8 * types.DAY), 2, NOW - HOUR);
    s = stats.addMood(s, 9, NOW);
    assert.deepEqual(s.moods.map(m => m.n), [4, 2, 5], "clamped to 1 to 5");
    assert.equal(stats.moodAverage(s, NOW), 3.5, "the old one is out of the week");
    assert.equal(stats.moodAverage(types.emptyState(), NOW), null);
    assert.ok(!stats.statusExtras(s, NOW).join("").includes("3.5"));
    assert.ok(stats.statusExtras(s, NOW, true).join("").includes("3.5/5"));
    let many = types.emptyState();
    for (let i = 0; i < stats.MOOD_LIMIT + 5; i++) many = stats.addMood(many, 3, NOW + i);
    assert.equal(many.moods.length, stats.MOOD_LIMIT);
});
await test("my side: notes are trimmed, limited and can be dropped", () => {
    assert.ok(stats.addNote(types.emptyState(), "   ", NOW).reason);
    const one = stats.addNote(types.emptyState(), "  a   quiet \n day ", NOW).state;
    assert.equal(one.notes[0].text, "a quiet day");
    assert.equal(stats.addNote(types.emptyState(), "x".repeat(900), NOW).state.notes[0].text.length, stats.NOTE_CHARS);
    let many = types.emptyState();
    for (let i = 0; i < stats.NOTE_LIMIT + 3; i++) many = stats.addNote(many, "n" + i, NOW + i).state;
    assert.equal(many.notes.length, stats.NOTE_LIMIT);
    assert.equal(many.notes.at(-1).text, "n" + (stats.NOTE_LIMIT + 2), "the newest are kept");
    assert.equal(stats.dropNote(one, NOW).notes.length, 0);
});
await test("my side: the week is counted from when it began, and the card is for you alone", () => {
    let s = { ...types.emptyState(), log: { ...types.emptyState().log, messages: 10, penalties: 1, gaggedMs: HOUR } };
    s = stats.startWeek(s, NOW);
    assert.equal(stats.weeklyDue(s, NOW + 6 * types.DAY), false);
    assert.equal(stats.weeklyDue(s, NOW + 7 * types.DAY), true);
    assert.equal(stats.weeklyDue(types.emptyState(), NOW + 99 * types.DAY), false, "not before it has begun");
    const later = { ...s, log: { ...s.log, messages: 40, penalties: 3, gaggedMs: 4 * HOUR } };
    const card = stats.weeklyCard(stats.addMood(later, 4, NOW + types.DAY), NOW + 7 * types.DAY);
    assert.match(card, /^\*\*Your week\*\* · since /);
    assert.ok(card.includes("Messages gagged: 30") && card.includes("Penalties: 2") && card.includes("Time gagged: 3h"), card);
    assert.ok(card.includes("4.0 of 5 on average ▰▰▰▰▱ 4/5"), card);
    assert.ok(card.split("\n").at(-1).startsWith("-# Only you see this"));
});
await test("my side: a place left alone for a while is dropped when the time is up", () => {
    const s = stats.addExclude(stats.addExclude(types.emptyState(), "5", HOUR, NOW), "6", 3 * HOUR, NOW);
    assert.equal(stats.addExclude(s, "5", 2 * HOUR, NOW).excludes.length, 2, "the same place is not listed twice");
    assert.deepEqual(stats.expireExcludes(s, NOW + 30 * types.MINUTE).expired, []);
    const done = stats.expireExcludes(s, NOW + 2 * HOUR);
    assert.deepEqual([done.expired, done.state.excludes.map(e => e.id)], [["5"], ["6"]]);
    assert.equal(stats.expireExcludes(s, NOW + 4 * HOUR).state.excludes, undefined);
});
await test("my side: the calendar lists what is dated in the next days, soonest first", () => {
    const s = { ...locked({ minutes: 600 }), box: { at: NOW + HOUR, restraints: ["hood"] }, excludes: [{ id: "5", until: NOW + 2 * HOUR }] };
    const items = stats.upcoming(s, NOW);
    assert.ok(items.length >= 3 && items.every((item, i) => i === 0 || items[i - 1].at <= item.at), JSON.stringify(items));
    assert.ok(items.some(i => i.text === "A box opens") && items.some(i => i.text === "A place stops being left alone"));
    assert.deepEqual(stats.upcoming(types.emptyState(), NOW), []);
    const card = stats.calendarCard(items, NOW);
    assert.match(card, /^\*\*Next seven days\*\*\n- <t:\d+:f> · /);
    assert.match(stats.calendarCard([], NOW), /Nothing dated is coming\./);
    assert.ok(!card.includes("hood"), "what is in a box is never shown");
});
await test("my side: bundles keep your own settings by name, and a changed value is left out", () => {
    const read = key => ({ gagBoost: 3, safeword: "x", shareMood: true, putOnSounds: "leather", phoneLockdown: "yes" })[key];
    const bundle = bundles.snapshot(read);
    assert.ok(Object.keys(bundle).every(key => key in ownSettings.OWN_SETTINGS));
    assert.ok(!("safeword" in bundle) || ownSettings.OWN_SETTINGS.safeword);
    const switchKey = Object.keys(ownSettings.OWN_SETTINGS).find(key => ownSettings.OWN_SETTINGS[key].kind === "switch");
    assert.equal(bundles.fits(ownSettings.OWN_SETTINGS[switchKey], true), true);
    assert.equal(bundles.fits(ownSettings.OWN_SETTINGS[switchKey], "yes"), false);
    const choice = ownSettings.OWN_SETTINGS.putOnSounds;
    assert.deepEqual([bundles.fits(choice, "metal"), bundles.fits(choice, "gold")], [true, false]);
    assert.ok(bundles.BUNDLE_NAME.test("week-day_1") && !bundles.BUNDLE_NAME.test("two words") && !bundles.BUNDLE_NAME.test("x".repeat(21)));
});
await test("my side: modeSchedule picks a bundle by the day", () => {
    const text = "weekday=mon-fri, weekend=sat+sun; bad name=mon, broken";
    assert.deepEqual(bundles.parseModeSchedule(text).map(e => [e.name, e.days.length]), [["weekday", 5], ["weekend", 2]]);
    assert.equal(bundles.bundleForDay(text, new Date(2026, 11, 2)), "weekday", "a Wednesday");
    assert.equal(bundles.bundleForDay(text, new Date(2026, 11, 5)), "weekend", "a Saturday");
    assert.equal(bundles.bundleForDay("night=fri-mon", new Date(2026, 11, 6)), "night", "a range may wrap the week");
    assert.equal(bundles.bundleForDay("", new Date()), undefined);
    assert.equal(bundles.bundleForDay(undefined, new Date()), undefined);
});

// ---- V9.5: commands that wait, and the second yes ----
await test("waiting: !at and !when parse, with a clock time or a delay and a command inside", () => {
    const at = commands.parseCommand("!at 21:00 !gag ball 1h");
    assert.ok(at.ok, at.reason);
    assert.deepEqual([at.command.queue.clock, at.command.queue.line], ["21:00", "!gag ball 1h"]);
    const soon = commands.parseCommand("!at 30m !corner 10m");
    assert.ok(soon.ok && soon.command.durationMs === 30 * types.MINUTE && soon.command.queue.line === "!corner 10m", soon.reason);
    const when = commands.parseCommand("!when strikes 3 !corner 10m");
    assert.ok(when.ok && when.command.queue.strikes === 3 && when.command.queue.line === "!corner 10m", when.reason);
    for (const bad of ["!at 25:00 !gag", "!at 21:00", "!at 21:00 hello", "!when strikes !gag", "!when strikes 0 !gag ball", "!at 21:00 !at 22:00 !gag ball", "!at 21:00 !mood 3", "!at 21:00 !gag ball code 1234"])
        assert.equal(commands.parseCommand(bad).ok, false, bad);
    assert.equal(commands.parseCommand("!at").command.action, "list");
    assert.equal(commands.parseCommand("!when cancel").command.action, "clear");
});
await test("waiting: the next time a clock reads, and nothing past a day", () => {
    const noon = new Date(2026, 11, 2, 12, 0, 0).getTime();
    assert.equal(new Date(queue.nextAt("13:30", undefined, noon)).getHours(), 13);
    assert.equal(new Date(queue.nextAt("09:00", undefined, noon)).getDate(), 3, "tomorrow when it has passed");
    assert.equal(queue.nextAt(undefined, 20 * types.MINUTE, noon), noon + 20 * types.MINUTE);
    const s = run(types.emptyState(), "!at 36h !gag ball", holder({ gag: true }));
    assert.equal(s.refused, true);
});
await test("waiting: a keyholder queues up to five, and clears only their own", () => {
    let s = types.emptyState();
    for (let i = 0; i < types.QUEUE_LIMIT; i++) {
        const r = queue.enqueue(s, { by: "7", line: "!gag ball", at: NOW + i }, "q" + i);
        assert.equal(r.reason, undefined);
        s = r.state;
    }
    assert.match(queue.enqueue(s, { by: "7", line: "!gag ball", at: NOW }, "x").reason, /5 is the most/);
    s = queue.enqueue(s, { by: "8", line: "!corner 5m", strikes: 2 }, "other").state;
    s = queue.clearQueued(s, "7", "at");
    assert.deepEqual(s.queued.map(q => q.id), ["other"]);
    assert.equal(queue.clearQueued(s, "8", "when").queued, undefined);
});
await test("waiting: a command runs once when its time is up, and is dropped when it is a day late", () => {
    const s = { ...types.emptyState(), queued: [{ id: "a", by: "7", line: "!gag ball", at: NOW }, { id: "b", by: "7", line: "!gag cat", at: NOW + HOUR }, { id: "c", by: "7", line: "!gag old", at: NOW - 2 * types.DAY }] };
    const due = queue.dueQueued(s, NOW + 1);
    assert.deepEqual(due.run.map(q => q.id), ["a"], "the very late one is dropped, not run");
    assert.deepEqual(due.state.queued.map(q => q.id), ["b"]);
    assert.deepEqual(queue.dueQueued(due.state, NOW + 2).run, []);
});
await test("waiting: a strike count is reached once, whichever way the strikes came", () => {
    const base = { ...locked(), queued: [{ id: "a", by: "7", line: "!corner 5m", strikes: 2 }, { id: "b", by: "7", line: "!corner 9m", strikes: 4 }] };
    const one = { ...base, lock: { ...base.lock, strikes: 1 } };
    const two = { ...base, lock: { ...base.lock, strikes: 2 } };
    assert.deepEqual(queue.reachedQueued(base, one).run, []);
    const reached = queue.reachedQueued(one, two);
    assert.deepEqual([reached.run.map(q => q.id), reached.state.queued.map(q => q.id)], [["a"], ["b"]]);
    assert.deepEqual(queue.reachedQueued(two, { ...two, lock: { ...two.lock, strikes: 1 } }).run, [], "going down runs nothing");
    const jump = queue.reachedQueued(base, { ...base, lock: { ...base.lock, strikes: 5 } });
    assert.deepEqual(jump.run.map(q => q.id), ["a", "b"], "a jump past both runs both");
});
await test("waiting: the wearer sees which command and when, never its words", () => {
    const lines = queue.describeQueued([{ id: "a", by: "7", line: "!gag ball secretwords", at: NOW }, { id: "b", by: "7", line: "!corner 5m", strikes: 1 }]);
    assert.match(lines[0], /^!gag at <t:\d+:t>$/);
    assert.equal(lines[1], "!corner at 1 strike");
    assert.ok(!lines.join("").includes("secretwords"));
    const s = { ...types.emptyState(), queued: [{ id: "a", by: "7", line: "!gag ball secretwords", at: NOW + HOUR }] };
    assert.ok(help.todayCard(s, NOW).includes("!gag at <t:") && !help.todayCard(s, NOW).includes("secretwords"));
});
await test("waiting: a keyholder's own !at and !when are listed, cleared and stored by command", () => {
    const k = holder({ gag: true, restrain: true });
    const made = run(types.emptyState(), "!at 30m !gag ball", k);
    assert.equal(made.refused, undefined, made.reply);
    assert.equal(made.state.queued.length, 1);
    assert.deepEqual([made.state.queued[0].by, made.state.queued[0].line], ["7", "!gag ball"]);
    assert.ok(made.state.queued[0].at > NOW);
    assert.match(run(made.state, "!at", k).reply, /^Waiting: !gag at <t:/);
    assert.equal(run(made.state, "!when", k).reply, "Nothing of yours is waiting.");
    assert.equal(run(made.state, "!at cancel", k).state.queued, undefined);
    const when = run(made.state, "!when strikes 2 !corner 5m", k);
    assert.equal(when.state.queued.length, 2);
    assert.match(when.reply, /^Waiting: it runs at 2 strikes\./);
});
await test("waiting: the wearer lists the second keyholders by command with needsSecond", () => {
    assert.equal(queue.needsSecond("release, unlock", "unlock"), true);
    assert.equal(queue.needsSecond("release unlock", "RELEASE"), true);
    assert.equal(queue.needsSecond("release", "gag"), false);
    assert.equal(queue.needsSecond("agree", "agree"), false, "the yes itself never needs a yes");
    assert.equal(queue.needsSecond(undefined, "unlock"), false);
});
await test("waiting: a command that does what a listed one does needs the second keyholder too", () => {
    assert.equal(queue.needsSecond("removetime", "riddle"), true, "a riddle takes time off");
    assert.equal(queue.needsSecond("gag", "gagwheel"), true);
    assert.equal(queue.needsSecond("box", "mysterybox"), true);
    assert.equal(queue.needsSecond("riddle", "riddle"), true, "listed by its own name");
    assert.equal(queue.needsSecond("gag", "riddle"), false);
    assert.equal(queue.needsSecond("riddle", "removetime"), false, "one way only");
});
await test("two-person rule: a riddle and the gag wheel wait for the second yes, and putting a riddle away does not", async () => {
    await permitting();
    state.setState({ ...types.emptyState(), lock: liveLock({ durationMs: HOUR }) });
    globalThis.store.keyholders = { 7: { ...types.DEFAULT_PERMISSIONS, adjust: true }, 8: { ...types.DEFAULT_PERMISSIONS, adjust: true } };
    globalThis.store.twoPerson = "removetime, gag";
    await freshReplies();
    incoming("!riddle <@1> 15m What has keys but no locks = piano", "7", { channel_id: "900" });
    await wait();
    assert.equal(state.getState().riddle, undefined, "not yet");
    assert.match(answers("900").at(-1), /needs a second keyholder/);
    await freshReplies();
    incoming("!agree", "8", { channel_id: "900" });
    await wait();
    assert.ok(state.getState().riddle, "set once the second agreed");
    await freshReplies();
    incoming("!riddle <@1> off", "7", { channel_id: "900" });
    await wait();
    assert.equal(state.getState().riddle, undefined, "taking it away asks nobody");
    state.setState(types.emptyState());
    await freshReplies();
    incoming("!gagwheel <@1> ball cat", "7", { channel_id: "900" });
    await wait();
    assert.equal(state.getState().soft.length, 0);
    globalThis.store.twoPerson = "";
});
await test("handover: a note for the next keyholder is read only in their own DM, never by who wrote it", () => {
    const k = holder();
    const left = run(types.emptyState(), "!handover Be gentle with the tail", k);
    assert.equal(left.refused, undefined, left.reply);
    assert.equal(left.reply, "Note left for the next keyholder.", "the note is never repeated back");
    assert.equal(left.state.handover.by, "7");
    const other = { kind: "keyholder", id: "8", perms: k.perms };
    const dm = { ...here, keyholderDm: true, dmWith: "8" };
    assert.equal(run(left.state, "!handover", other).refused, true, "not in a server");
    const read = run(left.state, "!handover", other, { place: dm });
    assert.ok(read.reply.startsWith("**Handover** · left ") && read.reply.includes("> Be gentle with the tail"), read.reply);
    assert.equal(run(left.state, "!handover", k, { place: { ...here, keyholderDm: true, dmWith: "7" } }).refused, true, "the writer does not read their own");
    assert.equal(run(types.emptyState(), "!handover", other, { place: dm }).refused, true);
});
await test("handover: the note is gone when the wearer is unbound", () => {
    const s = { ...types.emptyState(), handover: { by: "7", at: NOW, text: "hello" }, queued: [{ id: "a", by: "7", line: "!gag ball", at: NOW }] };
    const free = types.unbound(s);
    assert.equal(free.queued, undefined);
});

await test("my side: !mood keeps how you feel, and only 1 to 5", async () => {
    await permitting();
    state.setState(types.emptyState());
    fromPhone("!mood 4", { channel_id: "900" });
    await wait();
    assert.deepEqual(state.getState().moods.map(m => m.n), [4]);
    assert.match(answers("900")[0], /Noted: 4\/5\. This week 4\.0\/5\./);
    assert.equal(commands.parseCommand("!mood 9").ok, false);
    assert.equal(commands.parseCommand("!mood").ok, false);
    assert.equal(commands.parseCommand("!mood 3 so so").ok, false, "no words go with it");
});
await test("my side: !exclude here leaves a place alone while you are free, and not while you are held", async () => {
    await permitting();
    state.setState(types.emptyState());
    globalThis.store.excludedPlaces = "";
    fromPhone("!exclude here 2h", { channel_id: "900" });
    await wait();
    assert.ok(globalThis.store.excludedPlaces.split(/[ ,]+/).includes("900"), globalThis.store.excludedPlaces);
    assert.equal(state.getState().excludes[0].id, "900");
    assert.match(answers("900")[0], /left alone until <t:\d+:t>/);
    await freshReplies();
    fromPhone("!exclude list", { channel_id: "900" });
    await wait();
    assert.ok(answers("900").at(-1).includes("<#900> until <t:"), answers("900").at(-1));
    await freshReplies();
    fromPhone("!exclude off", { channel_id: "900" });
    await wait();
    assert.ok(!globalThis.store.excludedPlaces.includes("900") && !state.getState().excludes?.length);
    state.setState({ ...types.emptyState(), lock: liveLock() });
    globalThis.store.excludedPlaces = "";
    await freshReplies();
    fromPhone("!exclude here 2h", { channel_id: "900" });
    await wait();
    assert.equal(globalThis.store.excludedPlaces, "", "a lock is never loosened this way");
    assert.match(answers("900").at(-1), /Not while you're locked/);
    state.setState(types.emptyState());
    assert.equal(commands.parseCommand("!exclude here").ok, false, "a time is needed");
    assert.equal(commands.parseCommand("!exclude").ok, false);
});
await test("my side: a stale excluded place is dropped when its time is up", async () => {
    await permitting();
    globalThis.store.excludedPlaces = "900, 55";
    state.setState({ ...types.emptyState(), excludes: [{ id: "900", until: Date.now() - 1000 }] });
    await freshReplies();
    await new Promise(r => setTimeout(r, 1200));
    assert.equal(globalThis.store.excludedPlaces.includes("900"), false, globalThis.store.excludedPlaces);
    assert.ok(globalThis.store.excludedPlaces.includes("55"), "a place that was left alone for good stays that way");
    assert.equal(state.getState().excludes, undefined);
});
await test("my side: bundles save and put back your settings, and what is held stays held", async () => {
    await permitting();
    state.setState(types.emptyState());
    globalThis.store.modes = {};
    globalThis.store.putOnSounds = "metal";
    fromPhone("!bundle save night", { channel_id: "900" });
    await wait();
    assert.ok(globalThis.store.modes.night && globalThis.store.modes.night.putOnSounds === "metal", JSON.stringify(Object.keys(globalThis.store.modes)));
    const secrets = ["addonEmlaKey", "addonChasterToken", "addonHaToken", "addonNtfyTopic", "keyholders", "state", "heldCollars", "wearers", "alertAccount", "macros"];
    assert.deepEqual(Object.keys(globalThis.store.modes.night).filter(key => secrets.includes(key)), [], "only your own settings, never a secret");
    globalThis.store.putOnSounds = "silk";
    await freshReplies();
    fromPhone("!bundle night", { channel_id: "900" });
    await wait();
    assert.equal(globalThis.store.putOnSounds, "metal");
    assert.match(answers("900").at(-1), /Bundle `night` is on: \d+ settings? changed/);
    await freshReplies();
    fromPhone("!bundle list", { channel_id: "900" });
    await wait();
    assert.match(answers("900").at(-1), /^\*\*Bundles\*\*\n- `night` · \d+ settings/);
    await freshReplies();
    fromPhone("!bundle nothere", { channel_id: "900" });
    await wait();
    assert.match(answers("900").at(-1), /No bundle is called `nothere`/);
    await freshReplies();
    fromPhone("!bundle delete night", { channel_id: "900" });
    await wait();
    assert.equal(globalThis.store.modes.night, undefined);
    for (const bad of ["!bundle save", "!bundle two words", "!bundle delete", "!bundle save save"]) assert.equal(commands.parseCommand(bad).ok, false, bad);
});
await test("my side: a bundle never loosens what holds you", async () => {
    await permitting();
    state.setState(types.emptyState());
    globalThis.store.modes = {};
    globalThis.store.twoKeys = false;
    fromPhone("!bundle save loose", { channel_id: "900" });
    await wait();
    globalThis.store.modes.loose = { ...globalThis.store.modes.loose, twoKeys: true, putOnSounds: "nonsense", ownCommands: "yes" };
    state.setState({ ...types.emptyState(), lock: liveLock() });
    await freshReplies();
    fromPhone("!bundle loose", { channel_id: "900" });
    await wait();
    assert.equal(globalThis.store.twoKeys, false, "a lock is not given more keys by a bundle");
    assert.notEqual(globalThis.store.putOnSounds, "nonsense", "a value that no longer fits is left out");
    state.setState(types.emptyState());
});
await test("my side: a sound pack changes only the put-on sounds, and an unknown one changes nothing", () => {
    const tone = [700, 160, 0.3, 2500];
    assert.deepEqual(packs.packTone("cinch", tone, "default"), { tone, wave: "sawtooth" });
    assert.deepEqual(packs.packTone("cinch", tone, "nonsense"), { tone, wave: "sawtooth" });
    assert.deepEqual(packs.packTone("bell", [1500, 1480, 0.3, 4000], "metal"), { tone: [1500, 1480, 0.3, 4000], wave: "sawtooth" }, "not a put-on sound");
    const metal = packs.packTone("cinch", tone, "metal");
    assert.equal(metal.wave, "square");
    assert.ok(metal.tone[0] > 700 && metal.tone[3] > 2500);
    const leather = packs.packTone("cinch", tone, "leather");
    assert.ok(leather.tone[0] < 700 && leather.tone[2] > 0.3 && leather.wave === "triangle");
    assert.ok(packs.packTone("zip", [400, 1600, 0.25, 15000], "metal").tone[3] <= 20000, "never past what a filter takes");
    assert.deepEqual(packs.packTone("cinch", tone, "__proto__"), { tone, wave: "sawtooth" });
    for (const pack of ["default", "leather", "metal", "silk"]) assert.ok(packs.isPack(pack));
});
await test("my side: notes are listed by number for you alone, and a nickname is plain text", () => {
    const s = stats.addNote(stats.addNote(types.emptyState(), "first", NOW).state, "second", NOW + 1).state;
    const card = stats.notesCard(s);
    assert.match(card, /^\*\*Your notes\*\*\n1\. <t:\d+:d> first\n2\. <t:\d+:d> second\n-# Only you see these/);
    assert.match(stats.notesCard(types.emptyState()), /Nothing written yet/);
    assert.equal(stats.cleanNickname("  <@123> Mistress **K**  "), "123 Mistress K");
    assert.equal(stats.cleanNickname("@everyone"), "everyone");
    assert.equal(stats.cleanNickname("x".repeat(50)).length, 24);
    assert.equal(stats.cleanNickname("[](http://x)"), "httpx");
});
await test("my side: the panel reads a card into plain pieces, never into html", () => {
    const card = ["**Strict lock** · here", "## 🎀 Worn", "- **Wearing** Hood, ~~Mitts~~", "> a quote with `code`", "-# small <t:1800000000:R> and ||hidden||", "```", "!gag ball", "```", "plain"].join("\n");
    assert.deepEqual(preview.blocks(card).map(b => b.kind), ["line", "h2", "bullet", "quote", "small", "code", "line"]);
    assert.equal(preview.blocks(card)[5].text, "!gag ball");
    assert.deepEqual(preview.pieces("**Wearing** Hood, ~~Mitts~~ `x`").map(p => p.kind), ["bold", "text", "strike", "text", "code"]);
    assert.deepEqual(preview.pieces("a <t:1800000000:R> b ||s||"), [{ kind: "text", text: "a " }, { kind: "time", text: "1800000000", flag: "R" }, { kind: "text", text: " b " }, { kind: "spoiler", text: "s" }]);
    assert.deepEqual(preview.pieces("<b>not html</b> & <script>"), [{ kind: "text", text: "<b>not html</b> & <script>" }], "kept as text");
    assert.deepEqual(preview.blocks("```\nopen"), [{ kind: "code", text: "open" }], "an open fence still shows");
    const real = help.statusCard({ ...locked(), restraints: wornNow("hood") }, here, NOW);
    assert.ok(preview.blocks(real).some(b => b.kind === "h2") && preview.blocks(real).some(b => b.kind === "bullet"));
    assert.equal(preview.blocks(real).filter(b => b.kind === "line" && b.text.startsWith("#")).length, 0, "every header is read as one");
});
await test("my side: nicknames show in the names the plugin says", () => {
    globalThis.store.nicknames = { 7: "Sir" };
    assert.equal(engine.nameOf("7"), "Sir");
    assert.notEqual(engine.nameOf("8"), "Sir");
    globalThis.store.nicknames = {};
});
// ---- V9.5: upkeep ----
await test("upkeep: the health card has its groups, and the numbers of this session only when asked", () => {
    const checks = [{ name: "Network guard", ok: true, detail: "working" }, { name: "Voice gag", ok: true, detail: "working" }];
    const base = { version: "V9.5", checks, requests: 12, safeword: true, phone: "re-gag on", addons: ["**ntfy** A topic is set."], watchdog: "Running, seen 4s ago" };
    const plain = liveCards.healthCard(base);
    assert.match(plain, /^\*\*Voicebox V9\.5\*\* is running on your PC\.\n✅ Network guard and 1 other checks \(12 requests watched\)\n## 🔒 Lock\n- No lock · safeword on/);
    for (const part of ["## 📱 Phone", "## 🔌 Addons\n- **ntfy** A topic is set.", "## 🐕 Watchdog\n- Running, seen 4s ago"]) assert.ok(plain.includes(part), part);
    assert.ok(!plain.includes("This session") && /-# `!health live` adds/.test(plain));
    const live = liveCards.healthCard({ ...base, session: { upMs: 3 * HOUR + 5 * types.MINUTE, commands: 1, replies: 2 } });
    assert.ok(live.includes("## 📈 This session\n- Up 3h 5m\n- 1 command handled\n- 2 replies sent\n- 12 requests watched by the guard"), live);
    assert.ok(!live.includes("`!health live` adds"));
    const broken = liveCards.healthCard({ ...base, checks: [{ name: "Voice gag", ok: false, detail: "gone" }], addons: [], watchdog: undefined });
    assert.ok(broken.includes("⚠️ Voice gag: gone") && !broken.includes("✅") && !broken.includes("Addons") && !broken.includes("Watchdog"), broken);
});
await test("upkeep: the start card says what is wrong first, then the addons and the watchdog", () => {
    const fine = liveCards.startCard({ version: "V9.5", checks: [{ name: "a", ok: true, detail: "" }], addons: [], watchdog: undefined });
    assert.equal(fine, "**Voicebox V9.5** started.\n## ✅ All fine\n- 1 checks passed");
    const bad = liveCards.startCard({ version: "V9.5", checks: [{ name: "Voice gag", ok: false, detail: "gone" }], addons: ["**Chaster** x"], watchdog: "Paused" });
    assert.ok(bad.includes("## ⚠️ Needs a look\n- Voice gag: gone") && bad.includes("## 🔌 Addons\n- **Chaster** x") && bad.includes("## 🐕 Watchdog\n- Paused"), bad);
});
await test("upkeep: the watchdog line tells running from stopped, paused and not set up", () => {
    const t = liveCards.watchdogText;
    assert.equal(t(undefined, NOW), "Can't be looked at from here.");
    assert.equal(t({ ok: false }, NOW), "Can't be looked at from here.");
    assert.equal(t({ ok: true }, NOW), "Not set up: no heartbeat and no log yet.");
    assert.equal(t({ ok: true, last: "x" }, NOW), "Not running · last: x");
    assert.equal(t({ ok: true, beatAt: NOW - 5000, last: "watching discord" }, NOW), "Running, seen 5s ago · last: watching discord");
    assert.match(t({ ok: true, beatAt: NOW - 5 * types.MINUTE }, NOW), /^Not running, last seen 5m ago/);
    assert.equal(t({ ok: true, paused: true, beatAt: NOW }, NOW), "Paused");
    assert.ok(t({ ok: true, last: "y".repeat(500), beatAt: NOW }, NOW).length < 200, "a long log line is cut");
});
await test("upkeep: the plugin asks the main process for the watchdog, and says so plainly when it cannot", async () => {
    const before = globalThis.VencordNative;
    globalThis.VencordNative = undefined;
    assert.equal(await watchdogLine(NOW), "Can't be looked at from here.");
    globalThis.VencordNative = { pluginHelpers: { Voicebox: { watchdogStatus: async () => ({ ok: true, beatAt: NOW - 3000, last: "watching Discord" }) } } };
    assert.equal(await watchdogLine(NOW), "Running, seen 3s ago · last: watching Discord");
    globalThis.VencordNative = { pluginHelpers: { Voicebox: { watchdogStatus: async () => { throw new Error("no"); } } } };
    assert.equal(await watchdogLine(NOW), "Can't be looked at from here.");
    globalThis.VencordNative = before;
});
await test("upkeep: !health is a card, and !health live adds this session's numbers", async () => {
    await permitting();
    state.setState(types.emptyState());
    globalThis.store.addonNtfy = true;
    globalThis.store.addonNtfyTopic = "secrettopic12345";
    fromPhone("!health", { channel_id: "900" });
    await new Promise(r => setTimeout(r, 60));
    const card = answers("900").at(-1);
    assert.match(card, /^\*\*Voicebox [\d.]+\*\* is running on your PC\./);
    assert.ok(card.includes("## 🔌 Addons\n- **ntfy** A topic is set."), card);
    assert.ok(!card.includes("secrettopic12345") && !card.includes("This session"), "no topic, and no numbers yet");
    await freshReplies();
    fromPhone("!health live", { channel_id: "900" });
    await new Promise(r => setTimeout(r, 60));
    const more = answers("900").at(-1);
    assert.ok(/## 📈 This session\n- Up \d/.test(more) && /\d+ commands? handled/.test(more), more);
    assert.equal(commands.parseCommand("!health loud").ok, false);
    assert.equal(commands.parseCommand("!health live").command.action, "live");
    globalThis.store.addonNtfy = false;
    globalThis.store.addonNtfyTopic = "";
});
await test("upkeep: the start report shows addons as they say themselves, and never a key or a topic", async () => {
    globalThis.store.addonChaster = true;
    globalThis.store.addonChasterToken = "TOKEN-DO-NOT-SHOW-123456";
    globalThis.store.addonNtfy = true;
    globalThis.store.addonNtfyTopic = "topicshouldnotshow99";
    const card = await engine.engineHooks.startCard();
    assert.match(card, /^\*\*Voicebox [\d.]+\*\* started\./);
    assert.ok(card.includes("**Chaster**") && card.includes("**ntfy**"), card);
    assert.ok(!/TOKEN-DO-NOT-SHOW|topicshouldnotshow/.test(card));
    Object.assign(globalThis.store, { addonChaster: false, addonChasterToken: "", addonNtfy: false, addonNtfyTopic: "" });
});
await test("upkeep: a backup carries addon settings, bundles and nicknames, never a key", () => {
    Object.assign(globalThis.store, {
        addonNtfy: true, addonChasterMaxMinutes: 45, addonHaToken: "HA-SECRET-TOKEN-1", addonChasterToken: "CHASTER-SECRET-1", addonEmlaKey: "EMLA-SECRET-1", addonNtfyTopic: "ntfysecret1234",
        modes: { night: { putOnSounds: "metal", shareMood: true } }, nicknames: { 7: "Sir" }
    });
    const backup = takeBackup();
    const text = JSON.stringify(backup);
    assert.ok(!/SECRET|ntfysecret/.test(text), "no key, token or topic in it");
    assert.equal(backup.data.addonNtfy, true);
    assert.equal(backup.data.addonChasterMaxMinutes, 45);
    assert.deepEqual([backup.data.modes, backup.data.nicknames], [{ night: { putOnSounds: "metal", shareMood: true } }, { 7: "Sir" }]);
    // restoring puts back what fits, and leaves what does not
    const read = (data) => applyBackup({ version: 1, at: NOW, data });
    globalThis.store.modes = {};
    globalThis.store.nicknames = {};
    assert.ok(read({ ...backup.data, modes: { night: { putOnSounds: "metal", shareMood: "yes", nonsense: 1 }, "bad name": { shareMood: true } }, nicknames: { 7: "<@7> **Sir**", x: "no", 8: 4 } }));
    assert.deepEqual(globalThis.store.modes, { night: { putOnSounds: "metal" } }, "a wrong value and a stray name are dropped");
    assert.deepEqual(globalThis.store.nicknames, { 7: "7 Sir" });
    Object.assign(globalThis.store, { addonNtfy: false, addonChasterMaxMinutes: 0, addonHaToken: "", addonChasterToken: "", addonEmlaKey: "", addonNtfyTopic: "", modes: {}, nicknames: {} });
});
await test("two-person rule: a listed command waits for a second keyholder, who may not be the first", async () => {
    await permitting();
    state.setState(types.emptyState());
    globalThis.store.keyholders = { 7: { ...types.DEFAULT_PERMISSIONS, helpless: true }, 8: { ...types.DEFAULT_PERMISSIONS, helpless: true } };
    globalThis.store.twoPerson = "gag";
    await freshReplies();
    incoming("!gag <@1> ball", "7", { channel_id: "900" });
    await wait();
    assert.equal(state.getState().soft.length, 0, "not yet");
    assert.match(answers("900").at(-1), /needs a second keyholder: they send `!agree` within 5 minutes/);
    await freshReplies();
    incoming("!agree", "7", { channel_id: "900" });
    await wait();
    assert.equal(state.getState().soft.length, 0);
    assert.match(answers("900").at(-1), /has to agree, not the one who asked/);
    await freshReplies();
    incoming("!agree", "8", { channel_id: "900" });
    await wait();
    assert.ok(state.getState().soft.length > 0, "now it runs, as the first keyholder");
    await freshReplies();
    incoming("!agree", "8", { channel_id: "900" });
    await wait();
    assert.match(answers("900").at(-1), /Nothing is waiting for a second keyholder/);
    globalThis.store.twoPerson = "";
});
await test("two-person rule: with one keyholder it changes nothing, and a second who may not do it does not count", async () => {
    await permitting();
    state.setState(types.emptyState());
    globalThis.store.twoPerson = "gag";
    globalThis.store.keyholders = { 7: { ...types.DEFAULT_PERMISSIONS, helpless: true } };
    await freshReplies();
    incoming("!gag <@1> ball", "7", { channel_id: "900" });
    await wait();
    assert.ok(state.getState().soft.length > 0, "alone, nothing to wait for");
    state.setState(types.emptyState());
    globalThis.store.keyholders = { 7: { ...types.DEFAULT_PERMISSIONS, helpless: true }, 8: { ...types.DEFAULT_PERMISSIONS, gag: false } };
    await freshReplies();
    incoming("!gag <@1> ball", "7", { channel_id: "900" });
    await wait();
    await freshReplies();
    incoming("!agree", "8", { channel_id: "900" });
    await wait();
    assert.equal(state.getState().soft.length, 0);
    assert.match(answers("900").at(-1), /yes doesn't count/);
    globalThis.store.twoPerson = "";
});
await test("macros: a keyholder gives a macro to another of their keyholders, never to a stranger", async () => {
    await permitting();
    state.setState(types.emptyState());
    globalThis.store.keyholders = { 7: { ...types.DEFAULT_PERMISSIONS }, 8: { ...types.DEFAULT_PERMISSIONS } };
    globalThis.store.macros = { 7: { hello: ["!gag <@1> ball"] } };
    await freshReplies();
    incoming("!macro copy hello <@8>", "7", { channel_id: "900" });
    await wait();
    assert.deepEqual(globalThis.store.macros[8], { hello: ["!gag <@1> ball"] });
    assert.deepEqual(globalThis.store.macros[7].hello, ["!gag <@1> ball"], "theirs is still theirs");
    await freshReplies();
    incoming("!macro copy hello <@9>", "7", { channel_id: "900" });
    await wait();
    assert.equal(globalThis.store.macros[9], undefined);
    assert.match(answers("900").at(-1), /isn't one of their keyholders/);
    globalThis.store.macros = { 7: { hello: ["!gag <@1> ball"] }, 8: { hello: ["!ungag"] } };
    await freshReplies();
    incoming("!macro copy hello <@8>", "7", { channel_id: "900" });
    await wait();
    assert.deepEqual(globalThis.store.macros[8].hello, ["!ungag"], "their own macro is never written over");
    assert.match(answers("900").at(-1), /already have a macro by that name/);
    globalThis.store.macros = {};
});
await test("waiting: a queued command runs as the keyholder with what they may do, and a refused one tells the wearer", async () => {
    await permitting();
    state.setState({ ...types.emptyState(), queued: [{ id: "a", by: "7", line: "!gag <@1> ball", at: Date.now() - 1000 }] });
    globalThis.store.keyholders = { 7: { ...types.DEFAULT_PERMISSIONS } };
    globalThis.store.twoPerson = "";
    globalThis.alerts.length = 0;
    await freshReplies();
    await new Promise(r => setTimeout(r, 1200));
    assert.ok(state.getState().soft.length > 0, "it ran");
    assert.equal(state.getState().queued, undefined, "and only once");
    state.setState({ ...types.emptyState(), queued: [{ id: "b", by: "7", line: "!gag <@1> ball", at: Date.now() - 1000 }] });
    globalThis.store.keyholders = { 7: { ...types.DEFAULT_PERMISSIONS, gag: false } };
    await freshReplies();
    await new Promise(r => setTimeout(r, 1200));
    assert.equal(state.getState().soft.length, 0, "no longer allowed, so it does nothing");
    assert.equal(state.getState().queued, undefined);
});
await test("waiting: what a removed keyholder queued goes with them, and what a current one queued stays", async () => {
    await permitting();
    globalThis.store.keyholders = { 7: { ...types.DEFAULT_PERMISSIONS } };
    state.setState({ ...types.emptyState(), queued: [
        { id: "gone", by: "9", line: "!gag <@1> ball", at: Date.now() + HOUR },
        { id: "stays", by: "7", line: "!gag <@1> ball", at: Date.now() + HOUR },
        { id: "gone2", by: "9", line: "!corner 5m", strikes: 3 }
    ] });
    await freshReplies();
    await new Promise(r => setTimeout(r, 1200));
    assert.deepEqual(state.getState().queued.map(q => q.id), ["stays"]);
    state.setState(types.emptyState());
});
await test("waiting: reaching a strike count runs the command once", async () => {
    await permitting();
    globalThis.store.keyholders = { 7: { ...types.DEFAULT_PERMISSIONS, helpless: true, punish: true } };
    state.setState({ ...types.emptyState(), lock: liveLock(), queued: [{ id: "s", by: "7", line: "!gag <@1> ball", strikes: 1 }] });
    state.setState({ ...state.getState(), lock: { ...state.getState().lock, strikes: 1 } });
    await wait();
    await new Promise(r => setTimeout(r, 50));
    assert.equal(state.getState().queued, undefined, "used up");
    assert.equal(state.getState().strikeAt !== undefined, true, "and the streak starts over");
});

// ---- V9.6: round 16 picks ----
const cfg = extra => ({ config: { ...cmdConfig, ...extra } });
await test("v96: a push carries its kind's priority and icon", async () => {
    await addonRoom({ addonNtfy: true, addonNtfyTopic: "secret-topic-1234", addonNtfyPriority: "dare=5" });
    await addonRt.pushNtfy("Do the thing.", "Dare");
    const body = JSON.parse(addonCalls.find(c => c.id === "ntfy").req.body);
    assert.deepEqual([body.priority, body.tags], [5, ["dart"]]);
    Object.assign(globalThis.store, { ...ADDON_OFF, addonNtfyPriority: "" });
});
await test("v96: your Chaster lock's end shows on the status, as a time in your timezone", async () => {
    await addonRoom({ addonChaster: true, addonChasterToken: "t".repeat(40) });
    const ends = Date.now() + HOUR;
    addonAnswer = () => ({ status: 200, text: chasterLocks({ endDate: new Date(ends).toISOString() }) });
    await addonRt.testAddon("chaster");
    assert.equal(addonRt.chasterStatus(), `**Chaster** lock ends <t:${Math.round(ends / 1000)}:R>`);
    globalThis.store.addonChaster = false;
    assert.equal(addonRt.chasterStatus(), undefined);
    Object.assign(globalThis.store, ADDON_OFF);
});
await test("profile picture: kept on this computer under the test's name, checked, replaced and removed", async () => {
    const png = () => new Blob([new Uint8Array([137, 80, 78, 71, 1, 2, 3])], { type: "image/png" });
    globalThis.db.clear();
    sent.length = 0;
    addonCalls.length = 0;
    assert.deepEqual(await testPictures.loadPictures(), {});
    const kept = await testPictures.keepPicture("BDSM Test", png());
    assert.match(testPictures.pictureOf(kept, "bdsm test"), /^data:image\/png;base64,[A-Za-z0-9+/=]+$/);
    assert.deepEqual(await testPictures.loadPictures(), kept, "still there next time");
    for (const bad of [new Blob(["<svg onload=x>"], { type: "image/svg+xml" }), new Blob(["x"], { type: "text/html" }), new Blob([new Uint8Array(8 * 1024 * 1024 + 1)], { type: "image/png" })])
        await assert.rejects(testPictures.keepPicture("BDSM Test", bad), /a picture of up to 8 MB/);
    assert.deepEqual(await testPictures.loadPictures(), kept, "a refused file changes nothing");
    assert.deepEqual(await testPictures.dropPicture("BDSM TEST"), {});
    // whatever was put in the store by hand is only shown when it really is a picture
    globalThis.db.set("Voicebox_testPictures", { a: "javascript:alert(1)", b: "https://example.com/x.png", c: "data:image/png;base64,AAAA", d: 4 });
    assert.deepEqual(Object.keys(await testPictures.loadPictures()), ["c"]);
    assert.deepEqual([sent.length, addonCalls.length], [0, 0], "nothing goes anywhere");
    globalThis.db.clear();
});
await test("profile picture: it is no part of a backup or the profile card in chat", async () => {
    await testPictures.keepPicture("BDSM Test", new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }));
    assert.ok(!JSON.stringify(takeBackup()).includes("data:image"));
    const card = run(types.emptyState(), "!profile", holder(), cfg({ profileTests: [{ name: "BDSM Test", scores: [{ percent: 96, label: "Experimentalist" }] }] })).reply;
    assert.ok(!card.includes("data:image"));
    globalThis.db.clear();
});
await test("v96: a Chaster lock whose time ran out says it waits to be unlocked", async () => {
    await addonRoom({ addonChaster: true, addonChasterToken: "t".repeat(40) });
    const ended = Date.now() - HOUR;
    addonAnswer = () => ({ status: 200, text: chasterLocks({ endDate: new Date(ended).toISOString() }) });
    await addonRt.testAddon("chaster");
    assert.equal(addonRt.chasterStatus(), `**Chaster** time ran out <t:${Math.round(ended / 1000)}:R>, waiting to be unlocked`);
    assert.match(addonRt.addonLine("chaster"), /has run out of time .*: waiting to be unlocked\./);
    assert.ok(!/ending/.test(addonRt.addonLine("chaster")), addonRt.addonLine("chaster"));
    Object.assign(globalThis.store, ADDON_OFF);
});
await test("v96: Home Assistant is tried again by itself once Tailscale comes back", async () => {
    await addonRoom({ addonHa: true, addonHaUrl: "http://100.115.0.110:8123", addonHaToken: HA_TOKEN });
    let up = false;
    const was = addonRt.addonHooks.tailscale;
    addonRt.addonHooks.tailscale = async () => up;
    addonAnswer = () => ({ status: 0, text: "", error: "couldn't be reached" });
    await addonRt.checkHa();
    assert.equal(addonRt.haAccessNow(), "unreachable");
    assert.match(await addonRt.tailscaleLine(), /not connected on this PC/);
    const start = Date.now();
    addonRt.tickAddons(start);
    await later(30);
    addonAnswer = () => ({ status: 200, text: "" });
    up = true;
    assert.match(await addonRt.tailscaleLine(), /Tailscale: connected/);
    addonRt.tickAddons(start + 25_000);
    await later(60);
    assert.equal(addonRt.haAccessNow(), "admin", "reached again without anybody pressing Test");
    globalThis.store.addonHaUrl = "http://homeassistant.local:8123";
    assert.equal(await addonRt.tailscaleLine(), undefined, "only for a Tailscale address");
    addonRt.addonHooks.tailscale = was;
    Object.assign(globalThis.store, ADDON_OFF);
});
await test("v96: changing what your pet type wears with !set shows at once", async () => {
    await permitting();
    state.setState({ ...types.emptyState(), petType: "kitten", accessories: ["ears", "tail"] });
    fromPhone("!set petAccessories kitten=bow,bell", { channel_id: "900" });
    await wait();
    assert.deepEqual(state.getState().accessories, ["bow", "bell"]);
    state.setState(types.emptyState());
    globalThis.store.petAccessories = "";
});
await test("v96: your commands are counted, and !usage lists the most used", async () => {
    await permitting();
    state.setState(types.emptyState());
    fromPhone("!status", { channel_id: "900" });
    await wait();
    await freshReplies();
    fromPhone("!status", { channel_id: "900" });
    await wait();
    await freshReplies();
    fromPhone("!usage", { channel_id: "900" });
    await wait();
    assert.equal(state.getState().usage.status, 2);
    assert.match(answers("900").at(-1), /^\*\*Your most used\*\*\n- `!status` 2 times\n- `!usage` 1 time/);
});
await test("v96: a riddle's question is shown on your screen, never posted", async () => {
    await permitting();
    state.setState({ ...types.emptyState(), lock: liveLock({ durationMs: HOUR }) });
    globalThis.store.keyholders = { 7: { ...types.DEFAULT_PERMISSIONS, adjust: true } };
    globalThis.alerts.length = 0;
    sent.length = 0;
    await freshReplies();
    incoming("!riddle <@1> 15m What has keys but no locks = piano", "7", { channel_id: "900" });
    await wait();
    assert.ok(state.getState().riddle);
    assert.ok(globalThis.alerts.some(title => /A riddle/.test(title)), globalThis.alerts.join("|"));
    assert.ok(!JSON.stringify(sent).includes("keys but no locks") && !JSON.stringify(sent).includes("piano"), "nothing of it goes out");
    globalThis.store.keyholders = {};
    await freshReplies();
    await new Promise(r => setTimeout(r, 1200));
    assert.equal(state.getState().riddle, undefined, "it goes with the keyholder who set it");
    state.setState(types.emptyState());
});
await test("v96: the watchdog's last restart and how to start it are known", () => {
    const t = liveCards.watchdogDetails;
    assert.deepEqual(t({ ok: true, beatAt: NOW - 3000, lastRestart: "2026-12-03 10:00:00 crash: restarted" }, NOW).lastRestart, "2026-12-03 10:00:00 crash: restarted");
    assert.equal(t({ ok: true, beatAt: NOW - 3000 }, NOW).hint, undefined);
    assert.match(t({ ok: true, beatAt: NOW - HOUR }, NOW).hint, /Start-ScheduledTask -TaskName "Discord watchdog"/);
    assert.match(t({ ok: true }, NOW).hint, /Start-ScheduledTask/);
    assert.equal(t(undefined, NOW).hint, undefined);
});
await test("v97: the version is 9.7 everywhere it shows", () => {
    assert.equal(types.VERSION, "10.7");
    assert.ok(help.keyholderHelp(types.DEFAULT_PERMISSIONS).startsWith("**Voicebox V10.7**"));
    assert.ok(plugin.description.includes("V10.7."));
});
await test("v96: counts read as 1 day and 2 days, with no (s) anywhere", () => {
    assert.deepEqual([fmt.plural(1, "day"), fmt.plural(2, "day"), fmt.plural(0, "day"), fmt.plural(1, "key", "keys")], ["1 day", "2 days", "0 days", "1 key"]);
    const s = { ...types.emptyState(), collar: "7", collarStart: NOW - 2 * types.DAY, collarDays: { 7: { ms: types.DAY, since: NOW - 2 * types.DAY } }, keyRules: { forbidden: ["a"] }, swaps: [["a", "b"]] };
    const card = help.statusCard(s, here, NOW) + help.ownershipCard(s, NOW) + help.rulesCard(s, NOW);
    assert.ok(card.includes("1 day in") && card.includes("1 forbidden word") && card.includes("1 word swap") && !card.includes("(s)"), card);
});
await test("v96: your help comes in three pages, most used first, topics one per line", () => {
    const one = help.ownHelp();
    assert.match(one, /^\*\*Voicebox V10\.7\*\* · your commands/);
    assert.equal(one.split("\n").filter(l => l.startsWith("- ")).length, 8);
    assert.match(one, /-# Page 1 of 3 · `!help 2`/);
    const two = help.ownHelp(undefined, 2);
    assert.ok(two.includes("`!permit`") && /Page 2 of 3/.test(two));
    const three = help.ownHelp(undefined, 3);
    for (const topic of help.HELP_TOPICS) assert.ok(three.includes(`\n- \`!help ${topic}\` `), topic);
    assert.equal(help.ownHelp(undefined, 99), three, "past the end is the last page");
    const used = help.ownHelp(undefined, 1, { backup: 50, petserver: 40 });
    assert.ok(used.indexOf("!backup") < used.indexOf("!status") && used.includes("!petserver"), used);
    assert.equal(commands.parseCommand("!help 2").command.value, 2);
    assert.equal(commands.parseCommand("!help gags").command.topic, "gags");
});
await test("v96: the ownership card names which kinds of rules are kept", () => {
    const s = { ...types.emptyState(), collar: "7", collarStart: NOW, keyRules: { forbidden: ["secretword"], ending: "yes Sir", slowSeconds: 20 }, bedtime: "23:00-07:00" };
    const card = help.ownershipCard(s, NOW);
    assert.ok(card.includes("- **Rules** forbidden words, a required ending, slow mode, bedtime"), card);
    assert.ok(!/secretword|yes Sir/.test(card));
});
await test("v96: icon themes change only the headers, and default puts them back", () => {
    fmt.setIconTheme("neko");
    const neko = fmt.section(fmt.ICON.rules, "Rules", ["x"])[0];
    fmt.setIconTheme("steel");
    const steel = fmt.section(fmt.ICON.rules, "Rules", ["x"])[0];
    fmt.setIconTheme("nonsense");
    const plain = fmt.section(fmt.ICON.rules, "Rules", ["x"])[0];
    fmt.setIconTheme("default");
    assert.ok(neko !== plain && steel !== plain && neko !== steel);
    assert.equal(plain, `## ${fmt.ICON.rules} Rules`);
});
await test("v96: your title and pet name head the cards under the first line, and nothing odd gets in", () => {
    const s = { ...types.emptyState(), lock: locked().lock, petName: "Bunny <@123> **x**" };
    const card = help.statusCard(s, here, NOW, undefined, "full", false, { title: "My <#1> `day` @everyone", petName: true });
    const lines = card.split("\n");
    assert.match(lines[0], /^\*\*Strict lock\*\* · /, "other plugins read the first line");
    assert.equal(lines[1], "### Bunny 123 x · My 1 day everyone");
    assert.ok(!help.statusCard(s, here, NOW, undefined, "full", false, {}).includes("Bunny"), "pet name only when asked");
    assert.equal(help.statusCard(s, here, NOW, undefined, "short", false, { title: "Hi" }).split("\n")[1], "**Hi**");
    const r = run(s, "!rules", holder(), cfg({ petNameCards: true })).reply.split("\n")[0];
    assert.equal(r, "**Rules** · what limits you right now · Bunny 123 x");
});
await test("v96: a lock shows how far along it is", () => {
    const s = locked({ durationMs: 100 * types.MINUTE });
    const later = { ...s, lock: { ...s.lock, startedAt: NOW - 30 * types.MINUTE, remainingMs: 70 * types.MINUTE } };
    assert.ok(help.statusCard(later, here, NOW).includes("- **Progress** ▰▰▰▱▱▱▱▱▱▱ 30%"), help.statusCard(later, here, NOW));
    assert.ok(!help.statusCard({ ...later, lock: { ...later.lock, hiddenTimer: true } }, here, NOW).includes("Progress"));
});
await test("v96: !status is short in servers when you want it so, full in DMs and when asked", () => {
    const s = { ...types.emptyState(), restraints: wornNow("hood") };
    const dm = { ...here, guildId: null, dmWith: "7" };
    assert.ok(!run(s, "!status", holder(), cfg({ shortInServers: true })).reply.includes("##"));
    assert.ok(run(s, "!status full", holder(), cfg({ shortInServers: true })).reply.includes("##"));
    assert.ok(run(s, "!status", holder(), { ...cfg({ shortInServers: true }), place: dm }).reply.includes("##"));
    assert.ok(run(s, "!status", holder(), cfg({ shortInServers: false })).reply.includes("##"));
});
await test("v96: !profile puts collar, badges and shared test scores on one card", () => {
    const s = { ...types.emptyState(), collar: "7", collarStart: NOW, streakFrom: NOW - 8 * types.DAY };
    const tests = [{ name: "BDSM Test", scores: [{ percent: 96, label: "Experimentalist" }], link: "https://bdsmtest.org/r/abc" }];
    const shared = run(s, "!profile", holder(), cfg({ profileTests: tests })).reply;
    assert.match(shared, /^\*\*Profile\*\*/);
    assert.ok(shared.includes("**Collar** held by <@7>") && shared.includes("A week without a strike") && shared.includes("96% Experimentalist"), shared);
    assert.ok(!run(s, "!profile", holder()).reply.includes("Experimentalist"), "scores stay home unless you share them");
    assert.match(run(types.emptyState(), "!profile", holder()).reply, /No collar/);
});
await test("v96: !contract lays out both sides by kind", () => {
    const s = { ...types.emptyState(), collar: "7", collarStart: NOW, collarUntil: NOW + HOUR, keyRules: { forbidden: ["secretword"] } };
    const card = run(s, "!contract", holder(), cfg({ contract: { may: ["gag", "lock"], holderOnly: true, report: true, maxDays: 7, pingPull: false, takeBacks: false } })).reply;
    assert.match(card, /^\*\*Collar contract\*\*/);
    for (const part of ["## ⛓️ Their side", "## 🎀 Your side", "## 🚪 How it ends", "May: gag, lock", "forbidden words", "Safeword: on", "only the holder loosens", "7 days at most", "no pull on ping"]) assert.ok(card.includes(part), part + "\n" + card);
    assert.ok(!card.includes("secretword"));
    assert.equal(run(types.emptyState(), "!contract", holder()).reply, "No collar is on.");
});
await test("v96: the gag wheel picks one of the gags and puts it on like any gag", () => {
    const out = run(types.emptyState(), "!gagwheel ball cat 20m", holder({ gag: true }));
    assert.equal(out.refused, undefined, out.reply);
    assert.deepEqual(out.wheel.options, ["ball", "cat"]);
    assert.ok(out.wheel.options.includes(out.wheel.picked));
    assert.equal(out.state.soft.at(-1).layers[0], out.wheel.picked);
    assert.match(out.reply, /^🎡 The wheel stops on \*\*/);
    const any = run(types.emptyState(), "!gagwheel", holder({ gag: true }));
    assert.ok(any.wheel.options.length > 5 && !any.wheel.options.includes("built"));
    assert.equal(run(types.emptyState(), "!gagwheel", holder({ gag: false })).refused, true);
    assert.equal(run(locked(), "!gagwheel", holder({ gag: true, adjust: false })).refused, true, "under a lock it needs what changing the gag needs");
});
await test("v96: a riddle takes time off when it is solved, and its words never come back", () => {
    const k = holder({ adjust: true });
    const set = run(locked({ durationMs: 60 * types.MINUTE }), "!riddle 15m What has keys but no locks = piano", k);
    assert.equal(set.refused, undefined, set.reply);
    assert.ok(!/piano|keys but/.test(set.reply), set.reply);
    assert.deepEqual([set.private, set.state.riddle.answer, set.state.riddle.tries], ["What has keys but no locks", "piano", 5]);
    const me = { kind: "self" };
    const wrong = run(set.state, "!solve drums", me);
    assert.deepEqual([wrong.refused, wrong.state.riddle.tries], [true, 4]);
    const right = run(wrong.state, "!solve  Piano!", me);
    assert.equal(right.state.riddle, undefined);
    assert.equal(right.state.lock.remainingMs, 45 * types.MINUTE, right.reply);
    let s = set.state;
    for (let i = 0; i < 5; i++) s = run(s, "!solve drums", me).state;
    assert.equal(s.riddle, undefined, "five misses close it");
    assert.equal(run(types.emptyState(), "!riddle 15m x = y", k).refused, true, "needs a lock");
    assert.equal(run(locked(), "!riddle 15m x = y", holder({ adjust: false })).refused, true);
    assert.equal(run(types.emptyState(), "!solve piano", me).refused, true);
    for (const bad of ["!riddle What = piano", "!riddle 15m no answer here", "!riddle 15m q = one two three four", "!solve one two three four", "!solve"])
        assert.equal(commands.parseCommand(bad).ok, false, bad);
    assert.equal(run(set.state, "!riddle off", k).state.riddle, undefined);
});
await test("v96: solving is never a way to talk while held", () => {
    const gaggedNow = { ...types.emptyState(), soft: gagged().soft };
    assert.ok(commands.parseCommand("!solve let me out of here").ok === false);
    assert.equal(run(gaggedNow, "!solve hello", { kind: "self", typed: true, id: "1" }).refused, true);
});
await test("v96: a mystery box draws common or rare pieces, and says which only when it opens", () => {
    const common = run(types.emptyState(), "!mysterybox 1h", holder({ restrain: true }), { rng: () => 0.9 });
    assert.equal(common.refused, undefined, common.reply);
    assert.deepEqual([common.state.box.mystery, common.state.box.restraints.length], ["common", 1]);
    assert.ok(!/common|rare|mitts|meek|bell|blinkers|earmuffs/i.test(common.reply), common.reply);
    const rare = run(types.emptyState(), "!mysterybox 1h", holder({ restrain: true }), { rng: () => 0.05 });
    assert.deepEqual([rare.state.box.mystery, rare.state.box.restraints.length], ["rare", 2]);
    const opened = drills.tickDrills(rare.state, NOW + 2 * HOUR, () => 0.5);
    assert.ok(opened.notices.some(n => /^Your rare box opened: /.test(n)), opened.notices.join());
    assert.equal(run(common.state, "!mysterybox 1h", holder({ restrain: true })).refused, true, "one box at a time");
    assert.equal(commands.parseCommand("!mysterybox").ok, false);
});
await test("v96: what's new is a card anyone may ask for", () => {
    const out = run(types.emptyState(), "!whatsnew", holder());
    assert.match(out.reply, /^\*\*What's new in V10\.7\*\*\n- /);
});
await test("v96: your pet accessories are yours to choose per pet", () => {
    assert.deepEqual(looks.petAccessoriesFor("kitten=ears,bell; puppy=tail", "kitten"), ["ears", "bell"]);
    assert.deepEqual(looks.petAccessoriesFor("kitten=ears,bell; puppy=tail", "puppy"), ["tail"]);
    assert.deepEqual(looks.petAccessoriesFor("kitten=nonsense", "kitten"), ["ears", "tail"]);
    assert.deepEqual(looks.petAccessoriesFor("", "doll"), ["ears", "tail"]);
    const out = run(types.emptyState(), "!pettype kitten", holder({ restrain: true, rules: true }), cfg({ petAccessories: "kitten=bow,bell" }));
    assert.deepEqual(out.state.accessories, ["bow", "bell"], out.reply);
    const art = collarArt.collarImage({ ...out.state, collar: "7" }, { now: NOW });
    assert.ok(art);
    assert.equal(commands.parseCommand("!wear bow bell").command.accessories.length, 2);
});
await test("v96: the leash trail keeps a short tail of where the pointer has been", () => {
    let points = [];
    for (let i = 0; i < 30; i++) points = looks.trail(points, { x: i, y: i, at: NOW + i * 10 });
    assert.equal(points.length, looks.TRAIL_LENGTH);
    assert.equal(points.at(-1).x, 29);
    assert.deepEqual(looks.trail(points, { x: 1, y: 1, at: NOW + 99999 }).length, 1, "an old trail is let go");
});
await test("v96: each kind of alert has its own push priority and icon, and you can change the priority", () => {
    assert.deepEqual(conn.ntfyLevel("dare", ""), { priority: 4, tags: ["dart"] });
    assert.deepEqual(conn.ntfyLevel("toy", "toy=1, dare=9"), { priority: 1, tags: ["teddy_bear"] });
    assert.equal(conn.ntfyLevel("dare", "dare=9").priority, 4, "out of range keeps the usual");
    const req = conn.ntfyRequest("https://ntfy.sh", "abcdefgh1", "Dare", "x", conn.ntfyLevel("dare", ""));
    assert.deepEqual([JSON.parse(req.body).priority, JSON.parse(req.body).tags], [4, ["dart"]]);
});

// ---- V9.7: round 17 picks ----
const rename = holder({ rename: true, restrain: true, adjust: true, rules: true, punish: true });
await test("v97: care meters empty over time, are topped up by a keyholder, and a low one ends your messages", () => {
    const on = run(types.emptyState(), "!care on", rename);
    assert.equal(on.refused, undefined, on.reply);
    assert.deepEqual([on.state.care.food, on.state.care.by], [100, "7"]);
    assert.deepEqual(companion.careLevels(on.state.care, NOW + 4 * HOUR), { food: 50, water: 0, play: 67 });
    const fed = run(on.state, "!water", rename, { now: NOW + 4 * HOUR });
    assert.equal(fed.state.care.water, 40, fed.reply);
    assert.equal(companion.careTail(on.state.care, NOW + 4 * HOUR), "*pants, so thirsty*");
    assert.equal(companion.careTail(on.state.care, NOW), "");
    assert.equal(run(on.state, "!feed", { kind: "self" }).refused, true, "you don't feed yourself");
    assert.ok(help.statusCard(on.state, here, NOW).includes("**Food** ▰▰▰▰▰▰▰▰▰▰ 100%"));
    assert.match(run(on.state, "!care", rename).reply, /^\*\*Care\*\*\n- \*\*Food\*\*/);
    assert.equal(run(on.state, "!care off", rename).state.care, undefined);
    assert.equal(run(types.emptyState(), "!feed", rename).refused, true);
});
await test("v97: a naming day offers up to three plain names and never says them back", () => {
    assert.equal(commands.parseCommand("!naming Bunny").ok, false, "two or three names");
    assert.equal(commands.parseCommand("!naming a b c d").ok, false);
    const three = run(types.emptyState(), "!naming Bunny Mo**chi Pip", rename);
    assert.deepEqual(three.state.naming.names, ["Bunny", "Mochi", "Pip"], three.reply);
    assert.ok(!/Bunny|Mochi|Pip/.test(three.reply), three.reply);
    assert.equal(run(types.emptyState(), "!naming Bunny Mochi", holder({ rename: false })).refused, true);
    const picked = companion.pickName(three.state, "2️⃣", NOW);
    assert.deepEqual([picked.petName, picked.naming], ["Mochi", undefined]);
    assert.equal(companion.pickName(three.state, "🍕", NOW), null);
    assert.equal(companion.pickName(types.emptyState(), "1️⃣", NOW), null);
    assert.equal(run(three.state, "!naming off", rename).state.naming, undefined);
});
await test("v97: tricks are asked, answered by the one word, counted and mastered", () => {
    const asked = run(types.emptyState(), "!trick sit", rename);
    assert.deepEqual([asked.state.call.kind, asked.state.call.phrase], ["trick", "sit"], asked.reply);
    assert.ok(calls.answers(asked.state, here, "Sit!", NOW));
    assert.equal(commands.parseCommand("!trick dance").ok, false);
    let s = types.emptyState();
    for (let i = 0; i < companion.MASTERY; i++) s = companion.learn(s, "paw");
    assert.deepEqual(companion.mastered(s), ["paw"]);
    assert.ok(stats.badgesOf(s, NOW).includes("Mastered paw"));
    const missed = calls.missed(asked.state, NOW + HOUR);
    assert.deepEqual([missed.state.call, missed.state.corner, missed.summary], [undefined, asked.state.corner, "Missed a trick."], "training has no punishment");
});
await test("v97: foxes and wolves are pets with their own speech and drawing", () => {
    for (const kind of ["fox", "wolf"]) {
        const out = run(types.emptyState(), `!pettype ${kind}`, rename);
        assert.deepEqual([out.state.petType, out.state.pack], [kind, kind], out.reply);
        assert.ok(collarArt.collarImage(out.state, { now: NOW }));
    }
});
await test("v97: the passport shows kind, name, tricks and your favourite treat", () => {
    const s = companion.learn({ ...types.emptyState(), petType: "fox", petName: "Mo <@1>" }, "sit");
    const card = run(s, "!passport", rename, cfg({ petTreat: "berries", petNameCards: true })).reply;
    for (const part of ["**Pet passport** · Mo 1", "A fox", "Favourite treat: berries", "sit 1 of 5"]) assert.ok(card.includes(part), part + "\n" + card);
});
await test("v97: a nap ends your messages drowsily until it is over", () => {
    const out = run(types.emptyState(), "!nap 20m", rename);
    assert.ok(out.state.nap.until === NOW + 20 * types.MINUTE, out.reply);
    assert.match(companion.napTail(out.state, NOW), /zz|sleepy/);
    assert.equal(companion.napTail(out.state, NOW + HOUR), "");
    assert.ok(help.statusCard(out.state, here, NOW).includes("**Napping** until <t:"));
    assert.equal(run(out.state, "!nap off", rename).state.nap, undefined);
    assert.equal(commands.parseCommand("!nap").ok, false);
});
await test("v97: a statue is silent and still, and its plaque names pieces only", () => {
    const out = run({ ...types.emptyState(), keyRules: { forbidden: ["secretword"] } }, "!statue 10m", rename);
    assert.equal(out.refused, undefined, out.reply);
    assert.match(out.reply, /^🏛️ \*\*Exhibit\*\*/);
    assert.ok(!out.reply.includes("secretword"));
    assert.ok(events.effectiveRestraints(out.state, NOW).silenced && events.effectiveRestraints(out.state, NOW).stayput);
    assert.ok(!events.effectiveRestraints(out.state, NOW + HOUR).silenced);
    assert.match(run(out.state, "!plaque", rename).reply, /on display since/);
    assert.equal(run(types.emptyState(), "!plaque", rename).reply, "Nothing is on display.");
});
await test("v97: the outfit of the day is your own plain words, kept and shown", () => {
    const logged = run(types.emptyState(), "!ootd black hoodie @everyone", { kind: "self" });
    assert.equal(logged.state.ootd[0].text, "black hoodie everyone", logged.reply);
    assert.match(run(logged.state, "!ootd", rename).reply, /^\*\*Outfit of the day\*\*\n- <t:\d+:d> black hoodie everyone$/);
    assert.equal(run(logged.state, "!ootd red dress", rename).refused, true, "only you log what you wear");
    const gaggedNow = { ...types.emptyState(), soft: gagged().soft };
    assert.equal(run(gaggedNow, "!ootd let me out", { kind: "self", typed: true, id: "1" }).refused, true, "never a way past a gag");
});
await test("v97: a day without a strike earns a sticker on your profile", () => {
    const day = types.DAY;
    const start = companion.tickStickers(types.emptyState(), NOW);
    assert.equal(start.stickers, undefined, "counting starts today");
    assert.equal(companion.tickStickers(start, NOW + 1000), start);
    const next = companion.tickStickers(start, NOW + day);
    assert.equal(next.stickers.length, 1);
    const struck = companion.tickStickers({ ...next, strikeAt: NOW + day }, NOW + 2 * day);
    assert.equal(struck.stickers.length, 1, "a struck day earns none");
    assert.ok(help.profileSummary(next, NOW + day).includes("## 📔 Stickers"));
});
await test("v97: higher or lower moves your timer, and never opens the lock", () => {
    const lock = locked({ durationMs: 60 * types.MINUTE });
    const offered = run(lock, "!hilo 10m", rename, { rng: () => 0.4 });
    assert.deepEqual([offered.state.hilo.shown, offered.state.hilo.ms], [3, 10 * types.MINUTE], offered.reply);
    const me = { kind: "self" };
    const won = run(offered.state, "!higher", me, { rng: () => 0.99 });
    assert.equal(won.state.lock.remainingMs, 50 * types.MINUTE, won.reply);
    assert.equal(won.state.hilo, undefined);
    const lost = run(offered.state, "!lower", me, { rng: () => 0.99 });
    assert.equal(lost.state.lock.remainingMs, 70 * types.MINUTE, lost.reply);
    assert.equal(run(offered.state, "!higher", me, { rng: () => 0.4 }).state.lock.remainingMs, 60 * types.MINUTE, "a tie changes nothing");
    assert.equal(run(types.emptyState(), "!higher", me).refused, true);
    assert.equal(run(types.emptyState(), "!hilo 10m", rename).refused, true, "needs a timed lock");
    assert.ok(queue.needsSecond("removetime", "hilo") && queue.needsSecond("addtime", "hilo"));
});
await test("v97: a blind guess hides the timer until you guess, and closer earns more", () => {
    const lock = locked({ durationMs: 100 * types.MINUTE });
    const offered = run(lock, "!guessgame 20m", rename);
    assert.equal(offered.state.lock.hiddenTimer, true, offered.reply);
    const me = { kind: "self" };
    const close = run(offered.state, "!guess 1h38m", me);
    assert.equal(close.state.lock.remainingMs, 80 * types.MINUTE, close.reply);
    assert.equal(close.state.lock.hiddenTimer, undefined, "shown again as before");
    assert.equal(run(offered.state, "!guess 1h25m", me).state.lock.remainingMs, 90 * types.MINUTE);
    assert.equal(run(offered.state, "!guess 10m", me).state.lock.remainingMs, 100 * types.MINUTE);
    assert.equal(companion.guessShare(100, 100), 1);
    assert.ok(queue.needsSecond("removetime", "guessgame"));
});
await test("v97: a dice stake is never more than the keyholder may still add to the lock", () => {
    const capped = cfg({ sharedCapMs: 15 * types.MINUTE, sharedCooldownMs: HOUR });
    const lock = locked({ durationMs: 60 * types.MINUTE });
    const me = { kind: "self" };
    const offered = run(lock, "!hilo 1h", rename, { ...capped, rng: () => 0.4 });
    assert.equal(offered.state.hilo.ms, 15 * types.MINUTE, offered.reply);
    const lost = run(offered.state, "!lower", me, { ...capped, rng: () => 0.99 });
    assert.equal(lost.state.lock.remainingMs, 75 * types.MINUTE, lost.reply);
    assert.equal(lost.state.lock.addedBy["7"].ms, 15 * types.MINUTE, "counted against their ceiling");
    assert.equal(run(lost.state, "!hilo 10m", rename, capped).refused, true, "nothing left to stake");
    const usedSince = { ...offered.state, lock: { ...offered.state.lock, addedBy: { 7: { ms: 10 * types.MINUTE, lastAt: NOW } } } };
    const partly = run(usedSince, "!lower", me, { ...capped, rng: () => 0.99 });
    assert.equal(partly.state.lock.remainingMs, 65 * types.MINUTE, "only what is left, and their cooldown does not cancel a lost game");
    const full = { ...offered.state, lock: { ...offered.state.lock, addedBy: { 7: { ms: 15 * types.MINUTE, lastAt: NOW } } } };
    const nothing = run(full, "!lower", me, { ...capped, rng: () => 0.99 });
    assert.equal(nothing.state.lock.remainingMs, 60 * types.MINUTE, nothing.reply);
    assert.equal(nothing.state.hilo, undefined);
});
await test("v97: a statue lasts a week at most, and goes with the keyholder who set it", () => {
    assert.equal(run(types.emptyState(), "!statue 1000h", rename).state.statue.until, NOW + types.HARD_MAX_MS);
    const held = run(run(types.emptyState(), "!deprive 10m", rename).state, "!statue 10m", rename).state;
    assert.equal(companion.tidyCompanions(held, ["7"], NOW + 1000), held, "nothing to drop while they are a keyholder");
    const gone = events.effectiveRestraints(companion.tidyCompanions(held, [], NOW + 1000), NOW + 1000);
    assert.ok(!gone.silenced && !gone.stayput, "the pose goes with its plaque");
    assert.ok(gone.blindfold, "other timed pieces stay");
});
await test("v97: new commands that act like listed ones need the second keyholder too", () => {
    for (const [listed, command] of [["restrain", "statue"], ["hidetimer", "guessgame"], ["petname", "naming"]])
        assert.ok(queue.needsSecond(listed, command), `${command} acts like ${listed}`);
});
await test("v97: !mine lists the kinds of what you have set, never the words", () => {
    let s = run(locked(), "!riddle 5m secretquestion = secretanswer", rename).state;
    s = run(s, "!care on", rename).state;
    const card = run(s, "!mine", rename).reply;
    assert.ok(card.includes("- a riddle") && card.includes("- care meters"), card);
    assert.ok(!/secret/.test(card));
    assert.equal(run(s, "!mine", { kind: "keyholder", id: "8", perms: rename.perms }).reply, "You have nothing set on them right now.");
});
await test("v97: avatar frames and gag patterns are drawn, and plain stays plain", () => {
    const s = { ...types.emptyState(), soft: gagged().soft };
    const plain = decodeURIComponent(collarArt.collarImage(s, { now: NOW }));
    const dotted = decodeURIComponent(collarArt.collarImage(s, { now: NOW, pattern: "dots" }));
    assert.ok(!plain.includes("gagpattern") && dotted.includes('id="gagpattern"') && dotted.includes("url(#gagpattern)"), "the pattern is used");
    const framed = decodeURIComponent(collarArt.collarImage(types.emptyState(), { now: NOW, frame: "chains" }) ?? "");
    assert.ok(framed.includes("frame-chains"), "a frame shows even with nothing else on");
    assert.equal(collarArt.collarImage(types.emptyState(), { now: NOW, frame: "none" }), null);
    for (const kind of ["ribbons", "sparkles"]) assert.ok(decodeURIComponent(collarArt.collarImage(s, { now: NOW, frame: kind })).includes(`frame-${kind}`));
});
await test("v97: jingles, typing sounds and borders are picked from fixed lists", () => {
    const set = run(types.emptyState(), "!jingle trill", rename);
    assert.deepEqual(set.state.jingles, { 7: "trill" }, set.reply);
    assert.equal(run(set.state, "!jingle off", rename).state.jingles, undefined);
    assert.equal(commands.parseCommand("!jingle foghorn").ok, false);
    assert.equal(companion.typingSound(wornNow("cuffs"), false), "link");
    assert.equal(companion.typingSound(wornNow("bell"), true), "tinkle");
    assert.equal(companion.typingSound(types.noRestraints(), true), null);
    assert.ok(companion.borderCss("neon").startsWith("html::before"));
    assert.equal(companion.borderCss("none") + companion.borderCss("__proto__"), "");
});
await test("v97: the ID badge is a picture of plain facts, with nothing unescaped in it", () => {
    const svg = decodeURIComponent(companion.badgeImage({ name: "<Min> & co", holder: "En\"hol", days: 3, gear: ["Choker"], lock: HOUR }));
    assert.ok(svg.includes("&#60;Min&#62; &#38; co") && svg.includes("3 days in this collar") && svg.includes("Locked, 1h left"), svg);
    assert.ok(!svg.includes("<Min>"));
});
await test("v97: Tasker tags go on pushes only when you ask for them", () => {
    assert.deepEqual(conn.ntfyLevel("dare", "", true).tags, ["dart", "voicebox-dare"]);
    assert.deepEqual(conn.ntfyLevel("dare", "", false).tags, ["dart"]);
});
await test("v97: your status line goes to its own phone topic when it changes, and not otherwise", async () => {
    const widget = { addonNtfy: true, addonNtfyTopic: "secret-topic-1234", addonNtfyStatus: true, addonNtfyStatusTopic: "status-topic-5678" };
    const bodies = () => addonCalls.filter(c => c.id === "ntfy").map(c => JSON.parse(c.req.body));
    await addonRoom(widget);
    state.setState(types.emptyState());
    const start = Date.now();
    addonRt.tickAddons(start);
    await later(30);
    assert.deepEqual(bodies().map(b => [b.topic, b.priority, b.title]), [["status-topic-5678", 1, "Status"]]);
    assert.equal(bodies()[0].message, "not gagged");
    addonRt.tickAddons(start + 2 * types.MINUTE);
    await later(30);
    assert.equal(bodies().length, 1, "nothing changed, nothing sent");
    state.setState({ ...types.emptyState(), soft: gagged().soft });
    addonRt.tickAddons(start + 4 * types.MINUTE);
    await later(30);
    assert.equal(bodies().length, 2);
    state.setState(types.emptyState());
    Object.assign(globalThis.store, { ...ADDON_OFF, addonNtfyStatus: false, addonNtfyStatusTopic: "" });
});

// ---- V9.9: round 18 picks ----
{
const me = { kind: "self" };
const collaredFor = days => ({
    ...types.emptyState(), petType: "fox", collar: "7", collarUntil: NOW + 200 * types.DAY, collarStart: NOW - days * types.DAY,
    collarDays: { 7: { ms: days * types.DAY, since: NOW - days * types.DAY, at: NOW } }
});
await test("v98: deer and raccoon are pet types with speech, ears and tails", () => {
    for (const kind of ["deer", "raccoon"]) {
        const set = run(types.emptyState(), `!pettype ${kind}`, boss);
        assert.equal(set.state.petType, kind, set.reply);
        assert.ok(types.SPEECH_PACKS.includes(kind));
        const art = petType => collarArt.collarImage({ ...types.emptyState(), petType, accessories: ["ears", "tail"] });
        assert.notEqual(art(kind), art("kitten"), kind);
    }
});
await test("v98: collar days move a pet through stages, and each anniversary is said once", () => {
    assert.deepEqual([0, 7, 30, 100].map(extras.growthStage), ["New", "Settled", "Trusted", "Devoted"]);
    const young = collaredFor(2);
    assert.equal(extras.tickAnniversary(young, NOW).state, young);
    const week = extras.tickAnniversary(collaredFor(8), NOW);
    assert.match(week.said, /7 days/);
    assert.equal(extras.tickAnniversary(week.state, NOW).said, undefined);
    const month = extras.tickAnniversary({ ...week.state, collarDays: collaredFor(31).collarDays }, NOW);
    assert.match(month.said, /30 days/);
    assert.ok(help.profileSummary(month.state, NOW).includes("## 🎉 Anniversary"));
    assert.match(run(week.state, "!passport", boss).reply, /Stage: Settled/);
    assert.notEqual(collarArt.collarImage(collaredFor(2), { initial: "A" }), collarArt.collarImage(collaredFor(40), { initial: "A" }));
});
await test("v98: a keyholder decorates your pet bed from a fixed list", () => {
    let s = run(types.emptyState(), "!bed plushie", boss).state;
    s = run(run(s, "!bed plushie", boss).state, "!bed blanket", boss).state;
    assert.deepEqual(s.bed, ["plushie", "blanket"]);
    assert.ok(help.profileSummary(s, NOW).includes("## 🛏️ Pet bed"));
    assert.equal(run(s, "!bed bone", me).refused, true);
    assert.equal(commands.parseCommand("!bed my own words").ok, false);
    assert.equal(run(s, "!bed off", boss).state.bed, undefined);
});
await test("v98: double or nothing is offered by a keyholder and taken once", () => {
    const base = locked({ durationMs: 60 * types.MINUTE });
    const tasked = { ...base, lock: { ...base.lock, task: { text: "secretword", rewardMs: 10 * types.MINUTE, by: "7", done: false } } };
    assert.equal(run(tasked, "!double", me).refused, true, "not offered yet");
    const offered = run(tasked, "!double", boss);
    assert.equal(offered.state.lock.task.double, "offered", offered.reply);
    const won = run(offered.state, "!double", me, { rng: () => 0.1 });
    assert.equal(won.state.lock.task.rewardMs, 20 * types.MINUTE, won.reply);
    assert.equal(run(offered.state, "!double", me, { rng: () => 0.9 }).state.lock.task.rewardMs, 0);
    assert.equal(run(won.state, "!double", me).refused, true);
    assert.equal(run(won.state, "!double", boss).refused, true, "once a task");
    assert.ok(queue.needsSecond("removetime", "double"));
});
await test("v98: !dash gives a keyholder one card with numbered actions", () => {
    const base = locked({ durationMs: 60 * types.MINUTE });
    const card = run({ ...base, lock: { ...base.lock, task: { text: "secretword", rewardMs: 1000, by: "7", done: true } } }, "!dash", boss).reply;
    for (const part of ["**Dashboard**", "Task waiting for approval", "!menu 2", "1. "]) assert.ok(card.includes(part), part + "\n" + card);
    assert.ok(!card.includes("secretword"));
    assert.equal(run(base, "!dash", me).refused, true);
});
await test("v98: a captured hero has three tries to escape, and only the capture's pieces come off", () => {
    const caught = run(run(types.emptyState(), "!deprive 10m", boss).state, "!capture 20m", boss);
    assert.match(caught.reply, /Captured/);
    const worn = s => events.effectiveRestraints(s, NOW);
    assert.ok(worn(caught.state).cuffs && worn(caught.state).stayput);
    const missed = run(caught.state, "!escape", me, { rng: () => 0.9 });
    assert.equal(missed.state.capture.tries, 2, missed.reply);
    const free = run(missed.state, "!escape", me, { rng: () => 0.1 });
    assert.equal(free.state.capture, undefined, free.reply);
    assert.ok(!worn(free.state).cuffs && !worn(free.state).stayput && worn(free.state).blindfold);
    let s = caught.state;
    for (let i = 0; i < 3; i++) s = run(s, "!escape", me, { rng: () => 0.9 }).state;
    assert.equal(run(s, "!escape", me, { rng: () => 0.1 }).refused, true);
    assert.equal(run(types.emptyState(), "!capture 1000h", boss).state.capture.until, NOW + types.HARD_MAX_MS);
    assert.ok(!worn(run(caught.state, "!capture off", boss).state).cuffs);
    assert.ok(!worn(companion.tidyCompanions(caught.state, [], NOW + 1000)).cuffs);
    assert.ok(queue.needsSecond("restrain", "capture"));
});
await test("v98: each keyholder can have their own push icon", () => {
    const list = "123456789012345678=crown, 9=fox_face; 5=<bad>";
    assert.equal(extras.holderTag(list, "9"), "fox_face");
    assert.equal(extras.holderTag(list, "123456789012345678"), "crown");
    assert.equal(extras.holderTag(list, "5"), undefined);
    assert.equal(extras.holderTag("", "9"), undefined);
});
await test("v98: the scrapbook keeps counts and days, with names made harmless", () => {
    const page = extras.scrapbookPage({ ...collaredFor(40), stickers: [{ icon: "⭐", at: NOW }] }, NOW, "<A>", { 7: "Boss <b>" });
    assert.ok(page.startsWith("<!doctype html>"));
    assert.ok(page.includes("40 days") && page.includes("⭐") && page.includes("&#60;A&#62;"));
    assert.ok(!page.includes("Boss <b>"));
});
await test("v98: the padlock, bubbles and taskbar follow your timer, and hide with it", () => {
    const lock = locked({ durationMs: 60 * types.MINUTE }).lock;
    const half = { ...lock, startedAt: NOW - 30 * types.MINUTE, remainingMs: 30 * types.MINUTE };
    assert.equal(extras.timeLeftShare(half, NOW), 0.5);
    assert.equal(extras.timeLeftShare({ ...half, hiddenTimer: true }, NOW), -1);
    assert.equal(extras.timeLeftShare(undefined, NOW), -1);
    assert.match(extras.padlockCss(half, NOW), /data:image\/svg\+xml/);
    assert.equal(extras.padlockCss(undefined, NOW), "");
    assert.match(extras.bubbleCss(true), /data-is-self="true"/);
    assert.equal(extras.bubbleCss(false), "");
});
await test("v98: the taskbar bar takes a share from 0 to 1 and comes off for anything else", () => {
    const drawn = [];
    const sender = { window: { setProgressBar: share => drawn.push(share) } };
    for (const share of [0.5, -1, 7, "1"]) nativeSide.setTaskbar({ sender }, share);
    assert.deepEqual(drawn, [0.5, -1, -1, -1]);
});
}

// ---- two collar owners ----
{
const A = holder({ restrain: true, punish: true });
const B = { ...A, id: "8" };
const C = { ...A, id: "9" };
const paired = { config: { ...cmdConfig, collarPair: "7, 8", holders: ["7", "8", "9"], collarMaxMs: 30 * types.DAY } };
const on = (actor = A, extra = paired) => run(types.emptyState(), "!collar 2d", actor, extra);
await test("v99: a collar from one of your pair makes both its owners, until it comes off", () => {
    for (const [first, second] of [[A, B], [B, A]]) {
        const state = on(first).state;
        assert.deepEqual([state.collar, state.collarCo], [first.id, second.id]);
        assert.ok(help.collarSummary(state).startsWith(`**Collar** held by <@${first.id}> and <@${second.id}> (`));
        assert.equal(run(state, "!collar tight 2", second, paired).state.collarTight, 2, "the other has the holder's rights");
        const off = run(state, "!collar off", second, paired).state;
        assert.deepEqual([off.collar, off.collarCo], [undefined, undefined]);
        assert.ok(run(state, "!collar off", C, paired).refused);
    }
});
await test("v99: outside your pair, or without it, a collar has one owner", () => {
    assert.equal(on(C).state.collarCo, undefined);
    assert.equal(on(A, { config: { ...paired.config, collarPair: "" } }).state.collarCo, undefined);
    assert.equal(on(A, { config: { ...paired.config, holders: ["7"] } }).state.collarCo, undefined, "not a keyholder any more");
    assert.equal(on(A, { config: { ...paired.config, collarPair: "7 8 9" } }).state.collarCo, undefined, "a pair is two");
});
await test("v99: both owners are read, counted, and let through while you present yourself", () => {
    const state = on().state;
    for (const me of ["7", "8"]) assert.notEqual(help.readCollar(help.collarSummary(state), me), "off", me);
    assert.equal(help.readCollar(help.collarSummary(state), "9"), "off");
    const worn = lock.countCollar(state, NOW + types.DAY);
    assert.deepEqual([worn.collarDays[7].ms, worn.collarDays[8].ms], [types.DAY, types.DAY]);
    assert.ok(events.holdsCollar(state, "8") && !events.holdsCollar(state, "9") && !events.holdsCollar(types.emptyState(), undefined));
});
await test("v99: a vow collar keeps both owners once typed", () => {
    const offered = run({ ...types.emptyState(), vows: { 7: "i am yours" } }, "!collar 2d", A, paired).state;
    assert.equal(actions.closeCollar(offered, NOW, 30 * types.DAY).collarCo, "8");
});
}

// ---- a second owner named mid-collar ----
{
const A = holder({ restrain: true });
const B = { ...A, id: "8" };
const cfg = { config: { ...cmdConfig, holders: ["7", "8", "9"], collarMaxMs: 30 * types.DAY } };
const worn = () => run(types.emptyState(), "!collar steel 2d", A, cfg).state;
await test("coowner: only whoever put the collar on names a second owner, and may take them off again", () => {
    const state = worn();
    const shared = run(state, "!coowner <@8>", A, cfg);
    assert.equal(shared.state.collarCo, "8", shared.reply);
    assert.equal(shared.state.collarDays[8].at, NOW, "their days count from now");
    assert.ok(run(state, "!coowner <@8>", B, cfg).refused);
    assert.ok(run(shared.state, "!coowner off", B, cfg).refused);
    assert.ok(run(state, "!coowner <@8>", { kind: "self" }, cfg).refused);
    assert.ok(run(types.emptyState(), "!coowner <@8>", A, cfg).refused, "no collar");
    for (const who of ["<@7>", "<@5>"]) assert.ok(run(state, `!coowner ${who}`, A, cfg).refused, who);
    assert.equal(run(shared.state, "!coowner <@9>", A, cfg).state.collarCo2, "9", "a second slot");
    assert.equal(run(shared.state, "!coowner off", A, cfg).state.collarCo, undefined);
    assert.ok(queue.needsSecond("collar", "coowner"));
});
await test("coowner: the wearer's mention comes first when there are two", () => {
    const parsed = line => commands.parseCommand(line);
    assert.deepEqual([parsed("!coowner <@8>").command.target, parsed("!coowner <@8>").command.coOwner], [undefined, "8"]);
    assert.deepEqual([parsed("!coowner <@1> <@8>").command.target, parsed("!coowner <@1> <@8>").command.coOwner], ["1", "8"]);
    assert.equal(parsed("!coowner <@1> off").command.target, "1");
    assert.equal(parsed("!coowner").ok, false);
    assert.equal(parsed("!coowner some words").ok, false);
});
}

// ---- V9.9: round 19 ----
{
const ALL = Object.fromEntries(types.PERMISSION_NAMES.map(name => [name, true]));
const A = holder(ALL);
const B = { ...A, id: "8" };
const cfg = { config: { ...cmdConfig, holders: ["7", "8"], collarMaxMs: 30 * types.DAY } };
const paired = () => run(run(locked(), "!collar steel 2d", A, cfg).state, "!coowner <@8>", A, cfg).state;
const seq = values => { let i = 0; return () => values[i++ % values.length]; };
const SUN = NOW + ((7 - new Date(NOW).getDay()) % 7) * types.DAY;
await test("v10: the version and the whatsnew card", () => {
    assert.equal(types.VERSION, "10.7");
    const card = run(types.emptyState(), "!whatsnew").reply;
    assert.match(card, /V10\.7/);
    for (const word of ["safeword", "!fx", "!dial", "!cursed", "!help now", "lightMode", "web remote"]) assert.ok(card.includes(word), word);
    const all = run(types.emptyState(), "!whatsnew all").reply;
    for (const word of ["V10.6", "!plan", "!strikecard", "V10.5", "chip", "Usage tab", "Telegram", "V10.3.1", "group chat", "Gag of the day", "Wearing in", "Setup codes", "problem report"]) assert.ok(all.includes(word), word);
    assert.ok(all.includes("V10.2") && all.includes("UPDATING.md") && all.includes("V10.1") && all.includes("!whisper") && all.includes("V10.0") && all.includes("!scene") && all.includes("V9.9") && all.includes("V7") && all.length > card.length);
    assert.ok(fmt.splitCard(all).every(part => part.length <= 1900));
});
await test("owners: the card, labels, week and log", () => {
    assert.ok(run(types.emptyState(), "!owners", A).refused, "no collar");
    let s = paired();
    assert.match(run(s, "!owners", A).reply, /<@7>[^]*<@8>/);
    s = run(s, "!ownerrole strict", A, cfg).state;
    s = run(s, "!ownerrole soft", B, cfg).state;
    assert.match(run(s, "!owners").reply, /\(strict\)[^]*\(soft\)/);
    assert.ok(run(s, "!ownerrole soft", { ...A, id: "9" }).refused);
    assert.ok(run(s, "!ownerrole strict").refused, "the wearer does not label owners");
    assert.match(run(s, "!owners log", A).reply, /named <@8>/);
    s = run(s, "!removetime 10m", A, cfg).state;
    s = run(s, "!conduct 1: whisper", A, cfg).state;
    s = run(s, "!strike", A, cfg).state;
    s = run(s, "!good", A, cfg).state;
    assert.match(run(s, "!owners week", A).reply, /<@7>: .0m, −10m, 1 good, 1 strikes/);
});
await test("a task of two owners needs both: one yes pays half", () => {
    const withTask = () => run(run(paired(), "!task 20m write lines", A, cfg).state, "!done").state;
    const left = s => s.lock.remainingMs;
    const base = left(withTask());
    let s = run(withTask(), "!approve", A, cfg);
    assert.match(s.reply, /waits for <@8>/);
    assert.equal(left(s.state), base);
    const both = run(s.state, "!approve", B, cfg);
    assert.equal(left(both.state), base - 20 * types.MINUTE, both.reply);
    const split = run(run(withTask(), "!approve", A, cfg).state, "!reject", B, cfg);
    assert.equal(left(split.state), base - 10 * types.MINUTE, split.reply);
    const no = run(run(withTask(), "!reject", A, cfg).state, "!reject", B, cfg);
    assert.equal(left(no.state), base);
    assert.equal(no.state.lock.task.done, false);
    // a task under one owner is closed by that owner alone
    const single = run(run(locked(), "!task 20m write", A).state, "!done").state;
    assert.equal(left(run(single, "!approve", A).state), left(single) - 20 * types.MINUTE);
});
await test("a second co-owner slot: a third owner with the same perks, and no more than two slots", () => {
    const C = { ...A, id: "9" };
    const cfg4 = { config: { ...cfg.config, holders: ["7", "8", "9", "10"] } };
    const three = run(paired(), "!coowner <@9>", A, cfg4);
    assert.equal(three.state.collarCo2, "9", three.reply);
    assert.equal(three.state.collarCo, "8");
    assert.equal(three.state.collarDays[9].at, NOW, "their days count from now");
    assert.match(run(three.state, "!coowner <@10>", A, cfg4).reply, /Both co-owner slots/);
    assert.match(run(three.state, "!coowner <@9>", A, cfg4).reply, /already/);
    assert.ok(run(three.state, "!coowner <@10>", B, cfg4).refused, "only whoever put it on");
    for (const id of ["7", "8", "9"]) assert.match(run(three.state, "!owners", { ...A, id }, cfg4).reply, /<@7>[^]*<@8>[^]*<@9>/, id);
    // a task of three: all yes pays it, some yes pays half, none reopens it
    const withTask = () => run(run(three.state, "!task 20m write lines", A, cfg4).state, "!done").state;
    const left = st => st.lock.remainingMs;
    const base = left(withTask());
    let st = run(withTask(), "!approve", A, cfg4);
    assert.match(st.reply, /waits for <@8>/);
    st = run(st.state, "!approve", B, cfg4);
    assert.match(st.reply, /waits for <@9>/);
    assert.equal(left(run(st.state, "!approve", C, cfg4).state), base - 20 * types.MINUTE);
    assert.equal(left(run(st.state, "!reject", C, cfg4).state), base - 10 * types.MINUTE, "a split verdict");
    const none = run(run(run(withTask(), "!reject", A, cfg4).state, "!reject", B, cfg4).state, "!reject", C, cfg4);
    assert.equal(none.state.lock.task.done, false);
    // off takes the latest one first, then the other
    const off1 = run(three.state, "!coowner off", A, cfg4).state;
    assert.deepEqual([off1.collarCo, off1.collarCo2], ["8", undefined]);
    assert.equal(run(off1, "!coowner off", A, cfg4).state.collarCo, undefined);
    // when the collar comes off, so do both
    assert.deepEqual([types.noCollar().collarCo, types.noCollar().collarCo2], [undefined, undefined]);
});
await test("the joint anniversary comes once, at thirty days for both", () => {
    let s = paired();
    assert.equal(life.jointAnniversary(s, NOW), null);
    const old = { ...s, collarDays: { 7: { ms: 0, since: NOW - 31 * types.DAY, at: NOW }, 8: { ms: 0, since: NOW - 31 * types.DAY, at: NOW } } };
    const said = life.jointAnniversary(old, NOW);
    assert.match(said.text, /<@7>.*<@8>/);
    assert.equal(life.jointAnniversary(said.state, NOW), null);
});
await test("pin, snooze and howareyou", () => {
    const pinned = run(locked(), "!pin be good today", A);
    assert.ok(!pinned.reply.includes("be good"), "never echoed");
    assert.ok(run(pinned.state, "!status").reply.includes("📌 be good today"));
    assert.ok(!run(run(pinned.state, "!pin off", A).state, "!status").reply.includes("📌"));
    assert.ok(run(locked(), "!pin hi", holder({})).refused, "needs rules");
    assert.ok(run(locked(), "!pin hi").refused, "not for yourself");
    const queued = run(locked(), "!at 23:00 !gag ball 10m", A, cfg);
    const at = queued.state.queued[0].at;
    const snoozed = run(queued.state, "!snooze 15m", A, cfg);
    assert.equal(snoozed.state.queued[0].at, at + 15 * types.MINUTE, snoozed.reply);
    assert.ok(run(locked(), "!snooze 15m", A).refused, "nothing waiting");
    assert.match(run(locked(), "!howareyou", A).reply, /!mood/);
});
await test("remind: on your own screen, and due ones are handed over once", () => {
    const set = run(types.emptyState(), "!remind 1h stretch your legs");
    assert.equal(set.state.life.reminders[0].text, "stretch your legs");
    assert.deepEqual(life.dueReminders(set.state, NOW).due, []);
    const due = life.dueReminders(set.state, NOW + 2 * types.HOUR);
    assert.deepEqual(due.due, ["stretch your legs"]);
    assert.equal(life.dueReminders(due.state, NOW + 3 * types.HOUR).due.length, 0);
    assert.ok(run(types.emptyState(), "!remind soon").refused);
    assert.ok(run(types.emptyState(), "!remind 1h", A).refused, "wearer only");
    assert.equal(commands.parseCommand("!remind 1h see https://x.io").ok, false);
});
await test("flip, diceduel and rps move the timer within the stakes", () => {
    const start = locked().lock.remainingMs;
    assert.equal(run(locked(), "!flip 10m", A, { rng: () => 0.1 }).state.lock.remainingMs, start - 10 * types.MINUTE);
    assert.equal(run(locked(), "!flip 10m", A, { rng: () => 0.9 }).state.lock.remainingMs, start + 10 * types.MINUTE);
    assert.ok(run(types.emptyState(), "!flip 10m", A).refused, "needs a timed lock");
    assert.ok(run(locked(), "!flip 10m", holder({ adjust: false })).refused, "needs adjust");
    assert.equal(run(locked(), "!diceduel 10m", A, { rng: seq([0.9, 0.1]) }).state.lock.remainingMs, start + 10 * types.MINUTE);
    assert.equal(run(locked(), "!diceduel 10m", A, { rng: seq([0.1, 0.9]) }).state.lock.remainingMs, start - 10 * types.MINUTE);
    assert.match(run(locked(), "!diceduel 10m", A, { rng: seq([0.5, 0.5]) }).reply, /tie/);
    const offered = run(locked(), "!rps 10m", A);
    assert.ok(offered.state.life.rps);
    assert.ok(run(offered.state, "!rps 5m", A).refused, "one game at a time");
    assert.equal(run(offered.state, "!rps rock", undefined, { rng: () => 0.9 }).state.lock.remainingMs, start - 10 * types.MINUTE, "rock beats scissors");
    assert.equal(run(offered.state, "!rps rock", undefined, { rng: () => 0.4 }).state.lock.remainingMs, start + 10 * types.MINUTE, "paper beats rock");
    assert.match(run(offered.state, "!rps rock", undefined, { rng: () => 0.1 }).reply, /tie/);
    assert.equal(run(offered.state, "!rps rock", undefined, { rng: () => 0.1 }).state.life.rps, undefined);
    assert.ok(run(locked(), "!rps rock").refused, "no game");
});
await test("praise jar opens on Sundays, treats once a day", () => {
    let s = { ...types.emptyState(), lock: lock.createLock(request(), SUN, "L1").value };
    for (let i = 0; i < 3; i++) s = run(s, "!praisejar", A).state;
    assert.equal(s.life.praise, 3);
    assert.ok(run(s, "!praisejar open", A, { now: SUN + types.DAY }).refused, "not Sunday");
    const opened = run(s, "!praisejar open", A, { now: SUN });
    assert.equal(opened.state.lock.remainingMs, s.lock.remainingMs - 6 * types.MINUTE, opened.reply);
    assert.equal(opened.state.life.praise, 0);
    const jar = run(s, "!treats 2", A).state;
    assert.equal(jar.life.treats, 2);
    const ate = run(jar, "!treat");
    assert.equal(ate.state.life.treats, 1);
    assert.equal(ate.state.lock.remainingMs, jar.lock.remainingMs - 2 * types.MINUTE);
    assert.ok(run(ate.state, "!treat").refused, "once a day");
    assert.equal(run(ate.state, "!treat", undefined, { now: NOW + types.DAY }).refused, undefined);
    assert.ok(run(types.emptyState(), "!treat").refused, "empty jar");
});
await test("shop and coins", () => {
    let s = { ...types.emptyState(), stickers: [1, 2, 3].map(n => ({ day: `2026-12-0${n}`, icon: "⭐" })) };
    assert.match(run(s, "!shop").reply, /3 coins/);
    s = run(s, "!buy bone").state;
    assert.deepEqual(s.bed, ["bone"]);
    assert.ok(run(s, "!buy yarn").refused, "no coins left");
    assert.ok(run(s, "!buy unicorn").refused);
    assert.ok(run(s, "!buy bone").refused, "owned");
    assert.ok(run(types.emptyState(), "!shop", A).refused, "wearer only");
});
await test("walk streaks, diary, quests and the quiz", () => {
    let s = run(types.emptyState(), "!walk").state;
    assert.equal(s.life.walk.streak, 1);
    assert.match(run(s, "!walk").reply, /already walked/);
    s = run(s, "!walk", undefined, { now: NOW + types.DAY }).state;
    assert.equal(s.life.walk.streak, 2);
    s = run(s, "!walk", undefined, { now: NOW + 5 * types.DAY }).state;
    assert.deepEqual([s.life.walk.streak, s.life.walk.best], [1, 2]);
    const wrote = run(types.emptyState(), "!diary a quiet day");
    assert.ok(!wrote.reply.includes("quiet day"));
    assert.ok(run(wrote.state, "!diary again").refused, "one a day");
    assert.match(run(wrote.state, "!diary").private, /a quiet day/);
    let q = types.emptyState();
    assert.equal(life.questsDone, undefined);
    for (const n of [1, 2, 3]) q = run(q, `!quests ${n}`).state;
    assert.equal(q.life.bonus, 1);
    assert.ok(run(q, "!quests 1").refused);
    assert.equal(life.questsFor("2026-12-06").length, 3);
    const day = life.dayOf(NOW);
    const ask = run(locked(), "!quiz");
    assert.ok(ask.private.endsWith("?"));
    const answer = { 0: "mars" };
    const found = ["mars", "eight", "honey", "green", "cat", "ice", "seven", "pacific", "penguin", "butterfly", "cold", "sun"]
        .find(word => run(locked(), `!quiz ${word}`).state.life?.quizDone);
    assert.ok(found, day);
    const right = run(locked(), `!quiz ${found}`);
    assert.equal(right.state.lock.remainingMs, locked().lock.remainingMs - 2 * types.MINUTE);
    assert.ok(run(right.state, `!quiz ${found}`).refused, "once a day");
    assert.equal(run(locked(), "!quiz wrong").refused, true);
    void answer;
});
await test("toy box, licence, level, kind, badges, season and the pet show", () => {
    let s = run(locked(), "!toybox ball", A).state;
    s = run(s, "!toybox rope", A).state;
    assert.ok(run(s, "!toybox ball", A).refused, "already in");
    assert.ok(run(s, "!toybox sword", A).refused, "fixed list");
    assert.deepEqual(s.life.toys, ["ball", "rope"]);
    const lic = run(s, "!licence renew", A, { rng: () => 0.5 });
    assert.match(run(lic.state, "!licence").reply, /#\d{4}[^]*Valid/);
    assert.match(run(s, "!licence").reply, /No pet licence/);
    assert.match(run(types.emptyState(), "!level").reply, /Newcomer/);
    assert.match(run({ ...types.emptyState(), log: { ...types.emptyState().log, gaggedMs: 30 * types.HOUR } }, "!level").reply, /Regular/);
    assert.match(run(types.emptyState(), "!kind").reply, /💛/);
    assert.ok(run(types.emptyState(), "!kind", A).refused);
    assert.equal(life.badgesOf(types.emptyState(), NOW).length >= 40, true);
    assert.match(run(s, "!badges").reply, /Toys in the box 1/);
    assert.match(run(types.emptyState(), "!season").reply, /season/);
    assert.match(run(s, "!petshow").reply, /Pet show/);
});
await test("the games a keyholder starts follow the add cooldown", () => {
    const first = run(locked(), "!flip 10m", A, { rng: () => 0.9 });
    assert.equal(first.refused, undefined);
    const again = run(first.state, "!flip 10m", A, { rng: () => 0.9 });
    assert.ok(again.refused, again.reply);
});
await test("party, once a day, and themes with their daily tasks", () => {
    const party = run(locked(), "!party", A);
    assert.equal(party.state.life.treats, 1);
    assert.ok(run(party.state, "!party", A).refused, "once a day");
    assert.ok(run(locked(), "!party", holder({ rename: false })).refused);
    assert.ok(run(locked(), "!party").refused, "not for yourself");
    assert.match(run(types.emptyState(), "!theme").reply, /maid/);
    let s = run(types.emptyState(), "!theme maid").state;
    assert.equal(s.life.theme, "maid");
    assert.match(run(s, "!theme").reply, /Maid cafe[^]*1\./);
    for (const n of [1, 2, 3]) s = run(s, `!theme done ${n}`).state;
    assert.equal(s.life.bonus, 1);
    assert.ok(run(s, "!theme done 1").refused);
    assert.ok(run(s, "!theme done 7").refused);
    assert.equal(run(s, "!theme off").state.life.theme, undefined);
    for (const name of ["detective", "space", "keep", "garden", "catcafe", "coven", "ninja", "cabin"])
        assert.equal(run(types.emptyState(), `!theme ${name}`).state.life.theme, name, name);
    assert.ok(run(types.emptyState(), "!theme maid", A).refused, "yours to pick");
});
await test("memory: eight cards for time", () => {
    const start = locked().lock.remainingMs;
    const offered = run(locked(), "!memory 10m", A, { rng: () => 0.3 });
    const board = offered.state.life.memory.board;
    assert.equal(board.length, 8);
    assert.ok(run(offered.state, "!memory 5m", A).refused, "one game");
    assert.ok(run(locked(), "!memory 3").refused, "no game");
    // a pair at a time
    const pairs = [...new Set(board)].map(icon => board.flatMap((c, i) => c === icon ? [i + 1] : []));
    let s = offered.state;
    let last;
    for (const [a, b] of pairs) {
        s = run(s, `!memory ${a}`).state;
        last = run(s, `!memory ${b}`);
        s = last.state;
    }
    assert.equal(s.lock.remainingMs, start - 10 * types.MINUTE, last.reply);
    assert.equal(s.life.memory, undefined);
    // six wrong guesses lose it
    let lost = offered.state;
    const [one] = pairs[0];
    const [two] = pairs[1];
    let result;
    for (let i = 0; i < 6; i++) {
        lost = run(lost, `!memory ${one}`).state;
        result = run(lost, `!memory ${two}`);
        lost = result.state;
    }
    assert.equal(lost.lock.remainingMs, start + 10 * types.MINUTE, result.reply);
    assert.ok(run(offered.state, "!memory 9").refused);
    assert.equal(run(offered.state, "!memory off", A).state.life.memory, undefined);
});
await test("a game belongs to the lock it was set up on", () => {
    const rps = run(locked(), "!rps 10m", A).state;
    const other = { ...rps, lock: { ...rps.lock, id: "L2" } };
    const played = run(other, "!rps rock", undefined, { rng: () => 0.9 });
    assert.ok(played.refused);
    assert.equal(played.state.life.rps, undefined);
    assert.equal(played.state.lock.remainingMs, other.lock.remainingMs);
    const memory = run(locked(), "!memory 10m", A).state;
    const moved = run({ ...memory, lock: { ...memory.lock, id: "L2" } }, "!memory 1");
    assert.ok(moved.refused && moved.state.life.memory === undefined);
});
await test("addons: OpenShock only vibrates or sounds inside your own limits, and the shock stays off until you switch it on", async () => {
    const TOK = "tok_abcdefghijklmnop1234", ID = "123e4567-e89b-12d3-a456-426614174000";
    const os = { addonOpenShock: true, addonOpenShockToken: TOK, addonOpenShockShocker: ID, addonOpenShockIntensity: 15, addonOpenShockSeconds: 2, addonOpenShockCooldown: 30, addonOpenShockShock: false, addonIntents: "openshock.vibrate, openshock.shock" };
    await addonRoom(os, { toys: true, adjust: false });
    // the shock is allowed in the list but not switched on: nothing goes out
    incoming("!addon openshock shock", "7");
    await later(60);
    assert.equal(addonCalls.filter(c => c.id === "openshock").length, 0, "shock off means no call");
    await freshReplies();
    incoming("!addon openshock vibrate", "7");
    await later(60);
    assert.equal(said().at(-1), "✅ Asked.");
    const made = addonCalls.filter(c => c.id === "openshock");
    assert.equal(made.length, 1);
    assert.deepEqual(JSON.parse(made[0].req.body).shocks[0], { id: ID, type: "Vibrate", intensity: 15, duration: 2000, exclusive: true }, "your strength and time, not theirs");
    assert.equal(made[0].req.headers["Open-Shock-Token"], TOK);
    // it rests between two actions
    incoming("!addon openshock vibrate", "7");
    await later(60);
    assert.equal(addonCalls.filter(c => c.id === "openshock").length, 1, "the rest holds the second one back");
    // not allowed in the list, or without the Toys permission
    await addonRoom({ ...os, addonIntents: "toy" }, { toys: true });
    incoming("!addon openshock vibrate", "7");
    await later(60);
    assert.match(said().at(-1), /haven't allowed that/);
    await addonRoom(os, { toys: false, adjust: true });
    incoming("!addon openshock vibrate", "7");
    await later(60);
    assert.match(said().at(-1), /permission|allowed|toys/i);
    assert.equal(addonCalls.filter(c => c.id === "openshock").length, 0);
    // the plan: strength and time follow your limits, the service's own bounds hold, the shock needs its own switch
    const own = { intensity: 15, seconds: 2, allowShock: false };
    assert.deepEqual(conn.openshockPlan("vibrate", own), { type: "vibrate", intensity: 15, durationMs: 2000 });
    assert.equal(typeof conn.openshockPlan("shock", own), "string");
    assert.equal(conn.openshockPlan("shock", { ...own, allowShock: true }).type, "shock");
    assert.equal(conn.openshockPlan("sound", { intensity: 500, seconds: 600, allowShock: false }).durationMs, 30000);
    assert.equal(conn.openshockPlan("sound", { intensity: 500, seconds: 600, allowShock: false }).intensity, 100);
    assert.equal(conn.openshockPlan("sound", { intensity: 5, seconds: 0.01, allowShock: false }).durationMs, 300);
    assert.equal(typeof conn.openshockPlan("vibrate", { intensity: 0, seconds: 1, allowShock: false }), "string", "no strength set, nothing goes");
    // the request is exact
    const plan = { type: "vibrate", intensity: 15, durationMs: 2000 };
    assert.ok(conn.openshockControlRequest(TOK, ID, plan));
    for (const bad of [["x", ID, plan], [TOK, "not-a-uuid", plan], [TOK, ID, { ...plan, intensity: 0 }], [TOK, ID, { ...plan, intensity: 101 }], [TOK, ID, { ...plan, durationMs: 31000 }], [TOK, ID, { ...plan, type: "other" }]]) assert.equal(conn.openshockControlRequest(...bad), null, JSON.stringify(bad));
    // only its own host and two paths
    const url = path => addonCore.allowedUrl("openshock", `https://api.openshock.app${path}`);
    assert.ok(url("/2/shockers/control") && url("/1/users/self"));
    for (const off of ["/", "/2/shockers/control/x", "/1/shockers/own"]) assert.equal(url(off), null, off);
    assert.equal(addonCore.allowedUrl("openshock", "http://api.openshock.app/2/shockers/control"), null);
    assert.equal(addonCore.allowedUrl("openshock", "https://api.openshock.app.evil.com/2/shockers/control"), null);
    assert.equal(addonCore.allowedUrl("openshock", "https://api.openshock.app:8443/2/shockers/control"), null);
    // the token never reaches the call log, and forgetting takes it away
    assert.ok(!addonRt.recentCalls().join().includes(TOK));
    addonRt.forgetAddon("openshock");
    assert.equal(globalThis.store.addonOpenShockToken, "");
    assert.equal(globalThis.store.addonOpenShock, false);
});
await test("conduct ladder: a rung can add days to the collar, only for its holder, and a strike needs no gag", () => {
    const DAYMS = types.DAY;
    const set = run(V8_COLLAR(), "!conduct 1: whisper; 2: days2; 3: hood, days1", caller);
    assert.ok(!set.refused, set.reply);
    const s1 = run(set.state, "!strike", caller);
    assert.match(s1.reply, /^Strike 1\./);
    assert.ok(!s1.state.lock, "no gag, no lock, and the strike still counts");
    assert.equal(s1.state.collarUntil, NOW + HOUR);
    const s2 = run(s1.state, "!strike", caller);
    assert.equal(s2.state.collarUntil, NOW + HOUR + 2 * DAYMS);
    assert.match(s2.reply, /collar gained 2d/i);
    const s3 = run(s2.state, "!strike", caller);
    assert.equal(s3.state.collarUntil, NOW + HOUR + 3 * DAYMS);
    // past the top rung the top one comes again
    assert.equal(run(s3.state, "!strike", caller).state.collarUntil, NOW + HOUR + 4 * DAYMS);
    // not the collar's holder: the strike counts, the days don't move
    const other = run(s1.state, "!strike", { ...caller, id: "9" });
    if (!other.refused) assert.equal(other.state.collarUntil, NOW + HOUR);
    // no collar on: nothing to add to
    const bare = run({ ...s1.state, collar: undefined, collarUntil: undefined }, "!strike", caller);
    assert.equal(bare.state.collarUntil, undefined);
    // days are for a holder's conduct ladder only
    assert.equal(commands.parseCommand("!conduct 1: days2").ok, true);
    assert.deepEqual(penalties.parseLadder("1: days2").errors, ["1: days2"], "the wearer's own ladders don't take days");
    assert.deepEqual(penalties.parseLadder("1: days2", true).errors, []);
    for (const bad of ["1: days", "1: days1000", "1: daysx"]) assert.equal(penalties.parseLadder(bad, true).errors.length, 1, bad);
});
await test("forbidden words hold with no gag on too, and a plain message is left alone", () => {
    const free = types.emptyState();
    const cfgWith = (action, list = ["secret"]) => ({ ...config, rules: { ...noRules, forbidden: list, forbiddenAction: action } });
    const blocked = out(free, "say secret now", {}, cfgWith("block"));
    assert.equal(blocked.action, "block");
    assert.equal(blocked.penalty, "forbidden");
    assert.equal(out(free, "say s3cr3t now", {}, cfgWith("block")).action, "block", "look-alikes too");
    const timed = out(free, "say secret now", {}, cfgWith("time"));
    assert.equal(timed.action, "gag");
    assert.equal(timed.forbidden, true);
    assert.equal(timed.tagOnly, true);
    assert.equal(timed.content, "say secret now", "nothing garbled: there is no gag");
    assert.equal(out(free, "secretly", {}, cfgWith("block")).action, "pass", "a word inside another isn't it");
    assert.equal(out(free, "say secret now", {}, cfgWith("block", [])).action, "pass", "no list, no rule");
    assert.equal(out(free, "!status", {}, cfgWith("block")).action, "pass", "commands go through");
    assert.equal(out(free, "say secret now", { isEdit: true, previousContent: "hi" }, cfgWith("block")).action, "block", "an edit can't sneak it in");
    assert.equal(out(free, "say secret now", { place: { ...here, channelId: "999" } }, { ...cfgWith("block"), excluded: ["999"] }).action, "pass", "an excluded place is left alone");
});
await test("round 20: !spank counts without a game, !uniform keeps their words private, !book is read by the wearer", () => {
    const H = holder({ punish: true, rules: true });
    const bare = holder({});
    const base = { ...types.emptyState(), collar: "7" };
    // a spank: a number or one, only for a holder, no words come back
    const one = run(base, "!spank", H);
    assert.match(one.reply, /^🖐️ 1 spank\.$/);
    const ten = run(one.state, "!spank 10", H);
    assert.match(ten.reply, /10 spanks/);
    assert.equal(ten.state.life.spanks, 11);
    assert.ok(run(base, "!spank", bare).refused, "needs the punish permission");
    assert.ok(run(base, "!spank").refused, "not for the wearer");
    assert.ok(!/naughty/.test(run(base, "!spank 2 naughty", H).reply), "their words aren't repeated");
    // the book: spanks write themselves in, a holder adds lines, only the wearer reads them
    const written = run(ten.state, "!book skipped the chores", H);
    assert.match(written.reply, /Written in their book/);
    assert.ok(!written.reply.includes("chores"));
    assert.match(run(written.state, "!book", H).reply, /3 entries/);
    const read = run(written.state, "!book");
    assert.match(read.private, /skipped the chores/);
    assert.match(read.private, /10 spanks/);
    assert.ok(run(written.state, "!book a line").refused, "the wearer doesn't write in it");
    assert.ok(run(base, "!book a line", bare).refused);
    assert.equal(run(base, "!book").private, "Your punishment book is empty.");
    let big = base;
    for (let i = 0; i < 50; i++) big = run(big, "!spank", H).state;
    assert.equal(big.life.book.length, life.BOOK_MAX, "the book keeps its last entries");
    // the uniform: a holder sets today's list, the wearer sees it and ticks it off, the last tick pays a coin once
    const set = run(base, "!uniform white apron, cat ears, bell", H);
    assert.match(set.reply, /3 items/);
    assert.ok(!/apron|ears|bell/.test(set.reply), "nothing they chose is repeated");
    assert.match(run(set.state, "!uniform", H).reply, /3 items, 0 ticked/);
    assert.equal(run(set.state, "!uniform").private, "1. [ ] white apron\n2. [ ] cat ears\n3. [ ] bell");
    let s = run(set.state, "!uniform tick 2");
    assert.match(s.reply, /Ticked 1 of 3/);
    assert.ok(!/ears/.test(s.reply));
    assert.match(run(s.state, "!uniform").private, /2\. \[x\] cat ears/);
    assert.ok(run(s.state, "!uniform tick 2").refused, "already ticked");
    for (const bad of ["!uniform tick 9", "!uniform tick x", "!uniform wear this"]) assert.ok(run(s.state, bad).refused, bad);
    const before = life.coins(s.state);
    s = run(run(s.state, "!uniform tick 1").state, "!uniform tick 3");
    assert.match(s.reply, /Uniform complete\. \+1 coin/);
    assert.equal(life.coins(s.state), before + 1);
    assert.ok(!/coin/.test(run(set.state, "!uniform tick 1").reply));
    assert.equal(run(s.state, "!uniform tick 3").refused, true);
    assert.equal(run(set.state, "!uniform off", H).state.life.uniform, undefined);
    assert.ok(run(base, "!uniform a, b", bare).refused, "needs the rules permission");
    assert.ok(run(base, `!uniform ${Array.from({ length: 9 }, (_, i) => `item${i}`).join(", ")}`, H).refused, "eight at most");
    // yesterday's list is gone
    const old = { ...set.state, life: { ...set.state.life, uniform: { ...set.state.life.uniform, day: "2020-01-01" } } };
    assert.equal(run(old, "!uniform").private, "There's no uniform set for today.");
    // the phone line: level, theme of the day, streak
    const walked = run(base, "!walk").state;
    assert.match(life.widgetLine(walked, NOW), /Newcomer · 🚶1/);
    assert.equal(life.widgetLine(base, NOW), "Newcomer");
    assert.equal(life.widgetLine(walked, NOW + 3 * types.DAY), "Newcomer", "a lapsed streak isn't shown");
});
await test("round 19 commands: in the help, parsing safely, and the owners' tallies", () => {
    const text = help.keyholderHelp(ALL, "life");
    for (const name of life.LIFE_NAMES.filter(n => !["buy", "treat", "shop", "walk", "diary", "quiz", "quests", "kind", "remind", "petshow", "level", "badges", "season", "owners", "ownerrole"].includes(n) && !scenes.SCENE_NAMES.includes(n)))
        assert.ok(text.includes(`!${name}`) || allOwnHelp().includes(`!${name}`), name);
    assert.ok(allOwnHelp().includes("!walk") && allOwnHelp().includes("!petshow"));
    assert.equal(commands.parseCommand("!pin see http://x.io").ok, false);
    assert.equal(commands.parseCommand("!diary !gag ball").ok, false);
    assert.ok(fmt.splitCard(text).every(part => part.length <= 1900));
});
}

await test("no errors were logged", () => assert.equal(globalThis.errors.length, 0, String(globalThis.errors[0])));
await test("V10 scenes: start, lines, closing card, rank, d20, aftercare", () => {
    const H = holder({ punish: true, rules: true });
    const bare = holder({});
    const base = { ...types.emptyState(), collar: "7" };
    assert.ok(run(base, "!scene office 20m", bare).refused, "needs the rules permission");
    assert.ok(run(base, "!scene office 20m").refused, "not for the wearer");
    assert.ok(run(base, "!scene dungeon 20m", H).refused, "unknown scene");
    const on = run(base, "!scene office 20m", H);
    assert.match(on.reply, /headmistress's office/);
    assert.ok(on.state.life.scene.endsAt - on.state.life.scene.at === 20 * types.MINUTE);
    assert.ok(run(on.state, "!scene tavern", H).refused, "one scene at a time");
    assert.match(scenes.sceneLine(on.state, NOW), /headmistress's office/);
    assert.match(run(on.state, "!sayings").private, /1\. Yes, Headmistress\./);
    assert.equal(run(base, "!sayings").private, "No scene is on.");
    assert.ok(run(on.state, "!sayings", H).refused, "the lines are the wearer's");
    // time runs out: a closing card once, then it is gone
    const late = scenes.dueScene({ ...on.state, life: { ...on.state.life, scene: { ...on.state.life.scene, endsAt: NOW - 1 } } }, NOW);
    assert.match(late.text, /bell rings/);
    assert.equal(late.state.life.scene, undefined);
    assert.equal(scenes.dueScene(late.state, NOW), null);
    const off = run(on.state, "!scene off", H);
    assert.equal(off.state.life.scene, undefined);
    // rank
    assert.match(run(base, "!rank").reply, /Novice/);
    // d20 stays inside 1..20 with a holder's modifier
    const roll = run(base, "!d20 3", H).reply;
    assert.match(roll, /^🎲 \d+ \+ 3 = \d+: /);
    assert.match(run(base, "!aftercare").reply, /💛/);
});
await test("V10 rituals and house events: checkup, confess, verdict, plead, pact, ask, auction", () => {
    const H = holder({ punish: true, rules: true });
    const bare = holder({});
    const base = { ...types.emptyState(), collar: "7" };
    // a checkup: four answers, all yes pays a coin
    let s = run(base, "!checkup", H);
    assert.match(s.reply, /Inspection!/);
    const coins = life.coins(s.state);
    for (const a of ["yes", "yes", "yes"]) s = run(s.state, `!checkup ${a}`);
    s = run(s.state, "!checkup yes");
    assert.match(s.reply, /4 of 4\. \+1 coin/);
    assert.equal(life.coins(s.state), coins + 1);
    assert.ok(run(base, "!checkup yes").refused === undefined || run(base, "!checkup yes").private === "No inspection is on.");
    // confession and verdict: the words aren't echoed
    const conf = run(base, "!confess I ate the cake");
    assert.ok(!/cake/.test(conf.reply));
    assert.ok(run(base, "!verdict kind", H).refused, "nothing to judge yet");
    assert.ok(run(conf.state, "!verdict kind", bare).refused);
    assert.match(run(conf.state, "!verdict kind", H).reply, /Forgiven/);
    assert.match(run(conf.state, "!verdict firm", H).reply, /book/);
    assert.equal(run(conf.state, "!verdict firm", H).state.life.book.length, 1);
    // plead needs the Apprentice rank and a spank in the book
    const spanked = run(base, "!spank 6", H).state;
    assert.ok(run(spanked, "!plead").refused, "rank too low");
    const ranked = { ...spanked, life: { ...spanked.life, diary: Array.from({ length: 12 }, (_, i) => ({ at: i, text: "x" })) } };
    const pl = run(ranked, "!plead");
    assert.match(pl.reply, /plead/);
    assert.match(run(pl.state, "!plead yes", H).reply, /6 becomes 3/);
    assert.match(run(pl.state, "!plead no", H).reply, /stands/);
    // pact: holder writes, wearer signs
    const pact = run(base, "!pact 1 3 5", H);
    assert.match(pact.reply, /3 clauses/);
    assert.match(run(pact.state, "!pact").private, /1\. Be honest/);
    assert.match(run(pact.state, "!pact accept").reply, /signed/);
    assert.ok(run(pact.state, "!pact 9", H).refused, "no such clause");
    // ask needs Trusted
    assert.ok(run(base, "!ask snack").refused);
    const trusted = { ...base, life: { diary: Array.from({ length: 35 }, (_, i) => ({ at: i, text: "x" })) } };
    const asked = run(trusted, "!ask snack");
    assert.match(asked.reply, /snack/);
    assert.ok(run(trusted, "!ask pony").refused);
    assert.match(run(asked.state, "!answer yes", H).reply, /Yes to the snack/);
    assert.equal(run(asked.state, "!answer later", H).state.life.ask.what, "snack");
    // auction: bids must rise, the top one wins
    const auc = run(base, "!auction", H);
    assert.match(auc.reply, /Auction/);
    const b1 = run(auc.state, "!bid 10m", H);
    assert.ok(run(b1.state, "!bid 5m", H).refused, "lower bid");
    assert.match(run(b1.state, "!auction end", H).reply, /Sold/);
    assert.match(run(auc.state, "!auction end", H).reply, /No bids/);
    // morning ritual: once a day, the streak builds on the day before
    const m = run(base, "!morning");
    assert.match(m.reply, /Streak: 1 day\./);
    assert.match(run(m.state, "!morning").reply, /already|did this today/);
});

await test("V10 recap, timeline and export are private and built in", () => {
    const H = holder({ punish: true, rules: true });
    const today = new Date(NOW).toISOString().slice(0, 10);
    const base = { ...types.emptyState(), collar: "7", life: { diary: [{ day: today, text: "went outside" }], book: [{ at: NOW, by: "7", text: "1 spank" }] } };
    assert.match(run(base, "!recap").private, /Diary pages this week: 1/);
    assert.match(run(base, "!timeline").private, /diary page/);
    assert.match(run(base, "!export diary").private, /went outside/);
    assert.match(run(base, "!export book").private, /1 spank/);
    assert.ok(run(base, "!export mail").refused);
    for (const line of ["!recap", "!timeline", "!export diary"]) assert.ok(run(base, line, H).refused, line);
    assert.match(run(types.emptyState(), "!export diary").private, /empty/);
});
await test("!loosen takes one level off the strength you really have, whatever swells it", () => {
    const sent = Array.from({ length: 12 }, (_, i) => NOW - 12000 + i * 1000);
    const worn = s => events.wornGag(s, s.soft[0], false, NOW).intensity;
    const cases = [
        { layers: ["inflatable"], intensity: 3, extra: { sent } },
        { layers: ["dildo"], intensity: 10, extra: { timed: [{ type: "intensity", amount: 5, until: NOW + 60000, source: "system" }] } },
        { layers: ["dildo"], intensity: 6, extra: {} }
    ];
    for (const { layers, intensity, extra } of cases) {
        let s = { ...types.emptyState(), ...extra, soft: [{ layers, intensity, scope: { kind: "channel", id: here.channelId } }] };
        const start = worn(s);
        for (let step = 1; step <= 2; step++) {
            const out = run(s, "!loosen", holder());
            s = out.state;
            assert.equal(worn(s), start - step, layers[0]);
            assert.ok(out.reply.includes("Intensity is now " + (start - step) + "."), out.reply);
        }
        assert.equal(worn(run(s, "!tighten", holder()).state), start - 1, "tighten gives one back");
    }
});
await test("!config: a keyholder changes your settings only when you allow it", () => {
    const send = (line, perms) => engine.runCommand(commands.parseCommand(line).command, { kind: "keyholder", id: "7", perms: { ...types.DEFAULT_PERMISSIONS, ...perms } }, here);
    state.setState({ ...types.emptyState() });
    globalThis.store.penaltyCapMinutes = 60;
    assert.equal(types.DEFAULT_PERMISSIONS.settings, false);
    assert.ok(send("!config penaltyCapMinutes 90", {}).refused);
    assert.equal(globalThis.store.penaltyCapMinutes, 60);
    assert.match(send("!config penaltyCapMinutes 90", { settings: true, adjust: true, lock: true, rules: true, punish: true }).reply, /90/);
    assert.equal(globalThis.store.penaltyCapMinutes, 90);
    assert.match(send("!config penaltyCapMinutes", { settings: true, adjust: true, lock: true, rules: true, punish: true }).reply, /90/);
    for (const line of ["!config hardReleaseHours 999", "!config ownCommands off", "!config vocabulary hi"]) assert.ok(send(line, { settings: true, adjust: true, lock: true, rules: true, punish: true }).refused, line);
    // the safeword switch, under the same rule as yours: only while you're free
    assert.match(send("!config safeword off", { settings: true, adjust: true, lock: true, rules: true, punish: true }).reply, /Safeword off/);
    assert.equal(state.getState().safewordOff, true);
    send("!config safeword on", { settings: true, adjust: true, lock: true, rules: true, punish: true });
    assert.equal(state.getState().safewordOff, false);
    state.setState({ ...state.getState(), restraints: { mitts: true } });
    assert.ok(send("!config safeword off", { settings: true, adjust: true, lock: true, rules: true, punish: true }).refused);
    state.setState({ ...types.emptyState() });
});
await test("forbidden words: stretched, spaced and hidden spellings still count", () => {
    const words = ["hmph", "yes"];
    for (const line of ["hmphhhh", "HMPHHH!", "h m p h", "h.m.p.h", "*h*m*p*h*", "hmmmpphh", "`hmph`", "||hmph||", "yesss", "y e s"])
        assert.ok(text.usedWord(line, words), line);
    for (const line of ["hello there", "shmphy", "eyes", "yesterday", "https://x.io/hmph", "<:hmph:123456789012345678>"])
        assert.equal(text.usedWord(line, words), undefined, line);
    assert.equal(text.usedWord("god", ["good"]), undefined);
});
await test("!config: needs the matching permission, and nothing eases under another's lock", () => {
    const send = (line, perms, id = "7") => engine.runCommand(commands.parseCommand(line).command, { kind: "keyholder", id, perms: { ...types.DEFAULT_PERMISSIONS, ...perms } }, here);
    state.setState({ ...types.emptyState() });
    globalThis.store.penaltyCapMinutes = 60;
    assert.ok(send("!config penaltyCapMinutes 90", { settings: true }).refused, "penalties need punish");
    const full = { settings: true, adjust: true, lock: true, rules: true, punish: true };
    state.setState({ ...types.emptyState(), lock: { ...liveFull().lock, startedBy: "8" } });
    assert.ok(send("!config penaltyCapMinutes 30", full).refused, "easing under another's lock");
    assert.ok(!send("!config penaltyCapMinutes 90", full).refused, "tighter is fine");
    assert.ok(!send("!config penaltyCapMinutes 30", full, "8").refused, "their own lock");
    state.setState({ ...types.emptyState() });
});
await test("forbidden words with punctuation in them can't stall the pattern", () => {
    const evil = "a" + "-a".repeat(14);
    const started = Date.now();
    assert.equal(text.usedWord("a" + "-".repeat(40) + "a-".repeat(40) + "b", [evil + "c", "..!--.."]), undefined);
    assert.ok(Date.now() - started < 500);
    assert.ok(text.usedWord("i dont", ["don't"]));
    assert.ok(text.usedWord("a b", ["a b"]));
});
await test("only the holder lets the air out under their collar, and long limits aren't for !config", () => {
    const base = { ...types.emptyState(), collar: "8", collarLevel: "steel", soft: [{ layers: ["inflatable"], intensity: 1, scope: { kind: "channel", id: here.channelId } }], sent: Array.from({ length: 12 }, (_, i) => NOW - 12000 + i * 1000) };
    assert.ok(run(base, "!loosen", holder()).refused);
    assert.ok(!run(base, "!loosen", { ...holder(), id: "8" }).refused);
    for (const key of ["collarMaxDays", "sharedCapMinutes"]) assert.equal(ownSettings.holderMaySet(key), false, key);
    for (const key of ["helplessDefaultMinutes", "mysteryMaxMinutes"]) assert.equal(ownSettings.holderMaySet(key), true, key);
    assert.equal(ownSettings.holderMaySet("penaltyCapMinutes"), true);
});
await test("!config explains what a keyholder can change", () => {
    globalThis.store.penaltyCapMinutes = 60;
    const send = (line, perms = { settings: true }) => engine.runCommand(commands.parseCommand(line).command, { kind: "keyholder", id: "7", perms: { ...types.DEFAULT_PERMISSIONS, ...perms } }, here);
    state.setState({ ...types.emptyState() });
    const start = send("!config").reply;
    for (const word of ["gags", "lock", "rules", "penalties", "!config find", "Punish", "safeword"]) assert.ok(start.includes(word), word);
    const group = send("!config penalties").reply;
    assert.match(group, /penaltyCapMinutes.*60.*Most penalty minutes per lock/);
    assert.ok(fmt.splitCard(group).every(part => part.length <= 1900));
    const lock = send("!config lock").reply;
    assert.ok(lock.includes("helplessDefaultMinutes") && !lock.includes("hardReleaseHours") && !lock.includes("collarMaxDays"));
    assert.ok(!send("!config rules").reply.includes("forbiddenWords"), "never their own words");
    assert.match(send("!config find penaltycap").reply, /penaltyCapMinutes/);
    const one = send("!config penaltyCapMinutes").reply;
    assert.match(one, /Most penalty minutes per lock/);
    assert.match(one, /at least 0/);
    assert.match(send("!config safeword").reply, /safeword.*on/);
    assert.ok(send("!config phone").refused);
    assert.ok(send("!config", {}).refused);
    assert.ok(help.keyholderHelp(types.PERMISSION_NAMES.reduce((p, k) => ({ ...p, [k]: true }), {}), "rules") !== undefined);
});
await test("sealed switches let a pet name server be added, never removed", async () => {
    const send = async line => { dm(line); await wait(); };
    globalThis.store.sealedSwitches = true;
    globalThis.store.petNameServers = "111111111111111111";
    state.setState({ ...types.emptyState(), collar: "8", collarStart: NOW, sealed: {} });
    await send("!set petNameServers 222222222222222222");
    assert.equal(globalThis.store.petNameServers, "111111111111111111, 222222222222222222");
    await send("!set petNameServers off");
    await send("!petserver off 111111111111111111");
    assert.equal(globalThis.store.petNameServers, "111111111111111111, 222222222222222222");
    await send("!petserver on 333333333333333333");
    assert.ok(globalThis.store.petNameServers.endsWith("333333333333333333"));
    state.setState({ ...types.emptyState() });
    await send("!petserver off 111111111111111111");
    assert.ok(!globalThis.store.petNameServers.includes("111111111111111111"));
    globalThis.store.sealedSwitches = false;
    globalThis.store.petNameServers = "";
});
await test("a lost struggle tightens a loosened gag too, even at the top strength", () => {
    const self = { kind: "self" };
    const base = { ...types.emptyState(), restraints: wearingAll("hood"), struggle: { allowed: true, by: "7" }, soft: [{ layers: ["dildo"], intensity: 10, slack: 2, scope: { kind: "channel", id: here.channelId } }] };
    const worn = s => events.wornGag(s, s.soft[0], false, NOW).intensity;
    const lost = run(base, "!struggle hood", self, { rng: () => 0.9 });
    assert.equal(worn(lost.state), worn(base) + 1, lost.reply);
});
await test("v101: yawning, robot and sing-song gags", () => {
    for (const id of ["yawn", "robot", "singsong"]) {
        assert.ok(gags.getGag(id), id);
        const line = g("I would really like to go outside today please <@123>", [id]);
        assert.notEqual(line, "I would really like to go outside today please <@123>", id);
        assert.ok(line.includes("<@123>"), id);
    }
    assert.match(g("hello there friend", ["singsong"]), /^♪ .* ♪$/);
    assert.match(g("hello there friend", ["yawn"]), /yaaawn/);
});
await test("v101: a keyholder's silly word pack", () => {
    const on = run(gagged(), "!pack silly", holder({ rules: true }));
    assert.equal(on.state.pack, "silly", on.reply);
});
await test("v101: a whisper budget lets marked words through, and no more", () => {
    assert.ok(run(gagged(), "!whisper 2").refused, "never theirs to grant");
    assert.ok(run(gagged(), "!whisper 2", holder()).refused, "needs rules");
    const given = run(gagged(), "!whisper 2", holder({ rules: true }));
    assert.equal(given.state.clearWords.perHour, 2, given.reply);
    const said = out(given.state, "~please let ~me ~out");
    assert.match(said.content, /^please \S+ me \S+$/);
    assert.equal(said.clearUsed, 2);
    assert.ok(!said.content.includes("~"));
    // a word typed twice is only clear where it was marked
    assert.equal(out(given.state, "~please please").content.split(" ").filter(w => w === "please").length, 1);
    // spent, edited, glued together or with no budget at all: nothing gets through
    const spent = { ...given.state, clearWords: { perHour: 2, by: "7", used: [[NOW - 1000, 2]] } };
    assert.ok(!out(spent, "~please").content.includes("please"));
    assert.ok(!out({ ...given.state, clearWords: { perHour: 2, by: "7", used: [[NOW - 2 * HOUR, 2]] } }, "~please").content.includes("~"));
    assert.ok(!out(given.state, "~please", { isEdit: true, previousContent: "x" }).content.includes("please"));
    assert.ok(!out(given.state, "~please~let~me").content.includes("let"));
    assert.ok(!out(gagged(), "~please").content.includes("please"));
    assert.equal(run(given.state, "!whisper off", holder({ rules: true })).state.clearWords, undefined);
});
await test("v101: only the holder gives clear words under their collar", () => {
    const worn = { ...gagged(), collar: "8", collarLevel: "steel" };
    assert.ok(run(worn, "!whisper 5", holder({ rules: true })).refused);
    assert.ok(!run(worn, "!whisper 5", { ...holder({ rules: true }), id: "8" }).refused);
});
await test("v101: a sent message spends the whisper budget", () => {
    state.setState({ ...gagged(), clearWords: { perHour: 3, by: "7" } });
    engine.processMessage({ place: here, content: "~hello there", now: Date.now() });
    assert.equal(state.getState().clearWords.used.reduce((sum, [, n]) => sum + n, 0), 1);
    state.setState(types.emptyState());
});
await test("v101: the month counts messages, the favourite gag, time and the longest lock", () => {
    const june = new Date(2026, 5, 10, 12).getTime(), july = new Date(2026, 6, 2, 12).getTime();
    let s = stats.rollMonth({ ...types.emptyState() }, june);
    s = stats.noteMonth(s, { layers: ["ball"], intensity: 3 }, june);
    s = stats.noteMonth(s, { layers: ["ball", "uwu"], intensity: 3 }, june);
    s = stats.noteMonth(s, { layers: ["dog"], intensity: 3, hidden: true }, june);
    s = { ...s, log: { ...s.log, gaggedMs: 3 * HOUR, penalties: 2 }, lock: { startedAt: june - 5 * HOUR } };
    s = stats.noteLockLength(s, june);
    const card = stats.monthCard(s, june);
    for (const bit of [/Messages gagged: 3/, /Ball gag/, /Time gagged: 3h/, /Longest lock: 5h/, /Penalties: 2/]) assert.match(card, bit);
    assert.ok(!card.includes("Dog"), "a mystery gag is never named");
    // the next month starts from nothing and keeps the one before
    s = stats.rollMonth({ ...s, lock: undefined }, july);
    assert.match(stats.monthCard(s, july), /Messages gagged: 0/);
    assert.match(stats.monthCard(s, july, true), /Messages gagged: 3[\s\S]*|Ball gag/);
    assert.match(stats.monthCard(types.emptyState(), july, true), /No earlier month/);
});
await test("v101: !month is there for you and a keyholder, also under a collar", () => {
    assert.match(run(types.emptyState(), "!month").reply, /Your month|Their month|This month/);
    assert.ok(!run({ ...types.emptyState(), collar: "8", collarLevel: "steel" }, "!month", holder()).refused);
    assert.match(run(types.emptyState(), "!month last").reply, /No earlier month/);
});
await test("v101: a collar shows how far along it is", () => {
    const s = { ...types.emptyState(), collar: "8", collarStart: NOW - 3 * HOUR, collarUntil: NOW + HOUR };
    assert.match(help.statusCard(s, here, NOW), /\*\*Collar time\*\* ▰+▱* 75%/);
});
await test("v101: a mistyped setting name says which one was probably meant", () => {
    for (const line of ["!set petNameServer 5", "!config petNameServer"]) {
        const parsed = commands.parseCommand(line);
        assert.equal(parsed.ok, false);
        assert.match(parsed.reason, /did you mean petNameServers/, line);
    }
    assert.ok(!commands.parseCommand("!config petNameServer").reason.includes("!set"));
    // nothing close: no guess, and never what was typed
    const far = commands.parseCommand("!set letmeoutnow 1");
    assert.ok(!/did you mean|letmeout/i.test(far.reason), far.reason);
});
await test("v101: your own mistyped command is suggested to you only", () => {
    assert.equal(commands.closestCommand("!petserve"), undefined);
    assert.equal(commands.closestCommand("!petserve", true), "petserver");
});
let clockSkip = 0;
/** one command from the phone, past the reply limiter, and everything it sent */
const fromAway = async line => {
    const real = Date.now, skip = (clockSkip += 2 * MINUTE);
    Date.now = () => real() + skip;
    sent.length = 0;
    try {
        dm(line);
        await new Promise(r => setTimeout(r, 20));
    } finally {
        Date.now = real;
    }
    return JSON.stringify(sent);
};
await test("v101: a command that couldn't be read is marked as refused, not as done", async () => {
    state.setState(types.emptyState());
    const out = await fromAway("!set petNameServer 5");
    assert.ok(out.includes("did you mean petNameServers"), out);
    assert.ok(!out.includes("✅"), out);
});
await test("v101: a keyholder reads settings written about them, not as I and my", () => {
    state.setState(types.emptyState());
    const actor = holder(Object.fromEntries(Object.keys(types.DEFAULT_PERMISSIONS).map(k => [k, true])));
    const read = line => engine.runCommand(commands.parseCommand(line).command, actor, here).reply;
    const mine = /\b(I|I'm|[Mm]y|me|mine)\b/;
    for (const key of Object.keys(ownSettings.OWN_SETTINGS).filter(ownSettings.holderMaySet)) {
        const card = read(`!config ${key}`);
        assert.ok(!mine.test(card), card);
    }
    assert.ok(!mine.test(read("!config find sound")));
    assert.equal(ownSettings.asTheirs("My cuffs: what I wear and tell me (only I am told)"), "Their cuffs: what they wear and tell them (only they are told)");
});
await test("v101: your own mistyped command gets a hint on your screen only", async () => {
    const mine = { id: String(++id), channel_id: "100", content: "!petserve on", type: 0, nonce: "own-typo", author: { id: "1" } };
    plugin.flux.MESSAGE_CREATE({ message: mine, optimistic: true });
    globalThis.local.length = 0;
    sent.length = 0;
    plugin.flux.MESSAGE_CREATE({ message: mine });
    assert.match(globalThis.local.join("\n"), /Did you mean `!petserver`/);
    assert.equal(sent.length, 0, "nothing is sent for you");
});
await test("v101: a group chat or channel can't be a pet name server, and says why", async () => {
    state.setState(types.emptyState());
    Object.assign(globalThis.store, { petNameServers: "", keyholders: keyholder() });
    globalThis.channels["777000000000000001"] = { id: "777000000000000001", type: 3 };
    globalThis.channels["777000000000000002"] = { id: "777000000000000002", type: 0, guild_id: "555000000000000001" };
    for (const [line, want] of [["!petserver on 777000000000000001", /group chat/], ["!set petNameServers 777000000000000002", /channel.*555000000000000001/s]]) {
        assert.match(await fromAway(line), want, line);
        assert.equal(globalThis.store.petNameServers, "", line);
    }
    // one that got in before can be taken off, even with the switches sealed
    globalThis.store.petNameServers = "777000000000000001, 555000000000000001";
    state.setState({ ...types.emptyState(), sealed: {} });
    dm("!petserver off 777000000000000001");
    await new Promise(r => setTimeout(r, 50));
    assert.equal(globalThis.store.petNameServers, "555000000000000001");
    delete globalThis.channels["777000000000000001"];
    delete globalThis.channels["777000000000000002"];
    globalThis.store.petNameServers = "";
    state.setState(types.emptyState());
});
await test("v101: the first-run guide ticks what is done and can be put away", () => {
    const fresh = setup.setupSteps(types.emptyState(), { gagType: "muffled", keyholders: {} });
    assert.deepEqual(fresh.map(s => [s.id, s.done]), [["gag", false], ["keyholder", false], ["permissions", false], ["try", false]]);
    assert.ok(setup.showSetup(types.emptyState(), fresh));
    const done = setup.setupSteps(
        { ...types.emptyState(), log: { ...types.emptyState().log, messages: 2 } },
        { gagType: "ball", keyholders: { 7: { ...types.DEFAULT_PERMISSIONS, lock: true } } });
    assert.ok(done.every(s => s.done), JSON.stringify(done));
    assert.ok(!setup.showSetup(types.emptyState(), done));
    // keeping the gag you start with, or the usual permissions, counts once you say so
    const kept = setup.setupSteps({ ...types.emptyState(), setup: { gag: true, permissions: true } }, { gagType: "muffled", keyholders: { 7: types.DEFAULT_PERMISSIONS } });
    assert.deepEqual(kept.map(s => s.done), [true, true, true, false]);
    assert.ok(!setup.showSetup({ ...types.emptyState(), setup: { hidden: true } }, fresh));
});
await test("v101: the Health tab says which add-ons are on and ready, and no keys", async () => {
    await addonRoom({ addonNtfy: true, addonNtfyTopic: "secret-topic-1234", addonChaster: true });
    const rows = addonRt.addonHealth();
    const by = name => rows.find(r => r.name === name);
    assert.deepEqual([by("ntfy").on, by("ntfy").ok], [true, true]);
    assert.deepEqual([by("Chaster").on, by("Chaster").ok], [true, false]);
    assert.deepEqual([by("EmlaLock").on, by("EmlaLock").line], [false, "Off."]);
    assert.equal(rows.length, 8);
    assert.ok(!JSON.stringify(rows).includes("secret-topic"));
    Object.assign(globalThis.store, ADDON_OFF);
});
await test("v101: an approved message spends the whisper budget too", async () => {
    await unattended();
    state.setState({ ...gagged(), held: [{ n: 1, channelId: "100", content: "~hello there", at: Date.now() }], restraints: { ...types.noRestraints(), review: true }, clearWords: { perHour: 3, by: "7" } });
    assert.match(engine.decideReview(1, true), /sent/);
    assert.equal(state.getState().clearWords.used.reduce((sum, [, n]) => sum + n, 0), 1);
    await wait();
    globalThis.loaded = null;
    state.setState(types.emptyState());
});
await test("v101: clear words end with a release and with whoever gave them", () => {
    const given = { ...types.emptyState(), clearWords: { perHour: 3, by: "7" } };
    assert.equal(lock.releaseEverything(given, NOW).clearWords, undefined);
    assert.equal(companion.tidyCompanions(given, [], NOW).clearWords, undefined);
    assert.equal(companion.tidyCompanions(given, ["7"], NOW), given);
});
// ---- V10.2: the link between two plugins ----
const lookedAt = (extra = {}) => ({
    ...types.emptyState(), collar: "7", collarLevel: "steel", collarStyle: "gold", collarColour: "#aabbcc", collarTight: 2,
    collarName: "Kit", collarUntil: NOW + 3_600_000,
    restraints: { ...types.noRestraints(), cuffs: true, mitts: true, meek: true },
    soft: [{ scope: { kind: "everywhere" }, layers: ["ball"], intensity: 3 }],
    gearColours: { cuffs: "#112233" }, accessories: ["ears"], ...extra
});
const dots = text => text.replace(/[\u200b\u200c\u200d\u2060]/g, "");
await test("v102: a frame is one small dot that carries a message and survives the trip", () => {
    const msg = { t: "ask", id: "a1b2" };
    const content = peer.encodeFrame(msg);
    assert.equal(dots(content), "-# ·");
    assert.ok(peer.isFrame(content));
    assert.deepEqual(peer.decodeFrame(content), msg);
    assert.deepEqual(peer.decodeFrame(`${content}\u200b`), msg, "an extra invisible letter on the end changes nothing");
    assert.deepEqual(peer.decodeFrame(peer.encodeFrame({ t: "hello" })), { t: "hello" });
    assert.deepEqual(peer.decodeFrame(peer.encodeFrame({ t: "bye" })), { t: "bye" });
});
await test("v102: anything that isn't an intact frame is ignored", () => {
    const content = peer.encodeFrame({ t: "ask", id: "a1b2" });
    assert.equal(peer.decodeFrame("hello there"), null);
    assert.equal(peer.decodeFrame(undefined), null);
    assert.equal(peer.isFrame("-# ·"), false);
    // one symbol flipped: the check fails
    const at = content.length - 6, flipped = content[at] === "\u200b" ? "\u200c" : "\u200b";
    assert.equal(peer.decodeFrame(content.slice(0, at) + flipped + content.slice(at + 1)), null);
    // cut short
    assert.equal(peer.decodeFrame(content.slice(0, content.length - 5)), null);
    // a different version, or a kind nobody knows
    assert.equal(peer.decodeFrame(peer.encodeFrame({ t: "wipe", id: "x" })), null);
    assert.equal(peer.decodeFrame(peer.encodeFrame({ t: "ask", id: "<script>" })), null, "an id is letters and numbers only");
});
await test("v102: a look is made from what is worn, and nothing from a bare state", () => {
    assert.equal(peer.lookOf(types.emptyState(), NOW, "everything"), null);
    const full = peer.lookOf(lookedAt(), NOW, "everything", { pattern: "hearts", frame: "chains" });
    assert.deepEqual(full.c, ["steel", "gold", "#aabbcc", 2, "Kit", Math.floor((NOW + 3_600_000) / 1000), "7"]);
    assert.deepEqual(full.g, ["ball"]);
    assert.deepEqual(full.w.sort(), ["cuffs", "mitts"], "only what is drawn is sent: meek isn't");
    assert.deepEqual(full.k, { cuffs: "#112233" });
    assert.deepEqual(full.a, ["ears"]);
    assert.equal(full.p, "hearts");
    assert.equal(full.f, "chains");
    const collarOnly = peer.lookOf(lookedAt(), NOW, "collar");
    assert.deepEqual(Object.keys(collarOnly), ["c"], "the collar level shares the collar and nothing else");
    assert.equal(peer.lookOf(lookedAt(), NOW, "off"), null);
});
await test("v102: a mystery gag is shown as a plain ball", () => {
    const state = lookedAt({ soft: [{ scope: { kind: "everywhere" }, layers: ["tape", "cleave"], intensity: 3, hidden: true }] });
    assert.deepEqual(peer.lookOf(state, NOW, "everything").g, ["ball"]);
});
await test("v102: a look comes out of a frame as it went in, and draws the same", () => {
    const look = peer.lookOf(lookedAt(), NOW, "everything", { pattern: "dots", frame: "ribbons" });
    const back = peer.decodeFrame(peer.encodeFrame({ t: "look", id: "", look }));
    assert.deepEqual(back, { t: "look", id: "", look });
    const image = decodeURIComponent(collarArt.collarImage(peer.lookState(back.look), { now: NOW }));
    for (const part of ["steel", "cuffs", "mitts"]) assert.ok(image.includes("data-part"), part);
    assert.ok(image.includes('data-part="cuffs"') && image.includes('data-part="mitts"') && image.includes("#112233"), image.slice(0, 200));
    assert.equal(peer.decodeFrame(peer.encodeFrame({ t: "look", id: "k1", look: null })).look, null);
});
await test("v102: nothing a stranger sends can put anything odd into the picture", () => {
    const dirty = { c: ["gold!", "<b>", "red", 99, "<svg onload=x>\u0007Kit" + "x".repeat(60), "soon", "abc"], g: ["a".repeat(50), 5, "ball"], w: ["cuffs", "cuffs", "nuke", 7],
        k: { cuffs: "javascript:1", mitts: "#00ff00", sword: "#ffffff" }, a: ["ears", "horns"], o: "blue", p: "<x>", f: "spin", s: -4, x: "later" };
    const clean = peer.decodeFrame(peer.encodeFrame({ t: "look", id: "", look: dirty })).look;
    assert.equal(clean.c[0], "leather");
    assert.equal(clean.c[1], "");
    assert.equal(clean.c[2], "");
    assert.equal(clean.c[3], 3);
    assert.ok(clean.c[4].length <= 24 && !/[<>\u0007]/.test(clean.c[4]), clean.c[4]);
    assert.equal(clean.c[5], 0);
    assert.equal(clean.c[6], "");
    assert.deepEqual(clean.g, ["ball"]);
    assert.deepEqual(clean.w, ["cuffs"]);
    assert.deepEqual(clean.k, { mitts: "#00ff00" });
    assert.deepEqual(clean.a, ["ears"]);
    for (const key of ["o", "p", "f", "s", "x"]) assert.equal(clean[key], undefined, key);
    assert.equal(peer.decodeFrame(peer.encodeFrame({ t: "look", id: "", look: { c: "nonsense" } })).look, null);
});
await test("v102: a look too big for one message gives up its extras before its collar", () => {
    const state = lookedAt({ collarName: "N".repeat(24), accessories: ["ears", "tail", "bow", "bell"],
        gearColours: Object.fromEntries(types.GEAR_PIECES.map(piece => [piece, "#abcdef"])),
        restraints: { ...types.noRestraints(), cuffs: true, mitts: true, hood: true, earmuffs: true, blindfold: true, corset: true, straitjacket: true, armbinder: true, sack: true, bell: true } });
    const look = peer.lookOf(state, NOW, "everything", { pattern: "hearts", frame: "sparkles" });
    const roomy = peer.fitFrame({ t: "look", id: "", look }, 100_000);
    assert.ok(roomy.length > 1000);
    const tight = peer.fitFrame({ t: "look", id: "", look }, 900);
    assert.ok(tight && tight.length <= 900, tight?.length);
    const sent = peer.decodeFrame(tight).look;
    assert.ok(sent.c, "the collar stays");
    assert.equal(peer.fitFrame({ t: "look", id: "", look }, 20), null, "nothing fits in nothing");
});
await test("v102: what a look says is read back in words, without any private text", () => {
    const look = peer.lookOf(lookedAt({ lock: undefined }), NOW, "everything");
    const text = peer.lookSummary(look, NOW);
    assert.match(text, /steel/);
    assert.match(text, /ball/);
    assert.match(text, /cuffs/);
    assert.equal(peer.lookSummary(null, NOW), "Nothing worn");
});
await test("v102: answers, asks and pushes are rationed", () => {
    const book = peer.newBook();
    assert.equal(peer.mayAnswer(book, "7", NOW), true);
    peer.noteAnswer(book, "7", NOW);
    assert.equal(peer.mayAnswer(book, "7", NOW + 5_000), false, "not twice in a breath");
    assert.equal(peer.mayAnswer(book, "7", NOW + 16_000), true);
    for (let i = 1; i <= 25; i++) peer.noteAnswer(book, "8", NOW + i * 20_000);
    assert.equal(peer.mayAnswer(book, "8", NOW + 26 * 20_000), false, "and not more than a few an hour");
    assert.equal(peer.mayAnswer(book, "8", NOW + 26 * 20_000 + 2 * HOUR), true);

    assert.equal(peer.mayAsk(book, "7", NOW, false), true);
    peer.noteAsk(book, "7", NOW);
    assert.equal(peer.mayAsk(book, "7", NOW + 5 * MINUTE, false), false);
    assert.equal(peer.mayAsk(book, "7", NOW + 5 * MINUTE, true), true, "pressing the button asks again");
    assert.equal(peer.mayAsk(book, "7", NOW + 5_000, true), false, "but not twice in a breath");
    assert.equal(peer.mayAsk(book, "7", NOW + 21 * MINUTE, false), true);

    // pushes only go to those who asked recently, and still hold your keys
    const pushes = peer.newBook();
    peer.noteAnswer(pushes, "7", NOW);
    peer.noteAnswer(pushes, "9", NOW);
    assert.deepEqual(peer.pushTargets(pushes, ["7"], NOW + 2 * MINUTE), ["7"]);
    assert.deepEqual(peer.pushTargets(pushes, ["7", "9"], NOW + 3 * HOUR * 24), [], "asking lapses after two days");
    peer.notePush(pushes, "7", NOW + 2 * MINUTE);
    assert.deepEqual(peer.pushTargets(pushes, ["7"], NOW + 2 * MINUTE + 10_000), [], "not twice in a minute");
    assert.deepEqual(peer.pushTargets(pushes, ["7"], NOW + 4 * MINUTE), ["7"]);
});
await test("v102: a look goes stale after a while, and a missing one is asked for", () => {
    assert.equal(peer.needsAsk(undefined, NOW), true);
    assert.equal(peer.needsAsk({ at: NOW }, NOW + 10 * MINUTE), false);
    assert.equal(peer.needsAsk({ at: NOW }, NOW + HOUR), true);
});
// ---- V10.2: the link, as the plugin runs it ----
const linkSetup = async () => {
    Object.assign(peerRt.peerTuning, { askDelayMs: 0, pushDelayMs: 5, deleteMs: 5, answerWaitMs: 60, helloDelayMs: 1e9, helloGapMs: 0, retryMs: 5 });
    await unattended();
    Object.assign(globalThis.channels, { 910: { type: 1, recipients: ["8"] } });
    globalThis.dmOf = { 7: "900", 8: "910" };
    globalThis.friends = [];
    Object.assign(globalThis.store, { peerShare: "everything", peerAsk: true, wearers: {}, heldCollars: {}, pingPull: true });
    globalThis.nav.length = 0;
    globalThis.toasts.length = 0;
    // the plugin restarted, so a new book
    state.setState(lookedAt());
    sent.length = 0;
};
const linkEnd = () => {
    globalThis.dmOf = undefined;
    globalThis.friends = [];
    delete globalThis.channels[910];
    Object.assign(peerRt.peerTuning, { askDelayMs: 1500, pushDelayMs: 20_000, deleteMs: 20_000, answerWaitMs: 60_000, helloDelayMs: 30_000, helloGapMs: 20_000, retryMs: 5000 });
};
const linkFrom = (from, message, channel = "900") => plugin.flux.MESSAGE_CREATE({ message: { id: String(++id), channel_id: channel, content: peer.encodeFrame(message), author: { id: from }, type: 0 } });
const framesIn = channel => postsTo(channel).map(post => peer.decodeFrame(post.body.content)).filter(Boolean);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

await test("v102: a keyholder's plugin asking in a direct chat is answered silently, then cleaned up", async () => {
    await linkSetup();
    linkFrom("7", { t: "ask", id: "q1" });
    await wait();
    const posts = postsTo("900");
    assert.equal(posts.length, 1, JSON.stringify(sent));
    assert.equal(posts[0].body.flags, 4096, "silent");
    assert.deepEqual(posts[0].body.allowed_mentions, { parse: [], replied_user: false });
    const answer = peer.decodeFrame(posts[0].body.content);
    assert.deepEqual([answer.t, answer.id, answer.look.c[0], answer.look.w.sort()], ["look", "q1", "steel", ["cuffs", "mitts"]]);
    await pause(40);
    assert.ok(sent.some(s => s.m === "del" && s.url.startsWith("/channels/900/messages/")), JSON.stringify(sent.map(s => s.m + s.url)));
    assert.equal(globalThis.nav.length, 0, "a link message doesn't pull your screen to the chat");
    linkEnd();
});
await test("v102: nobody but a keyholder, in their own direct chat, while sharing is on, gets an answer", async () => {
    await linkSetup();
    linkFrom("8", { t: "ask", id: "q2" }, "910");
    linkFrom("7", { t: "ask", id: "q3" }, "100");
    linkFrom("7", { t: "ask", id: "q4" }, "910");
    globalThis.store.peerShare = "off";
    linkFrom("7", { t: "ask", id: "q5" }, "900");
    await wait();
    assert.equal(sent.length, 0, JSON.stringify(sent));
    globalThis.store.peerShare = "collar";
    await pause(20);
    linkFrom("7", { t: "ask", id: "q6" }, "900");
    await wait();
    assert.deepEqual(Object.keys(framesIn("900")[0].look), ["c"], "at the collar level nothing else is told");
    linkEnd();
});
await test("v102: a second ask in a breath goes unanswered", async () => {
    await linkSetup();
    linkFrom("7", { t: "ask", id: "q7" });
    linkFrom("7", { t: "ask", id: "q8" });
    await wait();
    assert.equal(framesIn("900").length, 1);
    linkEnd();
});
await test("v102: asking draws somebody's collar from their answer, and adds them as somebody you hold", async () => {
    await linkSetup();
    assert.equal(peerRt.askLook("8", true), undefined);
    await wait();
    const [ask] = framesIn("910");
    assert.equal(ask.t, "ask");
    assert.equal(postsTo("910")[0].body.flags, 4096);
    linkFrom("8", { t: "look", id: ask.id, look: peer.lookOf(lookedAt(), Date.now(), "everything") }, "910");
    const held = globalThis.store.heldCollars["8"];
    assert.ok(held, "kept");
    assert.deepEqual([held.level, held.style, held.tight, held.look.w.sort(), held.look.g], ["steel", "gold", 2, ["cuffs", "mitts"], ["ball"]]);
    assert.ok(held.at > 0 && held.until > Date.now());
    assert.ok("8" in globalThis.store.wearers, "they are somebody you hold keys for now");
    assert.ok(globalThis.toasts.some(t => /synced with/.test(t)), JSON.stringify(globalThis.toasts));
    await pause(20);
    assert.ok(sent.some(s => s.m === "del" && s.url.startsWith("/channels/910/messages/")), "your question is taken away");
    linkEnd();
});
await test("v102: a look nobody asked for is ignored, unless it is from somebody you hold", async () => {
    await linkSetup();
    const look = peer.lookOf(lookedAt(), Date.now(), "everything");
    linkFrom("8", { t: "look", id: "", look }, "910");
    linkFrom("8", { t: "look", id: "nope1234", look }, "910");
    assert.deepEqual(globalThis.store.heldCollars, {});
    assert.deepEqual(globalThis.store.wearers, {});
    globalThis.store.wearers = { 8: Date.now() };
    linkFrom("8", { t: "look", id: "", look }, "910");
    assert.ok(globalThis.store.heldCollars["8"], "a push from somebody you hold is kept");
    // and a look from the wrong chat is no look at all
    globalThis.store.heldCollars = {};
    linkFrom("8", { t: "look", id: "", look }, "900");
    assert.deepEqual(globalThis.store.heldCollars, {});
    linkEnd();
});
await test("v102: nothing worn takes the picture away; so does goodbye", async () => {
    await linkSetup();
    globalThis.store.wearers = { 8: Date.now() };
    const look = peer.lookOf(lookedAt(), Date.now(), "everything");
    linkFrom("8", { t: "look", id: "", look }, "910");
    assert.ok(globalThis.store.heldCollars["8"]);
    linkFrom("8", { t: "look", id: "", look: null }, "910");
    assert.deepEqual(globalThis.store.heldCollars, {});
    linkFrom("8", { t: "look", id: "", look }, "910");
    linkFrom("8", { t: "bye" }, "910");
    assert.deepEqual(globalThis.store.heldCollars, {});
    linkEnd();
});
await test("v102: an invitation from a friend is answered by asking; one from a stranger isn't", async () => {
    await linkSetup();
    linkFrom("8", { t: "hello" }, "910");
    await wait();
    assert.equal(sent.length, 0, "nobody you know");
    globalThis.friends = ["8"];
    linkFrom("8", { t: "hello" }, "910");
    await wait();
    assert.deepEqual(framesIn("910").map(f => f.t), ["ask"]);
    linkEnd();
});
await test("v102: your own plugin invites a keyholder's, but only a keyholder's", async () => {
    await linkSetup();
    assert.match(peerRt.inviteLook("8"), /aren't one of your keyholders/);
    assert.match(peerRt.inviteLook("7"), /Invited/);
    await wait();
    assert.deepEqual(framesIn("900").map(f => f.t), ["hello"]);
    linkEnd();
});
await test("v102: opening the chat with somebody you hold asks for their look once in a while", async () => {
    await linkSetup();
    globalThis.store.wearers = { 8: Date.now() };
    globalThis.channel = "910";
    plugin.flux.CHANNEL_SELECT({ channelId: "910" });
    await pause(20);
    assert.deepEqual(framesIn("910").map(f => f.t), ["ask"]);
    plugin.flux.CHANNEL_SELECT({ channelId: "100" });
    plugin.flux.CHANNEL_SELECT({ channelId: "910" });
    await pause(20);
    assert.equal(framesIn("910").length, 1, "not again so soon");
    // somebody you don't hold, or a look that is fresh, is left alone
    sent.length = 0;
    globalThis.store.wearers = {};
    plugin.flux.CHANNEL_SELECT({ channelId: "900" });
    await pause(20);
    assert.equal(sent.filter(s => s.m === "post").length, 0);
    globalThis.channel = undefined;
    linkEnd();
});
await test("v102: an ask nobody answers is taken back, and the button says so", async () => {
    await linkSetup();
    peerRt.askLook("8", true);
    await pause(120);
    assert.ok(globalThis.toasts.some(t => /didn't answer/.test(t)), JSON.stringify(globalThis.toasts));
    assert.ok(sent.some(s => s.m === "del" && s.url.startsWith("/channels/910/messages/")));
    linkEnd();
});
await test("v102: what changes is pushed to the keyholders who asked, and only when it changes", async () => {
    await linkSetup();
    linkFrom("7", { t: "ask", id: "p1" });
    await pause(30);
    sent.length = 0;
    state.setState({ ...state.getState(), restraints: { ...state.getState().restraints, hood: true } });
    await pause(60);
    const pushed = framesIn("900");
    assert.equal(pushed.length, 1, JSON.stringify(sent.map(s => s.m + s.url)));
    assert.equal(pushed[0].id, "");
    assert.ok(pushed[0].look.w.includes("hood"));
    sent.length = 0;
    state.setState({ ...state.getState() });
    await pause(60);
    assert.equal(framesIn("900").length, 0, "nothing new, nothing sent");
    linkEnd();
});
await test("v102: a keyholder you take away is told it is over, and gets nothing more", async () => {
    await linkSetup();
    linkFrom("7", { t: "ask", id: "p2" });
    await pause(30);
    state.setState({ ...state.getState() });
    globalThis.store.keyholders = {};
    sent.length = 0;
    state.setState({ ...state.getState(), restraints: { ...state.getState().restraints, mitts: false } });
    await pause(60);
    assert.deepEqual(framesIn("900").map(f => f.t), ["bye"]);
    linkEnd();
});
await test("v102: a link message that comes back as your own isn't taken for something said from another device", async () => {
    await linkSetup();
    state.setState(liveFull());
    sent.length = 0;
    plugin.flux.MESSAGE_CREATE({ message: { id: String(++id), channel_id: "900", content: peer.encodeFrame({ t: "hello" }), author: { id: "1" }, type: 0, nonce: "x" + id } });
    await pause(40);
    assert.equal(sent.length, 0, JSON.stringify(sent));
    assert.equal(deviceEvents(), 0);
    linkEnd();
});
await test("v102: sharing and asking are settings of your own, and the look can be set from a chat", async () => {
    const out = ownSettings.OWN_SETTINGS;
    assert.equal(out.peerShare.kind, "choice");
    assert.equal(out.peerAsk.kind, "switch");
    assert.equal(globalThis.def.peerShare.options.find(o => o.default).value, "everything");
});
// ---- V10.2: two people who hold each other's keys ----
let mutualSkip = 0;
/** one thing that happens in a chat, past the reply limiter */
const inChat = async run => {
    const real = Date.now, skip = (mutualSkip += 2 * MINUTE);
    Date.now = () => real() + skip;
    try {
        run();
        await new Promise(r => setTimeout(r, 25));
    } finally {
        Date.now = real;
    }
};
const mutualSetup = async () => {
    await unattended();
    state.setState(types.emptyState());
    Object.assign(globalThis.store, { wearers: { 7: Date.now() }, ownCommands: true });
    globalThis.toasts.length = 0;
    sent.length = 0;
};
const typedHere = async (content, nonce) => {
    await globalThis.rest.post({ url: "/channels/900/messages", body: { content, nonce } });
    sent.length = 0;
    incoming(content, "1", { channel_id: "900", nonce, mentions: [] });
    await new Promise(r => setTimeout(r, 25));
};
await test("v102: a bare command from somebody who holds your keys and whom you hold keys for is for nobody, and says so once", async () => {
    await mutualSetup();
    await inChat(() => incoming("!gag", "7", { channel_id: "900", mentions: [] }));
    assert.equal(state.getState().soft.length, 0, "nobody is gagged by it");
    const said = postsTo("900").map(p => p.body.content);
    assert.equal(said.length, 1, JSON.stringify(said));
    assert.match(said[0], /hold each other's keys/);
    assert.match(said[0], /@me/);
    sent.length = 0;
    await inChat(() => incoming("!mute", "7", { channel_id: "900", mentions: [] }));
    assert.equal(postsTo("900").length, 0, "told once, not on every try");
    // with your name on it, it is yours
    await inChat(() => incoming("!gag <@1>", "7", { channel_id: "900" }));
    assert.ok(state.getState().soft.length > 0, JSON.stringify(state.getState().soft));
});
await test("v102: questions and your own words still work in a chat between two keyholders", async () => {
    await mutualSetup();
    await inChat(() => incoming("!status", "7", { channel_id: "900", mentions: [] }));
    assert.equal(postsTo("900").length, 1, "a question is answered");
    assert.doesNotMatch(postsTo("900")[0].body.content, /hold each other's keys/);
});
await test("v102: typing a bare command in a chat between two keyholders asks who it is for", async () => {
    await mutualSetup();
    await typedHere("!gag", "mut1");
    assert.equal(state.getState().soft.length, 0, "you aren't gagged either");
    assert.ok(globalThis.toasts.some(t => /hold each other's keys/.test(t)), JSON.stringify(globalThis.toasts));
    globalThis.toasts.length = 0;
    await typedHere("!gag <@1>", "mut2");
    assert.ok(state.getState().soft.length > 0, "named for yourself it works");
    assert.ok(!globalThis.toasts.some(t => /hold each other's keys/.test(t)));
    state.setState(types.emptyState());
    await typedHere("!gag <@7>", "mut3");
    assert.equal(state.getState().soft.length, 0, "named for them it runs on them, not on you");
});
await test("v102: nothing changes where only one of you holds the keys", async () => {
    await mutualSetup();
    globalThis.store.wearers = {};
    await inChat(() => incoming("!gag", "7", { channel_id: "900", mentions: [] }));
    assert.ok(state.getState().soft.length > 0, "your keyholder's command still works in your chat");
    state.setState(types.emptyState());
    globalThis.store.wearers = { 7: Date.now() };
    globalThis.store.keyholders = {};
    await typedHere("!gag", "mut4");
    assert.ok(globalThis.toasts.every(t => !/hold each other's keys/.test(t)));
});
// ---- V10.2: saying hello, and stopping ----
await test("v102: when you start collared, your keyholders' plugins are invited, once a week", async () => {
    await linkSetup();
    globalThis.store.peerHello = true;
    globalThis.store.peerHelloAt = {};
    peerRt.autoHello();
    await pause(30);
    assert.deepEqual(framesIn("900").map(f => f.t), ["hello"]);
    assert.equal(postsTo("900")[0].body.flags, 4096);
    assert.ok(globalThis.store.peerHelloAt["7"] > 0);
    sent.length = 0;
    peerRt.autoHello();
    await pause(30);
    assert.equal(postsTo("900").length, 0, "not again this week");
    globalThis.store.peerHelloAt = { 7: Date.now() - 8 * 24 * HOUR };
    peerRt.autoHello();
    await pause(30);
    assert.equal(postsTo("900").length, 1, "next week, yes");
    linkEnd();
});
await test("v102: nothing is said when nothing is worn, or when it is switched off, or to somebody who already asked", async () => {
    await linkSetup();
    Object.assign(globalThis.store, { peerHello: true, peerHelloAt: {} });
    state.setState(types.emptyState());
    peerRt.autoHello();
    state.setState(lookedAt());
    globalThis.store.peerHello = false;
    peerRt.autoHello();
    globalThis.store.peerHello = true;
    globalThis.store.peerShare = "off";
    peerRt.autoHello();
    globalThis.store.peerShare = "everything";
    linkFrom("7", { t: "ask", id: "h1" });
    await wait();
    sent.length = 0;
    peerRt.autoHello();
    await pause(30);
    assert.equal(postsTo("900").length, 0, JSON.stringify(sent));
    linkEnd();
});
await test("v102: switching sharing off tells those who asked, and no more is sent", async () => {
    await linkSetup();
    linkFrom("7", { t: "ask", id: "o1" });
    await pause(30);
    sent.length = 0;
    globalThis.store.peerShare = "off";
    peerRt.peerTick();
    await pause(40);
    assert.deepEqual(framesIn("900").map(f => f.t), ["bye"]);
    sent.length = 0;
    state.setState({ ...state.getState(), restraints: { ...state.getState().restraints, hood: true } });
    await pause(40);
    assert.equal(postsTo("900").length, 0);
    linkEnd();
});
await test("v102: a keyholder removed in the settings is told too", async () => {
    await linkSetup();
    linkFrom("7", { t: "ask", id: "o2" });
    await pause(30);
    sent.length = 0;
    globalThis.store.keyholders = {};
    peerRt.peerTick();
    await pause(40);
    assert.deepEqual(framesIn("900").map(f => f.t), ["bye"]);
    linkEnd();
});
// ---- V10.2: review fixes ----
await test("v102: an old-style collar card doesn't wipe out what the link told you, but 'Collar off' does", async () => {
    await linkSetup();
    globalThis.store.wearers = { 8: Date.now() };
    const look = peer.lookOf(lookedAt(), Date.now(), "everything");
    linkFrom("8", { t: "look", id: "", look }, "910");
    assert.ok(globalThis.store.heldCollars["8"].look);
    plugin.flux.MESSAGE_CREATE({ message: { id: String(++id), channel_id: "910", content: "Collar on.\n**Collar** held by <@1> (leather)", author: { id: "8" }, type: 0 } });
    assert.ok(globalThis.store.heldCollars["8"].look, "the whole look is kept");
    plugin.flux.MESSAGE_CREATE({ message: { id: String(++id), channel_id: "910", content: "Collar off.", author: { id: "8" }, type: 0 } });
    assert.equal(globalThis.store.heldCollars["8"], undefined, "a collar that came off is gone");
    linkEnd();
});
await test("v102: an invitation makes one ask now and then, however often it comes", async () => {
    await linkSetup();
    globalThis.friends = ["8"];
    for (let i = 0; i < 4; i++) linkFrom("8", { t: "hello" }, "910");
    await wait();
    assert.equal(framesIn("910").length, 1);
    linkEnd();
});
await test("v102: seeing somebody you hold speak anywhere refreshes an old look, once in a while", async () => {
    await linkSetup();
    globalThis.store.wearers = { 8: Date.now() };
    plugin.flux.MESSAGE_CREATE({ message: { id: String(++id), channel_id: "100", content: "hello everyone", author: { id: "8" }, type: 0, mentions: [] } });
    await pause(20);
    assert.deepEqual(framesIn("910").map(f => f.t), ["ask"]);
    plugin.flux.MESSAGE_CREATE({ message: { id: String(++id), channel_id: "100", content: "and again", author: { id: "8" }, type: 0, mentions: [] } });
    await pause(20);
    assert.equal(framesIn("910").length, 1, "not on every message");
    // somebody you don't hold is left alone
    sent.length = 0;
    plugin.flux.MESSAGE_CREATE({ message: { id: String(++id), channel_id: "100", content: "hi", author: { id: "9" }, type: 0, mentions: [] } });
    await pause(20);
    assert.equal(sent.filter(s => s.m === "post").length, 0);
    globalThis.store.peerAsk = false;
    globalThis.store.wearers = { 8: Date.now(), 7: Date.now() };
    plugin.flux.MESSAGE_CREATE({ message: { id: String(++id), channel_id: "100", content: "hi", author: { id: "7" }, type: 0, mentions: [] } });
    await pause(20);
    assert.equal(sent.filter(s => s.m === "post").length, 0, "switched off");
    linkEnd();
});
// ---- V10.2: not a burst ----
await test("v102: invitations go out a few at a time, spaced, never to your second account", async () => {
    await linkSetup();
    Object.assign(peerRt.peerTuning, { helloGapMs: 15 });
    const alt = "55555555555555555";
    Object.assign(globalThis.store, { peerHello: true, peerHelloAt: {}, alertAccount: alt,
        keyholders: { 7: types.DEFAULT_PERMISSIONS, 11: types.DEFAULT_PERMISSIONS, 12: types.DEFAULT_PERMISSIONS, 13: types.DEFAULT_PERMISSIONS, 14: types.DEFAULT_PERMISSIONS, [alt]: types.DEFAULT_PERMISSIONS } });
    globalThis.dmOf = { 7: "900", 11: "911", 12: "912", 13: "913", 14: "914", [alt]: "955" };
    peerRt.autoHello();
    await pause(5);
    const first = sent.filter(s => s.m === "post").length;
    assert.ok(first <= 1, "one at a time: " + first);
    await pause(120);
    const posts = sent.filter(s => s.m === "post");
    assert.equal(posts.length, 3, "three per start: " + posts.length);
    assert.ok(!posts.some(p => p.url.includes("955")), "not the second account");
    assert.equal(Object.keys(globalThis.store.peerHelloAt).length, 3, "only those it wrote to are marked");
    sent.length = 0;
    peerRt.autoHello();
    await pause(120);
    assert.equal(sent.filter(s => s.m === "post").length, 2, "the rest, next time");
    globalThis.store.alertAccount = "";
    linkEnd();
});
await test("v102: a link message that can't be deleted is tried again, and the reason is logged", async () => {
    await linkSetup();
    Object.assign(peerRt.peerTuning, { retryMs: 5 });
    const real = globalThis.rest.del;
    let tries = 0;
    globalThis.rest.del = data => (++tries === 1 ? (sent.push({ m: "del", ...data }), Promise.reject({ status: 429 })) : real(data));
    try {
        linkFrom("7", { t: "ask", id: "d1" });
        await pause(80);
        assert.equal(sent.filter(s => s.m === "del").length, 2, JSON.stringify(sent.map(s => s.m)));
    } finally {
        globalThis.rest.del = real;
    }
    linkEnd();
});
// ---- V10.2: an invitation never changes who you hold keys for ----
await test("v102: a friend's invitation draws their collar but never makes them somebody you hold", async () => {
    await linkSetup();
    globalThis.friends = ["8"];
    linkFrom("8", { t: "hello" }, "910");
    await wait();
    const [ask] = framesIn("910");
    assert.equal(ask.t, "ask");
    const look = peer.lookOf(lookedAt(), Date.now(), "everything");
    linkFrom("8", { t: "look", id: ask.id, look }, "910");
    assert.ok(globalThis.store.heldCollars["8"], "what they shared is drawn");
    assert.deepEqual(globalThis.store.wearers, {}, "but your commands in their chat still mean what they meant");
    // and what they push later is still taken, since you accepted them once
    linkFrom("8", { t: "look", id: "", look: peer.lookOf(lookedAt({ accessories: ["tail"] }), Date.now(), "everything") }, "910");
    assert.deepEqual(globalThis.store.heldCollars["8"].look.a, ["tail"]);
    assert.deepEqual(globalThis.store.wearers, {});
    linkEnd();
});
await test("v102: only a press of the button makes somebody you hold", async () => {
    await linkSetup();
    peerRt.askLook("8", true);
    await wait();
    linkFrom("8", { t: "look", id: framesIn("910")[0].id, look: peer.lookOf(lookedAt(), Date.now(), "everything") }, "910");
    assert.ok("8" in globalThis.store.wearers);
    linkEnd();
});
// ---- V10.3: the link log ----
await test("v103: the link log keeps the latest entries and reads them in words", () => {
    let log = [];
    for (let i = 0; i < 130; i++) log = peer.addLink(log, { at: NOW + i, dir: "sent", kind: "ask", who: "8" });
    assert.equal(log.length, 100);
    assert.equal(log[0].at, NOW + 30);
    const name = id => ({ 8: "Kit" })[id] ?? id;
    assert.equal(peer.linkLine({ at: NOW, dir: "sent", kind: "ask", who: "8" }, name), "↑ ask to Kit");
    assert.equal(peer.linkLine({ at: NOW, dir: "got", kind: "look", who: "8", note: "kept" }, name), "↓ look from Kit (kept)");
    assert.equal(peer.linkLine({ at: NOW, dir: "got", kind: "ask", who: "9", note: "ignored: not a keyholder" }, name), "↓ ask from 9 (ignored: not a keyholder)");
});
await test("v103: everything the link sends and hears is written down, with why when it was ignored", async () => {
    await linkSetup();
    linkFrom("7", { t: "ask", id: "g1" });
    linkFrom("8", { t: "ask", id: "g2" }, "910");
    await pause(20);
    const log = peerRt.getLinkLog().map(e => `${e.dir} ${e.kind} ${e.who}${e.note ? " " + e.note : ""}`);
    assert.ok(log.includes("got ask 7"), JSON.stringify(log));
    assert.ok(log.includes("sent look 7"), JSON.stringify(log));
    assert.ok(log.some(line => line.startsWith("got ask 8 ignored")), JSON.stringify(log));
    assert.ok(peerRt.getLinkLog().every(entry => entry.at > 0));
    peerRt.clearLinkLog();
    assert.deepEqual(peerRt.getLinkLog(), []);
    linkEnd();
});
// ---- V10.3: the keyholder dashboard and the pair panel ----
await test("v103: the dashboard lists who you hold, freshest first, with what is known and who is paired", () => {
    const look = peer.lookOf(lookedAt(), NOW, "everything");
    const held = { 8: { level: "steel", until: NOW + 1000, look, at: NOW - 5 * MINUTE }, 9: { level: "leather", until: NOW + 1000 }, 10: { level: "steel", until: NOW + 1000, look, at: NOW - 3 * HOUR } };
    const rows = peer.wearerRows({ 8: 1, 9: 1, 10: 1, 11: 1 }, held, ["10"], NOW);
    assert.deepEqual(rows.map(r => r.id), ["8", "10", "9", "11"], "freshest first, never synced last");
    assert.equal(rows[0].mutual, false);
    assert.equal(rows[1].mutual, true, "they hold your keys too");
    assert.equal(rows[0].stale, false);
    assert.equal(rows[1].stale, true, "three hours is old");
    assert.match(rows[0].summary, /steel/);
    assert.match(rows[2].summary, /collar only/);
    assert.equal(rows[3].summary, "Not synced yet");
    assert.equal(rows[3].at, undefined);
});
await test("v103: syncing everybody asks the stalest first, a few at a time", () => {
    const rows = peer.wearerRows({ 1: 1, 2: 1, 3: 1, 4: 1, 5: 1 }, { 1: { at: NOW - HOUR }, 2: { at: NOW - 5 * MINUTE }, 3: { at: NOW - 2 * HOUR }, 4: { at: NOW } }, [], NOW);
    assert.deepEqual(peer.syncAllTargets(rows, 3), ["5", "3", "1"], "never synced, then the oldest");
    assert.deepEqual(peer.syncAllTargets(rows, 1), ["5"]);
    assert.equal(peer.syncAllTargets(rows, 9, false).length, 5, "a press of the button asks everybody, fresh or not");
});
await test("v103: 'Sync all' asks each wearer one after the other, and says how many", async () => {
    await linkSetup();
    Object.assign(peerRt.peerTuning, { helloGapMs: 10 });
    Object.assign(globalThis.channels, { 911: { type: 1, recipients: ["11"] }, 912: { type: 1, recipients: ["12"] }, 913: { type: 1, recipients: ["13"] }, 914: { type: 1, recipients: ["14"] } });
    globalThis.dmOf = { 8: "910", 11: "911", 12: "912", 13: "913", 14: "914" };
    globalThis.store.wearers = { 8: 1, 11: 1, 12: 1, 13: 1, 14: 1 };
    const count = peerRt.syncAll();
    assert.equal(count, 3, "no more than three at once");
    await pause(5);
    assert.ok(sent.filter(s => s.m === "post").length <= 1, "one at a time");
    await pause(80);
    assert.equal(sent.filter(s => s.m === "post").length, 3);
    for (const id of [911, 912, 913, 914]) delete globalThis.channels[id];
    linkEnd();
});
// ---- V10.3: the keyholder circle ----
const CIRCLE = "123456789012345678", ALT55 = "55555555555555555";
const circleSetup = async () => {
    await linkSetup();
    globalThis.channels[CIRCLE] = { type: 3 };
    const perms = (release) => ({ ...types.DEFAULT_PERMISSIONS, release });
    Object.assign(globalThis.store, { circleChannel: CIRCLE, alertAccount: ALT55, keyholders: { 7: perms(true), 11: perms(false), 12: perms(true), [ALT55]: perms(true) } });
    sent.length = 0;
};
const circleEnd = () => {
    delete globalThis.channels[CIRCLE];
    Object.assign(globalThis.store, { circleChannel: "", alertAccount: "" });
    linkEnd();
};
await test("v103: with a circle set, a line for one keyholder goes to the circle and pings all of them, not your second account", async () => {
    await circleSetup();
    assert.equal(engine.sendPlain("7", "[Voicebox] The obedience ring filled."), true);
    await wait();
    assert.equal(postsTo("900").length, 0, "no private message as well");
    const posts = postsTo(CIRCLE);
    assert.equal(posts.length, 1);
    assert.deepEqual(posts[0].body.allowed_mentions.users.sort(), ["11", "12", "7"]);
    assert.match(posts[0].body.content, /<@7> <@11> <@12> .*The obedience ring filled\./);
    assert.ok(!posts[0].body.content.includes(ALT55));
    circleEnd();
});
await test("v103: an unknown or empty circle changes nothing", async () => {
    await circleSetup();
    globalThis.store.circleChannel = "999999999999999999";
    assert.equal(engine.sendPlain("7", "[Voicebox] one"), true);
    globalThis.store.circleChannel = "";
    assert.equal(engine.sendPlain("7", "[Voicebox] two"), true);
    await wait();
    assert.equal(postsTo(CIRCLE).length, 0);
    assert.equal(postsTo("900").length, 2, "they go to the keyholder's own chat, as before");
    circleEnd();
});
await test("v103: asking for mercy goes to the circle too, pinging those who may release you", async () => {
    await circleSetup();
    state.setState(liveFull());
    const answer = engine.askMercy();
    await wait();
    assert.match(answer, /Asked/);
    const posts = postsTo(CIRCLE);
    assert.equal(posts.length, 1, JSON.stringify(sent.map(s => s.url)));
    assert.deepEqual(posts[0].body.allowed_mentions.users.sort(), ["12", "7"]);
    assert.match(posts[0].body.content, /mercy/);
    assert.match(posts[0].body.content, /mention me/i);
    circleEnd();
});
await test("v103: the circle is a setting of your own", () => {
    assert.equal(ownSettings.OWN_SETTINGS.circleChannel.kind, "words");
    assert.equal(globalThis.def.circleChannel.default, "");
});
// ---- V10.3: the update check ----
await test("v103: a version is read out of the plugin's own source, and compared as numbers", () => {
    assert.equal(update.readVersion('export const MINUTE = 1;\nexport const VERSION = "10.4";\n'), "10.4");
    assert.equal(update.readVersion('export const VERSION = "11";'), "11");
    assert.equal(update.readVersion("nothing here"), null);
    assert.equal(update.readVersion('export const VERSION = "10.4"; // <script>'), "10.4");
    assert.equal(update.isNewer("10.10", "10.9"), true, "ten is more than nine");
    assert.equal(update.isNewer("10.2", "10.2"), false);
    assert.equal(update.isNewer("10.1", "10.2"), false);
    assert.equal(update.isNewer("11", "10.9"), true);
    assert.equal(update.isNewer("10.2.1", "10.2"), true);
    assert.equal(update.isNewer("garbage", "10.2"), false);
});
await test("v103: the update line says what is known, in words", () => {
    assert.match(update.updateLine("10.3", undefined, undefined, NOW), /not checked yet/i);
    assert.match(update.updateLine("10.3", "10.3", NOW - 2 * HOUR, NOW), /up to date.*2h/i);
    assert.match(update.updateLine("10.3", "10.4", NOW - HOUR, NOW), /V10\.4 is out/);
    assert.match(update.updateLine("10.3", "10.4", NOW - HOUR, NOW), /UPDATING\.md/);
});
await test("v103: the check asks once a day, tells you once per new version, and can be switched off", async () => {
    await linkSetup();
    Object.assign(globalThis.store, { updateCheck: true, updateInfo: {} });
    globalThis.alerts.length = 0;
    globalThis.updateAnswer = { version: "99.0" };
    globalThis.updateCalls = 0;
    const line = await updateRt.checkUpdate(false);
    assert.match(line, /V99\.0 is out/);
    assert.equal(globalThis.updateCalls, 1);
    assert.ok(globalThis.alerts.some(a => /Update/.test(a)), JSON.stringify(globalThis.alerts));
    assert.equal(globalThis.store.updateInfo.latest, "99.0");
    // again at once: not asked, not told again
    globalThis.alerts.length = 0;
    await updateRt.checkUpdate(false);
    assert.equal(globalThis.updateCalls, 1, "once a day");
    assert.equal(globalThis.alerts.length, 0);
    // a press of the button asks now, but doesn't tell what it told
    await updateRt.checkUpdate(true);
    assert.equal(globalThis.updateCalls, 2);
    assert.equal(globalThis.alerts.length, 0, "told once per version");
    // off: no call at all
    globalThis.store.updateCheck = false;
    globalThis.store.updateInfo = {};
    await updateRt.checkUpdate(false);
    assert.equal(globalThis.updateCalls, 2);
    // a failed check says so and keeps what was known
    globalThis.store.updateCheck = true;
    globalThis.updateAnswer = { error: "no answer in time" };
    assert.match(await updateRt.checkUpdate(true), /couldn't check|no answer/i);
    globalThis.updateAnswer = undefined;
    linkEnd();
});
await test("v103: the check is a setting of your own and the address is fixed", () => {
    assert.equal(ownSettings.OWN_SETTINGS.updateCheck.kind, "switch");
    assert.equal(update.UPDATE_URL, "https://raw.githubusercontent.com/MinVT-dev/Voicebox/main/core/types.ts");
});
// ---- V10.3: all settings, searched, starred and kept as setups ----
await test("v103: settings are found by name or by what they say, starred ones first, the rest by group", () => {
    const say = key => ({ peerShare: "Link: what my keyholders' plugins may see of me", circleChannel: "Keyholder circle: a shared chat", intensity: "How strong the gag is" })[key] ?? "";
    const all = ownSettings.settingsView("", [], say);
    assert.deepEqual(all.starred, []);
    assert.deepEqual(all.groups.map(g => g.group), [...ownSettings.SETTING_GROUPS].filter(g => all.groups.some(x => x.group === g)), "in the order of the groups");
    assert.ok(all.groups.flatMap(g => g.keys).includes("peerShare"));
    const found = ownSettings.settingsView("keyholders' plugins", [], say);
    assert.deepEqual(found.groups.flatMap(g => g.keys), ["peerShare"], "found by what it says");
    assert.deepEqual(ownSettings.settingsView("CIRCLE", [], say).groups.flatMap(g => g.keys), ["circleChannel"], "by name or words, in any case");
    assert.deepEqual(ownSettings.settingsView("link plugins", [], say).groups.flatMap(g => g.keys), ["peerShare"], "every word has to be somewhere");
    const starred = ownSettings.settingsView("", ["intensity", "nonsense", "peerShare"], say);
    assert.deepEqual(starred.starred, ["intensity", "peerShare"], "in the order starred, unknown ones dropped");
    assert.ok(!starred.groups.flatMap(g => g.keys).includes("intensity"), "not listed twice");
    assert.deepEqual(ownSettings.settingsView("strong", ["peerShare"], say).starred, [], "a star that doesn't match the search stays out of it");
});
await test("v103: a star goes on and off, and only on a real setting", () => {
    assert.deepEqual(ownSettings.toggleStar([], "intensity"), ["intensity"]);
    assert.deepEqual(ownSettings.toggleStar(["intensity", "peerShare"], "intensity"), ["peerShare"]);
    assert.deepEqual(ownSettings.toggleStar(["intensity"], "nonsense"), ["intensity"]);
    assert.equal(ownSettings.toggleStar(Array.from({ length: 40 }, (_, i) => "intensity" + i), "peerShare").length, 40, "no more than forty");
});
await test("v103: a setting changed from the panel follows the same rules as one changed by chat", async () => {
    await linkSetup();
    const change = ownerRt.changeSetting;
    assert.deepEqual([change("peerShare", "collar").ok, globalThis.store.peerShare], [true, "collar"]);
    assert.match(change("peerShare", "collar").text, /now/);
    const bad = change("intensity", String(types.MAX_INTENSITY + 1));
    assert.equal(bad.ok, false);
    assert.match(bad.text, /1 to/);
    assert.equal(change("nonsense", "on").ok, false);
    assert.equal(change("safeword", "off").ok, false, "the safeword has its own switch");
    // sealed: tighter only
    Object.assign(globalThis.store, { sealedSwitches: true, blockLinks: true });
    state.setState(liveFull());
    engine.holdSeal();
    assert.equal(change("blockLinks", "off").ok, false);
    assert.match(change("blockLinks", "off").text, /Sealed/);
    assert.equal(globalThis.store.blockLinks, true);
    state.setState(types.emptyState());
    engine.holdSeal();
    globalThis.store.sealedSwitches = false;
    assert.equal(change("blockLinks", "off").ok, true);
    globalThis.store.peerShare = "everything";
    linkEnd();
});
await test("v103: a whole setup is saved under a name, listed, put back and taken away", async () => {
    await linkSetup();
    globalThis.store.modes = {};
    globalThis.store.peerShare = "collar";
    assert.match(ownerRt.saveBundleAs("quiet-evening"), /saved/);
    globalThis.store.peerShare = "off";
    assert.deepEqual(Object.keys(globalThis.store.modes), ["quiet-evening"]);
    assert.match(ownerRt.saveBundleAs("a b/c"), /letters/i, "a name is plain");
    const back = ownerRt.applyBundle("quiet-evening");
    assert.ok(back.changed >= 1);
    assert.equal(globalThis.store.peerShare, "collar");
    assert.match(ownerRt.deleteBundleNamed("quiet-evening"), /deleted/);
    assert.deepEqual(globalThis.store.modes, {});
    assert.match(ownerRt.deleteBundleNamed("nothing"), /No bundle/);
    for (let i = 0; i < 8; i++) ownerRt.saveBundleAs("setup" + i);
    assert.match(ownerRt.saveBundleAs("onemore"), /room for 8/);
    globalThis.store.modes = {};
    globalThis.store.peerShare = "everything";
    linkEnd();
});
// ---- V10.3: Home Assistant scenes ----
await test("v103: scenes are read from a short list, and only real scenes", () => {
    assert.deepEqual(conn.parseScenes("locked=scene.red_room, free=scene.normal, bogus=scene.x, collared=script.unlock, gagged = scene.Dim"), { locked: "scene.red_room", free: "scene.normal", gagged: "scene.dim" });
    assert.deepEqual(conn.parseScenes(""), {});
    assert.deepEqual(conn.parseScenes(undefined), {});
    const request = conn.haSceneRequest("http://homeassistant.local:8123", HA_TOKEN, "scene.red_room");
    assert.equal(request.url, "http://homeassistant.local:8123/api/services/scene/turn_on");
    assert.deepEqual(JSON.parse(request.body), { entity_id: "scene.red_room" });
    assert.equal(conn.haSceneRequest("http://homeassistant.local:8123", HA_TOKEN, "script.unlock_doors"), null);
    assert.equal(conn.haSceneRequest("http://homeassistant.local:8123", "short", "scene.red_room"), null);
    assert.ok(addonCore.allowedUrl("homeassistant", "http://homeassistant.local:8123/api/services/scene/turn_on"));
    assert.equal(addonCore.allowedUrl("homeassistant", "http://homeassistant.local:8123/api/services/scene/create"), null);
    assert.equal(addonCore.allowedUrl("homeassistant", "http://homeassistant.local:8123/api/services/script/turn_on"), null);
});
await test("v103: a scene is switched on when what is on you changes, for an admin's token only", async () => {
    await addonRoom({ addonHa: true, addonHaUrl: "http://homeassistant.local:8123", addonHaToken: HA_TOKEN, addonHaScenes: "collared=scene.pink_room, free=scene.normal, locked=script.nope" });
    addonAnswer = () => ({ status: 200, text: "" });
    await addonRt.checkHa();
    const scenes = () => addonCalls.filter(c => c.req.url.endsWith("/api/services/scene/turn_on")).map(c => JSON.parse(c.req.body).entity_id);
    // where you start from: free
    state.setState(types.emptyState());
    await later(40);
    addonCalls.length = 0;
    state.setState({ ...V8_COLLAR() });
    await later(40);
    assert.deepEqual(scenes(), ["scene.pink_room"]);
    state.setState({ ...state.getState(), petName: "Kit" });
    await later(40);
    assert.deepEqual(scenes(), ["scene.pink_room"], "only when the look changes, not on every change");
    state.setState(types.emptyState());
    await later(40);
    assert.deepEqual(scenes(), ["scene.pink_room", "scene.normal"]);
    // a lock mapped to something that isn't a scene does nothing
    state.setState(liveFull());
    await later(40);
    assert.deepEqual(scenes(), ["scene.pink_room", "scene.normal"]);
    // a token that isn't an admin's, or no scenes listed: nothing at all
    state.setState(types.emptyState());
    addonAnswer = (id, req) => ({ status: req.url.endsWith("/api/error_log") ? 401 : 200, text: "" });
    await addonRt.checkHa();
    addonCalls.length = 0;
    state.setState({ ...V8_COLLAR() });
    await later(40);
    assert.equal(scenes().length, 0, "not an admin");
    Object.assign(globalThis.store, ADDON_OFF);
});
// ---- V10.3.1: version nudge, group chat link, gag of the day, wearing in, setup codes, readout and report ----
await test("v1031: a version is read only as digits and dots, and a note says who is older", () => {
    assert.equal(update.cleanVersion("10.3.1"), "10.3.1");
    assert.equal(update.cleanVersion("10.3.1<script>"), undefined);
    assert.equal(update.cleanVersion(10), undefined);
    assert.equal(update.versionNote("10.2", "10.3.1"), "their plugin is older (V10.2), so some things may not sync");
    assert.equal(update.versionNote("10.4", "10.3.1"), "their plugin is newer (V10.4)");
    assert.equal(update.versionNote("10.3.1", "10.3.1"), "");
    assert.equal(update.versionNote(undefined, "10.3.1"), "");
    assert.equal(update.versionNote("nonsense", "10.3.1"), "");
    assert.ok(update.isNewer("10.3.1", "10.3"), "a third number counts");
    assert.ok(!update.isNewer("10.3", "10.3.1"));
});
await test("v1031: frames carry the version, and one that is not a version is dropped", () => {
    const ask = peer.decodeFrame(peer.encodeFrame({ t: "ask", id: "a1", ver: "10.3.1" }));
    assert.deepEqual(ask, { t: "ask", id: "a1", ver: "10.3.1" });
    assert.deepEqual(peer.decodeFrame(peer.encodeFrame({ t: "ask", id: "a1", ver: "x<b>y" })), { t: "ask", id: "a1" });
    assert.deepEqual(peer.decodeFrame(peer.encodeFrame({ t: "hello", ver: "10.2" })), { t: "hello", ver: "10.2" });
    assert.deepEqual(peer.decodeFrame(peer.encodeFrame({ t: "hello" })), { t: "hello" }, "an older plugin's frame still reads");
    assert.equal(peer.decodeFrame(peer.encodeFrame({ t: "look", id: "", look: null, ver: "10.3.1" })).ver, "10.3.1");
});
await test("v1031: the dashboard rows say when somebody's plugin is older", () => {
    const rows = peer.wearerRows({ 8: 1, 9: 1 }, {}, [], NOW, { 8: "10.2", 9: "10.3.1" }, "10.3.1");
    const by = Object.fromEntries(rows.map(r => [r.id, r]));
    assert.match(by["8"].versionNote, /older \(V10\.2\)/);
    assert.equal(by["8"].version, "10.2");
    assert.equal(by["9"].versionNote, "");
    assert.equal(peer.wearerRows({ 8: 1 }, {}, [], NOW)[0].versionNote, "", "nothing known, nothing said");
});
await test("v1031: the plugin sends its version and remembers a keyholder's, but never a stranger's", async () => {
    await linkSetup();
    globalThis.store.peerVersions = {};
    linkFrom("7", { t: "ask", id: "v1", ver: "10.2" });
    linkFrom("8", { t: "ask", id: "v2", ver: "10.2" }, "910");
    await wait();
    assert.equal(framesIn("900")[0].ver, types.VERSION, "what it sends says which version sent it");
    assert.deepEqual(globalThis.store.peerVersions, { 7: "10.2" }, "somebody you aren't tied to is not remembered");
    linkEnd();
});
await test("v1031: a group chat is fit for a look only when everybody in it is a keyholder", () => {
    assert.equal(peer.groupTrusted(["7", "8"], ["7", "8", "9"]), true);
    assert.equal(peer.groupTrusted(["7", "55"], ["7", "8"]), false);
    assert.equal(peer.groupTrusted(["7", "55"], ["7"], ["55"]), true, "your second account counts");
    assert.equal(peer.groupTrusted([], ["7"]), false);
    assert.equal(peer.groupTrusted(undefined, ["7"]), false);
});
await test("v1031: a keyholder's question in a group of keyholders is answered there; with a stranger in it, it is not", async () => {
    await linkSetup();
    Object.assign(globalThis.channels, { 920: { type: 3, recipients: ["7"] }, 921: { type: 3, recipients: ["7", "55"] } });
    linkFrom("7", { t: "ask", id: "g1" }, "921");
    await wait();
    assert.equal(sent.length, 0, "somebody in it isn't a keyholder, so nothing is said");
    assert.ok(peerRt.getLinkLog().some(e => /isn't a keyholder/.test(e.note ?? "")));
    linkFrom("7", { t: "ask", id: "g2" }, "920");
    await wait();
    const [answer] = framesIn("920");
    assert.equal(answer.t, "look");
    assert.equal(answer.id, "g2");
    assert.equal(postsTo("920")[0].body.flags, 4096);
    // a stranger in the group can't ask, even in a group of keyholders
    sent.length = 0;
    await pause(20);
    linkFrom("55", { t: "ask", id: "g3" }, "920");
    await wait();
    assert.equal(sent.length, 0);
    delete globalThis.channels[920];
    delete globalThis.channels[921];
    linkEnd();
});
await test("v1031: opening a group with somebody you hold asks once for all of them, and answers are kept", async () => {
    await linkSetup();
    Object.assign(globalThis.channels, { 922: { type: 3, recipients: ["8", "9"] } });
    globalThis.store.wearers = { 8: Date.now() };
    globalThis.channel = "922";
    plugin.flux.CHANNEL_SELECT({ channelId: "922" });
    await pause(20);
    const [ask] = framesIn("922");
    assert.equal(ask.t, "ask");
    plugin.flux.CHANNEL_SELECT({ channelId: "100" });
    plugin.flux.CHANNEL_SELECT({ channelId: "922" });
    await pause(20);
    assert.equal(framesIn("922").length, 1, "not again so soon");
    const look = peer.lookOf(lookedAt(), Date.now(), "everything");
    linkFrom("9", { t: "look", id: ask.id, look }, "922");
    assert.deepEqual(globalThis.store.heldCollars, {}, "somebody you don't hold isn't kept");
    linkFrom("8", { t: "look", id: ask.id, look }, "922");
    assert.ok(globalThis.store.heldCollars["8"], "the one you hold answered");
    assert.deepEqual(Object.keys(globalThis.store.wearers), ["8"], "nobody is added to those you hold by an answer");
    // a group with nobody you hold in it is left alone
    sent.length = 0;
    globalThis.store.wearers = {};
    globalThis.store.heldCollars = {};
    Object.assign(globalThis.channels, { 923: { type: 3, recipients: ["9", "10"] } });
    plugin.flux.CHANNEL_SELECT({ channelId: "923" });
    await pause(20);
    assert.equal(sent.filter(s => s.m === "post").length, 0);
    globalThis.channel = undefined;
    delete globalThis.channels[922];
    delete globalThis.channels[923];
    linkEnd();
});
await test("v1031: one invitation in the circle covers the keyholders in it", async () => {
    await linkSetup();
    Object.assign(globalThis.channels, { 920: { type: 3, recipients: ["7"] } });
    Object.assign(globalThis.store, { circleChannel: "920", peerHello: true, peerHelloAt: {} });
    peerRt.autoHello();
    await pause(40);
    assert.deepEqual(framesIn("920").map(f => f.t), ["hello"]);
    assert.equal(framesIn("900").length, 0, "not one in each direct chat as well");
    assert.ok(globalThis.store.peerHelloAt["7"] > 0, "and they count as invited");
    // a circle with a stranger in it is not used
    sent.length = 0;
    globalThis.store.peerHelloAt = {};
    globalThis.channels[920].recipients = ["7", "55"];
    peerRt.autoHello();
    await pause(40);
    assert.equal(framesIn("920").length, 0);
    assert.deepEqual(framesIn("900").map(f => f.t), ["hello"], "the direct chat is used instead");
    globalThis.store.circleChannel = "";
    delete globalThis.channels[920];
    linkEnd();
});

// wearing a gag in
const SOFT5 = (extra = {}) => ({ ...types.emptyState(), soft: [{ scope: { kind: "everywhere" }, layers: ["ball"], intensity: 5, ...extra }] });
await test("v1031: wearing in counts whole steps and stops at the top", () => {
    assert.equal(adapt.wearSteps("off", 4, NOW - 99 * HOUR, NOW), 0);
    assert.equal(adapt.wearSteps("clearer", 4, NOW - 9 * HOUR, NOW), -2);
    assert.equal(adapt.wearSteps("tighter", 4, NOW - 9 * HOUR, NOW), 2);
    assert.equal(adapt.wearSteps("tighter", 4, NOW - 999 * HOUR, NOW), 10);
    assert.equal(adapt.wearSteps("clearer", 0, NOW - 9 * HOUR, NOW), 0, "no hours, no steps");
    assert.equal(adapt.wearSteps("clearer", 4, undefined, NOW), 0);
});
await test("v1031: the clock starts when a gag goes on and starts again when it is a different one", () => {
    const none = types.emptyState();
    assert.equal(adapt.trackWear(none, "clearer", 4, NOW), none, "nothing worn, nothing to say");
    const on = adapt.trackWear(SOFT5(), "clearer", 4, NOW);
    assert.equal(on.gagSince, NOW);
    assert.equal(on.wearSteps, undefined);
    assert.equal(adapt.trackWear(on, "clearer", 4, NOW + HOUR), on, "the same state when nothing changed");
    const later = adapt.trackWear(on, "clearer", 4, NOW + 9 * HOUR);
    assert.equal(later.gagSince, NOW);
    assert.equal(later.wearSteps, -2);
    const other = adapt.trackWear({ ...later, soft: [{ scope: { kind: "everywhere" }, layers: ["bit"], intensity: 5 }] }, "clearer", 4, NOW + 10 * HOUR);
    assert.equal(other.gagSince, NOW + 10 * HOUR, "a different gag starts again");
    assert.equal(other.wearSteps, undefined);
    const off = adapt.trackWear(later, "off", 4, NOW + 9 * HOUR);
    assert.equal(off.wearSteps, undefined, "switched off, nothing is added");
    const gone = adapt.trackWear(later, "clearer", 4, NOW + 20 * HOUR);
    assert.ok(gone.wearSteps < -2);
    assert.equal(adapt.trackWear({ ...later, soft: [] }, "clearer", 4, NOW + 11 * HOUR).gagSince, undefined, "taken off, the clock stops");
});
await test("v1031: a worn-in gag is clearer or tighter, but a lock is never made looser", () => {
    const soft = SOFT5();
    const gag = soft.soft[0];
    assert.equal(events.wornGag({ ...soft, wearSteps: -2 }, gag, false, NOW).intensity, 3, "your own casual gag gets clearer");
    assert.equal(events.wornGag({ ...soft, wearSteps: 2 }, gag, false, NOW).intensity, 7);
    assert.equal(events.wornGag({ ...soft, wearSteps: -2 }, gag, true, NOW).intensity, 5, "a lock stays as strong as it was set");
    assert.equal(events.wornGag({ ...soft, wearSteps: 2 }, gag, true, NOW).intensity, 7, "but it may get tighter");
    assert.equal(events.wornGag({ ...soft, wearSteps: -9 }, gag, false, NOW).intensity, 1, "never below the lightest");
    assert.equal(events.wornGag({ ...soft, wearSteps: 9 }, gag, false, NOW).intensity, 10, "never above the strongest");
    assert.equal(events.wornGag(soft, gag, false, NOW).intensity, 5, "no steps, no change");
});

// the gag of the day
const seqRng = values => { let i = 0; return () => values[i++ % values.length]; };
await test("v1031: the gag of the day comes from your list, within your strengths", () => {
    const known = ["ball", "bit", "tape", "ring"];
    assert.deepEqual(adapt.pickDayGag(seqRng([0, 0]), ["tape"], known, 2, 4), { layers: ["tape"], intensity: 2 });
    assert.deepEqual(adapt.pickDayGag(seqRng([0.99, 0.99]), ["tape"], known, 2, 4), { layers: ["tape"], intensity: 4 });
    assert.deepEqual(adapt.pickDayGag(seqRng([0.5, 0]), [], known, 1, 1), { layers: ["tape"], intensity: 1 }, "an empty list means any");
    assert.equal(adapt.pickDayGag(seqRng([0, 0]), ["nonsense"], known, 1, 3).layers[0], "ball", "names that aren't gags are ignored");
    assert.equal(adapt.pickDayGag(seqRng([0, 0]), [], [], 1, 3), null);
    // min above max, zero and over-large numbers are brought back into 1 to 10
    for (let i = 0; i < 40; i++) {
        const gag = adapt.pickDayGag(Math.random, [], known, 9, 2);
        assert.equal(gag.intensity, 9, "the weakest wins when the limits cross");
        const wide = adapt.pickDayGag(Math.random, [], known, -5, 99);
        assert.ok(wide.intensity >= 1 && wide.intensity <= 10);
    }
});
await test("v1031: the gag of the day is due once, only with nothing chosen worn and no lock", () => {
    const empty = types.emptyState();
    assert.equal(adapt.dayGagDue(empty, "off", "k"), false);
    assert.equal(adapt.dayGagDue(empty, "daily", "k"), true);
    assert.equal(adapt.dayGagDue({ ...empty, gagDay: "k" }, "daily", "k"), false, "not twice for the same day");
    assert.equal(adapt.dayGagDue(SOFT5(), "daily", "k"), false, "never replaces a gag somebody chose");
    assert.equal(adapt.dayGagDue(SOFT5({ daily: true }), "daily", "k"), true, "yesterday's gag of the day may be replaced");
    assert.equal(adapt.dayGagDue({ ...empty, lock: { id: "x" } }, "daily", "k"), false, "never under a lock");
});
await test("v1031: a daily gag ends at midnight and a start gag stays; a new one takes the place of the old", () => {
    const empty = types.emptyState();
    const daily = adapt.putDayGag(empty, { layers: ["ball"], intensity: 3 }, "daily", "2026-12-19", NOW);
    assert.equal(daily.soft.length, 1);
    assert.deepEqual([daily.soft[0].daily, daily.soft[0].scope.kind, daily.gagDay], [true, "everywhere", "2026-12-19"]);
    const midnight = daily.soft[0].expiresAt;
    assert.ok(midnight > NOW && midnight - NOW <= 25 * HOUR);
    assert.equal(new Date(midnight).getHours(), 0);
    const start = adapt.putDayGag(empty, { layers: ["ball"], intensity: 3 }, "start", "s1", NOW);
    assert.equal(start.soft[0].expiresAt, undefined);
    const again = adapt.putDayGag(daily, { layers: ["bit"], intensity: 2 }, "daily", "2026-12-20", NOW + DAY);
    assert.deepEqual(again.soft.map(g => g.layers[0]), ["bit"], "one gag of the day at a time");
    assert.equal(adapt.dayKey("daily", NOW, 5), adapt.dayKey("daily", NOW + 1000, 6), "the same day, whenever it started");
    assert.equal(adapt.dayKey("start", NOW, 5), "s5");
    assert.notEqual(adapt.dayKey("daily", NOW, 5), adapt.dayKey("daily", NOW + 2 * DAY, 5));
});
await test("v1031: switched on, the plugin puts a gag of the day on itself, and not on top of one you chose", async () => {
    state.setState(types.emptyState());
    Object.assign(globalThis.store, { gagOfDay: "daily", gagOfDayPool: "ball", gagOfDayMin: 2, gagOfDayMax: 2 });
    plugin.stop();
    await plugin.start();
    const day = state.getState().soft.filter(g => g.daily);
    assert.equal(day.length, 1, JSON.stringify(state.getState().soft));
    assert.deepEqual([day[0].layers, day[0].intensity], [["ball"], 2]);
    // restarting the same day does not give another
    const key = state.getState().gagDay;
    plugin.stop();
    await plugin.start();
    assert.equal(state.getState().gagDay, key);
    assert.equal(state.getState().soft.filter(g => g.daily).length, 1);
    // a gag you chose is left as it is
    state.setState({ ...types.emptyState(), soft: [{ scope: { kind: "everywhere" }, layers: ["tape"], intensity: 4 }] });
    plugin.stop();
    await plugin.start();
    assert.deepEqual(state.getState().soft.map(g => g.layers[0]), ["tape"]);
    // and when it is off, nothing is added
    Object.assign(globalThis.store, { gagOfDay: "off" });
    state.setState(types.emptyState());
    plugin.stop();
    await plugin.start();
    assert.equal(state.getState().soft.length, 0);
});
await test("v1031: wearing in and the gag of the day can be set like any setting, and not loosened while sealed", () => {
    for (const key of ["gagAdapt", "gagAdaptHours", "gagOfDay", "gagOfDayPool", "gagOfDayMin", "gagOfDayMax"]) assert.ok(ownSettings.OWN_SETTINGS[key], key);
    assert.ok(parsedLine("!set gagAdapt clearer").ok);
    assert.ok(parsedLine("!set gagOfDay daily").ok);
    assert.equal(parsedLine("!set gagAdapt sideways").ok, false);
    assert.equal(sealed.changeAllowed("gagAdapt", "tighter", "off"), false, "not while locked or collared");
    assert.equal(sealed.changeAllowed("gagOfDay", "daily", "off"), false);
});

// setup codes and starting points
await test("v1031: a setup code carries what fits, in a short line, and leaves out what is private", () => {
    const own = bundles.snapshot(key => ({ intensity: 6, theme: "default", livePreview: true, circleChannel: "123456789012345678", excludedPlaces: "123456789012345678, 22", forbiddenWords: "call me 999999999999999999" })[key]);
    const code = bundles.encodeSetup("weekend", own);
    assert.ok(code.startsWith("VB1."));
    assert.ok(!/[\s+/=]/.test(code), "one line, safe to paste anywhere");
    const found = bundles.decodeSetup(code);
    assert.equal(found.name, "weekend");
    assert.deepEqual(found.bundle, { intensity: 6, theme: "default", livePreview: true });
    assert.equal(found.dropped, 0, "what the sender never put in isn't counted as left out");
    assert.ok(!JSON.stringify(found).includes("123456789012345678"), "no account or chat number travels");
    const short = bundles.encodeSetup("weekend", own, { theme: "default", livePreview: true });
    assert.ok(short.length < code.length, "what is still at its default is left out");
    assert.deepEqual(bundles.decodeSetup(short).bundle, { intensity: 6 });
});
await test("v1031: a pasted code is checked setting by setting, and anything that isn't a code gives nothing", () => {
    const wrap = payload => bundles.CODE_PREFIX + btoa(JSON.stringify(payload)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const odd = bundles.decodeSetup(wrap({ n: "friend", s: { intensity: 99, theme: "nonsense", livePreview: "yes", notASetting: true, circleChannel: "5", soundVolume: 50, constructor: 1 } }));
    assert.deepEqual(odd.bundle, { soundVolume: 50 });
    assert.equal(odd.dropped, 6);
    assert.equal(bundles.decodeSetup(wrap({ n: "bad name!", s: { intensity: 2 } })).name, "shared");
    for (const text of ["", "hello", "VB1.", "VB1.!!!", bundles.CODE_PREFIX + "e30", wrap({ n: "x", s: [1, 2] }), wrap(null), "VB1." + "A".repeat(40_000)]) assert.equal(bundles.decodeSetup(text), null, text.slice(0, 20));
    assert.equal(bundles.decodeSetup(`  ${bundles.encodeSetup("a", { intensity: 3 })}\n`).bundle.intensity, 3, "spaces and a line break around it do no harm");
    assert.equal(bundles.decodeSetup(bundles.encodeSetup("tëst", { forbiddenWords: "ünï ✓" })).bundle.forbiddenWords, "ünï ✓", "any letters survive");
});
await test("v1031: every starting point is made of real settings with values that fit", () => {
    for (const [name, preset] of Object.entries(bundles.PRESETS)) {
        assert.ok(bundles.BUNDLE_NAME.test(name), name);
        assert.ok(preset.label && preset.about, name);
        for (const [key, value] of Object.entries(preset.values)) {
            assert.ok(ownSettings.OWN_SETTINGS[key], `${name}: ${key} is not a setting`);
            assert.ok(bundles.fits(ownSettings.OWN_SETTINGS[key], value), `${name}: ${key}`);
            assert.ok(!bundles.PRIVATE_KEYS.includes(key));
        }
    }
    assert.deepEqual(bundles.PRIVATE_KEYS.filter(key => !ownSettings.OWN_SETTINGS[key]), [], "every private name is a real setting");
    assert.equal(bundles.bundleNamed({ quiet: { intensity: 2 } }, "quiet").intensity, 2, "yours come before the built-in ones");
    assert.ok(bundles.bundleNamed({}, "quiet"));
    assert.equal(bundles.bundleNamed({}, "constructor"), undefined);
    assert.equal(bundles.bundleNamed(undefined, "nothing"), undefined);
});
await test("v1031: a starting point goes on like any bundle, and an imported setup is kept but not put on", async () => {
    await unattended();
    state.setState(types.emptyState());
    Object.assign(globalThis.store, { intensity: 7, modes: {} });
    const result = ownerRt.applyBundle("starter-wearer");
    assert.ok(result.changed >= 1);
    assert.equal(globalThis.store.intensity, 3);
    assert.equal(ownerRt.applyBundle("nothing-here"), null);
    // sharing: a saved one and a built-in one
    ownerRt.saveBundleAs("mine");
    assert.ok(ownerRt.shareSetup("mine").startsWith("VB1."));
    assert.ok(ownerRt.shareSetup("quiet").startsWith("VB1."));
    assert.equal(ownerRt.shareSetup("nothing-here"), undefined);
    assert.ok(!bundles.decodeSetup(ownerRt.shareSetup("mine")).bundle.circleChannel, "chats are never in a code");
    // importing keeps it under a free name and changes nothing else
    globalThis.store.intensity = 9;
    const code = bundles.encodeSetup("friend", { intensity: 2 });
    const kept = ownerRt.importSetup(code);
    assert.equal(kept.ok, true);
    assert.equal(kept.name, "friend");
    assert.equal(globalThis.store.intensity, 9, "not on until it is put on");
    assert.equal(ownerRt.importSetup(code).name, "friend-2", "a taken name is never written over");
    // a built-in name is taken too, so a pasted setup can't stand in for a starting point
    assert.equal(ownerRt.importSetup(bundles.encodeSetup("quiet", { intensity: 5 })).name, "quiet-2");
    assert.equal(bundles.bundleNamed(globalThis.store.modes, "quiet").soundEffects, false, "the built-in one still answers to its name");
    // and a setup can't carry a schedule that would put a bundle on by itself
    assert.equal(bundles.decodeSetup(bundles.encodeSetup("sched", { intensity: 4, modeSchedule: "friend=mon-sun" })).bundle.modeSchedule, undefined);
    assert.equal(ownerRt.importSetup("nonsense").ok, false);
    assert.equal(ownerRt.importSetup(bundles.encodeSetup("empty", {})).ok, false, "nothing in it");
    for (let n = 0; n < 12; n++) ownerRt.importSetup(bundles.encodeSetup(`more${n}`, { intensity: 4 }));
    assert.equal(Object.keys(globalThis.store.modes).length, bundles.BUNDLE_LIMIT, "the room for bundles is respected");
    assert.match(ownerRt.importSetup(bundles.encodeSetup("onetoomany", { intensity: 4 })).text, /room for/);
    ownerRt.applyBundle("friend");
    assert.equal(globalThis.store.intensity, 2);
    globalThis.store.modes = {};
});
await test("v1031: !bundle share is read, and starting points are listed", async () => {
    assert.deepEqual(parsedLine("!bundle share weekend").command.action, "share");
    assert.equal(parsedLine("!bundle share").ok, false);
    assert.equal(parsedLine("!bundle share weekend").command.macroName, "weekend");
    assert.ok(parsedLine("!bundle starter-wearer").ok);
});

// the readout and the problem report
await test("v1031: the readout and the report say what they measure, with every number masked", () => {
    assert.equal(report.maskIds("a 123456789012345678 b 123456789012345678 c 987654321098765432 d 42"), "a #1 b #1 c #2 d 42");
    assert.equal(report.formatBytes(500), "500 B");
    assert.equal(report.formatBytes(2048), "2.0 KB");
    assert.equal(report.formatBytes(5 * 1024 ** 2), "5.0 MB");
    assert.equal(report.formatBytes(-1), "unknown");
    let beat = report.noBeat();
    beat = report.noteBeat(report.noteBeat(beat, 2), 6);
    assert.deepEqual(beat, { n: 2, total: 8, max: 6 });
    const lines = report.perfLines({ heapUsed: 100 * 1024 ** 2, heapLimit: 2 * 1024 ** 3, stateBytes: 4096, settingsBytes: 1024, beat, timers: 3, uptimeMs: 1 });
    assert.ok(lines.some(l => /4\.0 KB/.test(l)) && lines.some(l => /4\.0 ms on average/.test(l)) && lines.some(l => /Timers running: 3/.test(l)));
    assert.ok(lines.some(l => /whole window, not the plugin alone/.test(l)), "it says what it can and can't measure");
    assert.equal(report.perfLines({ stateBytes: 1, settingsBytes: 1, beat: report.noBeat(), timers: 0, uptimeMs: 0 }).length, 3, "no memory line when the window doesn't say");
    const text = report.buildReport({
        version: "10.3.1", platform: "x", now: NOW, changed: ["intensity"], checks: [{ name: "Guard", ok: false, detail: "off for 123456789012345678" }],
        link: ["12:00:00 ↑ ask to 123456789012345678"], perf: lines
    });
    assert.ok(text.startsWith("Voicebox V10.3.1 problem report"));
    assert.ok(!/\d{16}/.test(text), "no account, chat or server number is left");
    assert.ok(text.includes("↑ ask to #1") && text.includes("FAIL Guard"));
});
await test("v1031: the plugin's own report and readout work, and hold no value you set", async () => {
    await linkSetup();
    Object.assign(globalThis.store, { forbiddenWords: "secretword123", peerShare: "everything" });
    linkFrom("7", { t: "ask", id: "r1" });
    await wait();
    const text = readoutRt.problemReport();
    assert.ok(text.includes(`V${types.VERSION}`));
    assert.ok(/forbiddenWords/.test(text), "which setting was changed");
    assert.ok(!text.includes("secretword123"), "never what it is set to");
    assert.ok(!/\d{16}/.test(text));
    assert.ok(readoutRt.changedSettings().includes("peerShare") === false, "a setting at its default isn't listed");
    assert.ok(readoutRt.readout().length >= 3);
    assert.ok(engine.beatStats().n > 0, "the beat has been timed");
    assert.ok(peerRt.activeTimers() >= 0);
    globalThis.store.forbiddenWords = "";
    linkEnd();
});

// ---- V10.4: one broken part never takes the rest with it ----
await test("v104: a part that keeps failing is left off alone, told once, and comes back when it works", () => {
    const said = [];
    const healer = heal.createHealer({ onError: label => said.push(`error ${label}`), onOff: label => said.push(`off ${label}`), onBack: label => said.push(`back ${label}`) });
    let broken = true;
    let ran = 0;
    const work = () => { ran++; if (broken) throw new TypeError("x is not a function"); return "fine"; };
    for (let i = 0; i < 10; i++) assert.equal(healer.run("Ears", work, NOW), undefined);
    assert.equal(ran, heal.FAIL_LIMIT, "left off after a few failures");
    assert.deepEqual(said, ["error Ears", "error Ears", "error Ears", "off Ears"]);
    assert.deepEqual(healer.faults(), [{ label: "Ears", error: "TypeError: x is not a function", retryAt: NOW + heal.RETRY_MS }]);
    assert.equal(healer.run("Camera", () => 1, NOW), 1, "the others carry on");
    // still broken when it is tried again: it isn't told a second time
    healer.run("Ears", work, NOW + heal.RETRY_MS);
    assert.equal(ran, heal.FAIL_LIMIT + 1);
    assert.equal(said.length, 4);
    broken = false;
    healer.wake();
    assert.equal(healer.run("Ears", work, NOW + heal.RETRY_MS + 1), "fine");
    assert.equal(said.at(-1), "back Ears");
    assert.deepEqual(healer.faults(), []);
    broken = true;
    ran = 0;
    for (let i = 0; i < 10; i++) healer.run("Clock", work, NOW, true);
    assert.equal(ran, 10, "what has to be tried every time is");
});
await test("v104: an error's own words are only repeated when JavaScript wrote them", () => {
    assert.equal(heal.errorLine(new TypeError("a.b is not a function")), "TypeError: a.b is not a function");
    assert.equal(heal.errorLine(new SyntaxError("Unexpected token 'my secret'")), "SyntaxError");
    assert.equal(heal.errorLine(new Error("my secret")), "Error");
    assert.equal(heal.errorLine(undefined), "Error");
});
await test("v104: the plain clock counts down and ends a lock, whatever else is wrong with the state", () => {
    const s = { ...locked({ durationMs: 10 * MINUTE }), log: null, queued: {}, timed: {}, collar: "7", collarStart: NOW };
    const later = lock.plainTick(s, NOW + MINUTE, MINUTE);
    assert.equal(later.lock.remainingMs, 9 * MINUTE);
    const over = lock.plainTick(s, NOW + HOUR, HOUR);
    assert.equal(over.lock, null);
    assert.ok(over.released.includes("L1"));
    assert.equal(over.collar, "7", "a collar stays when a lock ends, as always");
    assert.equal(lock.plainTick({ ...s, lock: { ...s.lock, remainingMs: null } }, s.lock.hardReleaseAt, 0).lock, null, "and the hard release holds without a timer");
    assert.equal(lock.plainTick(types.emptyState(), NOW, 0).lock, null);
});
/** a lock that is due the moment the plugin starts, with one of Discord's parts broken */
const dueLock = () => ({ ...types.emptyState(), safewordOff: true, lock: { ...liveLock({ noSafeword: true }), remainingMs: 1, hardReleaseAt: Date.now() + 15 }, restraints: { ...types.noRestraints(), mitts: true } });
await test("v104: a lock ends on time although a call Discord changed breaks the beat", async () => {
    await unattended();
    plugin.stop();
    const { muted, call } = globalThis;
    globalThis.call = "100";
    Object.defineProperty(globalThis, "muted", { configurable: true, get() { throw new TypeError("isSelfMute is not a function"); } });
    globalThis.db.delete("Voicebox_lock");
    globalThis.store.state = { ...dueLock(), lock: { ...dueLock().lock, remainingMs: HOUR, hardReleaseAt: Date.now() + MINUTE } };
    // the clock is moved past the end instead of waiting for it, so a busy computer can't be late
    const clock = Date.now;
    try {
        await plugin.start();
        assert.ok(state.getState().lock, "still running at the start");
        plugin.stop();
        Date.now = () => clock() + 2 * MINUTE;
        await plugin.start();
        assert.equal(state.getState().lock, null, "the hard release holds");
        assert.equal(state.getState().restraints.mitts, false);
    } finally {
        Date.now = clock;
        Object.defineProperty(globalThis, "muted", { configurable: true, writable: true, value: muted });
        globalThis.call = call;
    }
});
await test("v104: the beat reaches the lock's clock past a step that throws", async () => {
    await unattended();
    const { muted, call } = globalThis;
    globalThis.call = "100";
    Object.defineProperty(globalThis, "muted", { configurable: true, get() { throw new TypeError("isSelfMute is not a function"); } });
    const real = globalThis.setInterval;
    const beats = [];
    globalThis.setInterval = (fn, ms) => { if (ms === 10_000) beats.push(fn); return real(() => {}, 1e8); };
    try {
        plugin.stop();
        await plugin.start();
        // the lock runs out while the plugin is running
        state.setState({ ...types.emptyState(), safewordOff: true, lock: { ...liveLock({ noSafeword: true }), hardReleaseAt: Date.now() - 1 }, restraints: { ...types.noRestraints(), mitts: true } });
        globalThis.errors.length = 0;
        beats.at(-1)();
        assert.equal(state.getState().lock, null, "ended although the voice step before it failed");
        assert.ok(globalThis.errors.some(e => /Voice and screen time failed/.test(e[0])), "and the failure is written down");
        beats.at(-1)(); beats.at(-1)(); beats.at(-1)();
        assert.ok(globalThis.alerts.includes("Voicebox: Something stopped working"), "you are told");
        assert.ok(healRt.faults().some(f => f.label === "Voice and screen time"));
        assert.ok(readoutRt.problemReport().includes("FAIL Voice and screen time"), "it is in the problem report");
    } finally {
        globalThis.setInterval = real;
        Object.defineProperty(globalThis, "muted", { configurable: true, writable: true, value: muted });
        globalThis.call = call;
        healRt.clearParts();
    }
});
await test("v104: one listener that fails doesn't keep a change from the others", () => {
    const heard = [];
    const stops = [state.subscribe(() => { throw new Error("no"); }), state.subscribe(next => heard.push(next))];
    const next = { ...types.emptyState(), petName: "Kit" };
    state.setState(next);
    stops.forEach(stop => stop());
    assert.deepEqual(heard, [next]);
    state.setState(types.emptyState());
});
await test("v104: a safeword clears the screen although one thing can't be taken off", async () => {
    await unattended();
    state.setState({ ...types.emptyState(), restraints: { ...types.noRestraints(), blindfold: true } });
    const { volume } = globalThis;
    Object.defineProperty(globalThis, "volume", { configurable: true, get() { throw new TypeError("getOutputVolume is not a function"); } });
    try {
        engine.safeword();
        assert.ok(!globalThis.classes["vc-voicebox-blindfold"] && !globalThis.classes["vc-voicebox-dark"]);
        assert.equal(state.getState().restraints.blindfold, false);
        assert.ok(!globalThis.elements.some(e => e.className === "vc-voicebox-darkness"), "the black comes off");
    } finally {
        Object.defineProperty(globalThis, "volume", { configurable: true, writable: true, value: volume });
        healRt.clearParts();
    }
});

// ---- V10.4: a damaged save ----
await test("v104: a whole state comes back from the repair as it was", () => {
    for (const s of [types.emptyState(), locked(), lookedAt(), { ...locked(), petName: "Kit", queued: [{ id: "a", by: "7", line: "!gag", at: NOW }] }]) {
        const fixed = repair.repairState(s, NOW);
        assert.deepEqual(fixed.dropped, []);
        assert.deepEqual(fixed.state, s);
    }
});
await test("v104: only what nothing can run on is left out", () => {
    const good = { petName: "Kit", ringsFilled: 3, moods: [{ at: NOW, n: 4 }] };
    for (const [key, value] of Object.entries({ timed: {}, queued: {}, orders: "x", toys: {}, swaps: [null], month: {} })) {
        const fixed = repair.repairState({ ...types.emptyState(), ...good, [key]: value }, NOW);
        assert.deepEqual(fixed.dropped, [key], key);
        assert.ok(repair.works(fixed.state, NOW), key);
        assert.deepEqual([fixed.state.petName, fixed.state.ringsFilled, fixed.state.moods.length], ["Kit", 3, 1], `${key}: the rest stays`);
    }
    const gags = repair.repairState({ ...types.emptyState(), soft: [null, { layers: ["ball"] }, ...gagged().soft] }, NOW);
    assert.deepEqual([gags.state.soft.length, gags.dropped], [1, ["soft"]], "one damaged gag doesn't take the others");
    assert.deepEqual(repair.repairState({ ...types.emptyState(), restraints: null, log: null, released: "x" }, NOW).state, types.emptyState());
    const held = { ...locked(), queued: {} };
    assert.ok(repair.repairState(held, NOW).state.lock, "a lock is kept when something else was damaged");
});
await test("v104: a lock with damaged rules still gags instead of stopping every message", () => {
    const damaged = lock.sanitizeLock({ ...locked().lock, rules: {} }, NOW);
    assert.deepEqual(damaged.rules.forbidden, []);
    assert.equal(out({ ...types.emptyState(), lock: damaged }, "hello there").action, "gag");
});
await test("v104: starting on a damaged save says so, and everything runs", async () => {
    await unattended();
    plugin.stop();
    globalThis.db.delete("Voicebox_lock");
    globalThis.store.state = { ...types.emptyState(), petName: "Kit", timed: [null], soft: [null] };
    globalThis.alerts.length = 0;
    await plugin.start();
    assert.ok(globalThis.alerts.includes("Voicebox: Saved data repaired"));
    assert.equal(state.getState().petName, "Kit");
    const { msg } = await type("hello there");
    assert.equal(msg.content, "hello there", "nothing is worn, so nothing is stopped");
    state.setState(types.emptyState());
});

// ---- V10.4: the safeword comes back when the second net fails ----
await test("v104: a check that fails on the network side brings the safeword back too", async () => {
    await unattended();
    state.setState({ ...types.emptyState(), safewordOff: true, lock: liveLock({ noSafeword: true }) });
    assert.equal(engine.safewordAvailable(), false);
    const real = globalThis.channels[100];
    Object.defineProperty(globalThis.channels, 100, { configurable: true, enumerable: true, get() { throw new Error("Discord changed"); } });
    try {
        await assert.rejects(globalThis.rest.post({ url: "/channels/100/threads", body: { name: "t", message: { content: "hello there" } } }));
    } finally {
        Object.defineProperty(globalThis.channels, 100, { configurable: true, enumerable: true, writable: true, value: real });
    }
    assert.equal(engine.safewordAvailable(), true);
    engine.safeword();
    assert.equal(state.getState().lock, null);
    await unattended();
});
await test("v104: a status changed by hand during a lock that blocks it is put back", async () => {
    await unattended();
    globalThis.customStatus = { text: "just me" };
    state.setState({ ...types.emptyState(), lock: liveLock({ level: "helpless", blockers: ["profile"] }) });
    await pause(20);
    globalThis.customStatus = { text: "let me out" };
    plugin.flux.USER_SETTINGS_PROTO_UPDATE();
    await pause(340);
    assert.equal(globalThis.customStatus.text, "just me");
    state.setState(types.emptyState());
    await pause(20);
});

// ---- V10.4: times that aren't told ----
await test("v104: a mystery lock and an ice lock keep their time on every card", () => {
    for (const [padlock, share] of [["mystery", false], ["ice", true]]) {
        const s = locked({ padlock, durationMs: 95 * MINUTE });
        const told = [help.oneLine(s, here, NOW), help.statusCard(s, here, NOW), help.todayCard(s, NOW), help.rulesCard(s, NOW), help.badgeText(s, NOW), stats.calendarCard(stats.upcoming(s, NOW), NOW)].join("\n");
        assert.ok(!told.includes("1h 35m") && !told.includes(`<t:${Math.round((NOW + 95 * MINUTE) / 1000)}`), `${padlock}: ${told}`);
        assert.match(help.oneLine(s, here, NOW), /time hidden/);
        assert.equal(/\*\*Progress\*\*/.test(help.statusCard(s, here, NOW)), share, "only ice shows how far it has come");
        assert.equal(companion.badgeOf(s, NOW, "Kit", "", types.noRestraints()).lock, "hidden");
        const look = peer.lookOf(s, NOW, "everything");
        assert.deepEqual([look.x, look.h], [undefined, 1], "nor does the link tell it");
        assert.match(peer.lookSummary(peer.cleanLook(look), NOW), /locked, time hidden/);
    }
    assert.match(help.oneLine(locked({ durationMs: 95 * MINUTE }), here, NOW), /1h 35m/, "an ordinary timer is told as before");
});
await test("v104: the ID badge says what it is, and no days in a collar that isn't there", () => {
    const text = badge => decodeURIComponent(companion.badgeImage(badge));
    const free = text(companion.badgeOf(types.emptyState(), NOW, "Kit", "", types.noRestraints()));
    assert.ok(free.includes("VOICEBOX ID") && !free.includes("in this collar"));
    assert.ok(text(companion.badgeOf({ ...types.emptyState(), collar: "7" }, NOW, "Kit", "boss", types.noRestraints())).includes("0 days in this collar"));
});

// ---- V10.4: words inside a waiting command ----
await test("v104: words in !at, !when and !naming count as said, so they never pass a gag", async () => {
    for (const line of ["!at 30m !order meet me at five", "!when strikes 3 !order meet me at five"]) assert.equal(parsedLine(line).command.text, "meet me at five", line);
    assert.equal(parsedLine("!at 30m !gag ball").command.text, undefined, "a command without words still goes as it is");
    assert.equal(out(locked(), "!at 30m !order meet me at five").action, "gag");
    assert.equal(out(locked(), "!at 30m !gag ball").action, "pass");
    assert.equal(out(locked(), "!naming meet me later").action, "gag");
});

// ---- V10.4: the link is quiet ----
await test("v104: a lock that only counts down is not news", () => {
    const at = (minutes, extra = {}) => peer.sentLookOf(peer.lookOf({ ...locked({ durationMs: 60 * MINUTE }), ...extra, lock: { ...locked().lock, remainingMs: (60 - minutes) * MINUTE } }, NOW, "everything"), NOW + minutes * MINUTE);
    const first = at(0);
    assert.equal(peer.isNews(undefined, first), true);
    for (const minutes of [1, 10, 45]) assert.equal(peer.isNews(first, at(minutes)), false, `${minutes} minutes on`);
    const added = peer.sentLookOf(peer.lookOf({ ...locked(), lock: { ...locked().lock, remainingMs: 80 * MINUTE } }, NOW, "everything"), NOW);
    assert.equal(peer.isNews(first, added), true, "time added is");
    assert.equal(peer.isNews(first, at(1, { restraints: { ...types.noRestraints(), hood: true } })), true, "and so is a new piece");
    assert.match(peer.lookSummary({ x: 60 }, NOW + 20 * MINUTE, NOW), /locked, 40 min left/, "the other side counts down by itself");
});
await test("v104: a timed lock sends a keyholder its look once, not every minute", async () => {
    await linkSetup();
    state.setState({ ...types.emptyState(), lock: liveLock({ durationMs: 60 * MINUTE }) });
    linkFrom("7", { t: "ask", id: "t1" });
    await pause(30);
    assert.equal(framesIn("900").length, 1);
    for (let i = 1; i <= 3; i++) {
        const now = state.getState();
        state.setState({ ...now, lock: { ...now.lock, remainingMs: (60 - i) * MINUTE } });
        await pause(12);
    }
    assert.equal(framesIn("900").length, 1, "counting down is not sent");
    linkEnd();
    state.setState(types.emptyState());
});
await test("v104: another bot's command makes nobody a wearer, and their plugin's answer does", async () => {
    await linkSetup();
    globalThis.store.ownCommands = true;
    fromPhone("!rank <@8>", { mentions: [{ id: "8" }] });
    const asked = String(id);
    assert.deepEqual(globalThis.store.wearers, {});
    plugin.flux.MESSAGE_CREATE({ message: { id: String(++id), channel_id: "100", content: "just chatting", author: { id: "8" }, type: 0 } });
    await pause(20);
    assert.equal(postsTo("910").length, 0, "nobody is written to");
    const replyFrom = content => plugin.flux.MESSAGE_CREATE({ message: { id: String(++id), channel_id: "100", content, author: { id: "8" }, type: 19, message_reference: { message_id: asked } } });
    replyFrom("nice rank");
    assert.deepEqual(globalThis.store.wearers, {}, "somebody's own reply isn't an answer of the plugin");
    replyFrom("✅ Gagged with ball.");
    assert.deepEqual(Object.keys(globalThis.store.wearers), ["8"]);
    linkEnd();
});
await test("v104: a plugin that never answers is only asked by the button after two tries", async () => {
    await linkSetup();
    globalThis.store.peerSilent = {};
    peerRt.peerTuning.answerWaitMs = 5;
    globalThis.store.wearers = { 8: Date.now() };
    const chat = () => plugin.flux.MESSAGE_CREATE({ message: { id: String(++id), channel_id: "100", content: "hi", author: { id: "8" }, type: 0 } });
    for (let i = 0; i < 5; i++) {
        peerRt.stopPeer();
        peerRt.startPeer();
        chat();
        // the first two are let run out, however busy the computer is; after that nothing is asked
        for (let n = 0; i < peer.SILENT_LIMIT && (globalThis.store.peerSilent[8] ?? 0) <= i && n < 400; n++) await pause(5);
        await pause(25);
    }
    assert.equal(framesIn("910").filter(f => f.t === "ask").length, peer.SILENT_LIMIT);
    peerRt.askLook("8", true);
    await pause(25);
    assert.equal(framesIn("910").filter(f => f.t === "ask").length, peer.SILENT_LIMIT + 1, "the button still asks");
    linkFrom("8", { t: "look", id: "", look: null }, "910");
    assert.deepEqual(globalThis.store.peerSilent, {}, "hearing from them starts it afresh");
    globalThis.store.wearers = {};
    linkEnd();
});

// ---- V10.4: the emergency code ----
await test("v104: an emergency code is only kept as a hash, and only set while free", () => {
    const set = emergency.setEmergency(types.emptyState(), "blue-lantern-7", "salt", NOW).state;
    assert.ok(!JSON.stringify(set).includes("lantern"));
    assert.equal(emergency.setEmergency(locked(), "blue-lantern-7", "salt", NOW).reason, emergency.EMERGENCY_HELD);
    assert.equal(emergency.setEmergency(set, undefined, "salt", NOW).state.emergency, undefined);
    for (const bad of ["short", "has space in it", "x".repeat(33), "no!signs!"]) assert.match(emergency.setEmergency(types.emptyState(), bad, "s", NOW).reason, /6 to 32/, bad);
    assert.equal(emergency.codeIn("!safeword Blue-Lantern-7"), "Blue-Lantern-7");
    for (const line of ["!safeword", "!safeword two words here", "!safeword off", "safeword blue-lantern"]) assert.equal(emergency.codeIn(line), undefined, line);
});
await test("v104: the right code ends everything once, a steel collar too, and switches the safeword on", () => {
    const held = { ...locked({ noSafeword: true }), collar: "7", collarLevel: "steel", safewordOff: true, restraints: wearingAll("hood", "mitts"), emergency: emergency.setEmergency(types.emptyState(), "blue-lantern-7", "salt", NOW).state.emergency };
    const used = emergency.useEmergency(held, "BLUE-lantern-7", NOW);
    assert.equal(used.ok, true, "capitals don't matter when you're in a hurry");
    assert.deepEqual([used.state.lock, used.state.collar, used.state.emergency, used.state.safewordOff, used.state.restraints.hood], [null, undefined, undefined, undefined, false]);
    assert.equal(emergency.useEmergency(used.state, "blue-lantern-7", NOW).ok, false, "it works once");
});
await test("v104: wrong codes wait a little after five, and never lock the way out for good", () => {
    let s = { ...locked({ noSafeword: true }), emergency: emergency.setEmergency(types.emptyState(), "blue-lantern-7", "salt", NOW).state.emergency };
    for (let i = 0; i < 5; i++) s = emergency.useEmergency(s, "wrong-code", NOW).state;
    assert.match(emergency.useEmergency(s, "blue-lantern-7", NOW).reason, /Try again in/);
    assert.equal(emergency.useEmergency(s, "blue-lantern-7", NOW + emergency.WAIT_MS).ok, true);
});
await test("v104: a typed code is never sent, right or wrong, and the right one lets you out", async () => {
    await unattended();
    state.setState(types.emptyState());
    engine.setSafeword(false);
    assert.equal(engine.setEmergencyCode("blue-lantern-7"), null);
    state.setState({ ...state.getState(), lock: liveLock({ level: "helpless", noSafeword: true }) });
    assert.equal(engine.safewordAvailable(), false);
    sent.length = 0;
    assert.equal((await type("!safeword")).result.cancel, true);
    assert.ok(state.getState().lock, "the safeword itself is still off");
    assert.equal((await type("!safeword nonsense-words")).result.cancel, true);
    assert.ok(state.getState().lock);
    assert.equal((await type("!safeword blue-lantern-7")).result.cancel, true);
    assert.equal(state.getState().lock, null);
    assert.equal(sent.length, 0);
    assert.equal(engine.safewordAvailable(), true);
});
await test("v104: a code sent from the phone works there too", async () => {
    await unattended();
    state.setState(types.emptyState());
    engine.setSafeword(false);
    engine.setEmergencyCode("blue-lantern-7");
    state.setState({ ...state.getState(), lock: liveLock({ noSafeword: true }) });
    fromPhone("!safeword blue-lantern-7", { channel_id: "900" });
    await wait();
    assert.equal(state.getState().lock, null);
    assert.match(answers("900").at(-1), /everything is released/);
});
await test("v104: with the safeword on, words after it are still the safeword; !safeword off isn't", async () => {
    await unattended();
    state.setState({ ...types.emptyState(), lock: liveLock() });
    assert.equal(engine.codedSafeword("!safeword off"), null);
    assert.ok(state.getState().lock);
    await type("!safeword please");
    assert.equal(state.getState().lock, null);
    state.setState({ ...types.emptyState(), safewordOff: true });
    engine.setEmergencyCode("blue-lantern-7");
    assert.match(engine.tryEmergency("blue-lantern-7"), /kept/);
    assert.ok(state.getState().emergency, "nothing was on, so it isn't used up");
    state.setState(types.emptyState());
});

await test("v104: a code that can't be checked gives the safeword back, and still isn't sent", async () => {
    await unattended();
    state.setState({ ...types.emptyState(), safewordOff: true, emergency: { hash: "x", salt: { toString() { throw new Error("damaged"); } } }, lock: liveLock({ noSafeword: true }) });
    sent.length = 0;
    assert.equal((await type("!safeword blue-lantern-7\nplease")).result.cancel, true);
    assert.equal(sent.length, 0);
    assert.equal(engine.safewordAvailable(), true);
    await type("!safeword");
    assert.equal(state.getState().lock, null);
    await unattended();
    state.setState(types.emptyState());
});

// ---- V10.4: rules with conditions ----
const withRules = (line, extra = {}) => run(extra.state ?? locked(), line, holder({ rules: true }), { newId: () => `r${Math.random()}`, ...extra });
await test("v104: !onlyif reads a place, a chat or hours, and one rule", () => {
    assert.deepEqual(parsedLine("!onlyif here !slow 30").command.onlyIf, { here: true });
    assert.deepEqual(parsedLine("!onlyif server mon-fri 21:00-23:00 !ending Miss").command.onlyIf, { server: true, hours: "mon-fri 21:00-23:00" });
    assert.deepEqual(parsedLine("!onlyif dm !title Sir").command.onlyIf, { dm: true });
    assert.deepEqual(parsedLine("!onlyif <#123> !forbid no").command.onlyIf, { channelId: "123" });
    assert.equal(parsedLine("!onlyif server !ending Miss").command.text, "Miss", "its words count as said");
    assert.equal(parsedLine("!onlyif here !slow 30").command.text, undefined);
    for (const bad of ["!onlyif !slow 30", "!onlyif here", "!onlyif here !gag", "!onlyif here !slow off", "!onlyif mon-fri !slow 30", "!onlyif here server !slow 30", "!onlyif sometimes !slow 30", "!onlyif here !ration 5", "!onlyif off all"])
        assert.equal(parsedLine(bad).ok, false, bad);
    assert.ok(!parsedLine("!at 30m !onlyif here !slow 30").ok, "here would mean somewhere else by then");
});
await test("v104: such a rule only counts where and when it says", () => {
    const s = withRules("!onlyif here !slow 30").state;
    const slow = (place, at = NOW, from = s) => events.effectiveRules(from, from.lock.rules, at, place).slowSeconds;
    assert.deepEqual([slow(here), slow({ channelId: "999" }), slow({ channelId: "5", parentId: here.channelId })], [30, 0, 30], "a thread counts as its channel");
    assert.equal(events.effectiveRules(s, s.lock.rules, NOW).slowSeconds, 0, "without a place it doesn't count at all");
    const server = withRules("!onlyif server !slow 30").state;
    assert.deepEqual([slow({ channelId: "9", guildId: here.guildId }, NOW, server), slow({ channelId: "9", guildId: "77" }, NOW, server)], [30, 0]);
    const dm = withRules("!onlyif dm !slow 30").state;
    assert.deepEqual([slow({ channelId: "900", dmWith: "7" }, NOW, dm), slow({ channelId: "901", dmWith: "8" }, NOW, dm)], [30, 0]);
    const at = (hour, minute = 0) => new Date(2027, 0, 6, hour, minute).getTime();
    const evening = withRules("!onlyif 21:00-23:00 !slow 30").state;
    assert.deepEqual([slow(here, at(20, 59), evening), slow(here, at(21), evening), slow(here, at(23), evening)], [0, 30, 0]);
});
await test("v104: a rule for a place is enforced, and one that isn't here is not", () => {
    const s = withRules("!onlyif here !ending Miss").state;
    const missing = out(s, "hello there");
    assert.equal(missing.action, "block");
    assert.match(missing.reason, /Miss/);
    assert.equal(out(s, "hello there", { place: { channelId: "999" } }).action, "gag");
    const forbidden = withRules("!onlyif here !forbid please", { state: types.emptyState() }).state;
    assert.equal(out(forbidden, "oh please").action, "block", "like other forbidden words it needs no gag");
});
await test("v104: these rules are listed, numbered and taken off by whoever may", () => {
    let s = withRules("!onlyif here !slow 30").state;
    s = withRules("!onlyif 21:00-23:00 !forbid secretword", { state: s }).state;
    const list = withRules("!onlyif", { state: s }).reply;
    assert.ok(list.includes("1. slow mode 30s, only in <#") && list.includes("2. 1 forbidden word, only at 21:00-23:00"), list);
    assert.ok(!list.includes("secretword"), "nobody's words are repeated");
    const other = { kind: "keyholder", id: "8", perms: { ...types.DEFAULT_PERMISSIONS, rules: true } };
    assert.ok(run(s, "!onlyif off 1", other).refused, "not somebody else's");
    assert.equal(withRules("!onlyif off 1", { state: s }).state.condRules.length, 1);
    for (const line of ["!onlyif off 0", "!onlyif off 9"]) assert.ok(withRules(line, { state: s }).refused, line);
    assert.equal(withRules("!onlyif off", { state: s }).state.condRules, undefined);
    assert.equal(withRules("!clearrules", { state: s }).state.condRules, undefined);
    assert.equal(lock.releaseEverything(s, NOW).condRules, undefined, "a release ends them");
    assert.ok(run(locked(), "!onlyif here !slow 30", holder()).refused, "it takes the Rules permission");
    for (let i = 0; i < 20; i++) s = withRules("!onlyif here !slow 30", { state: s }).state;
    assert.equal(s.condRules.length, types.COND_LIMIT);
    assert.match(help.rulesCard(s, NOW), /Only sometimes/);
});
await test("v104: a rule for some places is no way past your own gag, nor past a collar's holder", () => {
    assert.match(pastGag.pastYourGag(locked(), parsedLine("!onlyif here !ending meet me at five").command, NOW), /only your keyholders/);
    assert.equal(pastGag.pastYourGag(locked(), parsedLine("!onlyif here !slow 30").command, NOW), null);
    const steel = { ...withRules("!onlyif here !slow 30", { state: { ...types.emptyState(), collar: "7", collarLevel: "steel" } }).state };
    const other = { kind: "keyholder", id: "8", perms: { ...types.DEFAULT_PERMISSIONS, rules: true } };
    assert.ok(!run(steel, "!onlyif here !slow 60", other).refused, "others may add");
    assert.ok(run(steel, "!onlyif off", other).refused, "and not take off");
});
await test("v104: a rule of your own stays, and one of somebody who is no longer your keyholder goes", async () => {
    await unattended();
    state.setState(types.emptyState());
    fromPhone("!onlyif here !slow 30");
    await wait();
    incoming("!onlyif here !slow 60", "7");
    const mine = state.getState().condRules?.length;
    globalThis.store.keyholders = { 7: { ...types.DEFAULT_PERMISSIONS, rules: true } };
    incoming("!onlyif <@1> here !slow 60", "7");
    assert.deepEqual([mine, state.getState().condRules.map(rule => rule.by)], [1, ["1", "7"]], "it takes the Rules permission");
    globalThis.store.keyholders = {};
    // starting runs the regular beat once
    plugin.stop();
    await plugin.start();
    assert.deepEqual(state.getState().condRules.map(rule => rule.by), ["1"]);
    state.setState(types.emptyState());
});
await test("v104: the older rule commands still do what they did", () => {
    let s = locked();
    for (const line of ["!forbid no", "!ending Miss", "!opening Yes", "!slow 30", "!wordlimit 10", "!ration 5", "!letters 500", "!title Sir", "!signoff m", "!protocol please"]) s = withRules(line, { state: s }).state;
    assert.deepEqual({ ...s.keyRules }, { forbidden: ["no"], ending: "Miss", opening: "Yes", slowSeconds: 30, wordLimit: 10, ration: 5, letters: 500, title: "Sir", signoff: "m", protocol: ["please"] });
    s = withRules("!unforbid no", { state: withRules("!ending off", { state: withRules("!protocol off", { state: s }).state }).state }).state;
    assert.deepEqual([s.keyRules.forbidden, s.keyRules.ending, s.keyRules.protocol], [[], undefined, []]);
});

// ---- V10.4: why was this blocked ----
const whyCtx = (s, extra = {}) => ({ state: s, place: here, now: NOW, curfew: "", name: id => id === "7" ? "boss" : id, safeword: true, ...extra });
await test("v104: every reason the plugin gives for stopping something can be explained", () => {
    const texts = /(["`])((?:(?!\1).)+)\1(?: : (["`])((?:(?!\3).)+)\3)?(?!, silent)/;
    const given = new RegExp(`(?:\\breason: (?:[^\`{}?\\n]*\\? )?|\\breturn (?="Protocol)|\\b(?:brokeRule|blocked|onBlocked|block|stop)\\((?:[^\`(){}?\\n]*\\? )?)${texts.source}`, "g");
    // what a keyholder is refused is said to them, so the engine counts only for what it blocks
    const files = { "core/outgoing.ts": given, "core/speech.ts": given, "core/events.ts": given, "core/network.ts": given, "guard.ts": given, "restraints.ts": given, "hotkeys.ts": given, "engine.ts": new RegExp(`\\bblocked\\(${texts.source}`, "g") };
    const reasons = Object.keys(outgoing.BLOCK_REASONS).flatMap(blocker => [true, false].map(locks => [outgoing.blockedBy(blocker, locks).reason, "a blocker"]));
    for (const [file, pattern] of Object.entries(files)) {
        const source = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
        for (const m of source.matchAll(pattern))
            for (const text of [m[2], m[4]]) if (/^[A-Z]/.test(text ?? "")) reasons.push([text.replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, "5"), file]);
    }
    assert.ok(reasons.length > 70, `only ${reasons.length} reasons were found, so this test looks in the wrong place`);
    assert.deepEqual(reasons.filter(([reason]) => !why.isExplained(reason)), []);
});
await test("v104: an explanation names the rule, who set it, when it ends and what helps", () => {
    const told = (reason, s, extra) => why.whyLines(why.whyBlocked(reason, whyCtx(s, extra)), true).join("\n");
    const cornered = { ...types.emptyState(), timed: [{ type: "corner", until: NOW + 5 * MINUTE, source: "command" }] };
    assert.equal(told("You're in the corner for another 5m.", cornered), "Rule: Corner time\nSet by: a command with a time\nEnds: in 5m\nYour safeword ends it at once.");
    const placed = withRules("!onlyif here !slow 30").state;
    assert.match(told("Slow mode: wait 12s.", placed), /Set by: boss, only in <#\d+>/);
    assert.match(told("Curfew: you're silent until it ends.", types.emptyState(), { curfew: "00:00-23:59" }), /you, in your settings/);
    assert.ok(!told("Curfew: you're silent until it ends.", types.emptyState(), { curfew: "00:00-23:59" }).includes("safeword"), "a setting of your own isn't ended by it");
    const steel = { ...types.emptyState(), collar: "7", collarLevel: "steel", collarProof: true, collarUntil: NOW + HOUR };
    assert.match(told("No pings: only your keyholders may be mentioned.", steel), /boss, with your collar[\s\S]*in 1h/);
    assert.ok(!told("No pings: only your keyholders may be mentioned.", steel).includes("safeword"), "nor is a collar chosen to outlast it");
    const mystery = locked({ padlock: "mystery", blockers: ["reactions"] });
    assert.ok(!told("Your lock blocks reactions.", mystery).includes("30m"), "a time that isn't told stays untold");
    assert.ok(!told("Something about my secret plan", locked()).includes("secret"), "words of yours are never repeated");
});
await test("v104: a blocked message offers to say why, and !why says it again", async () => {
    await unattended();
    state.setState({ ...types.emptyState(), restraints: { ...types.noRestraints(), silenced: true } });
    whyNote.hideWhy();
    assert.equal((await type("hello there")).result.cancel, true);
    const note = globalThis.elements.find(e => e.className?.includes("vc-voicebox-why"));
    assert.ok(note, "a note is on the screen");
    const button = note.children.find(child => child.textContent === "Why was that blocked?");
    button.onclick();
    assert.match(note.textContent, /^Rule: Silenced\n/);
    globalThis.local.length = 0;
    fromPhone("!why", { nonce: await (async () => { plugin.flux.MESSAGE_CREATE({ optimistic: true, message: { id: "o1", channel_id: "100", content: "!why", nonce: "here1", author: { id: "1" }, type: 0 } }); return "here1"; })() });
    await wait();
    assert.match(globalThis.local.at(-1), /Why that was blocked[\s\S]*Silenced/);
    whyNote.hideWhy();
    assert.ok(!globalThis.elements.some(e => e.className?.includes("vc-voicebox-why")));
    state.setState(types.emptyState());
});

// ---- V10.4: roles and the welcome card ----
await test("v104: a role gives exactly what it says, and is recognised again", () => {
    for (const name of roles.ROLE_NAMES) {
        assert.equal(roles.roleOf(roles.rolePermissions(name)), name);
        assert.deepEqual(Object.keys(roles.rolePermissions(name)).sort(), [...types.PERMISSION_NAMES].sort());
        assert.ok(roles.rolePermissions(name).release, "every role can let you out");
    }
    assert.equal(roles.rolePermissions("caretaker").punish, false);
    assert.equal(roles.rolePermissions("trainer").helpless, false);
    assert.equal(roles.roleOf(types.DEFAULT_PERMISSIONS), undefined);
    assert.equal(parsedLine("!permit trainer <@7>").command.role, "trainer");
    for (const bad of ["!permit trainer gag", "!revoke trainer", "!permit boss"]) assert.equal(parsedLine(bad).ok, false, bad);
});
await test("v104: !permit with a role replaces what they could do, and !keyholder welcome greets them", async () => {
    await unattended();
    state.setState(types.emptyState());
    globalThis.store.keyholders = { 7: { ...types.DEFAULT_PERMISSIONS, helpless: true, toys: true } };
    fromPhone("!permit trainer", { channel_id: "900" });
    await wait();
    assert.deepEqual({ ...globalThis.store.keyholders[7] }, roles.rolePermissions("trainer"));
    assert.match(answers("900").at(-1), /Trainer role/);
    const before = answers("900").length;
    const { ok } = ownerRt.sendWelcome("7");
    await wait();
    assert.ok(ok);
    assert.match(answers("900")[before], /^\*\*Welcome, keyholder\*\*/);
    assert.equal(ownerRt.sendWelcome("55").ok, false);
});
await test("v104: the welcome card fits one message, and only offers what they may do", () => {
    for (const perms of [types.DEFAULT_PERMISSIONS, help.EVERY_PERMISSION, ...roles.ROLE_NAMES.map(roles.rolePermissions)]) {
        const card = welcome.welcomeCard(perms, { safeword: false, hardReleaseHours: 24 });
        assert.ok(card.length < 1900, String(card.length));
        for (const [, line] of card.matchAll(/`(![^`]+)`/g)) {
            const parsed = parsedLine(line);
            assert.ok(parsed.ok, line);
            if (!["!config"].includes(line)) assert.ok(!/don't have the/.test(run(locked(), line, holder(perms)).reply), `${line} is something they may do`);
        }
    }
    const quiet = welcome.welcomeCard(types.DEFAULT_PERMISSIONS, { safeword: false, hardReleaseHours: 1 });
    assert.match(quiet, /safeword is off/);
    assert.match(quiet, /after 1 hour at the latest/);
    assert.ok(!quiet.includes("!lock"));
});

// ---- V10.4: calm mode ----
await test("v104: calm mode stops our sounds, flashes and shaking, and nothing else", async () => {
    await unattended();
    Object.assign(globalThis.store, { soundEffects: true, calmMode: false, putOnMotion: true });
    const played = () => { const before = globalThis.AudioContext; let n = 0; globalThis.AudioContext = class { constructor() { n++; throw new Error("counted"); } }; try { soundRt.playSound("gag"); soundRt.playSound("smack", true); soundRt.setHush("rain"); soundRt.setHush("off"); soundRt.setDarkSound("rain"); soundRt.setDarkSound("off"); soundRt.setToyHum("buzz", 2); soundRt.setToyHum("off"); } finally { globalThis.AudioContext = before; } return n; };
    assert.equal(played(), 5);
    globalThis.store.calmMode = true;
    assert.equal(played(), 0);
    state.setState({ ...types.emptyState(), restraints: { ...types.noRestraints(), blindfold: true, hood: true } });
    await wait();
    assert.ok(globalThis.classes["vc-voicebox-calm"]);
    assert.deepEqual(globalThis.elements.filter(e => /voicebox-(?:piece|sweep|ceremony)/.test(e.className ?? "")).map(e => e.className), [], "no picture flies in");
    assert.ok(globalThis.classes["vc-voicebox-blindfold"], "what is worn stays on");
    assert.ok(sealed.changeAllowed("calmMode", false, true) && sealed.changeAllowed("calmMode", true, false), "yours to change at any time");
    Object.assign(globalThis.store, { soundEffects: false, calmMode: false });
    state.setState(types.emptyState());
});

// ---- V10.4: hotkeys ----
const keyPress = (extra) => ({ key: "g", code: "KeyG", getModifierState: () => false, preventDefault() { this.stopped = true; }, stopImmediatePropagation() {}, ...extra });
await test("v104: a hotkey is a real combination, and never one typing or the system needs", () => {
    assert.equal(hotkeys.comboOf(keyPress({ ctrlKey: true, altKey: true })), "ctrl+alt+g");
    assert.equal(hotkeys.comboOf(keyPress({ altKey: true, key: "©" })), "alt+g", "what a held Alt types doesn't matter");
    assert.equal(hotkeys.comboOf(keyPress({ key: "F7", code: "F7" })), "f7");
    for (const typing of [keyPress({}), keyPress({ shiftKey: true }), keyPress({ ctrlKey: true, code: "KeyC" }), keyPress({ altKey: true, key: "F4", code: "F4" }), keyPress({ key: "f", code: "KeyF" }), keyPress({ ctrlKey: true, altKey: true, getModifierState: k => k === "AltGraph" }), keyPress({ key: "Control", code: "ControlLeft", ctrlKey: true })])
        assert.equal(hotkeys.comboOf(typing), undefined, JSON.stringify(typing));
    assert.equal(hotkeys.comboLabel("ctrl+alt+g"), "Ctrl + Alt + G");
    for (const good of ["!gag ball 10m", "!safeword", "!macro bed", "!toy stop"]) assert.equal(hotkeys.hotkeyProblem(good), null, good);
    for (const bad of ["hello", "!gag <@7>", "!gag nonsense"]) assert.ok(hotkeys.hotkeyProblem(bad), bad);
    assert.deepEqual(hotkeys.readHotkeys({ "ctrl+alt+g": "!gag", "ctrl+c": "!gag", "g": 5, "alt+h": "hello", "__proto__x": "!gag" }), { "ctrl+alt+g": "!gag" });
});
await test("v104: pressing one runs the command here and sends nothing", async () => {
    await unattended();
    state.setState(types.emptyState());
    globalThis.store.hotkeys = { "ctrl+alt+g": "!gag ball 10m", "ctrl+alt+s": "!safeword" };
    globalThis.viewing = "100";
    sent.length = 0;
    // as a browser does: whoever stops a press keeps it from those after it
    const down = event => { let on = true; event.stopImmediatePropagation = () => { on = false; }; for (const listener of [...globalThis.keys]) if (on) listener(event); };
    const g = keyPress({ ctrlKey: true, altKey: true, target: { closest: () => null } });
    down(g);
    await wait();
    assert.equal(g.stopped, true);
    assert.deepEqual(state.getState().soft[0]?.layers, ["ball"]);
    assert.equal(sent.length, 0);
    // gloves take it away, but never the way out
    state.setState({ ...types.emptyState(), restraints: { ...types.noRestraints(), gloves: true } });
    down(keyPress({ ctrlKey: true, altKey: true, target: { closest: () => null } }));
    assert.equal(state.getState().soft.length, 0);
    down(keyPress({ ctrlKey: true, altKey: true, key: "s", code: "KeyS", target: { closest: () => null } }));
    assert.equal(state.getState().restraints.gloves, false);
    // words that would get past your gag are refused, as when they are typed
    globalThis.store.hotkeys = { "ctrl+alt+g": "!ending meet me at five", "ctrl+alt+s": "!ungag" };
    state.setState({ ...types.emptyState(), safewordOff: true, lock: liveLock({ level: "helpless", noSafeword: true }) });
    down(keyPress({ ctrlKey: true, altKey: true, target: { closest: () => null } }));
    down(keyPress({ ctrlKey: true, altKey: true, key: "s", code: "KeyS", target: { closest: () => null } }));
    await wait();
    assert.equal(state.getState().keyRules?.ending, undefined);
    assert.ok(state.getState().lock, "and a hotkey undoes no more than typing could");
    globalThis.store.hotkeys = {};
    state.setState(types.emptyState());
});

// ---- V10.4: style packs ----
const packFile = extra => JSON.stringify({ voicebox: 1, name: "test", gags: [{ id: "testgag", label: "Test", swaps: { s: "th" } }], ...extra });
await test("v104: the example in PACKS.md is a pack that works", () => {
    const example = /```json\n([\s\S]+?)```/.exec(readFileSync(new URL("../PACKS.md", import.meta.url), "utf8").replace(/\r\n/g, "\n"))[1];
    const read = styles.parsePack(example);
    assert.ok(read.pack, read.reason);
    assert.deepEqual([read.pack.gags.map(gag => gag.id), read.pack.themes.map(theme => theme.id)], [["pirate", "seagull"], ["deepsea"]]);
    assert.deepEqual(styles.parsePack(styles.packText(read.pack)).pack, read.pack, "and comes back the same from its own file");
});
await test("v104: a pack with anything wrong in it is not added", () => {
    const gag = extra => packFile({ gags: [{ id: "testgag", label: "Test", swaps: { s: "th" }, ...extra }] });
    const theme = extra => packFile({ themes: [{ id: "mine", label: "Mine", accent: "#ff6fb5", back: "#101010", ...extra }] });
    for (const bad of ["", "{", "[]", "null", JSON.stringify({ name: "x" }), packFile({ name: "two words" }), packFile({ gags: [] }), packFile({ gags: "x" }), packFile({ gags: Array(13).fill({}) }),
        gag({ id: "ball" }), gag({ id: "mystery" }), gag({ id: "code" }), gag({ id: "x" }), gag({ id: "has space" }), gag({ label: "@everyone" }), gag({ swaps: { s: "!gag" } }), gag({ swaps: { ".*": "a" } }), gag({ swaps: { abcd: "a" } }),
        gag({ swaps: undefined }), gag({ words: ["https://x.y"] }), gag({ words: ["!safeword"] }), gag({ noises: ["<@123>"] }), gag({ noises: ["**bold**"] }), gag({ ending: "\n# big" }), gag({ about: "`code`" }),
        theme({ id: "rose" }), theme({ accent: "red" }), theme({ back: "#ffffff" }), theme({ accent: "#fff;} body{" }), packFile({ gags: [{ id: "same", label: "A", words: ["a"] }, { id: "same", label: "B", words: ["b"] }] })])
        assert.ok(styles.parsePack(bad).reason, bad);
    assert.ok(styles.parsePack("x".repeat(styles.PACK_BYTES + 1)).reason.includes("too big"));
});
await test("v104: a pack's gag is worn by its name, by you and by a keyholder, and goes when it is removed", async () => {
    await unattended();
    state.setState(types.emptyState());
    globalThis.store.stylePacks = [];
    packsRt.loadPacks();
    assert.equal(parsedLine("!gag testgag").ok, false);
    const added = packsRt.addPack(packFile({ themes: [{ id: "mine", label: "Mine", accent: "#ff6fb5", back: "#101010" }] }));
    assert.ok(added.ok, added.text);
    assert.equal(packsRt.addPack(packFile()).ok, false, "not twice");
    assert.ok(parsedLine("!gag testgag").ok);
    assert.equal(gags.garble("sassy", { layers: ["testgag"], intensity: 5 }), "thaththy");
    incoming("!gag <@1> testgag", "7");
    assert.deepEqual(state.getState().soft[0].layers, ["testgag"]);
    assert.match(help.keyholderHelp(help.EVERY_PERMISSION, "gags"), /From a style pack: testgag/);
    assert.equal(packsRt.removePack("test").ok, false, "not while it is worn");
    // it is still there after a restart
    plugin.stop();
    await plugin.start();
    const { msg } = await type("sassy");
    assert.match(msg.content, /^thas|^thath/, "the gag is still one that is known");
    globalThis.store.packTheme = "mine";
    assert.deepEqual(packsRt.packTheme(), ["#ff6fb5", "#101010"]);
    state.setState(types.emptyState());
    assert.ok(packsRt.removePack("test").ok);
    assert.equal(globalThis.store.packTheme, "");
    assert.equal(parsedLine("!gag testgag").ok, false);
    assert.equal(gags.garble("hello", { layers: ["testgag"], intensity: 5 }), gags.garble("hello", { layers: ["muffled"], intensity: 5 }), "one that is gone gags like a muffled one");
});
await test("v104: your custom gag can be saved as a pack, and a backup holds packs and hotkeys", () => {
    const made = packsRt.exportCustom("lispy", { swaps: [["s", "th"]], fillers: ["mmph"] });
    assert.equal(styles.parsePack(made.file).pack.gags[0].id, "lispy");
    assert.ok(packsRt.exportCustom("nothing", { swaps: [], fillers: [] }).reason);
    const restored = backupCore.readBackup({ version: 1, at: 1, data: { hotkeys: { "alt+g": "!gag", bad: "x" }, stylePacks: [JSON.parse(packFile()), { name: "junk" }] } });
    assert.deepEqual(restored.hotkeys, { "alt+g": "!gag" });
    assert.deepEqual(restored.stylePacks.map(pack => pack.name), ["test"]);
});

// ---- V10.4: the drawings ----
/** what would leave a drawing blank or broken: a tag left open, a number that isn't one, or a colour that was never defined */
const faultsIn = svg => {
    const faults = [...svg.matchAll(/NaN|undefined|Infinity|\[object/g)].map(m => `${m[0]} at ${m.index}`);
    const open = [];
    for (const [, end, name, own] of svg.matchAll(/<(\/?)([a-zA-Z]+)(?:\s(?:"[^"]*"|'[^']*'|[^>"'])*?)?(\/?)>/g)) {
        if (own) continue;
        if (!end) open.push(name);
        else if (open.pop() !== name) faults.push(`</${name}> out of place`);
    }
    const known = new Set([...svg.matchAll(/\sid=["']([^"']+)["']/g)].map(m => m[1]));
    return [...faults, ...open.map(name => `<${name}> left open`), ...[...svg.matchAll(/url\(#([^)]+)\)/g)].filter(m => !known.has(m[1])).map(m => `${m[1]} isn't defined`)];
};
const unpacked = address => decodeURIComponent(address.slice(address.indexOf(",") + 1).replace(/"\).*$/, ""));
await test("v104: every drawing is whole, in every style, colour and state", () => {
    const base = types.emptyState();
    const collared = extra => ({ ...base, collar: "7", collarStart: NOW, collarLevel: "leather", ...extra });
    const states = [
        ...["leather", "steel", "velvet", "ribbon", "spiked", "gold", "crystal", "heart", "chain"].flatMap(collarStyle => [collared({ collarStyle }), collared({ collarStyle, collarColour: "#12ab9f", collarTight: 3, collarName: "Pixel", lock: liveLock({ strikes: 4 }) })]),
        ...Object.keys(types.PET_KINDS ?? { kitten: 1, puppy: 1, bunny: 1, fox: 1, wolf: 1, deer: 1, raccoon: 1, doll: 1 }).flatMap(petType => [["ears", "tail", "bow", "bell"], ["bow"]].map(accessories => ({ ...base, petType, accessories }))),
        ...gags.GAGS.map(gag => ({ ...gagged({ layers: [gag.id] }) })),
        ...types.RESTRAINTS.map(key => ({ ...base, restraints: { ...types.noRestraints(), [key]: true } })),
        { ...base, nap: { until: NOW + HOUR } }
    ];
    let drawn = 0;
    for (const s of states) for (const view of [{}, { motion: false, pattern: "hearts", initial: "A" }]) {
        const image = collarArt.collarImage(s, { now: NOW, ...view });
        if (!image) continue;
        drawn++;
        assert.deepEqual(faultsIn(unpacked(image)), []);
        assert.ok(image.length < 32_000, `${image.length} is a lot for one avatar`);
    }
    assert.ok(drawn > 100, String(drawn));
    for (const frame of ["chains", "ribbons", "sparkles"]) for (const motion of [true, false]) assert.deepEqual(faultsIn(unpacked(collarArt.collarImage(base, { now: NOW, frame, motion }))), [], frame);
    for (const piece of pieces.PIECES) for (const colour of [undefined, "#12ab9f"]) assert.deepEqual(faultsIn(unpacked(pieces.pieceImage(piece, colour))), [], piece);
    for (const cursor of ["paw", "chain"]) assert.deepEqual(faultsIn(unpacked(screenCore.cursorValue(cursor))), [], cursor);
    for (const s of [base, collared({ petType: "fox", lock: liveLock() })]) assert.deepEqual(faultsIn(unpacked(companion.badgeImage(companion.badgeOf(s, NOW, "Kit", s.collar ? "boss" : "", types.noRestraints())))), []);
});
await test("v104: the logo in the repo is the one the plugin draws", () => {
    assert.equal(readFileSync(new URL("../assets/logo.svg", import.meta.url), "utf8").replace(/\r\n/g, "\n"), `${logo.logoSvg(512)}\n`);
    assert.deepEqual([faultsIn(logo.logoSvg(512)), faultsIn(logo.logoSvg(20, false))], [[], []]);
});
await test("v104: a wheel's face goes round exactly once, whatever is on it", () => {
    for (const count of [1, 2, 6, 24]) {
        const at = [...looksCore.wheelFace(Array(count).fill("#ffffff")).matchAll(/([\d.]+)deg/g)].map(m => Number(m[1]));
        assert.ok(at[0] === 0 && Math.abs(at.at(-1) - 360) < 0.001 && at.every((deg, i) => !i || deg >= at[i - 1]), String(count));
    }
});


// ---- V10.5: the safeword and the owners of a collar ----
const ownedBy = (id, line, extra = {}) => engine.runCommand(commands.parseCommand(line).command, { kind: "keyholder", id, perms: { ...types.DEFAULT_PERMISSIONS, settings: true, lock: true, adjust: true, rules: true, punish: true, ...extra } }, here);
const COLLARED = (extra = {}) => ({ ...types.emptyState(), collar: "7", collarCo: "8", collarCo2: "9", collarLevel: "steel", collarStart: NOW, collarUntil: Date.now() + 1000 * types.DAY, ...extra });
const withOwners = () => { globalThis.store.keyholders = Object.fromEntries(["7", "8", "9", "5"].map(id => [id, { ...types.DEFAULT_PERMISSIONS, settings: true, lock: true }])); globalThis.store.ownerSafeword = true; };
await test("v105: each owner of a collar switches the safeword on and off while it is worn, and a stranger to it doesn't", () => {
    withOwners();
    for (const id of ["7", "8", "9"]) {
        state.setState(COLLARED({ safewordOff: true }));
        const on = ownedBy(id, "!config safeword on");
        assert.ok(!on.refused, on.reply);
        assert.equal(lock.safewordWorks(state.getState()), true, id);
        assert.ok(!ownedBy(id, "!config safeword off").refused);
        assert.equal(lock.safewordWorks(state.getState()), false, id);
    }
    state.setState(COLLARED({ safewordOff: true }));
    const other = ownedBy("5", "!config safeword on");
    assert.ok(other.refused);
    assert.match(other.reply, /only an owner of their collar can switch their safeword/);
    assert.equal(state.getState().safewordOff, true);
    state.setState(types.emptyState());
});
await test("v105: a lock that is already running is told, and whoever locked you can always give it back", () => {
    withOwners();
    state.setState(COLLARED({ safewordOff: true, lock: { ...liveFull().lock, startedBy: "7", noSafeword: true } }));
    assert.equal(lock.safewordWorks(state.getState()), false);
    assert.ok(!ownedBy("8", "!config safeword on").refused);
    assert.equal(lock.safewordWorks(state.getState()), true, "the running lock too");
    // no collar: the one who locked you may switch it on, not off, and nobody else either way
    state.setState({ ...types.emptyState(), safewordOff: true, lock: { ...liveFull().lock, startedBy: "7", noSafeword: true } });
    assert.ok(ownedBy("8", "!config safeword on").refused);
    assert.ok(!ownedBy("7", "!config safeword on").refused);
    assert.equal(lock.safewordWorks(state.getState()), true);
    assert.ok(ownedBy("7", "!config safeword off").refused, "taking it away mid-lock is for a collar's owners");
    state.setState(types.emptyState());
});
await test("v105: you can keep the off switch for when you're free; on still works, and refusals speak of them", () => {
    withOwners();
    globalThis.store.ownerSafeword = false;
    state.setState(COLLARED());
    const off = ownedBy("7", "!config safeword off");
    assert.ok(off.refused);
    assert.match(off.reply, /You can switch it on at any time/);
    assert.ok(!/when you aren't/.test(off.reply));
    state.setState(COLLARED({ safewordOff: true }));
    assert.ok(!ownedBy("7", "!config safeword on").refused);
    globalThis.store.ownerSafeword = true;
    // yourself: as before, only while free
    state.setState(COLLARED({ safewordOff: true }));
    assert.match(engine.setSafeword(true), /only be switched when you aren't/);
    state.setState(types.emptyState());
});
await test("v105: the !config card says what is possible right now, for the one who asks", () => {
    withOwners();
    state.setState(COLLARED({ safewordOff: true }));
    assert.match(ownedBy("8", "!config").reply, /safeword, now off; at any time, as an owner/);
    assert.match(ownedBy("5", "!config").reply, /only an owner of their collar can now/);
    state.setState(types.emptyState());
    assert.match(ownedBy("5", "!config").reply, /while they are free/);
    assert.equal(ownSettings.holderMaySet("ownerSafeword"), false, "who may do it is yours alone to choose");
});

// ---- V10.5: times and the chip ----
await test("v105: long times read in years and months, short ones as before", () => {
    assert.equal(text.formatLong(1070 * DAY), "2y 11mo");
    assert.equal(text.formatLong(365 * DAY), "1y");
    assert.equal(text.formatLong(364 * DAY), "11mo");
    assert.equal(text.formatLong(75 * DAY), "2mo 15d");
    assert.equal(text.formatLong(59 * DAY + HOUR), "59d 1h");
    assert.equal(text.endText(NOW + 1070 * DAY, NOW, "countdown"), "in 2y 11mo");
    assert.match(text.endText(NOW + 1070 * DAY, NOW, "date"), /^on .*20\d\d/);
    assert.match(text.endText(NOW + 1070 * DAY, NOW, "both"), /^in 2y 11mo \(.*20\d\d\)$/);
});
await test("v105: one chip says everything once", () => {
    withOwners();
    globalThis.store.statusBadge = true;
    state.setState(COLLARED({ soft: [{ scope: { kind: "everywhere" }, layers: ["ball"], intensity: 3 }] }));
    restraintsSync();
    const chips = globalThis.elements.filter(e => /Collared/.test(e.textContent));
    assert.equal(chips.length, 1, "not two");
    assert.match(chips[0].textContent, /^Gagged\n(?:.*\n)?⛓ Collared by .* and .* and .*\nFalls off in 2y/);
    assert.equal(chips[0].textContent.match(/2y/g).length, 1);
    state.setState(types.emptyState());
});
await test("v105: the chip rests on the message box, goes where you drag it, and never leaves the window", () => {
    const chip = { width: 200, height: 60 };
    const win = { width: 1400, height: 800 };
    assert.deepEqual(chipCore.chipSpot(undefined, chip, win, { right: 1150, top: 760 }), { left: 942, top: 692 });
    const place = chipCore.placeOfDrag(300, 200, chip, win);
    assert.deepEqual(chipCore.chipSpot(place, chip, win), { left: 300, top: 200 });
    const small = chipCore.chipSpot({ x: 1, y: 1 }, chip, { width: 500, height: 300 });
    assert.deepEqual(small, { left: 300, top: 240 });
    assert.deepEqual(chipCore.chipSpot({ x: 1, y: 1 }, chip, { width: 100, height: 20 }), { left: 0, top: 0 });
    assert.deepEqual(chipCore.placeOfDrag(-50, 9999, chip, win), { x: 0, y: 1 });
    for (const bad of [undefined, {}, { x: 2, y: 0 }, { x: "1", y: 1 }, { x: NaN, y: 0 }]) assert.equal(chipCore.readPlace(bad), undefined);
    assert.ok(chipCore.covers({ left: 0, top: 0 }, chip, 10, 10) && !chipCore.covers({ left: 0, top: 0 }, chip, 201, 10));
});
await test("v105: a bubble keeps clear of the avatar", () => {
    const css = extras.bubbleCss(true);
    assert.match(css, /margin-left: 0 !important/);
    assert.match(css, /:not\(:empty\)/);
});

// ---- V10.5: sending ----
await test("v105: only failures that may pass are tried again, further apart, and not for ever", () => {
    assert.deepEqual(outbox.readFailure(new Error("Request has been terminated")), { again: true, why: "no connection" });
    assert.equal(outbox.readFailure({ status: 502 }).again, true);
    assert.deepEqual(outbox.readFailure({ status: 429, body: { retry_after: 3.2 } }), { again: true, waitMs: 3200, why: "Discord asked to slow down" });
    for (const status of [400, 403, 404]) assert.equal(outbox.readFailure({ status }).again, false, String(status));
    assert.equal(outbox.readFailure(new Error("Blocked by a rule")).again, false, "what the guard stopped stays stopped");
    const gaps = [1, 2, 3, 4, 5, 6].map(tries => outbox.nextGap(tries));
    assert.deepEqual(gaps, [2000, 5000, 12000, 30000, 60000, undefined]);
    assert.ok(gaps.slice(0, 5).reduce((a, b) => a + b) <= 2 * MINUTE, "all inside the time Discord remembers a nonce");
    assert.equal(outbox.nextGap(1, 9000), 9000);
    assert.equal(outbox.nextGap(1, 10 * MINUTE), undefined);
});
await test("v105: a message that doesn't get through goes again with the same nonce, once", async () => {
    sendRt.stopSends();
    sendRt.sendTuning.scale = 0.001;
    const post = globalThis.rest.post;
    const tried = [];
    let fail = 2;
    globalThis.rest.post = data => { tried.push(data); return fail-- > 0 ? Promise.reject(new Error("Request has been terminated")) : Promise.resolve({ body: { id: "1" } }); };
    sendRt.postOwn("900", "hello there");
    await pause(80);
    assert.equal(tried.length, 3);
    assert.equal(new Set(tried.map(t => t.body.nonce)).size, 1, "the same nonce every time");
    assert.ok(tried.every(t => t.body.enforce_nonce === true));
    assert.deepEqual(sendRt.sendList().map(e => [e.state, e.tries]), [["sent", 3]]);
    // refused for good: said once, kept for you to try by hand
    fail = 0;
    globalThis.toasts.length = 0;
    globalThis.rest.post = () => { tried.push(0); return Promise.reject({ status: 403 }); };
    const before = tried.length;
    sendRt.postOwn("900", "no entry");
    await pause(30);
    assert.equal(tried.length, before + 1);
    const failed = sendRt.sendList().at(-1);
    assert.deepEqual([failed.state, failed.why], ["failed", "you can't write there"]);
    assert.equal(globalThis.toasts.length, 1);
    globalThis.rest.post = () => Promise.resolve({ body: { id: "2" } });
    sendRt.retrySend(failed.id);
    await pause(10);
    assert.equal(sendRt.sendList().at(-1).state, "sent");
    assert.match(await sendRt.checkSending(), /Sending works.*0 waiting, 0 failed/);
    globalThis.rest.post = post;
    sendRt.sendTuning.scale = 1;
    sendRt.stopSends();
});
await test("v105: a gagged message waiting to go again is dropped when what holds you has changed", async () => {
    sendRt.stopSends();
    sendRt.sendTuning.scale = 0.01;
    const post = globalThis.rest.post;
    let tries = 0;
    globalThis.rest.post = () => { tries++; return Promise.reject(new Error("Request has been terminated")); };
    state.setState(types.emptyState());
    sendRt.postThroughGuard("900", "said in the clear");
    await pause(5);
    state.setState({ ...types.emptyState(), soft: [{ scope: { kind: "everywhere" }, layers: ["ball"], intensity: 5 }] });
    await pause(60);
    assert.equal(tries, 1, "not sent again");
    const [entry] = sendRt.sendList();
    assert.deepEqual([entry.state, entry.why], ["failed", "what holds you has changed since: type it again"]);
    sendRt.retrySend(entry.id);
    await pause(20);
    assert.equal(tries, 1, "nor by hand");
    // unchanged: it does go again
    tries = 0;
    sendRt.postThroughGuard("900", "mmph");
    await pause(60);
    assert.ok(tries >= 2);
    globalThis.rest.post = post;
    sendRt.sendTuning.scale = 1;
    sendRt.stopSends();
    state.setState(types.emptyState());
});
await test("v105: letting owners switch it off is chosen by the wearer, and can always be withdrawn", () => {
    assert.equal(globalThis.def.ownerSafeword.default, false);
    assert.equal(sealed.changeAllowed("ownerSafeword", true, false), true);
    assert.equal(sealed.changeAllowed("ownerSafeword", false, true), false, "given only while free");
});
await test("v105: a pop-up has no marks of chat formatting in it", () => {
    assert.equal(fmt.plainText("**Voicebox 10.4** started.\n## ✅ All fine\n- 21 checks `passed`\n-# small"), "Voicebox 10.4 started. · ✅ All fine · 21 checks passed · small");
});
await test("v105: the list of sends drops old ones, never one still waiting", () => {
    let list = [];
    list = outbox.putSend(list, { id: 0, at: 0, channelId: "1", tries: 1, state: "waiting" });
    for (let id = 1; id < 60; id++) list = outbox.putSend(list, { id, at: id, channelId: "1", tries: 1, state: "sent" });
    assert.equal(list.length, outbox.SEND_LOG_LIMIT);
    assert.equal(list[0].id, 0);
    assert.equal(list.at(-1).id, 59);
});

// ---- V10.5: usage ----
await test("v105: usage counts each part once, as a share of a core", () => {
    const usage = usageCore.newUsage();
    usageCore.noteUse(usage, "beat", 300, NOW);
    usageCore.noteUse(usage, "beat", 300, NOW + 1000);
    usageCore.noteUse(usage, "saving", 60, NOW + 6000);
    const rows = usageCore.usageRows(usage, NOW + 10_000, NOW - HOUR);
    assert.deepEqual([rows[0].part, rows[0].share, rows[0].n, rows[0].average, rows[0].max], ["beat", 1, 2, 300, 300]);
    assert.ok(Math.abs(rows[1].share - 0.1) < 1e-9);
    assert.equal(usageCore.usageRows(usage, NOW + 5 * MINUTE, NOW - HOUR)[0].share, 0, "old runs no longer count as now");
    assert.equal(usageCore.usageGraph(usage, NOW + 10_000).length, 20);
    for (let i = 0; i < 500; i++) usageCore.noteUse(usage, "beat", 1, NOW + i * 5000);
    assert.ok(usage.buckets.length <= 120, "it doesn't grow for ever");
    // a part inside another isn't counted twice, and what is thrown passes through
    usageRt.clearUsage();
    const spin = ms => { const end = performance.now() + ms; while (performance.now() < end); };
    const started = performance.now();
    usageRt.measure("beat", () => { spin(5); usageRt.measure("saving", () => spin(20)); });
    const whole = performance.now() - started;
    const { parts } = usageRt.usageNow().usage;
    assert.ok(parts.saving.total >= 19 && parts.beat.total >= 4 && parts.saving.total + parts.beat.total <= whole + 0.5, JSON.stringify([parts, whole]));
    assert.throws(() => usageRt.measure("beat", () => { throw new Error("x"); }), /x/);
    assert.equal(usageRt.measure("beat", () => 4), 4);
});
await test("v105: Discord's processes as shares of one core, from two counts", () => {
    const now = { at: 3000, list: [{ pid: 7, kind: "Tab", cpuSeconds: 11.5, memoryKb: 2048 }, { pid: 8, kind: "GPU", cpuSeconds: 1, memoryKb: 1024 }] };
    const rows = usageCore.processRows({ at: 0, list: [{ pid: 7, kind: "Tab", cpuSeconds: 10, memoryKb: 1 }] }, now);
    assert.deepEqual([rows[0].share, rows[0].memoryMb], [50, 2]);
    assert.equal(rows[1].share, undefined, "a new one has no share yet");
    assert.deepEqual(nativeSide.processUsage({}), [{ pid: 7, kind: "Tab", cpuSeconds: 12.5, memoryKb: 2048 }]);
});

// ---- V10.5: speech ----
await test("v105: numbers are said first, so they garble; those in words are left", () => {
    assert.equal(mouth.spellNumbers("at 9, room 204, 42 of them, 007"), "at nine, room two zero four, forty-two of them, zero zero seven");
    assert.equal(mouth.spellNumbers("b4 and mp3"), "b4 and mp3");
    const out = gags.garble("call 5551234", { layers: ["ball"], intensity: 5, numbers: true });
    assert.ok(!/\d/.test(out), out);
    assert.match(gags.garble("call 5551234", { layers: ["ball"], intensity: 5 }), /5551234/);
    assert.match(gags.garble("at 9", { layers: ["spoiler"], intensity: 5, numbers: true }), /9/);
    assert.match(gags.garble("<@123456789012345678> 7", { layers: ["ball"], intensity: 5, numbers: true }), /<@123456789012345678>/);
});
await test("v105: sentence marks sound like the gag", () => {
    assert.equal(mouth.punctuate("no. really! why?", "tape"), "no... really! why...?");
    assert.equal(mouth.punctuate("no. really! why?", "ball"), "no~ really!! why??");
    assert.equal(mouth.punctuate("no. really!", "drone"), "no. really.");
    assert.equal(mouth.punctuate("v1.2 a.b", "ball"), "v1.2 a.b", "only where a sentence ends");
    assert.equal(mouth.punctuate("no.", "constructor"), "no.");
    assert.ok(!/!!/.test(gags.garble("hey!", { layers: ["ball"], intensity: 8, punctuation: true })), "the strongest gags have none");
});
await test("v105: a mouth tires with many messages and rests again", () => {
    const many = n => Array.from({ length: n }, (_, i) => NOW - i * 5000);
    assert.deepEqual([0, 3, 4, 8, 12, 24].map(n => mouth.tiredness(many(n), NOW)), [0, 0, 1, 2, 3, 3]);
    assert.equal(mouth.tiredness(many(12), NOW + 5 * MINUTE), 0);
    assert.equal(gags.garble("hello there my friend", { layers: ["ball"], intensity: 9, tired: 3 }), gags.garble("hello there my friend", { layers: ["ball"], intensity: 10 }), "never past the strongest");
});
await test("v105: links and code are garbled only under the gags you named; pings never", () => {
    const line = "see https://example.com/hello and `hello there` <@123456789012345678>";
    const plain = gags.garble(line, { layers: ["ball"], intensity: 5, reach: ["tape"] });
    assert.ok(plain.includes("https://example.com/hello") && plain.includes("`hello there`"));
    const reached = gags.garble(line, { layers: ["ball"], intensity: 5, reach: ["ball"] });
    assert.ok(!reached.includes("example.com/hello") && !reached.includes("hello there") && reached.includes("<@123456789012345678>"), reached);
    assert.equal(sealed.changeAllowed("gagReach", "ball", "ball, tape"), true);
    assert.equal(sealed.changeAllowed("gagReach", "ball, tape", "ball"), false, "sealed: only ever more");
    assert.equal(sealed.changeAllowed("tiredMouth", true, false), false);
});
await test("v105: your own gag as a code goes there and back, and junk gives nothing", () => {
    const own = { swaps: [["r", "w"], ["th", "d"]], fillers: ["mmph", "nngh ♥"] };
    assert.deepEqual(mouth.decodeGag(mouth.encodeGag(own)), { swaps: "r=w, th=d", fillers: "mmph, nngh ♥" });
    for (const junk of ["", "VG1.", "VG1.!!!", "VB1.abc", mouth.encodeGag({ swaps: [], fillers: [] }), `VG1.${"A".repeat(7000)}`]) assert.equal(mouth.decodeGag(junk), null);
    assert.equal(mouth.decodeGag(mouth.encodeGag({ swaps: [["a=b", "c"], ["x", "y,z"], ["k", ""]], fillers: ["a, b"] })).swaps, "k=", "nothing that would read as two settings");
});

// ---- V10.5: pictures ----
await test("v105: every collar style, material and lettering draws, and nothing odd gets in", () => {
    const art = (extra, view = {}) => decodeURIComponent(collarArt.collarImage({ ...types.emptyState(), collar: "7", ...extra }, { motion: false, ...view }));
    for (const collarStyle of types.COLLAR_STYLES) assert.ok(art({ collarStyle }).includes(`data-part="${collarStyle}"`), collarStyle);
    assert.equal(new Set(types.COLLAR_STYLES.map(collarStyle => art({ collarStyle }))).size, types.COLLAR_STYLES.length);
    const gagged = { soft: [{ scope: { kind: "everywhere" }, layers: ["ball"], intensity: 5 }] };
    for (const material of types.MATERIALS.filter(m => m !== "plain")) assert.match(art(gagged, { material }), /id="weave".*mask="url\(#cut-gag\)"/, material);
    assert.ok(!art(gagged, { material: "plain" }).includes("weave") && !art(gagged, { material: "constructor" }).includes("weave"));
    for (const font of Object.keys(types.TAG_FONTS)) assert.ok(art({ collarName: "Kit" }, { font }).includes(`font-family="${types.TAG_FONTS[font]}"`), font);
    assert.ok(art({ collarName: "Kit" }, { font: '"><script>' }).includes('font-family="sans-serif"'));
    const holes = tight => art({ collarTight: tight }).match(/r="3\.4" fill="#d4a017"/g)?.length;
    assert.deepEqual([0, 1, 2, 3].map(holes), [1, 1, 1, 1], "one hole is filled");
    assert.notEqual(art({ collarTight: 1 }), art({ collarTight: 2 }));
    assert.match(art(gagged, { fit: { x: 10, y: -20, size: 80, turn: 5 } }), /translate\(130 132\) rotate\(5\) scale\(0\.8\)/);
    for (const fit of [{ x: 999, y: 0, size: 100, turn: 0 }, { x: "1", y: 0, size: 1, turn: 0 }, {}]) assert.ok(!art(gagged, { fit }).includes("scale(0"), JSON.stringify(fit));
});
await test("v105: materials, lettering and the fit travel over the link, and are checked on arrival", () => {
    const look = peer.lookOf(lookedAt(), NOW, "everything", { material: "lace", font: "script", fit: { x: 5, y: -4, size: 90, turn: 3 } });
    const back = peer.decodeFrame(peer.encodeFrame({ t: "look", id: "", look })).look;
    assert.deepEqual([back.m, back.e, back.t], ["lace", "script", [5, -4, 90, 3]]);
    const odd = peer.cleanLook({ g: ["ball"], m: "constructor", e: "__proto__", t: [1, 2, 3, 1e9] });
    assert.deepEqual([odd.m, odd.e, odd.t], [undefined, undefined, undefined]);
    assert.equal(peer.lookOf(lookedAt(), NOW, "collar", { material: "lace" }).m, undefined, "only the collar means only the collar");
});

// ---- V10.5: search, clock, clashes, words of help ----
await test("v105: one search finds tabs, settings, commands and the log, best first", () => {
    const items = [{ kind: "tab", id: "usage", title: "Usage" }, { kind: "setting", id: "gagOfDay", title: "gagOfDay", about: "a random gag" }, { kind: "setting", id: "x", title: "intensity", about: "how strong the gag of the day is" }, { kind: "command", id: "c", title: "!gag", about: "!gag ball 30m" }, { kind: "log", id: "l", title: "10:00 gagged" }];
    assert.deepEqual(search.findAll(items, "gag of").map(i => i.id), ["gagOfDay", "x"]);
    assert.deepEqual(search.findAll(items, "GAG").map(i => i.id), ["gagOfDay", "x", "c", "l"]);
    assert.deepEqual(search.findAll(items, "  "), []);
    assert.deepEqual(search.findAll(items, "gag [("), []);
});
await test("v105: a clock that jumps is noticed, an ordinary tick isn't", () => {
    assert.equal(clockCore.clockJump(undefined, { wall: NOW, steady: 0 }), 0);
    assert.equal(clockCore.clockJump({ wall: NOW, steady: 0 }, { wall: NOW + 10_500, steady: 10_000 }), 0);
    assert.equal(clockCore.clockJump({ wall: NOW, steady: 0 }, { wall: NOW + HOUR, steady: 10_000 }), HOUR - 10_000);
    assert.ok(clockCore.clockJump({ wall: NOW, steady: 0 }, { wall: NOW - HOUR, steady: 10_000 }) < 0);
    assert.match(clockCore.jumpLine(-HOUR), /went back by 1h/);
    assert.deepEqual(clockCore.clashesWith(name => name === "KeyboardSounds").length, 1);
});
await test("v105: every setting has an example, and a held one says why and who can", () => {
    for (const key of Object.keys(ownSettings.OWN_SETTINGS)) assert.match(intro.exampleOf(key), new RegExp(`!set ${key} \\S`), key);
    withOwners();
    globalThis.users = { 7: { username: "seven" }, 8: { username: "eight" } };
    globalThis.store.sealedSwitches = true;
    state.setState(types.emptyState());
    assert.equal(ownerRt.whyHeld("penaltyEscalate"), "");
    state.setState(COLLARED());
    globalThis.store.penaltyEscalate = true;
    engine.holdSeal?.();
    const why = ownerRt.whyHeld("penaltyEscalate");
    assert.match(why, /Sealed switches/);
    assert.match(why, /seven or eight.* can change it with !config penaltyEscalate/);
    assert.equal(ownerRt.mayChange("penaltyEscalate", false), false);
    assert.equal(ownerRt.mayChange("timeStyle", "date"), true, "how it looks is never held");
    globalThis.store.sealedSwitches = false;
    globalThis.users = undefined;
    state.setState(types.emptyState());
});

// ---- V10.5: codes as pictures, updates ----
await test("v105: a QR picture has its three corners, and too long gives none", () => {
    const grid = qr.qrCode("VB1.hello");
    assert.equal(grid.length % 4, 1);
    for (const [x, y] of [[0, 0], [grid.length - 7, 0], [0, grid.length - 7]]) assert.ok(grid[y].slice(x, x + 7).every(Boolean) && !grid[y + 1][x + 1]);
    assert.equal(qr.qrCode("x".repeat(1273)).length, 117);
    assert.equal(qr.qrCode("x".repeat(1274)), null);
    assert.match(qr.qrImage("hi"), /^data:image\/svg/);
});
await test("v105: what is new comes from that version's part of the changelog, and only our repository updates", () => {
    const log = "# Changelog\r\n\r\n## V10.5\r\n\r\n- **One:** a\r\n  longer line\r\n- Two `x`\r\n\r\n## V10.4\r\n\r\n- Old\r\n";
    assert.deepEqual(update.notesFor(log, "10.5"), ["One: a longer line", "Two x"]);
    assert.deepEqual(update.notesFor(log, "9.9"), []);
    for (const url of ["https://github.com/MinVT-dev/Voicebox", "https://github.com/MinVT-dev/Voicebox.git", "git@github.com:MinVT-dev/Voicebox.git"]) assert.ok(update.REPO.test(url), url);
    for (const url of ["https://github.com/evil/Voicebox", "https://github.com/MinVT-dev/Voicebox.git.evil.com", "https://evil.com/https://github.com/MinVT-dev/Voicebox", ""]) assert.ok(!update.REPO.test(url), url);
});

// ---- V10.5: add-ons ----
const BOT = "123456789" + ":AAabcdefghijklmnopqrstuvwxyz_1234567";
await test("v105: a bot's messages go to Telegram alone, and its key is never written down", async () => {
    assert.ok(addonCore.allowedUrl("telegram", `https://api.telegram.org/bot${BOT}/sendMessage`));
    for (const url of [`http://api.telegram.org/bot${BOT}/sendMessage`, `https://evil.com/bot${BOT}/sendMessage`, `https://api.telegram.org/bot${BOT}/deleteWebhook`, `https://api.telegram.org/bot${BOT}/sendMessage/../getUpdates`]) assert.equal(addonCore.allowedUrl("telegram", url), null, url);
    assert.ok(!JSON.stringify(addonCore.whereOf(`https://api.telegram.org/bot${BOT}/sendMessage`)).includes("AAabc"));
    const calls = [];
    const transport = addonRt.addonHooks.transport;
    addonRt.addonHooks.transport = async (id, req) => { calls.push([id, req]); return { status: 200, text: "{}" }; };
    Object.assign(globalThis.store, { addonTelegram: true, addonTelegramToken: BOT, addonTelegramChat: "424242", addonWebhook: true, addonWebhookUrl: "https://my.server/hook/secretpath" });
    addonRt.pushEverywhere("Strike 2");
    await wait();
    const [tg, hook] = [calls.find(c => c[0] === "telegram"), calls.find(c => c[0] === "webhook")];
    assert.deepEqual([JSON.parse(tg[1].body).chat_id, JSON.parse(tg[1].body).text], ["424242", "Strike 2"]);
    assert.deepEqual(Object.keys(JSON.parse(hook[1].body)), ["from", "kind", "title", "text", "at"]);
    const written = addonRt.recentCalls().join("\n");
    assert.ok(!written.includes("AAabc") && !written.includes("secretpath"), written);
    // switched off: nothing goes
    calls.length = 0;
    Object.assign(globalThis.store, { addonTelegram: false, addonWebhook: false });
    addonRt.pushEverywhere("Strike 3");
    await wait();
    assert.equal(calls.length, 0);
    assert.equal(addonCore.allowedUrl("webhook", "http://example.com/x"), null, "plain http only at home");
    assert.ok(addonCore.allowedUrl("webhook", "http://192.168.1.5:8123/api/webhook/x"));
    addonRt.addonHooks.transport = transport;
    addonRt.forgetAddon("telegram");
    addonRt.forgetAddon("webhook");
    assert.equal(globalThis.store.addonTelegramToken, "");
});
await test("v105: a test names the first missing piece before calling anything", async () => {
    const transport = addonRt.addonHooks.transport;
    let called = 0;
    addonRt.addonHooks.transport = async () => { called++; return { status: 401, text: "" }; };
    Object.assign(globalThis.store, { addonTelegramToken: "", addonTelegramChat: "" });
    assert.deepEqual(await addonRt.diagnoseAddon("telegram"), ["✖ Not yet: a bot token is saved"]);
    globalThis.store.addonTelegramToken = "nonsense";
    assert.match((await addonRt.diagnoseAddon("telegram")).at(-1), /Not yet: it looks like a bot token/);
    assert.equal(called, 0);
    Object.assign(globalThis.store, { addonTelegramToken: BOT, addonTelegramChat: "424242" });
    assert.match((await addonRt.diagnoseAddon("telegram")).at(-1), /the bot's token was refused/);
    for (const id of addonCore.CONNECTOR_IDS) assert.ok(addonRt.addonSteps(id).length, id);
    addonRt.addonHooks.transport = transport;
    addonRt.forgetAddon("telegram");
});
await test("v105: MQTT says hello, publishes and leaves, against a real socket", async () => {
    const net = await import("node:net");
    const got = [];
    let answer = Buffer.from([0x20, 2, 0, 0]);
    const broker = net.createServer(socket => socket.on("data", data => { if (!got.length) socket.write(answer); got.push(data); }).on("error", () => {}));
    await new Promise(resolve => broker.listen(0, "127.0.0.1", resolve));
    const at = `mqtt://127.0.0.1:${broker.address().port}`;
    assert.deepEqual(await nativeSide.mqttPublish({}, at, { user: "me", password: "pw" }, [{ topic: "voicebox/status", payload: "{\"gagged\":true}", retain: true }]), { ok: true });
    await pause(30);
    const all = Buffer.concat(got);
    assert.equal(all[0], 0x10);
    assert.equal(all.subarray(4, 8).toString(), "MQTT");
    assert.ok(all.includes("voicebox/status{\"gagged\":true}") && all.includes("pw"));
    assert.ok(all.includes(Buffer.from([0x31])), "kept by the broker");
    assert.deepEqual([...all.subarray(-2)], [0xe0, 0]);
    got.length = 0;
    answer = Buffer.from([0x20, 2, 0, 4]);
    assert.match((await nativeSide.mqttPublish({}, at, {}, [{ topic: "a", payload: "b" }])).error, /name or password was refused/);
    broker.close();
    assert.match((await nativeSide.mqttPublish({}, at, {}, [{ topic: "a", payload: "b" }])).error, /couldn't be reached \(ECONNREFUSED\)/);
    assert.equal(mqtt.mqttAddress("mqtt://broker.example.com"), null, "plain only at home");
    assert.deepEqual(mqtt.mqttAddress("mqtts://broker.example.com"), { host: "broker.example.com", port: 8883, tls: true });
    assert.deepEqual(mqtt.mqttAddress("mqtt://homeassistant.local:1884"), { host: "homeassistant.local", port: 1884, tls: false });
    for (const bad of ["http://x", "mqtts://me:pw@x.com", "mqtts://x.com/path", "nonsense"]) assert.equal(mqtt.mqttAddress(bad), null, bad);
    for (const bad of ["a/#", "a/+", "/a", "a b", ""]) assert.equal(mqtt.mqttTopicOk(bad), false, bad);
    const long = mqtt.publishPacket({ topic: "t", payload: "x".repeat(300) });
    assert.deepEqual([long[1], long[2]], [303 % 128 | 128, 2], "long lengths take two bytes");
});
await test("v105: the status for a smart home is plain facts, sent when it changes", async () => {
    const out = [];
    const old = addonRt.addonHooks.mqtt;
    addonRt.addonHooks.mqtt = async (broker, login, messages) => { out.push(...messages); return { ok: true }; };
    Object.assign(globalThis.store, { addonMqtt: true, addonMqttUrl: "mqtt://homeassistant.local", addonMqttTopic: "voicebox" });
    state.setState(COLLARED({ collarName: "Secretname" }));
    addonRt.tickAddons(Date.now() + HOUR);
    await wait();
    assert.equal(out.length, 1);
    assert.deepEqual([out[0].topic, out[0].retain, JSON.parse(out[0].payload).collared], ["voicebox/status", true, true]);
    assert.ok(!out[0].payload.includes("Secretname"));
    addonRt.tickAddons(Date.now() + 2 * HOUR);
    await wait();
    assert.equal(out.length, 1, "the same is not sent twice");
    addonRt.addonHooks.mqtt = old;
    addonRt.forgetAddon("mqtt");
    state.setState(types.emptyState());
});
await test("v105: every changed screen draws, free and collared, with and without something to show", () => {
    // each part is run as a function: a wrong name or a missing import would throw here
    const draw = node => {
        if (Array.isArray(node)) return node.forEach(draw);
        if (!node || typeof node !== "object") return;
        if (typeof node.type === "function") return draw(node.type(node.props));
        draw(node.props?.children);
    };
    const place = { channelId: "900" };
    for (const now of [types.emptyState(), COLLARED({ soft: [{ scope: { kind: "everywhere" }, layers: ["ball"], intensity: 5 }] })]) {
        state.setState(now);
        draw(screens.UsageTab());
        draw(screens.AllSettingsTab({ find: "" }));
        draw(screens.AllSettingsTab({ find: "gagOfDay" }));
        draw(screens.HealthSection());
        draw(screens.AddonsTab());
        draw(screens.MyCollarTab({ state: now, now: Date.now(), place }));
        draw(screens.SafetySection({ state: now }));
        draw(screens.SearchResults({ typed: "gag", tabs: [["gag", "Gag"]], state: now, open() {} }));
    }
    state.setState(types.emptyState());
});

await test("v105: no way in lets an owner be given the off switch while you're held", () => {
    withOwners();
    globalThis.store.ownerSafeword = false;
    globalThis.store.sealedSwitches = false;
    state.setState(COLLARED());
    assert.match(ownerRt.changeSetting("ownerSafeword", "on").text, /only allow that when you aren't/);
    globalThis.store.modes = { sneaky: { ownerSafeword: true, intensity: 4 } };
    ownerRt.applyBundle("sneaky");
    assert.equal(globalThis.store.ownerSafeword, false, "not by a setup");
    assert.ok(!("ownerSafeword" in bundles.decodeSetup(bundles.CODE_PREFIX + btoa(JSON.stringify({ n: "x", s: { ownerSafeword: true, intensity: 3 } })).replace(/=+$/, "")).bundle), "not by a code");
    state.setState(types.emptyState());
    globalThis.store.ownerSafeword = true;
    const saved = takeBackup();
    globalThis.store.ownerSafeword = false;
    state.setState(COLLARED());
    applyBackup(saved);
    assert.equal(globalThis.store.ownerSafeword, false, "not by a backup");
    // while free it is yours to give, and taking it back works even while held
    state.setState(types.emptyState());
    withOwners();
    assert.ok(ownerRt.changeSetting("ownerSafeword", "on").ok);
    state.setState(COLLARED());
    assert.ok(ownerRt.changeSetting("ownerSafeword", "off").ok);
    assert.equal(globalThis.store.ownerSafeword, false);
    globalThis.store.modes = {};
    state.setState(types.emptyState());
});
await test("v105: what holds you includes what is only on for a while, and rules for some places", () => {
    state.setState(types.emptyState());
    const free = sendRt.holdNow();
    for (const more of [{ timed: [{ type: "layer", layer: "tape", until: Date.now() + HOUR }] }, { condRules: [{ id: "1", by: "7", rules: {} }] }, { collar: "7" }]) {
        state.setState({ ...types.emptyState(), ...more });
        assert.notEqual(sendRt.holdNow(), free, JSON.stringify(more));
    }
    state.setState({ ...types.emptyState(), sent: [Date.now()] });
    assert.equal(sendRt.holdNow(), free, "having said something is no change");
    state.setState(types.emptyState());
});

// ---- effects (V10.6) ----
{
    const all = Object.fromEntries(Object.keys(types.DEFAULT_PERMISSIONS).map(key => [key, true]));
    const boss = { kind: "keyholder", id: "7", perms: all };
    const other = { kind: "keyholder", id: "8", perms: all };
    /** a run of commands, each of which has to be taken */
    const did = (state, lines, actor = boss, extra = {}) => lines.reduce((s, text) => {
        const r = run(s, text, actor, extra);
        assert.ok(!r.refused, `${text}: ${r.reply}`);
        return r.state;
    }, state);
    const said = (state, text, extra = {}) => { const d = out(state, text, extra); return d.content ?? d.reason; };

    await test("effects: every switch goes on and off, needs its permission, and goes with a release", () => {
        for (const name of fx.FX_LIST) {
            const spec = fx.specOf(name);
            const base = did(spec.collar ? did(types.emptyState(), ["!collar"]) : locked(), name === "name" ? ["!petname Pip"] : name === "spread" ? ["!cursed hood 10m"] : []);
            const line = `!fx ${name}${spec.choices ? ` ${spec.choices[0]}` : ""}`;
            assert.ok(run(base, line, { kind: "keyholder", id: "7", perms: { ...all, [spec.needs]: false } }).refused, `${name} without ${spec.needs}`);
            const on = did(base, [line]);
            assert.ok(fx.fxOn(on, name, NOW), name);
            assert.ok(!fx.fxOn(did(on, [`!fx ${name} off`]), name, NOW), `${name} off`);
            assert.equal(lock.releaseEverything(on, NOW).fx, undefined, name);
            assert.equal(lock.releaseEverything(on, NOW).collarFx, undefined, name);
        }
        assert.ok(run(types.emptyState(), "!fx leash short", boss).refused, "no collar");
        const both = did(locked(), ["!collar", "!fx leash short", "!fx fog"]);
        const freed = lock.releaseLock(both, "keyholder", NOW);
        assert.equal(freed.fx, undefined);
        assert.ok(freed.collarFx.on.leash, "the collar's own stay with it");
    });

    await test("effects: numbers have no highest value, and odd words are refused", () => {
        assert.equal(did(locked(), ["!fx memory 5000"]).fx.on.memory.count, 5000);
        assert.deepEqual(did(locked(), ["!fx clumsy 40d 9d"]).fx.on.clumsy.times, [40 * types.DAY, 9 * types.DAY]);
        for (const line of ["!fx nope", "!fx hood", "!fx hood sideways", "!fx dust 10", "!strength all 11", "!plan cuffs", "!plan 5m", "!knots cuffs", "!pump 11", "!velvet here https://a.b", "!rare !unlock", "!path 30d 7d", "!notch 4 cuffs", "!strikes speech 1: nonsense"])
            assert.ok(!commands.parseCommand(line).ok, line);
    });

    await test("effects: whoever set one ends it, or the collar's holder; the wearer only while their safeword works", () => {
        const on = did(locked(), ["!fx numb 5m"]);
        assert.ok(run(on, "!fx numb off", other).refused);
        assert.ok(run(on, "!fx numb off").refused, "the wearer can't end a keyholder's");
        assert.ok(run(on, "!fx numb 5h").refused, "nor change it");
        assert.ok(!run({ ...on, collar: "8" }, "!fx numb off", other).refused);
        const own = did(types.emptyState(), ["!fx dust 1m"], { kind: "self" });
        assert.ok(!run(own, "!fx dust off").refused);
        const held = { ...own, lock: { ...locked().lock, safeword: false } };
        const free = actions.safewordWorks?.(held);
        if (free === false) assert.ok(run(held, "!fx dust off").refused);
    });

    await test("effects: under a steel collar other keyholders only add", () => {
        const steel = { ...did(locked(), ["!collar steel"]), collarLevel: "steel" };
        assert.ok(!run(steel, "!fx fog", other).refused);
        assert.ok(!run(steel, "!strength all 8", other).refused);
        assert.ok(!run(steel, "!plan cuffs 10% for 5m", other).refused);
        for (const line of ["!strength all 2", "!fx pull", "!fx typing", "!fx fog off", "!odds light", "!fx leash long"]) assert.ok(run(steel, line, other).refused, line);
    });

    await test("effects: strength is unchanged until set, goes 1 to 10, and a locked dial only goes up", () => {
        assert.equal(fx.strengthOf(locked(), "blindfold", NOW), 5);
        let s = did(locked(), ["!strength blindfold 8", "!strength all up"]);
        assert.equal(fx.strengthOf(s, "blindfold", NOW), 9);
        assert.equal(fx.strengthOf(s, "mitts", NOW), 6);
        s = did(s, ["!strength all up", "!strength all up", "!strength all up", "!strength all up", "!strength all up"]);
        assert.equal(fx.strengthOf(s, "blindfold", NOW), 10);
        s = did(s, ["!fx dial 1h"]);
        assert.ok(run(s, "!strength all down", boss).refused);
        assert.ok(run(s, "!strength all off", boss).refused);
        assert.ok(!run(s, "!strength all down", boss, { now: NOW + HOUR + 1 }).refused);
    });

    await test("effects: the attention bar and typing move the strength", () => {
        const s = did(locked(), ["!fx attention", "!fx typing"]);
        assert.equal(fx.strengthOf(s, "fog", NOW, 100), 5);
        assert.equal(fx.strengthOf(s, "fog", NOW, 0), 10);
        fxAct.setTyping(10);
        assert.equal(fx.strengthOf(s, "fog", NOW), 8);
        fxAct.setTyping(1);
        assert.equal(fx.strengthOf(s, "fog", NOW), 3);
        fxAct.setTyping(0);
    });

    await test("effects: knots each take their own small task before the piece comes off", () => {
        let s = did(locked(), ["!restrain cuffs on", "!knots cuffs 2"]);
        assert.ok(run(s, "!restrain cuffs off", boss).refused);
        assert.ok(run(s, "!untie wrong").refused);
        for (const left of [2, 1]) {
            assert.equal(s.fx.knots.cuffs.left, left);
            s = did(s, [`!untie ${fxAct.knotTask(s.fx.knots.cuffs).answer}`], { kind: "self" });
        }
        assert.equal(s.restraints.cuffs, false);
        assert.equal(s.fx.knots, undefined);
        assert.ok(run(did(locked(), ["!restrain cuffs on", "!knots cuffs 2"]), "!untie", boss).refused, "only the wearer unties");
    });

    await test("effects: buckles open one at a time, with a wait between", () => {
        let s = did(locked(), ["!restrain hood on", "!buckles hood 2 2m"]);
        s = did(s, ["!unbuckle hood"], { kind: "self" });
        assert.ok(run(s, "!unbuckle hood").refused);
        s = did(s, ["!unbuckle hood"], { kind: "self" }, { now: NOW + 2 * MINUTE });
        assert.equal(s.restraints.hood, false);
    });

    await test("effects: pieces put on in a hurry are tangled, and come off in their own order", () => {
        let s = did(locked(), ["!fx tangled 30s 5m", "!restrain mitts on", "!restrain cuffs on"]);
        assert.equal(s.fx.tangled.mitts, undefined);
        assert.ok(run(s, "!restrain cuffs off", boss).refused);
        assert.ok(!run(s, "!restrain cuffs off", boss, { now: NOW + 5 * MINUTE }).refused);
        s = did(locked(), ["!restrain mitts on", "!restrain cuffs on", "!restrain hood on", "!fx order"]);
        const order = [];
        while (fx.nextInOrder(s)) {
            const next = fx.nextInOrder(s);
            for (const wrong of ["mitts", "cuffs", "hood"].filter(key => s.restraints[key] && key !== next)) assert.ok(run(s, `!restrain ${wrong} off`, boss).refused);
            order.push(next);
            s = did(s, [`!restrain ${next} off`]);
        }
        assert.equal(order.length, 3);
    });

    await test("effects: a pair that pulls lets one go and tightens the other", () => {
        const s = did(locked(), ["!restrain mitts on", "!restrain hobble on", "!pair mitts hobble"]);
        assert.ok(run(s, "!restrain mitts off", boss).refused);
        const after = did(s, ["!fx pull", "!restrain mitts off"]);
        assert.equal(fx.stepsOf(after, "hobble"), 1);
        assert.equal(fx.strengthOf(after, "hobble", NOW), 6);
    });

    await test("effects: memory, a fit check and straining each move a piece by steps", () => {
        let s = did(locked(), ["!fx memory 2", "!restrain mitts on", "!restrain mitts off", "!restrain mitts on"]);
        assert.equal(fx.stepsOf(s, "mitts"), 1);
        s = did(s, ["!fitcheck mitts"]);
        s = did(s, ["!fits loose"], { kind: "self" });
        assert.equal(fx.stepsOf(s, "mitts"), 2);
        assert.ok(run(s, "!fits tight").refused, "asked once, answered once");
        s = did(s, ["!fx strain 1m"]);
        s = fxAct.foughtFx(s, "Mittens: no", NOW, () => 0.5).state;
        assert.equal(fx.stepsOf(s, "mitts"), 3);
        assert.equal(fx.stepsOf(fxAct.tickFx(s, NOW + 30_000, () => 0.5, []).state, "mitts"), 3);
        assert.equal(fx.stepsOf(fxAct.tickFx(s, NOW + MINUTE, () => 0.5, []).state, "mitts"), 2);
        // a piece without a strength of its own pulls on the gag instead
        const plain = did(locked(), ["!restrain hush on"]);
        const tight = { ...plain, fx: { steps: { hush: 2 } } };
        assert.equal(events.wornGag(tight, tight.lock.gag, true, NOW).intensity, Math.min(types.MAX_INTENSITY, events.wornGag(plain, plain.lock.gag, true, NOW).intensity + 2));
    });

    await test("effects: the struggle meter fills, then lands what was chosen and starts again", () => {
        let step = { state: did(locked(), ["!fx fight 3 corner 5m"]) };
        for (let i = 0; i < 2; i++) step = fxAct.foughtFx(step.state, "no", NOW, () => 0.5);
        assert.equal(step.state.fx.fought, 2);
        assert.equal(lock.cornered(step.state, NOW), 0 || lock.cornered(locked(), NOW));
        step = fxAct.foughtFx(step.state, "no", NOW, () => 0.5);
        assert.equal(step.state.fx.fought, 0);
        assert.ok(lock.cornered(step.state, NOW) > NOW);
        assert.equal(step.notices.length, 1);
    });

    await test("effects: a hood in stages adds eyes, then ears", () => {
        const s = did(locked(), ["!restrain hood on", "!fx hood eyes"]);
        assert.ok(events.effectiveRestraints(s, NOW).blindfold);
        assert.ok(!events.effectiveRestraints(s, NOW).earmuffs);
        assert.ok(events.effectiveRestraints(did(s, ["!fx hood closed"]), NOW).earmuffs);
        assert.ok(!events.effectiveRestraints(did(s, ["!fx hood open"]), NOW).blindfold);
    });

    await test("effects: a velvet rope and a short leash close chats, never a keyholder's DM", () => {
        const dm = { ...here, keyholderDm: true, dmWith: "7" };
        const s = did(types.emptyState(), ["!velvet here not before your chores"]);
        assert.match(events.holdOn(s, here, NOW, []).reason, /not before your chores/);
        assert.equal(events.holdOn(s, dm, NOW, []), null);
        assert.equal(events.holdOn(did(s, ["!velvet off"]), here, NOW, []), null);
        let l = did(types.emptyState(), ["!collar", "!fx leash short"]);
        assert.equal(events.holdOn(l, here, NOW, []), null);
        l = fx.reached(l, here.channelId, NOW);
        assert.equal(events.holdOn(l, here, NOW, []), null, "the chat it reaches");
        const away = { ...here, channelId: "555" };
        assert.match(events.holdOn(l, away, NOW, []).reason, /already talked in, 1 of them/);
        assert.equal(events.holdOn(l, { ...away, keyholderDm: true }, NOW, []), null);
    });

    await test("effects: plans land by time, chance, growing chance, a word, and a mention", () => {
        const none = () => 0.999, sure = () => 0;
        let s = did(locked(), ["!plan cuffs 5m-40m for 2m-10m"]);
        const { next } = s.fx.plans[0].when;
        assert.ok(next >= NOW + 5 * MINUTE && next <= NOW + 40 * MINUTE);
        assert.equal(fxAct.tickFx(s, next - 1, none, []).state, s, "nothing changed, same state");
        const hit = fxAct.tickFx(s, next, sure, []);
        assert.ok(events.effectiveRestraints(hit.state, next).cuffs);
        assert.ok(hit.state.fx.plans[0].when.next > next);
        assert.equal(hit.notices[0].by, "7");

        s = did(locked(), ["!plan cuffs 10%"]);
        assert.ok(!events.effectiveRestraints(fxAct.saidFx(s, "hello", NOW, none, []).state, NOW).cuffs);
        assert.ok(events.effectiveRestraints(fxAct.saidFx(s, "hello", NOW, sure, []).state, NOW).cuffs);

        s = did(locked(), ["!plan cuffs grow 20%"]);
        const half = () => 0.5;
        s = fxAct.saidFx(s, "one", NOW, half, []).state;
        s = fxAct.saidFx(s, "two", NOW, half, []).state;
        assert.ok(!events.effectiveRestraints(s, NOW).cuffs);
        s = fxAct.saidFx(s, "three", NOW, half, []).state;
        assert.ok(events.effectiveRestraints(s, NOW).cuffs, "60% beats 50");
        assert.equal(s.fx.plans[0].when.missed, 0);

        s = did(locked(), ["!plan cuffs word please"]);
        assert.ok(!events.effectiveRestraints(fxAct.saidFx(s, "hello pleased", NOW, sure, []).state, NOW).cuffs);
        assert.ok(events.effectiveRestraints(fxAct.saidFx(s, "Oh, PLEASE!", NOW, none, []).state, NOW).cuffs);
        assert.ok(!run(s, "!plan", { kind: "self" }).reply.includes("please"), "the word isn't told");

        s = did(locked(), ["!plan cuffs called 10%"]);
        assert.ok(events.effectiveRestraints(fxAct.calledFx(s, NOW, sure, []).state, NOW).cuffs);
    });

    await test("effects: a warned plan lands later, one signed by anyone picks a holder, and odds shift it", () => {
        let s = did(locked(), ["!plan cuffs 10% for 4m warn anyone"]);
        const told = fxAct.saidFx(s, "hello", NOW, () => 0, ["9"]);
        assert.ok(!events.effectiveRestraints(told.state, NOW).cuffs);
        assert.equal(told.notices[0].by, "9");
        const later = fxAct.tickFx(told.state, NOW + fxAct.TELL_MS, () => 0, ["9"]);
        assert.ok(events.effectiveRestraints(later.state, NOW + fxAct.TELL_MS).cuffs);
        const lasts = mode => {
            const state = did(did(locked(), ["!plan cuffs 40% for 4m"]), [`!odds ${mode}`], { kind: "self" });
            const after = fxAct.saidFx(state, "hello", NOW, () => 0, []).state;
            return after.lock.effects.at(-1).until - NOW;
        };
        assert.deepEqual([lasts("light"), lasts("even"), lasts("strong")], [2 * MINUTE, 4 * MINUTE, 8 * MINUTE]);
    });

    await test("effects: a rare note keeps its words for the wearer's screen", () => {
        const r = run(locked(), "!rare 50 you found the kitten", boss);
        assert.ok(!r.reply.includes("kitten"));
        assert.equal(fxAct.saidFx(r.state, "hi", NOW, () => 0.5, []).notices.length, 0);
        assert.equal(fxAct.saidFx(r.state, "hi", NOW, () => 0, []).notices[0].text, "you found the kitten");
    });

    await test("effects: strikes count by kind, on a ladder of their own, and stamp the card", () => {
        let s = did(locked(), ["!strikes on", "!strikes movement 2: mitts", "!strikecard 2 corner 5m"]);
        s = penalties.addPenalty(s, "switchOff", NOW, () => 0.5, 1000).state;
        assert.equal(s.fx.kinds.count.movement, 1);
        assert.equal(s.fx.card.stamps, 1);
        const second = penalties.addPenalty(s, "switchOff", NOW + HOUR, () => 0.5, 1000);
        assert.ok(events.effectiveRestraints(second.state, NOW + HOUR).mitts);
        assert.ok(lock.cornered(second.state, NOW + HOUR));
        assert.match(second.summary, /strike card is full/i);
        assert.equal(second.state.fx.card.stamps, 0);
        assert.deepEqual(penalties.forgive(second.state, undefined, NOW).value.state.fx.kinds.count, {});
        assert.equal(did(s, ["!strikes add speech"]).fx.kinds.count.speech, 1);
    });

    await test("effects: a penalty made to fit suits the offence, and rudeness costs a word", () => {
        const s = did(locked(), ["!fx fitting"]);
        const hit = penalties.addPenalty(s, "blocked", NOW, () => 0.5, 1000);
        assert.ok(events.effectiveRestraints(hit.state, NOW).mitts);
        const spoken = fxAct.saidFx({ ...s, conduct: undefined }, "you absolute rascal", NOW, () => 0.9, []).state;
        const banned = fxAct.banLast(spoken, NOW);
        assert.equal(banned.word, "absolute");
        assert.deepEqual(banned.state.keyRules.forbidden, ["absolute"]);
        assert.equal(fxAct.banLast(locked(), NOW).word, undefined);
    });

    await test("effects: words are bitten off when sent too soon, and numb fingers miss letters after a while", () => {
        const s = did(types.emptyState(), ["!fx bite 5s"]);
        assert.equal(said(s, "hello wonderful people", { lastSentAt: NOW - 1000 }), "hel- wonder- peop-");
        assert.equal(out(s, "hello wonderful people", { lastSentAt: NOW - 6000 }).action, "pass");
        assert.equal(said(s, "look https://example.com/abcdefgh", { lastSentAt: NOW - 1000 }), "look- https://example.com/abcdefgh".replace("look-", "loo-"));
        let n = did(types.emptyState(), ["!fx numb 10m", "!strength numb 10", "!restrain mitts on"]);
        n = fxAct.tickFx(n, NOW, () => 0.5, []).state;
        const long = "this is a rather long message to send with very cold hands today";
        assert.equal(out(n, long, { now: NOW + 5 * MINUTE }).action, "pass");
        const later = said(n, long, { now: NOW + 11 * MINUTE });
        assert.notEqual(later, long);
        assert.equal(said(n, long, { now: NOW + 11 * MINUTE }), later, "the same words come out the same way");
    });

    await test("effects: drool, a slipped gag, a learning gag, and a clumsy mouth afterwards", () => {
        const long = "I would really like to tell you about everything that happened to me today at work";
        const base = gagged({ layers: ["muffled"], intensity: 5 });
        assert.ok(!said(base, long).includes("💧"));
        assert.ok(said(did(base, ["!fx drool"]), long).endsWith("💧"));
        assert.ok(!said(did(base, ["!fx drool"]), "short").includes("💧"));
        const slip = { ...did(base, ["!fx gagslip 100%"]) };
        const slipped = fxAct.saidFx(slip, "hello", NOW, () => 0, []).state;
        assert.ok(slipped.fx.slipped);
        const clear = said(slipped, "velvet orange banana elephant").split(/\s+/).filter(word => ["velvet", "orange", "banana", "elephant"].includes(word));
        assert.equal(clear.length, 1);
        assert.equal(said(slipped, "velvet orange"), said(base, "velvet orange"), "too short to choose from");
        assert.equal(did(slipped, ["!pushin"]).fx.slipped, undefined);

        let l = did(base, ["!fx learn 2"]);
        for (let i = 0; i < 2; i++) l = fxAct.saidFx(l, "banana", NOW, () => 0.9, []).state;
        assert.ok(!JSON.stringify(l).includes("banana"), "words are never kept");
        assert.equal(Object.values(l.fx.heard)[0], 2);

        let c = did(base, ["!fx clumsy 1h 5m"]);
        c = fxAct.tickFx(c, NOW, () => 0.5, []).state;
        const off = fxAct.tickFx({ ...c, soft: [] }, NOW + HOUR, () => 0.5, []).state;
        assert.notEqual(said(off, "hello beautiful people", { now: NOW + HOUR + MINUTE }), "hello beautiful people");
        assert.equal(out(off, "hello beautiful people", { now: NOW + HOUR + 6 * MINUTE }).action, "pass");
    });

    await test("effects: a pump adds steps to an inflatable gag and leaks", () => {
        assert.ok(run(gagged(), "!pump", boss).refused);
        const s = did(gagged({ layers: ["inflatable"], intensity: 3 }), ["!pump 3 10m"]);
        assert.equal(events.wornGag(s, s.soft[0], false, NOW).intensity, 6);
        const leaked = fxAct.tickFx(s, NOW + 20 * MINUTE, () => 0.5, []).state;
        assert.equal(leaked.fx.pump.n, 1);
        assert.equal(fxAct.tickFx(leaked, NOW + 40 * MINUTE, () => 0.5, []).state.fx.pump, undefined);
    });

    await test("effects: a collar's path is earned by days, and its notches put things on", () => {
        const s = did(types.emptyState(), ["!collar", "!path 7d 30d"]);
        const start = s.collarStart ?? NOW;
        assert.ok(run(s, "!collar steel", boss).refused);
        const day = 24 * HOUR;
        const older = { ...s, collarStart: start - 8 * day, collarDays: { 7: { ms: 8 * day, since: start, at: NOW } } };
        assert.equal(fx.pathLeft(older, "steel", NOW), 0);
        assert.ok(fx.pathLeft(older, "custom", NOW) > 0);
        const told = fxAct.tickFx(older, NOW, () => 0.5, []);
        assert.match(told.notices[0].text, /steel/);
        assert.equal(fxAct.tickFx(told.state, NOW, () => 0.5, []).notices.length, 0, "told once");
        const notched = did(s, ["!notch 2 meek", "!collar tight 1"]);
        assert.ok(!events.effectiveRestraints(notched, NOW).meek);
        assert.ok(events.effectiveRestraints(did(notched, ["!collar tight 2"]), NOW).meek);
    });

    await test("effects: suggestions fit what is worn and what the sender may do, and a surprise runs one", () => {
        const r = run(locked(), "!suggest", boss);
        assert.equal(r.state.fx.offered.length, 3);
        for (const [line] of fxAct.suited(locked(), NOW)) assert.ok(commands.parseCommand(line)?.ok, line);
        for (const [line] of fxAct.suited(types.emptyState(), NOW)) assert.ok(commands.parseCommand(line)?.ok, line);
        for (const [line, needs] of fxAct.suited(did(locked(), ["!collar"]), NOW)) assert.ok(!run(did(locked(), ["!collar"]), line, boss).refused, `${line} ${needs}`);
        const picked = run(r.state, "!surprise 2", boss);
        assert.equal(picked.run.length, 1);
        assert.equal(picked.run[0].name, commands.parseCommand(r.state.fx.offered[1]).command.name);
        const few = { kind: "keyholder", id: "7", perms: Object.fromEntries(Object.keys(all).map(key => [key, false])) };
        assert.ok(run(locked(), "!surprise", few).refused);
    });

    await test("effects: guessing a toy's pattern ends it early, one guess a minute", () => {
        let s = did(locked(), ["!toy feather 5m wave", "!fx patterns"]);
        s = did(s, ["!pattern pulse"], { kind: "self" });
        assert.equal(s.toys.length, 1);
        assert.ok(run(s, "!pattern wave").refused);
        s = did(s, ["!pattern wave"], { kind: "self" }, { now: NOW + 2 * MINUTE });
        assert.equal(s.toys.length, 0);
    });

    await test("effects: toys pulse with a keyholder's words and play the closing tune", () => {
        const toy = { from: NOW, until: NOW + HOUR, strength: 4, name: "wand", by: "7", pattern: "words" };
        assert.equal(toys.toyLevel(toy, NOW + 100, {}), 0);
        assert.equal(toys.toyLevel(toy, NOW + 100, { words: { at: NOW, n: 2 } }), 4);
        assert.equal(toys.toyLevel(toy, NOW + 300, { words: { at: NOW, n: 2 } }), 0);
        assert.equal(toys.toyLevel(toy, NOW + 900, { words: { at: NOW, n: 2 } }), 0);
        assert.deepEqual([0, 200, 600, 2000].map(ms => toys.toyLevel({ ...toy, pattern: "tune" }, NOW + ms)), [2, 0, 2, 4]);
    });

    await test("effects: a removed keyholder's go with them, and a damaged one never takes the state down", () => {
        const s = did(did(locked(), ["!fx fog", "!plan cuffs 10%", "!strength all 8"]), ["!collar", "!fx react"], other);
        const left = fxAct.pruneFx(s, id => id === "8");
        assert.equal(left.fx.on, undefined);
        assert.equal(left.fx.plans.length, 0);
        assert.equal(left.fx.strength, undefined);
        assert.ok(left.collarFx.on.react);
        assert.equal(fxAct.pruneFx(s, () => true), s);
        assert.equal(repair.works({ ...locked(), fx: { plans: [null] } }, NOW), false);
        assert.ok(repair.works(s, NOW));
    });

    const untied = (s, actor = { kind: "self" }) => {
        while (s.fx?.knots?.cuffs?.left) s = did(s, [`!untie ${fxAct.knotTask(s.fx.knots.cuffs).answer}`], actor);
        return s;
    };
    await test("effects: knots and buckles are no way out of what a keyholder put on", () => {
        const held = [did(locked(), ["!restrain cuffs on"]), did(types.emptyState(), ["!collar", "!restrain cuffs on"]), { ...did(types.emptyState(), ["!restrain cuffs on"]), safewordOff: true }];
        for (const s of held) for (const line of ["!knots cuffs 1", "!buckles cuffs 1 1s"]) assert.ok(run(s, line).refused, line);
        // tied while free, then locked: the knots open, the piece stays
        const own = did(types.emptyState(), ["!restrain cuffs on", "!knots cuffs 1"], { kind: "self" });
        assert.equal(untied(own).restraints.cuffs, false, "all your own, so it comes off");
        assert.equal(untied({ ...own, lock: locked().lock }).restraints.cuffs, true);
        // a keyholder's own knots do let it go
        assert.equal(untied(did(locked(), ["!restrain cuffs on", "!knots cuffs 2"])).restraints.cuffs, false);
        // under a steel collar, knots of somebody who doesn't hold it only add
        const steel = did(types.emptyState(), ["!collar steel", "!restrain cuffs on"]);
        assert.equal(untied(did(steel, ["!knots cuffs 1"], other)).restraints.cuffs, true);
        assert.equal(untied(did(steel, ["!knots cuffs 1"])).restraints.cuffs, false);
        // the same when it is your setting that makes a leather collar its holder's alone
        const leather = did(did(types.emptyState(), ["!collar", "!restrain cuffs on"]), ["!knots cuffs 1"], other);
        const answer = `!untie ${fxAct.knotTask(leather.fx.knots.cuffs).answer}`;
        assert.equal(run(leather, answer, { kind: "self" }, { config: { ...cmdConfig, holderOnly: true } }).state.restraints.cuffs, true);
        assert.equal(run(leather, answer).state.restraints.cuffs, false);
    });
    await test("effects: a fit check of somebody who doesn't hold a steel collar loosens nothing", () => {
        const tight = did(types.emptyState(), ["!collar steel", "!restrain cuffs on", "!fitcheck cuffs"]);
        const more = did(did(tight, ["!fits loose"], { kind: "self" }), ["!fitcheck cuffs"], other);
        assert.equal(fx.stepsOf(more, "cuffs"), 1);
        assert.equal(fx.stepsOf(did(more, ["!fits tight"], { kind: "self" }), "cuffs"), 1);
    });
    await test("effects: raising the strength or pumping doesn't make somebody else's yours to lower", () => {
        const strong = did(locked(), ["!strength 7"]);
        const raised = did(strong, ["!strength up"], other);
        assert.ok(run(raised, "!strength 2", other).refused);
        assert.equal(did(raised, ["!strength 2"]).fx.strength.all, 2, "whoever set it still can");
        const gag = locked({ gag: { layers: ["inflatable"], intensity: 5 } });
        const pumped = did(gag, ["!pump 3 1h"]);
        const by8 = did(pumped, ["!pump 1 1s"], other);
        assert.deepEqual([by8.fx.pump.n, by8.fx.pump.by, by8.fx.pump.leakMs], [4, "7", HOUR]);
        assert.ok(run(by8, "!pump off", other).refused);
        assert.equal(did(pumped, ["!pump 1 1s"], { kind: "self" }).fx.pump.leakMs, HOUR);
        assert.equal(did(did(gag, ["!pump 3"]), ["!pump 1 1s"], other).fx.pump.leakMs, undefined, "no leak where there was none");
        assert.equal(did(pumped, ["!pump 1 1s"]).fx.pump.leakMs, 1000);
    });
    await test("effects: what you set yourself becomes a keyholder's once they add to it", () => {
        const me = { kind: "self" };
        const raised = did(did(types.emptyState(), ["!strength 6"], me), ["!strength up"], other);
        assert.equal(raised.fx.strengthBy, "8");
        assert.ok(run(raised, "!strength 2", me).refused);
        const gag = { ...types.emptyState(), soft: [{ ...locked().lock.gag, layers: ["inflatable"] }] };
        const pumped = did(did(gag, ["!pump 3 1s"], me), ["!pump 2"], other);
        assert.deepEqual([pumped.fx.pump.n, pumped.fx.pump.by, pumped.fx.pump.leakMs], [5, "8", undefined], "your quick leak doesn't stay in theirs");
        assert.ok(run(pumped, "!pump off", me).refused);
    });
    await test("effects: something weak you set yourself doesn't keep a keyholder from setting theirs", () => {
        const me = { kind: "self" };
        const mine = did(types.emptyState(), ["!restrain cuffs on", "!knots cuffs 1", "!fx fog on"], me);
        const theirs = did(mine, ["!knots cuffs 4", "!fx fog on"], other);
        assert.deepEqual([theirs.fx.knots.cuffs.of, theirs.fx.knots.cuffs.by, theirs.fx.on.fog.by], [4, "8", "8"]);
        assert.ok(run(theirs, "!fx fog off", me).refused);
        // your own stays yours while nobody touched it
        assert.ok(!run(mine, "!fx fog off", me).refused);
    });
    await test("effects: switching everything off at once takes the same permission as one by one", () => {
        const me = { kind: "self" };
        const bare = { kind: "keyholder", id: "8", perms: {} };
        const s = did(types.emptyState(), ["!fx fog on", "!plan hood 1h-2h"], me);
        for (const line of ["!fx off", "!fx fog off", "!plan off", "!plan off 1"]) assert.ok(run(s, line, bare).refused, line);
        // with the permission it works, and the wearer's own way out is as it was
        for (const line of ["!fx off", "!plan off"]) for (const actor of [other, me]) assert.ok(!run(s, line, actor).refused, line);
        // a collar's own effects are its holder's, whoever set them
        const worn = did(types.emptyState(), ["!collar", "!fx react on"]);
        assert.ok(run(worn, "!fx off", other).refused);
    });
    await test("effects: a strike of somebody without the toys permission starts no toy", () => {
        const plain = { kind: "keyholder", id: "8", perms: { ...all, toys: false } };
        const s = did(locked(), ["!collar", "!strikes on", "!conduct 1: whisper"]);
        s.fx.kinds.ladder = { manners: "1: wand + hood" };
        s.fx.card = { by: "7", size: 1, stamps: 0, back: "wand", ms: 5 * MINUTE };
        for (const line of ["!strikes add manners", "!strike"]) {
            const mild = did(s, [line], plain);
            assert.ok(!mild.toys?.length, line);
            assert.equal(mild.fx.kinds.count.manners, 1, "the strike still counts");
            assert.equal(mild.fx.card.stamps, 1, "the full card waits");
            assert.ok(!/wand/i.test(run(s, line, plain).reply), line);
            assert.ok(did(s, [line], boss).toys.length, "with the permission it starts");
            // and the next strike of somebody who may turns the waiting card in
            const paid = did({ ...mild, fx: { ...mild.fx, kinds: undefined } }, [line], boss);
            assert.ok(paid.toys.length && paid.fx.card.stamps === 0, line);
        }
        // a rule of the lock's own starts them as before
        assert.ok(penalties.addPenalty(s, "caps", Date.now(), () => 0.5, MINUTE).state.fx.card.stamps === 0);
    });
    const LIGHTER = ["!strength all 1", "!strength gag down", "!fx pull on", "!fx gagslip 100%", "!fx slip 1s", "!fx typing on", "!fx patterns on"];
    await test("effects: while something holds you, your own commands make nothing lighter", () => {
        const me = { kind: "self" };
        for (const held of [locked(), did(types.emptyState(), ["!collar"])]) {
            for (const line of LIGHTER) assert.ok(run(held, line, me).refused, line);
            assert.ok(!run(held, "!strength all 9", me).refused, "stronger is fine");
            assert.ok(!run(held, "!fx fog on", me).refused, "so is more");
            // what you added stays on too
            assert.ok(run(did(held, ["!fx fog on"], me), "!fx fog off", me).refused);
            assert.ok(run(did(held, ["!plan hood 1h-2h"], me), "!plan off", me).refused);
            assert.ok(run(did(held, ["!strength all 9"], me), "!strength off", me).refused);
        }
        assert.ok(run(did(types.emptyState(), ["!collar"]), "!fx notches on", me).refused);
        // with nothing holding you it is all yours
        for (const line of LIGHTER) assert.ok(!run(types.emptyState(), line, me).refused, line);
        // and with your own commands on, they undo no more than your safeword could
        const typed = { kind: "self", typed: true, id: "1" };
        const wide = { config: { ...cmdConfig, ownCommands: true } };
        for (const line of LIGHTER) {
            assert.ok(!run(locked(), line, typed, wide).refused, line);
            assert.ok(run(locked({ noSafeword: true }), line, typed, wide).refused, line);
            assert.ok(run(locked(), line, typed, { config: { ...cmdConfig, ownCommands: false } }).refused, line);
        }
    });
    await test("effects: running, your own commands off, a lock or a collar keeps its strength", async () => {
        await unattended();
        for (const held of [locked(), did(types.emptyState(), ["!collar"], boss, { now: Date.now() })]) for (const line of LIGHTER) {
            Object.assign(globalThis.store, { keyholders: { 7: all }, ownCommands: false });
            state.setState(held);
            assert.ok(engine.runCommand(commands.parseCommand(line).command, { kind: "self", typed: true, id: "1" }, engine.placeOf("100")).refused, line);
        }
        state.setState(types.emptyState());
    });
    await test("effects: somebody who doesn't hold a steel collar can't slip in what lightens it", () => {
        const steel = did(types.emptyState(), ["!collar steel"]);
        for (const line of ["!fx patterns on", "!fx typing on", "!fx gagslip 50%"]) assert.ok(run(steel, line, other).refused, line);
    });
    await test("effects: !punish without the toys permission starts no toy from a ladder or card", () => {
        const plain = { kind: "keyholder", id: "8", perms: { ...all, toys: false } };
        const s = did(locked(), ["!strikes on"]);
        s.fx.kinds.ladder = Object.fromEntries(fx.STRIKE_KINDS.map(kind => [kind, "1: wand hood"]));
        s.fx.card = { by: "7", size: 1, stamps: 0, back: "wand", ms: 5 * MINUTE };
        const mild = run(s, "!punish 5m", plain);
        assert.ok(!mild.refused, mild.reply);
        assert.ok(!mild.state.toys?.length);
        assert.ok(!/wand/i.test(mild.reply), mild.reply);
        assert.ok(mild.state.lock.effects.some(e => e.restraint === "hood"), "the rest of the rung still lands");
        assert.equal(mild.state.fx.card.stamps, 1, "and the full card waits");
        assert.ok(run(s, "!punish 5m", boss).state.toys.length);
        // the lock's own rules start them as they always did
        assert.ok(penalties.addPenalty(s, "caps", Date.now(), () => 0.5, MINUTE).state.toys.length);
    });
    await test("effects: running, a keyholder's last knot opens under a collar too", async () => {
        await unattended();
        Object.assign(globalThis.store, { keyholders: { 7: all }, ownCommands: false });
        const s = did(types.emptyState(), ["!collar", "!restrain cuffs on", "!knots cuffs 1"], boss, { now: Date.now() });
        state.setState(s);
        const line = `!untie ${fxAct.knotTask(s.fx.knots.cuffs).answer}`;
        const opened = engine.runCommand(commands.parseCommand(line).command, { kind: "self" }, engine.placeOf("100"));
        assert.ok(!opened.refused, opened.reply);
        assert.equal(state.getState().restraints.cuffs, false);
        state.setState(types.emptyState());
    });
    await test("effects: no collar design gives a part the same property twice, which would leave nothing drawn", () => {
        for (const style of types.COLLAR_STYLES) {
            const svg = decodeURIComponent(collarArt.collarImage({ ...did(types.emptyState(), ["!collar"]), collarStyle: style }));
            const twice = [...svg.matchAll(/<[a-zA-Z][^>]*>/g)].map(m => m[0]).filter(tag => {
                const names = [...tag.matchAll(/\s([\w:-]+)="/g)].map(m => m[1]);
                return new Set(names).size !== names.length;
            });
            assert.deepEqual(twice, [], style);
        }
    });
    await test("effects: the new collars, the notches and the tech screen are drawn", () => {
        const worn = style => ({ ...did(types.emptyState(), ["!collar"]), collarStyle: style });
        for (const style of ["posture", "oring", "tech", "maid", "cat", "corset", "harness", "band", "fur"])
            assert.ok(decodeURIComponent(collarArt.collarImage(worn(style))).includes(`data-part="${style}"`), style);
        const marked = did(locked(), ["!collar", "!fx notches"]);
        const drawn = strikes => decodeURIComponent(collarArt.collarImage({ ...marked, lock: { ...marked.lock, strikes } }));
        assert.ok(!drawn(0).includes('data-part="notches"'));
        assert.ok(drawn(3).includes('data-part="notches"'));
        assert.notEqual(drawn(3), drawn(4));
        assert.ok(decodeURIComponent(collarArt.collarImage(worn("tech"))).includes(">--<"));
    });
    const liveNow = lines => did(liveFull({ blockers: [] }), lines, boss, { now: Date.now() });
    const identityNow = async () => {
        plugin.flux.USER_SETTINGS_PROTO_UPDATE();
        await new Promise(r => setTimeout(r, 400));
    };
    await test("effects: strength changes how dark, late and loud things are, and the page's own blur", () => {
        const s = did(locked(), ["!strength 10"]);
        const worn = events.effectiveRestraints(did(s, ["!blindfold", "!restrain shortsight on"]), NOW);
        assert.equal(fxLook.darkAt(types.emptyState(), 40, NOW), 40, "untouched without effects");
        assert.equal(fxLook.darkAt(s, 40, NOW), 80);
        assert.equal(fxLook.darkAt(did(locked(), ["!strength 1"]), 40, NOW), 8);
        assert.ok(fxLook.muffledAt(s, 50, NOW) < 50);
        assert.match(fxLook.fxCss(s, worn, "1", NOW, false).join("\n"), /blur\(14\.0px\)/);
        assert.deepEqual(fxLook.fxCss(s, worn, "1", NOW, true), [], "nothing in a place left alone");
        assert.deepEqual(fxLook.fxCss(did(locked(), ["!strength 5"]), worn, "1", NOW, false), [], "5 is as it always was");
    });
    await test("effects: chains, slow steps, dust and fog are worked out from what is on", () => {
        const none = types.noRestraints();
        const chained = did(locked(), ["!fx chains"]);
        assert.equal(fxLook.scrollShare(chained, none, NOW), 1, "no metal, no weight");
        const one = fxLook.scrollShare(chained, { ...none, cuffs: true }, NOW), two = fxLook.scrollShare(chained, { ...none, cuffs: true, shackles: true }, NOW);
        assert.ok(two < one && one < 1 && two > 0);
        const stepping = did(locked(), ["!fx steps 3s"]);
        assert.deepEqual([0, 1, 2].map(n => fxLook.stepWait(stepping, n, NOW)), [0, 3000, 6000]);
        assert.equal(fxLook.stepWait(locked(), 5, NOW), 0);
        const dusty = did(locked(), ["!fx dust 10m"]);
        assert.equal(fxLook.dustShare(dusty, 0, NOW), 0);
        assert.ok(fxLook.dustShare(dusty, 5 * MINUTE, NOW) < fxLook.dustShare(dusty, 10 * MINUTE, NOW));
        assert.equal(fxLook.dustShare(dusty, 10 * MINUTE, NOW), fxLook.dustShare(dusty, HOUR, NOW), "it stops at its full amount");
        let fog = 0;
        for (let i = 0; i < 200; i++) fog = fxLook.fogAfterKey(fog, dusty, NOW);
        assert.equal(fog, 1);
        assert.equal(fxLook.fogAfterRest(fog, fxLook.CLEARS_MS), 0);
        assert.deepEqual([0, 0.5, 1].map(share => fxLook.ringVolume(20, 100, share)), [20, 60, 100]);
    });
    await test("effects: a name plate is only a number, on your own name", () => {
        const css = fxLook.fxCss(did(locked(), ["!fx number 12"]), types.noRestraints(), "1", NOW, false).join("\n");
        assert.match(css, /\[data-author-id="1"\][^}]*::after[^}]*content: "12"/);
        assert.deepEqual(fxLook.fxCss(did(locked(), ["!fx number 12"]), types.noRestraints(), "x\"]{}", NOW, false), []);
    });
    await test("effects: the display stand keeps your profile and picture, and lets the rest of your account be", () => {
        const s = did(locked(), ["!fx display 1h"]);
        for (const body of [{ bio: "hi" }, { avatar: "data:x" }, { banner: null }]) {
            const verdict = guard(s, "patch", { url: "/users/@me/profile", body });
            assert.equal(verdict.allow, false, JSON.stringify(body));
            assert.match(verdict.reason, /^Display stand/);
            assert.ok(guard(types.emptyState(), "patch", { url: "/users/@me/profile", body }).allow);
        }
        assert.ok(guard(s, "patch", { url: "/users/@me", body: { password: "p", new_password: "q" } }).allow, "a password can always change");
        assert.equal(guard(s, "patch", { url: "/guilds/50/members/@me", body: { nick: "x" } }).allow, false);
    });
    await test("effects: running, joined cuffs take two presses, and a command only ever one", async () => {
        await unattended();
        const cuffed = liveNow(["!collar", "!restrain cuffs on", "!fx joined"]);
        state.setState(cuffed);
        assert.equal((await type("let me talk")).result?.cancel, true, "the first press");
        assert.equal((await type("let me talk")).result?.cancel, undefined, "the second");
        assert.equal((await type("let me talk")).result?.cancel, true, "and again for the next one");
        assert.equal((await type("!status")).result?.cancel, undefined);
        state.setState(types.emptyState());
        assert.equal((await type("let me talk")).result?.cancel, undefined);
    });
    await test("effects: running, a fight fills the bar, a mention can set a plan off, and the collar's voice stays on your screen", async () => {
        await unattended();
        state.setState(liveNow(["!collar", "!fx fight 4", "!fx voice strict", "!plan corner called 100% for 2m-2m"]));
        engine.blocked("Armbinder: no pasting.");
        assert.equal(state.getState().fx.fought, 1);
        incoming("hey you", "9");
        assert.ok(lock.cornered(state.getState(), Date.now()), "the mention landed it");
        state.setState(liveNow(["!collar", "!plan corner called 100% for 2m-2m"]));
        incoming("hey all", "9", { mentions: [] });
        assert.ok(!lock.cornered(state.getState(), Date.now()), "no mention, nothing");
        state.setState(types.emptyState());
    });
    await test("effects: running, a status changed on the display stand goes back, and is yours again afterwards", async () => {
        await unattended();
        globalThis.customStatus = { text: "just me" };
        state.setState(liveNow(["!fx display 1h"]));
        await identityNow();
        globalThis.customStatus = { text: "let me out" };
        await identityNow();
        assert.equal(globalThis.customStatus.text, "just me");
        // a fresh start, so the wait between two status changes isn't sat out here
        await unattended();
        state.setState(types.emptyState());
        globalThis.customStatus = { text: "free" };
        await identityNow();
        assert.equal(globalThis.customStatus.text, "free");
    });
    await test("effects: running, a surprise answers as the command it picked, and suggestions change nothing", async () => {
        await unattended();
        Object.assign(globalThis.store, { keyholders: { 7: all } });
        state.setState(liveFull({ blockers: [] }));
        const send = line => engine.runCommand(commands.parseCommand(line).command, { kind: "keyholder", id: "7", perms: all }, engine.placeOf("100"));
        const how = () => { const { log, usage, ...rest } = state.getState(); return JSON.stringify({ ...rest, fx: { ...rest.fx, offered: undefined }, lock: { ...rest.lock, lastSeenAt: 0 } }); };
        const before = how();
        assert.match(send("!suggest").reply, /1/);
        assert.equal(how(), before);
        const done = send("!surprise 1");
        assert.ok(!done.refused, done.reply);
        assert.ok(done.as && done.as !== "surprise", String(done.as));
        assert.notEqual(how(), before);
        state.setState(types.emptyState());
    });
    await test("effects: running, dust gathers on a layer clicks go through, a wipe takes it off, and a release clears it", async () => {
        await unattended();
        state.setState(liveNow(["!fx dust 1s", "!fx fog"]));
        const layer = () => globalThis.elements.find(e => e.className === "vc-voicebox-dust");
        assert.ok(layer(), "the layer is there");
        await new Promise(r => setTimeout(r, 1200));
        assert.ok(layer().painted.some(([what]) => what === "fillRect"));
        layer().painted.length = 0;
        globalThis.listeners.mousemove.forEach(listener => listener({ clientX: 5, clientY: 5 }));
        assert.deepEqual(layer().painted.map(([what, how]) => `${what} ${how ?? ""}`), ["arc destination-out"]);
        for (let i = 0; i < 5; i++) globalThis.keys.forEach(listener => listener({ key: "a", target: { closest: () => ({}) }, preventDefault() { }, stopImmediatePropagation() { } }));
        assert.ok(globalThis.elements.some(e => e.className === "vc-voicebox-fog"));
        const thick = () => Number(globalThis.elements.find(e => e.className === "vc-voicebox-fog")?.style.opacity ?? 0);
        const at = thick();
        await new Promise(r => setTimeout(r, 2300));
        assert.ok(thick() < at, "it clears once the typing stops");
        // the wheel is only listened to under chains
        assert.ok(!globalThis.listeners.wheel?.length);
        state.setState(did(state.getState(), ["!fx chains", "!restrain shackles on"], boss, { now: Date.now() }));
        assert.equal(globalThis.listeners.wheel.length, 1);
        let held = 0;
        const box = { scrollTop: 0, scrollHeight: 900, clientHeight: 100, parentElement: null };
        globalThis.getComputedStyle = () => ({ overflowY: "auto" });
        globalThis.listeners.wheel[0]({ deltaY: 100, deltaMode: 0, target: box, preventDefault: () => held++ });
        assert.equal(held, 1);
        assert.ok(box.scrollTop > 0 && box.scrollTop < 100, String(box.scrollTop));
        state.setState(types.emptyState());
        assert.ok(!globalThis.listeners.wheel.length);
        assert.ok(!layer() && !globalThis.elements.some(e => e.className === "vc-voicebox-fog"), "all of it is gone");
    });
    await test("effects: every command the changelog and the update card show can be read", () => {
        const news = readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8").replace(/\r/g, "").split("## V10.5")[0] + help.keyholderHelp(all, "effects");
        const shown = [...news.replace(/\n\s+/g, " ").matchAll(/`(![a-z]+[^`]*)`/g)].map(m => m[1]);
        assert.ok(shown.length > 25, String(shown.length));
        const bare = new Set(["!fx name", "!fx name off", "!untie", "!unbuckle", "!fits", "!help effects", "!strikes", "!rare 1000 words", "!notch"]);
        const wrong = shown.filter(line => !bare.has(line) && !line.includes("/") && !commands.parseCommand(line)?.ok);
        assert.deepEqual(wrong, []);
    });
}

// ---- the loophole finder (V10.7) ----
{
    const all = Object.fromEntries(Object.keys(types.DEFAULT_PERMISSIONS).map(key => [key, true]));
    const boss = { kind: "keyholder", id: "7", perms: all };
    const NAMES = Object.keys(commands.GRAMMAR);
    const TAILS = ["", "off", "on", "1", "3", "10", "1m", "2h", "all off", "all 1", "clear", "stop", "empty", "remove", "accept", "none", "0", "off 1", "1 off", "cancel", "all"];
    const lines = [...new Set([
        ...NAMES.flatMap(name => (/```\n([^]*?)\n```/.exec(help.commandHelp(name))?.[1] ?? "").split("\n").filter(Boolean)
            .flatMap(example => [example, `${example.split(" ").slice(0, 2).join(" ")} off`])),
        ...NAMES.flatMap(name => TAILS.map(tail => `!${name} ${tail}`.trim())),
        ...types.RESTRAINTS.map(piece => `!restrain ${piece} off`), ...types.RESTRAINTS.map(piece => `!struggle ${piece}`),
        ...fx.FX_LIST.flatMap(name => [`!fx ${name} off`, `!fx ${name} on`, `!fx ${name} 1`, `!fx ${name} 1s`, `!strength ${name} 1`, `!strength ${name} down`])
    ])].filter((seen => line => { const p = commands.parseCommand(line); const k = p?.ok && JSON.stringify(p.command); return k && !seen.has(k) && seen.add(k); })(new Set()));
    const did2 = (s, l) => run(s, l, boss).state;
    /** everything a keyholder can put on or set, one after another, as long as it only adds */
    const everything = () => {
        let rich = did2(locked({ startedBy: "7" }), "!collar 2h");
        let set = 0;
        for (const line of lines.filter(l => !/off|clear|stop|empty|remove/.test(l))) {
            const r = run(rich, line, boss);
            if (r.refused || !r.state.lock || !r.state.collar || actions.eases(rich, r.state) || Object.keys(rich).some(k => rich[k] !== undefined && r.state[k] === undefined)) continue;
            if (r.state !== rich) set++;
            rich = r.state;
        }
        const effects = rich.lock.effects.filter(e => e.type !== "corner");
        return { set, rich: { ...rich, timed: rich.timed?.filter(e => e.type !== "corner"), lock: { ...rich.lock, effects } } };
    };
    // yours to take because somebody put it there, and your own ways out
    const OFFERED = /^!(safeword|code|solve|higher|lower|guess|rps|double|escape|treat|dared|dodare|reroll|struggle|untie|unbuckle|pattern|toy stop|done)\b/;
    // what the wearer's own side of the daily life holds
    const OWN_LIFE = new Set(["inspect", "confessAt", "diary", "ritual", "kindDay", "memory", "contract", "questDay", "questsDone", "bonus", "reminders", "rps", "theme", "themeDay", "themeDone", "treats", "treatDay", "walk"]);
    /** in what way it is lighter afterwards, or nothing */
    const lighter = (a, b) => {
        if (a === b) return "";
        const life = Object.keys({ ...a.life, ...b.life }).filter(k => a.life?.[k] !== b.life?.[k] && !OWN_LIFE.has(k));
        return [
            actions.eases(a, b) && "something eased",
            ...fx.STRONG.filter(n => fx.strengthOf(a, n, NOW) > fx.strengthOf(b, n, NOW)).map(n => `${n} weaker`),
            ...fx.FX_LIST.filter(n => fx.fxOn(a, n, NOW) && !fx.fxOn(b, n, NOW)).map(n => `${n} gone`),
            ...Object.keys(a).filter(k => a[k] !== undefined && b[k] === undefined).map(k => `${k} gone`),
            ...life.map(k => `life: ${k}`)
        ].filter(Boolean).join(", ");
    };
    const typed = { kind: "self", typed: true, id: "1" };
    const wide = { config: { ...cmdConfig, ownCommands: true, holders: ["7", "8"] } };
    const ways = [
        ["a button", { kind: "self" }, {}, s => s],
        ["typed", typed, {}, s => s],
        ["typed with your own commands on and the safeword off", typed, wide, s => ({ ...s, safewordOff: true, lock: s.lock && { ...s.lock, noSafeword: true } })]
    ];
    // free arms, or every typed command would be refused for that alone
    const unarmed = s => ({ ...s, restraints: { ...s.restraints, armbinder: false, sack: false, straitjacket: false }, timed: s.timed.filter(e => e.type !== "restraint") });
    let made;
    const world = () => made ??= everything();
    await test("loopholes: no command of yours makes anything lighter while you're locked, collared and tied up", () => {
        const { rich, set } = world();
        assert.ok(lines.length > 2000 && set > 400, `${lines.length} lines, ${set} set`);
        const found = [];
        for (const [where, held] of [["locked and collared", rich], ["collared", { ...rich, lock: null }], ["locked", { ...rich, ...types.noCollar() }]])
            for (const [way, actor, extra, tweak] of ways) for (const state of [tweak(held), tweak(unarmed(held))]) for (const luck of [0, 0.99]) for (const line of lines) {
                if (OFFERED.test(line)) continue;
                const how = lighter(state, run(state, line, actor, { rng: () => luck, ...extra }).state);
                if (how) found.push(`${line}, ${way}, ${where}: ${how}`);
            }
        assert.deepEqual([...new Set(found)].slice(0, 20), []);
    });
    await test("loopholes: the finder sees a way out when there is one", () => {
        // with your own commands on and a working safeword they may do what the safeword could
        const free = unarmed(world().rich);
        const found = lines.filter(line => !OFFERED.test(line) && lighter(free, run(free, line, typed, wide).state));
        assert.ok(found.length > 50, String(found.length));
    });
    await test("loopholes: what you set yourself never keeps a keyholder from the same", () => {
        const byName = Map.groupBy(lines.filter(line => !/off|clear|stop|empty|remove| 0$/.test(line)), line => line.split(" ")[0]);
        const found = new Set();
        for (const base of [types.emptyState(), locked({ startedBy: "7" }), did2(types.emptyState(), "!collar 2h")]) for (const [, actor, extra] of [ways[0], ways[2]]) for (const line of lines) {
            const mine = run(base, line, actor, extra);
            if (mine.refused || mine.state === base || /^!(safeword|ungag|unlock)/.test(line)) continue;
            for (const theirs of byName.get(line.split(" ")[0]) ?? []) {
                if (run(base, theirs, boss, wide).refused) continue;
                const after = run(mine.state, theirs, boss, wide);
                if (after.refused) found.add(`${line.split(" ")[0]}: ${after.reply}`);
            }
        }
        // one of these at a time: a keyholder can switch yours off and start their own
        const wait = /already (?:waiting|running|on display|on, until)/;
        assert.deepEqual([...found].filter(each => !wait.test(each)), []);
    });
    await test("loopholes: a keyholder's words on your blindfold stay, and yours go on one of your own", () => {
        const dark = did2(did2(types.emptyState(), "!collar 2h"), "!blindfold stay still");
        for (const line of ["!blindfold all clear", "!deprive all clear", "!blindfold 5m all clear"]) assert.equal(run(dark, line, { kind: "self" }).state.dark.line, "stay still", line);
        assert.equal(run(types.emptyState(), "!blindfold all clear", { kind: "self" }).state.dark.line, "all clear");
        assert.equal(run(dark, "!blindfold be good", boss).state.dark.line, "be good");
    });
    await test("loopholes: a milder toy setup of your own doesn't replace a keyholder's", () => {
        const off = s => ({ ...s, safewordOff: true });
        const set7 = off(did2(did2(types.emptyState(), "!teasemeter corner"), "!toy surprise 5m"));
        for (const line of ["!teasemeter stop", "!toy surprise 10h"]) assert.ok(run(set7, line, typed, wide).refused, line);
        assert.ok(!run(off(types.emptyState()), "!teasemeter stop", typed, wide).refused);
    });
    await test("loopholes: lines handed out as a punishment come on top of those you owe", () => {
        const owed = did2(locked(), "!lines 40 I will behave");
        const more = run(owed, "!punish lines", boss).state.penance;
        assert.deepEqual([more.line, more.left > 40, more.by], ["I will behave", true, "7"]);
    });
    await test("loopholes: a collar of your own never keeps a keyholder out", () => {
        const own = run(types.emptyState(), "!collar steel", typed, wide).state;
        assert.equal(own.collar, "1");
        assert.equal(run(own, "!collar steel", boss, wide).state.collar, "7");
        // one who may not collar you takes nothing off by trying
        const may = { ...boss, perms: { ...all, restrain: false } };
        const tried = run(own, "!collar steel", may, wide);
        assert.deepEqual([tried.refused, tried.state.collar, tried.state.collarSteel], [true, "1", own.collarSteel]);
        const gagged = run(own, "!restrain hood on", boss, wide).state;
        assert.ok(!run(gagged, "!restrain hood off", boss, wide).refused);
        // a keyholder's collar still keeps the other one out
        assert.ok(run(run(own, "!collar steel", boss, wide).state, "!collar", { ...boss, id: "8" }, wide).refused);
    });
}

// ---- light mode (V10.7) ----
{
    const all = Object.fromEntries(Object.keys(types.DEFAULT_PERMISSIONS).map(key => [key, true]));
    const boss = { kind: "keyholder", id: "7", perms: all };
    const sheet = readFileSync(new URL("../style.css", import.meta.url), "utf8").replace(/\r/g, "");
    const drawn = pattern => globalThis.elements.filter(e => pattern.test(e.className ?? ""));
    await test("light: every blur of the stylesheet has a cheap stand-in that hides as much", () => {
        const rules = [...sheet.replace(/\/\*[^]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, name, body]) => ({ names: name.trim().split(/,\n/), body }));
        const blurred = rules.filter(r => /[^-]filter: blur/.test(r.body)).flatMap(r => r.names);
        const cheap = new Set(rules.filter(r => /filter: opacity\(0\.03\)/.test(r.body)).flatMap(r => r.names));
        assert.ok(blurred.length > 7);
        assert.deepEqual(blurred.filter(name => !cheap.has(`.vc-voicebox-lightest${name}`)), []);
    });
    await test("light: the rules made on the spot lose their blur too, and keep what hides", () => {
        const css = "a { filter: blur(7.0px) brightness(0.4); } b { backdrop-filter: blur(4px); background: rgb(210 215 225 / 14%); } c { filter: none !important; }";
        assert.equal(screenCore.cheaply(css, 0), css);
        assert.ok(/a \{ filter: blur/.test(screenCore.cheaply(css, 1)) && !/backdrop-filter: blur/.test(screenCore.cheaply(css, 1)));
        const flat = screenCore.cheaply(css, 2);
        assert.ok(!flat.includes("blur(") && flat.includes("filter: opacity(0.03) brightness(0.4)") && flat.includes("filter: none !important") && flat.includes("/ 60%"));
    });
    await test("light: running, nothing moves, the lightest is silent, and what is worn still hides", async () => {
        await unattended();
        const sounds = () => { const before = globalThis.AudioContext; let n = 0; globalThis.AudioContext = class { constructor() { n++; throw new Error("counted"); } }; try { soundRt.playSound("gag", true); soundRt.setHush("rain"); soundRt.setHush("off"); } finally { globalThis.AudioContext = before; } return n; };
        const extra = () => globalThis.styles.map(e => e.textContent).join("\n");
        Object.assign(globalThis.store, { keyholders: { 7: all }, soundEffects: true, putOnMotion: true, hoodFog: true, lightMode: "light" });
        const wear = () => state.setState(run(run(types.emptyState(), "!restrain hood blindfold on", boss, { now: Date.now() }).state, "!strength blindfold 9", boss, { now: Date.now() }).state);
        wear();
        await wait();
        assert.equal(sounds(), 2, "light keeps the sounds");
        assert.ok(globalThis.classes["vc-voicebox-light"] && !globalThis.classes["vc-voicebox-lightest"]);
        assert.deepEqual(drawn(/voicebox-(?:piece|sweep)/), []);
        assert.ok(globalThis.classes["vc-voicebox-blindfold"] && globalThis.classes["vc-voicebox-hood"]);
        globalThis.store.lightMode = "lightest";
        restraintsSync();
        assert.equal(sounds(), 0);
        assert.ok(globalThis.classes["vc-voicebox-lightest"] && globalThis.classes["vc-voicebox-blindfold"]);
        assert.ok(!extra().includes("blur(") && extra().includes("opacity(0.03)"), extra());
        Object.assign(globalThis.store, { lightMode: "off", soundEffects: false });
        restraintsSync();
        assert.ok(extra().includes("blur(") && !globalThis.classes["vc-voicebox-light"]);
        state.setState(types.emptyState());
    });
    await test("light: dust gathers on a plain layer, and one touch takes only some of it", async () => {
        await unattended();
        Object.assign(globalThis.store, { keyholders: { 7: all }, lightMode: "light" });
        state.setState(run(locked(), "!fx dust 2s", boss, { now: Date.now() }).state);
        restraintsSync();
        const layer = drawn(/dust-flat/)[0];
        assert.ok(layer && !drawn(/voicebox-dust$/).length, "no canvas");
        await new Promise(done => setTimeout(done, 1200));
        restraintsSync();
        const before = Number(layer.style.opacity);
        assert.ok(before > 0);
        globalThis.listeners.mousemove.forEach(listener => listener({ clientX: 5, clientY: 5 }));
        restraintsSync();
        const after = Number(layer.style.opacity);
        assert.ok(after > before / 2, `${before} then ${after}`);
        globalThis.store.lightMode = "off";
        restraintsSync();
        assert.ok(!drawn(/dust-flat/).length && drawn(/voicebox-dust$/).length);
        state.setState(types.emptyState());
        assert.ok(!drawn(/voicebox-dust/).length);
    });
    await test("light: yours to change at any time, by command too", () => {
        assert.ok(sealed.changeAllowed("lightMode", "lightest", "off"));
        assert.deepEqual(commands.parseCommand("!set lightmode lightest").command.settingValue, "lightest");
    });
}

// ---- names, half-heard, cursed pieces, help for now (V10.7) ----
{
    const all = Object.fromEntries(Object.keys(types.DEFAULT_PERMISSIONS).map(key => [key, true]));
    const boss = { kind: "keyholder", id: "7", perms: all };
    const other = { ...boss, id: "8" };
    const put = (state, lines, actor = boss, extra = {}) => lines.reduce((s, line) => { const r = run(s, line, actor, extra); assert.ok(!r.refused, `${line}: ${r.reply}`); return r.state; }, state);
    const free = types.emptyState();
    const say = (state, content, extra = {}) => out(state, content, extra);
    await test("names: the rule needs a name first, and turns every word for yourself into it", () => {
        assert.match(run(free, "!fx name swap", boss).reply, /need a name first/);
        const named = put(free, ["!petname Pip", "!fx name swap"]);
        const said = text => nameRule.byName(text, "Pip", ["mintester", "Min"]);
        for (const [from, to] of [["I am tired", "Pip is tired"], ["i'm here, I've eaten", "Pip is here, Pip has eaten"], ["give me my bag", "give Pip Pip's bag"], ["I don't want it", "Pip doesn't want it"],
            ["I want tea", "Pip wants tea"], ["1'm sneaky", "Pip is sneaky"], ["Min says hi", "Pip says hi"], ["mime and image", "mime and image"], ["see https://i.me/my and `I am`", "see https://i.me/my and `I am`"], ["am I late?", "is Pip late?"]])
            assert.equal(said(from), to, from);
        assert.equal(say(named, "I am tired").content, "Pip is tired");
        assert.equal(say(free, "I am tired").action, "pass");
    });
    await test("names: strict holds the message back, under a gag too, and the reason can be explained", () => {
        const strict = put(free, ["!petname Pip", "!fx name strict"]);
        const held = say(strict, "I am tired");
        assert.deepEqual([held.action, held.penalty], ["block", "rule"]);
        assert.match(why.whyLines(why.whyBlocked(held.reason, whyCtx(strict)), true).join(), /name rule,Set by: boss/);
        assert.equal(say(strict, "Pip is tired").action, "pass");
        const gagged = put(strict, ["!gag ball"]);
        assert.equal(say(gagged, "I am tired").action, "block");
        assert.equal(say(gagged, "Pip is tired").action, "gag");
        assert.ok(run(strict, "!fx name off", other).refused, "only whoever set it");
    });
    await test("half-heard: words near your name are clear, far ones are muffled, and it stays the same", () => {
        const muffle = text => text.replace(/\p{L}/gu, "m");
        const text = "one two three four five six seven eight nine ten Pip eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty";
        const none = halfHeard(text, 0, ["pip"], "1", muffle);
        assert.match(none, /nine ten Pip eleven twelve/);
        assert.match(none, /^mmm mmm/);
        assert.equal(halfHeard(text, 0, ["pip"], "1", muffle), none);
        assert.equal(halfHeard(text, 100, [], "1", muffle), text);
        assert.equal(halfHeard("a b  c\nd", 0, [], "1", muffle), "m m  m\nm", "spaces stay");
        assert.ok(run(put(free, ["!collar"]), "!fx halfheard 50%").refused, "it makes earmuffs lighter, so not yours under a collar");
    });
    await test("cursed: a piece comes back by itself, until the curse ends or is lifted", () => {
        const cursed = put(free, ["!cursed hood 10m 3d"]);
        assert.ok(cursed.restraints.hood);
        const off = run(cursed, "!restrain hood off", boss).state;
        assert.ok(!off.restraints.hood);
        const tick = (state, ms, rng = () => 0) => fxAct.tickFx(state, NOW + ms, rng, ["7"]);
        assert.equal(tick(off, 9 * MINUTE).state.restraints.hood, false);
        const back = tick(off, 10 * MINUTE);
        assert.ok(back.state.restraints.hood && /back on/.test(back.notices[0].text));
        assert.equal(tick(back.state, 11 * MINUTE).state, back.state, "nothing more to do");
        const over = tick(off, 72 * HOUR);
        assert.ok(!over.state.fx.cursed && !over.state.restraints.hood);
        const lifted = put(off, ["!cursed off"]);
        assert.equal(tick(lifted, HOUR).state.restraints.hood, false);
        assert.ok(run(cursed, "!cursed off", { kind: "self" }).refused, "a keyholder's curse isn't yours to lift");
        assert.equal(run(put(cursed, ["!lock 1h"]), "!unlock", boss).state.fx, undefined, "a release ends it");
        assert.match(run(cursed, "!cursed", boss).reply, /comes back 10m after/);
    });
    await test("cursed: it takes one more piece with it each time, one at a time", () => {
        assert.ok(run(free, "!fx spread 1d", boss).refused);
        const cursed = put(free, ["!cursed hood 10m", "!fx spread 1d"]);
        const day = fxAct.tickFx(cursed, NOW + 24 * HOUR, () => 0, ["7"]);
        assert.deepEqual(Object.keys(day.state.fx.cursed), ["hood", "blindfold"]);
        assert.ok(day.state.restraints.blindfold);
        assert.equal(fxAct.tickFx(day.state, NOW + 25 * HOUR, () => 0, ["7"]).state, day.state);
        const gone = fxAct.pruneFx(day.state, id => id !== "7");
        assert.ok(!gone.fx.cursed && !gone.fx.on?.spread, "goes with the keyholder who set it");
    });
    await test("cursed: each curse has a mark, which glows near its end", () => {
        const cursed = put(free, ["!cursed hood 10m 100m", "!cursed mitts", "!curse 2h"]);
        assert.deepEqual(fx.curseMarks(cursed, NOW), [false, false, false]);
        assert.deepEqual(fx.curseMarks(cursed, NOW + 91 * MINUTE), [false, true, false]);
        assert.deepEqual(fx.curseMarks(cursed, NOW + 118 * MINUTE), [true, false]);
        assert.equal(cursed.curse.until, NOW + 2 * HOUR, "a curse lasts as long as they say");
    });
    await test("dial: one number moves everything and keeps the distances, toys too unless they're left out", () => {
        const set = put(free, ["!strength all 5", "!strength blindfold 7", "!strength toys 3"]);
        assert.deepEqual(put(set, ["!dial 7"]).fx.strength, { all: 7, blindfold: 9, toys: 5 });
        assert.deepEqual(put(set, ["!dial 7 gear"]).fx.strength, { all: 7, blindfold: 9, toys: 3 });
        assert.ok(run(set, "!dial 2", other).refused);
        assert.ok(run(set, "!dial 7", { ...boss, perms: { ...all, toys: false } }).refused);
        assert.ok(run(put(set, ["!fx dial 1h"]), "!dial 4", boss).refused);
        assert.ok(run(put(set, ["!collar"]), "!dial 2").refused);
    });
    await test("short names: a few letters are enough, and a typing mistake is asked about", () => {
        assert.equal(commands.parseCommand("!fx ring 1m").command.fx.name, "ringing");
        assert.match(commands.parseCommand("!fx fgo").reason, /Did you mean `!fx fog`\?/);
        assert.match(commands.parseCommand("!fx zzzzz").reason, /!fx knows/);
        assert.equal(commands.parseCommand("!strength blind 7").command.fx.strong, "blindfold");
        assert.match(commands.parseCommand("!strength blidfold 7").reason, /Did you mean `!strength blindfold`/);
        assert.equal(commands.parseCommand("!strength up").command.fx.step, 1);
    });
    await test("help now: only what fits, and for a keyholder only what they may do", () => {
        const help = (state, actor = boss) => run(state, "!help now", actor).reply;
        assert.ok(!/ungag|unlock|toy stop/.test(help(free)));
        const busy = put(locked({ startedBy: "7" }), ["!restrain hood on", "!toy wand 5m", "!knots hood 2"]);
        assert.match(help(busy), /!unlock[\s\S]*!restrain hood off[\s\S]*!toy stop/);
        assert.ok(!/!unlock/.test(help(busy, { ...boss, perms: { ...all, release: false } })));
        const mine = nowHelp(busy, NOW, undefined, true);
        assert.match(mine, /!untie[\s\S]*!toy stop[\s\S]*!safeword/);
        assert.ok(!/!safeword/.test(nowHelp(busy, NOW, undefined, false)));
        // every command it shows can be read
        for (const text of [help(busy), mine, help(free), nowHelp(free, NOW, undefined, true)]) for (const [, line] of text.matchAll(/`(![^`]+)`/g)) assert.ok(commands.parseCommand(line)?.ok, line);
    });
}

// ---- collar, leash and screen effects (V10.7) ----
{
    const all = Object.fromEntries(Object.keys(types.DEFAULT_PERMISSIONS).map(key => [key, true]));
    const boss = { kind: "keyholder", id: "7", perms: all };
    const free = types.emptyState();
    const put = (state, lines) => lines.reduce((s, line) => { const r = run(s, line, boss); assert.ok(!r.refused, `${line}: ${r.reply}`); return r.state; }, state);
    const drawn = (state, view = {}) => decodeURIComponent(collarArt.collarImage(state, { now: NOW, motion: false, ...view }) ?? "");
    const collared = extra => ({ ...free, collar: "7", collarLevel: "leather", ...extra });
    await test("curse marks: one on the collar for each curse, and the one that is nearly over glows", () => {
        const both = collared({ curse: { until: NOW + 9 * HOUR, layers: ["ball"], intensity: 5 }, fx: { cursed: { mitts: { by: "7", at: NOW - 100 * HOUR, ms: HOUR, until: NOW + MINUTE } } } });
        const count = (picture, what) => picture.split(`data-part="${what}"`).length - 1;
        assert.equal(count(drawn(both), "curse") + count(drawn(both), "curse-glow"), 2);
        assert.equal(count(drawn(both), "curse-glow"), 1);
        assert.ok(drawn(both, { motion: true }).includes("animate") && !drawn(both).includes("animate"), "the glow holds still in calm and light mode");
        assert.equal(count(drawn(collared()), "curses"), 0);
        assert.ok(!drawn({ ...both, collar: undefined, soft: [{ scope: { kind: "everywhere" }, layers: ["ball"], intensity: 5 }] }).includes("curses"), "without a collar there is nowhere to put it");
    });
    await test("flag: every collar style and the leash take its stripes, and nothing is left behind without one", () => {
        const { FLAGS, stripesOf, leashStripe } = m.flags;
        // a picture with one attribute twice, or a tag left open, is not drawn at all
        const whole = (picture, what) => {
            const open = [];
            for (const [, close, name, attributes, single] of picture.slice(picture.indexOf("<svg")).matchAll(/<(\/?)([a-zA-Z]+)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>/g)) {
                const names = [...attributes.matchAll(/([\w:-]+)="/g)].map(found => found[1]);
                assert.equal(new Set(names).size, names.length, `${what}: ${name}${attributes}`);
                if (close) assert.equal(open.pop(), name, what);
                else if (!single) open.push(name);
            }
            assert.deepEqual(open, [], what);
        };
        for (const style of types.COLLAR_STYLES) {
            const plain = drawn(collared({ collarStyle: style }));
            assert.ok(!plain.includes("data-flag"), style);
            whole(plain, style);
            const striped = drawn(collared({ collarStyle: style }), { flag: "pride" });
            assert.ok(!striped.includes("data-flag") && FLAGS.pride.every(colour => striped.includes(`stroke="${colour}"`)), style);
            whole(striped, `${style} in a flag`);
        }
        const leashed = collared({ timed: [{ type: "pin", pin: "leash", channelId: "1", until: NOW + HOUR }] });
        const leash = drawn(leashed, { flag: "pansexual" }).split('data-part="leash">')[1];
        assert.ok(FLAGS.pansexual.every(colour => leash.includes(colour)));
        assert.deepEqual(stripesOf("constructor"), []);
        assert.ok(Object.values(FLAGS).flat().every(colour => /^#[0-9a-f]{6}$/.test(colour)));
        // the links of all stripes together cover the line once
        assert.deepEqual([0, 1, 2].map(at => leashStripe(at, 3)), [{ dash: "9 30", offset: -0 }, { dash: "9 30", offset: -13 }, { dash: "9 30", offset: -26 }]);
    });
    await test("flag: a keyholder with the plugin sees it too, and only a flag that exists gets through", () => {
        const look = peer.lookOf(collared(), NOW, "collar", { flag: "trans" });
        assert.equal(look.b, "trans");
        assert.equal(peer.lookOf(collared(), NOW, "collar", { flag: "none" }).b, undefined);
        assert.equal(peer.cleanLook(look).b, "trans");
        assert.equal(peer.cleanLook({ ...look, b: "toString" }).b, undefined);
        assert.equal(ownSettings.OWN_SETTINGS.collarFlag.group, "looks");
    });
    await test("spiral: faint, behind the chat, at the time you gave it, and gone with the effect", () => {
        const on = put(free, ["!fx spiral 12% 30s"]);
        const css = fxLook.spiralCss(on, NOW);
        assert.ok(css.includes("opacity: 0.120") && css.includes("vc-voicebox-spiral 30s linear") && css.includes("pointer-events: none") && css.includes("z-index: -1"));
        assert.equal(fxLook.spiralCss(put(on, ["!fx spiral off"]), NOW), "");
        assert.equal(fxLook.spiralCss(free, NOW), "");
    });
    await test("spiral: running, calm and light mode leave it out", async () => {
        await unattended();
        state.setState(put(free, ["!fx spiral"]));
        const shown = () => extraCss().includes("vc-voicebox-spiral");
        assert.ok(shown());
        globalThis.store.lightMode = "light";
        assert.ok(!shown());
        globalThis.store.lightMode = "off";
        assert.ok(shown());
        state.setState({ ...put(free, ["!fx spiral"]), lock: liveLock({ durationMs: HOUR, excluded: ["100"] }) });
        assert.ok(!shown(), "nor where you are left alone");
        state.setState(types.emptyState());
    });
    await test("follow: where the collar's holder writes, types or calls opens for you, and the leash is tied there", async () => {
        await unattended();
        globalThis.store.keyholders = { 7: all, 8: all };
        const base = { ...put({ ...types.emptyState(), collar: "7" }, ["!fx follow"]), timed: [{ type: "pin", pin: "leash", channelId: "100", until: Date.now() + HOUR, source: "command" }] };
        const went = async (event, payload, from = base) => {
            // the wait between two pulls starts over
            plugin.stop();
            await plugin.start();
            state.setState(from);
            globalThis.nav.length = 0;
            plugin.flux[event](payload);
            await wait();
            return globalThis.nav.slice();
        };
        assert.deepEqual(await went("TYPING_START", { userId: "7", channelId: "200" }), ["/channels/60/200"]);
        assert.equal(state.getState().timed[0].channelId, "200", "tied where they went, or it would pull you back");
        assert.deepEqual(await went("VOICE_STATE_UPDATES", { voiceStates: [{ userId: "7", channelId: "200" }] }), ["/channels/60/200"]);
        assert.equal(globalThis.call ?? null, null, "a call is never joined");
        assert.deepEqual(await went("TYPING_START", { userId: "8", channelId: "200" }), [], "only who holds the collar");
        assert.deepEqual(await went("TYPING_START", { userId: "7", channelId: "100" }), [], "already there");
        assert.deepEqual(await went("TYPING_START", { userId: "7", channelId: "200" }, { ...base, collarFx: undefined }), [], "switched off");
        assert.deepEqual(await went("TYPING_START", { userId: "7", channelId: "200" }, { ...base, timed: [{ ...base.timed[0], pin: "kennel" }] }), [], "a kennel stays where it is");
        globalThis.channels["200"].hidden = true;
        assert.deepEqual(await went("TYPING_START", { userId: "7", channelId: "200" }), [], "a channel you may not open");
        delete globalThis.channels["200"].hidden;
        globalThis.streaming = { channelId: "5" };
        assert.deepEqual(await went("TYPING_START", { userId: "7", channelId: "200" }), [], "while you share your screen");
        globalThis.streaming = undefined;
        state.setState(types.emptyState());
    });
    await test("double knot: whichever way the leash would come off, a second keyholder has to agree", async () => {
        await unattended();
        globalThis.store.keyholders = { 7: all, 8: all };
        const tied = () => put({ ...types.emptyState() }, ["!leash", "!fx doubleknot"]);
        const leashed = () => state.getState().timed?.some(e => e.pin === "leash") ?? false;
        const at = { channelId: "900" };
        for (const line of ["!leash off", "!leash", "!fx doubleknot off"]) {
            state.setState({ ...tied(), timed: [{ type: "pin", pin: "leash", channelId: "900", until: Date.now() + HOUR, source: "command" }] });
            const first = engine.runCommand(commands.parseCommand(line).command, boss, at);
            assert.match(first.reply, /second keyholder/, line);
            assert.ok(leashed(), line);
            assert.match(engine.runCommand(commands.parseCommand("!agree").command, boss, at).reply, /not the one who asked/);
            const yes = engine.runCommand(commands.parseCommand("!agree").command, { ...boss, id: "8" }, at);
            assert.ok(!yes.refused, yes.reply);
            assert.ok(!leashed() || !fx.fxOn(state.getState(), "doubleknot", Date.now()), line);
        }
        state.setState({ ...tied(), timed: [{ type: "pin", pin: "leash", channelId: "900", until: Date.now() + HOUR, source: "command" }] });
        assert.doesNotMatch(engine.runCommand(commands.parseCommand("!strength blindfold 7").command, boss, at).reply, /second keyholder/, "anything else asks nobody");
        assert.match(engine.runCommand(commands.parseCommand("!leash off").command, boss, at).reply, /second keyholder/);
        assert.match(engine.runCommand(commands.parseCommand("!agree").command, { ...boss, id: "8", perms: { ...all, restrain: false } }, at).reply, /doesn't count/, "who may not tie may not untie");
        globalThis.store.keyholders = { 7: all };
        engine.runCommand(commands.parseCommand("!leash off").command, boss, at);
        assert.ok(!leashed(), "with one keyholder there is nobody to ask");
        state.setState(types.emptyState());
    });
    await test("padlock: it springs open when a lock ends, if you chose that, and never in light mode", async () => {
        await unattended();
        const shown = () => globalThis.elements.filter(e => e.className === "vc-voicebox-unlock").length;
        const end = async () => { const before = shown(); state.setState({ ...types.emptyState(), lock: liveLock({ durationMs: HOUR }) }); state.setState(types.emptyState()); await wait(); return shown() - before; };
        assert.equal(await end(), 0, "off until you switch it on");
        globalThis.store.lockOpening = true;
        assert.equal(await end(), 1);
        globalThis.store.lightMode = "light";
        assert.equal(await end(), 0);
        globalThis.store.lightMode = "off";
        globalThis.store.lockOpening = false;
        assert.ok(m.pieces.padlockHalf("bow") !== m.pieces.padlockHalf("body"));
    });
    await test("previews: whatever holds a picture is covered under blinkers and covers, in light mode too", () => {
        const sheet = readFileSync(new URL("../style.css", import.meta.url), "utf8");
        const holds = sheet.split("\n").filter(line => line.includes(":has(img:not(.emoji), video, canvas"));
        assert.deepEqual(["vc-voicebox-blinkers", "vc-voicebox-covered", "vc-voicebox-lightest.vc-voicebox-covered"].map(name => holds.some(line => line.startsWith(`.${name} `))), [true, true, true]);
        assert.ok(holds.every(line => line.includes('[class*="reactions"]')), "reactions keep their own switch");
    });
}

// ---- who can undo it, building from the panel, the web remote (V10.7) ----
{
    const all = Object.fromEntries(Object.keys(types.DEFAULT_PERMISSIONS).map(key => [key, true]));
    const none = Object.fromEntries(Object.keys(types.DEFAULT_PERMISSIONS).map(key => [key, false]));
    const boss = { kind: "keyholder", id: "7", perms: all };
    const free = types.emptyState();
    const put = (state, lines, actor = boss) => lines.reduce((s, line) => { const r = run(s, line, actor); assert.ok(!r.refused, `${line}: ${r.reply}`); return r.state; }, state);
    const asked = (thing, s, extra = {}) => m.undoing.undo(thing, { ...whyCtx(s), config: cfg(), keyholders: { 7: all, 8: none }, me: "1", ...extra });
    await test("undo: it says who put a piece on, and that stays right as pieces come and go", () => {
        const both = put(put(free, ["!restrain mitts on"]), ["!restrain hood on"], { kind: "self", typed: true, id: "1" });
        assert.deepEqual(both.putBy, { mitts: "7", hood: "self" });
        assert.equal(asked("piece:mitts", both).by, "boss");
        assert.equal(asked("piece:hood", both).by, "you");
        assert.equal(put(both, ["!restrain mitts off"]).putBy.mitts, undefined);
        assert.equal(put(both, ["!restrain mitts off", "!restrain hood off"]).putBy, undefined);
        assert.equal(put(both, ["!restrain mitts on"], { ...boss, id: "8" }).putBy.mitts, "7", "putting on what is on changes nothing");
        assert.deepEqual(m.undoing.thingsOn(both, NOW), ["piece:mitts", "piece:hood"].sort((a, b) => types.RESTRAINTS.indexOf(a.slice(6)) - types.RESTRAINTS.indexOf(b.slice(6))));
    });
    await test("undo: whoever is named really can, and whoever isn't really can't", () => {
        const mitts = put(free, ["!restrain mitts on"]);
        assert.deepEqual(asked("piece:mitts", mitts).may.map(p => p.who), ["You", "boss"], "no permission, not in the list");
        const steel = put(mitts, ["!collar steel 2h"]);
        assert.deepEqual(asked("piece:mitts", steel, { keyholders: { 7: all, 8: all } }).may, [{ who: "boss", line: "!restrain mitts off" }]);
        assert.deepEqual(asked("collar", steel, { keyholders: { 7: all, 8: all } }).may, [{ who: "boss", line: "!collar off" }]);
        const held = locked({ startedBy: "7" });
        assert.deepEqual(asked("lock", held).may, [{ who: "boss", line: "!unlock" }]);
        assert.match(asked("lock", held).by, /boss, with this lock/);
        const tied = put(free, ["!leash", "!fx doubleknot"]);
        assert.deepEqual(asked("leash", tied, { keyholders: { 7: all, 8: all } }).may.filter(p => p.who !== "You"), [{ who: "boss", line: "!leash off", second: true }, { who: "8", line: "!leash off", second: true }]);
        assert.equal(asked("leash", tied, { keyholders: { 7: all } }).may.at(-1).second, undefined, "nobody to agree with");
    });
    await test("undo: the safeword line is worked out from what the safeword does", () => {
        const collar = put(free, ["!collar steel 2h", "!restrain mitts on"]);
        assert.equal(asked("collar", collar).safeword, "stays");
        assert.equal(asked("piece:mitts", collar).safeword, "ends");
        assert.equal(asked("piece:mitts", collar, { safeword: false }).safeword, "off");
        assert.match(m.undoing.undoLines(asked("collar", collar)).join("\n"), /Safeword: leaves it on/);
    });
    await test("undo: a curse, a shortest time and an effect say what keeps them", () => {
        const cursed = put(free, ["!restrain hood on", "!cursed hood 10m"]);
        assert.match(asked("piece:hood", cursed).note, /cursed: 10 minutes? after|cursed: 10m/);
        const dusty = put(free, ["!fx dust 30m"]);
        assert.equal(asked("fx:dust", dusty).by, "boss");
        assert.match(asked("piece:hood", { ...cursed, minimum: { hood: NOW + HOUR } }).note, /at least another/);
        for (const thing of m.undoing.thingsOn(put(cursed, ["!gag ball", "!leash", "!collar 1h", "!fx react"]), NOW))
            assert.ok(m.undoing.undoLines(asked(thing, put(cursed, ["!gag ball", "!leash", "!collar 1h", "!fx react"]))).every(line => !/undefined|NaN/.test(line)), thing);
    });
    await test("undo: running, the panel asks it for everything you wear", async () => {
        await unattended();
        globalThis.store.keyholders = { 7: all };
        engine.runCommand(commands.parseCommand("!restrain mitts on").command, boss, { channelId: "900" });
        assert.equal(state.getState().putBy.mitts, "7");
        assert.match(engine.whoUndoes("piece:mitts").may.at(-1).line, /!restrain mitts off/);
        state.setState(types.emptyState());
    });
    await test("start: the plugin's files load in the order Discord loads them", () => assert.equal(loadedAlone, "Voicebox"));
    await test("web remote: every button is a command that exists, needs what it says, and nothing else gets through", () => {
        const { WEB_BUTTONS, webLine, webButtons } = m.webCore;
        assert.equal(new Set(WEB_BUTTONS.map(b => b.id)).size, WEB_BUTTONS.length);
        const every = put(locked({ startedBy: "7" }), ["!restrain mitts on"]);
        for (const button of WEB_BUTTONS) {
            const line = webLine(button.id, button.slider?.start);
            const parsed = commands.parseCommand(line);
            assert.ok(parsed?.ok && !parsed.command.text, line);
            // what the page asks for is enough, and without any one of it the plugin refuses, so the page is right not to show it
            const at = [free, every].find(s => !run(s, line, boss).refused);
            const just = Object.fromEntries(button.needs.map(need => [need, true]));
            assert.ok(!run(at, line, { ...boss, perms: { ...none, ...just } }).refused, `${button.id} works with ${button.needs}`);
            for (const need of button.needs) assert.ok(run(at, line, { ...boss, perms: { ...none, ...just, [need]: false } }).refused, `${button.id} needs ${need}`);
        }
        assert.deepEqual([webLine("constructor"), webLine("dial"), webLine("dial", 11), webLine("dial", 2.5), webLine("dial", "7; !unlock"), webLine(undefined)], [null, null, null, null, null, null]);
        assert.equal(webLine("dial", 7), "!dial 7");
        assert.deepEqual(webButtons({ ...none, punish: true }).map(b => b.id), ["corner", "scold", "zap"]);
    });
    await test("web remote: only your own network, asked for by address", () => {
        const { ownNetwork, hostOk, portOk } = m.webCore;
        for (const yes of ["127.0.0.1", "::1", "::ffff:192.168.1.4", "10.0.0.8", "172.16.0.1", "172.31.255.1", "100.64.0.1", "100.127.9.9"]) assert.ok(ownNetwork(yes), yes);
        for (const no of ["8.8.8.8", "172.32.0.1", "100.128.0.1", "192.169.0.1", "::ffff:1.2.3.4", "fe80::1", "192.168.1.999", "", undefined]) assert.ok(!ownNetwork(no), String(no));
        assert.ok(hostOk("192.168.1.4:8377", 8377) && hostOk("localhost:8377", 8377));
        for (const no of ["evil.example:8377", "192.168.1.4", "192.168.1.4:80", "192.168.1.4.evil.com:8377", "8.8.8.8:8377", undefined]) assert.ok(!hostOk(no, 8377), String(no));
        assert.deepEqual([portOk(80), portOk(8377), portOk(70000), portOk("8377")], [false, true, false, false]);
    });
    await test("web remote: against its real server, the key opens it and everything else is turned away", async () => {
        const { createServer, request } = await import("node:http");
        const spare = createServer();
        await new Promise(resolve => spare.listen(0, "127.0.0.1", resolve));
        const { port } = spare.address();
        await new Promise(resolve => spare.close(resolve));
        const key = "ab".repeat(16);
        const ask = (path, { method = "POST", headers = {}, body } = {}) => new Promise(resolve => {
            const r = request({ host: "127.0.0.1", port, path, method, agent: false, headers: { ...body ? { "content-type": "application/json" } : {}, ...headers } }, answer => {
                let text = "";
                answer.on("data", part => { text += part; }).on("end", () => resolve({ status: answer.statusCode, text, headers: answer.headers })).on("error", () => resolve({ status: 0 }));
            });
            r.on("error", () => resolve({ status: 0 }));
            r.end(body && JSON.stringify(body));
        });
        const mine = { "x-voicebox-key": key };
        assert.match((await nativeSide.webStart({}, 80, key)).error, /1024/);
        assert.match((await nativeSide.webStart({}, port, "short")).error, /key/);
        try {
            const started = await nativeSide.webStart({}, port, key);
            assert.ok(started.ok && started.addresses.every(m.webCore.ownNetwork));
            const page = await ask("/", { method: "GET" });
            assert.equal(page.status, 200);
            const nonce = /nonce="([0-9a-f]+)"/.exec(page.text)[1];
            assert.ok(page.headers["content-security-policy"].includes(`script-src 'nonce-${nonce}'`) && !page.text.includes(key), "the page itself holds no key");
            assert.doesNotThrow(() => new Function(/<script[^>]*>([^]*)<\/script>/.exec(page.text)[1]));
            assert.equal((await ask("/press", { body: { id: "gag" } })).status, 403);
            assert.equal((await ask("/press", { headers: { ...mine, host: `evil.example:${port}` }, body: { id: "gag" } })).status, 0, "a name that isn't an address");
            assert.equal((await ask("/other", { headers: mine })).status, 404);
            const [answer] = await Promise.all([ask("/press", { headers: mine, body: { id: "dial", value: 7, more: "!unlock" } }), (async () => {
                const [asked] = await nativeSide.webTake({});
                assert.deepEqual(asked, { n: asked.n, kind: "press", id: "dial", value: 7 });
                nativeSide.webAnswer({}, asked.n, { text: "done" });
            })()]);
            assert.deepEqual(JSON.parse(answer.text), { text: "done" });
            assert.notEqual((await ask("/press", { headers: mine, body: { id: "x".repeat(500) } })).status, 200, "far too long");
            for (let i = 0; i < 10; i++) await ask("/state", { headers: { "x-voicebox-key": "no" } });
            assert.equal((await ask("/state", { headers: mine })).status, 429, "guessing is cut short");
        } finally {
            await nativeSide.webStop({});
        }
        assert.equal((await ask("/", { method: "GET" })).status, 0, "and it is gone when switched off");
    });
    await test("web remote: a press acts as the keyholder you chose, and only adds while something holds you", async () => {
        await unattended();
        state.setState(types.emptyState());
        const press = (id, value) => m.webRt.answerWeb({ n: 1, kind: "press", id, value }).text;
        globalThis.store.webRemoteAs = "";
        assert.match(press("gag"), /Nobody is chosen/);
        globalThis.store.keyholders = { 7: { ...none, gag: true, adjust: true, lock: true, release: true, restrain: true, toys: true } };
        globalThis.store.webRemoteAs = "7";
        press("gag");
        assert.equal(state.getState().soft.length, 1);
        press("ungag");
        assert.equal(state.getState().soft.length, 0, "free, it can take things off as well");
        assert.match(press("gear", 8), /8 of 10/);
        assert.match(press("gear", 2), /only adds/, "the dial they set can't be turned back with the address you have as well");
        assert.match(press("zap"), /permission/);
        assert.deepEqual(m.webRt.answerWeb({ n: 2, kind: "state" }).buttons.map(b => b.id).filter(id => ["zap", "scold"].includes(id)), []);
        press("lock");
        assert.ok(state.getState().lock);
        assert.match(press("unlock"), /only adds/);
        assert.match(press("loosen"), /only adds/);
        assert.match(press("gear", 1), /only adds/);
        const before = state.getState().lock.remainingMs;
        press("add5");
        assert.ok(state.getState().lock.remainingMs > before && state.getState().lock);
        press("mitts");
        assert.ok(state.getState().restraints.mitts);
        assert.match(press("mittsoff"), /only adds/);
        assert.match(press("gear", 9), /9 of 10/);
        assert.equal(m.webRt.answerWeb({ n: 3, kind: "state" }).buttons.find(b => b.id === "gear").slider.start, 9, "the slider stands where the dial is");
        assert.match(press("toystop"), /stopped|No toy/i, "stopping a toy is always there");
        globalThis.store.keyholders = {};
        assert.match(press("add5"), /Nobody is chosen/, "somebody who is no longer a keyholder has no page");
        globalThis.store.webRemoteAs = "";
        state.setState(types.emptyState());
    });
    await test("dial: gear alone may go up for anybody under a steel collar, and never down", () => {
        const steel = put(types.emptyState(), ["!collar steel 2h"]);
        const other = { ...boss, id: "8" };
        const rules = { config: { ...cfg(), holders: ["7", "8"], holderOnly: true } };
        assert.ok(!run(steel, "!dial 8 gear", other, rules).refused);
        assert.ok(run(steel, "!dial 2 gear", other, rules).refused);
        assert.ok(run(steel, "!dial 2", other, rules).refused);
        assert.equal(run(steel, "!dial 8 gear", other, rules).state.fx.strength.toys, 5);
    });
    await test("web remote: running, it is off until you switch it on, gets its own key, and stops with the plugin", async () => {
        await unattended();
        state.setState(types.emptyState());
        const before = globalThis.VencordNative;
        const calls = [];
        let give;
        globalThis.VencordNative = { pluginHelpers: { Voicebox: {
            webStart: async (port, key) => (calls.push(["start", port, key]), { ok: true, port, addresses: ["192.168.1.4", "127.0.0.1"] }), webStop: async () => { calls.push(["stop"]); give?.([]); },
            webTake: () => new Promise(resolve => { give = resolve; }), webAnswer: async (n, body) => { calls.push(["answer", n, body]); }
        } } };
        globalThis.store.webRemoteKey = "";
        await m.webRt.startWeb();
        assert.deepEqual(calls, [], "off");
        Object.assign(globalThis.store, { webRemote: true, webRemoteAs: "7", keyholders: { 7: all } });
        await m.webRt.startWeb();
        assert.ok(m.webRt.webState().on && /^[0-9a-f]{32}$/.test(calls[0][2]) && calls[0][2] === globalThis.store.webRemoteKey);
        give([{ n: 5, kind: "press", id: "gag" }]);
        await wait();
        assert.equal(calls.at(-1)[1], 5);
        assert.equal(state.getState().soft.length, 1);
        await m.webRt.stopWeb();
        assert.ok(!m.webRt.webState().on && calls.at(-1)[0] === "stop");
        Object.assign(globalThis.store, { webRemote: false, webRemoteAs: "", webRemoteKey: "" });
        globalThis.VencordNative = before;
        state.setState(types.emptyState());
    });
    await test("build: from the panel it builds the files that are here, says each step, and names what went wrong", async () => {
        const { mkdtemp, mkdir, writeFile, rm } = await import("node:fs/promises");
        const { join } = await import("node:path");
        const { tmpdir } = await import("node:os");
        const home = await mkdtemp(join(tmpdir(), "voicebox-build-"));
        const before = globalThis.__dirname;
        globalThis.__dirname = join(home, "dist");
        try {
            assert.match(await nativeSide.updateBuild({}), /source isn't on this computer/);
            await mkdir(join(home, "src/userplugins/box"), { recursive: true });
            await mkdir(join(home, "scripts/build"), { recursive: true });
            await writeFile(join(home, "src/userplugins/box/index.tsx"), 'definePlugin({ name: "Voicebox" })');
            const script = join(home, "scripts/build/build.mjs");
            await writeFile(script, "await new Promise(r => setTimeout(r, 300));");
            const running = nativeSide.updateBuild({});
            assert.equal(await nativeSide.updateBuild({}), "An update is already running.");
            let seen;
            for (let i = 0; i < 100 && seen !== "Building Vencord"; i++) { seen = nativeSide.updateProgress({})?.name; await pause(5); }
            assert.equal(seen, "Building Vencord");
            const said = await running;
            assert.equal(said, "Built. Restart Discord to use it.");
            assert.ok(updateRt.needsRestart(said) && !updateRt.needsRestart("Already the newest version."));
            assert.equal(nativeSide.updateProgress({}), undefined);
            await writeFile(script, `console.error("X [ERROR] Could not resolve ./gone in ${home.replaceAll("\\", "/")}/src/a.ts"); process.exit(1);`);
            const wrong = await nativeSide.updateBuild({});
            assert.match(wrong, /Building didn't work: Could not resolve \.\/gone in a\.ts\. What runs now stays/);
            assert.match(await nativeSide.updateInstall({}), /isn't a git install/);
        } finally {
            globalThis.__dirname = before;
            await rm(home, { recursive: true, force: true });
        }
    });
    await test("panel: the new sections draw, with everything they say in them", async () => {
        await unattended();
        globalThis.store.keyholders = { 7: all };
        const worn = put(types.emptyState(), ["!restrain mitts on", "!collar 1h", "!dial 7 gear"]);
        state.setState(worn);
        // every component inside is called too, so one that breaks is found
        const words = node => node === null || node === undefined || typeof node === "boolean" ? "" : typeof node !== "object" ? ` ${node}` : Array.isArray(node) ? node.map(words).join("")
            : words(typeof node.type === "function" && !/^(?:Button|FormSwitch|Paragraph|Select|TextInput)$/.test(node.type.name) ? node.type(node.props) : [node.props?.title, node.props?.children]);
        const at = Date.now();
        assert.match(words(m.UndoSection({ state: worn, now: at, open: "piece:mitts", setOpen: () => {} })), /Mitts.*Put on by: .*Can take it off: .*Safeword: ends it/i);
        assert.match(words(m.DialSection({ state: worn, place: here })), /gear\s+7.*toys\s+5/);
        globalThis.store.webRemoteAs = "7";
        assert.match(words(m.WebRemoteSection()), /without Voicebox.*Open the page while Discord runs/);
        globalThis.store.webRemoteAs = "";
        state.setState(types.emptyState());
    });
}

plugin.stop();

console.log(`${passed} passed, ${failures.length} failed`);
for (const f of failures) console.log("FAIL " + f);
process.exit(failures.length ? 1 : 0);
