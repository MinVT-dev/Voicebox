/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// For whoever holds a key: builds a command for somebody else and sends it when they press Send.

import ErrorBoundary from "@components/ErrorBoundary";
import { Paragraph } from "@components/Paragraph";
import { RenderModalProps, User } from "@vencord/discord-types";
import { ChannelStore, Modal, openModal, SelectedChannelStore, TextInput, useState } from "@webpack/common";

import { CommandName, parseCommand } from "../core/commands";
import { speaksFreely } from "../core/events";
import { GAGS, MYSTERY } from "../core/gags";
import { PUNISHMENT_LABELS } from "../core/penalties";
import { splitList } from "../core/text";
import { toyArgs } from "../core/toys";
import { CHOKER_LIMITS, PROTOCOLS, PUNISHMENTS, RESTRAINT_NAMES, RESTRAINTS, TOY_PATTERNS } from "../core/types";
import { notify, placeOf } from "../engine";
import { internalMarks } from "../guard";
import { postThroughGuard } from "../send";
import { settings } from "../settings";
import { getState } from "../state";
import { Pick } from "./controls";
import { DialSlider } from "./Dial";

const COMMANDS: [CommandName, string][] = [
    ["status", "Ask for status"], ["help", "Ask what I can do"], ["gag", "Gag"], ["ungag", "Ungag"],
    ["lock", "Strict lock"], ["helpless", "Helpless lock"], ["unlock", "Unlock"],
    ["addtime", "Add time"], ["removetime", "Remove time"], ["roll", "Roll the dice"],
    ["tighten", "Tighten"], ["loosen", "Loosen"], ["shuffle", "Shuffle"],
    ["blindfold", "Blindfold on/off (time, line)"], ["peek", "Let them peek"], ["darktimer", "Blindfold timer"],
    ["torch", "Torch in the dark"], ["darksound", "Sound in the dark"], ["deprive", "Sensory set (time, line)"], ["noise", "Sound under earmuffs"],
    ["mute", "Voice gag on/off"], ["restrain", "Restrain on/off"],
    ["punish", "Punish"], ["forgive", "Forgive"], ["spin", "Spin the wheel"],
    ["task", "Set a task"], ["approve", "Approve task"], ["reject", "Reject task"],
    ["forbid", "Forbid a word"], ["unforbid", "Allow a word"], ["ending", "Required ending"],
    ["slow", "Slow mode (seconds)"], ["wordlimit", "Word limit"], ["clearrules", "Clear my rules"],
    ["ration", "Messages an hour"], ["grant", "Grant extra messages"], ["protocol", "Protocol on/off"],
    ["title", "Required title"], ["choker", "Choker level"], ["corner", "Corner time"], ["speak", "Let them speak"],
    ["layering", "Layering on/off"], ["predicament", "Predicament on/off"],
    ["order", "Pin a standing order"], ["clearorders", "Clear standing orders"],
    ["board", "Post the control board"], ["log", "Ask for recent events"],
    ["allow", "Allow messages"], ["ok", "Approve a held message"], ["deny", "Refuse a held message"],
    ["phrase", "Add a phrase"], ["unphrase", "Remove a phrase"], ["kneel", "Kneel: one phrase only"],
    ["kennel", "Kennel here"], ["leash", "Leash on/off"], ["tug", "Tug them here"], ["mummify", "Mummify"],
    ["collar", "Collar on/off"], ["petname", "Set pet name"], ["statustext", "Set their status"],
    ["opening", "Required opening"], ["swap", "Swap a word (yes = yes Miss)"], ["unswap", "Stop swapping a word"],
    ["presence", "Keep their online status"], ["bio", "Set their About me"], ["pet", "Pet them"], ["scold", "Scold them"],
    ["attention", "Call for attention"], ["repeat", "Have them repeat a line"], ["greeting", "Daily greeting"],
    ["program", "Program their drone lines"], ["curfew", "Curfew hours"], ["letters", "Letters an hour"], ["pass", "Let them move once"],
    ["count", "Make them count"], ["lines", "Set lines (number, then the line)"], ["wheel", "Their wheel (empty to draw)"],
    ["letter", "Banned letter"], ["words", "Words they can lose"], ["allowance", "Daily allowance (messages 100)"],
    ["deck", "Daily draw cards"], ["draw", "Daily draw on/off"], ["talk", "Talk budget (minutes)"], ["volume", "Muffled volume"],
    ["colour", "Collar colour"], ["nametag", "Engrave the tag"], ["style", "Collar style"], ["tone", "Bell tone or rattle"],
    ["zap", "Zap their screen"], ["heel", "Heel (in your DM)"], ["present", "Presentation on/off"], ["mode", "Collar mode"],
    ["extend", "Extend the collar"], ["reward", "Obedience ring (time, time off)"],
    ["gagrule", "Build their gag (r=w l=w)"], ["keep", "Words gags leave readable"], ["emoji", "Required emoji"],
    ["signoff", "Required last letter"], ["mytitle", "Your title in our DM"], ["titles", "A title each morning"], ["pack", "Speech pack"],
    ["sounds", "Soundboard sounds they may play"], ["show", "Uncover their pictures"], ["cursor", "Their pointer (paw, chain)"],
    ["outfit", "Outfit (name, save name, total)"], ["pair", "Pair two pieces"], ["box", "Mystery box (time, pieces)"],
    ["weekend", "Weekend outfit"], ["bedtime", "Bedtime hours"], ["owned", "Status says they're yours"], ["card", "Ownership card"],
    ["dare", "Dare (time, time off)"], ["jar", "Penalty jar (number, empty, off)"], ["struggle", "Let them struggle (on, off)"],
    ["macro", "Macro (name, or save name !a ; !b)"], ["quiet", "Answer me with reactions"],
    ["toy", "Toys"], ["maketoy", "Make a toy (name sound effect words)"], ["teasemeter", "Tease meter (punishment, stop, off)"],
    ["clickline", "Click line (or off)"],
    ["rude", "Rude strike (fills the jar, charges the tax)"], ["sass", "Sass jar (number, punishment or chaos, time; or off)"],
    ["tax", "Tax (time; cap time; or off)"], ["chaos", "Dice (severity 1-5)"], ["curse", "Curse (time, or off)"],
    ["dares", "Dares (on, off, clear, or add words)"],
    ["strike", "Conduct strike"], ["good", "Good mark (takes a strike back)"], ["conduct", "Strike ladder (1: whisper; 3: corner), fade time, or off"],
    ["inspect", "Inspect: every piece with its time"], ["roulette", "Roulette (pieces 1-5, time)"], ["race", "Race (time between pieces, then the line; or off)"],
    ["surprise", "Surprise them (or 1, 2, 3 from the suggestions)"], ["suggest", "Three things that suit them now"],
    ["fx", "An effect (name, then on, off or its number and time)"], ["dial", "Master dial (gear and toys at once)"], ["strength", "How strong effects are (1-10, up, down)"],
    ["plan", "Something at random (corner 5m-40m for 2m-10m)"], ["rare", "A rare message (how rare, then the words)"],
    ["knots", "Knots (piece, how many)"], ["buckles", "Buckles (piece, how many, time between)"], ["fitcheck", "Fit check (piece)"],
    ["velvet", "Rope off a channel (here, then the sign)"], ["straighten", "Straighten the blindfold"], ["pump", "Pump the gag (1-10, leak time, off)"],
    ["pushin", "Push the gag back in"], ["cursed", "Curse a piece (piece, how soon it comes back; or off)"],
    ["strikes", "Kinds of strike (on, add manners, or manners 1: whisper)"], ["strikecard", "Strike card (holes, punishment, time)"],
    ["path", "Collar path (time to steel, time to custom)"], ["notch", "Notch effect (1-3, piece)"],
    ["addon", "Their addons (ntfy ping, ha flash, chaster addtime 10m, toy pulse), if they allowed it"]
];

