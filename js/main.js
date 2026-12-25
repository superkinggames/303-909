import { KNOB_DEFS, DRUM_TRACKS, SKINS, SKIN_NAMES, PHOSPHORS } from "./constants.js";
import { GENRE_BANKS } from "./patterns.js";
import { state, byId, onEl } from "./state.js";
import { audio, ensureAudio, updateAllDspParams, exportStereoWav } from "./audio-engine.js";
import { registerSequencerHooks, startSequencer, stopSequencer } from "./sequencer.js";
import { registerLfoHooks, startAnimationAndLfoLoop } from "./lfo.js";
import { registerMidiHooks, initWebMidi } from "./midi.js";
import {
  updateKnobVisual,
  syncAllKnobControls,
  renderAllKnobs,
  renderPatternStrips,
  selectPattern303,
  selectPattern909,
  render303StepGrid,
  renderDrumVoiceControls,
  renderDrumMatrix,
  renderLfoMatrix,
  updatePlayheadUI,
  syncPowerButtons,
  syncDrumEngineLabels
} from "./ui.js";

// Register Service Worker & Pixel 7 back-swipe guard
function initPwaAndBackGuard() {
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
  try {
    history.pushState({ jamLock: 1 }, "", location.href);
    window.addEventListener("popstate", () => {
      history.pushState({ jamLock: 1 }, "", location.href);
    });
  } catch (e) {}

  document.addEventListener("touchstart", e => {
    if (e.touches.length === 1) {
      const x = e.touches[0].clientX;
      if (x < 16 || x > window.innerWidth - 16) {
        e.preventDefault();
      }
    }
  }, { passive: false });
}

