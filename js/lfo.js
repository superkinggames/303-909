import { KNOB_DEFS, SKINS, SKIN_SCOPE_THEMES, PHOSPHORS } from "./constants.js";
import { state, draggingKnobIds, byId } from "./state.js";
import { audio, updateAllDspParams } from "./audio-engine.js";

let updateKnobVisualHook = () => {};

export function registerLfoHooks(hooks) {
  if (hooks.updateKnobVisual) updateKnobVisualHook = hooks.updateKnobVisual;
}

function pseudoHash01(seed) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

// Evaluates the active LFO waveform in [0, 1], including inertia-smoothed human-twiddle JITTER.
export function computeLfoWave(k, phase, cycleIndex, dtSec) {
  const p = phase - Math.floor(phase);
  switch (k.wave) {
    case "sine":
      return 0.5 + 0.5 * Math.sin(p * Math.PI * 2 - Math.PI / 2);
    case "triangle":
      return p < 0.5 ? p * 2 : 2 - p * 2;
    case "linear":
      return p;
    case "pingpong":
      return p < 0.25 ? 0.5 + p * 2 : (p < 0.75 ? 1 - (p - 0.25) * 2 : (p - 0.75) * 2);
    case "sawup":
      return (p * 2) % 1;
    case "step":
      return Math.floor(p * 4) / 3;
    case "noise": {
      const idx0 = Math.floor(phase * 4);
      const frac = (phase * 4) - idx0;
      const smooth = frac * frac * (3 - 2 * frac);
      const v0 = pseudoHash01(idx0 + k.id.length * 13);
      const v1 = pseudoHash01(idx0 + 1 + k.id.length * 13);
      return v0 + (v1 - v0) * smooth;
    }
    case "random":
      return pseudoHash01(cycleIndex + k.id.length * 29);
    case "jitter":
    default: {
      const nowMs = performance.now();
      if (nowMs >= k.jitterNextSwitch) {
        k.jitterTarget = Math.random();
        k.jitterNextSwitch = nowMs + 140 + Math.random() * 260;
      }
      const stiffness = 42;
      const damping = 11;
      const force = (k.jitterTarget - k.jitterPos) * stiffness;
      k.jitterVel = (k.jitterVel + force * dtSec) * Math.max(0, 1 - damping * dtSec);
      k.jitterPos = Math.max(0, Math.min(1, k.jitterPos + k.jitterVel * dtSec));
      return k.jitterPos;
    }
  }
}

export function drawScope() {
  const canvas = byId("scope-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const w = canvas.width = canvas.clientWidth || 160;
  const h = canvas.height = canvas.clientHeight || 32;

  const skin = SKINS[state.skinIndex];
  const skinTheme = SKIN_SCOPE_THEMES[skin] || SKIN_SCOPE_THEMES.classic;
  const phos = PHOSPHORS[state.phosphorIndex];
  const strokeColor = phos.sync ? skinTheme.stroke : phos.stroke;
  const glowColor = phos.sync ? skinTheme.glow : phos.glow;

  ctx.fillStyle = skinTheme.bg;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 1.6;
  ctx.shadowBlur = 6;
  ctx.shadowColor = glowColor;
  ctx.beginPath();

  if (audio.analyserNode && state.isPlaying) {
    const buf = new Uint8Array(audio.analyserNode.frequencyBinCount);
    audio.analyserNode.getByteTimeDomainData(buf);
    const slice = w / buf.length;
    for (let i = 0; i < buf.length; i++) {
      const v = (buf[i] - 128) / 128;
      const y = h * 0.5 + v * (h * 0.44);
      if (i === 0) ctx.moveTo(0, y);
      else ctx.lineTo(i * slice, y);
    }
  } else {
    const t = performance.now() * 0.004;
    for (let x = 0; x < w; x += 3) {
      const y = h * 0.5 + Math.sin(x * 0.06 + t) * 2.5;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  }
  ctx.stroke();
  ctx.shadowBlur = 0;
}

let lastAnimTime = performance.now();

export function startAnimationAndLfoLoop() {
  function loop(nowMs) {
    const dtSec = Math.min(0.05, (nowMs - lastAnimTime) / 1000);
    lastAnimTime = nowMs;

    if (state.isPlaying && audio.ctx) {
      const barSec = (60 / state.bpm) * 4;
      KNOB_DEFS.forEach(def => {
        const k = state.knobs[def.id];
        if (draggingKnobIds.has(def.id)) {
          k.effective = k.value;
          return;
        }
        if (!k.lfo) {
          k.effective = k.value;
          return;
        }
        const bars = def.group === "303" ? state.lfoBars303 : state.lfoBars909;
        const cycleSec = Math.max(0.15, barSec * (bars / 4));
        const phase = (nowMs / 1000) / cycleSec;
        const wave01 = computeLfoWave(k, phase, Math.floor(phase), dtSec);
        const depthNorm = k.depth / 100;
        const fullSweep = wave01 * 100;
        k.effective = k.value * (1 - depthNorm) + fullSweep * depthNorm;
        updateKnobVisualHook(def.id, k.effective);
      });
      updateAllDspParams();
    }

    drawScope();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}