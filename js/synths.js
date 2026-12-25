import { DRUM_TRACKS, SKINS, SKIN_SCOPE_THEMES } from "./constants.js";
import { state, byId } from "./state.js";
import { audio } from "./audio-engine.js";

let activeOpenHatGain = null;
export let prevSlide303 = false;
let lastFreq303 = 65.41;

export function resetSlideState() {
  prevSlide303 = false;
}

function updatePcfLadder(envLevel) {
  const ladder = byId("pcf-led-ladder");
  if (!ladder) return;
  const leds = ladder.children;
  const activeCount = Math.round(Math.max(0, Math.min(6, envLevel * 6)));
  const skin = SKINS[state.skinIndex];
  const theme = SKIN_SCOPE_THEMES[skin] || SKIN_SCOPE_THEMES.classic;
  for (let i = 0; i < leds.length; i++) {
    const idxFromBottom = leds.length - 1 - i;
    if (idxFromBottom < activeCount) {
      leds[i].style.backgroundColor = idxFromBottom >= 4 ? theme.ledHigh : theme.ledLow;
    } else {
      leds[i].style.backgroundColor = "#1e293b";
    }
  }
}

export function trigger303Step(stepObj, time, stepDur, stepIdx) {
  if (!audio.ctx || (!state.on303 && !state.fading303)) return;
  if (!stepObj || stepObj.note === null || stepObj.note === undefined) {
    if (!stepObj?.tie) {
      audio.synth303Vca.gain.setTargetAtTime(0.0001, time, 0.015);
      prevSlide303 = false;
    }
    return;
  }

  const freq = 440 * Math.pow(2, (stepObj.note - 69) / 12);
  const cutNorm = state.knobs.cutoff.effective / 100;
  const resNorm = state.knobs.resonance.effective / 100;
  const envNorm = state.knobs.envMod.effective / 100;
  const decNorm = state.knobs.decay.effective / 100;
  const accNorm = state.knobs.accent.effective / 100;
  const pcfFreqNorm = state.knobs.pcfFreq.effective / 100;
  const pcfEnvNorm = state.knobs.pcfEnv.effective / 100;

  const isAccent = stepObj.accent;
  const isSlide = stepObj.slide || state.slideAll303;
  const isTie = stepObj.tie;

  audio.synth303Osc.frequency.cancelScheduledValues(time);
  audio.synth303SubOsc.frequency.cancelScheduledValues(time);
  if (prevSlide303 || isTie) {
    audio.synth303Osc.frequency.setValueAtTime(lastFreq303, time);
    audio.synth303Osc.frequency.exponentialRampToValueAtTime(freq, time + 0.055);
    audio.synth303SubOsc.frequency.setValueAtTime(lastFreq303 * 0.5, time);
    audio.synth303SubOsc.frequency.exponentialRampToValueAtTime(freq * 0.5, time + 0.055);
  } else {
    audio.synth303Osc.frequency.setValueAtTime(freq, time);
    audio.synth303SubOsc.frequency.setValueAtTime(freq * 0.5, time);
  }
  lastFreq303 = freq;

  const baseCut = Math.max(55, 70 * Math.pow(4200 / 70, cutNorm));
  const accBoost = isAccent ? (1 + accNorm * 1.45) : 1.0;
  const peakCut = Math.min(11500, baseCut * (1 + envNorm * 5.2 * accBoost));
  const decaySec = Math.max(0.065, 0.08 + decNorm * 0.72 * (isAccent ? 0.65 : 1.0));

  audio.synth303Filter.Q.setTargetAtTime(1.5 + resNorm * 20, time, 0.015);
  if (!isTie) {
    audio.synth303Filter.frequency.cancelScheduledValues(time);
    audio.synth303Filter.frequency.setValueAtTime(peakCut, time);
    audio.synth303Filter.frequency.exponentialRampToValueAtTime(baseCut, time + decaySec);
  }

  const vcaPeak = Math.min(0.95, 0.42 + (isAccent ? accNorm * 0.42 : 0));
  if (!isTie && !prevSlide303) {
    audio.synth303Vca.gain.cancelScheduledValues(time);
    audio.synth303Vca.gain.setValueAtTime(0.0001, time);
    audio.synth303Vca.gain.linearRampToValueAtTime(vcaPeak, time + 0.004);
  } else {
    audio.synth303Vca.gain.setTargetAtTime(vcaPeak, time, 0.01);
  }

  if (!isSlide && !isTie) {
    const gateEnd = time + Math.min(stepDur * 0.86, decaySec + 0.04);
    audio.synth303Vca.gain.setTargetAtTime(0.0001, gateEnd, 0.018);
  }
  prevSlide303 = isSlide || isTie;

  const pcfGateActive = state.pcfSteps[stepIdx % 16] === 1;
  if (pcfGateActive) {
    const safePcfFreq = Number.isFinite(pcfFreqNorm) ? pcfFreqNorm : 0.34;
    const safePcfEnv = Number.isFinite(pcfEnvNorm) ? pcfEnvNorm : 0.68;
    const basePcf = Math.max(90, Math.min(9000, 120 * Math.pow(4800 / 120, safePcfFreq)));
    const pcfPeak = Math.max(basePcf + 1, Math.min(11500, basePcf * (1 + safePcfEnv * 3.8)));
    const safeDecay = Math.max(0.06, decaySec);

    audio.pcfFilter.frequency.cancelScheduledValues(time);
    if (state.pcfEnvShape === "wah") {
      const wahTop = Math.max(0.02, Math.min(0.11, stepDur * 0.45));
      audio.pcfFilter.frequency.setValueAtTime(basePcf, time);
      audio.pcfFilter.frequency.exponentialRampToValueAtTime(pcfPeak, time + wahTop);
      audio.pcfFilter.frequency.exponentialRampToValueAtTime(basePcf, time + wahTop + safeDecay);
    } else {
      audio.pcfFilter.frequency.setValueAtTime(pcfPeak, time);
      audio.pcfFilter.frequency.exponentialRampToValueAtTime(basePcf, time + safeDecay * 0.9);
    }
    updatePcfLadder(safePcfEnv);
  }
}

