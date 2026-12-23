// The desktop's grid. Every app on it has a place and a size, both in cells.
// An app is its icon, so it stays square, unless it has a card of its own for
// when it's bigger (see cards.js). Seven cells along one side and it's the whole
// app, running right there, in any shape.
//
// A phone's is in pages, side by side, a swipe apart. They don't scroll: what
// doesn't fit on one goes on the next. Its rows are spread down the page, as
// many as fit, and something put where others are pushes them along. There's a
// page only for what's on it: a new one when the others are full, and one left
// empty goes, the ones after it moving up.

export const STANDARD = { w: 2, h: 2 };
const CELL = 92; // from the start of one cell to the start of the next
const GAP = 12;
const BOX = CELL - GAP; // a cell, without the gap after it
const LOW = 80; // on a page, the least from one row to the next,
const TALL = 112; // and the most
const EDGE = 12;
const TOP = 52; // the top of the screen belongs to the search box
const BAR = 58; // and the bottom to the bar
const MOST = 8; // the longest side of a card
const WHOLE = 7; // the longest side from which it's the app itself,
const SLIM = 4; // if the other side leaves it room

const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
const px = (cells, pitch = CELL) => (cells - 1) * pitch + BOX;
const cellsIn = (length) => Math.max(1, Math.floor((length - EDGE * 2 + GAP) / CELL));
const grid = () => ({ cols: cellsIn(innerWidth), rows: cellsIn(innerHeight - TOP - BAR + EDGE) });

const isBig = ({ w, h }) => Math.max(w, h) >= WHOLE && Math.min(w, h) >= SLIM;
// whether something this size is the app itself. On a phone an app fills the screen
export const isApp = (size) => isBig(size) && innerWidth >= 680;

const spread = (spot) => {
  const cells = [];
  const page = spot.p ?? 0;
  for (let x = 0; x < spot.w; x++) for (let y = 0; y < spot.h; y++) cells.push(`${page}:${spot.x + x},${spot.y + y}`);
  return cells;
};

// The free place nearest to the one wanted, or with reading, the first free one
// reading across. Past the bottom edge only when there's no room left above it;
// the desktop scrolls then. Pages don't: past a full one is the next with room.
function nearest(taken, want, { cols, rows, paged }, reading = false) {
  const w = Math.min(want.w, cols);
  const h = Math.min(want.h, rows);
  const free = (spot) => !spread(spot).some((cell) => taken.has(cell));
  const first = want.p ?? 0;
  const best = (p, bottom) => {
    let found = null;
    for (let y = 0; y <= bottom - h; y++) {
      for (let x = 0; x <= cols - w; x++) {
        const spot = paged ? { p, x, y, w, h } : { x, y, w, h };
        const away = reading || p !== first ? y * cols + x : Math.hypot(x - want.x, y - want.y);
        if ((!found || away < found.away) && free(spot)) found = { away, spot };
      }
    }
    return found?.spot;
  };
  if (paged) for (let p = first; ; p++) {
    const spot = best(p, rows);
    if (spot) return spot;
  }
  for (let bottom = rows; ; bottom++) {
    const spot = best(first, bottom);
    if (spot) return spot;
  }
}

export class Board {
  spots = new Map(); // app id -> where it ended up
  size = STANDARD; // what something put here gets, unless it says
  paged = false; // in pages, as on a phone
  spare = false; // with an empty page at the end, to put something on
  #nodes = new Map(); // app id -> what's on the desktop for it
  #sizing = false;
  #landing = document.createElement('i');
  #pages = []; // what each page snaps to
  #page = 0; // the one in sight
  #aimed = null; // where something carried would go, on a page
  #waiting = null; // before the others make way for it

