import { WAVE_TYPES, WAVE_LABELS, WAVE_SVGS, KNOB_DEFS, DRUM_TRACKS, midiToLabel } from "./constants.js";
import { GENRE_BANKS } from "./patterns.js";
import { state, activeKnobPointers, draggingKnobIds, byId } from "./state.js";
import { audio, ensureAudio, updateAllDspParams } from "./audio-engine.js";
import { triggerDrumVoice } from "./synths.js";

export function formatKnobReadout(id, val) {
  const v = Math.round(val);
  if (id === "eqSweep" || id === "eqSweep909") {
    if (Math.abs(v - 50) <= 3) return "FLAT";
    return v < 50 ? `LP ${Math.round((50 - v) * 2)}%` : `HP ${Math.round((v - 50) * 2)}%`;
  }
  if (id.endsWith("Rush")) {
    if (v <= 3) return "OFF";
    if (v <= 20) return "1/8";
    if (v <= 42) return "1/16";
    if (v <= 62) return "1/16T";
    if (v <= 82) return "1/32";
    return "1/64";
  }
  return `${v}%`;
}

export function updateKnobVisual(id, val) {
  const deg = -135 + (Math.max(0, Math.min(100, val)) / 100) * 270;
  const txt = formatKnobReadout(id, val);
  document.querySelectorAll(`[data-knob-ptr="${id}"]`).forEach(el => {
    el.style.transform = `rotate(${deg}deg)`;
  });
  document.querySelectorAll(`[data-knob-val="${id}"]`).forEach(el => {
    el.textContent = txt;
  });
}

export function syncAllKnobControls() {
  KNOB_DEFS.forEach(def => {
    const k = state.knobs[def.id];
    updateKnobVisual(def.id, k.effective);
    document.querySelectorAll(`[data-lfo-btn="${def.id}"]`).forEach(btn => {
      btn.classList.toggle("lfo-on", k.lfo);
    });
    document.querySelectorAll(`[data-wave-btn="${def.id}"]`).forEach(btn => {
      btn.innerHTML = WAVE_SVGS[k.wave] || WAVE_SVGS.jitter;
      btn.classList.toggle("wave-active", k.lfo);
    });
  });
}

function createKnobCard(def) {
  const k = state.knobs[def.id];
  const wrap = document.createElement("div");
  wrap.className = "knob-wrap";

  const lbl = document.createElement("div");
  lbl.className = "knob-label" + (def.rush ? " rush-lbl" : "");
  lbl.textContent = def.label;

  const dial = document.createElement("div");
  dial.className = "knob-dial";
  if (def.spring === "center") {
    const pip = document.createElement("span");
    pip.className = "detent-pip";
    dial.appendChild(pip);
  }

  const cap = document.createElement("div");
  cap.className = "knob-cap";
  const ptr = document.createElement("div");
  ptr.className = "knob-pointer";
  ptr.setAttribute("data-knob-ptr", def.id);
  cap.appendChild(ptr);
  dial.appendChild(cap);

  const valBox = document.createElement("div");
  valBox.className = "knob-val";
  valBox.setAttribute("data-knob-val", def.id);
  valBox.textContent = formatKnobReadout(def.id, k.value);

  const subBtns = document.createElement("div");
  subBtns.className = "knob-sub-btns";

  const lfoBtn = document.createElement("button");
  lfoBtn.type = "button";
  lfoBtn.className = "lfo-mini-btn" + (k.lfo ? " lfo-on" : "");
  lfoBtn.setAttribute("data-lfo-btn", def.id);
  lfoBtn.textContent = "A";
  lfoBtn.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    k.lfo = !k.lfo;
    if (!k.lfo && def.spring === "zero") {
      k.value = 0;
      k.effective = 0;
    } else if (!k.lfo && def.spring === "center") {
      k.value = 50;
      k.effective = 50;
    }
    syncAllKnobControls();
    renderLfoMatrix();
    updateAllDspParams();
  });

  const waveBtn = document.createElement("button");
  waveBtn.type = "button";
  waveBtn.className = "wave-mini-btn" + (k.lfo ? " wave-active" : "");
  waveBtn.setAttribute("data-wave-btn", def.id);
  waveBtn.innerHTML = WAVE_SVGS[k.wave] || WAVE_SVGS.jitter;
  waveBtn.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    const nextIdx = (WAVE_TYPES.indexOf(k.wave) + 1) % WAVE_TYPES.length;
    k.wave = WAVE_TYPES[nextIdx];
    syncAllKnobControls();
    renderLfoMatrix();
  });

  subBtns.appendChild(lfoBtn);
  subBtns.appendChild(waveBtn);

  // Per-pointerId tracking enables simultaneous multi-touch knob tweaking.
  dial.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    ensureAudio();
    try { dial.setPointerCapture(e.pointerId); } catch (err) {}
    activeKnobPointers.set(e.pointerId, { id: def.id, startY: e.clientY, startVal: k.value });
    draggingKnobIds.add(def.id);
    dial.classList.add("active-touch");
    state.lastTouchedKnobId = def.id;
  });

  dial.addEventListener("pointermove", (e) => {
    const info = activeKnobPointers.get(e.pointerId);
    if (!info || info.id !== def.id) return;
    const dy = info.startY - e.clientY;
    const nextVal = Math.max(0, Math.min(100, info.startVal + dy * 0.65));
    k.value = nextVal;
    k.effective = nextVal;
    updateKnobVisual(def.id, nextVal);
    updateAllDspParams();
  });

  const releaseDial = (e) => {
    if (!activeKnobPointers.has(e.pointerId)) return;
    activeKnobPointers.delete(e.pointerId);
    draggingKnobIds.delete(def.id);
    dial.classList.remove("active-touch");
    if (!k.lfo) {
      if (def.spring === "zero") {
        k.value = 0;
        k.effective = 0;
        updateKnobVisual(def.id, 0);
      } else if (def.spring === "center") {
        k.value = 50;
        k.effective = 50;
        updateKnobVisual(def.id, 50);
      }
      updateAllDspParams();
    }
  };

  dial.addEventListener("pointerup", releaseDial);
  dial.addEventListener("pointercancel", releaseDial);

  wrap.appendChild(lbl);
  wrap.appendChild(dial);
  wrap.appendChild(valBox);
  wrap.appendChild(subBtns);
  return wrap;
}

