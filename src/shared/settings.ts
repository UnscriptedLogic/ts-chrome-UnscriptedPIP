export const easingFamilies = ["Linear", "Sine", "Cubic", "Bounce", "Back"] as const;
export const easingDirections = ["In", "Out", "InOut"] as const;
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
  fadeOut: number;
  fadeIn: number;
  resumeDelay: number;
}

export const defaults: Readonly<Settings> = {
  opacity: 100,
  hoverOpaque: false,
  dodge: false,
  duration: 200,
  easing: "CubicOut",
  autoPause: false,
  fadeOut: 1000,
  fadeIn: 1000,
  resumeDelay: 1500,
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

export async function readSettings(): Promise<Settings> {
  const { opacity, hoverOpaque, dodge, duration, easing, autoPause, fadeOut, fadeIn, resumeDelay } =
    await chrome.storage.local.get(defaults);
  return {
    opacity: clampSetting(opacity, 20, 100, defaults.opacity),
    hoverOpaque: hoverOpaque === true,
    dodge: dodge === true,
    duration: clampSetting(duration, 50, 1000, defaults.duration),
    easing: isEasing(easing) ? easing : defaults.easing,
    autoPause: autoPause === true,
    fadeOut: clampSetting(fadeOut, 0, maxFadeDuration, defaults.fadeOut),
    fadeIn: clampSetting(fadeIn, 0, maxFadeDuration, defaults.fadeIn),
    resumeDelay: clampSetting(resumeDelay, 0, 30000, defaults.resumeDelay),
  };
}
