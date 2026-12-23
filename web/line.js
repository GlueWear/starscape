// One connection for every app.
//
// An app expects its own channel to the ship, and each channel holds one of the
// browser's six connections. Our windows share our origin, so before an app's
// scripts run we swap the tools it would open a channel with (fetch,
// EventSource, sendBeacon) for versions that go over Starscape's channel.
//
// The app must not be able to tell. Every app numbers its requests 1, 2, 3, so
// each request gets a fresh number on the way out and its answers get the app's
// own number back on the way in. Everything else behaves as %eyre does: a
// channel exists from its first write, reading one that doesn't is a 404, and a
// second reader replaces the first.
//
// While we're there we also listen for links. One that leads to another app on
// the ship opens that app's window here, where a browser would open a tab.

import { media } from './media.js';

const CHANNEL = /^\/~\/channel\/[^/]+$/;
const JAM = 'application/x-urb-jam';

// whether a page, or one inside it, goes by this name: links can be aimed at it
function named(win, name) {
  try {
    if (win.name === name) return true;
    for (let i = 0; i < win.frames.length; i++) if (named(win.frames[i], name)) return true;
  } catch {} // another site
  return false;
}

class Channel {
  subs = new Map(); // the app's subscription id -> ours
  #queue = [];
  #next = 0;
  #reader = null;

  constructor(win) {
    this.win = win;
  }