export function renderAllKnobs() {
  const s303 = byId("split-303-knobs");
  const s909 = byId("split-909-knobs");
  const b303 = byId("bass-303-knobs");
  const d909 = byId("drums-909-knobs");
  if (s303) s303.innerHTML = "";
  if (s909) s909.innerHTML = "";
  if (b303) b303.innerHTML = "";
  if (d909) d909.innerHTML = "";

  KNOB_DEFS.forEach(def => {
    if (def.group === "303") {
      if (s303) s303.appendChild(createKnobCard(def));
      if (b303) b303.appendChild(createKnobCard(def));
    } else {
      if (s909) s909.appendChild(createKnobCard(def));
      if (d909) d909.appendChild(createKnobCard(def));
    }
  });
  syncAllKnobControls();
}

export function selectPattern303(idx) {
  ensureAudio();
  const bank = GENRE_BANKS[state.bankKey];
  if (!bank) return;
  if (state.chainRecording) {
    state.chainSteps.push({ p303: idx, p909: state.patIdx909 });
    if (state.chainSteps.length >= 4) {
      state.chainRecording = false;
      state.chainActive = true;
      state.chainPlayIdx = 0;
      byId("btn-chain-toggle")?.classList.remove("active-red");
      byId("btn-chain-toggle")?.classList.add("active-green");
    }
  }
  if (state.isPlaying) {
    state.pendingPat303 = idx;
  } else {
    state.patIdx303 = idx;
    state.seq303 = JSON.parse(JSON.stringify(bank.p303[idx]));
    render303StepGrid();
  }
  renderPatternStrips();
}

export function selectPattern909(idx) {
  ensureAudio();
  const bank = GENRE_BANKS[state.bankKey];
  if (!bank) return;
  if (state.chainRecording) {
    state.chainSteps.push({ p303: state.patIdx303, p909: idx });
    if (state.chainSteps.length >= 4) {
      state.chainRecording = false;
      state.chainActive = true;
      state.chainPlayIdx = 0;
      byId("btn-chain-toggle")?.classList.remove("active-red");
      byId("btn-chain-toggle")?.classList.add("active-green");
    }
  }
  if (state.isPlaying) {
    state.pendingPat909 = idx;
  } else {
    state.patIdx909 = idx;
    state.seq909 = JSON.parse(JSON.stringify(bank.p909[idx]));
    renderDrumMatrix();
  }
  renderPatternStrips();
}

