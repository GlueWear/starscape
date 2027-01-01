// Windows: placing, stacking, and deciding which apps stay running.
//
// Over plain HTTP a browser opens six connections to one site, in total. Once
// all six are held, every other request waits forever. Apps share Starscape's
// connection (see line.js), but some hold extra ones, like Terminal's log. Those
// may use SLOTS, leaving one for Starscape and one for everything else. An app
// that doesn't fit, or that hasn't been used in a long while, is paused and
// comes back where it was when you return. A ship that's busy is another thing:
// it answers when it's done, and nothing needs pausing for that.

import { Line } from './line.js';
import { atEdge } from './dom.js';

const overHttp2 = /^h[23]/.test(
  performance.getEntriesByType('navigation')[0]?.nextHopProtocol ?? ''
);
const SLOTS = overHttp2 ? 60 : 4;
const RUNNING = 12; // enough for anyone, few enough for a laptop
const HOLD = 10000; // how long a window loading its app holds back cards (see loading)

// A small file the ship's runtime hands out itself, even while the ship is busy
// with something else (see app/starscape.hoon)
const HERE = new URL('here.js', import.meta.url).href;

// True when requests no longer get through: every connection is held, here or in
// other tabs. Not when the ship is only busy, as HERE still comes then. Two tries,
// in case the first was unlucky.
async function stuck() {
  for (let i = 0; i < 2; i++) {
    try {
      await fetch(HERE, { cache: 'no-store', signal: AbortSignal.timeout(3000) });
      return false;
    } catch (err) {
      if (err.name !== 'TimeoutError') return false; // offline is something else
    }
  }
  return true;
}

// The icon a page gives its browser tab: the one nearest 32 pixels, or one that's
// sharp at any size. Null if it has none.
function tabIcon(page) {
  const links = [...page.querySelectorAll('link[rel~="icon" i][href]')]
    .filter((link) => !link.media || matchMedia(link.media).matches);
  const off = (link) => {
    if (/svg/.test(link.type) || /^any$/i.test(link.sizes.value) || /^data:image\/svg|\.svg$/.test(link.href)) return 0;
    const size = parseInt(link.sizes.value) || 32;
    return size < 32 ? 1000 - size : size - 31;
  };
  return links.sort((a, b) => off(a) - off(b))[0]?.href ?? null;
}

const GAP = 8;
const DOCK = 58;
const SEARCH = 56; // a new window leaves the search box in sight
const BAR = 36;
const MIN_W = 172; // as small as a card two cells square (see board.js),
const MIN_H = 172; // title bar included

const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
const compact = () => innerWidth < 680;
const area = () => ({
  x: GAP, y: GAP, w: innerWidth - GAP * 2, h: innerHeight - GAP - DOCK,
});
// the whole screen, the bar too: it comes back at the bottom edge (see main.js)
const full = () => ({ x: 0, y: 0, w: innerWidth, h: innerHeight });
// a place kept from another screen, made smaller and moved to fit on this one
const fit = (place) => {
  if (!place) return null;
  const room = area();
  const w = Math.min(place.w, room.w);
  const h = Math.min(place.h, room.h);
  return { ...place, w, h, x: clamp(place.x, room.x, room.x + room.w - w), y: clamp(place.y, room.y, room.y + room.h - h) };
};

const icons = {
  min: '<path d="M3 8.5h10"/>',
  max: '<rect x="3.5" y="3.5" width="9" height="9" rx="1"/>',
  restore: '<path d="M5.5 5.5v-2h7v7h-2M3.5 5.5h7v7h-7z"/>',
  close: '<path d="M4 4l8 8M12 4l-8 8"/>',
};
const glyph = (name) => `<svg viewBox="0 0 16 16" aria-hidden="true">${icons[name]}</svg>`;

export class Windows extends EventTarget {
  list = [];
  active = null;
  busy = () => false; // whether an app is in the middle of something, by id
  visit = () => false; // follows a link out of an app: its id, the url, the page (see line.js)
  face = () => null; // a drawing of an app's own icon, by id; null if it isn't an app
  menu = () => {}; // opens an app's menu: its id, the click
  // An app that's big enough on the desktop has its window there, fixed to the
  // grid (see board.js): rect(id), grab(win, e), size(win, grip, e), closed(id)
  desk = null;
  // On a phone every window has the whole screen, over the strip that brings up
  // the rest (see phone.js), and nothing to move or size
  phone = false;
  // Where a window was when it was last closed, by id, to open there again:
  // { x, y, w, h, snap }, or null for the usual place. Closing one says where it
  // was with a 'closed' event (see main.js, which keeps them).
  placeOf = () => null;
  #top = 1;

