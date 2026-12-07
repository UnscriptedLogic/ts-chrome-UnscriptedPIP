import { getElement } from "../shared/dom";
import {
  clampSetting,
  defaults,
  easingDirections,
  easingFamilies,
  isEasing,
  readSettings,
  type Settings,
} from "../shared/settings";

export function bindSettingsPanel(showError: (message: string) => void) {
  const opacity = getElement("#opacity", HTMLInputElement);
  const opacityValue = getElement("#opacity-value", HTMLOutputElement);
  const hoverOpaque = getElement("#hover-opaque", HTMLInputElement);
  const dodge = getElement("#dodge", HTMLInputElement);
  const duration = getElement("#duration", HTMLInputElement);
  const durationValue = getElement("#duration-value", HTMLOutputElement);
  const easing = getElement("#easing", HTMLSelectElement);
  const autoPause = getElement("#auto-pause", HTMLInputElement);
  const autoPauseTiming = getElement("#auto-pause-timing", HTMLDivElement);
  const timingInputs = {
    fadeOut: getElement("#fade-out", HTMLInputElement),
    fadeIn: getElement("#fade-in", HTMLInputElement),
    resumeDelay: getElement("#resume-delay", HTMLInputElement),
  };
  const timingEntries = Object.entries(timingInputs) as [
    keyof typeof timingInputs,
    HTMLInputElement,
  ][];

  for (const family of easingFamilies) {
    const group = document.createElement("optgroup");
    group.label = family;
    for (const direction of easingDirections) {
      group.append(new Option(`${family} ${direction}`, family + direction));
    }
    easing.append(group);
  }

  function saveSetting(values: Partial<Settings>) {
    chrome.storage.local.set(values).catch(() => {
      showError("Could not save the setting.");
    });
  }

  function showSliders() {
    opacityValue.value = `${opacity.value}%`;
    durationValue.value = `${duration.value} ms`;
  }

  opacity.addEventListener("input", () => {
    showSliders();
    saveSetting({ opacity: opacity.valueAsNumber });
  });
  hoverOpaque.addEventListener("change", () => saveSetting({ hoverOpaque: hoverOpaque.checked }));
  dodge.addEventListener("change", () => saveSetting({ dodge: dodge.checked }));
  duration.addEventListener("input", () => {
    showSliders();
    saveSetting({ duration: duration.valueAsNumber });
  });
  easing.addEventListener(
    "change",
    () => isEasing(easing.value) && saveSetting({ easing: easing.value }),
  );
  function showAudioTiming() {
    autoPauseTiming.inert = !autoPause.checked;
    autoPauseTiming.hidden = !autoPause.checked;
  }

  autoPause.addEventListener("change", () => {
    showAudioTiming();
    saveSetting({ autoPause: autoPause.checked });
  });
  for (const [key, input] of timingEntries) {
    input.addEventListener("change", () => {
      const value = Number.isFinite(input.valueAsNumber)
        ? Math.min(Number(input.max), Math.max(0, Math.round(input.valueAsNumber)))
        : defaults[key];
      input.value = String(value);
      saveSetting({ [key]: value });
    });
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.opacity) {
      const value: unknown = changes.opacity.newValue;
      if (
        typeof value === "number" &&
        Number.isInteger(value) &&
        value >= 20 &&
        value <= 100 &&
        !opacity.matches(":active")
      ) {
        opacity.value = String(value);
        showSliders();
      }
    }
  });

  readSettings()
    .then((settings) => {
      opacity.value = String(settings.opacity);
      hoverOpaque.checked = settings.hoverOpaque;
      dodge.checked = settings.dodge;
      duration.value = String(settings.duration);
      easing.value = settings.easing;
      showSliders();
      autoPause.checked = settings.autoPause;
      showAudioTiming();
      for (const [key, input] of timingEntries) input.value = String(settings[key]);
    })
    .catch(() => {
      showError("Could not load your settings.");
    });
}
