import { state } from "./state.js";

// Shared Web Audio graph references exposed to synth & LFO modules.
export const audio = {
  ctx: null,
  masterComp: null,
  masterGain: null,
  analyserNode: null,
  wavRecorderNode: null,
  wavLeftChunks: [],
  wavRightChunks: [],
  wavSampleCount: 0,
  synth303Bus: null,
  synth303Filter: null,
  synth303Vca: null,
  synth303Osc: null,
  synth303SubOsc: null,
  synth303SubGain: null,
  pcfFilter: null,
  pcfDrive: null,
  pcfWetGain: null,
  pcfDryGain: null,
  odShaper: null,
  odToneFilter: null,
  odWetGain: null,
  odDryGain: null,
  eq303Lp1: null, eq303Lp2: null, eq303Hp1: null, eq303Hp2: null,
  eq303DryGain: null, eq303LpGain: null, eq303HpGain: null,
  resDryGain: null, resWetGain: null, resDelayNode: null, resFbGain: null, resDampFilter: null,
  echoDelayL: null, echoDelayR: null, echoFeedback: null, echoLowpass: null, echoWetGain: null,
  drum909Bus: null,
  drum909Drive: null,
  eq909Lp1: null, eq909Lp2: null, eq909Hp1: null, eq909Hp2: null,
  eq909DryGain: null, eq909LpGain: null, eq909HpGain: null,
  noiseBuffer: null
};

let lastPcfDrvVal = -1;
let lastOdTypeVal = "";
let lastOdGainVal = -1;
let lastDrive909Val = -1;

// Generates waveshaper lookup curves for diode, tube, fuzz, rectifier, wavefold, and bitcrush.
export function makeDistortionCurve(type, amount) {
  const n = 8192;
  const curve = new Float32Array(n);
  const drive = 1 + (amount / 100) * 18;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    if (type === "tube") {
      curve[i] = Math.tanh((x + 0.14) * drive * 0.65) - Math.tanh(0.14 * drive * 0.65);
    } else if (type === "asymfuzz") {
      const pos = x >= 0 ? Math.tanh(x * drive * 1.4) : Math.tanh(x * drive * 0.45) * 0.7;
      curve[i] = Math.max(-1, Math.min(1, pos * 1.15));
    } else if (type === "rectifier") {
      const rect = Math.abs(x) * 1.6 - 0.35;
      curve[i] = Math.tanh(rect * drive * 0.55);
    } else if (type === "wavefold") {
      curve[i] = Math.sin(x * drive * 1.35);
    } else if (type === "bitcrush") {
      const levels = Math.max(3, Math.round(28 - (amount / 100) * 24));
      curve[i] = Math.round(x * levels) / levels;
    } else {
      const hard = x * drive * 1.1;
      curve[i] = Math.max(-0.88, Math.min(0.88, Math.tanh(hard * 1.8)));
    }
  }
  return curve;
}

