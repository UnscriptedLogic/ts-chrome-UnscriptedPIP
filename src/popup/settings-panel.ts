import { websiteHostname } from "../shared/audio-exceptions";
import { getElement } from "../shared/dom";
import {
  clampSetting,
  defaults,
  easingDirections,
  easingFamilies,
  isEasing,
  readSettings,
  visualizerColorModes,
  visualizerStyles,
  type Settings,
  type VisualizerStyle,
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
  const exceptionForm = getElement("#audio-exceptions-form", HTMLFormElement);
  const exceptions = getElement("#audio-exceptions", HTMLTextAreaElement);
  const visualizer = getElement("#visualizer-enabled", HTMLInputElement);
  const visualizerStyle = getElement("#visualizer-style", HTMLSelectElement);
  const visualizerStyleRow = getElement("#visualizer-style-row", HTMLLabelElement);
  const sensitivityRow = getElement("#visualizer-sensitivity-row", HTMLDivElement);
  const sensitivity = getElement("#visualizer-sensitivity", HTMLInputElement);
  const sensitivityValue = getElement("#visualizer-sensitivity-value", HTMLOutputElement);
  const colorMode = getElement("#visualizer-color-mode", HTMLSelectElement);
  const colorModeRow = getElement("#visualizer-color-mode-row", HTMLLabelElement);
  const colorStart = getElement("#visualizer-color-start", HTMLInputElement);
  const colorStartRow = getElement("#visualizer-color-start-row", HTMLLabelElement);
  const colorStartLabel = getElement("#visualizer-color-start-label", HTMLSpanElement);
  const colorEnd = getElement("#visualizer-color-end", HTMLInputElement);
  const colorEndRow = getElement("#visualizer-color-end-row", HTMLLabelElement);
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

  function showVisualizerControls() {
    visualizerStyleRow.hidden = !visualizer.checked;
    sensitivityRow.hidden = !visualizer.checked;
    sensitivityValue.value = `${sensitivity.value}%`;
    colorModeRow.hidden = !visualizer.checked;
    colorStartRow.hidden = !visualizer.checked || colorMode.value === "default";
    colorStartLabel.textContent = colorMode.value === "gradient" ? "Left color (treble)" : "Color";
    colorEndRow.hidden = !visualizer.checked || colorMode.value !== "gradient";
  }

  visualizer.addEventListener("change", () => {
    showVisualizerControls();
    saveSetting({ visualizerEnabled: visualizer.checked });
  });
  sensitivity.addEventListener("input", () => {
    showVisualizerControls();
  });
  sensitivity.addEventListener("change", () =>
    saveSetting({ visualizerSensitivity: sensitivity.valueAsNumber }),
  );
  visualizerStyle.addEventListener("change", () => {
    const style = visualizerStyle.value as VisualizerStyle;
    if (visualizerStyles.includes(style)) saveSetting({ visualizerStyle: style });
  });
  colorMode.addEventListener("change", () => {
    const mode = visualizerColorModes.find((item) => item === colorMode.value);
    if (!mode) return;
    showVisualizerControls();
    saveSetting({ visualizerColorMode: mode });
  });
  colorStart.addEventListener("change", () =>
    saveSetting({ visualizerColorStart: colorStart.value }),
  );
  colorEnd.addEventListener("change", () => saveSetting({ visualizerColorEnd: colorEnd.value }));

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
  exceptions.addEventListener("input", () => exceptions.setCustomValidity(""));
  exceptionForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const entries = exceptions.value
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    const domains = new Set<string>();
    for (const entry of entries) {
      const hostname = websiteHostname(entry);
      if (!hostname) {
        exceptions.setCustomValidity(`Enter a website domain for “${entry}”.`);
        exceptions.reportValidity();
        return;
      }
      domains.add(hostname);
    }
    const audioExceptions = [...domains];
    chrome.storage.local
      .set({ audioExceptions })
      .then(() => {
        exceptions.value = audioExceptions.join("\n");
      })
      .catch(() => showError("Could not save the exceptions."));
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
      visualizer.checked = settings.visualizerEnabled;
      visualizerStyle.value = settings.visualizerStyle;
      sensitivity.value = String(settings.visualizerSensitivity);
      colorMode.value = settings.visualizerColorMode;
      colorStart.value = settings.visualizerColorStart;
      colorEnd.value = settings.visualizerColorEnd;
      showVisualizerControls();
      exceptions.value = settings.audioExceptions.join("\n");
      showAudioTiming();
      for (const [key, input] of timingEntries) input.value = String(settings[key]);
    })
    .catch(() => {
      showError("Could not load your settings.");
    });
}