  constructor(layer, ship) {
    super();
    this.layer = layer;
    this.ship = ship;
    this.ghost = document.createElement('div');
    this.ghost.className = 'snap-ghost';
    this.ghost.hidden = true;
    layer.append(this.ghost);
    addEventListener('resize', () => this.list.forEach((win) => this.#place(win)));
    if (!overHttp2) {
      setInterval(() => this.#check(), 60000);
      fetch(HERE, { cache: 'no-store' }).catch(() => {}); // the runtime keeps it once asked
    }
    // a click inside an app we can't listen to still moves focus to its frame
    addEventListener('blur', () =>
      setTimeout(() => {
        const win = this.list.find((w) => w.frame && w.frame === document.activeElement);
        if (win && win !== this.active) this.focus(win);
      })
    );
  }

  find(id) {
    return this.list.find((win) => win.id === id);
  }

  // the windows at full size that you can see
  get filling() {
    return this.list.filter((win) => !win.min && win.el?.classList.contains('full'));
  }

  // Whether an app's window is loading its page. Cards wait for it, as the ship
  // answers one thing at a time; for a while, not for ever.
  get loading() {
    return this.list.some((win) => win.frame && !win.loaded && Date.now() - win.since < HOLD);
  }

  // spec: { id, title, url } for an app, or { id, title, render, closed } for our
  // own. With goto, one that's open goes to the url.
  open(spec, saved = null) {
    let win = this.find(spec.id);
    if (win) {
      if (spec.url && saved === null && spec.goto) this.#navigate(win, spec.url);
      this.focus(win);
      return win;
    }
    win = this.#early;
    if (win?.id === spec.id && win.url === (spec.url ?? null) && !saved) {
      clearTimeout(win.dropping);
      this.#early = null;
      win.el.classList.remove('early');
      this.list.push(win);
      this.focus(win);
      return win;
    }
    if (win?.id === spec.id) this.#drop();
    win = this.#fresh(spec, saved);
    this.#build(win);
    this.list.push(win);
    if (saved) this.#place(win);
    else this.focus(win);
    return win;
  }

  // A press on an app is most likely the start of a click that opens it, a tenth
  // of a second later. early(spec) starts its page loading at the press, in a
  // window out of sight, and open(spec) shows that one. late(id) says the press
  // came to nothing, and the window goes; so does one that nothing opens soon.
  #early = null;

  early(spec) {
    if (!spec.url || this.find(spec.id) || this.#early?.id === spec.id) return;
    this.#drop();
    const win = this.#fresh(spec);
    this.#build(win);
    win.el.classList.add('early');
    this.#place(win);
    this.#run(win);
    win.dropping = setTimeout(() => this.late(win.id), 2000);
    this.#early = win;
  }

  late(id) {
    if (this.#early?.id === id) this.#drop();
  }

  #drop() {
    const win = this.#early;
    if (!win) return;
    this.#early = null;
    clearTimeout(win.dropping);
    win.line?.close();
    win.line = win.frame = null;
    win.el.remove();
  }

  // a new window for spec, and where it goes
  #fresh(spec, saved = null) {
    const room = area();
    const w = Math.min(spec.w ?? 1040, room.w * 0.86);
    const below = room.h + GAP - SEARCH;
    const h = Math.min(spec.h ?? 680, below * 0.88);
    // step down by a title bar each time, so every title stays readable
    const step = Math.min(BAR, (below - h) / 3);
    const turn = this.list.length % 4;
    const kept = saved ? null : fit(this.placeOf(spec.id));
    return {
      id: spec.id,
      title: spec.title,
      url: spec.url ?? null,
      render: spec.render ?? null,
      closed: spec.closed ?? null,
      x: Math.round(room.x + (room.w - w) / 2 + (turn - 1.5) * step),
      y: Math.round(SEARCH + Math.max(0, (below - h) / 2 - 1.5 * step) + turn * step),
      w: Math.round(w),
      h: Math.round(h),
      snap: null,
      min: false,
      fixed: false,
      keep: false,
      last: Date.now(),
      frame: null,
      line: null,
      ...kept,
      ...saved,
    };
  }

  // the window for an app on the desktop. One that's open already moves there
  fix(spec) {
    let win = this.find(spec.id);
    if (win?.fixed) return this.#place(win);
    const fresh = !win;
    win ??= this.open(spec);
    win.fixed = true;
    win.min = false;
    if (win.snap !== 'max') win.snap = null;
    win.el.classList.add('fixed');
    this.#place(win);
    if (!fresh) this.#changed();
  }

  // an ordinary window again
  loosen(win) {
    win.fixed = false;
    win.el.classList.remove('fixed', 'away');
    this.#place(win);
    this.#changed();
  }

  // the desktop moved
  settle() {
    for (const win of this.list) if (win.fixed) this.#place(win);
  }

  // Gives back the entries that couldn't open. Later ones, opening as their app
  // can, come back minimised, so as not to get in the way of what you're doing.
  restore(entries, lookup, later = false) {
    const left = [];
    for (const entry of [...entries].sort((a, b) => a.last - b.last)) {
      const spec = lookup(entry.id);
      if (!spec) {
        left.push(entry);
        continue;
      }
      const { x, y, w, h, snap, min, keep, last } = entry;
      const win = this.open(spec, { x, y, w, h, snap, min: min || later, keep, last, url: entry.url ?? spec.url ?? null });
      win.el.style.zIndex = ++this.#top;
    }
    const front = this.list.filter((w) => !w.min).sort((a, b) => b.last - a.last)[0];
    if (front && !later) this.focus(front);
    this.#balance(!later);
    this.#changed();
    return left;
  }

  save() {
    return this.list.map(({ id, x, y, w, h, snap, min, keep, last, url, frame }) => ({
      id, x, y, w, h, snap, min, keep, last, url: frame ? this.#where(frame) ?? url : url,
    }));
  }

  focus(win) {
    win.min = false;
    win.last = Date.now();
    this.active = win;
    win.el.style.zIndex = ++this.#top;
    this.#place(win);
    this.#changed();
  }

  minimise(win) {
    if (win.fixed) this.#lower(win); // it has nowhere to go but behind the rest
    else win.min = true;
    if (this.active === win) {
      this.active = null;
      const next = this.list.filter((w) => !w.min && w !== win).sort((a, b) => b.last - a.last)[0];
      if (next) return this.#place(win), this.focus(next);
    }
    this.#place(win);
    this.#changed();
  }

  minimiseAll() {
    this.active = null;
    for (const win of this.list) {
      if (win.fixed) win.snap = null;
      else win.min = true;
      this.#place(win);
    }
    this.#changed();
  }

  #lower(win) {
    win.snap = null;
    win.last = Math.min(win.last, ...this.list.map((w) => w.last)) - 1;
    const order = [...this.list].sort((a, b) => a.last - b.last);
    for (const other of order) other.el.style.zIndex = ++this.#top;
  }

  // A window of its own says where it was; one on the desktop has no place but that
  close(win, remember = !win.fixed) {
    if (win.fixed) this.desk.closed(win.id); // leaves its card or icon there
    if (!this.list.includes(win)) return;
    if (remember && !this.phone) {
      const { id, x, y, w, h, snap } = win;
      this.dispatchEvent(new CustomEvent('closed', { detail: { id, x, y, w, h, snap } }));
    }
    win.line?.close();
    win.closed?.();
    win.el.remove();
    this.list = this.list.filter((w) => w !== win);
    if (this.active === win) {
      this.active = null;
      const next = this.list.filter((w) => !w.min).sort((a, b) => b.last - a.last)[0];
      if (next) return this.focus(next);
    }
    this.#changed();
  }

  snap(win, where) {
    win.snap = where;
    this.#place(win);
    this.#changed();
  }

  // false when there's no room: one slot always stays free for the front window
  keep(win, on) {
    const kept = this.list.filter((w) => w.keep);
    const held = kept.reduce((sum, w) => sum + this.#held(w), 0);
    if (on && (kept.length >= RUNNING - 1 || held + this.#held(win) > SLOTS - 1)) return false;
    win.keep = on;
    this.#changed();
    return true;
  }

  // --- running and paused --------------------------------------------------

  #held(win) {
    return win.frame ? win.line.held : 0;
  }

  // A paused app starts again when you return to it, not when there's room.
  #balance(startAll = false) {
    const rank = (w) => (w === this.active ? 3 : w.keep || this.busy(w.id) ? 2 : w.min ? 0 : 1);
    const order = this.list
      .filter((w) => w.url)
      .sort((a, b) => rank(b) - rank(a) || b.last - a.last);
    let running = 0;
    let used = 0;
    for (const win of order) {
      const held = this.#held(win);
      const starts = win === this.active || (startAll && !win.min);
      const fits = running < RUNNING && (held === 0 || used + held <= SLOTS);
      if (win === this.active || (fits && (win.frame || starts))) {
        running++;
        used += held;
        if (!win.frame) this.#run(win);
      } else this.#pause(win);
    }
  }

  // We can't see connections held by other tabs. When requests stop getting
  // through, free what we can here, then say so.
  #checking = false;
  async #check() {
    if (this.#checking || document.hidden) return;
    this.#checking = true;
    let told = false;
    while (this.list.some((w) => w.frame) && (await stuck())) {
      const spare = this.list
        .filter((w) => w !== this.active && this.#held(w) > 0)
        .sort((a, b) => a.last - b.last)[0];
      if (spare) {
        this.#pause(spare);
        this.dispatchEvent(new Event('change'));
      } else if (!told) {
        told = true;
        this.dispatchEvent(new Event('stuck'));
      }
    }
    if (told) this.dispatchEvent(new Event('unstuck'));
    this.#checking = false;
  }

  #where(frame) {
    try {
      const { pathname, search, hash, protocol } = frame.contentWindow.location;
      return protocol.startsWith('http') ? pathname + search + hash : null;
    } catch {
      return null; // the app has gone to another site
    }
  }

  #run(win) {
    const frame = document.createElement('iframe');
    frame.title = win.title;
    frame.allow =
      'autoplay; camera; microphone; display-capture; clipboard-read; clipboard-write; fullscreen; geolocation; web-share';
    frame.src = win.url;
    win.since = Date.now();
    win.loaded = false;
    frame.addEventListener('load', () => {
      win.loaded = true;
      this.dispatchEvent(new Event('loaded'));
      win.el.classList.remove('loading');
      this.#mark(win);
      try {
        frame.contentWindow.addEventListener(
          'pointerdown',
          () => win !== this.active && this.focus(win),
          true
        );
        frame.contentWindow.addEventListener('pointerdown', () =>
          this.dispatchEvent(new Event('touch')), true);
        this.#edges(win, frame);
      } catch {} // another site: the blur listener covers it
    });
    const wait = document.createElement('p');
    wait.className = 'wait';
    // Too many tabs open to the ship gets its own message (see #check)
    wait.textContent = 'Still waiting for your ship. It may be busy with something else.';
    win.frame = frame;
    win.el.classList.add('loading');
    win.el.classList.remove('paused');
    win.body.replaceChildren(wait, frame);
    // now, before the app's page arrives
    win.line = new Line(this.ship, frame.contentWindow, () => {
      clearTimeout(this.settling);
      this.settling = setTimeout(() => this.#changed(), 50);
    }, (url, page) => this.visit(win.id, url, page), win.id);
    if (!overHttp2) setTimeout(() => this.#check(), 5000);
    // show the app as soon as it has something to show, not when all is loaded
    const peek = setInterval(() => {
      if (win.frame !== frame) return clearInterval(peek);
      try {
        const { href } = frame.contentWindow.location;
        if (href === 'about:blank' || frame.contentDocument.readyState === 'loading') return;
      } catch {}
      clearInterval(peek);
      win.el.classList.remove('loading');
      this.#mark(win);
    }, 60);
  }

  // The app's icon in its title bar is the one its page has in a browser tab. That
  // can change while it runs, to say there's something new for example.
  #mark(win) {
    const button = win.el.querySelector('.bar-app');
    let page = null;
    try {
      page = win.frame.contentDocument;
    } catch {}
    if (!button || !page?.head || win.page === page) return;
    win.page = page;
    let shown;
    const draw = () => {
      const src = win.page === page && tabIcon(page);
      if (src === false || src === shown) return;
      shown = src;
      const own = () => src === shown && win.page === page && button.replaceChildren(this.face(win.id));
      if (!src) return own();
      const img = new Image();
      img.alt = '';
      img.draggable = false;
      img.onload = () => src === shown && win.page === page && button.replaceChildren(img);
      img.onerror = own;
      img.src = src;
    };
    draw();
    new MutationObserver(draw).observe(page.head, { childList: true, subtree: true, attributeFilter: ['href', 'rel', 'media'] });
  }

  #pause(win) {
    if (win.el.classList.contains('paused')) return;
    if (win.frame) win.url = this.#where(win.frame) ?? win.url;
    win.line?.close();
    win.line = null;
    win.frame = null;
    win.el.classList.add('paused');
    win.el.classList.remove('loading');
    const note = document.createElement('p');
    note.textContent = 'Paused. Click to pick up where you left off.';
    win.body.replaceChildren(note);
  }

  #navigate(win, url) {
    const { pathname, search, hash } = new URL(url, location.origin);
    if (win.frame && this.#where(win.frame) === pathname + search + hash) return; // already there
    win.url = url;
    if (win.frame) win.frame.src = url;
  }

  // --- drawing and dragging ----------------------------------------------

  #build(win) {
    const node = document.createElement('section');
    node.className = 'window';
    node.setAttribute('aria-label', win.title);
    node.innerHTML = `
      <header class="bar">
        <span class="bar-title"></span>
        <button data-do="min" aria-label="Minimise">${glyph('min')}</button>
        <button data-do="max" aria-label="Maximise">${glyph('max')}</button>
        <button data-do="close" aria-label="Close">${glyph('close')}</button>
      </header>
      <div class="window-body"></div>
      <i class="top-edge"></i>
      ${['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].map((d) => `<i class="grip ${d}" data-grip="${d}"></i>`).join('')}`;
    node.querySelector('.bar-title').textContent = win.title;
    win.el = node;
    const face = this.face(win.id);
    if (face) {
      const button = document.createElement('button');
      button.className = 'bar-app';
      button.title = 'Options';
      button.setAttribute('aria-label', `${win.title} options`);
      button.setAttribute('aria-haspopup', 'menu');
      button.setAttribute('aria-expanded', 'false');
      button.append(face);
      button.onclick = button.oncontextmenu = (e) => this.menu(win.id, e);
      node.querySelector('.bar').prepend(button);
    }
    this.#hideBar(win, node.querySelector('.top-edge'), node.querySelector('.bar'));
    win.body = node.querySelector('.window-body');
    if (win.render) win.render(win.body);

    node.addEventListener('pointerdown', () => win !== this.active && this.focus(win), true);
    const bar = node.querySelector('.bar');
    bar.addEventListener('click', (e) => {
      const action = e.target.closest('button')?.dataset.do;
      if (action === 'min') this.minimise(win);
      if (action === 'max') this.snap(win, win.snap === 'max' ? null : 'max');
      if (action === 'close') this.close(win);
    });
    bar.addEventListener('dblclick', (e) => {
      if (!e.target.closest('button')) this.snap(win, win.snap === 'max' ? null : 'max');
    });
    bar.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button') || compact()) return;
      if (!win.fixed) this.#drag(win, bar, e);
      else if (!win.snap) this.desk.grab(win, bar, e);
    });
    for (const grip of node.querySelectorAll('.grip')) {
      grip.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        if (win.fixed) this.desk.size(win, grip, e);
        else this.#resize(win, grip, e);
      });
    }
    this.layer.append(node);
  }

  // At full size the title bar gets out of the app's way. It comes back at the top
  // edge (see atEdge), and for a moment after you fill the screen.
  #hideBar(win, edge, bar) {
    Object.assign(win, atEdge(edge, bar, (on) => win.el.classList.toggle('peek', on)));
  }

  // A quick flick out of the page can skip the strip at the edge, going straight
  // from the app to outside: the app's page sees it go, at the top or the bottom
  // of the screen. Then it's the title bar or the bar there that comes back. Back
  // in the app from outside it, they go. Says so with an 'edge' event too, for
  // the bar: detail is 'bottom', or 'away'.
  #edges(win, frame) {
    const view = frame.contentWindow;
    view.addEventListener('pointerout', (e) => {
      if (e.relatedTarget || e.pointerType !== 'mouse' || !win.el.classList.contains('full')) return;
      const y = frame.getBoundingClientRect().top + e.clientY;
      setTimeout(() => {
        if (document.documentElement.matches(':hover')) return; // into the page around it, not out
        if (y < 60) win.out();
        else if (y > innerHeight - 60) this.dispatchEvent(new CustomEvent('edge', { detail: 'bottom' }));
      }, 30);
    });
    view.addEventListener('pointerover', (e) => {
      if (e.relatedTarget || e.pointerType !== 'mouse') return;
      win.away();
      this.dispatchEvent(new CustomEvent('edge', { detail: 'away' }));
    });
  }

  #rect(win) {
    const room = area();
    const half = (room.w - GAP) / 2;
    if (compact()) return room;
    if (win.snap === 'max') return full();
    if (win.fixed) return win.sizing ?? this.desk.rect(win.id) ?? room;
    if (win.snap === 'left') return { ...room, w: half };
    if (win.snap === 'right') return { ...room, x: room.x + half + GAP, w: half };
    // keep the title bar within reach without forgetting the real position
    const w = Math.min(win.w, room.w);
    const h = Math.min(win.h, room.h);
    return {
      w, h,
      x: clamp(win.x, 120 - w, innerWidth - 120),
      y: clamp(win.y, 0, innerHeight - DOCK - BAR),
    };
  }

  #place(win) {
    if (this.phone) {
      Object.assign(win.el.style, { transform: '', width: '', height: '' });
      win.el.hidden = win.min;
      win.el.classList.remove('full');
      return;
    }
    const { x, y, w, h } = this.#rect(win);
    Object.assign(win.el.style, {
      transform: `translate(${Math.round(x)}px, ${Math.round(y)}px)`,
      width: `${Math.round(w)}px`,
      height: `${Math.round(h)}px`,
    });
    win.el.hidden = win.min;
    const max = win.el.querySelector('[data-do="max"]');
    max.innerHTML = glyph(win.snap === 'max' ? 'restore' : 'max');
    max.setAttribute('aria-label', win.snap === 'max' ? 'Restore' : 'Maximise');
    const fills = win.snap === 'max' && !compact();
    if (fills && !win.el.classList.contains('full')) win.peek(1600); // see where it goes
    win.el.classList.toggle('full', fills);
  }

  #track(handle, e, move, done) {
    handle.setPointerCapture(e.pointerId);
    document.body.classList.add('moving'); // frames would swallow the pointer
    const stop = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('lostpointercapture', stop);
      document.body.classList.remove('moving');
      done();
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('lostpointercapture', stop);
  }

  #drag(win, bar, start) {
    const from = this.#rect(win);
    let target = null;
    let moved = false;
    const move = (e) => {
      const dx = e.clientX - start.clientX;
      const dy = e.clientY - start.clientY;
      if (!moved && Math.hypot(dx, dy) < 4) return;
      if (!moved && win.snap) {
        // pull a snapped window loose under the pointer, at its own size
        const ratio = (start.clientX - from.x) / from.w;
        from.x = start.clientX - ratio * Math.min(win.w, area().w);
        win.snap = null;
      }
      moved = true;
      win.x = from.x + dx;
      win.y = from.y + dy;
      target =
        e.clientY <= 4 ? 'max' : e.clientX <= 10 ? 'left' : e.clientX >= innerWidth - 10 ? 'right' : null;
      this.ghost.hidden = !target;
      if (target) {
        const r = this.#rect({ ...win, snap: target });
        Object.assign(this.ghost.style, {
          transform: `translate(${r.x}px, ${r.y}px)`, width: `${r.w}px`, height: `${r.h}px`,
          zIndex: win.el.style.zIndex,
        });
        this.layer.insertBefore(this.ghost, this.layer.firstChild);
      }
      this.#place(win);
    };
    this.#track(bar, start, move, () => {
      this.ghost.hidden = true;
      if (!moved) return;
      const r = this.#rect(win);
      Object.assign(win, target ? { x: from.x, y: Math.max(from.y, GAP), snap: target } : { x: r.x, y: r.y });
      this.#place(win);
      this.#changed();
    });
  }

  #resize(win, grip, start) {
    const from = this.#rect(win);
    const dir = grip.dataset.grip;
    win.snap = null;
    Object.assign(win, from);
    const move = (e) => {
      const dx = e.clientX - start.clientX;
      const dy = e.clientY - start.clientY;
      if (dir.includes('e')) win.w = Math.max(MIN_W, from.w + dx);
      if (dir.includes('s')) win.h = Math.max(MIN_H, from.h + dy);
      if (dir.includes('w')) {
        win.w = Math.max(MIN_W, from.w - dx);
        win.x = from.x + from.w - win.w;
      }
      if (dir.includes('n')) {
        const top = Math.max(0, from.y + dy);
        win.h = Math.max(MIN_H, from.y + from.h - top);
        win.y = from.y + from.h - win.h;
      }
      this.#place(win);
    };
    this.#track(grip, start, move, () => this.#changed());
  }

  #changed() {
    this.#balance();
    for (const win of this.list) win.el.classList.toggle('active', win === this.active);
    this.dispatchEvent(new Event('change'));
  }
}