/** what the toy picker offers, and what each needs typed */
const TOY_PICKS: [string, string][] = [
    ["wand", "Wand"], ["feather", "Feather"], ["paddle", "Paddle"], ["icecube", "Ice cube"], ["candle", "Candle"],
    ["clicker", "Clicker"], ["mystery", "Mystery toy"], ["custom", "One that was made (type its name)"], ["stop", "Stop my toys"],
    ["surprise", "Surprise toys during a lock"], ["reward", "Toy for an approved task"], ["jar", "Toy for a full jar"]
];
const TOY_WORDS: Record<string, string> = {
    custom: "The toy's name", surprise: "Hours like 18:00-23:00, empty for any time, or off",
    reward: "The toy, or off", jar: "The toy, or off"
};

const TAKES_WORDS: CommandName[] = ["task", "forbid", "unforbid", "ending", "slow", "wordlimit", "ration", "grant", "title", "order",
    "allow", "ok", "deny", "phrase", "unphrase", "kneel", "petname", "statustext", "opening", "swap", "unswap", "bio",
    "repeat", "greeting", "program", "curfew", "letters", "count", "lines", "wheel", "letter", "words", "allowance", "deck", "talk",
    "volume", "colour", "nametag", "style", "tone", "mode", "reward", "collar", "gagrule", "keep", "emoji", "signoff", "mytitle",
    "titles", "pack", "sounds", "cursor", "outfit", "pair", "box", "weekend", "bedtime", "jar", "struggle", "macro",
    "maketoy", "teasemeter", "clickline", "blindfold", "deprive", "sass", "tax", "chaos", "curse", "dares", "conduct", "roulette", "race", "addon",
    "surprise", "cursed", "fx", "strength", "plan", "rare", "knots", "buckles", "fitcheck", "velvet", "pump", "strikes", "strikecard", "path", "notch"];