export function renderPatternStrips() {
  const strip303 = byId("pat-strip-303");
  const strip909 = byId("pat-strip-909");
  if (!strip303 || !strip909) return;
  strip303.innerHTML = "";
  strip909.innerHTML = "";

  for (let i = 0; i < 15; i++) {
    const b3 = document.createElement("button");
    b3.type = "button";
    b3.className = "pat-pill" + (i >= 12 ? " chill" : "");
    if (state.patIdx303 === i) b3.classList.add("active-303");
    if (state.pendingPat303 === i) b3.classList.add("queued-303");
    b3.textContent = String(i + 1);
    b3.addEventListener("pointerdown", () => selectPattern303(i));
    strip303.appendChild(b3);

    const b9 = document.createElement("button");
    b9.type = "button";
    b9.className = "pat-pill" + (i >= 12 ? " chill" : "");
    if (state.patIdx909 === i) b9.classList.add("active-909");
    if (state.pendingPat909 === i) b9.classList.add("queued-909");
    b9.textContent = String(i + 1);
    b9.addEventListener("pointerdown", () => selectPattern909(i));
    strip909.appendChild(b9);
  }

  const dots = byId("chain-dots")?.children;
  if (dots) {
    for (let d = 0; d < 4; d++) {
      const entry = state.chainSteps[d];
      const isCur = state.chainActive && !state.chainRecording && ((state.chainPlayIdx + state.chainSteps.length - 1) % Math.max(1, state.chainSteps.length) === d);
      dots[d].className = "w-1.5 h-1.5 rounded-full " + (isCur ? "bg-amber-400" : (entry ? "bg-emerald-400" : "bg-slate-700"));
    }
  }
}

export function render303StepGrid() {
  const grid = byId("tb-step-grid");
  const pcfGrid = byId("pcf-step-grid");
  if (!grid || !pcfGrid) return;
  grid.innerHTML = "";
  pcfGrid.innerHTML = "";

  state.seq303.forEach((st, i) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tb-step-btn" + (st.note === null ? " rest" : "") + (state.selectedStep303 === i ? " selected" : "");
    btn.setAttribute("data-tb-step", String(i));
    btn.innerHTML = `
      <span class="text-[8px] font-mono-led opacity-60">${String(i + 1).padStart(2, "0")}</span>
      <span class="text-[10px] font-black">${midiToLabel(st.note)}</span>
      <span class="text-[7px] font-bold text-amber-400">${st.accent ? "ACC" : ""}${st.slide ? " SLD" : ""}${st.tie ? " TIE" : ""}</span>
    `;
    btn.addEventListener("pointerdown", () => {
      state.selectedStep303 = i;
      render303StepGrid();
    });
    grid.appendChild(btn);

    const pBtn = document.createElement("button");
    pBtn.type = "button";
    pBtn.className = "h-5 rounded text-[8px] font-mono-led font-black " + (state.pcfSteps[i] ? "bg-sky-500 text-slate-950" : "bg-slate-800 text-slate-500");
    pBtn.textContent = String(i + 1);
    pBtn.addEventListener("pointerdown", () => {
      state.pcfSteps[i] = state.pcfSteps[i] ? 0 : 1;
      render303StepGrid();
    });
    pcfGrid.appendChild(pBtn);
  });

  const cur = state.seq303[state.selectedStep303];
  const lbl = byId("tb-step-label");
  if (lbl && cur) {
    lbl.textContent = `STEP ${String(state.selectedStep303 + 1).padStart(2, "0")}: ${midiToLabel(cur.note)}`;
  }
  byId("btn-step-accent")?.classList.toggle("active-orange", !!cur?.accent);
  byId("btn-step-slide")?.classList.toggle("active-blue", !!cur?.slide);
  byId("btn-step-tie")?.classList.toggle("active-purple", !!cur?.tie);
}

