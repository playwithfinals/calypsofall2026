// A real synthesized chime, built directly on the native Web Audio
// API -- not a licensed sound file (sidesteps any licensing question
// entirely), and deliberately not a full music-production library
// either. This whole module is one oscillator, one gain envelope,
// and one convolver for reverb -- everything a pulling in a full
// framework (sequencers, transport, effects racks) would give for
// something this simple is weight this project doesn't need. The
// browser already ships everything required, at zero bundle cost.
//
// The pitch isn't arbitrary: it's mapped straight from the float's
// actual surface temperature onto a major pentatonic scale, so
// colder floats genuinely sound lower and warmer floats genuinely
// sound higher -- the same real-data-drives-the-experience idea as
// the temperature color gradient, just heard instead of seen. Reverb
// is there on purpose too: sound traveling through water has a real,
// distinct character, and it's a small, honest way to make this feel
// like an ocean instrument instead of a generic UI beep.

const STORAGE_KEY = 'oa-sound-enabled-v1';

// A major pentatonic scale, two octaves, as real note frequencies
// (Hz) -- no interval in this set is dissonant, so however the
// temperature maps onto it, the result always sounds intentional
// rather than random.
const PENTATONIC_HZ = [
  261.63, 293.66, 329.63, 392.0, 440.0, // C4 D4 E4 G4 A4
  523.25, 587.33, 659.25, 783.99, 880.0, // C5 D5 E5 G5 A5
];

function tempToFrequency(tempC) {
  const t = Math.max(0, Math.min(1, (tempC - 5) / 25)); // same 5-30°C range as the temperature color gradient
  const index = Math.round(t * (PENTATONIC_HZ.length - 1));
  return PENTATONIC_HZ[index];
}

let ctx = null;
let reverbNode = null;
let dryGain = null;
let wetGain = null;
let enabled = false;

function readEnabledPreference() {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeEnabledPreference(value) {
  try {
    localStorage.setItem(STORAGE_KEY, value ? '1' : '0');
  } catch {
    // storage disabled — the toggle still works for this session
  }
}

// Builds a short, synthesized decaying-noise impulse response for
// the ConvolverNode -- a well-established lightweight technique for
// a simple reverb, no external audio file needed.
function buildReverbImpulse(context, seconds = 1.8, decay = 3) {
  const length = Math.floor(context.sampleRate * seconds);
  const impulse = context.createBuffer(2, length, context.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
    }
  }
  return impulse;
}

// Web Audio requires a real user gesture before it can play anything
// at all -- this builds the actual audio graph the first time that
// gesture happens, not before, so there's never a console warning
// about a blocked AudioContext.
function ensureStarted() {
  if (ctx) return;
  ctx = new (window.AudioContext || window.webkitAudioContext)();

  reverbNode = ctx.createConvolver();
  reverbNode.buffer = buildReverbImpulse(ctx);

  dryGain = ctx.createGain();
  dryGain.gain.value = 0.7;
  wetGain = ctx.createGain();
  wetGain.gain.value = 0.35; // the reverb's "wet" mix — present but subtle, not a cavern

  dryGain.connect(ctx.destination);
  reverbNode.connect(wetGain);
  wetGain.connect(ctx.destination);
}

function playTone(freqHz, durationSeconds = 0.9) {
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.value = freqHz;

  const envelope = ctx.createGain();
  envelope.gain.setValueAtTime(0, now);
  envelope.gain.linearRampToValueAtTime(0.5, now + 0.01); // fast, soft attack
  envelope.gain.exponentialRampToValueAtTime(0.001, now + durationSeconds); // gentle decay/release

  osc.connect(envelope);
  envelope.connect(dryGain);
  envelope.connect(reverbNode);

  osc.start(now);
  osc.stop(now + durationSeconds + 0.05);
}

export function playSelectionChime(tempC) {
  if (!enabled) return;
  ensureStarted();
  playTone(tempToFrequency(tempC));
}

export function wireSoundToggle() {
  enabled = readEnabledPreference();

  const btn = document.getElementById('oa-sound-toggle');
  if (!btn) return;

  const render = () => {
    btn.textContent = enabled ? '\u266a sound on' : '\u266a sound off';
    btn.setAttribute('aria-pressed', String(enabled));
  };
  render();

  btn.addEventListener('click', () => {
    enabled = !enabled;
    writeEnabledPreference(enabled);
    render();
    if (enabled) {
      // A quiet confirmation chime right when you turn it on, so
      // turning the toggle on is itself the first thing you hear —
      // immediate proof it worked, not a silent state change.
      ensureStarted();
      playTone(659.25, 0.35); // a short E5, brief
    }
  });
}
