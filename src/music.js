// Background melody at 20%, looping. Browsers only allow sound after the first click/tap,
// so it starts on the first interaction. The mute choice is remembered.
const LEVEL = 0.2;
let audio = null, started = false, muted = false;
const subs = new Set();

export function bootMusic() {
  if (audio || typeof window === "undefined") return;
  muted = localStorage.getItem("fb_muted") === "1";
  audio = new Audio("/audio/bets.mp3");
  audio.loop = true; audio.preload = "auto"; audio.volume = LEVEL; audio.muted = muted;
  const start = () => { if (started) return; started = true; audio.play().catch(() => { started = false; }); };
  ["pointerdown", "keydown", "touchstart"].forEach(ev => window.addEventListener(ev, start, { capture: true, passive: true }));
  audio.play().then(() => { started = true; }).catch(() => {});
}
export const isMuted = () => { bootMusic(); return muted; };
export function setMuted(m) {
  bootMusic(); muted = m; audio.muted = m; localStorage.setItem("fb_muted", m ? "1" : "0");
  if (!m && audio.paused) audio.play().catch(() => {});
  subs.forEach(f => f(m));
}
export const onMute = f => { subs.add(f); return () => subs.delete(f); };
