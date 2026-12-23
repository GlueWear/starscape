// Which apps are using the microphone, the camera or the screen right now.
//
// Starscape sees it happen in its own windows and cards, so no app has to say.
// Each page that loads in one gets its getUserMedia and getDisplayMedia watched
// (see line.js), and what they hand out is followed until it ends. An app opened
// in a browser tab of its own is the browser's to show.

export const MEDIA = {
  microphone: '<path d="M10 2.8a2.5 2.5 0 0 0-2.5 2.5v4.4a2.5 2.5 0 0 0 5 0V5.3A2.5 2.5 0 0 0 10 2.8zM5 9.6a5 5 0 0 0 10 0M10 14.6v2.6"/>',
  camera: '<path d="M2.8 5.8h10.4v8.4H2.8zM13.2 9.1l4-2.4v6.6l-4-2.4"/>',
  screen: '<path d="M2.8 3.8h14.4v9.4H2.8zM7.2 16.5h5.6M10 13.2v3.3"/>',
};

class Media extends EventTarget {
  #live = new Set(); // { track, owner, kind, win, doc }
  #timer = null;
  #shown = '[]';

  // [{ app, kinds }], kinds in the order of MEDIA
  get using() {
    const by = new Map();
    for (const { owner, kind } of this.#live) by.set(owner, new Set([...(by.get(owner) ?? []), kind]));
    return [...by].map(([app, kinds]) => ({ app, kinds: Object.keys(MEDIA).filter((kind) => kinds.has(kind)) }));
  }

  // for each page that loads in a window or a card; owner is the app's id
  watch(win, owner) {
    try {
      if (win.__starscapeMedia || !win.MediaDevices) return;
      win.__starscapeMedia = true;
      const media = this;
      const wrap = (name, kindOf) => {
        const real = win.MediaDevices.prototype[name];
        if (typeof real !== 'function') return;
        win.MediaDevices.prototype[name] = function () {
          const asked = real.apply(this, arguments);
          asked.then((stream) => {
            for (const track of stream.getTracks()) media.#keep(track, owner, kindOf(track), win);
          }, () => {});
          return asked;
        };
      };
      wrap('getUserMedia', (track) => (track.kind === 'audio' ? 'microphone' : 'camera'));
      wrap('getDisplayMedia', () => 'screen');
      // a copy keeps the device on after the first is stopped
      const { clone } = win.MediaStreamTrack.prototype;
      win.MediaStreamTrack.prototype.clone = function () {
        const copy = clone.apply(this, arguments);
        const known = [...media.#live].find((one) => one.track === this);
        if (known) media.#keep(copy, known.owner, known.kind, known.win);
        return copy;
      };
    } catch {} // another site
  }

  #keep(track, owner, kind, win) {
    if (track.readyState !== 'live') return;
    let doc = null;
    try {
      doc = win.document;
    } catch {}
    this.#live.add({ track, owner, kind, win, doc });
    track.addEventListener('ended', () => this.#check());
    this.#timer ??= setInterval(() => this.#check(), 1000);
    this.#check();
  }

  // A track ends when the app stops it or the device goes away, and with its
  // page: when it reloads, moves on, or its window closes.
  #check() {
    for (const one of this.#live) {
      let over = one.track.readyState !== 'live';
      try {
        over ||= one.win.closed || one.win.document !== one.doc || !one.win.frameElement?.isConnected;
      } catch {
        over = true;
      }
      if (over) this.#live.delete(one);
    }
    if (!this.#live.size) {
      clearInterval(this.#timer);
      this.#timer = null;
    }
    const shown = JSON.stringify(this.using);
    if (shown === this.#shown) return;
    this.#shown = shown;
    this.dispatchEvent(new Event('change'));
  }
}

export const media = new Media();