// Lazily initializes and resumes the Web Audio signal graph on first user gesture.
export function ensureAudio() {
  if (!audio.ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    audio.ctx = new AC();
    const now = audio.ctx.currentTime;

    const nLen = audio.ctx.sampleRate * 2;
    audio.noiseBuffer = audio.ctx.createBuffer(1, nLen, audio.ctx.sampleRate);
    const nData = audio.noiseBuffer.getChannelData(0);
    for (let i = 0; i < nLen; i++) nData[i] = Math.random() * 2 - 1;

    audio.masterComp = audio.ctx.createDynamicsCompressor();
    audio.masterComp.threshold.setValueAtTime(-6, now);
    audio.masterComp.knee.setValueAtTime(8, now);
    audio.masterComp.ratio.setValueAtTime(10, now);
    audio.masterComp.attack.setValueAtTime(0.003, now);
    audio.masterComp.release.setValueAtTime(0.09, now);

    audio.masterGain = audio.ctx.createGain();
    audio.masterGain.gain.setValueAtTime(0.9, now);

    audio.analyserNode = audio.ctx.createAnalyser();
    audio.analyserNode.fftSize = 256;

    audio.masterComp.connect(audio.masterGain);
    audio.masterGain.connect(audio.analyserNode);
    audio.analyserNode.connect(audio.ctx.destination);

    // Stereo PCM recorder tap
    audio.wavRecorderNode = audio.ctx.createScriptProcessor(4096, 2, 2);
    audio.wavRecorderNode.onaudioprocess = (e) => {
      if (!state.isRecording) return;
      audio.wavLeftChunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
      audio.wavRightChunks.push(new Float32Array(e.inputBuffer.getChannelData(1)));
      audio.wavSampleCount += e.inputBuffer.getChannelData(0).length;
    };
    audio.masterGain.connect(audio.wavRecorderNode);
    audio.wavRecorderNode.connect(audio.ctx.destination);

    // TB-303 + ReBirth PCF path
    audio.synth303Osc = audio.ctx.createOscillator();
    audio.synth303Osc.type = state.wave303;
    audio.synth303Osc.frequency.setValueAtTime(65.41, now);

    audio.synth303SubOsc = audio.ctx.createOscillator();
    audio.synth303SubOsc.type = "square";
    audio.synth303SubOsc.frequency.setValueAtTime(32.7, now);

    audio.synth303SubGain = audio.ctx.createGain();
    audio.synth303SubGain.gain.setValueAtTime(0.12, now);

    audio.synth303Filter = audio.ctx.createBiquadFilter();
    audio.synth303Filter.type = "lowpass";
    audio.synth303Filter.frequency.setValueAtTime(550, now);
    audio.synth303Filter.Q.setValueAtTime(12, now);

    audio.synth303Vca = audio.ctx.createGain();
    audio.synth303Vca.gain.setValueAtTime(0.0001, now);

    audio.synth303Bus = audio.ctx.createGain();
    audio.synth303Bus.gain.setValueAtTime(1.0, now);

    audio.synth303Osc.connect(audio.synth303Filter);
    audio.synth303SubOsc.connect(audio.synth303SubGain);
    audio.synth303SubGain.connect(audio.synth303Filter);
    audio.synth303Filter.connect(audio.synth303Vca);
    audio.synth303Vca.connect(audio.synth303Bus);

    audio.synth303Osc.start(now);
    audio.synth303SubOsc.start(now);

    // Parallel ReBirth PCF
    audio.pcfDrive = audio.ctx.createWaveShaper();
    audio.pcfFilter = audio.ctx.createBiquadFilter();
    audio.pcfFilter.type = state.pcfMode;
    audio.pcfFilter.frequency.setValueAtTime(650, now);
    audio.pcfFilter.Q.setValueAtTime(8.5, now);

    audio.pcfDryGain = audio.ctx.createGain();
    audio.pcfWetGain = audio.ctx.createGain();
    const postPcfSum = audio.ctx.createGain();

    audio.synth303Bus.connect(audio.pcfDryGain);
    audio.synth303Bus.connect(audio.pcfDrive);
    audio.pcfDrive.connect(audio.pcfFilter);
    audio.pcfFilter.connect(audio.pcfWetGain);
    audio.pcfDryGain.connect(postPcfSum);
    audio.pcfWetGain.connect(postPcfSum);

    // Overdrive / Distortion
    audio.odShaper = audio.ctx.createWaveShaper();
    audio.odToneFilter = audio.ctx.createBiquadFilter();
    audio.odToneFilter.type = "lowpass";
    audio.odToneFilter.frequency.setValueAtTime(3400, now);
    audio.odDryGain = audio.ctx.createGain();
    audio.odWetGain = audio.ctx.createGain();
    const postOdSum = audio.ctx.createGain();

    postPcfSum.connect(audio.odDryGain);
    postPcfSum.connect(audio.odShaper);
    audio.odShaper.connect(audio.odToneFilter);
    audio.odToneFilter.connect(audio.odWetGain);
    audio.odDryGain.connect(postOdSum);
    audio.odWetGain.connect(postOdSum);

    // 24 dB/oct dual-cascaded 303 EQ Sweep
    audio.eq303Lp1 = audio.ctx.createBiquadFilter();
    audio.eq303Lp2 = audio.ctx.createBiquadFilter();
    audio.eq303Lp1.type = "lowpass";
    audio.eq303Lp2.type = "lowpass";
    audio.eq303Hp1 = audio.ctx.createBiquadFilter();
    audio.eq303Hp2 = audio.ctx.createBiquadFilter();
    audio.eq303Hp1.type = "highpass";
    audio.eq303Hp2.type = "highpass";

    audio.eq303DryGain = audio.ctx.createGain();
    audio.eq303LpGain = audio.ctx.createGain();
    audio.eq303HpGain = audio.ctx.createGain();
    const postEq303Sum = audio.ctx.createGain();

    postOdSum.connect(audio.eq303DryGain);
    postOdSum.connect(audio.eq303Lp1);
    audio.eq303Lp1.connect(audio.eq303Lp2);
    audio.eq303Lp2.connect(audio.eq303LpGain);

    postOdSum.connect(audio.eq303Hp1);
    audio.eq303Hp1.connect(audio.eq303Hp2);
    audio.eq303Hp2.connect(audio.eq303HpGain);

    audio.eq303DryGain.connect(postEq303Sum);
    audio.eq303LpGain.connect(postEq303Sum);
    audio.eq303HpGain.connect(postEq303Sum);

    // Metallic Comb Resonator
    audio.resDryGain = audio.ctx.createGain();
    audio.resWetGain = audio.ctx.createGain();
    audio.resDelayNode = audio.ctx.createDelay(0.1);
    audio.resDelayNode.delayTime.setValueAtTime(0.008, now);
    audio.resFbGain = audio.ctx.createGain();
    audio.resFbGain.gain.setValueAtTime(0.82, now);
    audio.resDampFilter = audio.ctx.createBiquadFilter();
    audio.resDampFilter.type = "lowpass";
    audio.resDampFilter.frequency.setValueAtTime(4800, now);
    const postResSum = audio.ctx.createGain();

    postEq303Sum.connect(audio.resDryGain);
    postEq303Sum.connect(audio.resDelayNode);
    audio.resDelayNode.connect(audio.resDampFilter);
    audio.resDampFilter.connect(audio.resFbGain);
    audio.resFbGain.connect(audio.resDelayNode);
    audio.resDampFilter.connect(audio.resWetGain);
    audio.resDryGain.connect(postResSum);
    audio.resWetGain.connect(postResSum);

    // Tempo-synced stereo ping-pong tape echo
    audio.echoDelayL = audio.ctx.createDelay(2.0);
    audio.echoDelayR = audio.ctx.createDelay(2.0);
    audio.echoFeedback = audio.ctx.createGain();
    audio.echoLowpass = audio.ctx.createBiquadFilter();
    audio.echoLowpass.type = "lowpass";
    audio.echoLowpass.frequency.setValueAtTime(2600, now);
    audio.echoWetGain = audio.ctx.createGain();
    const merger = audio.ctx.createChannelMerger(2);

    postResSum.connect(audio.masterComp);
    postResSum.connect(audio.echoDelayL);
    audio.echoDelayL.connect(audio.echoLowpass);
    audio.echoLowpass.connect(audio.echoDelayR);
    audio.echoDelayR.connect(audio.echoFeedback);
    audio.echoFeedback.connect(audio.echoDelayL);

    audio.echoLowpass.connect(merger, 0, 0);
    audio.echoDelayR.connect(merger, 0, 1);
    merger.connect(audio.echoWetGain);
    audio.echoWetGain.connect(audio.masterComp);

    // TR-909 / TR-808 drum bus + drive + 24 dB/oct EQ sweep
    audio.drum909Bus = audio.ctx.createGain();
    audio.drum909Bus.gain.setValueAtTime(1.0, now);
    audio.drum909Drive = audio.ctx.createWaveShaper();

    audio.eq909Lp1 = audio.ctx.createBiquadFilter();
    audio.eq909Lp2 = audio.ctx.createBiquadFilter();
    audio.eq909Lp1.type = "lowpass";
    audio.eq909Lp2.type = "lowpass";
    audio.eq909Hp1 = audio.ctx.createBiquadFilter();
    audio.eq909Hp2 = audio.ctx.createBiquadFilter();
    audio.eq909Hp1.type = "highpass";
    audio.eq909Hp2.type = "highpass";

    audio.eq909DryGain = audio.ctx.createGain();
    audio.eq909LpGain = audio.ctx.createGain();
    audio.eq909HpGain = audio.ctx.createGain();

    audio.drum909Bus.connect(audio.drum909Drive);
    audio.drum909Drive.connect(audio.eq909DryGain);
    audio.drum909Drive.connect(audio.eq909Lp1);
    audio.eq909Lp1.connect(audio.eq909Lp2);
    audio.eq909Lp2.connect(audio.eq909LpGain);

    audio.drum909Drive.connect(audio.eq909Hp1);
    audio.eq909Hp1.connect(audio.eq909Hp2);
    audio.eq909Hp2.connect(audio.eq909HpGain);

    audio.eq909DryGain.connect(audio.masterComp);
    audio.eq909LpGain.connect(audio.masterComp);
    audio.eq909HpGain.connect(audio.masterComp);

    updateAllDspParams();
  }
  if (audio.ctx.state === "suspended") {
    audio.ctx.resume().catch(() => {});
  }
}

