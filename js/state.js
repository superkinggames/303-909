import { KNOB_DEFS } from "./constants.js";
import { GENRE_BANKS } from "./patterns.js";

export const DEFAULT_VOICE_PARAMS = {
  "909": {
    BD: { tune: 48, attack: 65, decay: 55, tone: 50, level: 92 },
    SD: { tune: 50, attack: 50, decay: 48, tone: 62, level: 84 },
    CH: { tune: 52, attack: 50, decay: 26, tone: 55, level: 74 },
    OH: { tune: 52, attack: 50, decay: 58, tone: 55, level: 72 },
    CP: { tune: 50, attack: 50, decay: 52, tone: 55, level: 78 },
    LT: { tune: 45, attack: 50, decay: 46, tone: 50, level: 80 },
    CY: { tune: 54, attack: 50, decay: 60, tone: 60, level: 72 }
  },
  "808": {
    BD: { tune: 42, attack: 45, decay: 76, tone: 40, level: 96 },
    SD: { tune: 48, attack: 50, decay: 42, tone: 68, level: 84 },
    CH: { tune: 56, attack: 50, decay: 22, tone: 65, level: 74 },
    OH: { tune: 56, attack: 50, decay: 62, tone: 65, level: 72 },
    CP: { tune: 52, attack: 50, decay: 58, tone: 60, level: 80 },
    LT: { tune: 44, attack: 50, decay: 56, tone: 45, level: 82 },
    CY: { tune: 50, attack: 50, decay: 48, tone: 58, level: 76 }
  }
};

export const state = {
  isPlaying: false,
  bpm: 132,
  swing: 50,
  step: 0,
  bankKey: "acid",
  patIdx303: 0,
  patIdx909: 0,
  pendingPat303: null,
  pendingPat909: null,
  chainActive: false,
  chainRecording: false,
  chainSteps: [],
  chainPlayIdx: 0,
  activeTab: "split",
  skinIndex: 0,
  phosphorIndex: 0,
  on303: true,
  on909: true,
  fading303: false,
  fading909: false,
  fadeStartStep303: 0,
  fadeStartStep909: 0,
  fadeMode: "eq_lp",
  drumEngine: "909",
  selectedDrumTrack: "BD",
  voiceParams: JSON.parse(JSON.stringify(DEFAULT_VOICE_PARAMS)),
  noKick: false,
  slideAll303: false,
  wave303: "sawtooth",
  odOn: true,
  echoOn: true,
  resonatorOn: false,
  pcfMode: "bandpass",
  pcfEnvShape: "decay",
  pcfSteps: [1,0,1,0, 1,1,0,1, 1,0,1,0, 1,1,1,0],
  selectedStep303: 0,
  activeSlot: 0,
  masterLfoBars: 8,
  lfoBars303: 8,
  lfoBars909: 8,
  midiLearnActive: false,
  lastTouchedKnobId: "cutoff",
  midiCcMap: {
    70: "cutoff",
    71: "resonance",
    72: "envMod",
    73: "decay",
    74: "pcfFreq",
    75: "eqSweep",
    76: "drive909",
    77: "eqSweep909"
  },
  fx: {
    odGain: 42,
    odTone: 80,
    odSub: 25,
    odType: "diode",
    odRoute: "post",
    echoDiv: 0.75,
    echoFb: 38,
    echoMix: 36,
    echoPan: 65,
    resTune: 48,
    resFb: 82,
    resMix: 72,
    pcfQ: 85,
    pcfDrv: 35,
    pcfMix: 68,
    compPump: 45
  },
  knobs: {},
  seq303: JSON.parse(JSON.stringify(GENRE_BANKS.acid.p303[0])),
  seq909: JSON.parse(JSON.stringify(GENRE_BANKS.acid.p909[0])),
  isRecording: false
};

KNOB_DEFS.forEach(k => {
  state.knobs[k.id] = {
    ...k,
    value: k.defaultVal,
    effective: k.defaultVal,
    jitterPos: 0.5,
    jitterVel: 0,
    jitterTarget: 0.5,
    jitterNextSwitch: 0
  };
});

export const activeKnobPointers = new Map();
export const draggingKnobIds = new Set();

export function byId(id) {
  return document.getElementById(id);
}

export function onEl(id, evt, fn) {
  const el = byId(id);
  if (el) el.addEventListener(evt, fn);
}