// Small pieces every part of the page uses.

export const $ = (id) => document.getElementById(id);

export const make = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

// Something hidden at an edge of the screen over an app at full size, like its title
// bar. It shows while the pointer rests on the edge (edge, a thin strip there), or
// once it goes past it, out of the page, as a quick flick to the top of the screen
// does. It stays while the pointer is on it (shown), and goes once the pointer is
// back in the page away from it. A finger, which can't hover, gets it a few seconds.
// set(on) shows or hides it. Gives peek(ms), to show it at least that long; out(),
// for when the pointer left the page from the app under it; and away(), for when
// it's back in that app, which ends out's while but not peek's.
export function atEdge(edge, shown, set) {
  let timer;
  let until = 0;
  let gone = false; // shown because the pointer left the page
  const later = (on, wait) => {
    clearTimeout(timer);
    timer = setTimeout(() => set(on || shown.matches(':hover')), Math.max(wait, on ? 0 : until - Date.now()));
  };
  const peek = (time) => {
    until = Date.now() + time;
    gone = false;
    clearTimeout(timer);
    set(true);
    later(false, 0);
  };
  const out = () => {
    peek(3000);
    gone = true;
  };
  const away = () => {
    if (!gone) return;
    gone = false;
    until = 0;
    later(false, 200);
  };
  const mouse = (e) => e.pointerType === 'mouse';
  // with nothing to go to (relatedTarget), the pointer has left the page
  const back = () => {
    until = 0;
    gone = false;
  };
  edge.addEventListener('pointerenter', (e) => {
    if (!mouse(e)) return peek(4000);
    back();
    later(true, 60);
  });
  edge.addEventListener('pointerleave', (e) => mouse(e) && (e.relatedTarget ? later(false, 0) : out()));
  shown.addEventListener('pointerenter', (e) => {
    if (!mouse(e)) return;
    back();
    clearTimeout(timer);
    set(true);
  });
  shown.addEventListener('pointerleave', (e) => mouse(e) && (e.relatedTarget ? later(false, 350) : out()));
  return { peek, out, away };
}

export function inkOn(color) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 150 ? '#1c2529' : '#fff';
}

// --- icons -----------------------------------------------------------------
// An app's icon can be live. If its docket's image is an address on the ship,
// the app draws it each time it's asked, and can draw something new: %verse
// puts the day's verse on its icon. We ask again every few minutes, when you come
// back to the tab, and when the app notifies you.

const OFTEN = 5 * 60 * 1000;
const live = new Map(); // address -> { src, bytes, asked }
export const isLive = (image) => /^\/(?!\/)/.test(image ?? '');

async function fetchIcon(image) {
  const now = live.get(image) ?? { src: image, bytes: null };
  live.set(image, { ...now, asked: Date.now() });
  const res = await fetch(image, { cache: 'no-cache' });
  const type = res.headers.get('content-type') ?? '';
  if (!res.ok || !type.startsWith('image/')) return;
  const bytes = new Uint8Array(await res.arrayBuffer());
  const zone = inZone(res.headers.get('x-starscape-time-zone'));
  const same = now.bytes?.length === bytes.length && now.bytes.every((byte, i) => byte === bytes[i]);
  if (same && zone === (timed.get(image)?.zone ?? null)) return;
  live.set(image, { ...live.get(image), bytes });
  const text = type.startsWith('image/svg+xml') ? new TextDecoder().decode(bytes) : '';
  if (text.includes('--local-minutes')) {
    timed.set(image, { text, zone, minutes: null });
    stamp(image);
    tick();
    return;
  }
  timed.delete(image);
  show(image, URL.createObjectURL(new Blob([bytes], { type })));
}

// every copy of an icon, in the bar, the list, the desktop and title bars, at once
function show(image, src) {
  const was = live.get(image)?.src;
  live.set(image, { ...live.get(image), src });
  for (const img of document.querySelectorAll('img[data-live]')) if (img.dataset.live === image) img.src = src;
  if (was?.startsWith('blob:') && was !== src) URL.revokeObjectURL(was);
}

