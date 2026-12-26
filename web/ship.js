// The ship. Every request Starscape makes goes through this file, over one
// live connection, however many windows are open.

const pause = (ms) => new Promise((done) => setTimeout(done, ms));

export class Ship extends EventTarget {
  name = null;
  status = 'connecting'; // connecting | live | lost | signed-out
  lines = new Set(); // apps sharing this connection, see line.js
  #subs = new Set(); // our own subscriptions, { app, path, onFact }
  #routes = new Map(); // request id -> who hears the answers
  #nextId = 1;
  #url = null;
  #events = null;
  #retries = 0;
  #heard = -1; // last event received
  #acked = -1; // and last acknowledged
  #acking = null;

  async start() {
    const text = await (await fetch('/session.js')).text();
    this.name = text.match(/window\.ship = "([a-z-]+)"/)?.[1] ?? null;
    addEventListener('pagehide', () => this.#close(true));
    addEventListener('pageshow', (e) => e.persisted && this.#reopen());
  }

  async scry(app, path) {
    const res = await fetch(`/~/scry/${app}${path}.json`);
    if (res.status === 403) this.#setStatus('signed-out');
    if (!res.ok) throw new Error(`${app}${path} answered ${res.status}`);
    return res.json();
  }

  // runs one of %base's threads, and gives back what it found
  async thread(name, mark) {
    const res = await fetch(`/spider/base/noun/${name}/${mark}.json`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '""' });
    if (!res.ok) throw new Error(`${name} answered ${res.status}`);
    return res.json();
  }

  // onFact gets each update. 'resync' fires after a lost connection, when
  // updates may have been missed and data should be read again.
  subscribe(app, path, onFact) {
    const sub = { app, path, onFact };
    this.#subs.add(sub);
    this.#watch(sub);
  }

  // One that ends by itself: onFact gets each update, and onEnd is called once
  // it's over, unless it was stopped. Nothing asks it again after a lost
  // connection. Gives back a way to stop it.
  watchOnce(app, path, onFact, onEnd = () => {}) {
    const id = this.nextId();
    let over = false;
    const end = () => {
      if (over) return;
      over = true;
      this.unroute(id);
      onEnd();
    };
    this.route(id, (msg) => {
      if (msg.response === 'diff') onFact(msg.json);
      if (msg.response === 'quit' || (msg.response === 'subscribe' && msg.err)) end();
    });
    this.put([{ id, action: 'subscribe', ship: this.name, app, path }])
      .then((res) => res.ok || end())
      .catch(() => end());
    return () => {
      if (over) return;
      over = true;
      this.unroute(id);
      this.put([{ id: this.nextId(), action: 'unsubscribe', subscription: id }]).catch(() => {});
    };
  }

  // resolves once the app has taken it
  async poke(app, mark, json) {
    const id = this.nextId();
    const answer = new Promise((done, fail) =>
      this.route(id, (msg) => {
        this.unroute(id);
        if (msg.err) fail(new Error(`${app} refused ${mark}`));
        else done();
      })
    );
    answer.catch(() => {}); // it can come before we're back to wait for it
    const res = await this.put([{ id, action: 'poke', ship: this.name, app, mark, json }]);
    if (!res.ok) {
      this.unroute(id);
      throw new Error(`${app} refused ${mark}: ${res.status}`);
    }
    return answer;
  }

  async #watch(sub) {
    const id = this.nextId();
    this.route(id, (msg) => {
      if (msg.response === 'diff') sub.onFact(msg.json);
      if (msg.response === 'quit') {
        this.unroute(id);
        setTimeout(() => this.#watch(sub), 500);
      }
      if (msg.response === 'subscribe' && msg.err) {
        this.unroute(id);
        this.#subs.delete(sub);
        console.warn(`${sub.app}${sub.path} refused the subscription`, msg.err);
      }
    });
    const action = { id, action: 'subscribe', ship: this.name, app: sub.app, path: sub.path };
    const res = await this.put([action]).catch(() => null);
    if (!res?.ok) this.#reopen();
  }

  // --- the channel, for us and for every line --------------------------------

  nextId() {
    return this.#nextId++;
  }
  route(id, hear) {
    this.#routes.set(id, hear);
  }
  unroute(id) {
    this.#routes.delete(id);
  }

  async put(actions, leaving = false) {
    if (this.#reopening) throw new TypeError('Failed to fetch'); // between channels
    this.#url ??= `/~/channel/${Math.floor(Date.now() / 1000)}-${crypto
      .getRandomValues(new Uint32Array(1))[0]
      .toString(16)}`;
    const url = this.#url;
    const res = await fetch(url, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(actions),
      keepalive: leaving,
    });
    if (res.status === 403) this.#setStatus('signed-out');
    if (res.ok && url === this.#url && !this.#events) this.#listen(url);
    return res;
  }

  #listen(url) {
    const events = new EventSource(url);
    this.#events = events;
    events.onopen = () => {
      this.#retries = 0;
      this.#setStatus('live');
    };
    events.onmessage = (e) => {
      this.#ack(Number(e.lastEventId));
      const msg = JSON.parse(e.data);
      this.#routes.get(msg.id)?.(msg);
    };
    events.onerror = () => {
      if (events !== this.#events) return;
      if (events.readyState === EventSource.CLOSED) this.#reopen();
      else this.#setStatus('lost');
    };
  }

  // One acknowledgement covers everything before it. Not only on a timer:
  // browsers slow those in hidden tabs, and the ship drops subscriptions that
  // fall 50 behind.
  #ack(eventId) {
    this.#heard = eventId;
    if (eventId - this.#acked >= 20) return this.#sendAck();
    this.#acking ??= setTimeout(() => this.#sendAck(), 200);
  }

  #sendAck() {
    clearTimeout(this.#acking);
    this.#acking = null;
    this.#acked = this.#heard;
    this.put([{ id: this.nextId(), action: 'ack', 'event-id': this.#heard }]).catch(() => {});
  }

  #close(leaving = false) {
    clearTimeout(this.#acking);
    this.#acking = null;
    if (this.#url && leaving) {
      this.put([{ id: this.nextId(), action: 'delete' }], true).catch(() => {});
    }
    this.#events?.close();
    this.#events = null;
    this.#url = null;
    this.#heard = this.#acked = -1;
  }

  #reopening = false;
  async #reopen() {
    if (this.#reopening || this.status === 'signed-out') return;
    this.#reopening = true;
    this.#close();
    if (this.status === 'live') this.#setStatus('lost');
    await pause(Math.min(15000, 500 * 2 ** this.#retries++));
    this.#reopening = false;
    this.#routes.clear();
    for (const line of this.lines) line.reset();
    for (const sub of this.#subs) this.#watch(sub);
    this.dispatchEvent(new Event('resync'));
  }

  #setStatus(status) {
    if (status === this.status) return;
    this.status = status;
    this.dispatchEvent(new Event('status'));
  }
}

// --- what's installed, from %docket --------------------------------------

const hexColor = (ux) =>
  '#' + String(ux).replace(/^0x/, '').replaceAll('.', '').padStart(6, '0').slice(-6);

function toApp(desk, charge) {
  const state = Object.keys(charge.chad ?? {})[0];
  const site = charge.href?.site;
  return {
    id: desk,
    title: charge.title?.trim() || desk,
    info: charge.info,
    version: charge.version,
    license: charge.license,
    website: charge.website,
    color: hexColor(charge.color),
    image: charge.image || null,
    docketImage: charge.image || null, // image may be another's (see Apps)
    url: site ?? `/apps/${charge.href?.glob?.base}/`,
    routed: !site, // glob apps take a deep link after their base url
    state: { install: 'installing', suspend: 'paused', hung: 'broken' }[state] ?? 'ready',
    error: state === 'hung' ? charge.chad.hung : null,
  };
}

export class Apps extends EventTarget {
  all = new Map();
  // an icon another desk gives an app, or null (see main.js)
  iconFor = () => null;

  constructor(ship) {
    super();
    this.ship = ship;
  }

  async start() {
    await this.load();
    this.ship.subscribe('docket', '/charges', (fact) => this.#update(fact));
    this.ship.addEventListener('resync', () => this.load().catch(console.warn));
  }

  async load() {
    this.#update(await this.ship.scry('docket', '/charges'));
  }

  #update(fact) {
    if (fact.initial) {
      this.all = new Map(
        Object.entries(fact.initial).map(([desk, charge]) => [desk, toApp(desk, charge)])
      );
    }
    const added = fact['add-charge'];
    if (added) this.all.set(added.desk, toApp(added.desk, added.charge));
    if (fact['del-charge']) this.all.delete(fact['del-charge']);
    this.all.delete('starscape');
    this.redress();
  }

  // each app's icon again, after what's given has changed
  redress() {
    for (const app of this.all.values()) app.image = this.iconFor(app) ?? app.docketImage;
    this.dispatchEvent(new Event('change'));
  }

  suspend(id) {
    return this.ship.poke('hood', 'kiln-suspend', id);
  }
  unsuspend(id) {
    return this.ship.poke('hood', 'kiln-revive', id);
  }
  uninstall(id) {
    return this.ship.poke('docket', 'docket-uninstall', id);
  }
  // where every desk came from and what it's waiting for, apps and otherwise
  desks() {
    return this.ship.scry('hood', '/kiln/pikes');
  }
  async desk(id) {
    return (await this.desks())[id] ?? null;
  }
  // keeps a desk up to date with another ship's, in place of the one it followed.
  // What a ship passes on as its system is in %kids
  follow(id, who, as = id) {
    const system = id === 'base';
    return this.ship.poke('hood', system ? 'kiln-install' : 'kiln-sync', { local: id, ship: who, desk: system ? 'kids' : as });
  }
  unfollow(id, from) {
    return this.ship.poke('hood', 'kiln-unsync', { local: id, ship: from.ship, desk: from.desk });
  }
  // every ship you have an app from, and which: ~ship -> [app]
  async publishers() {
    const desks = await this.desks();
    const from = new Map();
    for (const app of this.list()) {
      const who = desks[app.id]?.sync?.ship;
      if (who && who !== `~${this.ship.name}`) from.set(who, [...(from.get(who) ?? []), app]);
    }
    return from;
  }

  list() {
    return [...this.all.values()].sort((a, b) => a.title.localeCompare(b.title));
  }
}

// --- settings kept on the ship, from %settings -------------------------------
// Landscape keeps its own there, under its name. We use those for what we have in
// common, and keep some under our own name.

export class Shared extends EventTarget {
  #desks = { landscape: {}, starscape: {} };

  constructor(ship) {
    super();
    this.ship = ship;
  }

  async start() {
    await this.load();
    for (const desk of Object.keys(this.#desks)) {
      this.ship.subscribe('settings', `/desk/${desk}`, (fact) => this.#hear(fact['settings-event']));
    }
    this.ship.addEventListener('resync', () => this.load().catch(console.warn));
  }

  async load() {
    await Promise.all(Object.keys(this.#desks).map(async (desk) => {
      this.#desks[desk] = (await this.ship.scry('settings', `/desk/${desk}`)).desk;
    }));
    this.dispatchEvent(new Event('change'));
  }

  #hear(event) {
    const [kind, { desk, 'bucket-key': bucket, 'entry-key': key, value, bucket: whole }] = Object.entries(event)[0];
    const all = this.#desks[desk];
    if (kind === 'put-entry') all[bucket] = { ...all[bucket], [key]: value };
    if (kind === 'del-entry') delete all[bucket]?.[key];
    if (kind === 'put-bucket') all[bucket] = whole;
    if (kind === 'del-bucket') delete all[bucket];
    this.dispatchEvent(new Event('change'));
  }

  get(bucket, key, desk = 'landscape') {
    return this.#desks[desk]?.[bucket]?.[key];
  }

  // shows at once, and goes back if the ship doesn't take it
  async set(bucket, key, value, desk = 'landscape') {
    const was = this.get(bucket, key, desk);
    const show = (now) => this.#hear({ 'put-entry': { desk, 'bucket-key': bucket, 'entry-key': key, value: now } });
    show(value);
    try {
      await this.ship.poke('settings', 'settings-event', { 'put-entry': { desk, 'bucket-key': bucket, 'entry-key': key, value } });
    } catch (err) {
      show(was);
      throw err;
    }
  }
}

// --- notifications, from %hark ---------------------------------------------
// %hark keeps every one it's ever had, read or not. Clearing them is ours: we note
// the time of the latest, on the ship, and leave out everything up to it. The bell
// lists what's left from the apps you hear from there; an app's icon counts all of
// its own that are unread, as clearing the bell marks what it shows as read.

export class Notices extends EventTarget {
  #all = [];
  shows = () => true; // whether the bell lists what a desk sends

  constructor(ship, shared) {
    super();
    this.ship = ship;
    this.shared = shared;
    shared.addEventListener('change', () => this.dispatchEvent(new Event('change')));
  }

  get list() {
    const cleared = Number(this.shared.get('notices', 'cleared', 'starscape') ?? 0);
    return this.#all.filter((notice) => notice.time > cleared && this.shows(notice.desk));
  }

  // every desk that has sent one, or one that's unread within the last so many milliseconds
  desks(within = Infinity) {
    const since = Date.now() - within;
    return [...new Set(this.#all.filter((notice) => within === Infinity || (notice.unread && notice.time > since)).map((notice) => notice.desk))];
  }

  async start() {
    await this.load();
    this.ship.subscribe('hark', '/ui', () => this.load().catch(console.warn));
    this.ship.addEventListener('resync', () => this.load().catch(console.warn));
  }

  async load() {
    const skeins = await this.ship.scry('hark', '/all/skeins');
    this.#all = skeins
      .map((skein) => ({
        id: skein.top.id,
        desk: skein.top.rope.desk,
        rope: skein.top.rope,
        link: skein.top.wer,
        time: skein.time,
        count: skein.count,
        unread: skein.unread,
        text: skein.top.con.map((part) => part.ship ?? part.emph ?? part).join(''),
      }))
      .sort((a, b) => b.time - a.time);
    this.dispatchEvent(new Event('change'));
  }

  // on the bell, or with a desk, on its icon
  unread(desk) {
    return (desk ? this.#all.filter((notice) => notice.desk === desk) : this.list).filter((notice) => notice.unread).length;
  }

  // a notification is read once you've been to the app it came from
  seen(desk) {
    this.#read(this.#all.filter((notice) => notice.unread && notice.desk === desk));
  }
  seenOne(notice) {
    if (notice.unread) this.#read([notice]);
  }
  seenAll() {
    this.#read(this.list.filter((notice) => notice.unread));
  }
  async clear() {
    const [latest] = this.list;
    if (!latest) return;
    this.seenAll();
    await this.shared.set('notices', 'cleared', String(latest.time), 'starscape');
  }

  #read(list) {
    if (!list.length) return;
    for (const notice of list) {
      notice.unread = false;
      this.ship.poke('hark', 'hark-action', { 'saw-rope': notice.rope }).catch(console.warn);
    }
    this.dispatchEvent(new Event('change'));
  }
}

// --- what other ships publish ------------------------------------------------
// Ships your ship already follows, from Landscape say, are listed by %treaty.
// Any other is asked when you look at it, through Starscape, and nothing is
// kept: look somewhere else and it's forgotten. Getting one of its apps asks
// your %treaty for that app alone, since %docket installs from what it knows.

export class Publishers extends EventTarget {
  ships = new Map(); // ~ship -> the apps it says it has, as '~ship/desk', for ships your ship follows
  #apps = new Map(); // '~ship/desk' -> app, for those
  #looking = new Map(); // ~ship -> { keys, apps, asked, ended, stop }: one you're looking at now
  #started = false;

  constructor(ship) {
    super();
    this.ship = ship;
  }

  start() {
    if (this.#started) return;
    this.#started = true;
    this.ship.subscribe('treaty', '/allies', (fact) => {
      if (fact.ini) this.ships = new Map(Object.entries(fact.ini));
      if (fact.add) this.ships.set(fact.add, []);
      if (fact.del) this.ships.delete(fact.del);
      if (fact.new) this.ships.set(fact.new.ship, fact.new.alliance);
      this.#changed();
    });
    this.ship.subscribe('treaty', '/treaties', (fact) => {
      for (const treaty of Object.values(fact.ini ?? {})) this.#take(treaty);
      if (fact.add) this.#take(fact.add);
      if (fact.del) this.#apps.delete(fact.del);
      this.#changed();
    });
  }

  #take(treaty) {
    const key = `${treaty.ship}/${treaty.desk}`;
    this.#apps.set(key, { ...toApp(treaty.desk, treaty), key, from: treaty.ship });
  }

  #changed() {
    this.dispatchEvent(new Event('change'));
  }

  look(who) {
    if (this.ships.get(who)?.length || this.#looking.has(who)) return;
    const looking = { keys: null, heard: 0, apps: new Map(), asked: Date.now(), ended: false, stop: () => {} };
    this.#looking.set(who, looking);
    setTimeout(() => this.#changed(), SLOW);
    looking.stop = this.ship.watchOnce('starscape', `/published/${who}`, (fact) => {
      if (Array.isArray(fact?.alliance)) {
        looking.keys = fact.alliance.filter((key) => typeof key === 'string');
        looking.heard = Date.now();
        setTimeout(() => this.#changed(), SLOW);
      }
      const treaty = fact?.treaty;
      const key = treaty && `${treaty.ship}/${treaty.desk}`;
      if (key && looking.keys?.includes(key)) looking.apps.set(key, { ...toApp(treaty.desk, treaty), key, from: treaty.ship });
      this.#changed();
    }, () => {
      looking.ended = true;
      this.#changed();
    });
  }

  // stop looking at a ship, and forget what it said
  forget(who) {
    this.#looking.get(who)?.stop();
    this.#looking.delete(who);
  }

  // when we started asking a ship
  asked(who) {
    return this.#looking.get(who)?.asked ?? Date.now();
  }

  // asking | slow | known
  status(who) {
    const looking = this.#looking.get(who);
    if (!looking || looking.keys) return 'known';
    return looking.ended || Date.now() - looking.asked >= SLOW ? 'slow' : 'asking';
  }

  // how many apps a ship says it has, details or not
  listed(who) {
    return this.#looking.get(who)?.keys?.length ?? this.ships.get(who)?.length ?? 0;
  }

  // whether more of a ship's apps may still come: one that hasn't answered
  // in a while isn't waited for
  waiting(who) {
    const looking = this.#looking.get(who);
    if (looking && Date.now() - looking.heard >= SLOW) return false;
    return this.listed(who) > this.apps(who).length;
  }

  // everything published by a ship, or by every ship your ship follows
  apps(who = null) {
    const looking = who && this.#looking.get(who);
    const list = looking ? [...looking.apps.values()]
      : (who ? this.ships.get(who) ?? [] : [...this.ships.values()].flat()).map((key) => this.#apps.get(key)).filter(Boolean);
    return list.sort((a, b) => a.title.localeCompare(b.title));
  }

  async install(app) {
    if (!this.#apps.has(app.key)) await this.#ask(app.key);
    return this.ship.poke('docket', 'docket-install', app.key);
  }

  // your %treaty, asked for one app, fetches it and keeps it, as installing needs
  #ask(key, wait = 30000) {
    return new Promise((done, fail) => {
      const timer = setTimeout(() => {
        stop();
        fail(new Error(`${key} didn't answer`));
      }, wait);
      const stop = this.ship.watchOnce('treaty', `/treaty/${key}`, () => {
        clearTimeout(timer);
        stop();
        done();
      }, () => {
        clearTimeout(timer);
        fail(new Error(`${key} didn't answer`));
      });
    });
  }
}
export const SLOW = 8000; // how long a ship gets to say what it publishes