export function trigger909Voice(trackIdx, vel, time) {
  if (!audio.ctx || vel <= 0) return;
  if (trackIdx === 0 && state.noKick) return;

  const trkId = DRUM_TRACKS[trackIdx].id;
  const vp = state.voiceParams["909"][trkId];
  const tuneMult = 0.72 + (vp.tune / 100) * 0.62;
  const decMult = 0.45 + (vp.decay / 100) * 1.25;
  const toneNorm = vp.tone / 100;
  const atkNorm = vp.attack / 100;
  const accScale = vel === 2 ? 1.28 : 0.92;
  const gainLvl = (vp.level / 100) * accScale;

  if (trackIdx === 0) {
    const osc = audio.ctx.createOscillator();
    const gain = audio.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(165 * tuneMult * (0.8 + atkNorm * 0.5), time);
    osc.frequency.exponentialRampToValueAtTime(48 * tuneMult, time + 0.055);
    osc.frequency.exponentialRampToValueAtTime(38 * tuneMult, time + 0.34 * decMult);
    gain.gain.setValueAtTime(gainLvl * 1.05, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.36 * decMult);
    osc.connect(gain);
    gain.connect(audio.drum909Bus);
    osc.start(time);
    osc.stop(time + 0.38 * decMult);
  } else if (trackIdx === 1) {
    const snapGlobal = state.knobs.snareSnap.effective / 100;
    const osc1 = audio.ctx.createOscillator();
    const osc2 = audio.ctx.createOscillator();
    const bodyGain = audio.ctx.createGain();
    osc1.type = "triangle";
    osc2.type = "triangle";
    osc1.frequency.setValueAtTime(185 * tuneMult, time);
    osc2.frequency.setValueAtTime(325 * tuneMult, time);
    bodyGain.gain.setValueAtTime(gainLvl * 0.52, time);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, time + 0.14 * decMult);
    osc1.connect(bodyGain);
    osc2.connect(bodyGain);
    bodyGain.connect(audio.drum909Bus);
    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + 0.15 * decMult);
    osc2.stop(time + 0.15 * decMult);

    const nSrc = audio.ctx.createBufferSource();
    nSrc.buffer = audio.noiseBuffer;
    const hp = audio.ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(1100 + toneNorm * 1400, time);
    const nGain = audio.ctx.createGain();
    nGain.gain.setValueAtTime(gainLvl * (0.45 + snapGlobal * 0.55), time);
    nGain.gain.exponentialRampToValueAtTime(0.001, time + 0.19 * decMult);
    nSrc.connect(hp);
    hp.connect(nGain);
    nGain.connect(audio.drum909Bus);
    nSrc.start(time);
    nSrc.stop(time + 0.21 * decMult);
  } else if (trackIdx === 2 || trackIdx === 3) {
    const isOpen = trackIdx === 3;
    if (activeOpenHatGain) {
      try {
        activeOpenHatGain.gain.cancelScheduledValues(time);
        activeOpenHatGain.gain.setTargetAtTime(0.0001, time, 0.008);
      } catch (e) {}
    }
    const hatGlobal = state.knobs.hatDecay.effective / 100;
    const dur = isOpen ? (0.24 + hatGlobal * 0.42) * decMult : (0.045 + hatGlobal * 0.07) * decMult;
    const nSrc = audio.ctx.createBufferSource();
    nSrc.buffer = audio.noiseBuffer;
    const bp = audio.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(8400 * tuneMult, time);
    bp.Q.setValueAtTime(1.8, time);
    const hGain = audio.ctx.createGain();
    hGain.gain.setValueAtTime(gainLvl * 0.58, time);
    hGain.gain.exponentialRampToValueAtTime(0.001, time + dur);
    nSrc.connect(bp);
    bp.connect(hGain);
    hGain.connect(audio.drum909Bus);
    nSrc.start(time);
    nSrc.stop(time + dur + 0.02);
    if (isOpen) activeOpenHatGain = hGain;
  } else if (trackIdx === 4) {
    const nSrc = audio.ctx.createBufferSource();
    nSrc.buffer = audio.noiseBuffer;
    const bp = audio.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(1250 * tuneMult, time);
    bp.Q.setValueAtTime(2.2, time);
    const cGain = audio.ctx.createGain();
    cGain.gain.setValueAtTime(0.001, time);
    [0, 0.011, 0.022].forEach(off => {
      cGain.gain.setValueAtTime(gainLvl * 0.72, time + off);
      cGain.gain.exponentialRampToValueAtTime(0.08, time + off + 0.009);
    });
    cGain.gain.setValueAtTime(gainLvl * 0.68, time + 0.033);
    cGain.gain.exponentialRampToValueAtTime(0.001, time + 0.24 * decMult);
    nSrc.connect(bp);
    bp.connect(cGain);
    cGain.connect(audio.drum909Bus);
    nSrc.start(time);
    nSrc.stop(time + 0.26 * decMult);
  } else if (trackIdx === 5) {
    const osc = audio.ctx.createOscillator();
    const tGain = audio.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(155 * tuneMult, time);
    osc.frequency.exponentialRampToValueAtTime(78 * tuneMult, time + 0.22 * decMult);
    tGain.gain.setValueAtTime(gainLvl * 0.75, time);
    tGain.gain.exponentialRampToValueAtTime(0.001, time + 0.24 * decMult);
    osc.connect(tGain);
    tGain.connect(audio.drum909Bus);
    osc.start(time);
    osc.stop(time + 0.26 * decMult);
  } else if (trackIdx === 6) {
    const nSrc = audio.ctx.createBufferSource();
    nSrc.buffer = audio.noiseBuffer;
    const hp = audio.ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(5200 * tuneMult, time);
    const cyGain = audio.ctx.createGain();
    cyGain.gain.setValueAtTime(gainLvl * 0.55, time);
    cyGain.gain.exponentialRampToValueAtTime(0.001, time + 0.58 * decMult);
    nSrc.connect(hp);
    hp.connect(cyGain);
    cyGain.connect(audio.drum909Bus);
    nSrc.start(time);
    nSrc.stop(time + 0.62 * decMult);
  }
}