export function renderDrumVoiceControls() {
  const box = byId("drum-voice-controls");
  const title = byId("drum-voice-title");
  if (!box) return;
  const eng = state.drumEngine;
  const trk = state.selectedDrumTrack;
  const trkMeta = DRUM_TRACKS.find(t => t.id === trk) || DRUM_TRACKS[0];
  if (title) {
    title.textContent = `TR-${eng} VOICE: ${trk} (${trkMeta.desc.toUpperCase()})`;
  }
  const vp = state.voiceParams[eng][trk];
  const fields = [
    { key: "tune", label: "TUNE" },
    { key: trk === "BD" ? "attack" : "tone", label: trk === "BD" ? "ATTACK" : (trk === "SD" ? "SNAPPY" : "TONE") },
    { key: "decay", label: "DECAY" },
    { key: "level", label: "LEVEL" }
  ];
  box.innerHTML = "";
  fields.forEach(f => {
    const div = document.createElement("div");
    div.innerHTML = `
      <div class="flex justify-between text-[8.5px] font-bold text-slate-300 mb-0.5">
        <span>${f.label}</span><span class="font-mono-led text-amber-400">${vp[f.key]}%</span>
      </div>
      <input type="range" min="0" max="100" value="${vp[f.key]}" class="hw-slider" />
    `;
    const inp = div.querySelector("input");
    const valSpan = div.querySelector("span.font-mono-led");
    inp.addEventListener("input", () => {
      vp[f.key] = parseInt(inp.value, 10);
      valSpan.textContent = `${vp[f.key]}%`;
    });
    box.appendChild(div);
  });
}

let erasingTrackIdx = null;
export function renderDrumMatrix() {
  const mat = byId("drum-matrix");
  if (!mat) return;
  mat.innerHTML = "";

  DRUM_TRACKS.forEach((trk, tIdx) => {
    const row = document.createElement("div");
    row.className = "flex items-center gap-1";

    const lbl = document.createElement("button");
    lbl.type = "button";
    const isSel = state.selectedDrumTrack === trk.id;
    lbl.className = "hw-btn w-9 h-7 text-[9px] font-black shrink-0 " + (isSel ? "active-orange" : "");
    lbl.textContent = trk.label;
    lbl.addEventListener("pointerdown", () => {
      state.selectedDrumTrack = trk.id;
      ensureAudio();
      triggerDrumVoice(tIdx, 2, audio.ctx.currentTime);
      renderDrumVoiceControls();
      renderDrumMatrix();
    });
    row.appendChild(lbl);

    const stepsGrid = document.createElement("div");
    stepsGrid.className = "grid gap-[2px] flex-1";
    stepsGrid.style.gridTemplateColumns = "repeat(16, minmax(0, 1fr))";

    for (let s = 0; s < 16; s++) {
      const cap = document.createElement("button");
      cap.type = "button";
      const val = state.seq909[tIdx][s];
      cap.className = "drum-step-cap" + (val === 1 ? " on-norm" : (val === 2 ? " on-acc" : ""));
      cap.setAttribute("data-drum-cell", `${tIdx}-${s}`);

      let holdTimer = null;
      cap.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        erasingTrackIdx = null;
        holdTimer = setTimeout(() => {
          erasingTrackIdx = tIdx;
          state.seq909[tIdx][s] = 0;
          cap.className = "drum-step-cap";
        }, 240);
      });

      cap.addEventListener("pointerenter", () => {
        if (erasingTrackIdx === tIdx) {
          state.seq909[tIdx][s] = 0;
          cap.className = "drum-step-cap";
        }
      });

      cap.addEventListener("pointerup", () => {
        clearTimeout(holdTimer);
        if (erasingTrackIdx === null) {
          const next = (state.seq909[tIdx][s] + 1) % 3;
          state.seq909[tIdx][s] = next;
          cap.className = "drum-step-cap" + (next === 1 ? " on-norm" : (next === 2 ? " on-acc" : ""));
        }
        erasingTrackIdx = null;
      });

      stepsGrid.appendChild(cap);
    }

    row.appendChild(stepsGrid);
    mat.appendChild(row);
  });
}

