import type { SourceState } from "../shared/messages";

export interface SessionPorts {
  tabId: number;
  title: string;
  videoPort?: chrome.runtime.Port;
  host?: chrome.runtime.Port;
  supportsCollapse?: boolean;
  supportsVisualizer?: boolean;
  visualizerTimer?: ReturnType<typeof setInterval>;
  tabMuted?: boolean;
  playerPort?: chrome.runtime.Port;
  playerTabId?: number;
}

export interface NativeSession extends SessionPorts {
  id?: undefined;
}

export interface MultiSession extends SessionPorts {
  id: string;
  opacity: number | null;
  timeout?: ReturnType<typeof setTimeout>;
  windowId?: number;
  sourceState?: SourceState;
  ready?: boolean;
  captureRequested?: boolean;
  captureReady?: boolean;
  desktopReady?: boolean;
}

export type PipSession = NativeSession | MultiSession;
