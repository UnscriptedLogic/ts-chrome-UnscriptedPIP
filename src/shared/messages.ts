import type { Settings, VisualizerStyle } from "./settings";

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

export const visualizerSampleCount = 24;
type VisualizerMode = VisualizerStyle | "Off";
export type VisualizerFrame = {
  type: "visualizerFrame";
  style: VisualizerStyle;
  samples: number[];
};
export type CompactAction = "play" | "pause" | "previous" | "next" | "loop";
export type CompactPlayback = {
  type: "compactPlayback";
  paused: boolean;
  looping: boolean;
  previous: boolean;
  next: boolean;
};
type CompactVisibility = { type: "compactVisibility"; visible: boolean };
type CompactCommand = { type: "compactAction"; action: CompactAction };
export type SourceEvent = FadeCommand | SourceState | VisualizerFrame | CompactPlayback;
export type SourceCommand =
  | CompetingAudio
  | FadeProgress
  | TogglePlayback
  | Mute
  | { type: "visualizerMode"; style: VisualizerMode; sensitivity?: number }
  | { type: "visualizerTick" }
  | CompactVisibility
  | CompactCommand;

export type PlayerEvent =
  | { type: "startCapture" | "capturing" | "error" | "source" | "collapse" }
  | TogglePlayback
  | Mute
  | { type: "opacity"; value: number };

export type PlayerCommand =
  | SourceState
  | { type: "capture"; id: string }
  | { type: "ready" }
  | { type: "collapseAvailable" }
  | { type: "windowSettings"; opacity: number; dodge: boolean };

export type PopupCommand =
  | { type: "startMulti"; tabId: number }
  | { type: "collapseNative" }
  | { type: "focusMulti" | "closeMulti" | "collapseMulti"; id: string };

export interface PlayerSummary {
  id: string;
  tabId: number;
  title: string;
  ready: boolean;
  canCollapse: boolean;
}

export type PopupState = { status: string; canCollapseNative: boolean; players: PlayerSummary[] };
export type PopupResponse = { error?: string };

type DesktopSettings = Pick<
  Settings,
  | "opacity"
  | "hoverOpaque"
  | "dodge"
  | "duration"
  | "easing"
  | "visualizerColorMode"
  | "visualizerColorStart"
  | "visualizerColorEnd"
> & {
  type: "settings";
  playerId?: string;
  visualizerStyle: VisualizerMode;
};

export type DesktopCommand = DesktopSettings | { type: "title"; title: string };

export type DesktopEvent =
  | { type: "ready"; supportsCollapse?: boolean; supportsVisualizer?: boolean }
  | { type: "error"; detail: string }
  | { type: "opacityChanged"; opacity: number }
  | CompactVisibility
  | CompactCommand;

export type PortMessage =
  | SourceEvent
  | SourceCommand
  | PlayerEvent
  | PlayerCommand
  | PopupState
  | DesktopCommand
  | { type: "collapse" };
