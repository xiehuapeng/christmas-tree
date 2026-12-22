// Snow for Two. Nothing is downloaded or started until the listener opts in.
const track = new URL('./winter.mp3', import.meta.url);
let ctx, bus, source, pending, pauseTimer;
let enabled = false, away = false, revision = 0, lastCue = -1;
const voices = new Set();
const visible = () => !away && !document.hidden;

async function loadTrack(context) {
  const cancel = new AbortController();
  const timer = setTimeout(() => cancel.abort(), 15000);
  try {
    const response = await fetch(track, { signal: cancel.signal });
    if (!response.ok) throw new Error('Music unavailable');
    const file = await response.arrayBuffer();
    // Support browsers exposing only callback-style decodeAudioData.
    const buffer = await new Promise((ok, fail) => context.decodeAudioData(file, ok, fail));
    if (context !== ctx || context.state === 'closed') return;
    const node = context.createBufferSource();
    node.buffer = buffer;
    node.loop = true;
    // Some mobile decoders keep MP3 priming samples. Keep one 40 s phrase.
    const extra = Math.max(0, buffer.duration - 40);
    node.loopStart = Math.min(extra, 1105 / 48000);
    node.loopEnd = Math.min(buffer.duration, node.loopStart + 40);
    node.connect(bus);
    node.start(0, node.loopStart);
    source = node;
  } finally {
    clearTimeout(timer);
  }
}

function pause() {
  if (!ctx || ctx.state === 'closed') return;
  for (const osc of voices) osc.stop();
  voices.clear();
  lastCue = -1;
  clearTimeout(pauseTimer);
  const now = ctx.currentTime;
  bus.gain.cancelScheduledValues(now);
  if (visible() && ctx.state === 'running') {
    // A short manual fade prevents an audible click. A backgrounded tab can
    // freeze timers, so suspend immediately for pagehide and hidden tabs.
    bus.gain.setValueAtTime(bus.gain.value, now);
    bus.gain.linearRampToValueAtTime(0, now + .012);
    pauseTimer = setTimeout(() => ctx.suspend().catch(() => {}), 18);
  } else {
    bus.gain.setValueAtTime(0, now);
    ctx.suspend().catch(() => {});
  }
}

function resume() {
  if (!ctx || !enabled || !visible()) return;
  clearTimeout(pauseTimer);
  // Call resume() synchronously inside the original tap, before any fetch.
  const result = ctx.resume();
  const now = ctx.currentTime;
  bus.gain.cancelScheduledValues(now);
  bus.gain.setValueAtTime(bus.gain.value, now);
  bus.gain.linearRampToValueAtTime(1, now + .08);
  return result;
}

export async function setMusic(on) {
  const id = ++revision;
  enabled = !!on;
  if (!enabled) {
    pause();
    return false;
  }
  try {
    if (!ctx || ctx.state === 'closed') {
      const Audio = window.AudioContext || window.webkitAudioContext;
      ctx = new Audio();
      bus = ctx.createGain();
      bus.gain.value = 0;
      bus.connect(ctx.destination);
      source = pending = null;
    }
    const unlocked = resume();
    if (!source && !pending) {
      const current = ctx;
      pending = loadTrack(current).finally(() => {
        if (current === ctx) pending = null;
      });
    }
    // Mobile autoplay policies can leave resume() unsettled indefinitely.
    let timeout;
    const blocked = new Promise((_, fail) => {
      timeout = setTimeout(() => fail(new Error('Audio blocked')), 5000);
    });
    const ready = Promise.race([unlocked, blocked]).finally(() => clearTimeout(timeout));
    await Promise.all([ready, pending]);
    return enabled && !!source;
  } catch {
    if (id === revision) {
      enabled = false;
      pause();
    }
    return false;
  }
}

const cues = {
  SCATTER: [[0, 698, .049], [.054, 831, .043], [.11, 1109, .038], [.175, 1397, .027]],
  FOCUS: [[0, 831, .054], [.070, 1109, .041]],
  TREE: [[0, 1109, .039], [.056, 831, .041], [.113, 554, .055]]
};

export function chime(mode) {
  if (!enabled || !source || !visible() || ctx.state !== 'running') return;
  const notes = cues[mode], now = ctx.currentTime;
  if (!Array.isArray(notes) || now - lastCue < .16) return;
  lastCue = now;
  for (const [delay, hz, volume] of notes) {
    const osc = ctx.createOscillator(), env = ctx.createGain();
    const t = now + delay;
    const decay = mode === 'FOCUS' ? .18 : .31;
    osc.frequency.value = hz;
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(volume, t + .006);
    env.gain.exponentialRampToValueAtTime(.00001, t + decay);
    osc.connect(env).connect(bus);
    voices.add(osc);
    osc.onended = () => { voices.delete(osc); osc.disconnect(); env.disconnect(); };
    osc.start(t);
    osc.stop(t + decay + .005);
  }
}

function syncVisibility() {
  if (!enabled || !visible()) pause();
  else resume()?.catch(() => {});
}
document.addEventListener('visibilitychange', syncVisibility);
window.addEventListener('pagehide', () => { away = true; syncVisibility(); });
window.addEventListener('pageshow', () => { away = false; syncVisibility(); });
// A mobile browser may require another tap after returning from background.
function retry() {
  if (enabled && visible() && ctx && ctx.state !== 'running') resume()?.catch(() => {});
}
document.addEventListener('pointerdown', retry, { passive: true });
document.addEventListener('keydown', retry);