  emit(msg) {
    const event = { id: this.#next++, data: JSON.stringify(msg) };
    if (this.#reader) this.#reader.send(event);
    else this.#queue.push(event);
  }

  attach(reader) {
    this.#reader?.fail();
    this.#reader = reader;
    for (const event of this.#queue.splice(0)) reader.send(event);
  }

  detach(reader) {
    if (this.#reader === reader) this.#reader = null;
  }

  fail() {
    this.#reader?.fail();
    this.#reader = null;
  }
}

export class Line {
  #ship;
  #channels = new Map(); // url path -> Channel
  #direct = new Set(); // channels in a format we don't carry; left alone
  #held = 0;
  #changed;
  #visit;

  // changed() is called when the app holds more or fewer connections. visit(url,
  // page) is called for a link, before the browser follows it; page is set if the
  // link only moves a page shown inside the app. It gives back false to leave it
  // to the browser, or else the window it opened, if any.
  // owner is the app's id, for telling who uses the microphone and camera.
  constructor(ship, win, changed, visit, owner = null) {
    this.owner = owner;
    this.#ship = ship;
    this.#changed = changed;
    this.#visit = visit;
    this.win = win;
    this.#adopt(win);
    win.frameElement.addEventListener('load', () => {
      try {
        this.#listen(win);
      } catch {} // another site
    });
    ship.lines.add(this);
  }

  // connections this app holds besides ours
  get held() {
    let strangers = 0;
    const look = (win) => {
      for (let i = 0; i < win.frames.length; i++) {
        try {
          const child = win.frames[i];
          if (child.location.host !== location.host) continue;
          if (!child.__starscape) strangers++;
          look(child);
        } catch {} // another site, with connections of its own
      }
    };
    try {
      if (!this.win.__starscape) return 1; // the app reloaded itself
      look(this.win);
    } catch {}
    return this.#held + strangers;
  }

  // the shared channel was lost: let apps find out as they would their own
  reset() {
    const lost = [...this.#channels.values()];
    this.#channels.clear();
    for (const channel of lost) channel.fail();
  }

  close() {
    this.#release(() => true);
    this.#ship.lines.delete(this);
  }

  #release(test) {
    const out = [];
    for (const [path, channel] of [...this.#channels]) {
      if (test(channel)) out.push(...this.#drop(path));
    }
    if (out.length) this.#ship.put(out, true).catch(() => {});
  }

  // forget a channel, returning what the ship needs to hear about it
  #drop(path) {
    const channel = this.#channels.get(path);
    if (!channel) return [];
    this.#channels.delete(path);
    const out = [];
    for (const ours of channel.subs.values()) {
      this.#ship.unroute(ours);
      out.push({ id: this.#ship.nextId(), action: 'unsubscribe', subscription: ours });
    }
    channel.subs.clear();
    channel.fail();
    return out;
  }

  // --- writing -------------------------------------------------------------

  async #write(win, path, body, leaving) {
    let channel = this.#channels.get(path);
    if (!channel) this.#channels.set(path, (channel = new Channel(win)));
    const text = typeof body === 'string' ? body : await new Response(body).text();
    let actions;
    try {
      actions = JSON.parse(text);
      if (!Array.isArray(actions)) throw 0;
    } catch {
      return new win.Response('', { status: 400 });
    }

    const out = [];
    const routed = [];
    for (const action of actions) {
      const { id, action: kind } = action;
      if (kind === 'ack') continue; // we acknowledge for everyone
      if (kind === 'delete') {
        out.push(...this.#drop(path));
        continue;
      }
      if (kind === 'unsubscribe') {
        const ours = channel.subs.get(action.subscription);
        if (ours === undefined) continue;
        this.#ship.unroute(ours);
        channel.subs.delete(action.subscription);
        out.push({ ...action, id: this.#ship.nextId(), subscription: ours });
        continue;
      }
      const ours = this.#ship.nextId();
      if (kind === 'subscribe') channel.subs.set(id, ours);
      routed.push([id, ours]);
      this.#ship.route(ours, (msg) => {
        const last =
          msg.response === 'poke' || msg.response === 'quit' ||
          (msg.response === 'subscribe' && 'err' in msg);
        if (last) this.#forget(channel, id, ours);
        channel.emit({ ...msg, id });
      });
      out.push({ ...action, id: ours });
    }
    if (!out.length) return new win.Response(null, { status: 204 });

    const undo = () => routed.forEach(([id, ours]) => this.#forget(channel, id, ours));
    let res;
    try {
      res = await this.#ship.put(out, leaving);
    } catch {
      undo();
      throw new win.TypeError('Failed to fetch');
    }
    if (res.ok) return new win.Response(null, { status: 204 });
    undo(); // the ship takes all of a write or none of it
    return new win.Response(await res.text(), { status: res.status });
  }

  #forget(channel, id, ours) {
    this.#ship.unroute(ours);
    if (channel.subs.get(id) === ours) channel.subs.delete(id);
  }

  // --- reading -------------------------------------------------------------

  #read(win, path, signal) {
    const channel = this.#channels.get(path);
    if (!channel) return new win.Response('', { status: 404 });
    const encoder = new win.TextEncoder();
    let sink;
    let beat;
    const end = (finish) => {
      clearInterval(beat);
      channel.detach(reader);
      try {
        finish?.();
      } catch {} // already over
    };
    const stream = new win.ReadableStream({
      start: (controller) => (sink = controller),
      cancel: () => end(),
    });
    const say = (text) => sink.enqueue(encoder.encode(text));
    const reader = {
      send: ({ id, data }) => say(`id: ${id}\ndata: ${data}\n\n`),
      fail: () => end(() => sink.error(new win.TypeError('network error'))),
    };
    signal?.addEventListener('abort', () => end(() => sink.error(signal.reason)), { once: true });
    say(':\n'); // some clients wait for the first bytes
    beat = setInterval(() => say(':\n'), 20000); // and some for a pulse
    channel.attach(reader);
    return new win.Response(stream, {
      headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' },
    });
  }

  // --- links -----------------------------------------------------------------

  // Unlike the swap below, this can be done at any time, so it also covers a page
  // we were too late for.
  #listen(win) {
    const line = this;
    if (line.owner) media.watch(win, line.owner);
    if (!win.__starscapeLinks) {
      const { open } = win;
      win.open = function (url, target, features) {
        // a tab opened empty is one the app means to fill in itself
        const known = url && !/^about:/i.test(url) ? line.#leave(win, win.event, url, target || '_blank') : false;
        if (known === false) return open.apply(win, arguments);
        return /noopener|noreferrer/i.test(features) ? null : known?.frame?.contentWindow ?? null;
      };
      win.__starscapeLinks = (e) => {
        if (e.defaultPrevented || e.button !== 0) return;
        const link = e.composedPath().find((node) => /^(A|AREA)$/.test(node.nodeName) && node.href);
        if (!link || link.hasAttribute('download')) return;
        const target = link.target || win.document.querySelector('base[target]')?.target;
        if (line.#leave(win, e, link.href, target) !== false) e.preventDefault();
      };
    }
    // On the window, so an app that handles its own links has already said so.
    // Adding it again does nothing, unless a new page dropped it.
    win.addEventListener('click', win.__starscapeLinks);
  }

  // Whether a link, or window.open, is ours to follow. Anything the browser would
  // have refused, or the person asked to have in a tab, is left to the browser.
  #leave(win, event, url, target) {
    if (event instanceof win.MouseEvent) {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button === 1) return false;
    }
    if (win.navigator.userActivation?.isActive === false) return false;
    if (target && !target.startsWith('_') && named(this.win, target)) return false;
    const stays = !target || /^_(self|parent|top)$/i.test(target);
    try {
      const { href } = new URL(url, win.document.baseURI);
      // moving around inside an app that's shown inside this one
      const page = stays && win !== this.win ? win.location.pathname : null;
      return this.#visit(href, page);
    } catch {
      return false;
    }
  }

  // --- the swap --------------------------------------------------------------

  #adopt(win) {
    // A window still on its blank first page keeps what we put on it when the
    // app loads. A page that has just replaced another can be had too, but only
    // before its first script: one that already holds the real tools would end up
    // half on our channel and half on its own. Those we leave alone and count.
    try {
      this.#listen(win);
      if (win.__starscape) return;
      const { readyState } = win.document;
      const fresh = readyState === 'loading' && !win.document.querySelector('script');
      if (win.location.href !== 'about:blank' && !fresh) return;
    } catch {
      return; // another site
    }
    const line = this;
    const { fetch, EventSource } = win;
    const beacon = win.Navigator.prototype.sendBeacon;

    const channelPath = (url) => {
      try {
        const { origin, pathname } = new URL(url, win.document.baseURI);
        return origin === location.origin && CHANNEL.test(pathname) && !line.#direct.has(pathname)
          ? pathname
          : null;
      } catch {
        return null;
      }
    };

    // connections this page holds besides ours
    let held = 0;
    const hold = (change) => {
      change = Math.max(change, -held);
      held += change;
      if (change) line.#hold(change);
    };

    // once a real page is in place: look after the apps inside it
    let page = null;
    const settle = () => {
      if (win.document === page || win.location.href === 'about:blank') return;
      page = win.document;
      const adoptFrames = () => {
        for (const frame of win.document.querySelectorAll('iframe')) {
          if (frame.contentWindow) line.#adopt(frame.contentWindow);
        }
      };
      new win.MutationObserver((records) => {
        if (records.some((r) => [...r.addedNodes].some((n) => n.nodeName === 'IFRAME' || n.querySelector?.('iframe')))) {
          adoptFrames();
        }
      }).observe(page, { childList: true, subtree: true });
      adoptFrames();
      line.#listen(win);
    };
    win.__starscape = settle;
    win.frameElement?.addEventListener('load', () => win.__starscape === settle && settle());
    win.addEventListener('pagehide', () => {
      line.#release((channel) => channel.win === win);
      hold(-held);
      line.#follow(win, win.document);
    });
    settle();

    win.fetch = function (input, init) {
      settle();
      const request = input instanceof win.Request ? input : null;
      const path = channelPath(request ? request.url : input);
      if (!path) return fetch.apply(win, arguments);

      const headers = new win.Headers(init?.headers ?? request?.headers);
      const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
      const signal = init?.signal ?? request?.signal;
      if (headers.get('content-type') === JAM || headers.get('x-channel-format') === JAM) {
        line.#direct.add(path);
        line.#channels.delete(path);
        hold(1);
        return fetch.apply(win, arguments);
      }
      if (signal?.aborted) return win.Promise.reject(signal.reason);
      if (method === 'GET') return win.Promise.resolve(line.#read(win, path, signal));
      const body = init?.body ?? (request ? request.clone().blob() : '');
      const write = (data) => line.#write(win, path, data, init?.keepalive);
      return win.Promise.resolve(body instanceof win.Promise ? body.then(write) : write(body));
    };

    win.Navigator.prototype.sendBeacon = function (url, data) {
      const path = channelPath(url);
      if (!path) return beacon.apply(this, arguments);
      line.#write(win, path, data ?? '', true).catch(() => {});
      return true;
    };

    class SharedEventSource extends win.EventTarget {
      static CONNECTING = 0;
      static OPEN = 1;
      static CLOSED = 2;
      CONNECTING = 0;
      OPEN = 1;
      CLOSED = 2;
      readyState = 0;
      #channel = null;
      #reader = {
        send: ({ id, data }) =>
          this.dispatchEvent(
            new win.MessageEvent('message', { data, lastEventId: String(id), origin: location.origin })
          ),
        fail: () => {
          this.readyState = 2;
          this.dispatchEvent(new win.Event('error'));
        },
      };

      constructor(path, url, withCredentials) {
        super();
        this.url = url;
        this.withCredentials = withCredentials;
        setTimeout(() => {
          if (this.readyState === 2) return;
          this.#channel = line.#channels.get(path);
          if (!this.#channel) return this.#reader.fail();
          this.readyState = 1;
          this.dispatchEvent(new win.Event('open'));
          if (this.readyState === 1) this.#channel.attach(this.#reader);
        });
      }

      close() {
        this.readyState = 2;
        this.#channel?.detach(this.#reader);
      }
    }
    for (const type of ['open', 'message', 'error']) {
      const handlers = new WeakMap();
      Object.defineProperty(SharedEventSource.prototype, `on${type}`, {
        get() {
          return handlers.get(this) ?? null;
        },
        set(handler) {
          if (handlers.has(this)) this.removeEventListener(type, handlers.get(this));
          handlers.delete(this);
          if (typeof handler !== 'function') return;
          handlers.set(this, handler);
          this.addEventListener(type, handler);
        },
      });
    }

    win.EventSource = function (url, init) {
      settle();
      const path = channelPath(url);
      if (path) {
        return new SharedEventSource(path, new URL(url, win.document.baseURI).href, Boolean(init?.withCredentials));
      }
      // some other stream, such as Terminal's log: real, so count it
      const source = new EventSource(url, init);
      if (new URL(source.url).host !== location.host) return source;
      hold(1);
      let open = true;
      const done = () => {
        if (open && source.readyState === 2) hold(-1);
        open &&= source.readyState !== 2;
      };
      source.addEventListener('error', done);
      source.close = () => {
        EventSource.prototype.close.call(source);
        done();
      };
      return source;
    };
    win.EventSource.prototype = SharedEventSource.prototype;
    Object.assign(win.EventSource, { CONNECTING: 0, OPEN: 1, CLOSED: 2 });
  }

  // The page in this window is on its way out: reloading, or moving on. The next
  // one arrives within moments, and its scripts a moment after that. A message to
  // ourselves is the quickest way to look again, and works in hidden tabs.
  #follow(win, left) {
    const { port1, port2 } = new MessageChannel();
    const until = performance.now() + 3000;
    port1.onmessage = () => {
      try {
        if (!win.closed && win.document === left && performance.now() < until) {
          return port2.postMessage(null);
        }
        if (!win.closed && win.document !== left) {
          if (win.__starscape) win.__starscape(); // the blank first page kept ours
          else this.#adopt(win);
        }
      } catch {} // another site
      port1.close();
    };
    port2.postMessage(null);
  }

  #hold(change) {
    this.#held += change;
    this.#changed();
  }
}