// Pushes current state & effective LFO knob values to live Web Audio nodes.
export function updateAllDspParams() {
  if (!audio.ctx) return;
  const now = audio.ctx.currentTime;

  if (audio.synth303Osc.type !== state.wave303) {
    audio.synth303Osc.type = state.wave303;
  }

  audio.synth303SubGain.gain.setTargetAtTime((state.fx.odSub / 100) * 0.42, now, 0.02);

  // ReBirth PCF
  audio.pcfFilter.type = state.pcfMode;
  audio.pcfFilter.Q.setTargetAtTime(Math.max(0.7, state.fx.pcfQ / 10), now, 0.02);
  if (state.fx.pcfDrv !== lastPcfDrvVal) {
    lastPcfDrvVal = state.fx.pcfDrv;
    audio.pcfDrive.curve = makeDistortionCurve("tube", state.fx.pcfDrv);
  }
  const pcfMix = state.fx.pcfMix / 100;
  audio.pcfDryGain.gain.setTargetAtTime(1 - pcfMix * 0.35, now, 0.02);
  audio.pcfWetGain.gain.setTargetAtTime(pcfMix * 0.95, now, 0.02);
  if (!state.isPlaying) {
    const pcfFreqNorm = state.knobs.pcfFreq.effective / 100;
    const pcfEnvNorm = state.knobs.pcfEnv.effective / 100;
    const livePcf = Math.max(80, Math.min(11000, 120 * Math.pow(4800 / 120, pcfFreqNorm) * (1 + pcfEnvNorm * 0.6)));
    audio.pcfFilter.frequency.setTargetAtTime(livePcf, now, 0.02);
  }

  // Overdrive
  if (state.fx.odType !== lastOdTypeVal || state.fx.odGain !== lastOdGainVal) {
    lastOdTypeVal = state.fx.odType;
    lastOdGainVal = state.fx.odGain;
    audio.odShaper.curve = makeDistortionCurve(state.fx.odType, state.fx.odGain);
  }
  audio.odToneFilter.frequency.setTargetAtTime(800 + (state.fx.odTone / 100) * 4200, now, 0.02);
  audio.odDryGain.gain.setTargetAtTime(state.odOn ? 0.12 : 1.0, now, 0.02);
  audio.odWetGain.gain.setTargetAtTime(state.odOn ? 0.95 : 0.0, now, 0.02);

  // 303 EQ Sweep
  let eq3 = state.knobs.eqSweep.effective;
  if (state.fading303) {
    const prog = Math.min(1, ((state.step - state.fadeStartStep303 + 16) % 16) / 15);
    if (state.fadeMode === "eq_lp") eq3 = Math.max(0, eq3 * (1 - prog));
    else if (state.fadeMode === "eq_hp") eq3 = Math.min(100, eq3 + (100 - eq3) * prog);
    else if (state.fadeMode === "vol_echo") audio.synth303Bus.gain.setTargetAtTime(Math.max(0.001, 1 - prog), now, 0.03);
  } else {
    audio.synth303Bus.gain.setTargetAtTime(state.on303 ? 1.0 : 0.0001, now, 0.02);
  }

  if (Math.abs(eq3 - 50) <= 3) {
    audio.eq303DryGain.gain.setTargetAtTime(1.0, now, 0.02);
    audio.eq303LpGain.gain.setTargetAtTime(0.0, now, 0.02);
    audio.eq303HpGain.gain.setTargetAtTime(0.0, now, 0.02);
  } else if (eq3 < 50) {
    const norm = (50 - eq3) / 47;
    const freq = 180 + Math.pow(1 - norm, 2.1) * 6500;
    audio.eq303Lp1.frequency.setTargetAtTime(freq, now, 0.02);
    audio.eq303Lp2.frequency.setTargetAtTime(freq, now, 0.02);
    audio.eq303DryGain.gain.setTargetAtTime(0.0, now, 0.02);
    audio.eq303LpGain.gain.setTargetAtTime(1.0, now, 0.02);
    audio.eq303HpGain.gain.setTargetAtTime(0.0, now, 0.02);
  } else {
    const norm = (eq3 - 50) / 47;
    const freq = 40 + Math.pow(norm, 2.0) * 4200;
    audio.eq303Hp1.frequency.setTargetAtTime(freq, now, 0.02);
    audio.eq303Hp2.frequency.setTargetAtTime(freq, now, 0.02);
    audio.eq303DryGain.gain.setTargetAtTime(0.0, now, 0.02);
    audio.eq303LpGain.gain.setTargetAtTime(0.0, now, 0.02);
    audio.eq303HpGain.gain.setTargetAtTime(1.0, now, 0.02);
  }

  // Metallic Comb Resonator
  const resDly = 0.0015 + (1 - state.fx.resTune / 100) * 0.022;
  audio.resDelayNode.delayTime.setTargetAtTime(resDly, now, 0.02);
  audio.resFbGain.gain.setTargetAtTime((state.fx.resFb / 100) * 0.94, now, 0.02);
  const resWet = state.resonatorOn ? (state.fx.resMix / 100) * 0.85 : 0;
  audio.resDryGain.gain.setTargetAtTime(1 - resWet * 0.35, now, 0.02);
  audio.resWetGain.gain.setTargetAtTime(resWet, now, 0.02);

  // Stereo Ping-Pong Tape Echo
  const beatSec = 60 / state.bpm;
  const dlyBase = beatSec * state.fx.echoDiv;
  const panSpread = 0.5 + (state.fx.echoPan / 100) * 0.5;
  audio.echoDelayL.delayTime.setTargetAtTime(dlyBase, now, 0.03);
  audio.echoDelayR.delayTime.setTargetAtTime(dlyBase * panSpread, now, 0.03);
  audio.echoFeedback.gain.setTargetAtTime((state.fx.echoFb / 100) * 0.88, now, 0.02);
  const echoWet = (state.echoOn || state.fading303) ? (state.fx.echoMix / 100) * 0.72 : 0;
  audio.echoWetGain.gain.setTargetAtTime(echoWet, now, 0.03);

  // Drum drive & EQ Sweep
  const d909Rounded = Math.round(state.knobs.drive909.effective);
  if (d909Rounded !== lastDrive909Val) {
    lastDrive909Val = d909Rounded;
    audio.drum909Drive.curve = makeDistortionCurve("tube", d909Rounded);
  }
  let eq9 = state.knobs.eqSweep909.effective;
  if (state.fading909) {
    const prog9 = Math.min(1, ((state.step - state.fadeStartStep909 + 16) % 16) / 15);
    if (state.fadeMode === "eq_lp") eq9 = Math.max(0, eq9 * (1 - prog9));
    else if (state.fadeMode === "eq_hp") eq9 = Math.min(100, eq9 + (100 - eq9) * prog9);
    else if (state.fadeMode === "vol_echo") audio.drum909Bus.gain.setTargetAtTime(Math.max(0.001, 1 - prog9), now, 0.03);
  } else {
    audio.drum909Bus.gain.setTargetAtTime(state.on909 ? 1.0 : 0.0001, now, 0.02);
  }

  if (Math.abs(eq9 - 50) <= 3) {
    audio.eq909DryGain.gain.setTargetAtTime(1.0, now, 0.02);
    audio.eq909LpGain.gain.setTargetAtTime(0.0, now, 0.02);
    audio.eq909HpGain.gain.setTargetAtTime(0.0, now, 0.02);
  } else if (eq9 < 50) {
    const norm = (50 - eq9) / 47;
    const freq = 180 + Math.pow(1 - norm, 2.1) * 7000;
    audio.eq909Lp1.frequency.setTargetAtTime(freq, now, 0.02);
    audio.eq909Lp2.frequency.setTargetAtTime(freq, now, 0.02);
    audio.eq909DryGain.gain.setTargetAtTime(0.0, now, 0.02);
    audio.eq909LpGain.gain.setTargetAtTime(1.0, now, 0.02);
    audio.eq909HpGain.gain.setTargetAtTime(0.0, now, 0.02);
  } else {
    const norm = (eq9 - 50) / 47;
    const freq = 40 + Math.pow(norm, 2.0) * 4800;
    audio.eq909Hp1.frequency.setTargetAtTime(freq, now, 0.02);
    audio.eq909Hp2.frequency.setTargetAtTime(freq, now, 0.02);
    audio.eq909DryGain.gain.setTargetAtTime(0.0, now, 0.02);
    audio.eq909LpGain.gain.setTargetAtTime(0.0, now, 0.02);
    audio.eq909HpGain.gain.setTargetAtTime(1.0, now, 0.02);
  }
}

// Encodes and downloads captured stereo PCM buffers as a 16-bit .WAV file.
export function exportStereoWav() {
  if (!audio.ctx || audio.wavSampleCount === 0) return;
  const sr = audio.ctx.sampleRate;
  const dataBytes = audio.wavSampleCount * 4;
  const buf = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buf);
  const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, sr, true);
  view.setUint32(28, sr * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let c = 0; c < audio.wavLeftChunks.length; c++) {
    const L = audio.wavLeftChunks[c];
    const R = audio.wavRightChunks[c];
    for (let i = 0; i < L.length; i++) {
      const l = Math.max(-1, Math.min(1, L[i]));
      const r = Math.max(-1, Math.min(1, R[i]));
      view.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true);
      view.setInt16(offset + 2, r < 0 ? r * 0x8000 : r * 0x7fff, true);
      offset += 4;
    }
  }

  const blob = new Blob([buf], { type: "audio/wav" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `acid-303-909-${state.bpm}bpm.wav`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}