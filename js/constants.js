export const WAVE_TYPES = [
  "sine", "triangle", "linear", "pingpong", "sawup", "step", "noise", "random", "jitter"
];

export const WAVE_LABELS = {
  sine: "SINE",
  triangle: "TRIANGLE",
  linear: "LINEAR",
  pingpong: "PING PONG",
  sawup: "SAW UP",
  step: "STEP",
  noise: "NOISE",
  random: "RANDOM",
  jitter: "JITTER"
};

export const WAVE_SVGS = {
  sine: `<svg width="20" height="11" viewBox="0 0 20 11" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M1 5.5 C4 1, 7 1, 10 5.5 C13 10, 16 10, 19 5.5"/></svg>`,
  triangle: `<svg width="20" height="11" viewBox="0 0 20 11" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M1 9 L6 2 L14 9 L19 2"/></svg>`,
  linear: `<svg width="20" height="11" viewBox="0 0 20 11" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M1 9 L19 2"/></svg>`,
  pingpong: `<svg width="20" height="11" viewBox="0 0 20 11" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M1 5.5 L5.5 1.5 L14.5 9.5 L19 5.5"/></svg>`,
  sawup: `<svg width="20" height="11" viewBox="0 0 20 11" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M1 9 L10 2 L10 9 L19 2"/></svg>`,
  step: `<svg width="20" height="11" viewBox="0 0 20 11" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M1 9 H6 V3 H13 V8 H19"/></svg>`,
  noise: `<svg width="20" height="11" viewBox="0 0 20 11" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M1 6 Q3.5 2, 6 6 T11 4 T16 7 T19 5"/></svg>`,
  random: `<svg width="20" height="11" viewBox="0 0 20 11" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M1 8 H5 V2 H9 V7 H14 V3 H19"/></svg>`,
  jitter: `<svg width="20" height="11" viewBox="0 0 20 11" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M1 7 L4 4 L6 6 L10 2 L13 5 L16 3 L19 6"/></svg>`
};

export const KNOB_DEFS = [
  { id: "eqSweep", label: "EQ SWEEP", group: "303", defaultVal: 50, spring: "center", lfo: false, wave: "jitter", depth: 85 },
  { id: "cutoff", label: "CUTOFF", group: "303", defaultVal: 38, spring: null, lfo: false, wave: "jitter", depth: 80 },
  { id: "resonance", label: "RESONANCE", group: "303", defaultVal: 74, spring: null, lfo: false, wave: "jitter", depth: 65 },
  { id: "pcfFreq", label: "PCF FREQ", group: "303", defaultVal: 34, spring: null, lfo: false, wave: "jitter", depth: 75 },
  { id: "envMod", label: "ENV MOD", group: "303", defaultVal: 72, spring: null, lfo: false, wave: "jitter", depth: 60 },
  { id: "decay", label: "DECAY", group: "303", defaultVal: 44, spring: null, lfo: false, wave: "jitter", depth: 55 },
  { id: "accent", label: "ACCENT", group: "303", defaultVal: 80, spring: null, lfo: false, wave: "jitter", depth: 50 },
  { id: "pcfEnv", label: "PCF ENV", group: "303", defaultVal: 68, spring: null, lfo: false, wave: "jitter", depth: 65 },
  { id: "bassRush", label: "BASS RUSH", group: "909", rush: true, defaultVal: 0, spring: "zero", lfo: false, wave: "jitter", depth: 75 },
  { id: "snareRush", label: "SNARE RUSH", group: "909", rush: true, defaultVal: 0, spring: "zero", lfo: false, wave: "jitter", depth: 85 },
  { id: "hatsRush", label: "HATS RUSH", group: "909", rush: true, defaultVal: 0, spring: "zero", lfo: false, wave: "jitter", depth: 80 },
  { id: "cymRush", label: "CYM RUSH", group: "909", rush: true, defaultVal: 0, spring: "zero", lfo: false, wave: "jitter", depth: 70 },
  { id: "drive909", label: "909 DRIVE", group: "909", defaultVal: 18, spring: null, lfo: false, wave: "jitter", depth: 60 },
  { id: "eqSweep909", label: "909 EQ SWEEP", group: "909", defaultVal: 50, spring: "center", lfo: false, wave: "jitter", depth: 80 },
  { id: "snareSnap", label: "SNARE SNAP", group: "909", defaultVal: 58, spring: null, lfo: false, wave: "jitter", depth: 65 },
  { id: "hatDecay", label: "HAT DEC/CRSH", group: "909", defaultVal: 36, spring: null, lfo: false, wave: "jitter", depth: 70 }
];

export const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

export function midiToLabel(midi) {
  if (midi === null || midi === undefined) return "-";
  const name = NOTE_NAMES[midi % 12];
  const oct = Math.floor(midi / 12) - 1;
  return name + oct;
}

export const DRUM_TRACKS = [
  { id: "BD", label: "BD", desc: "Bass Drum" },
  { id: "SD", label: "SD", desc: "Snare Drum" },
  { id: "CH", label: "CH", desc: "Closed Hat" },
  { id: "OH", label: "OH", desc: "Open Hat" },
  { id: "CP", label: "CP", desc: "Hand Clap" },
  { id: "LT", label: "LT", desc: "Low/Mid Tom" },
  { id: "CY", label: "CY", desc: "Crash/Cowbell" }
];

export const SKINS = ["classic", "devilfish", "crt"];
export const SKIN_NAMES = ["SKIN: CLASSIC", "SKIN: DEVIL FISH", "SKIN: 1983 CRT"];

export const SKIN_SCOPE_THEMES = {
  classic: { bg: "rgba(9, 11, 14, 0.44)", stroke: "#ff5a1f", glow: "rgba(255, 90, 31, 0.75)", ledLow: "#10b981", ledHigh: "#ff5a1f" },
  devilfish: { bg: "rgba(5, 6, 8, 0.46)", stroke: "#ff2e55", glow: "rgba(255, 46, 85, 0.8)", ledLow: "#38bdf8", ledHigh: "#ff2e55" },
  crt: { bg: "rgba(2, 10, 5, 0.44)", stroke: "#4ade80", glow: "rgba(74, 222, 128, 0.8)", ledLow: "#22c55e", ledHigh: "#86efac" }
};

export const PHOSPHORS = [
  { name: "PHOSPHOR: SYNC", sync: true },
  { name: "PHOSPHOR: GRN", stroke: "#34d399", glow: "rgba(52, 211, 153, 0.75)" },
  { name: "PHOSPHOR: AMB", stroke: "#fbbf24", glow: "rgba(251, 191, 36, 0.75)" },
  { name: "PHOSPHOR: ORG", stroke: "#ff5a1f", glow: "rgba(255, 90, 31, 0.75)" }
];