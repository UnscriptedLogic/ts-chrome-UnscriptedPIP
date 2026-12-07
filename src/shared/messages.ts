import type { Settings } from "./settings";

export interface VideoCrop {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type SourceState = {
  type: "sourceState";
  crop: VideoCrop | null;
  paused: boolean;
  muted: boolean;
};

export type FadeCommand =
  { type: "startFade"; id: number; duration: number } | { type: "cancelFade"; id: number };

export type FadeProgress = { type: "fadeProgress"; id: number; progress: number };
export type CompetingAudio = {
  type: "competingAudio";
  active: boolean;
  fadeOut: number;
  fadeIn: number;
};
type TogglePlayback = { type: "playback" };
type Mute = { type: "mute"; muted: boolean };

export type SourceEvent = FadeCommand | SourceState;
export type SourceCommand = CompetingAudio | FadeProgress | TogglePlayback | Mute;

export type PlayerEvent =
  | { type: "startCapture" | "capturing" | "error" | "source" }
  | TogglePlayback
  | Mute
  | { type: "opacity"; value: number };

export type PlayerCommand =
  | SourceState
  | { type: "capture"; id: string }
  | { type: "ready" }
  | { type: "windowSettings"; opacity: number; dodge: boolean };

export type PopupCommand =
  { type: "startMulti"; tabId: number } | { type: "focusMulti" | "closeMulti"; id: string };

export interface PlayerSummary {
  id: string;
  tabId: number;
  title: string;
  ready: boolean;
}

export type PopupState = { status: string; players: PlayerSummary[] };
export type PopupResponse = { error?: string };

export type DesktopCommand = Pick<
  Settings,
  "opacity" | "hoverOpaque" | "dodge" | "duration" | "easing"
> & {
  type: "settings";
  playerId?: string;
  peerId?: string;
};

export type DesktopEvent =
  | { type: "ready" }
  | { type: "error"; detail: string }
  | { type: "opacityChanged"; opacity: number };

export type PortMessage =
  SourceEvent | SourceCommand | PlayerEvent | PlayerCommand | PopupState | DesktopCommand;