export function trigger808Voice(trackIdx, vel, time) {
  if (!audio.ctx || vel <= 0) return;
  if (trackIdx === 0 && state.noKick) return;

  const trkId = DRUM_TRACKS[trackIdx].id;
  const vp = state.voiceParams["808"][trkId];
  const tuneMult = 0.75 + (vp.tune / 100) * 0.55;
  const decMult = 0.5 + (vp.decay / 100) * 1.4;
  const toneNorm = vp.tone / 100;
  const accScale = vel === 2 ? 1.25 : 0.92;
  const gainLvl = (vp.level / 100) * accScale;

  if (trackIdx === 0) {
    const osc = audio.ctx.createOscillator();
    const gain = audio.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(145 * tuneMult, time);
    osc.frequency.exponentialRampToValueAtTime(46 * tuneMult, time + 0.024);
    gain.gain.setValueAtTime(gainLvl * 1.1, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.68 * decMult);
    osc.connect(gain);
    gain.connect(audio.drum909Bus);
    osc.start(time);
    osc.stop(time + 0.72 * decMult);
  } else if (trackIdx === 1) {
    [180, 330].forEach(f => {
      const osc = audio.ctx.createOscillator();
      const g = audio.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(f * tuneMult, time);
      g.gain.setValueAtTime(gainLvl * 0.38, time);
      g.gain.exponentialRampToValueAtTime(0.001, time + 0.12 * decMult);
      osc.connect(g);
      g.connect(audio.drum909Bus);
      osc.start(time);
      osc.stop(time + 0.14 * decMult);
    });
    const nSrc = audio.ctx.createBufferSource();
    nSrc.buffer = audio.noiseBuffer;
    const hp = audio.ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(2200 + toneNorm * 1600, time);
    const nGain = audio.ctx.createGain();
    nGain.gain.setValueAtTime(gainLvl * 0.62, time);
    nGain.gain.exponentialRampToValueAtTime(0.001, time + 0.13 * decMult);
    nSrc.connect(hp);
    hp.connect(nGain);
    nGain.connect(audio.drum909Bus);
    nSrc.start(time);
    nSrc.stop(time + 0.15 * decMult);
  } else if (trackIdx === 2 || trackIdx === 3) {
    const isOpen = trackIdx === 3;
    if (activeOpenHatGain) {
      try {
        activeOpenHatGain.gain.cancelScheduledValues(time);
        activeOpenHatGain.gain.setTargetAtTime(0.0001, time, 0.008);
      } catch (e) {}
    }
    const hatGlobal = state.knobs.hatDecay.effective / 100;
    const dur = isOpen ? (0.28 + hatGlobal * 0.45) * decMult : (0.04 + hatGlobal * 0.06) * decMult;
    const bp = audio.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(7500 * tuneMult, time);
    bp.Q.setValueAtTime(2.6, time);
    const hp = audio.ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(6200, time);
    const hGain = audio.ctx.createGain();
    hGain.gain.setValueAtTime(gainLvl * 0.48, time);
    hGain.gain.exponentialRampToValueAtTime(0.001, time + dur);
    bp.connect(hp);
    hp.connect(hGain);
    hGain.connect(audio.drum909Bus);

    [205.3, 304.4, 369.6, 522.7, 540.0, 800.0].forEach(rFreq => {
      const osc = audio.ctx.createOscillator();
      osc.type = "square";
      osc.frequency.setValueAtTime(rFreq * tuneMult, time);
      osc.connect(bp);
      osc.start(time);
      osc.stop(time + dur + 0.02);
    });
    if (isOpen) activeOpenHatGain = hGain;
  } else if (trackIdx === 4) {
    const nSrc = audio.ctx.createBufferSource();
    nSrc.buffer = audio.noiseBuffer;
    const bp = audio.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(1100 * tuneMult, time);
    bp.Q.setValueAtTime(2.8, time);
    const cGain = audio.ctx.createGain();
    cGain.gain.setValueAtTime(0.001, time);
    [0, 0.01, 0.02].forEach(off => {
      cGain.gain.setValueAtTime(gainLvl * 0.78, time + off);
      cGain.gain.exponentialRampToValueAtTime(0.05, time + off + 0.008);
    });
    cGain.gain.setValueAtTime(gainLvl * 0.72, time + 0.03);
    cGain.gain.exponentialRampToValueAtTime(0.001, time + 0.28 * decMult);
    nSrc.connect(bp);
    bp.connect(cGain);
    cGain.connect(audio.drum909Bus);
    nSrc.start(time);
    nSrc.stop(time + 0.3 * decMult);
  } else if (trackIdx === 5) {
    const osc = audio.ctx.createOscillator();
    const tGain = audio.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(135 * tuneMult, time);
    osc.frequency.exponentialRampToValueAtTime(72 * tuneMult, time + 0.28 * decMult);
    tGain.gain.setValueAtTime(gainLvl * 0.85, time);
    tGain.gain.exponentialRampToValueAtTime(0.001, time + 0.32 * decMult);
    osc.connect(tGain);
    tGain.connect(audio.drum909Bus);
    osc.start(time);
    osc.stop(time + 0.34 * decMult);
  } else if (trackIdx === 6) {
    const bp = audio.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(880 * tuneMult, time);
    bp.Q.setValueAtTime(3.5, time);
    const cbGain = audio.ctx.createGain();
    cbGain.gain.setValueAtTime(gainLvl * 0.65, time);
    cbGain.gain.exponentialRampToValueAtTime(0.001, time + 0.32 * decMult);
    bp.connect(cbGain);
    cbGain.connect(audio.drum909Bus);
    [540, 800].forEach(cf => {
      const osc = audio.ctx.createOscillator();
      osc.type = "square";
      osc.frequency.setValueAtTime(cf * tuneMult, time);
      osc.connect(bp);
      osc.start(time);
      osc.stop(time + 0.34 * decMult);
    });
  }
}

export function triggerDrumVoice(trackIdx, vel, time) {
  if (state.drumEngine === "808") {
    trigger808Voice(trackIdx, vel, time);
  } else {
    trigger909Voice(trackIdx, vel, time);
  }
}

export function scheduleRush(trackIdx, rushPct, time, stepDur) {
  if (rushPct <= 3 || (!state.on909 && !state.fading909)) return;
  let subDiv = 1;
  if (rushPct > 82) subDiv = 8;
  else if (rushPct > 62) subDiv = 4;
  else if (rushPct > 42) subDiv = 3;
  else if (rushPct > 20) subDiv = 2;
  if (subDiv <= 1) return;

  const subDur = stepDur / subDiv;
  for (let i = 1; i < subDiv; i++) {
    triggerDrumVoice(trackIdx, i === subDiv - 1 ? 2 : 1, time + i * subDur);
  }
}