// --- you --------------------------------------------------------------------
// Your name, picture and bio, kept by Starscape, where other apps can read them
// (the guide's #profile) and other people's Starscape can ask for them. With
// Tlon here it's Tlon's profile: Starscape follows it, and a change made here
// is made in Tlon first.

const OURS = '/apps/starscape/picture/';

// a picture's address as we keep it: ours without the ship's address in front,
// since that changes with where Starscape is opened, and anything odd dropped
function kept(link) {
  if (!link) return '';
  try {
    const url = new URL(link, location.origin);
    if (url.pathname.startsWith(OURS)) return url.pathname;
    return /^https?:$/.test(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
}

// Tlon won't show a picture at a name without a dot, like localhost (its check
// wants a real domain), and no one else could reach one there anyway. From such
// a name, Tlon gets the path alone, which it looks up on this ship.
const dotless = (host) => !host.includes('.') && !host.startsWith('[');
function forTlon(picture) {
  const url = new URL(picture, location.origin);
  return url.origin === location.origin && dotless(location.hostname) ? url.pathname : url.href;
}
// one of ours that Tlon was given at such a name, and so doesn't show
function unshown(avatar) {
  try {
    const url = new URL(avatar);
    return url.pathname.startsWith(OURS) && dotless(url.hostname);
  } catch {
    return false;
  }
}

export class Me extends EventTarget {
  name = '';
  picture = ''; // an address, or nothing
  bio = '';
  set = false; // whether one has been saved here yet
  tlon = false; // whether it's kept with Tlon's profile
  here = false; // whether Starscape has told us yet

  constructor(ship) {
    super();
    this.ship = ship;
  }

  start() {
    // after a lost connection this is asked again, and says it all again
    this.ship.subscribe('starscape', '/profile', (fact) => fact.profile && this.#take(fact.profile));
  }

  #take(profile) {
    this.name = profile.name;
    this.picture = profile.picture;
    this.bio = profile.bio ?? '';
    this.set = profile.set;
    this.tlon = Boolean(profile.tlon);
    this.here = true;
    this.dispatchEvent(new Event('change'));
  }

  // changes: any of name, picture and bio. Tlon is asked first, since it may
  // refuse (a name with a ship's name in it), and then nothing changes. It gets
  // the name and bio each time, so what it lacked is filled in. The picture's
  // address has the one Starscape is open at, so Tlon gets it when it changes,
  // when Tlon has none, or when Tlon's is one of ours it can't show. A Tlon that
  // doesn't answer a read, like a suspended one, would hold on to the change
  // without a word, so it isn't sent one.
  async save(changes) {
    const picture = 'picture' in changes ? kept(changes.picture) : undefined;
    const now = this.tlon ? await this.ship.scry('contacts', '/v1/self').catch(() => null) : null;
    if (now) {
      try {
        const fix = !now.avatar || unshown(now.avatar.value);
        const avatar = picture ?? (this.picture && fix ? this.picture : undefined);
        await this.#pokeTlon({ name: changes.name ?? this.name, bio: changes.bio ?? this.bio, picture: avatar });
      } catch (err) {
        throw Object.assign(err, { tlon: true });
      }
    }
    await this.#poke(picture === undefined ? changes : { ...changes, picture });
  }

  // Tlon's %contacts: each field tagged with its kind; null takes one away
  #pokeTlon({ name, bio, picture }) {
    const text = (value) => (value ? { type: 'text', value } : null);
    const self = { nickname: text(name), bio: text(bio) };
    if (picture !== undefined) self.avatar = picture ? { type: 'look', value: forTlon(picture) } : null;
    return this.ship.poke('contacts', 'contact-action-1', { self });
  }

  #poke(profile) {
    return this.ship.poke('starscape', 'json', { profile });
  }

  // keeps a picture (a jpeg) on the ship, and gives back its address
  async upload(jpeg) {
    const res = await fetch('/apps/starscape/picture', { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: jpeg });
    if (!res.ok) throw new Error(`the ship answered ${res.status}`);
    return jpeg ? res.text() : '';
  }
}

// --- other people ------------------------------------------------------------
// Who a ship says it is: its Starscape answers ours, which passes it on. Nothing
// is kept. Each time is a new question, and a ship that's down, or doesn't have
// Starscape, says nothing. said() is called once, with { name, picture } or
// { quiet: true }. Gives back a way to stop asking.

const PICTURE = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/; // sent with the answer, never an address to fetch

export const LOOK_WAIT = 10000; // how long a ship gets to say who it is

export function lookUp(ship, who, said, wait = LOOK_WAIT) {
  let over = false;
  let stop = () => {};
  // leave: whether we still have to stop asking
  const end = (answer, leave = false) => {
    if (over) return;
    over = true;
    clearTimeout(timer);
    if (leave) stop();
    said(answer);
  };
  const timer = setTimeout(() => end({ quiet: true }, true), wait);
  stop = ship.watchOnce('starscape', `/look/${who}`, (fact) => {
    const look = fact?.look;
    if (!look) return;
    if (look.gone) return end({ quiet: true });
    end({ name: String(look.name ?? ''), picture: PICTURE.test(look.picture ?? '') ? look.picture : '' });
  }, () => end({ quiet: true }));
  return () => {
    if (over) return;
    over = true;
    clearTimeout(timer);
    stop();
  };
}
