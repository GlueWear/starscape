// Phones. An app there takes the whole screen, over a strip at the bottom. A swipe
// up from that strip, or from the row at the bottom of the home screen, shows
// every open app side by side: swipe one up to close it, tap one to go back to
// it, or tap anywhere else for the home screen.
//
// And a finger has to rest a moment on an icon to pick it up. Otherwise a swipe
// that starts on one would carry it off instead of turning the page. Moving up or
// down a card instead scrolls what's in it.

const SLOP = 10; // how far a finger can wander and still be resting, or tapping
const REST = 450; // how long it rests to pick something up

let resting = false; // while something picked up follows the finger, nothing scrolls
let restedAt = 0;
document.addEventListener('touchmove', (e) => resting && e.cancelable && e.preventDefault(), { passive: false });
// Some browsers take a long press for a right-click as well: not after one of ours.
addEventListener('contextmenu', (e) => {
  if (Date.now() - restedAt > 1500) return;
  e.preventDefault();
  e.stopImmediatePropagation();
}, true);

const listen = (types, hear, on) => {
  for (const type of types) window[on ? 'addEventListener' : 'removeEventListener'](type, hear, true);
};

// When the finger that started is still there after a moment, held(at) runs, with
// a start for carrying it from there. A tap, or a swipe, and it never does.
export function hold(start, held) {
  let at = start;
  const early = (e) => {
    if (e.pointerId !== start.pointerId) return;
    at = e;
    if (e.type === 'pointermove' && Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) < SLOP) return;
    clearTimeout(timer);
    listen(['pointermove', 'pointerup', 'pointercancel'], early, false);
  };
  const timer = setTimeout(() => {
    listen(['pointermove', 'pointerup', 'pointercancel'], early, false);
    resting = true;
    restedAt = Date.now();
    const done = (e) => {
      if (e.pointerId !== start.pointerId) return;
      resting = false;
      restedAt = Date.now();
      listen(['pointerup', 'pointercancel'], done, false);
      // letting go after a rest isn't a tap
      const swallow = (click) => click.stopPropagation();
      addEventListener('click', swallow, true);
      setTimeout(() => removeEventListener('click', swallow, true), 200);
    };
    listen(['pointerup', 'pointercancel'], done, true);
    navigator.vibrate?.(10);
    held({ pointerId: start.pointerId, clientX: at.clientX, clientY: at.clientY, button: 0 });
  }, REST);
  listen(['pointermove', 'pointerup', 'pointercancel'], early, true);
}

// then() once the finger that started has gone far enough up
export function swipeUp(start, then, far = 36) {
  const move = (e) => {
    if (e.pointerId !== start.pointerId) return;
    const dx = e.clientX - start.clientX;
    const dy = e.clientY - start.clientY;
    if (-dy < far || -dy < Math.abs(dx)) return;
    stop();
    then();
  };
  const stop = (e) => {
    if (e && e.pointerId !== start.pointerId) return;
    listen(['pointermove'], move, false);
    listen(['pointerup', 'pointercancel'], stop, false);
  };
  listen(['pointermove'], move, true);
  listen(['pointerup', 'pointercancel'], stop, true);
}

// A finger moving up or down: scroll(dy) for each step it moves, then a glide once
// it lets go, for as long as scroll says something moved. Sideways is for what's
// underneath: the page turning.
export function slide(start, scroll) {
  let going = false;
  let last = start.clientY;
  let then = start.timeStamp;
  let speed = 0; // pixels a millisecond
  const move = (e) => {
    if (e.pointerId !== start.pointerId) return;
    if (resting) return stop(); // picked up instead
    if (!going) {
      const dx = e.clientX - start.clientX;
      const dy = e.clientY - start.clientY;
      if (Math.hypot(dx, dy) < SLOP) return;
      if (Math.abs(dy) <= Math.abs(dx)) return stop();
      going = true;
    }
    const step = last - e.clientY;
    speed = 0.8 * (step / Math.max(1, e.timeStamp - then)) + 0.2 * speed;
    last = e.clientY;
    then = e.timeStamp;
    if (step) scroll(step);
  };
  const stop = (e) => {
    if (e && e.pointerId !== start.pointerId) return;
    listen(['pointermove'], move, false);
    listen(['pointerup', 'pointercancel'], stop, false);
    if (!going) return;
    // a slide isn't a tap
    const swallow = (click) => click.stopPropagation();
    addEventListener('click', swallow, true);
    setTimeout(() => removeEventListener('click', swallow, true), 200);
    if (e?.type === 'pointerup' && e.timeStamp - then < 100) glide(speed, scroll);
  };
  listen(['pointermove'], move, true);
  listen(['pointerup', 'pointercancel'], stop, true);
}