export function renderLfoMatrix() {
  const list = byId("lfo-matrix-list");
  if (!list) return;
  list.innerHTML = "";

  KNOB_DEFS.forEach(def => {
    const k = state.knobs[def.id];
    const row = document.createElement("div");
    row.className = "flex items-center gap-1.5 bg-black/10 rounded-lg px-2 py-1.5";
    row.innerHTML = `
      <span class="text-[9px] font-black w-20 truncate shrink-0">${def.label}</span>
      <button type="button" class="hw-btn px-2 py-1 text-[8.5px] shrink-0 ${k.lfo ? "active-green" : ""}">${k.lfo ? "LFO ON" : "LFO OFF"}</button>
      <select class="h-6 bg-[#1e2129] text-sky-300 border border-slate-700 rounded px-1 text-[9px] font-bold shrink-0">
        ${WAVE_TYPES.map(w => `<option value="${w}" ${k.wave === w ? "selected" : ""}>${WAVE_LABELS[w]}</option>`).join("")}
      </select>
      <input type="range" min="10" max="100" value="${k.depth}" class="hw-slider flex-1 min-w-0" />
      <span class="font-mono-led text-[8.5px] font-bold w-7 text-right shrink-0">${k.depth}%</span>
    `;
    const btn = row.querySelector("button");
    const sel = row.querySelector("select");
    const rng = row.querySelector("input");
    const pct = row.querySelector("span.font-mono-led");

    btn.addEventListener("click", () => {
      k.lfo = !k.lfo;
      syncAllKnobControls();
      renderLfoMatrix();
    });
    sel.addEventListener("change", () => {
      k.wave = sel.value;
      syncAllKnobControls();
    });
    rng.addEventListener("input", () => {
      k.depth = parseInt(rng.value, 10);
      pct.textContent = `${k.depth}%`;
    });
    list.appendChild(row);
  });
}

export function updatePlayheadUI(stepIdx) {
  const beatLeds = byId("scope-beat-leds")?.children;
  if (beatLeds) {
    for (let i = 0; i < beatLeds.length; i++) {
      beatLeds[i].classList.toggle("active", i === stepIdx);
    }
  }
  document.querySelectorAll("[data-tb-step]").forEach(el => {
    el.classList.toggle("playhead", Number(el.getAttribute("data-tb-step")) === stepIdx);
  });
  document.querySelectorAll("[data-drum-cell]").forEach(el => {
    const s = Number(el.getAttribute("data-drum-cell").split("-")[1]);
    el.classList.toggle("playhead", s === stepIdx);
  });
}

export function syncPowerButtons() {
  const b3s = byId("btn-303-on-split");
  const b3b = byId("btn-303-on-bass");
  [b3s, b3b].forEach(b => {
    if (!b) return;
    b.textContent = state.fading303 ? "303 FADE" : (state.on303 ? "303 ON" : "303 OFF");
    b.className = "hw-btn px-1.5 py-0.5 text-[8.5px] whitespace-nowrap " + (state.fading303 ? "active-orange" : (state.on303 ? "active-green" : ""));
  });

  const b9s = byId("btn-909-on-split");
  const b9d = byId("btn-909-on-drums");
  const tag = state.drumEngine;
  [b9s, b9d].forEach(b => {
    if (!b) return;
    b.textContent = state.fading909 ? `${tag} FADE` : (state.on909 ? `${tag} ON` : `${tag} OFF`);
    b.className = "hw-btn px-1.5 py-0.5 text-[8.5px] whitespace-nowrap " + (state.fading909 ? "active-orange" : (state.on909 ? "active-green" : ""));
  });
}

export function syncDrumEngineLabels() {
  const is808 = state.drumEngine === "808";
  const badge = byId("header-drum-badge");
  const tabBtn = byId("tab-btn-drums");
  const stripLbl = byId("pat-strip-drum-lbl");
  const splitTitle = byId("split-drum-title");
  const deckTitle = byId("drums-deck-title");
  const engBtn = byId("btn-drum-engine");

  if (badge) badge.textContent = is808 ? "TR-808" : "TR-909";
  if (tabBtn) tabBtn.textContent = is808 ? "808 DRUM DECK" : "909 DRUM DECK";
  if (stripLbl) stripLbl.textContent = is808 ? "808" : "909";
  if (splitTitle) splitTitle.textContent = is808 ? "TR-808 RUSH & TONE" : "TR-909 RUSH & TONE";
  if (deckTitle) deckTitle.textContent = is808 ? "808 DRUM DECK" : "909 DRUM DECK";
  if (engBtn) {
    engBtn.textContent = is808 ? "ENGINE: TR-808" : "ENGINE: TR-909";
    engBtn.classList.toggle("active-orange", !is808);
    engBtn.classList.toggle("active-purple", is808);
  }
  syncPowerButtons();
  renderDrumVoiceControls();
}