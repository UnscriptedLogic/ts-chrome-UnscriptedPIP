export const easingFamilies = ["Linear", "Sine", "Cubic", "Bounce", "Back"] as const;
export const easingDirections = ["In", "Out", "InOut"] as const;
export const visualizerStyles = ["Lines", "Squares"] as const;
export type VisualizerStyle = (typeof visualizerStyles)[number];
export const visualizerColorModes = ["default", "solid", "gradient"] as const;
type Easing = `${(typeof easingFamilies)[number]}${(typeof easingDirections)[number]}`;
const easings = new Set<string>(
  easingFamilies.flatMap((family) => easingDirections.map((direction) => family + direction)),
);

export interface Settings {
  opacity: number;
  hoverOpaque: boolean;
  dodge: boolean;
  duration: number;
  easing: Easing;
  autoPause: boolean;
  audioExceptions: readonly string[];
  fadeOut: number;
  fadeIn: number;
  resumeDelay: number;
  visualizerEnabled: boolean;
  visualizerStyle: VisualizerStyle;
  visualizerSensitivity: number;
  visualizerColorMode: (typeof visualizerColorModes)[number];
  visualizerColorStart: string;
  visualizerColorEnd: string;
}

export const defaults: Readonly<Settings> = {
  opacity: 100,
  hoverOpaque: false,
  dodge: false,
  duration: 200,
  easing: "CubicOut",
  autoPause: false,
  audioExceptions: defaultAudioExceptions,
  fadeOut: 1000,
  fadeIn: 1000,
  resumeDelay: 1500,
  visualizerEnabled: false,
  visualizerStyle: "Lines",
  visualizerSensitivity: 100,
  visualizerColorMode: "default",
  visualizerColorStart: "#ffa54b",
  visualizerColorEnd: "#516fff",
};

export const maxFadeDuration = 5000;

export function isEasing(value: unknown): value is Easing {
  return typeof value === "string" && easings.has(value);
}

export function clampSetting(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(min, Math.min(max, Math.round(value)))
    : fallback;
}

function readColor(value: unknown, fallback: string): string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)
    ? value.toLowerCase()
    : fallback;
}

export async function readSettings(): Promise<Settings> {
  const {
    opacity,
    hoverOpaque,
    dodge,
    duration,
    easing,
    autoPause,
    audioExceptions,
    fadeOut,
    fadeIn,
    resumeDelay,
    visualizerEnabled,
    visualizerStyle,
    visualizerSensitivity,
    visualizerColorMode,
    visualizerColorStart,
    visualizerColorEnd,
  } = await chrome.storage.local.get(defaults);
  return {
    opacity: clampSetting(opacity, 20, 100, defaults.opacity),
    hoverOpaque: hoverOpaque === true,
    dodge: dodge === true,
    duration: clampSetting(duration, 50, 1000, defaults.duration),
    easing: isEasing(easing) ? easing : defaults.easing,
    autoPause: autoPause === true,
    audioExceptions: Array.isArray(audioExceptions)
      ? [
          ...new Set(
            audioExceptions.flatMap((entry) => {
              const hostname = typeof entry === "string" ? websiteHostname(entry) : undefined;
              return hostname ? [hostname] : [];
            }),
          ),
        ]
      : defaults.audioExceptions,
    fadeOut: clampSetting(fadeOut, 0, maxFadeDuration, defaults.fadeOut),
    fadeIn: clampSetting(fadeIn, 0, maxFadeDuration, defaults.fadeIn),
    resumeDelay: clampSetting(resumeDelay, 0, 30000, defaults.resumeDelay),
    visualizerEnabled: visualizerEnabled === true,
    visualizerStyle:
      visualizerStyles.find((style) => style === visualizerStyle) ?? defaults.visualizerStyle,
    visualizerSensitivity: clampSetting(
      visualizerSensitivity,
      25,
      300,
      defaults.visualizerSensitivity,
    ),
    visualizerColorMode:
      visualizerColorModes.find((mode) => mode === visualizerColorMode) ??
      defaults.visualizerColorMode,
    visualizerColorStart: readColor(visualizerColorStart, defaults.visualizerColorStart),
    visualizerColorEnd: readColor(visualizerColorEnd, defaults.visualizerColorEnd),
  };
}
import { defaultAudioExceptions, websiteHostname } from "./audio-exceptions";
