import { DRUM_TRACKS } from "./constants.js";
import { state, byId } from "./state.js";
import { audio, ensureAudio, updateAllDspParams } from "./audio-engine.js";
import { trigger303Step, triggerDrumVoice } from "./synths.js";

let updateKnobVisualHook = () => {};

export function registerMidiHooks(hooks) {
  if (hooks.updateKnobVisual) updateKnobVisualHook = hooks.updateKnobVisual;
}

// Connects USB-C / Bluetooth MIDI controllers with native Akai MPK Mini Mk3 CC 70-77 mapping.
export function initWebMidi() {
  if (!navigator.requestMIDIAccess) return;
  navigator.requestMIDIAccess().then(access => {
    const badge = byId("midi-status-badge");
    const bindInputs = () => {
      let connectedName = null;
      access.inputs.forEach(input => {
        if (!connectedName) connectedName = input.name || "MIDI DEVICE";
        input.onmidimessage = (msg) => {
          const [status, d1, d2] = msg.data;
          const cmd = status & 0xf0;
          if (cmd === 0xb0) {
            if (state.midiLearnActive) {
              state.midiCcMap[d1] = state.lastTouchedKnobId;
              state.midiLearnActive = false;
              const learnBtn = byId("btn-midi-learn");
              if (learnBtn) {
                learnBtn.textContent = "MIDI LEARN: OFF";
                learnBtn.classList.remove("active-red");
              }
              const hint = byId("midi-learn-hint");
              if (hint) hint.textContent = `Mapped CC ${d1} → ${state.lastTouchedKnobId.toUpperCase()}`;
            }
            const targetId = state.midiCcMap[d1];
            if (targetId && state.knobs[targetId]) {
              const val = Math.round((d2 / 127) * 100);
              state.knobs[targetId].value = val;
              state.knobs[targetId].effective = val;
              updateKnobVisualHook(targetId, val);
              updateAllDspParams();
            }
          } else if (cmd === 0x90 && d2 > 0) {
            ensureAudio();
            if (d1 >= 36 && d1 <= 43) {
              const trk = (d1 - 36) % DRUM_TRACKS.length;
              triggerDrumVoice(trk, d2 > 100 ? 2 : 1, audio.ctx.currentTime);
            } else {
              trigger303Step({ note: d1, accent: d2 > 105, slide: false, tie: false }, audio.ctx.currentTime, 0.22, 0);
            }
          }
        };
      });
      if (badge) {
        badge.textContent = connectedName ? (connectedName.toUpperCase().includes("MPK") ? "MIDI: MPK MINI 3" : "MIDI: READY") : "MIDI: IDLE";
        badge.classList.toggle("text-emerald-300", !!connectedName);
      }
    };
    bindInputs();
    access.onstatechange = bindInputs;
  }).catch(() => {});
}