// CARDS: what an app shows on the desktop when it's bigger than an icon, and
// smaller than the app itself.
//
// For app developers. On the desktop, an app is its icon, and stays its icon at
// any size: drag it bigger and the icon gets bigger. Two ways to do more with it.
//
// 1. A LIVE ICON. If the image in your docket is an address on the ship, like
//    image+'/verse/verse', your app draws it each time it's asked. We ask every few
//    minutes and whenever you notify someone, so it can show today's verse, a
//    score or the weather. Use an SVG and it's sharp at every size.
//
// 2. A CARD. A small live page of your own that takes over from the icon when
//    it's bigger. Add this to the <head> of your app's main page:
//
//        <link rel="card" href="card.html">
//
//    and put that page next to it. That is all.
//
// The full guide, with a card you can copy, is at /apps/starscape/guide.html on
// any ship with Starscape. It also covers active notifications, for calls, games
// and anything else that's going on right now (see app/starscape.hoon), and the
// availables: the icons on the right, the chat bubble, your profile, and two
// more found with a line in the same <head>: a page of your own in Settings, and
// a button on people found in the search box ({ship} becomes their ~ship):
//
//        <link rel="settings" href="settings.html">
//        <link rel="person" href="/apps/yours/people/{ship}" title="Say hi">
//
// Another desk on the ship can add any of these, and an icon, to an app that
// hasn't got its own (see app/starscape.hoon, and Added below).
//
// What you can count on in a card:
//  - It's an ordinary page on your ship's address, already signed in. fetch and
//    EventSource reach the ship as they do in your app.
//  - Its size is the card's size, so CSS media queries choose what to show. An
//    edge n cells long is n * 92 - 12 pixels. The standard size, 2 by 2, is
//    172 by 172.
//  - prefers-color-scheme follows the person's light or dark setting.
//  - Clicking a link opens your app there, or another app if it leads to one.
//    Clicking a button presses it. Clicking a text field types in it, with the
//    caret where they clicked, and until they click elsewhere the card is an
//    ordinary page, so a form works as it should. Clicking anything else opens
//    your app.
//  - The wheel, or on a phone a finger moving up or down, scrolls what's under
//    it: a list or text that runs past the card's edge. When that's at its end,
//    the wheel goes on to the desktop.
//
// What we ask:
//  - Keep it light. Cards start two at a time, after any app that's being
//    opened, and only once they're in sight (see runCard in main.js). Until
//    then the icon shows.
//  - Use the ordinary JSON channel. We carry it over Starscape's one connection;
//    a browser only allows six. A card that holds a connection of its own gets
//    switched off, with a note in the console.

import { Line } from './line.js';

export const GUIDE = '/apps/starscape/guide.html';

// Read only as far as the end of the page's head: some apps are one big file.
async function readHead(res) {
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let head = '';
  while (!/<\/head>|<body[\s>]/i.test(head)) {
    const { value, done } = await reader.read();
    if (done) break;
    head += value;
  }
  reader.cancel().catch(() => {});
  return head;
}

const found = new Map(); // app id and version -> promise of its pages
const NONE = { card: null, settings: null, person: null };
const WHAT = { card: 'card', settings: 'page in Settings', person: 'button for people' };
const WHO = '{ship}';

