// The search box at the top: people and apps. The apps on your ship, the apps
// other people publish, and anyone by their ship's name: their Starscape says
// who they are, and apps can add a button for doing something with them.

import { $, make, icon, askFirst } from './dom.js';
import { toShip } from './names.js';
import { SLOW, LOOK_WAIT } from './ship.js';

const SHORT = 5; // rows in a section before "Show all"

// Sigils are drawn by our own ship, so they need no one else. Each is fetched
// once, and drawn in the page's colors.
const sigils = new Map(); // ~ship -> its drawing, or a promise of it
export function sigilOf(who) {
  const box = make('span', { className: 'sig' });
  box.setAttribute('aria-hidden', 'true');
  const fill = (drawing) => drawing && box.replaceChildren(document.importNode(drawing, true));
  if (!sigils.has(who)) {
    sigils.set(who, fetch(`/apps/starscape/sigil/${who}.svg`)
      .then((res) => (res.ok ? res.text() : null))
      .then((text) => {
        const drawing = text && new DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
        const good = drawing?.localName === 'svg' ? drawing : null;
        good?.removeAttribute('style');
        sigils.set(who, good);
        return good;
      })
      .catch(() => null));
  }
  const known = sigils.get(who);
  if (known instanceof Promise) known.then(fill);
  else fill(known);
  return box;
}

// someone's picture, or their sigil if there's none or it won't load
function faceOf(who, picture) {
  if (!picture) return sigilOf(who);
  const img = make('img', { src: picture, alt: '', draggable: false });
  img.onerror = () => img.replaceWith(sigilOf(who));
  return img;
}

const apps = (count) => `${count} app${count === 1 ? '' : 's'}`;

// A line under something we're waiting for. It fills by the time we stop
// waiting (wait, in ms), with a shine running along it; with no wait, the shine
// only. The panel is drawn anew on each change, so each line starts where the
// last one was, from when we started (since).
function going(since, wait) {
  const line = make('i', { className: wait ? 'going' : 'going open' });
  line.setAttribute('aria-hidden', 'true');
  line.style.setProperty('--gone', `${since - Date.now()}ms`);
  if (wait) line.style.setProperty('--wait', `${wait}ms`);
  return line;
}

export class Find {
  #who = null; // the ship whose apps are showing
  #picked = 0;
  #rows = []; // what Enter and the arrows move through
  #makers = new Map(); // the ships your apps came from -> those apps
  #more = new Set(); // sections showing all their rows
  #asking = null; // the person on show: { who, said, buttons, asked, stop }
  #shown = null; // the person drawn this time

  // hooks: apps(), publishers(): a promise of who made them, open(app), places:
  // [[name, open]], toast(text), opened(), me(): { name, picture }, lookUp(who,
  // said): a way to stop, buttons(who): a promise of [{ title, app, go }]
  constructor(ship, publishers, hooks) {
    this.ship = ship;
    this.publishers = publishers;
    this.hooks = hooks;
    this.text = $('find-text');
    publishers.addEventListener('change', () => this.draw());
    this.text.addEventListener('focus', () => this.open());
    this.text.addEventListener('input', () => {
      this.#leave();
      this.#picked = 0;
      this.#more.clear();
      this.draw();
    });
    this.text.addEventListener('keydown', (e) => {
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (e.key === 'Enter') this.#rows[this.#picked]?.click();
      if (!step) return;
      e.preventDefault();
      this.#picked = Math.max(0, Math.min(this.#rows.length - 1, this.#picked + step));
      this.#mark();
    });
    // pressing on a result leaves the keyboard with the box
    $('found').addEventListener('mousedown', (e) => e.preventDefault());
  }

  open() {
    if ($('find').classList.contains('on')) return;
    this.hooks.opened();
    this.publishers.start();
    this.hooks.publishers().then((makers) => {
      this.#makers = makers;
      this.draw();
    }).catch(console.warn);
    $('find').classList.add('on');
    this.draw();
  }

  close() {
    if (!$('find').classList.contains('on')) return;
    $('find').classList.remove('on');
    $('found').hidden = true;
    this.text.value = '';
    this.#leave();
    this.#picked = 0;
    this.#more.clear();
    this.#stopAsking();
    this.text.blur();
  }

