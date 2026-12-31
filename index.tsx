/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Made by Katie~ and a co-creator
// Only for people who have agreed to it. The safeword is on unless the wearer, and only the
// wearer, switches it off while wearing nothing. Every lock still ends at its hard release.

import { migratePluginSettings } from "@api/Settings";
import definePlugin from "@utils/types";
import { Message } from "@vencord/discord-types";
import { ChannelStore } from "@webpack/common";

import { engineHooks, safeword, startEngine, stopEngine } from "./engine";
import { syncIdentity } from "./identity";
import { onChannelOpen, startPeer, stopPeer } from "./peer";
import { followLeash, onMessageCreate, onMessageUpdate, onReactionAdd, startRemote } from "./remote";
import { syncRestraints } from "./restraints";
import { onVoiceStates, soundGate } from "./ringing";
import { stopSends } from "./send";
import { settings, settingsHooks } from "./settings";
import { gagCommands } from "./slash";
import style from "./style.css?managed";
import { onSpeaking } from "./toys";
import { EarmuffAccessory, GagChatButton, GagDecoration, StrengthArrows } from "./ui/chat";
import { collarDecorationUrl, redrawCollars, useCollarDecoration, useCollarSrc } from "./ui/collar";
import { contextMenus } from "./ui/contextMenus";
import { VoiceboxIcon } from "./ui/icons";
import { openCornerConfirm, openLockConfirm, openPanel } from "./ui/Panel";
import { openRemote } from "./ui/Remote";
import { startUpdates, stopUpdates } from "./update";
import { measure } from "./usage";
import { startWeb, stopWeb } from "./webRemote";

// carries everything over from the plugin's old name
migratePluginSettings("GagSpeakMeV3", "GagSpeakMeV2");
// the plugin is now called Voicebox: its saved settings move over under the new name
migratePluginSettings("Voicebox", "GagSpeakMeV3");

// set at load, not in start(), so the buttons in the settings work even while switched off
settingsHooks.safeword = safeword;

/** Restraints depend on where you are and on Discord not undoing them. */
// many of these come at once (a busy server, a call): one look afterwards does for all of them
let resyncing: ReturnType<typeof setTimeout> | undefined;
const resync = () => void (resyncing ??= setTimeout(() => {
    resyncing = undefined;
    syncRestraints();
}, 300));

/** nothing of the plugin's moves while the window is hidden */
const onVisibility = () => {
    document.body.classList.toggle("vc-voicebox-asleep", !!document.hidden);
    redrawCollars();
};