// The pages an app has for Starscape, from the head of its main page: its card's
// address; its page in Settings, { url, title }; and its button for people,
// { title, at(who) }, at() giving the address for one ~ship. Each null if it has
// none.
export function findLinks(app) {
  const key = `${app.id} ${app.version} ${app.url}`;
  if (!app.url) return Promise.resolve(NONE);
  if (!found.has(key)) {
    const search = async () => {
      const res = await fetch(app.url, { headers: { accept: 'text/html' } });
      if (!res.ok) return NONE;
      const page = new DOMParser().parseFromString(await readHead(res), 'text/html');
      // where the page's own links start from, as a browser would read them
      const from = new URL(page.querySelector('base[href]')?.getAttribute('href') ?? '', res.url);
      const find = (rel, most = 40) => {
        const link = page.querySelector(`link[rel~="${rel}"]`);
        const href = link?.getAttribute('href');
        if (!href) return null;
        const url = new URL(href.replaceAll(WHO, '~zod'), from);
        if (url.origin === location.origin) return { url: url.href, href, title: link.getAttribute('title')?.trim().slice(0, most) || '' };
        console.warn(`${app.title}: its ${WHAT[rel]} has to be on the ship, not at ${url.origin}`);
        return null;
      };
      const person = find('person', 24);
      if (person && !person.href.includes(WHO)) console.warn(`${app.title}: its button for people needs ${WHO} in its address, for who it's about`);
      return {
        card: find('card')?.url ?? null,
        settings: find('settings'),
        person: person?.href.includes(WHO)
          ? { title: person.title, at: (who) => new URL(person.href.replaceAll(WHO, who), from).href }
          : null,
      };
    };
    found.set(key, search().catch(() => (found.delete(key), NONE)));
  }
  return found.get(key);
}

// What other desks add to apps, by app: { from, card, settings, person, icon },
// each null if not added; settings and person as findLinks gives them. The ship
// gives only those from a desk that's running.
export class Added extends EventTarget {
  #all = new Map();

  constructor(ship) {
    super();
    this.ship = ship;
  }