// on after the finger has gone, slowing down, until the next touch
function glide(speed, scroll) {
  let at = performance.now();
  let frame;
  const end = () => {
    cancelAnimationFrame(frame);
    removeEventListener('pointerdown', end, true);
  };
  const step = (now) => {
    const ms = now - at;
    at = now;
    speed *= 0.997 ** ms;
    if (Math.abs(speed) < 0.02 || !scroll(speed * ms)) return end();
    frame = requestAnimationFrame(step);
  };
  addEventListener('pointerdown', end, true);
  frame = requestAnimationFrame(step);
}

// --- open apps, side by side --------------------------------------------------
// Each app's own window, made small, so what you see is the app as it is now. The
// row scrolls by itself; the windows follow it.

export class Switcher {
  #windows;
  #face;
  #opened;
  #el = document.createElement('div');
  #cards = document.createElement('div');
  #slots = new Map(); // window -> its place in the row
  #frame = 0;
  #easing = 0;

  // face(id): an app's icon, or null. opened(): when it shows, to shut what's open
  constructor(windows, { face, opened }) {
    this.#windows = windows;
    this.#face = face;
    this.#opened = opened;
    const handle = document.createElement('button');
    handle.id = 'handle';
    handle.setAttribute('aria-label', 'Open apps');
    handle.append(document.createElement('i'));
    handle.onclick = () => this.open();
    handle.onpointerdown = (e) => swipeUp(e, () => this.open(), 16);
    this.#el.id = 'switcher';
    this.#el.hidden = true;
    this.#el.setAttribute('role', 'dialog');
    this.#el.setAttribute('aria-label', 'Open apps');
    this.#cards.className = 'cards';
    this.#el.append(this.#cards);
    this.#cards.addEventListener('scroll', () => this.#follow(), { passive: true });
    this.#cards.addEventListener('click', (e) => e.target.closest('.card') || this.close());
    addEventListener('resize', () => this.#el.hidden || this.#follow());
    addEventListener('keydown', (e) => e.key === 'Escape' && this.close());
    document.body.append(handle, this.#el);
  }

  get shown() {
    return !this.#el.hidden;
  }

  open() {
    if (this.shown) return;
    const wins = [...this.#windows.list].sort((a, b) => b.last - a.last);
    if (!wins.length) return;
    this.#opened?.();
    this.#slots = new Map(wins.map((win) => [win, this.#slot(win)]));
    const spacer = () => Object.assign(document.createElement('i'), { className: 'spacer' });
    this.#cards.replaceChildren(spacer(), ...this.#slots.values(), spacer());
    document.body.classList.add('switching');
    this.#el.hidden = false;
    for (const win of wins) win.el.hidden = false; // those put away too
    this.#size();
    this.#cards.scrollLeft = 0;
    this.#ease();
    this.#follow(true);
  }

  // back to that app, or with none, home
  close(win = null) {
    if (!this.shown) return;
    this.#ease();
    document.body.classList.remove('switching');
    this.#el.hidden = true;
    for (const one of this.#slots.keys()) {
      one.el.style.removeProperty('--card');
      one.el.style.opacity = '';
    }
    this.#slots.clear();
    this.#cards.replaceChildren();
    if (win && this.#windows.list.includes(win)) this.#windows.focus(win);
    else this.#windows.minimiseAll();
    for (const one of this.#windows.list) one.el.hidden = one.min; // those put away, away again
  }

  #slot(win) {
    const slot = document.createElement('div');
    slot.className = 'slot';
    slot.lift = 0;
    const header = document.createElement('header');
    const face = this.#face(win.id);
    if (face) header.append(face);
    header.append(Object.assign(document.createElement('b'), { textContent: win.title }));
    const card = document.createElement('div');
    card.className = 'card';
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', win.title);
    card.onclick = () => this.close(win);
    card.onpointerdown = (e) => this.#flick(win, slot, e);
    slot.append(header, card);
    return slot;
  }

  // as big as fits, keeping the window's shape
  #size() {
    const el = this.#windows.list[0]?.el;
    if (!el) return;
    const scale = Math.min(0.7, (innerHeight * 0.66) / el.offsetHeight);
    const width = Math.round(el.offsetWidth * scale);
    this.#cards.style.setProperty('--cw', `${width}px`);
    this.#cards.style.setProperty('--ch', `${Math.round(el.offsetHeight * scale)}px`);
    this.#cards.style.setProperty('--side', `${Math.max(0, (innerWidth - width) / 2 - 16)}px`);
  }

  // each window where its card is
  #follow(now = false) {
    cancelAnimationFrame(this.#frame);
    const place = () => {
      for (const [win, slot] of this.#slots) {
        const card = slot.lastChild.getBoundingClientRect();
        const { offsetLeft: x, offsetTop: y, offsetWidth: w } = win.el;
        win.el.style.setProperty('--card', `translate(${card.left - x}px, ${card.top - y + slot.lift}px) scale(${card.width / w})`);
        win.el.style.opacity = slot.lift ? String(Math.max(0.15, 1 + slot.lift / (innerHeight * 0.6))) : '';
      }
    };
    if (now) place();
    else this.#frame = requestAnimationFrame(place);
  }

  // for a moment, the windows glide to where they go
  #ease() {
    const layer = this.#windows.layer;
    layer.classList.add('easing');
    clearTimeout(this.#easing);
    this.#easing = setTimeout(() => layer.classList.remove('easing'), 300);
  }

  // up and away closes it; a sideways swipe is the row's
  #flick(win, slot, start) {
    let moved = false;
    let speed = 0;
    let last = { y: start.clientY, t: performance.now() };
    const move = (e) => {
      if (e.pointerId !== start.pointerId) return;
      const dy = e.clientY - start.clientY;
      if (!moved && Math.abs(dy) < SLOP) return;
      moved = true;
      const t = performance.now();
      speed = (e.clientY - last.y) / Math.max(1, t - last.t);
      last = { y: e.clientY, t };
      slot.lift = Math.min(0, dy);
      this.#follow();
    };
    const end = (e) => {
      if (e.pointerId !== start.pointerId) return;
      listen(['pointermove'], move, false);
      listen(['pointerup', 'pointercancel'], end, false);
      if (!moved) return; // a tap: the click has it
      const swallow = (click) => click.stopPropagation();
      addEventListener('click', swallow, true);
      setTimeout(() => removeEventListener('click', swallow, true), 200);
      const gone = e.type === 'pointerup' && (slot.lift < -slot.lastChild.offsetHeight / 3 || speed < -0.6);
      if (gone) return this.#dismiss(win, slot);
      slot.lift = 0;
      this.#ease();
      this.#follow();
    };
    listen(['pointermove'], move, true);
    listen(['pointerup', 'pointercancel'], end, true);
  }

  #dismiss(win, slot) {
    slot.lift = -innerHeight;
    this.#ease();
    this.#follow();
    setTimeout(() => {
      this.#slots.delete(win);
      slot.remove();
      win.el.style.removeProperty('--card');
      win.el.style.opacity = '';
      this.#windows.close(win);
      if (!this.#slots.size) return this.close();
      this.#ease();
      this.#follow();
    }, 260);
  }
}
