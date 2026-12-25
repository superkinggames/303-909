import { DRUM_TRACKS } from "./constants.js";
import { GENRE_BANKS } from "./patterns.js";
import { state } from "./state.js";
import { audio, updateAllDspParams } from "./audio-engine.js";
import { trigger303Step, triggerDrumVoice, scheduleRush, resetSlideState } from "./synths.js";

let schedulerTimer = null;
let nextNoteTime = 0;

// UI callbacks registered by main.js to keep sequencer decoupled from DOM rendering.
let uiHooks = {
  syncPowerButtons: () => {},
  renderPatternStrips: () => {},
  render303StepGrid: () => {},
  renderDrumMatrix: () => {},
  updatePlayheadUI: () => {}
};

export function registerSequencerHooks(hooks) {
  uiHooks = { ...uiHooks, ...hooks };
}

function handleBarBoundary() {
  let uiNeedsRefresh = false;

  if (state.fading303) {
    state.fading303 = false;
    state.on303 = false;
    uiNeedsRefresh = true;
  }
  if (state.fading909) {
    state.fading909 = false;
    state.on909 = false;
    uiNeedsRefresh = true;
  }

  if (state.pendingPat303 !== null) {
    state.patIdx303 = state.pendingPat303;
    state.pendingPat303 = null;
    const bank = GENRE_BANKS[state.bankKey];
    if (bank && bank.p303[state.patIdx303]) {
      state.seq303 = JSON.parse(JSON.stringify(bank.p303[state.patIdx303]));
    }
    uiNeedsRefresh = true;
  }

  if (state.pendingPat909 !== null) {
    state.patIdx909 = state.pendingPat909;
    state.pendingPat909 = null;
    const bank = GENRE_BANKS[state.bankKey];
    if (bank && bank.p909[state.patIdx909]) {
      state.seq909 = JSON.parse(JSON.stringify(bank.p909[state.patIdx909]));
    }
    uiNeedsRefresh = true;
  }

  if (state.chainActive && !state.chainRecording && state.chainSteps.length > 0) {
    const entry = state.chainSteps[state.chainPlayIdx % state.chainSteps.length];
    state.chainPlayIdx = (state.chainPlayIdx + 1) % state.chainSteps.length;
    const bank = GENRE_BANKS[state.bankKey];
    if (entry && bank) {
      state.patIdx303 = entry.p303;
      state.patIdx909 = entry.p909;
      state.seq303 = JSON.parse(JSON.stringify(bank.p303[entry.p303]));
      state.seq909 = JSON.parse(JSON.stringify(bank.p909[entry.p909]));
      uiNeedsRefresh = true;
    }
  }

  if (uiNeedsRefresh) {
    requestAnimationFrame(() => {
      uiHooks.syncPowerButtons();
      uiHooks.renderPatternStrips();
      uiHooks.render303StepGrid();
      uiHooks.renderDrumMatrix();
      updateAllDspParams();
    });
  }
}

function scheduleStep(stepIdx, time) {
  const sixteenth = (60 / state.bpm) / 4;
  const swingShift = ((state.swing - 50) / 25) * (sixteenth * 0.33);
  const swungTime = stepIdx % 2 === 1 ? time + swingShift : time;

  trigger303Step(state.seq303[stepIdx], swungTime, sixteenth, stepIdx);

  if (state.on909 || state.fading909) {
    for (let t = 0; t < DRUM_TRACKS.length; t++) {
      const vel = state.seq909[t][stepIdx];
      if (vel > 0) triggerDrumVoice(t, vel, swungTime);
    }
    scheduleRush(0, state.knobs.bassRush.effective, swungTime, sixteenth);
    scheduleRush(1, state.knobs.snareRush.effective, swungTime, sixteenth);
    scheduleRush(3, state.knobs.hatsRush.effective, swungTime, sixteenth);
    scheduleRush(6, state.knobs.cymRush.effective, swungTime, sixteenth);
  }

  const delayMs = Math.max(0, (swungTime - audio.ctx.currentTime) * 1000);
  setTimeout(() => {
    if (!state.isPlaying) return;
    uiHooks.updatePlayheadUI(stepIdx);
  }, delayMs);
}

export function schedulerTick() {
  if (!state.isPlaying || !audio.ctx) return;
  if (nextNoteTime < audio.ctx.currentTime - 0.05) {
    nextNoteTime = audio.ctx.currentTime + 0.01;
  }
  const sixteenth = (60 / state.bpm) / 4;
  while (nextNoteTime < audio.ctx.currentTime + 0.1) {
    if (state.step === 0) {
      handleBarBoundary();
    }
    scheduleStep(state.step, nextNoteTime);
    nextNoteTime += sixteenth;
    state.step = (state.step + 1) % 16;
  }
}

export function startSequencer() {
  if (!audio.ctx) return;
  state.step = 0;
  resetSlideState();
  nextNoteTime = audio.ctx.currentTime + 0.03;
  schedulerTimer = setInterval(schedulerTick, 20);
}

export function stopSequencer() {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
  if (audio.synth303Vca && audio.ctx) {
    audio.synth303Vca.gain.setTargetAtTime(0.0001, audio.ctx.currentTime, 0.02);
  }
}