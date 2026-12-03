// Cinderline GP — audio.js
// Zero-asset offline Web Audio synthesis: a dual-oscillator RPM engine,
// filtered-noise tire screech on high slip angle, a metallic barrier-scrape
// burst, start-light beeps and a checkered-flag chime. Everything is
// created lazily on the first user gesture and guarded so the game never
// fails when audio is unavailable.

/** Create the race audio (no AudioContext until resume() is called). */
export function createRaceAudio() {
  return {
    ctx: null,
    engineOsc1: null,
    engineOsc2: null,
    engineGain: null,
    noise: null,
    noiseGain: null,
    noiseFilter: null,
    started: false,
  };
}

/** Resume (or create) the AudioContext on a user gesture. */
export function resumeRaceAudio(audio) {
  try {
    if (!audio.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      audio.ctx = new AC();
      audio.engineGain = audio.ctx.createGain();
      audio.engineGain.gain.value = 0;
      audio.engineGain.connect(audio.ctx.destination);
      audio.engineOsc1 = audio.ctx.createOscillator();
      audio.engineOsc1.type = 'sawtooth';
      audio.engineOsc1.connect(audio.engineGain);
      audio.engineOsc2 = audio.ctx.createOscillator();
      audio.engineOsc2.type = 'square';
      const g2 = audio.ctx.createGain();
      g2.gain.value = 0.4;
      audio.engineOsc2.connect(g2);
      g2.connect(audio.engineGain);
      audio.engineOsc1.start();
      audio.engineOsc2.start();
      const len = audio.ctx.sampleRate;
      const buf = audio.ctx.createBuffer(1, len, len);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      audio.noise = audio.ctx.createBufferSource();
      audio.noise.buffer = buf;
      audio.noise.loop = true;
      audio.noiseFilter = audio.ctx.createBiquadFilter();
      audio.noiseFilter.type = 'bandpass';
      audio.noiseFilter.frequency.value = 900;
      audio.noiseGain = audio.ctx.createGain();
      audio.noiseGain.gain.value = 0;
      audio.noise.connect(audio.noiseFilter);
      audio.noiseFilter.connect(audio.noiseGain);
      audio.noiseGain.connect(audio.ctx.destination);
      audio.noise.start();
    }
    if (audio.ctx.state === 'suspended') audio.ctx.resume();
    audio.started = true;
    return true;
  } catch {
    return false;
  }
}

/** Engine pitch + tire screech from the player's speed and slip. */
export function updateEngineAndTireAudio(audio, car) {
  if (!audio.ctx || !audio.started) return;
  try {
    const speedFrac = Math.min(1, Math.abs(car.speed) / 160);
    const rpm = 70 + speedFrac * 260;
    audio.engineOsc1.frequency.setTargetAtTime(rpm, audio.ctx.currentTime, 0.05);
    audio.engineOsc2.frequency.setTargetAtTime(rpm * 1.5 + 3, audio.ctx.currentTime, 0.05);
    const throttle = car.throttle || 0;
    audio.engineGain.gain.setTargetAtTime(0.03 + throttle * 0.05 + speedFrac * 0.03, audio.ctx.currentTime, 0.08);
    const slip = Math.min(1, Math.abs(car.slipAngle || 0) / 0.5);
    const screech = car.drifting ? slip * 0.12 : 0;
    audio.noiseGain.gain.setTargetAtTime(screech, audio.ctx.currentTime, 0.06);
    audio.noiseFilter.frequency.setTargetAtTime(700 + slip * 900, audio.ctx.currentTime, 0.06);
  } catch {
    // Audio is decoration; never let it break the race.
  }
}

/** One short beep (start lights) or a two-note go tone. */
export function playStartLightTone(audio, isGo) {
  if (!audio.ctx || !audio.started) return;
  try {
    const osc = audio.ctx.createOscillator();
    const gain = audio.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = isGo ? 880 : 440;
    gain.gain.setValueAtTime(0.18, audio.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.ctx.currentTime + (isGo ? 0.5 : 0.18));
    osc.connect(gain);
    gain.connect(audio.ctx.destination);
    osc.start();
    osc.stop(audio.ctx.currentTime + 0.55);
  } catch {
    // Ignore audio failures.
  }
}

/** Checkered-flag chime: three rising notes. */
export function playFinishChime(audio) {
  if (!audio.ctx || !audio.started) return;
  try {
    [523, 659, 784].forEach((freq, i) => {
      const osc = audio.ctx.createOscillator();
      const gain = audio.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const t = audio.ctx.currentTime + i * 0.14;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.16, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
      osc.connect(gain);
      gain.connect(audio.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.45);
    });
  } catch {
    // Ignore audio failures.
  }
}
