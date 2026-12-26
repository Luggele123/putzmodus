'use strict';

const HOLD_MS = 5000;      // so lange muss der Finger liegen
const SHOW_AFTER_MS = 1000; // vorher kein Kreis
const MAX_MOVE_PX = 15;
const BURST_MS = 450;
const DONE_MS = 2500;       // so lange bleibt die Meldung nach dem Entsperren

const root = document.documentElement;
const home = document.getElementById('home');
const lock = document.getElementById('lock');
const dot = document.getElementById('dot');
const count = document.getElementById('count');
const done = document.getElementById('done');
const start = document.getElementById('start');
const themeColor = document.querySelector('meta[name="theme-color"]');

let locked = false;
let unlocking = false;
let press = null; // { id, x, y, since }
let frame = 0;
let doneTimer = 0;
let wakeLock = null;

async function keepAwake() {
  if (!locked || wakeLock || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
  try {
    const sentinel = await navigator.wakeLock.request('screen');
    if (!locked || wakeLock) { sentinel.release(); return; }
    wakeLock = sentinel;
    sentinel.addEventListener('release', () => {
      if (wakeLock === sentinel) wakeLock = null;
    });
  } catch {
    // z. B. Stromsparmodus: beim nächsten Antippen erneut versuchen
  }
}

function lockScreen() {
  locked = true;
  unlocking = false;
  root.classList.add('locked');
  themeColor.content = '#000000';
  clearTimeout(doneTimer);
  home.hidden = true;
  lock.hidden = false;
  keepAwake();
}

function unlockScreen() {
  locked = false;
  unlocking = false;
  root.classList.remove('locked');
  themeColor.content = '#f4f4f2';
  lock.hidden = true;
  dot.hidden = true;
  count.hidden = true;
  dot.style.transition = '';
  home.hidden = false;
  done.hidden = false;
  start.hidden = true;
  doneTimer = setTimeout(() => {
    done.hidden = true;
    start.hidden = false;
  }, DONE_MS);
  if (wakeLock) wakeLock.release();
  wakeLock = null;
}

function reset() {
  cancelAnimationFrame(frame);
  press = null;
  dot.hidden = true;
  count.hidden = true;
}

function startPress(touch) {
  reset();
  press = { id: touch.identifier, x: touch.clientX, y: touch.clientY, since: performance.now() };
  frame = requestAnimationFrame(tick);
}

// Doppelschlag wie ein Puls, einmal pro Sekunde
function heartbeat(ms) {
  const t = ms % 1000;
  const beat = (start) => (t >= start && t < start + 180 ? Math.sin(((t - start) / 180) * Math.PI) : 0);
  return beat(0) + 0.6 * beat(220);
}

function tick() {
  if (!press) return;
  const held = performance.now() - press.since;
  if (held >= HOLD_MS) { burst(); return; }

  if (held >= SHOW_AFTER_MS) {
    const progress = (held - SHOW_AFTER_MS) / (HOLD_MS - SHOW_AFTER_MS);
    const pulse = 1 + 0.18 * heartbeat(held);
    dot.style.left = press.x + 'px';
    dot.style.top = press.y + 'px';
    dot.style.transform = `scale(${(0.6 + 1.2 * progress) * pulse})`;
    dot.style.opacity = 0.25 + 0.75 * progress;
    dot.hidden = false;

    count.textContent = Math.ceil((HOLD_MS - held) / 1000);
    count.style.left = press.x + 'px';
    // nahe am oberen Rand unter dem Finger anzeigen
    count.style.top = (press.y > 220 ? press.y - 150 : press.y + 150) + 'px';
    count.style.transform = `scale(${pulse})`;
    count.hidden = false;
  }
  frame = requestAnimationFrame(tick);
}

function burst() {
  const { x, y } = press;
  press = null;
  unlocking = true;
  count.hidden = true;
  // Radius bis zur entferntesten Ecke, bezogen auf den 50-px-Grundradius
  const far = Math.hypot(Math.max(x, lock.clientWidth - x), Math.max(y, lock.clientHeight - y));
  dot.style.transition = `transform ${BURST_MS}ms ease-in, opacity ${BURST_MS}ms`;
  dot.style.transform = `scale(${far / 50 + 0.2})`;
  dot.style.opacity = 1;
  setTimeout(unlockScreen, BURST_MS);
}

// Jede Änderung an der Zahl der Finger beginnt von vorn.
function onFingersChanged(event) {
  event.preventDefault();
  if (unlocking) return;
  if (event.touches.length === 1) startPress(event.touches[0]);
  else reset();
}

function onMove(event) {
  event.preventDefault();
  if (unlocking || !press || event.touches.length !== 1) return;
  const touch = event.touches[0];
  if (Math.hypot(touch.clientX - press.x, touch.clientY - press.y) > MAX_MOVE_PX) startPress(touch);
}

const active = { passive: false };
lock.addEventListener('touchstart', onFingersChanged, active);
lock.addEventListener('touchend', (event) => { onFingersChanged(event); keepAwake(); }, active);
lock.addEventListener('touchcancel', (event) => { event.preventDefault(); if (!unlocking) reset(); }, active);
lock.addEventListener('touchmove', onMove, active);

// Scrollen, Zoomen, Kontextmenü und Textauswahl überall unterbinden
for (const type of ['touchmove', 'gesturestart', 'gesturechange', 'gestureend', 'dblclick', 'contextmenu', 'selectstart', 'dragstart', 'wheel']) {
  document.addEventListener(type, (event) => event.preventDefault(), active);
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') keepAwake();
  else if (!unlocking) reset();
});

start.addEventListener('click', lockScreen);

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