const TAKES_TIME: CommandName[] = ["gag", "lock", "helpless", "addtime", "removetime", "punish", "forgive", "shuffle", "task", "corner", "speak",
    "kneel", "kennel", "mummify", "attention", "restrain", "heel", "extend", "collar", "show", "outfit", "box", "dare",
    "blindfold", "peek", "darktimer", "torch", "deprive"];
const TAKES_ON_OFF: CommandName[] = ["restrain", "protocol", "layering", "predicament", "leash", "collar", "draw", "present", "owned", "quiet"];
const TAKES_GAG: CommandName[] = ["gag", "lock", "helpless"];

function Remote({ modal, user }: { modal: RenderModalProps; user: User; }) {
    const dm = ChannelStore.getDMFromUserId(user.id);
    const here = SelectedChannelStore.getChannelId();
    const [name, setName] = useState<CommandName>("status");
    const [time, setTime] = useState("");
    const [gag, setGag] = useState("");
    const [channel, setChannel] = useState<string>(dm ?? here);

    const [words, setWords] = useState("");
    const [restraint, setRestraint] = useState<string>(RESTRAINTS[0]);
    const [onOff, setOnOff] = useState("on");
    const [protocol, setProtocol] = useState<string>(PROTOCOLS[0]);
    const [level, setLevel] = useState("1");
    const [punishment, setPunishment] = useState("");
    const [padlock, setPadlock] = useState("");
    const [presence, setPresence] = useState("idle");
    const [timerKind, setTimerKind] = useState("real");
    const [darkSound, setDarkSound] = useState("heartbeat");
    const [torchSize, setTorchSize] = useState("2");
    const [noise, setNoise] = useState("rain");
    const [collarLevel, setCollarLevel] = useState("leather");
    const [toyPick, setToyPick] = useState("wand");
    const [strength, setStrength] = useState("2");
    const [pattern, setPattern] = useState("steady");
    const [dial, setDial] = useState(5);
    const [gearOnly, setGearOnly] = useState(false);
    /** which of the toy fields the pick uses */
    const toyRuns = !["clicker", "stop", "surprise", "reward", "jar"].includes(toyPick);
    const content = [
        `!${name}`, `<@${user.id}>`,
        name === "restrain" && restraint,
        name === "protocol" && protocol,
        name === "choker" && level,
        name === "presence" && presence,
        name === "darktimer" && timerKind,
        name === "darksound" && darkSound,
        name === "torch" && torchSize !== "off" && torchSize,
        name === "torch" && torchSize === "off" && "off",
        name === "noise" && noise,
        name === "collar" && onOff === "on" && collarLevel,
        TAKES_ON_OFF.includes(name) && onOff,
        TAKES_TIME.includes(name) && time.trim(),
        // each command keeps its own pick, so switching between them can't carry a gag into a punishment
        name === "punish" && punishment,
        (name === "lock" || name === "helpless") && padlock,
        (name === "lock" || name === "helpless") && (padlock === "code" || padlock === "quota") && words.trim(),
        TAKES_GAG.includes(name) && gag,
        name === "dial" && `${dial}${gearOnly ? " gear" : ""}`,
        name === "toy" && toyArgs(toyPick, { strength, pattern, time, words: toyPick in TOY_WORDS ? words : "" }),
        TAKES_WORDS.includes(name) && words.trim()
    ].filter(Boolean).join(" ");
    const parsed = parseCommand(content);

    const send = () => {
        if (!parsed?.ok) return notify(parsed?.reason ?? "That isn't a command.", "critical");
        if (!channel) return notify("Open a channel or a DM first.", "critical");
        // free text sent from here skips your own gag, so it isn't offered while you're gagged or held
        if (parsed.command.text && !speaksFreely(getState(), placeOf(channel), Date.now(), splitList(settings.store.excludedPlaces), settings.store.curfew))
            return notify("You can't send words of your own there right now.", "critical");
        internalMarks.add(channel, content, Date.now());
        postThroughGuard(channel, content);
        modal.onClose();
    };

    return (
        <Modal
            {...modal}
            title={`Send a Voicebox command to ${user.username}`}
            actions={[
                { text: "Cancel", variant: "secondary", onClick: modal.onClose },
                { text: "Send", variant: "primary", onClick: send, disabled: !parsed?.ok || !channel }
            ]}
        >
            <div className="vc-voicebox-section">
                <Pick label="Command" value={name} onChange={v => setName(v as CommandName)} options={COMMANDS} />
                {name === "restrain" && <Pick label="Restraint" value={restraint} onChange={setRestraint} options={RESTRAINTS.map(r => [r, RESTRAINT_NAMES[r]] as [string, string])} />}
                {name === "protocol" && <Pick label="Protocol" value={protocol} onChange={setProtocol}
                    options={[["thirdperson", "Third person only"], ["noquestions", "No questions"], ["please", "Questions need a please"]]} />}
                {name === "choker" && <Pick label="Choker level" value={level} onChange={setLevel}
                    options={[...CHOKER_LIMITS.map((limit, i) => [String(i + 1), `Level ${i + 1}: ${limit} characters`] as [string, string]), ["off", "Take it off"]]} />}
                {name === "darktimer" && <Pick label="Timer to show" value={timerKind} onChange={setTimerKind}
                    options={[["real", "The real time"], ["troll", "A troll timer"], ["off", "No timer"]]} />}
                {name === "darksound" && <Pick label="Sound" value={darkSound} onChange={setDarkSound}
                    options={[["heartbeat", "A heartbeat"], ["rain", "Rain"], ["clock", "A ticking clock"], ["off", "No sound"]]} />}
                {name === "torch" && <Pick label="Torch size" value={torchSize} onChange={setTorchSize}
                    options={[...["1", "2", "3", "4", "5"].map(n => [n, `Size ${n}`] as [string, string]), ["off", "Put it out"]]} />}
                {name === "noise" && <Pick label="Noise" value={noise} onChange={setNoise}
                    options={[["white", "White noise"], ["purr", "Purring"], ["rain", "Rain"], ["ocean", "The sea"], ["wind", "Wind"], ["heartbeat", "A heartbeat"],
                        ["clock", "A ticking clock"], ["fire", "A crackling fire"], ["off", "Their own choice"]]} />}
                {name === "collar" && <Pick label="Kind of collar" value={collarLevel} onChange={setCollarLevel} options={[["leather", "Leather"], ["steel", "Steel"]]} />}
                {name === "presence" && <Pick label="Online status" value={presence} onChange={setPresence}
                    options={[["online", "Online"], ["idle", "Idle"], ["dnd", "Do not disturb"], ["off", "Give it back"]]} />}
                {TAKES_ON_OFF.includes(name) && <Pick label="On or off" value={onOff} onChange={setOnOff} options={[["on", "On"], ["off", "Off"]]} />}
                {TAKES_TIME.includes(name) && <TextInput value={time} onChange={setTime} placeholder="Time, like 15m or 1h30m" />}
                {name === "dial" && <DialSlider value={dial} gear={gearOnly} onChange={setDial} onGear={setGearOnly} />}
                {name === "toy" && <>
                    <Pick label="Toy" value={toyPick} onChange={setToyPick} options={TOY_PICKS} />
                    {toyRuns && <Pick label="Strength" value={strength} onChange={setStrength} options={["1", "2", "3", "4", "5"].map(n => [n, `Strength ${n}`] as [string, string])} />}
                    {toyRuns && <Pick label="Pattern" value={pattern} onChange={setPattern} options={TOY_PATTERNS.map(p => [p, p[0].toUpperCase() + p.slice(1)] as [string, string])} />}
                    {(toyRuns || toyPick === "clicker" || toyPick === "surprise") && <TextInput value={time} onChange={setTime}
                        placeholder={toyPick === "surprise" ? "How often, like 20m" : toyPick === "clicker" ? "Time to answer, like 30s" : "How long, like 5m (up to 30m)"} />}
                    {toyPick in TOY_WORDS && <TextInput value={words} onChange={setWords} placeholder={TOY_WORDS[toyPick]} />}
                </>}
                {TAKES_WORDS.includes(name) && <TextInput value={words} onChange={setWords} placeholder="The word, phrase, task or number (or off)" />}
                {name === "punish" && (
                    <Pick label="Punishment" value={punishment} onChange={setPunishment} options={[["", "Their usual punishment"], ...PUNISHMENTS.map(p => [p, PUNISHMENT_LABELS[p]] as [string, string])]} />
                )}
                {(name === "lock" || name === "helpless") && <>
                    <Pick label="Padlock" value={padlock} onChange={setPadlock} options={[["", "Normal padlock"], ["code", "Code"], ["quota", "Quota"], ["ice", "Ice"], ["dice", "Dice (give two times)"], ["roulette", "Roulette"], ["still", "Stillness (quiet time only)"], ["mirror", "Mirror (call time is added)"]]} />
                    {(padlock === "code" || padlock === "quota") && <TextInput value={words} onChange={setWords} placeholder={padlock === "code" ? "3 to 8 digits (they can see this message)" : "Number of messages"} />}
                </>}
                {TAKES_GAG.includes(name) && (
                    <Pick label="Gag" value={gag} onChange={setGag} options={[
                        ["", "Their default gag"], ...GAGS.map(g => [g.id, g.label] as [string, string]), [MYSTERY, "Mystery"]
                    ]} />
                )}
                <Pick label="Where to send it" value={channel} onChange={setChannel} options={[
                    ...(dm ? [[dm, "In our DM"] as [string, string]] : []),
                    ...(here && here !== dm ? [[here, "In the channel I'm looking at"] as [string, string]] : [])
                ]} />
                <Paragraph>{parsed?.ok ? `Sends: ${content}` : parsed?.reason}</Paragraph>
                <Paragraph>It only works if they added you as a keyholder and allow this.</Paragraph>
            </div>
        </Modal>
    );
}

export function openRemote(user: User) {
    openModal(modal => <ErrorBoundary><Remote modal={modal} user={user} /></ErrorBoundary>);
}