function initApp() {
  initPwaAndBackGuard();

  // Wire decoupled module hooks
  registerSequencerHooks({
    syncPowerButtons,
    renderPatternStrips,
    render303StepGrid,
    renderDrumMatrix,
    updatePlayheadUI
  });
  registerLfoHooks({ updateKnobVisual });
  registerMidiHooks({ updateKnobVisual });

  // Build 16 Scope Beat LEDs
  const beatLedsEl = byId("scope-beat-leds");
  if (beatLedsEl) {
    beatLedsEl.innerHTML = "";
    for (let i = 0; i < 16; i++) {
      const led = document.createElement("span");
      led.className = "scope-beat-led" + (i % 4 === 0 ? " quarter" : "");
      beatLedsEl.appendChild(led);
    }
  }

  // Load saved custom banks from localStorage
  try {
    const savedCustom = JSON.parse(localStorage.getItem("acid_909_custom_banks_v1") || "{}");
    Object.keys(savedCustom).forEach(k => {
      GENRE_BANKS[k] = savedCustom[k];
      const sel = byId("bank-select");
      if (sel && !sel.querySelector(`option[value="${k}"]`)) {
        const opt = document.createElement("option");
        opt.value = k;
        opt.textContent = `BANK: ${savedCustom[k].name} (CUSTOM)`;
        sel.appendChild(opt);
      }
    });
  } catch (e) {}

  renderAllKnobs();
  renderPatternStrips();
  render303StepGrid();
  renderDrumVoiceControls();
  renderDrumMatrix();
  renderLfoMatrix();
  initWebMidi();

  // Play / Stop
  onEl("btn-play", "click", () => {
    ensureAudio();
    state.isPlaying = !state.isPlaying;
    const btn = byId("btn-play");
    if (state.isPlaying) {
      startSequencer();
      if (btn) {
        btn.textContent = "STOP";
        btn.classList.remove("active-orange");
        btn.classList.add("active-red");
      }
      if (navigator.wakeLock) {
        navigator.wakeLock.request("screen").catch(() => {});
      }
    } else {
      stopSequencer();
      if (btn) {
        btn.textContent = "PLAY";
        btn.classList.remove("active-red");
        btn.classList.add("active-orange");
      }
    }
  });

  // BPM & Swing
  onEl("slider-bpm", "input", (e) => {
    state.bpm = parseInt(e.target.value, 10) || 132;
    if (byId("tempo-display")) byId("tempo-display").textContent = String(state.bpm);
    if (byId("val-bpm")) byId("val-bpm").textContent = String(state.bpm);
    updateAllDspParams();
  });

  onEl("slider-swing", "input", (e) => {
    state.swing = parseInt(e.target.value, 10) || 50;
    if (byId("val-swing")) byId("val-swing").textContent = `${state.swing}%`;
  });

  onEl("tempo-box", "click", () => {
    const disp = byId("tempo-display");
    const inp = byId("tempo-input");
    if (!disp || !inp) return;
    disp.classList.add("hidden");
    inp.value = String(state.bpm);
    inp.classList.remove("hidden");
    inp.focus();
    inp.select();
  });

  onEl("tempo-input", "blur", () => {
    const disp = byId("tempo-display");
    const inp = byId("tempo-input");
    if (!disp || !inp) return;
    const val = Math.max(60, Math.min(220, parseInt(inp.value, 10) || state.bpm));
    state.bpm = val;
    disp.textContent = String(val);
    if (byId("slider-bpm")) byId("slider-bpm").value = String(val);
    if (byId("val-bpm")) byId("val-bpm").textContent = String(val);
    inp.classList.add("hidden");
    disp.classList.remove("hidden");
    updateAllDspParams();
  });

  // Tabs
  document.querySelectorAll(".tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const tab = btn.getAttribute("data-tab");
      state.activeTab = tab;
      document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active-orange"));
      btn.classList.add("active-orange");
      ["split", "bass", "drums", "values"].forEach(v => {
        byId(`view-${v}`)?.classList.toggle("hidden", v !== tab);
      });
    });
  });

  // Skin & Phosphor
  onEl("btn-skin", "click", () => {
    state.skinIndex = (state.skinIndex + 1) % SKINS.length;
    document.body.setAttribute("data-skin", SKINS[state.skinIndex]);
    byId("btn-skin").textContent = SKIN_NAMES[state.skinIndex];
  });

  onEl("btn-phosphor", "click", () => {
    state.phosphorIndex = (state.phosphorIndex + 1) % PHOSPHORS.length;
    byId("btn-phosphor").textContent = PHOSPHORS[state.phosphorIndex].name;
  });

  // Bank Select
  onEl("bank-select", "change", (e) => {
    const key = e.target.value;
    const bank = GENRE_BANKS[key];
    if (!bank) return;
    state.bankKey = key;
    if (bank.bpm) {
      state.bpm = bank.bpm;
      if (byId("tempo-display")) byId("tempo-display").textContent = String(state.bpm);
      if (byId("slider-bpm")) byId("slider-bpm").value = String(state.bpm);
      if (byId("val-bpm")) byId("val-bpm").textContent = String(state.bpm);
    }
    if (state.isPlaying) {
      state.pendingPat303 = state.patIdx303;
      state.pendingPat909 = state.patIdx909;
    } else {
      state.seq303 = JSON.parse(JSON.stringify(bank.p303[state.patIdx303]));
      state.seq909 = JSON.parse(JSON.stringify(bank.p909[state.patIdx909]));
      render303StepGrid();
      renderDrumMatrix();
    }
    renderPatternStrips();
  });

  // Chain Toggle
  onEl("btn-chain-toggle", "click", () => {
    const btn = byId("btn-chain-toggle");
    if (!state.chainRecording && !state.chainActive) {
      state.chainRecording = true;
      state.chainSteps = [];
      btn?.classList.add("active-red");
    } else if (state.chainRecording) {
      state.chainRecording = false;
      state.chainActive = state.chainSteps.length > 0;
      state.chainPlayIdx = 0;
      btn?.classList.remove("active-red");
      if (state.chainActive) btn?.classList.add("active-green");
    } else {
      state.chainActive = false;
      state.chainRecording = false;
      btn?.classList.remove("active-green", "active-red");
    }
    renderPatternStrips();
  });

  // Action Strip
  onEl("btn-rand-303", "click", () => selectPattern303(Math.floor(Math.random() * 15)));
  onEl("btn-rand-909", "click", () => selectPattern909(Math.floor(Math.random() * 15)));

  onEl("btn-mut8", "click", () => {
    const notes = [36, 36, 39, 41, 43, 46, 48, null];
    for (let i = 0; i < 16; i++) {
      if (Math.random() < 0.35) {
        state.seq303[i].note = notes[Math.floor(Math.random() * notes.length)];
        state.seq303[i].accent = Math.random() < 0.4;
        state.seq303[i].slide = Math.random() < 0.35;
      }
      if (Math.random() < 0.3) {
        const trk = 1 + Math.floor(Math.random() * 6);
        state.seq909[trk][i] = state.seq909[trk][i] ? 0 : (Math.random() < 0.3 ? 2 : 1);
      }
    }
    render303StepGrid();
    renderDrumMatrix();
  });

  onEl("btn-no-kick", "click", () => {
    state.noKick = !state.noKick;
    byId("btn-no-kick")?.classList.toggle("active-red", state.noKick);
  });

  onEl("btn-303-slide", "click", () => {
    state.slideAll303 = !state.slideAll303;
    byId("btn-303-slide")?.classList.toggle("active-blue", state.slideAll303);
  });

  // Split & Deck Power Switches
  ["btn-303-on-split", "btn-303-on-bass"].forEach(id => {
    onEl(id, "pointerdown", (e) => {
      e.preventDefault();
      ensureAudio();
      if (state.on303 && state.isPlaying && state.fadeMode !== "instant") {
        state.fading303 = true;
        state.fadeStartStep303 = state.step;
      } else {
        state.fading303 = false;
        state.on303 = !state.on303;
      }
      syncPowerButtons();
      updateAllDspParams();
    });
  });

  ["btn-909-on-split", "btn-909-on-drums"].forEach(id => {
    onEl(id, "pointerdown", (e) => {
      e.preventDefault();
      ensureAudio();
      if (state.on909 && state.isPlaying && state.fadeMode !== "instant") {
        state.fading909 = true;
        state.fadeStartStep909 = state.step;
      } else {
        state.fading909 = false;
        state.on909 = !state.on909;
      }
      syncPowerButtons();
      updateAllDspParams();
    });
  });

  // Per-Instrument LFO Speed Cycle Buttons
  const LFO_SPEED_STEPS = [1, 2, 4, 8, 16, 32];
  const LFO_SPEED_LABELS = { 1: "1/4B", 2: "1/2B", 4: "1B", 8: "2B", 16: "4B", 32: "8B" };
  onEl("btn-303-lfo-speed", "click", () => {
    const idx = (LFO_SPEED_STEPS.indexOf(state.lfoBars303) + 1) % LFO_SPEED_STEPS.length;
    state.lfoBars303 = LFO_SPEED_STEPS[idx];
    byId("btn-303-lfo-speed").textContent = `LFO: ${LFO_SPEED_LABELS[state.lfoBars303]}`;
  });
  onEl("btn-909-lfo-speed", "click", () => {
    const idx = (LFO_SPEED_STEPS.indexOf(state.lfoBars909) + 1) % LFO_SPEED_STEPS.length;
    state.lfoBars909 = LFO_SPEED_STEPS[idx];
    byId("btn-909-lfo-speed").textContent = `LFO: ${LFO_SPEED_LABELS[state.lfoBars909]}`;
  });

  // 303 Wave & FX Switches
  onEl("btn-wave-saw", "pointerdown", () => {
    state.wave303 = "sawtooth";
    byId("btn-wave-saw")?.classList.add("active-orange");
    byId("btn-wave-sqr")?.classList.remove("active-orange");
    updateAllDspParams();
  });
  onEl("btn-wave-sqr", "pointerdown", () => {
    state.wave303 = "square";
    byId("btn-wave-sqr")?.classList.add("active-orange");
    byId("btn-wave-saw")?.classList.remove("active-orange");
    updateAllDspParams();
  });
  onEl("btn-fx-od", "pointerdown", () => {
    state.odOn = !state.odOn;
    byId("btn-fx-od")?.classList.toggle("active-orange", state.odOn);
    updateAllDspParams();
  });
  onEl("btn-fx-echo", "pointerdown", () => {
    state.echoOn = !state.echoOn;
    byId("btn-fx-echo")?.classList.toggle("active-orange", state.echoOn);
    updateAllDspParams();
  });
  onEl("btn-fx-res", "pointerdown", () => {
    state.resonatorOn = !state.resonatorOn;
    byId("btn-fx-res")?.classList.toggle("active-purple", state.resonatorOn);
    updateAllDspParams();
  });
  onEl("btn-pcf-mode", "pointerdown", () => {
    state.pcfMode = state.pcfMode === "bandpass" ? "lowpass" : "bandpass";
    byId("btn-pcf-mode").textContent = state.pcfMode === "bandpass" ? "BP" : "LP";
    updateAllDspParams();
  });

  // 303 Step Editor Buttons
  onEl("btn-step-note-down", "click", () => {
    const st = state.seq303[state.selectedStep303];
    st.note = st.note === null ? 36 : (st.note <= 24 ? null : st.note - 1);
    render303StepGrid();
  });
  onEl("btn-step-note-up", "click", () => {
    const st = state.seq303[state.selectedStep303];
    st.note = st.note === null ? 36 : Math.min(60, st.note + 1);
    render303StepGrid();
  });
  onEl("btn-step-accent", "click", () => {
    const st = state.seq303[state.selectedStep303];
    st.accent = !st.accent;
    render303StepGrid();
  });
  onEl("btn-step-slide", "click", () => {
    const st = state.seq303[state.selectedStep303];
    st.slide = !st.slide;
    render303StepGrid();
  });
  onEl("btn-step-tie", "click", () => {
    const st = state.seq303[state.selectedStep303];
    st.tie = !st.tie;
    render303StepGrid();
  });
  onEl("btn-pcf-step-all", "click", () => {
    const allOn = state.pcfSteps.every(v => v === 1);
    state.pcfSteps = state.pcfSteps.map((_, i) => allOn ? (i % 2 === 0 ? 1 : 0) : 1);
    render303StepGrid();
  });
  onEl("btn-clear-303", "click", () => {
    state.seq303 = state.seq303.map(() => ({ note: null, accent: false, slide: false, tie: false }));
    render303StepGrid();
  });

  // 909 / 808 Engine Toggle & Clear
  onEl("btn-drum-engine", "click", () => {
    state.drumEngine = state.drumEngine === "909" ? "808" : "909";
    syncDrumEngineLabels();
  });
  onEl("btn-clear-909", "click", () => {
    state.seq909 = DRUM_TRACKS.map(() => new Array(16).fill(0));
    renderDrumMatrix();
  });

  // Memory Slots Drawer
  onEl("btn-toggle-slots", "click", () => byId("memory-drawer")?.classList.toggle("hidden"));
  document.querySelectorAll(".slot-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      state.activeSlot = parseInt(btn.getAttribute("data-slot"), 10);
      document.querySelectorAll(".slot-btn").forEach(b => b.classList.remove("active-orange"));
      btn.classList.add("active-orange");
    });
  });
  onEl("btn-save-slot", "click", () => {
    try {
      const slots = JSON.parse(localStorage.getItem("acid_909_slots_v1") || "{}");
      slots[state.activeSlot] = {
        bpm: state.bpm,
        swing: state.swing,
        seq303: state.seq303,
        seq909: state.seq909,
        pcfSteps: state.pcfSteps,
        fx: state.fx
      };
      localStorage.setItem("acid_909_slots_v1", JSON.stringify(slots));
    } catch (e) {}
  });
  onEl("btn-load-slot", "click", () => {
    try {
      const slots = JSON.parse(localStorage.getItem("acid_909_slots_v1") || "{}");
      const data = slots[state.activeSlot];
      if (!data) return;
      state.bpm = data.bpm || state.bpm;
      state.swing = data.swing || state.swing;
      if (data.seq303) state.seq303 = data.seq303;
      if (data.seq909) state.seq909 = data.seq909;
      if (data.pcfSteps) state.pcfSteps = data.pcfSteps;
      if (data.fx) Object.assign(state.fx, data.fx);
      render303StepGrid();
      renderDrumMatrix();
      updateAllDspParams();
    } catch (e) {}
  });

  // Custom Bank Studio Drawer
  onEl("btn-open-bank-studio", "click", () => byId("bank-studio-drawer")?.classList.toggle("hidden"));
  onEl("btn-close-bank-studio", "click", () => byId("bank-studio-drawer")?.classList.add("hidden"));
  onEl("btn-create-bank", "click", () => {
    const nameInp = byId("new-bank-name");
    const rawName = (nameInp?.value || "").trim().toUpperCase();
    if (!rawName) return;
    const key = "custom_" + rawName.toLowerCase().replace(/[^a-z0-9]+/g, "_");
    const curBank = GENRE_BANKS[state.bankKey] || GENRE_BANKS.acid;
    GENRE_BANKS[key] = {
      name: rawName,
      bpm: state.bpm,
      p303: JSON.parse(JSON.stringify(curBank.p303)),
      p909: JSON.parse(JSON.stringify(curBank.p909))
    };
    const sel = byId("bank-select");
    if (sel && !sel.querySelector(`option[value="${key}"]`)) {
      const opt = document.createElement("option");
      opt.value = key;
      opt.textContent = `BANK: ${rawName} (CUSTOM)`;
      sel.appendChild(opt);
    }
    if (sel) sel.value = key;
    state.bankKey = key;
    try {
      const saved = JSON.parse(localStorage.getItem("acid_909_custom_banks_v1") || "{}");
      saved[key] = GENRE_BANKS[key];
      localStorage.setItem("acid_909_custom_banks_v1", JSON.stringify(saved));
    } catch (e) {}
    if (byId("bank-studio-status")) byId("bank-studio-status").textContent = `Created "${rawName}" (15 slots ready).`;
  });

  onEl("btn-save-to-pat-slot", "click", () => {
    const bank = GENRE_BANKS[state.bankKey];
    if (!bank) return;
    bank.p303[state.patIdx303] = JSON.parse(JSON.stringify(state.seq303));
    bank.p909[state.patIdx909] = JSON.parse(JSON.stringify(state.seq909));
    if (state.bankKey.startsWith("custom_")) {
      try {
        const saved = JSON.parse(localStorage.getItem("acid_909_custom_banks_v1") || "{}");
        saved[state.bankKey] = bank;
        localStorage.setItem("acid_909_custom_banks_v1", JSON.stringify(saved));
      } catch (e) {}
    }
    if (byId("bank-studio-status")) {
      byId("bank-studio-status").textContent = `Saved live pattern into ${bank.name} [303 #${state.patIdx303 + 1} / DRUM #${state.patIdx909 + 1}].`;
    }
  });

  onEl("btn-export-bank-json", "click", () => {
    const bank = GENRE_BANKS[state.bankKey];
    if (!bank) return;
    const blob = new Blob([JSON.stringify(bank, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${bank.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-bank.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  });

  onEl("btn-import-bank-json", "click", () => byId("import-bank-file")?.click());
  onEl("import-bank-file", "change", (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!parsed.p303 || !parsed.p909) return;
        const rawName = (parsed.name || "SHARED BANK").toUpperCase();
        const key = "custom_" + rawName.toLowerCase().replace(/[^a-z0-9]+/g, "_");
        GENRE_BANKS[key] = parsed;
        const sel = byId("bank-select");
        if (sel && !sel.querySelector(`option[value="${key}"]`)) {
          const opt = document.createElement("option");
          opt.value = key;
          opt.textContent = `BANK: ${rawName} (CUSTOM)`;
          sel.appendChild(opt);
        }
        if (sel) sel.value = key;
        state.bankKey = key;
        state.seq303 = JSON.parse(JSON.stringify(parsed.p303[0]));
        state.seq909 = JSON.parse(JSON.stringify(parsed.p909[0]));
        renderPatternStrips();
        render303StepGrid();
        renderDrumMatrix();
        if (byId("bank-studio-status")) byId("bank-studio-status").textContent = `Imported "${rawName}"!`;
      } catch (err) {}
    };
    reader.readAsText(file);
  });

  // WAV Recorder
  onEl("btn-rec-wav", "click", () => {
    ensureAudio();
    const btn = byId("btn-rec-wav");
    if (!state.isRecording) {
      audio.wavLeftChunks = [];
      audio.wavRightChunks = [];
      audio.wavSampleCount = 0;
      state.isRecording = true;
      if (btn) {
        btn.textContent = "■ STOP WAV";
        btn.classList.add("active-red");
      }
    } else {
      state.isRecording = false;
      if (btn) {
        btn.textContent = "● REC WAV";
        btn.classList.remove("active-red");
      }
      exportStereoWav();
    }
  });

  // FX / LFO Tab Controls
  onEl("btn-midi-learn", "click", () => {
    state.midiLearnActive = !state.midiLearnActive;
    const btn = byId("btn-midi-learn");
    if (btn) {
      btn.textContent = state.midiLearnActive ? "MIDI LEARN: TOUCH KNOB" : "MIDI LEARN: OFF";
      btn.classList.toggle("active-red", state.midiLearnActive);
    }
  });

  onEl("fx-fade-mode", "change", (e) => { state.fadeMode = e.target.value; });
  onEl("fx-comp-pump", "input", (e) => {
    state.fx.compPump = parseInt(e.target.value, 10);
    if (byId("fx-comp-pump-val")) byId("fx-comp-pump-val").textContent = `${state.fx.compPump}%`;
  });

  const bindFxRange = (id, key, valId, fmt = v => `${v}%`) => {
    onEl(id, "input", (e) => {
      const val = parseInt(e.target.value, 10);
      state.fx[key] = val;
      if (byId(valId)) byId(valId).textContent = fmt(val);
      updateAllDspParams();
    });
  };
  bindFxRange("fx-od-gain", "odGain", "fx-od-gain-val");
  bindFxRange("fx-od-tone", "odTone", "fx-od-tone-val");
  bindFxRange("fx-od-sub", "odSub", "fx-od-sub-val");
  bindFxRange("fx-echo-fb", "echoFb", "fx-echo-fb-val");
  bindFxRange("fx-echo-mix", "echoMix", "fx-echo-mix-val");
  bindFxRange("fx-echo-pan", "echoPan", "fx-echo-pan-val");
  bindFxRange("fx-res-tune", "resTune", "fx-res-tune-val");
  bindFxRange("fx-res-fb", "resFb", "fx-res-fb-val");
  bindFxRange("fx-res-mix", "resMix", "fx-res-mix-val");
  bindFxRange("fx-pcf-q", "pcfQ", "fx-pcf-q-val", v => (v / 10).toFixed(1));
  bindFxRange("fx-pcf-drv", "pcfDrv", "fx-pcf-drv-val");
  bindFxRange("fx-pcf-mix", "pcfMix", "fx-pcf-mix-val");

  onEl("fx-od-type", "change", (e) => { state.fx.odType = e.target.value; updateAllDspParams(); });
  onEl("fx-echo-div", "change", (e) => { state.fx.echoDiv = parseFloat(e.target.value); updateAllDspParams(); });

  onEl("btn-pcf-env-shape", "click", () => {
    state.pcfEnvShape = state.pcfEnvShape === "decay" ? "wah" : "decay";
    byId("btn-pcf-env-shape").textContent = state.pcfEnvShape === "decay" ? "ENV: DECAY (\\)" : "ENV: WAH (/ \\)";
  });

  onEl("lfo-master-rate", "change", (e) => {
    const bars = parseInt(e.target.value, 10);
    state.masterLfoBars = bars;
    state.lfoBars303 = bars;
    state.lfoBars909 = bars;
    if (byId("btn-303-lfo-speed")) byId("btn-303-lfo-speed").textContent = `LFO: ${LFO_SPEED_LABELS[bars]}`;
    if (byId("btn-909-lfo-speed")) byId("btn-909-lfo-speed").textContent = `LFO: ${LFO_SPEED_LABELS[bars]}`;
  });

  onEl("btn-all-lfo-off", "click", () => {
    KNOB_DEFS.forEach(def => {
      const k = state.knobs[def.id];
      k.lfo = false;
      if (def.spring === "zero") { k.value = 0; k.effective = 0; }
      if (def.spring === "center") { k.value = 50; k.effective = 50; }
    });
    syncAllKnobControls();
    renderLfoMatrix();
    updateAllDspParams();
  });

  startAnimationAndLfoLoop();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initApp);
} else {
  initApp();
}