const plugin = definePlugin({
    name: "Voicebox",
    description: "Voicebox V10.7. Gag roleplay: outgoing messages are garbled, with locks, keyholders, tasks, restraints and toys.",
    // Discord's own profile of each ID is shown; the name is only the fallback
    authors: [{ name: "MinVT", id: 1478089601351417917n }],
    // ThemeAttributes marks messages as your own or not, which the blindfold and earmuffs need.
    // The engine adds its own send listeners, so that they can run after other plugins'.
    dependencies: ["ThemeAttributes", "MessageEventsAPI", "UserSettingsAPI", "MessagePopoverAPI"],
    settings,
    managedStyle: style,

    // your collar, drawn wherever Discord draws avatar decorations on your own avatar
    patches: [
        {
            find: "getAvatarDecorationURL:",
            replacement: {
                match: /(?<=function \i\(\i\){)(?=let{avatarDecoration)/,
                replace: "const vcGagCollar=$self.collarDecorationUrl(arguments[0]);if(vcGagCollar)return vcGagCollar;"
            }
        },
        // avatars in chat, lists and profiles
        {
            find: "isAvatarDecorationAnimating:",
            group: true,
            replacement: [
                {
                    match: /(?<=\.avatarDecoration,guildId:\i\}\)\),)(?<=user:(\i).+?)/,
                    replace: "vcGagCollarWorn=$self.useCollarDecoration($1),"
                },
                {
                    match: /(?<={avatarDecoration:).{1,20}?(?=,)(?<=avatarDecorationOverride:(\i).+?)/,
                    replace: "$1??vcGagCollarWorn??($&)"
                },
                {
                    match: /(?<=size:\i}\),\[)/,
                    replace: "vcGagCollarWorn,"
                }
            ]
        },
        // the avatar component itself, for places that hand it only a picture
        {
            find: "isAvatarDecorationAnimating:",
            replacement: {
                match: /(?<=avatarDecorationSrc:)(\i)(?=,isAvatarDecorationAnimating:)/,
                replace: "$self.useCollarSrc(arguments[0])??$1"
            }
        },
        // your own corner at the bottom left
        {
            find: "#{intl::USER_PROFILE_ACCOUNT_POPOUT_BUTTON_A11Y_LABEL}",
            replacement: {
                match: /(?<=\i\)\({avatarDecoration:)\i(?=,)(?<=currentUser:(\i).+?)/,
                replace: "$self.useCollarDecoration($1)??$&"
            }
        },
        // each sound Discord plays asks how loud it may be, for "their sounds only"
        {
            find: "ensureAudio(){",
            replacement: {
                match: /(?=Math\.min\(\i\.\i\.getOutputVolume\(\)\/100)/g,
                replace: "$self.soundGate(this.name)*"
            }
        },
        // the profile and nameplate previews in settings
        ...[
            "#{intl::COLLECTIBLES_NAMEPLATE_PREVIEW_A11Y}",
            "#{intl::COLLECTIBLES_PROFILE_PREVIEW_A11Y}"
        ].map(find => ({
            find,
            replacement: {
                match: /(?<=userValue:)((\i(?:\.author)?)\?\.avatarDecoration)/,
                replace: "$self.useCollarDecoration($2)??$1"
            }
        }))
    ],
    useCollarDecoration,
    useCollarSrc,
    collarDecorationUrl,
    soundGate,

    // for keyholders who run the plugin: a button on messages from people whose key you hold
    messagePopoverButton: {
        icon: VoiceboxIcon,
        render(message: Message) {
            if (!(message.author.id in settings.store.wearers)) return null;
            return {
                label: "Voicebox command",
                icon: VoiceboxIcon,
                message,
                channel: ChannelStore.getChannel(message.channel_id),
                onClick: () => openRemote(message.author as any)
            };
        }
    },

    chatBarButton: { icon: VoiceboxIcon, render: GagChatButton },
    commands: gagCommands,
    contextMenus,
    renderMessageDecoration: GagDecoration,
    renderMessageAccessory: props => <><EarmuffAccessory message={props.message} /><StrengthArrows message={props.message} /></>,

    flux: {
        MESSAGE_CREATE: event => measure("messages", () => onMessageCreate(event)),
        MESSAGE_REACTION_ADD: onReactionAdd,
        MESSAGE_UPDATE: onMessageUpdate,
        // a status changed by hand while it is being kept is put back
        USER_SETTINGS_PROTO_UPDATE: () => void setTimeout(syncIdentity, 300),
        CHANNEL_SELECT: (event?: { channelId?: string; }) => {
            resync();
            onChannelOpen(event?.channelId);
        },
        VOICE_CHANNEL_SELECT: resync,
        AUDIO_TOGGLE_SELF_MUTE: resync,
        AUDIO_TOGGLE_SELF_DEAF: resync,
        AUDIO_SET_OUTPUT_VOLUME: resync,
        AUDIO_SET_INPUT_VOLUME: resync,
        VOICE_STATE_UPDATES: (event: Parameters<typeof onVoiceStates>[0]) => {
            onVoiceStates(event);
            for (const { userId, channelId, oldChannelId } of event.voiceStates ?? [])
                if (channelId && channelId !== oldChannelId) followLeash(userId, channelId);
        },
        TYPING_START: ({ userId, channelId }: { userId: string; channelId: string; }) => followLeash(userId, channelId),
        // for toys that follow who is speaking
        SPEAKING: onSpeaking,
        // names are only swapped among messages that have arrived
        LOAD_MESSAGES_SUCCESS: resync,
        AUDIO_SET_MODE: resync,
        MEDIA_ENGINE_SET_VIDEO_ENABLED: resync,
        STREAM_START: resync,
        STREAM_CREATE: resync
    },

    async start() {
        // Vencord greys out a required plugin's switch; that is what holds a Helpless lock
        engineHooks.setRequired = required => { plugin.required = required; };
        engineHooks.askToConfirm = openLockConfirm;
        engineHooks.askCorner = openCornerConfirm;
        settingsHooks.openPanel = () => openPanel();
        startRemote();
        startPeer();
        startUpdates();
        void startWeb();
        document.addEventListener("visibilitychange", onVisibility);
        await startEngine();
    },

    stop() {
        stopPeer();
        stopUpdates();
        void stopWeb();
        stopSends();
        document.removeEventListener("visibilitychange", onVisibility);
        document.body.classList.toggle("vc-voicebox-asleep", false);
        stopEngine();
    }
});

export default plugin;