  // items: [{ id, x, y, w, h }], ours to change. Earlier ones get their place
  // first. hooks: known(id), paint(node, id, size), grab(node, e, id), gone(id),
  // changed(), card(id): whether it has one, undefined while we don't know,
  // drawn(spots): after everything has its place, and turned(): pages came or went,
  // or another is in sight
  constructor(layer, items, hooks) {
    this.layer = layer;
    this.items = items;
    this.hooks = hooks;
    this.#landing.className = 'landing';
    addEventListener('resize', () => {
      this.draw();
      if (this.paged) this.layer.scrollLeft = this.#page * this.layer.clientWidth; // the same page, turned
    });
    layer.addEventListener('scroll', () => {
      if (!this.paged) return;
      const page = Math.round(this.layer.scrollLeft / this.layer.clientWidth);
      if (page === this.#page) return;
      this.#page = page;
      this.hooks.turned?.();
    }, { passive: true });
  }

  get page() {
    return this.#page;
  }

  get pages() {
    return Math.max(1, this.#pages.length);
  }

  // the next page, or the one before
  turn(step) {
    const to = clamp(this.#page + step, 0, this.pages - 1);
    this.layer.scrollTo({ left: to * this.layer.clientWidth, behavior: 'smooth' });
  }

  node(id) {
    return this.#nodes.get(id);
  }

  // across and down: from one cell to the next. top: where the first row starts
  #grid() {
    if (!this.paged) return { ...grid(), paged: false, across: CELL, down: CELL, top: EDGE };
    const height = this.layer.clientHeight;
    const rows = Math.max(1, Math.floor((height - BOX) / LOW) + 1);
    const down = rows > 1 ? Math.min(TALL, Math.floor((height - BOX) / (rows - 1))) : CELL;
    return { cols: cellsIn(this.layer.clientWidth), rows, paged: true, across: CELL, down, top: 0 };
  }

  // where a page's cells start, across: a phone's are in the middle of it
  #left(p = 0, g = this.#grid()) {
    if (!this.paged) return EDGE;
    const width = this.layer.clientWidth;
    return p * width + (width - px(g.cols)) / 2;
  }

  // where something is on the screen
  rect({ p, x, y, w, h }) {
    const g = this.#grid();
    const from = this.layer.getBoundingClientRect();
    return {
      x: from.left + this.#left(p, g) + x * g.across - this.layer.scrollLeft,
      y: from.top + g.top + y * g.down - this.layer.scrollTop,
      w: px(w, g.across), h: px(h, g.down),
    };
  }

  find(id) {
    const item = this.items.find((other) => other.id === id);
    return item && this.#shape(item);
  }

  // where something let go at this point would end up
  aim({ clientX, clientY }, id, size) {
    const g = this.#grid();
    const from = this.layer.getBoundingClientRect();
    const p = this.paged ? this.#page : 0;
    const corner = (at, cells, pitch) => Math.round((at - px(cells, pitch) / 2) / pitch);
    const want = {
      p,
      x: corner(clientX - from.left + this.layer.scrollLeft - this.#left(p, g), size.w, g.across),
      y: corner(clientY - from.top - g.top + this.layer.scrollTop, size.h, g.down),
      ...size,
    };
    // on a page it goes just there, and what's there makes way
    return this.paged ? this.#within(want, g) : nearest(this.#taken(id), want, g);
  }

  // on the page, however big or far out it was asked to be
  #within({ p, x, y, w, h }, g = this.#grid()) {
    w = clamp(w, 1, g.cols);
    h = clamp(h, 1, g.rows);
    return { p: p ?? 0, x: clamp(x, 0, g.cols - w), y: clamp(y, 0, g.rows - h), w, h };
  }

  // On a page, the others moved aside for something carried there, after a moment
  // over the same place. null puts them back.
  preview(id, spot) {
    const same = (a, b) => (a && b ? ['p', 'x', 'y', 'w', 'h'].every((k) => (a[k] ?? 0) === (b[k] ?? 0)) : a === b);
    if (!this.paged || same(spot, this.#aimed)) return;
    this.#aimed = spot;
    clearTimeout(this.#waiting);
    this.#waiting = setTimeout(() => {
      const g = this.#grid();
      const spots = spot ? this.#pushed(id, spot) : this.spots;
      for (const [other, node] of this.#nodes) if (other !== id && spots.has(other)) this.#fit(node, spots.get(other), g);
    }, spot ? 220 : 0);
  }

  // Where everything goes with id put on a page at spot. What it lands on is pushed
  // along, reading across, a place at a time, taking the next along with it, until
  // there's room: back toward where it came from, if that was before it on the
  // page, or else on; or back, if there's only room before it. Onto the next page
  // only when this one's full. A bigger one in the way goes to the nearest room.
  #pushed(id, spot) {
    const g = this.#grid();
    const all = this.#settle();
    const old = all.get(id);
    all.delete(id);
    const p = spot.p ?? 0;
    const spots = new Map(all).set(id, spot);
    const here = (s) => (s.p ?? 0) === p;
    const index = (s) => s.y * g.cols + s.x;
    const small = (s) => s.w === 1 && s.h === 1;
    const under = new Set(spread({ ...spot, p }));
    const fixed = new Set(under); // where nothing small can be pushed to
    const sitting = new Map(); // place -> the small one there, out of the way
    let moving = []; // [place, id]: small ones looking for a place
    const big = [];
    for (const [other, s] of all) {
      if (!here(s)) continue;
      const hit = spread(s).some((cell) => under.has(cell));
      if (hit) small(s) ? moving.push([index(s), other]) : big.push(other);
      else if (small(s)) sitting.set(index(s), other);
      else for (const cell of spread(s)) fixed.add(cell);
    }
    const places = [];
    for (let y = 0; y < g.rows; y++) for (let x = 0; x < g.cols; x++) if (!fixed.has(`${p}:${x},${y}`)) places.push({ x, y, i: index({ x, y }) });
    // each place in turn takes the first (or last) of those looking, and whatever
    // was in it starts looking too
    const walk = (order, last) => {
      for (const place of order) {
        if (!moving.length) return;
        if (sitting.has(place.i)) moving.push([place.i, sitting.get(place.i)]);
        moving.sort((a, b) => a[0] - b[0]);
        const [, next] = last ? moving.pop() : moving.shift();
        spots.set(next, { p, x: place.x, y: place.y, w: 1, h: 1 });
      }
    };
    const start = index(spot);
    const before = places.filter((place) => place.i < start).reverse();
    const after = places.filter((place) => place.i > start);
    const room = (order) => order.filter((place) => !sitting.has(place.i)).length;
    const back = (old && here(old) && index(old) < start) || (room(after) < moving.length && room(before) >= moving.length);
    if (back) walk(before, true);
    walk(after, false);
    const taken = () => new Set([...spots.values()].flatMap(spread));
    if (moving.length) {
      const room = taken();
      for (const [, other] of moving) {
        const to = nearest(room, { p: p + 1, x: 0, y: 0, w: 1, h: 1 }, g, true);
        for (const cell of spread(to)) room.add(cell);
        spots.set(other, to);
      }
    }
    for (const other of big) {
      const was = spots.get(other);
      spots.delete(other);
      spots.set(other, nearest(taken(), was, g));
    }
    return spots;
  }

  show(spot) {
    if (!spot) return this.#landing.remove();
    this.#fit(this.#landing, spot);
    if (!this.#landing.isConnected) this.layer.append(this.#landing);
  }

  // whether something this size has room on the pages there are, with id out of the way
  fits(id, size) {
    const spot = nearest(this.#taken(id), { p: 0, x: 0, y: 0, ...size }, this.#grid(), true);
    return (spot.p ?? 0) < this.pages;
  }

  // a free place: on the page in sight if there's room there, or else the first with room
  #room(id, size) {
    const taken = this.#taken(id);
    const g = this.#grid();
    const here = nearest(taken, { p: this.#page, x: 0, y: 0, ...size }, g);
    return !this.paged || (here.p ?? 0) === this.#page ? here : nearest(taken, { p: 0, x: 0, y: 0, ...size }, g, true);
  }

  // No page with nothing on it before one with something: those after move up.
  // Says whether any did.
  #tidy() {
    if (!this.paged) return false;
    const spots = this.#settle();
    const used = [...new Set([...spots.values()].map((spot) => spot.p ?? 0))].sort((a, b) => a - b);
    if (used.every((p, i) => p === i)) return false;
    const to = new Map(used.map((p, i) => [p, i]));
    for (const item of this.items) {
      const spot = spots.get(item.id);
      if (!spot) continue;
      const p = to.get(spot.p ?? 0);
      Object.assign(item, { x: spot.x, y: spot.y });
      if (p) item.p = p;
      else delete item.p;
    }
    return true;
  }

  tidy() {
    if (this.#tidy()) this.#changed();
  }

  put(id, spot = this.#room(id, this.size)) {
    if (this.paged) {
      spot = this.#within(spot);
      const spots = this.#pushed(id, spot);
      for (const item of this.items) {
        const moved = item.id !== id && spots.get(item.id);
        if (!moved) continue;
        Object.assign(item, { x: moved.x, y: moved.y });
        if (moved.p) item.p = moved.p;
        else delete item.p;
      }
    }
    const at = this.items.findIndex((item) => item.id === id);
    const [old] = at >= 0 ? this.items.splice(at, 1) : [];
    const item = { id, x: spot.x, y: spot.y, w: spot.w, h: spot.h };
    if (spot.p) item.p = spot.p;
    // what to go back to when the app is closed
    if (isBig(item) && old) item.was = isBig(old) ? old.was : { w: old.w, h: old.h };
    this.items.unshift(item);
    this.#tidy();
    this.#changed();
  }

  // big enough to be the app
  grow(id) {
    const g = this.#grid();
    const item = this.items.find((other) => other.id === id) ?? { x: 0, y: 0, ...this.size };
    const taken = this.#taken(id);
    this.put(id, nearest(taken, { p: item.p, x: item.x, y: item.y, w: Math.min(g.cols, 9), h: Math.min(g.rows, 6) }, g));
  }

  // and back to what it was before
  shrink(id) {
    const item = this.items.find((other) => other.id === id);
    if (item) this.put(id, { ...item, ...(item.was ?? this.size) });
  }

  // more at the end, each in the first free place reading across, as on a phone
  add(ids) {
    const taken = this.#taken();
    const g = this.#grid();
    for (const id of ids) {
      const spot = nearest(taken, { p: 0, x: 0, y: 0, ...this.size }, g, true);
      for (const cell of spread(spot)) taken.add(cell);
      this.items.push({ id, ...spot });
    }
    if (ids.length) this.#changed();
  }

  // whether it's meant to be the app, though there may not be room just now
  wantsApp(id) {
    return this.items.some((item) => item.id === id && isBig(item));
  }

  remove(id) {
    const at = this.items.findIndex((item) => item.id === id);
    if (at < 0) return;
    this.items.splice(at, 1);
    this.#tidy();
    this.#changed();
  }

  draw() {
    if (this.#sizing) return; // when it's let go
    clearTimeout(this.#waiting);
    this.#aimed = null;
    const spots = (this.spots = this.#settle());
    for (const [id, node] of this.#nodes) {
      if (spots.has(id)) continue;
      node.remove();
      this.#nodes.delete(id);
      this.hooks.gone(id);
    }
    const g = this.#grid();
    if (this.paged) this.#drawPages(spots);
    for (const [id, spot] of spots) {
      // never moved in the page once it's there: that would reload a card
      if (!this.#nodes.has(id)) this.#nodes.set(id, this.#build(id));
      const node = this.#nodes.get(id);
      this.#fit(node, spot, g);
      node.classList.toggle('small', spot.w === 1 && spot.h === 1);
      this.hooks.paint(node, id, spot);
    }
    this.hooks.drawn(spots);
  }

  // as many as there's something on, and one to snap to for each
  #drawPages(spots) {
    const count = Math.max(1, ...[...spots.values()].map((spot) => (spot.p ?? 0) + 1)) + (this.spare ? 1 : 0);
    const width = this.layer.clientWidth;
    while (this.#pages.length < count) {
      const page = document.createElement('i');
      page.className = 'page';
      this.layer.prepend(page);
      this.#pages.push(page);
    }
    while (this.#pages.length > count) this.#pages.pop().remove();
    this.#pages.forEach((page, i) => Object.assign(page.style, { left: `${i * width}px`, width: `${width}px` }));
    this.hooks.turned?.();
  }

  #changed() {
    this.hooks.changed();
    this.draw();
  }

  #settle(skip) {
    const taken = new Set();
    const spots = new Map();
    const g = this.#grid();
    for (const item of this.items) {
      if (item.id === skip || !this.hooks.known(item.id)) continue;
      const spot = nearest(taken, this.#shape(item), g);
      spots.set(item.id, spot);
      for (const cell of spread(spot)) taken.add(cell);
    }
    return spots;
  }

  #shape(item) {
    if (isApp(item) || this.hooks.card(item.id) !== false) return item;
    const side = Math.min(item.w, item.h);
    return { ...item, w: side, h: side };
  }

  #taken(skip) {
    return new Set([...this.#settle(skip).values()].flatMap(spread));
  }

  #fit(node, { p, x, y, w, h }, g = this.#grid()) {
    Object.assign(node.style, {
      left: `${this.#left(p, g) + x * g.across}px`, top: `${g.top + y * g.down}px`, width: `${px(w, g.across)}px`, height: `${px(h, g.down)}px`,
    });
  }

  #build(id) {
    const node = document.createElement('div');
    node.className = 'placed';
    const grip = document.createElement('i');
    grip.className = 'size-grip';
    grip.onpointerdown = (e) => {
      e.stopPropagation();
      if (e.button === 0) this.resize(id, grip, e);
    };
    node.append(grip);
    node.onpointerdown = (e) => e.button === 0 && this.hooks.grab(node, e, id);
    this.layer.append(node);
    return node;
  }

  // Follows the corner a cell at a time; neighbours make way when it's let go, or
  // on a page, as it goes. sized(size) hears about every step.
  resize(id, grip, start, sized) {
    const node = this.#nodes.get(id);
    const spot = this.#settle().get(id);
    const box = node.getBoundingClientRect();
    const g = this.#grid();
    // On a page it can grow to the whole width, moving left to keep on the page.
    // A desktop grows right and down from where it is.
    const room = this.paged ? { w: g.cols, h: g.rows } : { w: Math.max(1, g.cols - spot.x), h: Math.max(1, g.rows - spot.y) };
    let size = spot;
    const follow = (e) => {
      const cells = (length, most, pitch) => clamp(Math.round((length + pitch - BOX) / pitch), 1, most);
      let next = { ...spot, w: cells(e.clientX - box.left, room.w, g.across), h: cells(e.clientY - box.top, room.h, g.down) };
      if (!isApp(next)) {
        if (this.hooks.card(id)) Object.assign(next, { w: Math.min(next.w, MOST), h: Math.min(next.h, MOST) });
        else next.w = next.h = Math.min(Math.max(next.w, next.h), room.w, room.h);
      }
      if (this.paged) next = this.#within(next, g);
      if (next.w === size.w && next.h === size.h) return;
      size = next;
      this.#fit(node, size, g);
      node.classList.toggle('small', size.w === 1 && size.h === 1);
      this.hooks.paint(node, id, size);
      this.preview(id, size);
      sized?.(size);
    };
    const stop = () => {
      grip.removeEventListener('pointermove', follow);
      grip.removeEventListener('lostpointercapture', stop);
      document.body.classList.remove('moving');
      node.classList.remove('sizing');
      this.#sizing = false;
      if (size !== spot) this.put(id, size);
      else this.draw();
    };
    this.#sizing = true;
    grip.setPointerCapture(start.pointerId);
    document.body.classList.add('moving');
    node.classList.add('sizing');
    grip.addEventListener('pointermove', follow);
    grip.addEventListener('lostpointercapture', stop);
  }
}