// --- icons that tell the time --------------------------------------------------
// An SVG icon that uses the CSS variable --local-minutes is given the minutes since
// midnight, 0 to 1439, and given them again each minute, here in the browser, so a
// clock's hands are right at every size without asking the ship. It's your time,
// unless the icon came with an X-Starscape-Time-Zone header naming another, like
// Asia/Tokyo.

const timed = new Map(); // address -> { text, zone, minutes }

function inZone(name) {
  if (!name?.trim()) return null;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: name.trim() });
    return name.trim();
  } catch {
    return null; // not a zone we know of: your own time, then
  }
}

function minutesIn(zone) {
  const now = new Date();
  if (!zone) return now.getHours() * 60 + now.getMinutes();
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', hour: 'numeric', minute: 'numeric' }).formatToParts(now);
  const part = (type) => Number(parts.find((one) => one.type === type)?.value ?? 0);
  return (part('hour') % 24) * 60 + part('minute');
}

// the icon as it is this minute
function stamp(image) {
  const clock = timed.get(image);
  const minutes = minutesIn(clock.zone);
  if (minutes === clock.minutes) return;
  const drawing = new DOMParser().parseFromString(clock.text, 'image/svg+xml');
  if (drawing.documentElement.localName !== 'svg' || drawing.querySelector('parsererror')) return;
  const style = drawing.createElementNS('http://www.w3.org/2000/svg', 'style');
  style.textContent = `:root { --local-minutes: ${minutes} !important; }`;
  drawing.documentElement.append(style);
  clock.minutes = minutes;
  show(image, URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(drawing)], { type: 'image/svg+xml' })));
}

// on the minute, and straight away when you come back to the tab or the computer wakes
let ticking = null;
function tick() {
  clearTimeout(ticking);
  ticking = null;
  if (!timed.size) return;
  for (const image of timed.keys()) stamp(image);
  ticking = setTimeout(tick, 60000 - (Date.now() % 60000) + 25);
}
document.addEventListener('visibilitychange', () => document.hidden || tick());
addEventListener('pageshow', tick);
addEventListener('focus', tick);

// age: how long ago is too long ago to have asked
export function freshenIcons(apps, age = OFTEN - 1000) {
  if (document.hidden) return;
  for (const image of new Set(apps.filter((app) => app.state === 'ready').map((app) => app.image).filter(isLive))) {
    if (Date.now() - (live.get(image)?.asked ?? 0) > age) fetchIcon(image).catch(() => {});
  }
}
export const keepIconsFresh = (apps) => {
  setInterval(() => freshenIcons(apps()), OFTEN);
  document.addEventListener('visibilitychange', () => freshenIcons(apps(), 20000));
};

// big: on its own on the desktop, with no name under it
export function icon(app, big = false) {
  const node = make('div', { className: 'icon' });
  node.style.background = app.color;
  node.style.color = inkOn(app.color);
  const letter = app.title.replace(/^[^\p{L}\p{N}]+/u, '').slice(0, 1) || app.id[0];
  const words = make('span', big ? { className: 'whole', textContent: app.title } : { textContent: letter });
  if (!app.image) {
    node.append(words);
    return node;
  }
  const img = make('img', { src: live.get(app.image)?.src ?? app.image, alt: '', draggable: false });
  if (isLive(app.image)) img.dataset.live = app.image;
  img.onerror = () => img.replaceWith(words);
  node.append(img);
  return node;
}

export function ago(time) {
  const minutes = Math.round((Date.now() - time) / 60000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 1440) return `${Math.round(minutes / 60)}h`;
  return new Date(time).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

// a question with one way forward; true if they take it. The title can be a
// header of its own, and more goes between it and the question
export function askFirst(title, text, yes, risky = true, more = []) {
  return new Promise((answer) => {
    const box = make('dialog', { className: 'ask' },
      make('form', { method: 'dialog' },
        typeof title === 'string' ? make('h2', { textContent: title }) : title,
        ...[more].flat(),
        make('p', { textContent: text }),
        make('div', {},
          make('button', { className: 'push', value: '', textContent: 'Cancel' }),
          make('button', { className: risky ? 'push sure' : 'push main', value: 'yes', textContent: yes }))));
    box.onclose = () => {
      box.remove();
      answer(box.returnValue === 'yes');
    };
    document.body.append(box);
    box.showModal();
  });
}