  visit(who) {
    if (this.#who !== who) this.#leave();
    this.#who = who;
    this.#picked = 0;
    this.#more.clear();
    this.text.value = who;
    this.publishers.look(who);
    this.draw();
  }

  // done with a ship's apps: what it said is forgotten
  #leave() {
    if (this.#who) this.publishers.forget(this.#who);
    this.#who = null;
  }

  // what the app says about itself, from its publisher's docket, then our word on it
  async install(app) {
    const site = /^https?:\/\//.test(app.website ?? '') &&
      make('a', { href: app.website, target: '_blank', rel: 'noopener', textContent: app.website.replace(/^https?:\/\/|\/$/g, '') });
    const facts = { Version: app.version, Website: site, License: app.license, Desk: `%${app.id}` };
    const sure = await askFirst(
      make('header', {}, icon(app), make('h2', { textContent: app.title })),
      `It comes from ${app.from}, who can also update it. Apps can read and change anything on your ship, so only get them from people you trust.`,
      'Get it', false,
      [...(app.info?.trim() ? [make('p', { className: 'about', textContent: app.info.trim() })] : []),
        make('dl', {}, ...Object.entries(facts).filter(([, value]) => value).flatMap(([name, value]) => [
          make('dt', { textContent: name }), make('dd', {}, value)]))]
    );
    if (!sure) return;
    try {
      await this.publishers.install(app);
      this.hooks.toast(`Installing ${app.title}. It will show up in your bar.`);
    } catch {
      this.hooks.toast(`Your ship couldn’t install ${app.title}.`);
    }
  }

  draw() {
    if (!$('find').classList.contains('on')) return;
    const query = this.text.value.trim().toLowerCase();
    this.#shown = null;
    const sections = this.#who ? this.#published(this.#who)
      : query ? this.#search(query)
      : this.#start();
    // stop asking about someone no longer on show
    if (this.#asking && this.#asking.who !== this.#shown) this.#stopAsking();
    const { scrollTop } = $('found');
    $('found').replaceChildren(...sections.filter(([, rows]) => rows.length).flatMap(([name, rows]) =>
      [...(name ? [make('h2', { textContent: name })] : []), ...this.#fold(name, rows)]));
    $('found').hidden = false;
    $('found').scrollTop = scrollTop;
    this.#rows = [...$('found').querySelectorAll('button')];
    this.#picked = Math.max(0, Math.min(this.#picked, this.#rows.length - 1));
    this.#mark();
  }

  #mark() {
    this.#rows.forEach((row, i) => row.classList.toggle('picked', i === this.#picked));
    this.#rows[this.#picked]?.scrollIntoView({ block: 'nearest' });
  }

  // a long section shows its first few, and a button for the rest
  #fold(name, rows) {
    if (!name || rows.length <= SHORT + 1 || this.#more.has(name)) return rows;
    const all = make('button', { className: 'all', textContent: `Show all ${rows.length}` });
    all.onclick = () => {
      this.#more.add(name);
      this.draw();
    };
    return [...rows.slice(0, SHORT), all];
  }

  // --- what it finds ---------------------------------------------------------

  #start() {
    return [
      ['', [make('p', { textContent: 'Type the name of an app, or a ship’s name to see who it is and what it publishes.' })]],
      // most of your apps first
      ['Publishers of your apps', [...this.#makers].sort(([a, x], [b, y]) => y.length - x.length || a.localeCompare(b)).map(([who]) => this.#ship(who))],
      ['Other publishers', this.#known().filter((who) => !this.#makers.has(who)).map((who) => this.#ship(who))],
    ];
  }

  #search(typed) {
    // a ~ or a dash says it's a ship they're after; neither is needed
    const query = typed.replace(/^~/, '');
    const ship = toShip(query);
    const wantsShip = query !== typed || query.includes('-');
    // a whole name, unless it's three letters that could be any word
    const person = ship && (wantsShip || query.length >= 6) ? ship : null;
    const score = ({ title, id }) => {
      const name = title.toLowerCase();
      return name.startsWith(query) ? 0 : name.includes(query) || id.includes(query) ? 1 : 2;
    };
    const match = (list) => list.filter((app) => score(app) < 2).sort((a, b) => score(a) - score(b));
    const ours = query === typed ? match(this.hooks.apps()) : [];
    const places = query === typed ? this.hooks.places.filter(([name]) => name.toLowerCase().startsWith(query)) : [];
    const theirs = query === typed ? match(this.publishers.apps()).filter((app) => !this.#installed(app)) : [];
    const known = [...new Set([...this.#makers.keys(), ...this.#known()])].sort()
      .filter((who) => who !== person && (query === typed ? who.includes(query) : who.startsWith(typed)));
    if (ship && !person && !known.includes(ship)) known.unshift(ship);
    const people = known.map((who) => this.#ship(who));
    const first = ours.length && score(ours[0]) === 0;
    const rows = ours.map((app) => this.#app(app));
    const spots = places.map(([name, go]) => make('button', { className: 'plain', textContent: name, onclick: go }));
    const none = !person && !rows.length && !spots.length && !theirs.length && !people.length;
    const nothing = wantsShip ? 'Keep typing the ship’s name.' : 'Nothing by that name. To find someone, type their ship’s whole name.';
    return [
      ['', person ? [this.#person(person)] : []],
      ['People', wantsShip ? people : []],
      ['On your ship', first ? [...rows, ...spots] : [...spots, ...rows]],
      ['You can get', theirs.map((app) => this.#app(app))],
      ['People', wantsShip ? [] : people],
      ['', none ? [make('p', { textContent: nothing })] : []],
    ];
  }

  #published(who) {
    const list = this.publishers.apps(who);
    const listed = this.publishers.listed(who);
    const own = who === `~${this.ship.name}`;
    const status = this.publishers.status(who);
    const details = status === 'known' && this.publishers.waiting(who);
    const note = {
      asking: 'Asking for its apps…',
      slow: 'It hasn’t sent its apps yet. It may be offline, or it may not publish any.',
      known: details ? 'Getting the details…' : listed || list.length ? '' : 'Doesn’t publish any apps.',
    }[status];
    const line = status === 'asking' ? [going(this.publishers.asked(who), SLOW)]
      : details ? [going(this.publishers.asked(who), 0)] : [];
    return [
      ['', [this.#person(who)]],
      [list.length ? 'Apps it publishes' : '', list.map((app) => this.#app(app))],
      ['', note && !own ? [make('p', { textContent: note }), ...line] : []],
      ['', own && !list.length ? [make('p', { textContent: 'That’s your own ship. Your apps are in the bar and the star’s list.' })] : []],
    ];
  }

  #known() {
    return [...this.publishers.ships].filter(([, list]) => list.length).map(([who]) => who).sort();
  }

  // ours for the same desk, whoever it came from
  #installed(app) {
    return this.hooks.apps().find((other) => other.id === app.id);
  }

  #app(app) {
    const ours = app.from ? this.#installed(app) : app;
    const does = !ours ? 'Get' : { installing: 'Installing', starting: 'Starting', paused: 'Suspended', broken: 'Failed' }[ours.state] ?? 'Open';
    const row = make('button', { title: app.info ?? '' }, icon(app),
      make('div', {}, make('b', { textContent: app.title }), make('small', { textContent: app.info ?? '' })),
      make('span', { textContent: does }));
    row.onclick = () => (ours ? this.hooks.open(ours) : this.install(app));
    return row;
  }

  // a ship, in a list: its sigil, its name, and how many apps
  #ship(who) {
    const ours = this.#makers.get(who);
    const count = ours?.length ?? this.publishers.apps(who).length;
    const row = make('button', { className: 'who' }, sigilOf(who), make('b', { textContent: who }),
      make('span', { textContent: count ? apps(count) : '' }));
    if (ours) row.title = `Your apps from ${who}: ${ours.map((app) => app.title).join(', ')}`;
    row.onclick = () => this.visit(who);
    return row;
  }

  // --- people ----------------------------------------------------------------

  // Someone, as their ship says now: their picture and name, then a button from
  // each app that has one for people, and their apps
  #person(who) {
    this.#shown = who;
    const own = who === `~${this.ship.name}`;
    if (this.#asking?.who !== who) this.#ask(who, own);
    const { said, buttons } = this.#asking;
    const name = said?.name ?? '';
    const note = own ? 'You' : !said ? 'Asking…' : said.quiet ? 'Didn’t answer. It may be offline, or not have Starscape.' : '';
    const shown = (buttons ?? []).map(({ title, app, go }) => {
      const button = make('button', {}, icon(app), make('span', { textContent: title }));
      button.onclick = go;
      return button;
    });
    if (this.#who !== who) {
      const count = this.publishers.apps(who).length;
      const button = make('button', {}, make('span', { textContent: count ? apps(count) : 'Apps' }));
      button.onclick = () => this.visit(who);
      shown.push(button);
    }
    return make('div', { className: 'person' },
      make('span', { className: 'face' }, faceOf(who, said?.picture)),
      make('div', {},
        make('b', { textContent: name || who }),
        make('small', { textContent: [name ? who : '', note].filter(Boolean).join(' · ') })),
      ...(!own && !said ? [going(this.#asking.asked, LOOK_WAIT)] : []),
      ...(shown.length ? [make('div', { className: 'acts' }, ...shown)] : []));
  }

  // Each time someone is shown, their ship is asked again. Nothing is kept.
  #ask(who, own) {
    this.#stopAsking();
    const asking = { who, said: own ? this.hooks.me() : null, buttons: null, asked: Date.now(), stop: () => {} };
    this.#asking = asking;
    const heard = (what) => (answer) => {
      if (this.#asking !== asking) return;
      asking[what] = answer;
      this.draw();
    };
    if (!own) asking.stop = this.hooks.lookUp(who, heard('said'));
    this.hooks.buttons(who).then(heard('buttons')).catch(console.warn);
  }

  #stopAsking() {
    this.#asking?.stop();
    this.#asking = null;
  }
}