  start() {
    this.ship.subscribe('starscape', '/links', (fact) => this.#hear(fact));
  }

  // again, as a desk may have stopped
  async load() {
    this.#hear(await this.ship.scry('starscape', '/links'));
  }

  get(id) {
    return this.#all.get(id) ?? null;
  }

  #hear(fact) {
    const here = (path) => {
      if (!path) return null;
      const url = new URL(path, location.origin);
      return url.origin === location.origin ? url.href : null;
    };
    const was = JSON.stringify([...this.#all]);
    this.#all = new Map((fact?.links ?? []).map((one) => {
      const settings = here(one.settings?.url);
      const person = here(one.person?.url) && one.person.url.includes(WHO) ? one.person.url : null;
      return [one.app, {
        from: one.from,
        card: here(one.card),
        settings: settings && { url: settings, href: one.settings.url, title: one.settings.title?.trim() ?? '' },
        person: person && { title: one.person.title?.trim() ?? '', href: person, at: (who) => new URL(person.replaceAll(WHO, who), location.origin).href },
        icon: here(one.icon) && one.icon,
      }];
    }));
    if (JSON.stringify([...this.#all]) !== was) this.dispatchEvent(new Event('change'));
  }
}

// Whether an element scrolls, and has further to go that way.
function canScroll(el, dx, dy) {
  const doc = el.ownerDocument;
  const look = (node) => doc.defaultView.getComputedStyle(node);
  // the page itself scrolls unless it, or its body, says it doesn't
  const free = (axis) => el === doc.scrollingElement
    ? ![el, doc.body].some((node) => node && /hidden|clip/.test(look(node)[axis]))
    : /auto|scroll/.test(look(el)[axis]);
  const way = (axis, size, client, at, d) =>
    d !== 0 && size > client + 1 && (d < 0 ? at > 0.5 : at + client < size - 0.5) && free(axis);
  return way('overflowY', el.scrollHeight, el.clientHeight, el.scrollTop, dy) ||
    way('overflowX', el.scrollWidth, el.clientWidth, el.scrollLeft, dx);
}

// In text that can be edited, the place in it at a point: [node, offset], or null
// if the point isn't on its text (and then the caret goes at the end).
function caretAt(field, x, y) {
  const doc = field.ownerDocument;
  const at = doc.caretPositionFromPoint?.(x, y);
  const range = at ? null : doc.caretRangeFromPoint?.(x, y);
  const [node, offset] = at ? [at.offsetNode, at.offset] : range ? [range.startContainer, range.startOffset] : [];
  return node && field.contains(node) ? [node, offset] : null;
}

const PRESSED = 'a[href], button, input, textarea, select, summary, label, [role="button"], [contenteditable=""], [contenteditable="true"]';
// what you type in, as opposed to press
const TYPED = 'input:not([type="button"], [type="submit"], [type="reset"], [type="checkbox"], [type="radio"], [type="range"], [type="file"], [type="color"], [type="image"]), textarea, select, [contenteditable=""], [contenteditable="true"]';

// One card, running in a box. failed() is called if it has to stop, and visit(url)
// for a link in it, or a button that opens a page: it gives back the window.
export class Card {
  constructor(ship, app, url, box, failed, visit) {
    this.url = url;
    this.box = box;
    this.visit = visit;
    const frame = document.createElement('iframe');
    this.frame = frame;
    frame.title = app.title;
    frame.tabIndex = -1;
    frame.src = url;
    const fail = (why) => {
      if (!this.frame) return;
      this.stop();
      console.warn(`${app.title}: card switched off, ${why}. See ${GUIDE}`);
      failed();
    };
    const check = () => {
      if (this.line?.held > 0) fail('because it holds a connection of its own');
    };
    frame.onload = () => {
      try {
        const [visit] = frame.contentWindow.performance.getEntriesByType('navigation');
        if (visit?.responseStatus >= 400) return fail(`because ${url} answered ${visit.responseStatus}`);
      } catch {
        return fail('because it went to another site');
      }
      frame.classList.add('ready');
      setTimeout(check, 1000);
      this.#hear(frame.contentWindow);
    };
    box.append(frame);
    // before its page arrives
    this.line = new Line(ship, frame.contentWindow, () => setTimeout(check, 1000),
      (link) => (this.#isHere(link) ? false : visit(link)), app.id);
  }

  // a link to somewhere on the card's own page
  #isHere(link) {
    const page = (url) => url.split('#')[0];
    return page(link) === page(this.frame.contentWindow.location.href);
  }

  // A click at a point inside it. True if there was something there to click.
  press(x, y) {
    let target;
    try {
      target = this.frame.contentWindow.document.elementFromPoint(x, y)?.closest(PRESSED);
      if (target?.matches('label') && target.control) target = target.control;
    } catch {}
    if (!target || target.matches('label')) return false;
    if (target.matches('a') && !this.#isHere(target.href)) this.visit(target.href);
    else if (target.matches(TYPED)) this.#type(target, x, y);
    else target.click();
    return true;
  }

  // Scrolls what's at a point inside it, by dx and dy. True if something moved.
  scroll(x, y, dx, dy) {
    try {
      const doc = this.frame.contentWindow.document;
      let el = doc.elementFromPoint(x, y);
      while (el && el !== doc.documentElement && !canScroll(el, dx, dy)) el = el.parentElement;
      if (!el || el === doc.documentElement) el = doc.scrollingElement;
      if (!el || !canScroll(el, dx, dy)) return false;
      el.scrollBy({ left: dx, top: dy, behavior: 'instant' });
      return true;
    } catch {
      return false;
    }
  }

  // While you type, the card is yours to click in like any page. Otherwise a press
  // on it may be the start of carrying it somewhere.
  #type(field, x, y) {
    // where the click was in the text, before focusing can scroll it
    const at = field.isContentEditable && caretAt(field, x, y);
    this.box.classList.add('typing');
    this.frame.contentWindow.focus();
    field.focus({ preventScroll: true });
    if (at) field.ownerDocument.getSelection().collapse(...at);
    else if (field.isContentEditable) {
      const selection = field.ownerDocument.getSelection();
      selection.selectAllChildren(field);
      selection.collapseToEnd();
    } else try {
      field.setSelectionRange(field.value.length, field.value.length);
    } catch {} // not every field has a caret
    try {
      if (field.matches('select')) field.showPicker();
    } catch {}
  }

  #hear(win) {
    const done = () => this.box.classList.remove('typing');
    const check = () => setTimeout(() => win.document.activeElement?.matches(TYPED) || done());
    win.addEventListener('blur', done);
    win.addEventListener('click', check);
    win.addEventListener('keyup', check);
    win.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      win.document.activeElement?.blur();
      window.focus();
      done();
    });
  }

  stop() {
    this.box.classList.remove('typing');
    this.line?.close();
    this.frame?.remove();
    this.line = this.frame = null;
  }
}
