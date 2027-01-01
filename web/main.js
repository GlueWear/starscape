import { $, make, icon, ago, askFirst, freshenIcons, keepIconsFresh, atEdge, isLive } from './dom.js';
import { Ship, Apps, Shared, Notices, Publishers, Me, lookUp } from './ship.js';
import { Storage } from './storage.js';
import { Active } from './active.js';
import { Windows } from './windows.js';
import { carry, isCarrying, sideways } from './drag.js';
import { Board, STANDARD, isApp } from './board.js';
import { Card, Added, findLinks, GUIDE } from './cards.js';
import { Find } from './find.js';
import { renderProfile } from './profile.js';
import { makeSettings, updatesFrom } from './settings.js';
import { Chats, chatRow } from './chats.js';
import { Tray, KINDS, OTHER, kindName } from './tray.js';
import { media, MEDIA } from './media.js';
import { Switcher, hold, slide, swipeUp } from './phone.js';

// --- saved layout ----------------------------------------------------------
// Kept on your ship, in %settings under starscape's name, so every browser you
// sign in from looks the same, and a change in one shows in the others as it
// happens. Phones have a home screen of their own (see PHONE). Each browser
// keeps a copy to draw from before the ship answers, and its own open windows.

const PICTURES = { first: 'First stars', moonlit: 'Moonlight', mars: 'Mars' };
const DARK = ['moonlit', 'mars'];
const FIRST = 'first'; // the one you start with // text on these is light, and on the rest dark
const saved = (() => {
  try {
    return JSON.parse(localStorage.starscape) ?? {};
  } catch {
    return {};
  }
})();
const START = {
  background: FIRST, // one of PICTURES, 'own' for your own, or 'none'
  own: null, // your own picture, in your storage: { url, over }, over being 'light' or 'dark'
  theme: 'auto',
  quiet: [], // apps that don't show notifications on their icon
  bellOff: [], // and those left out of the bell
  order: [], // the bar, left to right; apps not in it yet go at the end
  out: [], // apps taken out of the bar
  desk: [], // what's on the desktop: { id, x, y, w, h }, in cells
  iconic: [], // apps that stay an icon there even though they have a card
  trayOff: [], // apps kept out of an icon on the right, as 'app/kind'
  addOff: [], // apps that don't take what another desk adds to them
  dock: [':star', ':sigil'], // a phone's row at the bottom: these and apps, four at most
};
const prefs = {
  ...structuredClone(START),
  windows: [], // this browser's own
  ...saved,
};
for (const old of ['place', 'clock', 'pins', 'badges', 'wall', 'hour12', 'wallets']) delete prefs[old];
if (!(prefs.background in PICTURES) && !['none', 'own'].includes(prefs.background)) prefs.background = FIRST;
let restored = false;
// open windows that couldn't open again yet, as their app wasn't running: kept,
// and opened once it is (see start)
let waiting = [];
const save = () => {
  if (restored) prefs.windows = [...windows.save(), ...waiting.filter((entry) => !windows.find(entry.id))];
  localStorage.starscape = JSON.stringify(prefs);
  if (synced) share();
};

// A phone has far less room, so it keeps its own home screen, shared with your
// other phones, in the bucket 'phone'; the rest is the same everywhere. It has no
// bar and no icons on the right: its apps are on pages (see homeApps), with a row
// at the bottom for the star, your sigil and two more. It goes by the screen, not
// the window, so turning a phone doesn't change which it uses, and nor does a
// narrow window on a computer.
const PHONE = Math.min(screen.width, screen.height) < 600;
document.body.classList.toggle('phone', PHONE);
const OWN = ['order', 'out', 'desk', 'iconic', 'dock']; // what a phone keeps for itself
// what each is called on the ship, in the bucket 'layout', or 'phone'
const NAMES = {
  background: 'background', own: 'own-picture', theme: 'theme', quiet: 'quiet', bellOff: 'bell-off', order: 'order', out: 'out', desk: 'desk', iconic: 'iconic', trayOff: 'tray-off', addOff: 'add-off',
  ...(PHONE ? { dock: 'dock' } : {}),
};
const bucket = (key) => (PHONE && OWN.includes(key) ? 'phone' : 'layout');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// %settings keeps text, numbers, yes or no, and lists of those, so the desktop and
// your own picture go as text
const AS_TEXT = ['desk', 'own'];
const toShip = (key, value) => (AS_TEXT.includes(key) ? JSON.stringify(value) : value);
const isSpot = (item) => typeof item?.id === 'string'
  && [item.x, item.y].every((n) => Number.isInteger(n) && n >= 0)
  && [item.w, item.h].every((n) => Number.isInteger(n) && n >= 1);
function fromShip(key, value) {
  if (AS_TEXT.includes(key)) {
    let it;
    try {
      it = JSON.parse(value);
    } catch {
      return undefined;
    }
    if (key === 'desk') return Array.isArray(it) ? it.filter(isSpot) : undefined;
    return it === null ? null : asPicture(it);
  }
  if (Array.isArray(START[key])) return Array.isArray(value) ? value.filter((one) => typeof one === 'string') : undefined;
  return typeof value === 'string' && value ? value : undefined;
}

let synced = false; // once we know what the ship has
const told = {}; // what the ship has, or has been told, as it went
const onShip = (key) => shared.get(bucket(key), NAMES[key], 'starscape');

// anything changed here goes to the ship
let telling = false;
function share() {
  // each one shows as kept straight away, before the next is sent: don't take that
  // as news, or what's still to send would be put back as it was
  telling = true;
  try {
    for (const key of Object.keys(NAMES)) {
      const value = toShip(key, prefs[key]);
      if (same(value, told[key])) continue;
      told[key] = value;
      shared.set(bucket(key), NAMES[key], value, 'starscape').catch((err) => console.warn('Layout not kept', key, err));
    }
  } finally {
    telling = false;
  }
}

// and what the ship has, here: when it first answers, and when another browser changes something
function adopt() {
  if (telling) return;
  const changed = new Set();
  const wasIconic = prefs.iconic;
  for (const key of Object.keys(NAMES)) {
    const there = onShip(key);
    if (there === undefined) continue;
    told[key] = there;
    const value = fromShip(key, there);
    if (value === undefined || same(value, prefs[key])) continue;
    prefs[key] = value;
    changed.add(key);
  }
  if (!synced) {
    for (const key of Object.keys(NAMES)) {
      if (onShip(key) !== undefined) continue;
      if (bucket(key) === 'phone') {
        // the first phone: the computers' bar to start from, and an empty desktop,
        // whatever this browser had; sent, so the next phone finds it. The bar's
        // apps then go on the desktop, as a phone has no bar
        const computers = ['order', 'out'].includes(key) ? fromShip(key, shared.get('layout', NAMES[key], 'starscape')) : undefined;
        const value = computers ?? structuredClone(START[key]);
        if (!same(value, prefs[key])) {
          prefs[key] = value;
          changed.add(key);
        }
        continue;
      }
      // The first browser opened after the layout moved to the ship hands over what
      // it has. One that's still as it started doesn't, so it can't undo a layout
      // made somewhere else.
      if (same(prefs[key], START[key])) told[key] = toShip(key, prefs[key]);
    }
    synced = true;
  }
  save();
  if (!changed.size) return;
  if (changed.has('desk')) board.items = prefs.desk;
  if (changed.has('addOff')) apps.redress();
  if (changed.has('iconic')) {
    for (const id of new Set([...wasIconic, ...prefs.iconic])) {
      if (wasIconic.includes(id) === prefs.iconic.includes(id)) continue;
      const entry = cards.get(id);
      entry?.card?.stop();
      if (entry) entry.card = null;
    }
  }
  applyLook();
  drawApps();
  drawNotices();
  drawTray();
  settings.redraw();
}

// --- parts -----------------------------------------------------------------

const ship = new Ship();
const apps = new Apps(ship);
const shared = new Shared(ship);
const notices = new Notices(ship, shared);
notices.shows = (desk) => onBell(desk);
const active = new Active(ship);
const tray = new Tray(ship);
const added = new Added(ship);
const me = new Me(ship);
const storage = new Storage(ship); // asked for once the profile, or Settings › Look, is opened
const windows = new Windows($('windows'), ship);
windows.phone = PHONE;
windows.busy = (id) => active.has(id);
windows.visit = follow;
windows.face = (id) => apps.all.has(id) ? icon(apps.all.get(id)) : null;
windows.menu = (id, e) => {
  const button = e.currentTarget;
  const again = button === opener;
  e.preventDefault();
  closePanels();
  if (!again) showMenu(e, appMenu(apps.all.get(id)), button);
};

// how long ago things happened, in what's on show
function drawTimes() {
  drawActive();
  clearTimeout(drawTimes.timer);
  drawTimes.timer = setTimeout(drawTimes, 60000);
}
document.addEventListener('visibilitychange', () => document.hidden || drawTimes());

function toast(text, stay = false) {
  const node = $('toast');
  node.textContent = text ?? '';
  node.hidden = !text;
  clearTimeout(toast.timer);
  if (!stay) toast.timer = setTimeout(() => (node.hidden = true), 4500);
}
const CROWDED =
  'Your ship isn’t answering. Too many other tabs may be open to it. Closing some should help.';

// --- opening things --------------------------------------------------------

const settingsSpec = { id: ':settings', title: 'Settings', w: 740, h: 620, render: (body) => settings.render(body), closed: () => settings.closed() };
const profileSpec = { id: ':profile', title: 'Profile', w: 460, h: 690, render: (body) => renderProfile(body, { ship, me, storage, face, toast, openStorage: () => (settings.go('storage'), openSettings()) }) };

function openApp(app, link) {
  closePanels();
  if (app.state !== 'ready') {
    const why = { installing: 'is still installing.', starting: 'is starting. It’ll be ready in a moment.', paused: 'is suspended on your ship.' }[app.state];
    return toast(`${app.title} ${why ?? `failed to install: ${app.error}`}`);
  }
  return windows.open(specOf(app, link));
}

// an app's window, at link if there is one
function specOf(app, link) {
  // An app says where to go with a whole address, or with a path: its own, or for
  // some, what comes after its own.
  const whole = /^https?:/.test(link ?? '') || (link && appsAt(link.split(/[?#]/)[0]).includes(app));
  const url = whole ? link : link && app.routed ? app.url.replace(/\/$/, '') + link : app.url;
  return { id: app.id, title: app.title, url, goto: isDeep(app, url) };
}

// A press on an app that isn't open starts it loading, as it's most likely the
// start of a click (see windows.early). A finger rests a moment first, so a swipe
// between pages doesn't start every app it crosses. Moving off as a drag does, or
// letting go without opening it, and it stops.
const TAP = 10; // how far a press can wander and still be a click
function pressApp(e, id) {
  const app = apps.all.get(id);
  if (e.button !== 0 || !e.isPrimary || app?.state !== 'ready' || !app.url || windows.find(id)) return;
  const spec = specOf(app);
  const begin = setTimeout(() => windows.early(spec), e.pointerType === 'mouse' ? 0 : 60);
  const end = (late) => {
    clearTimeout(begin);
    removeEventListener('pointermove', move, true);
    removeEventListener('pointerup', up, true);
    removeEventListener('pointercancel', cancel, true);
    if (late) windows.late(id);
  };
  const move = (m) => m.pointerId === e.pointerId && Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) > TAP && end(true);
  const up = (u) => u.pointerId === e.pointerId && (end(false), setTimeout(() => windows.late(id), 400));
  const cancel = (c) => c.pointerId === e.pointerId && end(true);
  addEventListener('pointermove', move, true);
  addEventListener('pointerup', up, true);
  addEventListener('pointercancel', cancel, true);
}

// --- what other desks add to apps ---------------------------------------------
// A desk can add a card, a page in Settings, a button for people and an icon to
// an app that hasn't got them (see app/starscape.hoon). The app's own come first.

// what's added to an app, unless it's been turned off there
const addedTo = (id) => (prefs.addOff.includes(id) ? null : added.get(id));
// what an app is called, or a desk that isn't one
const nameOf = (id) => apps.all.get(id)?.title ?? id;

// an app's card, page in Settings and button for people, its own or added. One
// that's added says where from
async function linksOf(app) {
  const own = await findLinks(app);
  const add = addedTo(app.id);
  if (!add) return own;
  const from = (part) => part && { ...part, from: add.from };
  return {
    card: own.card ?? add.card,
    cardFrom: own.card ? null : add.card && add.from,
    settings: own.settings ?? from(add.settings),
    person: own.person ?? from(add.person),
  };
}
const cardOf = (app) => linksOf(app).then((links) => links.card);

// the icon added to an app, if its own doesn't draw itself
apps.iconFor = (app) => (isLive(app.docketImage) ? null : addedTo(app.id)?.icon ?? null);

// what an added icon or page would be in place of: all but the app's own
async function addedParts(app) {
  const add = added.get(app.id);
  if (!add) return [];
  const own = app.state === 'ready' ? await findLinks(app) : {};
  return [
    add.card && !own.card && 'card',
    add.settings && !own.settings && 'page in Settings',
    add.person && !own.person && 'button for people',
    add.icon && !isLive(app.docketImage) && 'icon',
  ].filter(Boolean);
}

function setAddOff(id, off) {
  prefs.addOff = off ? [...new Set([...prefs.addOff, id])] : prefs.addOff.filter((one) => one !== id);
  save();
  apps.redress();
  settings.freshen();
  settings.relook();
}

// --- links between apps ------------------------------------------------------
// A link in one app to another on the ship opens that app's window, and goes to
// the place it points at. The browser keeps the rest: other sites, files, and
// links an app makes to itself.

const FILE = /\.(pdf|png|jpe?g|gif|webp|svg|mp[34]|m4a|wav|ogg|webm|mov|zip|txt|json|csv|xml|rss)$/i;

// whether an address is somewhere in particular, not just the app
function isDeep(app, link) {
  const bare = (url) => new URL(url, location.origin).href.replace(/[/?#]+$/, '');
  return bare(link) !== bare(app.url);
}

// the apps that live at an address. Two can share one, like an app and its test copy
function appsAt(path) {
  const near = apps.list()
    .map((app) => ({ app, home: new URL(app.url, location.origin).pathname.replace(/\/$/, '') }))
    .filter(({ home }) => home && (path === home || path.startsWith(`${home}/`)));
  const depth = Math.max(...near.map(({ home }) => home.length));
  return near.filter(({ home }) => home.length === depth).map(({ app }) => app);
}

// from is the app's id, or null for a card, which may open its own app. Gives back
// the window, null if there's none to show, or false to leave it to the browser.
function follow(from, href, page) {
  const { origin, pathname } = new URL(href);
  const there = origin === location.origin ? appsAt(pathname) : [];
  if (!there.length || there.some((app) => app.id === from) || FILE.test(pathname)) return false;
  if (page && appsAt(page).some((app) => there.includes(app))) return false;
  const app = there.find((app) => windows.find(app.id)) ?? there.find((app) => app.state === 'ready') ?? there[0];
  const deep = isDeep(app, href);
  // taking it elsewhere would end the call, or the game
  if (deep && windows.find(app.id)?.frame && active.has(app.id)) return false;
  const win = visit(app.id, deep ? href : undefined);
  win?.frame?.focus(); // typing goes there now
  return win ?? null;
}

const openOurs = (spec) => () => {
  closePanels();
  windows.open(spec);
};

// --- where windows were ------------------------------------------------------
// A window you close is remembered where it was, its size, and whether it filled
// the screen or half of it, and opens there the next time. It's kept on the ship,
// so every computer has it, and a smaller screen fits it in. One entry per app in
// the bucket 'windows', and Starscape's own in 'own-windows' (every app's info
// shares one), each written only when a window closes somewhere new. An app's goes
// when it's uninstalled. Phones have none, as a window there fills the screen.
const SNAPS = [null, 'left', 'right', 'max'];
const placeAt = (id) =>
  id.startsWith(':') ? ['own-windows', id.startsWith(':info-') ? 'info' : id.slice(1)] : ['windows', id];

windows.placeOf = (id) => {
  const [bucket, key] = placeAt(id);
  let it;
  try {
    it = JSON.parse(shared.get(bucket, key, 'starscape'));
  } catch {
    return null;
  }
  const fine = typeof it === 'object' && it !== null
    && [it.x, it.y].every(Number.isInteger) && [it.w, it.h].every((n) => Number.isInteger(n) && n > 0) && SNAPS.includes(it.snap);
  return fine ? { x: it.x, y: it.y, w: it.w, h: it.h, snap: it.snap } : null;
};

windows.addEventListener('closed', ({ detail: { id, x, y, w, h, snap } }) => {
  const [bucket, key] = placeAt(id);
  const value = JSON.stringify({ x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), snap: snap ?? null });
  if (shared.get(bucket, key, 'starscape') === value) return;
  shared.set(bucket, key, value, 'starscape').catch((err) => console.warn('Window place not kept', id, err));
});

apps.addEventListener('gone', ({ detail: id }) => {
  shared.del('windows', id, 'starscape').catch((err) => console.warn('Window place not dropped', id, err));
  waiting = waiting.filter((entry) => entry.id !== id);
  save();
});

const openSettings = openOurs(settingsSpec);
const openProfile = openOurs(profileSpec);

// --- chats -------------------------------------------------------------------

// those of any app that puts its chats here (see tray.js)
const chats = new Chats(() => inTray('chats').map((claim) => {
  const app = apps.all.get(claim.app);
  const rows = claim.rows.map((row) => chatRow({
    id: row.id, name: row.title || app.title, picture: pictureFrom(row.picture), text: row.text,
    time: row.time, unread: row.unread, fresh: row.unread > 0,
  }, () => joinIn(app, row)));
  return nest(app, rows.length ? rows : [make('p', { className: 'nothing', textContent: 'No messages yet.' })],
    make('button', { className: 'go', textContent: 'Open', onclick: () => joinIn(app, {}) }));
}));
function drawChats() {
  const parts = inTray('chats');
  const bubble = $('bubble');
  bubble.hidden = !parts.length;
  if (bubble.hidden && !$('chats').hidden) closePanels();
  drawCount(bubble, 'Chats', parts.reduce((sum, claim) => sum + claim.count, 0));
  bubble.classList.toggle('lit', parts.some((claim) => claim.lit));
}

// a picture an app gives for a row: a color, or a link on the web or this ship
function pictureFrom(link) {
  if (/^#[0-9a-f]{6}$/i.test(link)) return link;
  try {
    return link && /^https?:$/.test(new URL(link, location.origin).protocol) ? link : '';
  } catch {
    return '';
  }
}

// --- notifications on icons ------------------------------------------------
// An app's notifications can show on its icon, under the bell, both or neither.

const short = (count) => (count > 99 ? '99+' : String(count));

const onIcon = (id) => !prefs.quiet.includes(id);
const onBell = (id) => !prefs.bellOff.includes(id);
const shown = (app) => (onIcon(app.id) ? notices.unread(app.id) : 0);

// the number on one of the signs in the tray
function drawCount(button, name, count) {
  button.setAttribute('aria-label', count ? `${name}, ${count} unread` : name);
  button.querySelector('.badge')?.remove();
  if (count) button.append(make('b', { className: 'badge', textContent: short(count) }));
}

// keeps the number on an icon's button right
function drawBadge(button, app) {
  const count = shown(app);
  button.setAttribute('aria-label', count ? `${app.title}, ${count} new` : app.title);
  let badge = button.querySelector('.badge');
  if (!count) return badge?.remove();
  if (!badge) button.append((badge = make('b', { className: 'badge' })));
  badge.textContent = short(count);
}

// and the light that says something is going on there
function drawLight(button, app) {
  const on = active.has(app.id) && onIcon(app.id);
  const light = button.querySelector('.light');
  if (on && !light) button.append(make('i', { className: 'light' }));
  if (!on) light?.remove();
}

// --- the bar ---------------------------------------------------------------
// Every app you have is in it until you drag it out.

const barButtons = new Map(); // app id -> its button
const barEdges = sideways($('dock-apps'));
const gap = make('i', { className: 'gap' });

function inBar() {
  const kept = (id) => apps.all.has(id) && !prefs.out.includes(id);
  const fresh = apps.list().map((app) => app.id).filter((id) => !prefs.order.includes(id));
  return [...prefs.order, ...fresh].filter(kept);
}

function putInBar(id, at = Infinity) {
  const list = inBar().filter((other) => other !== id);
  list.splice(at, 0, id);
  prefs.order = list;
  prefs.out = prefs.out.filter((other) => other !== id);
  save();
  drawBar();
}

function takeOut(id) {
  prefs.out = [...prefs.out.filter((other) => other !== id), id];
  save();
  drawBar();
}

// on the desktop, and on a computer in the bar too if it's new there
function putOnDesk(id, spot, fresh = true) {
  board.put(id, spot);
  if (fresh && !PHONE && !inBar().includes(id)) putInBar(id);
}

function barButton(id) {
  if (barButtons.has(id)) return barButtons.get(id);
  const button = make('button', { className: 'dock-app' });
  button.onclick = () => {
    closePanels();
    const win = windows.find(id);
    if (!win) openApp(apps.all.get(id));
    else if (win === windows.active) windows.minimise(win);
    else windows.focus(win);
  };
  button.oncontextmenu = (e) => showMenu(e, appMenu(apps.all.get(id)));
  button.onpointerdown = (e) => {
    if (e.button !== 0) return;
    pressApp(e, id);
    carryApp(button, e, id, 'bar');
  };
  barButtons.set(id, button);
  return button;
}

function drawBar() {
  if (PHONE) return homeApps();
  if (isCarrying()) return; // drawn when it's dropped
  const pinned = inBar();
  const loose = windows.list.map((win) => win.id).filter((id) => apps.all.has(id) && !pinned.includes(id));
  const buttons = [...pinned, ...loose].map((id) => {
    const app = apps.all.get(id);
    const win = windows.find(id);
    const button = barButton(id);
    const look = [app.image, app.color, app.title].join();
    if (button.dataset.look !== look) {
      button.dataset.look = look;
      button.title = app.title;
      button.replaceChildren(icon(app));
    }
    button.classList.toggle('open', Boolean(win));
    button.classList.toggle('paused', Boolean(win && !win.frame));
    button.classList.toggle('front', Boolean(win && win === windows.active));
    button.classList.toggle('loose', !pinned.includes(id));
    button.classList.toggle('off', app.state !== 'ready');
    drawBadge(button, app);
    drawLight(button, app);
    return button;
  });
  const row = $('dock-apps');
  if (buttons.length !== row.children.length || buttons.some((button, i) => button !== row.children[i])) {
    row.replaceChildren(...buttons);
  }
  barEdges();
}

// A phone has no bar. Its apps go on its home screen instead, small, in the first
// free places, the way a computer's go in the bar; taken off, one stays in the
// star's list only. The star and your sigil are always somewhere: in the row at
// the bottom if there's room. Once the layout's known, so as not to place what
// the ship has placed already.
function homeApps() {
  if (!synced || !restored || isCarrying()) return;
  board.tidy(); // no empty pages, from before there was this rule
  let changed = false;
  for (const id of SYSTEM) {
    if (prefs.dock.includes(id) || board.find(id)) continue;
    const row = rowIds();
    if (row.length < 4) prefs.dock = id === ':star' ? [id, ...row] : [...row, id];
    else board.add([id]);
    changed = true;
  }
  const fresh = inBar();
  if (fresh.length) {
    prefs.out = [...prefs.out, ...fresh];
    const placing = fresh.filter((id) => !board.find(id) && !prefs.dock.includes(id));
    if (placing.length) board.add(placing); // and kept
    changed = true;
  }
  if (!changed) return;
  save();
  drawRow();
}

// --- a phone's row -------------------------------------------------------------
// One box at the bottom of the home screen, on every page: the star, your sigil
// and two apps to start with. Any of them can go on a page instead, to make room.

const SYSTEM = [':star', ':sigil'];
const rowButtons = new Map(); // app id -> its button
let rowCarry = { gap: null, lifted: null }; // while something's carried there

const rowIds = () => prefs.dock.filter((id) => SYSTEM.includes(id) || apps.all.has(id)).slice(0, 4);
const systemButton = (id) => $(id.slice(1)); // the star's, or the sigil's

function rowButton(id) {
  let button = rowButtons.get(id);
  if (!button) {
    button = make('button', { className: 'row-app' });
    button.onclick = () => visit(id);
    button.oncontextmenu = (e) => showMenu(e, appMenu(apps.all.get(id)));
    button.onpointerdown = (e) => grabApp(button, e, id, 'row');
    rowButtons.set(id, button);
  }
  const app = apps.all.get(id);
  const look = [app.image, app.color, app.title].join();
  if (button.dataset.look !== look) {
    button.dataset.look = look;
    button.title = app.title;
    button.replaceChildren(icon(app));
  }
  button.classList.toggle('off', app.state !== 'ready');
  drawBadge(button, app);
  drawLight(button, app);
  return button;
}

function drawRow() {
  if (!PHONE) return;
  const ids = rowIds().filter((id) => id !== rowCarry.lifted);
  const slots = ids.map((id) => {
    const slot = make('div', { className: 'slot' }, SYSTEM.includes(id) ? systemButton(id) : rowButton(id));
    slot.dataset.id = id;
    return slot;
  });
  if (rowCarry.gap !== null) slots.splice(rowCarry.gap, 0, make('div', { className: 'slot' }, make('i', { className: 'gap' })));
  for (const id of SYSTEM) if (!ids.includes(id)) $('park').append(systemButton(id));
  $('row').replaceChildren(...slots);
}

function toRow(id, at = Infinity) {
  const list = rowIds().filter((other) => other !== id);
  if (list.length >= 4) return toast('The row at the bottom has room for four.');
  list.splice(at, 0, id);
  prefs.dock = list;
  if (!SYSTEM.includes(id)) prefs.out = [...new Set([...prefs.out, id])];
  if (board.find(id)) board.remove(id); // and kept
  else save();
  drawRow();
}

// out of the row, onto the home screen
function leaveRow(id) {
  prefs.dock = rowIds().filter((other) => other !== id);
  board.add([id]); // and kept
  drawRow();
}

// the dots for the pages, over the row
function drawDots() {
  if (!PHONE) return;
  const count = board.pages;
  $('dots').hidden = count < 2;
  $('dots').replaceChildren(...Array.from({ length: count }, (_, i) => make('i', { className: i === board.page ? 'on' : '' })));
}

// On a phone a finger rests on an icon a moment to pick it up, and then its menu
// shows; moving it after that carries it. Anywhere else it's carried at once.
function grabApp(node, e, id, from) {
  if (e.button !== 0) return;
  if (!node.matches('.own, .whole')) pressApp(e, id); // a card's click may be for the card
  if (!PHONE || e.pointerType === 'mouse') return carryApp(node, e, id, from);
  if (node.matches('.own')) slideCard(node, e, id);
  hold(e, (at) => {
    windows.late(id); // picked up, not opened
    const app = apps.all.get(id);
    if (app) showMenu({ preventDefault() {}, stopPropagation() {}, currentTarget: node, clientX: 0, clientY: 0 }, appMenu(app));
    if (app && from === 'desk') edit(node);
    carryApp(node, at, id, from, 14);
  });
}

// On a phone, a finger moving up or down a card scrolls what's under it: there's
// nothing else for that to do, as sideways turns the page and resting picks it up.
function slideCard(node, e, id) {
  const card = cards.get(id)?.card;
  const box = node.getBoundingClientRect();
  if (card) slide(e, (dy) => card.scroll(e.clientX - box.left, e.clientY - box.top, 0, dy));
}

// On a phone, one on the home screen a finger has rested on shows a handle at its
// corner, to pull to make it bigger or smaller, until the next touch somewhere else.
let editing = null;
function edit(node) {
  editing?.classList.remove('editing');
  editing = node;
  node?.classList.add('editing');
}
addEventListener('pointerdown', (e) => {
  if (!editing) return;
  if (e.target.closest('.size-grip') && editing.contains(e.target)) return closeMenu();
  edit(null);
}, true);

// --- carrying ---------------------------------------------------------------
// On a computer there are three places, one above the other: the star's list,
// which has every app, the bar, and the desktop. An app put on the desktop is
// put in the bar too, if it isn't there. Carried from the bar to the star it
// leaves the bar, and from the desktop to the bar or the star it leaves the
// desktop; neither takes it from anywhere else. On a phone it's one or the
// other: the row at the bottom or a page, and dropped on the star it's put away.

function carryApp(handle, start, id, from, slop) {
  const row = $('dock-apps');
  const pinned = from === 'bar' && !handle.classList.contains('loose');
  const { w, h } = board.find(id) ?? board.size;
  let target = null; // { to: 'bar', at }, { to: 'row', at }, { to: 'desk', spot }, { to: 'list' }
  let begun = false;
  let turning = null; // held at a side of the screen, to turn the page

  const aim = (e) => {
    if (PHONE) return aimPhone(e);
    const bar = $('bar').getBoundingClientRect();
    if (e.clientY > bar.top) {
      return e.clientX < bar.left ? { to: 'list' } : { to: 'bar', at: openGap(e, bar) };
    }
    const under = document.elementFromPoint(e.clientX, e.clientY);
    if (under?.closest('#launcher')) return { to: 'list' };
    if (under?.closest('.panel')) return null;
    return { to: 'desk', spot: board.aim(e, id, { w, h }) };
  };

  // whether it's over the star, wherever that is: in the row (as it is with no gap
  // in it), or on the page in sight
  const overStar = (e) => {
    if (SYSTEM.includes(id)) return false;
    const near = (x, y, reach) => Math.abs(e.clientX - x) < reach && Math.abs(e.clientY - y) < reach;
    const others = rowIds().filter((other) => other !== id);
    if (others.includes(':star')) {
      const box = $('row').getBoundingClientRect();
      const slot = (box.width - 8) / 4;
      return near(box.left + box.width / 2 + (others.indexOf(':star') - others.length / 2 + 0.5) * slot, box.top + box.height / 2, 36);
    }
    const spot = board.spots.get(':star');
    if (!spot || (spot.p ?? 0) !== board.page) return false;
    const r = board.rect(spot);
    return near(r.x + r.w / 2, r.y + r.h / 2, 40);
  };

  // On a phone: the star, to put it away; the row at the bottom, if there's room
  // in it; or the page in sight. Held at a side of the screen, the page turns.
  const aimPhone = (e) => {
    const step = e.clientX < 24 ? -1 : e.clientX > innerWidth - 24 ? 1 : 0;
    if (step !== (turning?.step ?? 0)) {
      clearTimeout(turning?.timer);
      const turn = () => {
        board.turn(step);
        turning.timer = setTimeout(turn, 900);
      };
      turning = step ? { step, timer: setTimeout(turn, 500) } : null;
    }
    if (overStar(e)) return { to: 'list' };
    const box = $('row').getBoundingClientRect();
    if (e.clientY > box.top - 12) {
      const others = rowIds().filter((other) => other !== id);
      if (others.length >= 4) return null;
      // which place among them, as they'll be once it's there, or the gap would move them away
      const at = Math.round((e.clientX - box.left - box.width / 2) / (box.width / 4) + others.length / 2);
      return { to: 'row', at: Math.max(0, Math.min(others.length, at)) };
    }
    const under = document.elementFromPoint(e.clientX, e.clientY);
    if (under?.closest('.panel')) return null;
    return { to: 'desk', spot: board.aim(e, id, { w, h }) };
  };

  const dropPhone = (to, at, spot) => {
    board.spare = false;
    rowCarry = { gap: null, lifted: null };
    board.node(id)?.classList.remove('lifted');
    if (to === 'row') toRow(id, at);
    if (to === 'list') {
      // put away: only in the star's list now
      prefs.dock = rowIds().filter((other) => other !== id);
      prefs.out = [...new Set([...prefs.out, id])];
      if (board.find(id)) board.remove(id); // and kept
      else save();
    }
    if (to === 'desk') {
      prefs.dock = rowIds().filter((other) => other !== id);
      if (!SYSTEM.includes(id)) prefs.out = [...new Set([...prefs.out, id])];
      board.put(id, spot); // and kept
    }
    drawRow();
    board.draw();
  };

  // makes room in the bar at the pointer, and says which place that is
  const openGap = (e, bar) => {
    barButtons.get(id)?.classList.add('lifted');
    if (e.clientX < bar.left + 30) row.scrollLeft -= 12;
    if (e.clientX > bar.right - 30) row.scrollLeft += 12;
    const others = [...row.children].filter((node) => node.matches('.dock-app:not(.loose, .lifted)'));
    // For a newcomer the gap pushes the icons after it along. Aim as if it
    // hadn't, or the target moves away just as you reach it.
    const opened = !pinned && gap.isConnected ? gap.offsetWidth + 5 : 0;
    let at = others.findIndex((node) => {
      const box = node.getBoundingClientRect();
      const after = opened && gap.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING;
      return e.clientX < box.left + box.width / 2 - (after ? opened : 0);
    });
    if (at < 0) at = others.length;
    const before = others[at] ?? (others.length ? others.at(-1).nextSibling : row.firstChild);
    if (gap.nextSibling !== before || !gap.isConnected) row.insertBefore(gap, before === gap ? gap.nextSibling : before);
    return at;
  };

  const show = () => {
    const to = target?.to;
    if (PHONE) {
      rowCarry = { gap: to === 'row' ? target.at : null, lifted: from === 'row' && isCarrying() ? id : null };
      drawRow();
      board.preview(id, to === 'desk' ? target.spot : null);
      board.node(':star')?.classList.toggle('taking', to === 'list');
    } else if (to !== 'bar') {
      gap.remove();
      barButtons.get(id)?.classList.toggle('lifted', from === 'bar' && isCarrying());
    }
    board.show(to === 'desk' ? target.spot : null);
    // the desktop is behind the windows: see through them while aiming at it
    $('windows').classList.toggle('aside', to === 'desk');
    $('star').classList.toggle('taking', to === 'list' && from !== 'list');
  };

  carry(handle, start, {
    ghost: () => (SYSTEM.includes(id) ? systemMark(id, 'icon') : icon(apps.all.get(id))),
    slop,
    over(e) {
      closeMenu();
      if (!begun && PHONE) {
        if (from === 'list') closePanels(); // out of the way of the pages
        edit(null);
        board.spare = !board.fits(id, { w, h }); // and a page more to put it on, if the others are full
        board.draw();
        board.node(id)?.classList.add('lifted'); // its place is free while it's carried
      }
      begun = true;
      target = aim(e);
      show();
      const away = PHONE ? 'Put away' : from === 'desk' ? 'Off the desktop' : pinned ? 'Out of the bar' : '';
      return target?.to === 'list' && from !== 'list' ? away : '';
    },
    drop(e) {
      const { to, at, spot } = (e && target) || {};
      target = null;
      clearTimeout(turning?.timer);
      show();
      if (PHONE) return dropPhone(to, at, spot);
      if (to === 'bar') putInBar(id, at);
      if (to === 'desk') putOnDesk(id, spot, from !== 'desk');
      if (pinned && to === 'list') takeOut(id);
      if (from === 'desk' && (to === 'bar' || to === 'list')) board.remove(id);
      drawBar();
    },
  });
}

// --- the desktop -------------------------------------------------------------
// An app is its icon here too, however big, unless it has a card: a small live
// page of its own. Bigger still and it's the app itself (see board.js).

const cards = new Map(); // app id -> { version, url, card }: url is null if it has none

// Cards take turns. Each is a page of its own, and the ship answers one thing at a
// time, so they start two at a time, the next as one has loaded, and only once
// they're in sight: on a phone, on the page you're looking at. While an app's
// window is loading they wait, so what you opened comes first.
const AT_ONCE = 2;
const waitingCards = new Map(); // node -> start(), in the order they asked
const loadingCards = new Set();
const inSight = new WeakSet();
const sight = new IntersectionObserver((seen) => {
  for (const { target, isIntersecting } of seen) isIntersecting ? inSight.add(target) : inSight.delete(target);
  nextCards();
});
let cardsLater = 0;

// start() when it's the card's turn: it gives back the card, or null if it no
// longer wants one
function cardTurn(node, start) {
  if (!waitingCards.has(node)) sight.observe(node);
  waitingCards.set(node, start); // the latest, in its place in line
  nextCards();
}

function nextCards() {
  clearTimeout(cardsLater);
  for (const card of loadingCards) if (!card.frame) loadingCards.delete(card); // stopped
  if (windows.loading) {
    cardsLater = setTimeout(nextCards, 1000);
    return;
  }
  for (const [node, start] of waitingCards) {
    if (loadingCards.size >= AT_ONCE) return;
    if (node.isConnected && !inSight.has(node)) continue;
    waitingCards.delete(node);
    sight.unobserve(node);
    const card = node.isConnected ? start() : null;
    if (!card) continue;
    loadingCards.add(card);
    const done = () => loadingCards.delete(card) && nextCards();
    card.frame.addEventListener('load', done, { once: true });
    setTimeout(done, 10000); // or it's slow, and waits no longer
  }
}
windows.addEventListener('loaded', nextCards);

function hasCard(id) {
  const url = cards.get(id)?.url;
  return url === undefined ? undefined : Boolean(url);
}

const SMALL = { w: 1, h: 1 };
const board = new Board($('board'), prefs.desk, {
  known: (id) => apps.all.has(id) || (PHONE && SYSTEM.includes(id)),
  card: (id) => (prefs.iconic.includes(id) || SYSTEM.includes(id) ? false : hasCard(id)),
  grab: (node, e, id) => grabApp(node, e, id, 'desk'),
  changed: save,
  gone(id) {
    cards.get(id)?.card?.stop();
    cards.delete(id);
  },
  paint: (node, id, size) => (SYSTEM.includes(id) ? paintSystem(node, id) : paintPlaced(node, id, size)),
  drawn: runApps,
  turned: drawDots,
});
if (PHONE) {
  board.size = SMALL; // a phone's are small, as on its home screen
  board.paged = true;
}

const leaving = new Set(); // apps on their way out, so not to be opened again
windows.desk = {
  rect: (id) => board.spots.has(id) && board.rect(board.spots.get(id)),
  grab: (win, bar, e) => carryApp(bar, e, win.id, 'desk'),
  closed: (id) => board.shrink(id),
  size: (win, grip, start) => board.resize(win.id, grip, start, (size) => {
    win.sizing = board.rect(size);
    win.el.classList.toggle('away', !isApp(size)); // see what it would turn into
    windows.settle();
  }),
};
$('board').addEventListener('scroll', () => windows.settle(), { passive: true });

// opens and closes windows to match what's on the desktop
function runApps(spots) {
  if (!restored) return;
  const runs = (id) => apps.all.get(id)?.state === 'ready' && !leaving.has(id);
  for (const win of windows.list.filter((other) => other.fixed)) {
    win.sizing = null;
    win.el.classList.remove('away');
    if (runs(win.id) && isApp(spots.get(win.id) ?? { w: 0, h: 0 })) continue;
    if (runs(win.id) && board.wantsApp(win.id)) windows.loosen(win); // no room for it just now
    else closeFully(win);
  }
  for (const [id, spot] of spots) if (isApp(spot) && runs(id)) windows.fix(apps.all.get(id));
}

// not just back to its card
function closeFully(win) {
  const own = !win.fixed; // one on the desktop has no place of its own to remember
  win.fixed = false;
  windows.close(win, own);
}

const visit = (id, link) => {
  const win = windows.find(id);
  closePanels();
  if (!win || link) return openApp(apps.all.get(id), link);
  windows.focus(win);
  return win;
};

// A link in a card. One that isn't to any app is taken to be a page of its own app.
// Gives back the window, if there is one.
function followCard(id, link) {
  const win = follow(null, link);
  if (win !== false) return win;
  const { origin, pathname } = new URL(link);
  if (origin === location.origin && !appsAt(pathname).length && !FILE.test(pathname)) return visit(id, link) ?? null;
  open(link, '_blank', 'noopener');
  return null;
}

const isIcon = (size) => size.w === 1 && size.h === 1;

function paintPlaced(node, id, size) {
  const app = apps.all.get(id);
  const small = isIcon(size);
  if (!node.cover) {
    node.cover = make('button', { className: 'cover' });
    node.cover.onclick = (e) => {
      const box = node.getBoundingClientRect();
      const card = node.classList.contains('own') && e.detail ? cards.get(id)?.card : null;
      if (!card?.press(e.clientX - box.left, e.clientY - box.top)) visit(id);
    };
    // the wheel scrolls what's under it in a card, if anything there can; if not, the desktop
    node.cover.addEventListener('wheel', (e) => {
      const card = node.classList.contains('own') && !e.ctrlKey ? cards.get(id)?.card : null;
      if (!card) return;
      const box = node.getBoundingClientRect();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? box.height : 1;
      if (card.scroll(e.clientX - box.left, e.clientY - box.top, e.deltaX * unit, e.deltaY * unit)) e.preventDefault();
    }, { passive: false });
    node.face = make('div', { className: 'face' });
    node.prepend(node.face, node.cover);
    node.oncontextmenu = (e) => showMenu(e, appMenu(apps.all.get(id)));
  }
  const count = shown(app);
  node.cover.setAttribute('aria-label', count ? `${app.title}, ${count} new` : app.title);
  node.classList.toggle('off', app.state !== 'ready');
  const whole = isApp(size); // the app's own window covers this
  runCard(node, app, small, whole);
  const own = !small && !whole && Boolean(cards.get(id)?.card);
  node.classList.toggle('own', own);
  node.classList.toggle('whole', whole);
  node.cover.title = own ? '' : app.title;

  const look = [small, own, app.title, app.image, app.color, app.state, count].join();
  if (node.dataset.look !== look) {
    node.dataset.look = look;
    const badge = count ? [make('b', { className: 'badge', textContent: short(count) })] : [];
    const name = make('span', { className: 'name', textContent: app.title });
    if (own) node.face.replaceChildren();
    else {
      const state = small || app.state === 'ready' ? [] : [make('p', { className: 'state', textContent: stateName(app) })];
      node.face.replaceChildren(icon(app, !small), ...badge, ...(small ? [name] : state));
    }
  }
  if (!own) drawLight(node.face, app);
  node.classList.toggle('small', small);
}

const stateName = (app) => ({ installing: 'Installing', starting: 'Starting', paused: 'Suspended', broken: 'Failed to install' }[app.state]);

// the star, or your sigil, on a phone's home screen: they do what they do in the row
function paintSystem(node, id) {
  if (!node.cover) {
    node.cover = make('button', { className: 'cover', onclick: () => systemButton(id).click() });
    node.face = make('div', { className: 'face' });
    node.prepend(node.face, node.cover);
    node.oncontextmenu = (e) => e.preventDefault();
    node.classList.add('system', id.slice(1));
  }
  const count = id === ':sigil' ? bellCount() : 0;
  const name = id === ':star' ? 'All apps' : 'Notifications and system';
  node.cover.setAttribute('aria-label', count ? `${name}, ${count} unread` : name);
  const look = [count, Boolean(sigil), id === ':sigil' && me.picture].join();
  if (node.dataset.look === look) return;
  node.dataset.look = look;
  node.face.replaceChildren(systemMark(id), ...(count ? [make('b', { className: 'badge', textContent: short(count) })] : []));
}
const systemMark = (id, also = '') =>
  make('div', { className: `mark ${id.slice(1)} ${also}` }, id === ':sigil' ? myMark() : systemButton(id).querySelector('svg').cloneNode(true));

// start, stop or replace an app's card to match what's on the desktop
async function runCard(node, app, small, whole) {
  node.wantsCard = false; // until it's shown to, below: it waits in line until then
  const version = `${app.version} ${app.url} ${addedTo(app.id)?.card}`;
  let entry = cards.get(app.id);
  if (entry && (entry.version !== version || app.state !== 'ready')) {
    entry.card?.stop();
    cards.delete(app.id);
    entry = null;
  }
  if (whole) { // the app does all of it
    entry?.card?.stop();
    if (entry) entry.card = null;
    return;
  }
  if (small || app.state !== 'ready') return; // one that's running is kept: it may grow back
  if (!entry) {
    entry = { version, url: undefined, card: null };
    cards.set(app.id, entry);
    const url = await cardOf(app);
    if (cards.get(app.id) !== entry) return;
    entry.url = url;
    return board.draw();
  }
  if (entry.card || !entry.url || prefs.iconic.includes(app.id)) return;
  node.wantsCard = true;
  cardTurn(node, () => {
    // the desktop may have changed while it waited
    if (!node.wantsCard || cards.get(app.id) !== entry || entry.card || !entry.url) return null;
    entry.card = new Card(ship, app, entry.url, node, () => {
      loadingCards.delete(entry.card);
      Object.assign(entry, { url: null, card: null });
      board.draw();
      nextCards();
    }, (url) => followCard(app.id, url));
    setTimeout(() => board.draw()); // it shows as a card now, once this turn is over
    return entry.card;
  });
}

// everywhere an app's number or news shows
function drawApps() {
  drawBar();
  drawRow();
  drawTiles();
  drawChats();
  board.draw();
}

function setOnIcon(id, on) {
  prefs.quiet = prefs.quiet.filter((other) => other !== id);
  if (!on) prefs.quiet.push(id);
  save();
  drawApps();
  settings.freshen();
}

function setOnBell(id, on) {
  prefs.bellOff = prefs.bellOff.filter((other) => other !== id);
  if (!on) prefs.bellOff.push(id);
  save();
  drawNotices();
  drawChats();
  settings.freshen();
}

function setIconic(id, iconic) {
  prefs.iconic = prefs.iconic.filter((other) => other !== id);
  if (iconic) prefs.iconic.push(id);
  const entry = cards.get(id);
  entry?.card?.stop();
  if (entry) entry.card = null;
  save();
  board.draw();
}

// --- an app's menu ---------------------------------------------------------

// %docket and %hark live in Landscape's desk, and Starscape runs on them
const NEEDED = ['landscape'];

function appMenu(app) {
  const win = windows.find(app.id);
  const suspended = app.state === 'paused';
  const keep = () => windows.keep(win, !win.keep) || toast('No room to keep another app running.');
  const placed = board.find(app.id);
  const whole = placed && isApp(placed);
  const iconic = prefs.iconic.includes(app.id);
  return [
    !win && !suspended && ['Open', () => openApp(app)],
    !suspended && ['Open in a browser tab', () => open(app.url, '_blank')],
    null,
    { group: 'Notifications', items: [
      ['On icon', () => setOnIcon(app.id, !onIcon(app.id)), () => onIcon(app.id)],
      ['On bell', () => setOnBell(app.id, !onBell(app.id)), () => onBell(app.id)],
    ] },
    ...usedKinds(app.id).map((kind) => {
      const off = prefs.trayOff.includes(`${app.id}/${kind}`);
      return [switchName(kind), () => setTrayOff(app.id, kind, !off), !off];
    }),
    Boolean(added.get(app.id)) && [`Added by ${nameOf(added.get(app.id).from)}`, () => setAddOff(app.id, !prefs.addOff.includes(app.id)), !prefs.addOff.includes(app.id)],
    win && ['Keep running', keep, win.keep],
    null,
    !PHONE && (inBar().includes(app.id) ? ['Remove from bar', () => takeOut(app.id)] : ['Add to bar', () => putInBar(app.id)]),
    PHONE && (rowIds().includes(app.id) ? ['Remove from bottom row', () => leaveRow(app.id)]
      : rowIds().length < 4 && ['Add to bottom row', () => toRow(app.id, rowIds().at(-1) === ':sigil' ? rowIds().length - 1 : Infinity)]),
    placed ? [PHONE ? 'Remove from home screen' : 'Remove from desktop', () => board.remove(app.id)]
      : !rowIds().includes(app.id) && [PHONE ? 'Add to home screen' : 'Add to desktop', () => putOnDesk(app.id)],
    placed && (isIcon(placed)
      ? ['Make bigger', () => board.put(app.id, { ...placed, ...STANDARD })]
      : ['Make small', () => board.put(app.id, { ...placed, ...SMALL })]),
    !PHONE && placed && !whole && !suspended && ['Open on the desktop', () => board.grow(app.id)],
    placed && !whole && !isIcon(placed) && hasCard(app.id) && ['Show its card', () => setIconic(app.id, !iconic), !iconic],
    null,
    ['App info', () => windows.open(infoSpec(app))],
    ...(NEEDED.includes(app.id) ? [] : [
      suspended ? ['Resume', () => resume(app)] : ['Suspend…', () => suspend(app)],
      ['Uninstall…', () => uninstall(app)],
    ]),
    ...(win ? [null, ['Close', () => windows.close(win)]] : []),
  ].filter((item) => item !== false && item !== undefined);
}

// closes an app and then does something that stops it running
async function closeFirst(app, stop) {
  leaving.add(app.id);
  const win = windows.find(app.id);
  if (win) closeFully(win);
  try {
    await stop();
  } finally {
    // by now its state says so too
    setTimeout(() => (leaving.delete(app.id), board.draw()), 2000);
  }
}

const toResume = () => (PHONE ? 'Hold your finger on it' : 'Right-click it');

// It shows as suspended once the ship has stopped it, and as starting once it's
// started it again, then running when %docket says so (see Apps.hold)
async function suspend(app) {
  const closes = windows.find(app.id) ? ' and its window closes' : '';
  const sure = await askFirst(`Suspend ${app.title}?`,
    `It stops running${closes}. Its data stays on your ship, and it still gets updates. ${toResume()} to resume it.`,
    'Suspend', false);
  if (!sure) return;
  try {
    await closeFirst(app, () => apps.suspend(app.id));
    toast(`${app.title} is suspended. ${toResume()} to resume it.`);
  } catch (err) {
    console.warn(err);
    toast(`Your ship couldn’t suspend ${app.title}.`);
  }
}

async function resume(app) {
  let running;
  try {
    ({ running } = await apps.resume(app.id));
  } catch (err) {
    console.warn(err);
    toast(err.system
      ? `${app.title} isn’t made for the version of Urbit your ship runs, so your ship won’t start it yet.`
      : `Your ship couldn’t resume ${app.title}.`);
    return;
  }
  const now = await running;
  const title = apps.all.get(app.id)?.title ?? app.title;
  if (now === 'ready') toast(`${title} is running again.`);
  if (now === 'broken') toast(`${title} couldn’t start: ${apps.all.get(app.id)?.error}`);
}

async function uninstall(app) {
  const sure = await askFirst(
    `Uninstall ${app.title}?`,
    'It stops running and leaves your apps. Its data stays on your ship.',
    'Uninstall'
  );
  if (!sure) return;
  try {
    await closeFirst(app, () => apps.uninstall(app.id));
    toast(`${app.title} is uninstalled.`);
  } catch {
    toast(`Your ship couldn’t uninstall ${app.title}.`);
  }
}

// in an app's info: what another desk adds to it
function addedLine(app, parts) {
  const from = nameOf(added.get(app.id)?.from);
  const list = parts.join(' and ').replace(/ and (?=.* and )/g, ', ');
  const on = !prefs.addOff.includes(app.id);
  return `${on ? 'Its' : 'Turned off in its menu: its'} ${list}, from ${from}.`;
}

const infoSpec = (app) => ({
  id: `:info-${app.id}`, title: `${app.title} info`, w: 440, h: 560, render: (body) => renderInfo(body, app.id),
});

const guideSpec = { id: ':guide', title: 'For app developers', w: 860, h: 720, url: GUIDE };
// part: a section of it, such as 'tray'
const guide = (text, part) => make('button', {
  className: 'link', textContent: text,
  onclick: () => windows.open(part ? { ...guideSpec, url: `${GUIDE}#${part}`, goto: true } : guideSpec),
});

async function renderInfo(body, id) {
  let desk = null;
  let card;
  let parts = [];
  const source = updatesFrom({ ship, apps, toast }, { id, what: apps.all.get(id).title, desk: () => desk, changed: () => load() });
  const draw = () => {
    const app = apps.all.get(id);
    if (!app) return body.replaceChildren(make('p', { className: 'empty', textContent: 'This app is no longer on your ship.' }));
    const site = /^https?:\/\//.test(app.website ?? '') && make('a', { href: app.website, target: '_blank', rel: 'noopener', textContent: app.website });
    const rows = {
      Status: { ready: 'Running', paused: 'Suspended', installing: 'Installing', starting: 'Starting', broken: `Failed: ${app.error}` }[app.state],
      Version: app.version,
      Updates: desk && source.node,
      Waiting: desk?.wefts?.length ? `${desk.wefts.length === 1 ? 'An update is' : `${desk.wefts.length} updates are`} held until your ship’s system updates.` : null,
      Website: site,
      Card: card !== undefined && (card ? (card.from ? `Added by ${nameOf(card.from)}` : 'It has one of its own') : make('span', {}, 'None, so it stays an icon. ', guide('How to make one'))),
      Added: parts.length > 0 && addedLine(app, parts),
      License: app.license,
      Desk: `%${id}`,
      Hash: desk?.hash,
    };
    const had = source.node.contains(document.activeElement);
    source.draw();
    body.replaceChildren(make('div', { className: 'info' },
      make('header', {}, icon(app), make('div', {}, make('h2', { textContent: app.title }), make('p', { textContent: app.info ?? '' }))),
      make('dl', {}, ...Object.entries(rows).filter(([, value]) => value).flatMap(([name, value]) => [
        make('dt', { textContent: name }), make('dd', {}, value)]))));
    if (had) source.focus();
  };
  const load = async () => {
    const app = apps.all.get(id);
    [desk, card, parts] = await Promise.all([
      apps.desk(id).catch(() => null),
      app?.state === 'ready' ? linksOf(app).then((links) => links.card && { from: links.cardFrom }) : undefined,
      app ? addedParts(app) : [],
    ]);
    if (body.isConnected) draw();
  };
  const refresh = () => {
    if (!body.isConnected) return apps.removeEventListener('change', refresh);
    draw();
    load();
  };
  draw();
  await load();
  apps.addEventListener('change', refresh);
}

// --- the list --------------------------------------------------------------

let picked = -1; // the tile Enter opens; none until you search or press an arrow
const matches = () => {
  const query = $('search').value.trim().toLowerCase();
  const score = (app) => {
    const title = app.title.toLowerCase();
    if (title.startsWith(query)) return 0;
    if (title.includes(query) || app.id.includes(query)) return 1;
    return 2;
  };
  const list = apps.list();
  return query ? list.filter((app) => score(app) < 2).sort((a, b) => score(a) - score(b)) : list;
};

// what an app is filed under. Anything but a letter comes before A
const firstLetter = (title) => (/^\p{L}/u.test(title) ? title[0].normalize('NFD')[0].toUpperCase() : '#');

function drawTiles() {
  if ($('launcher').hidden || isCarrying()) return;
  const list = matches();
  const searching = $('search').value.trim() !== '';
  picked = Math.min(Math.max(picked, searching ? 0 : -1), list.length - 1);
  let letter = '';
  const tiles = list.flatMap((app, i) => {
    const tile = make('button', { className: 'tile', title: app.info ?? '' }, icon(app),
      make('span', { className: 'tile-name', textContent: app.title }));
    if (app.state !== 'ready') {
      tile.classList.add('off');
      tile.append(make('small', { textContent: { installing: 'Installing', starting: 'Starting', paused: 'Suspended', broken: 'Failed' }[app.state] }));
    }
    tile.classList.toggle('picked', i === picked);
    drawBadge(tile, app);
    drawLight(tile, app);
    tile.onclick = () => openApp(app);
    tile.onpointerdown = (e) => grabApp(tile, e, app.id, 'list');
    tile.oncontextmenu = (e) => showMenu(e, appMenu(app));
    const first = firstLetter(app.title);
    if (searching || first === letter) return [tile];
    letter = first;
    return [make('h2', { textContent: letter }), tile];
  });
  $('tiles').replaceChildren(
    ...(tiles.length ? tiles : [make('p', { className: 'empty', textContent: searching ? 'No app by that name on your ship.' : 'No apps on your ship yet.' })])
  );
  $('tiles').querySelector('.picked')?.scrollIntoView({ block: 'nearest' });
}

// pressing on an app leaves the keyboard with the search box
$('tiles').addEventListener('mousedown', (e) => e.target.closest('.tile') && e.preventDefault());
$('search').addEventListener('input', () => {
  picked = -1;
  drawTiles();
});
$('search').addEventListener('keydown', (e) => {
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (e.key === 'Enter') {
    const app = matches()[picked];
    if (app) openApp(app);
  } else if (step) {
    e.preventDefault();
    picked = Math.max(0, picked + step);
    drawTiles();
  }
});

// --- notifications ---------------------------------------------------------

// Nested under the app they came from, so a busy one can't bury the rest.

const FEW = 3; // from one app, until you ask for the rest
const unfolded = new Set(); // apps showing all of theirs

const unknownApp = (id) => ({ id, title: id, color: '#5f6d74', image: null });
function byApp(list) {
  const groups = new Map();
  for (const item of list) groups.set(item.app, [...(groups.get(item.app) ?? []), item]);
  return [...groups].map(([id, items]) => ({ app: apps.all.get(id) ?? unknownApp(id), items }));
}
const nest = (app, rows, ...extra) =>
  make('section', { className: 'nest' }, make('header', {}, icon(app), make('b', { textContent: app.title }), ...extra), ...rows);

function activeRow(app, thing) {
  const row = make('button', { className: 'notice going' }, make('i', { className: 'light' }),
    make('p', {}, make('b', { textContent: thing.title }), ...(thing.text ? [make('span', { textContent: thing.text })] : [])),
    make('time', { textContent: ago(thing.since) }));
  row.onclick = () => joinIn(app, thing);
  return row;
}

// Never reloads an app that's already open: that would end the call or the game.
function joinIn(app, thing) {
  closePanels();
  const win = windows.find(app.id);
  if (win?.frame) return windows.focus(win);
  const link = thing.link ? new URL(thing.link, location.origin) : null;
  if (app.url) openApp(app, link && /^https?:$/.test(link.protocol) ? link.href : undefined);
  else toast(`${app.title} has no window to open.`);
}

function noticeRow(app, notice) {
  const row = make('button', { className: 'notice' }, make('i', { className: notice.unread ? 'new' : '' }),
    make('p', { textContent: notice.text }), make('time', { textContent: ago(notice.time) }));
  row.classList.toggle('unread', notice.unread);
  row.onclick = () => {
    notices.seenOne(notice);
    if (app.url) openApp(app, notice.link);
    else toast(`${app.title} has no window to open.`);
  };
  return row;
}

// whether the bell is turned off, in Settings or in Landscape's
const hushed = () => shared.get('display', 'doNotDisturb') === true;

// what the bell counts. A phone has none: your sigil counts it there
const bellCount = () => (hushed() ? 0 : notices.unread());

function drawNotices() {
  const count = notices.unread();
  drawCount($('bell'), 'Notifications', bellCount());
  $('bell').classList.toggle('hushed', hushed());
  $('bell').title = hushed() ? 'Notifications. The bell is off' : 'Notifications';
  if (PHONE) {
    drawCount($('sigil'), 'Notifications and system', bellCount());
    const placed = board.node(':sigil');
    if (placed) paintSystem(placed, ':sigil');
  }
  const panel = $('notices');
  if (panel.hidden) return;
  const going = byApp(active.list.filter((thing) => onBell(thing.app)));
  // the card for what's going on goes when it's all over
  if (panel.dataset.show === 'active' && !going.length) return togglePanel('notices', false);
  const justActive = panel.dataset.show === 'active';
  const happened = justActive ? [] : byApp(notices.list.slice(0, 200).map((notice) => ({ ...notice, app: notice.desk, notice })));

  const list = make('div', { className: 'list' });
  if (going.length) {
    list.append(...(justActive ? [] : [make('h2', { textContent: 'Active now' })]), ...going.map(({ app, items }) => nest(app, items.map((thing) => activeRow(app, thing)))));
    if (happened.length) list.append(make('h2', { textContent: 'Earlier' }));
  }
  for (const { app, items } of happened) {
    const all = unfolded.has(app.id) || items.length <= FEW + 1;
    const rows = (all ? items : items.slice(0, FEW)).map(({ notice }) => noticeRow(app, notice));
    const fresh = items.filter((item) => item.unread).length;
    if (!all) {
      rows.push(make('button', { className: 'rest', textContent: `${items.length - FEW} more`, onclick: () => (unfolded.add(app.id), drawNotices()) }));
    }
    list.append(nest(app, rows, ...(fresh ? [make('span', { className: 'fresh', textContent: `${fresh} new` })] : [])));
  }
  if (!list.children.length) list.append(make('p', { className: 'empty', textContent: 'Nothing new.' }));

  const scrolled = panel.querySelector('.list')?.scrollTop ?? 0;
  panel.replaceChildren(
    // on a phone, what your sigil has on a computer goes first
    ...(PHONE && !justActive ? [make('div', { className: 'menu mine' }, ...systemItems())] : []),
    make('header', {}, make('h1', { textContent: justActive ? 'Active now' : 'Notifications' }),
      ...(count && !justActive ? [make('button', { textContent: 'Mark all as read', onclick: () => notices.seenAll() })] : []),
      ...(happened.length ? [make('button', { textContent: 'Clear all', onclick: clearNotices })] : []),
      ...(justActive ? [shut()] : [])),
    list
  );
  list.scrollTop = scrolled;
}

async function clearNotices() {
  try {
    await notices.clear();
  } catch (err) {
    console.warn(err);
    toast('Your ship couldn’t clear them. Try again in a moment.');
  }
}

// --- what's active -----------------------------------------------------------
// It's listed above the notifications for as long as it goes on, with a light on
// its app's icon. One that wants you, like a call coming in, shows that list by
// itself, as a card above the bar.

const rung = new Set(); // what has already asked for attention

function drawActive() {
  const things = active.list.filter((thing) => onBell(thing.app));
  drawNotices();

  // something that wants you opens the list by itself, unless you're busy in one
  const fresh = things.filter((thing) => thing.ring && !rung.has(`${thing.app} ${thing.id} ${thing.since}`));
  for (const thing of fresh) rung.add(`${thing.app} ${thing.id} ${thing.since}`);
  const open = Object.keys(panels).some((panel) => !$(panel).hidden) || $('find').classList.contains('on');
  if (fresh.length && !open && !hushed()) showNotices('active', true);
}

// --- icons on the right ------------------------------------------------------
// Calls, what's playing, what's moving and a wallet: each hidden until an app
// puts something in it (see tray.js). An app's own icon, after them. And a light
// while an app here is using the microphone, the camera or the screen (see
// media.js).

for (const [kind, { name, draw }] of Object.entries(KINDS)) {
  const button = make('button', { id: `tray-${kind}`, className: 'sign', title: name, hidden: true });
  button.setAttribute('aria-expanded', 'false');
  button.innerHTML = `<svg viewBox="0 0 20 20" aria-hidden="true">${draw}</svg>`;
  button.onclick = () => showSlot(kind);
  button.oncontextmenu = (e) => slotMenu(e, kind);
  $('bell').before(button);
}

// what you see in an icon: from apps that are running, and that you haven't kept out
const inTray = (kind) => tray.of(kind).filter((claim) =>
  apps.all.get(claim.app)?.state === 'ready' && !prefs.trayOff.includes(`${claim.app}/${claim.kind}`));
const trayRung = new Set(); // what has opened its list by itself, while it still asks
let trayUsed = ''; // which apps use which icons, to know when Settings has new switches

// the icons an app uses, and those you've kept it out of
const usedKinds = (id) => [...Object.keys(KINDS), ...OTHER].filter((kind) =>
  tray.kinds(id).includes(kind) || prefs.trayOff.includes(`${id}/${kind}`));
const switchName = (kind) => (KINDS[kind] ? `${KINDS[kind].name} icon` : kindName(kind));

function drawTray() {
  for (const kind of Object.keys(KINDS)) {
    const claims = inTray(kind);
    const button = $(`tray-${kind}`);
    button.hidden = !claims.length;
    const count = claims.reduce((sum, claim) => sum + claim.count, 0);
    drawCount(button, KINDS[kind].name, count);
    button.setAttribute('aria-label', count ? `${KINDS[kind].name}, ${count}` : KINDS[kind].name);
    button.classList.toggle('lit', claims.some((claim) => claim.lit));
  }
  drawOwn();
  // one that wants you, like a call coming in, opens its list once, as the bell
  // does. Not chats: they'd open all day.
  for (const claim of tray.list) {
    if (claim.kind === 'chats') continue;
    const key = `${claim.kind}/${claim.app}`;
    if (!claim.ring || !inTray(claim.kind).includes(claim)) trayRung.delete(key);
    else if (!trayRung.has(key)) {
      trayRung.add(key);
      const open = Object.keys(panels).some((panel) => !$(panel).hidden) || $('find').classList.contains('on');
      if (!open && !hushed()) showSlot(claim.kind, true, claim.kind === 'own' ? claim.app : '');
    }
  }
  drawChats();
  chats.draw();
  drawSlot();
  const used = tray.list.map((claim) => `${claim.app}/${claim.kind}`).sort().join(' ');
  if (used !== trayUsed) settings.redraw();
  trayUsed = used;
}

// an app's own icon: its drawing if it sent one, or else its icon
const ownButtons = new Map(); // app id -> its button
function drawOwn() {
  const claims = inTray('own');
  for (const [id, button] of ownButtons) {
    if (claims.some((claim) => claim.app === id)) continue;
    button.remove();
    ownButtons.delete(id);
  }
  let next = $('bell');
  for (const claim of [...claims].reverse()) {
    const app = apps.all.get(claim.app);
    let button = ownButtons.get(claim.app);
    if (!button) {
      button = make('button', { id: `tray-own-${claim.app}`, className: 'sign own' });
      button.setAttribute('aria-expanded', 'false');
      button.onclick = () => showSlot('own', undefined, claim.app);
      button.oncontextmenu = (e) => slotMenu(e, 'own', claim.app);
      ownButtons.set(claim.app, button);
    }
    // moved only if it has to: moving it would lose a click that's under way
    if (button.nextElementSibling !== next) next.before(button);
    next = button;
    const look = claim.icon || `${app.image} ${app.color}`;
    if (button.dataset.look !== look) {
      button.dataset.look = look;
      button.querySelector('svg, .icon')?.remove();
      button.prepend(claim.icon ? drawing(claim.icon) : icon(app));
    }
    const name = claim.title || app.title;
    button.title = name;
    drawCount(button, name, claim.count);
    button.classList.toggle('lit', claim.lit);
  }
}

// path data, 20 by 20, as a drawing like the others on the right
function drawing(d) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

// one: for an app's own icon, which app
function showSlot(kind, on, one = '') {
  const panel = $('slot');
  const same = panel.dataset.kind === kind && panel.dataset.one === one;
  $(panels.slot)?.setAttribute('aria-expanded', 'false');
  panels.slot = one ? `tray-own-${one}` : `tray-${kind}`;
  Object.assign(panel.dataset, { kind, one });
  togglePanel('slot', on ?? (panel.hidden || !same));
  drawSlot();
}

function drawSlot() {
  const panel = $('slot');
  if (panel.hidden) return;
  const { kind, one } = panel.dataset;
  const claims = inTray(kind).filter((claim) => !one || claim.app === one);
  if (!claims.length) return togglePanel('slot', false);
  const scrolled = panel.querySelector('.list')?.scrollTop ?? 0;
  let name = KINDS[kind]?.name;
  let list;
  let open = [];
  if (one) {
    // an app's own: just its list
    const [claim] = claims;
    const app = apps.all.get(claim.app);
    const rows = claim.rows.map((row) => slotRow(app, claim, row));
    name = claim.title || app.title;
    list = make('div', { className: 'list' }, ...(rows.length ? rows : [make('p', { className: 'nothing', textContent: 'Nothing here right now.' })]));
    open = [make('button', { textContent: `Open ${app.title}`, onclick: () => joinIn(app, {}) })];
  } else {
    list = make('div', { className: 'list' }, ...claims.map((claim) => {
      const app = apps.all.get(claim.app);
      const rows = claim.rows.map((row) => slotRow(app, claim, row));
      return nest(app, rows.length ? rows : [make('p', { className: 'nothing', textContent: 'Nothing here right now.' })],
        make('button', { className: 'go', textContent: 'Open', onclick: () => joinIn(app, {}) }));
    }));
  }
  panel.setAttribute('aria-label', name);
  panel.replaceChildren(make('header', {}, make('h1', { textContent: name }), ...open, shut()), list);
  list.scrollTop = scrolled;
}

function slotRow(app, claim, row) {
  const done = row.progress === null ? NaN : Number(row.progress);
  const what = make('button', { className: 'slot-what', onclick: () => joinIn(app, row) },
    make('b', { textContent: row.title || app.title }), ...(row.text ? [make('span', { textContent: row.text })] : []));
  return make('div', { className: 'slot-row' }, what,
    ...(Number.isFinite(done) ? [make('progress', { max: 1, value: Math.min(1, Math.max(0, done)) })] : []),
    ...(row.actions.length ? [make('div', { className: 'acts' }, ...row.actions.map((action) =>
      make('button', { className: 'push', textContent: action.label || action.id, onclick: (e) => press(app, claim, row, action, e.currentTarget) })))] : []));
}

async function press(app, claim, row, action, button) {
  button.disabled = true;
  try {
    await tray.press(claim, row, action);
  } catch (err) {
    console.warn(err);
    toast(`${app.title} didn’t take that.`);
  }
  button.disabled = false;
}

// one: for an app's own icon, which app
function slotMenu(e, kind, one = '') {
  const button = e.currentTarget;
  const claims = tray.of(kind).filter((claim) => apps.all.get(claim.app)?.state === 'ready' && (!one || claim.app === one));
  closePanels();
  showMenu(e, [
    ...claims.map((claim) => [`Open ${apps.all.get(claim.app).title}`, () => joinIn(apps.all.get(claim.app), {})]),
    null,
    ...claims.map((claim) => {
      const on = !prefs.trayOff.includes(`${claim.app}/${kind}`);
      const what = one ? 'Show this icon' : `${apps.all.get(claim.app).title} in ${kindName(kind)}`;
      return [what, () => setTrayOff(claim.app, kind, on), on];
    }),
  ], button);
}

function setTrayOff(app, kind, off) {
  const key = `${app}/${kind}`;
  prefs.trayOff = off ? [...new Set([...prefs.trayOff, key])] : prefs.trayOff.filter((one) => one !== key);
  save();
  drawTray();
  settings.freshen();
}

// microphone, camera and screen, as words: "microphone, camera and screen"
const inWords = (kinds) => kinds.join(' and ').replace(/ and (?=.* and )/g, ', ');

function drawMedia() {
  const { using } = media;
  const button = $('media');
  button.hidden = !using.length;
  const kinds = Object.keys(MEDIA).filter((kind) => using.some((one) => one.kinds.includes(kind)));
  button.innerHTML = kinds.map((kind) => `<svg viewBox="0 0 20 20" aria-hidden="true">${MEDIA[kind]}</svg>`).join('');
  const said = using.map(({ app, kinds }) => `In use by ${apps.all.get(app)?.title ?? app}: ${inWords(kinds)}`).join('\n');
  button.title = said;
  button.setAttribute('aria-label', said.replaceAll('\n', '. '));
}

$('media').onclick = (e) => {
  const again = opener === $('media');
  closePanels();
  if (again) return;
  showMenu(e, media.using.map(({ app, kinds }) => [`${apps.all.get(app)?.title ?? app}: ${inWords(kinds)}`, () => {
    const win = windows.find(app);
    if (win) windows.focus(win);
  }]), $('media'));
};

// --- panels and menus ------------------------------------------------------

const panels = { launcher: 'star', chats: 'bubble', slot: 'tray-calls', notices: PHONE ? 'sigil' : 'bell', system: 'sigil' };
function showNotices(what, on) {
  const same = $('notices').dataset.show === what;
  $('notices').dataset.show = what;
  togglePanel('notices', on ?? ($('notices').hidden || !same));
  drawNotices();
}
// for a card that may show by itself
function shut() {
  const button = make('button', { className: 'shut', title: 'Close', onclick: () => closePanels() });
  button.setAttribute('aria-label', 'Close');
  button.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg>';
  return button;
}
let opener = null; // the button the menu belongs to, if it stays lit

// a phone's open apps, side by side: a swipe up from under an app, or from the row
const switcher = PHONE ? new Switcher(windows, { face: (id) => windows.face(id), opened: () => (closePanels(), closeMenu()) }) : null;
if (PHONE) $('row').addEventListener('pointerdown', (e) => e.pointerType !== 'mouse' && swipeUp(e, () => switcher.open()));
// --- full size -------------------------------------------------------------------
// An app at full size covers the bar. The bar fades in at the bottom edge (see
// atEdge), and while it has something open.

const edge = make('div', { id: 'edge' });
document.body.append(edge);
const dockEdge = atEdge(edge, $('dock'), (on) => $('dock').classList.toggle('peek', on));
const showDock = dockEdge.peek;
windows.addEventListener('edge', (e) => (e.detail === 'bottom' ? dockEdge.out() : dockEdge.away()));

function drawCover() {
  // on a phone an app has the whole screen, and the strip under it
  document.body.classList.toggle('in-app', PHONE && Boolean(windows.active && !windows.active.min));
  const filling = windows.filling;
  $('windows').classList.toggle('filled', filling.length > 0);
  const covered = filling.includes(windows.active);
  // see where it went, as with the title bar
  if (covered && !document.body.classList.contains('covered')) showDock(1600);
  document.body.classList.toggle('covered', covered);
}
addEventListener('resize', drawCover); // a narrow window has no full size

function closeMenu() {
  $('menu').hidden = true;
  $('dock').classList.remove('has-menu');
  opener?.setAttribute('aria-expanded', 'false');
  opener = null;
}
function closePanels(except) {
  closeMenu();
  if (except !== 'find') find.close();
  for (const [panel, button] of Object.entries(panels)) {
    if (panel === except) continue;
    $(panel).hidden = true;
    $(button)?.setAttribute('aria-expanded', 'false');
  }
}
function togglePanel(panel, show = $(panel).hidden) {
  closePanels(panel);
  $(panel).hidden = !show;
  $(panels[panel])?.setAttribute('aria-expanded', String(show));
}
function toggleLauncher() {
  togglePanel('launcher');
  if ($('launcher').hidden) return;
  $('search').value = '';
  picked = -1;
  drawTiles();
  $('tiles').scrollTop = 0;
  // ready to type, but not with a finger: a keyboard would cover half the screen
  if (!PHONE && matchMedia('(hover: hover)').matches) $('search').focus();
}

// items: [label, action], with true or false after them if it's a setting, or
// null for a divider
function showMenu(e, items, button = null) {
  e.preventDefault();
  e.stopPropagation();
  closeMenu();
  opener = button;
  opener?.setAttribute('aria-expanded', 'true');
  const menu = $('menu');
  // [name, do, on] is a button, a switch when it has on; { group, items } is a name
  // that opens to show its items, which leave the menu open, so you see them change
  const entry = (item, stays) => {
    const button = make('button', { textContent: item[0] });
    const on = () => Boolean(typeof item[2] === 'function' ? item[2]() : item[2]);
    const setting = item[2] !== undefined;
    button.setAttribute('role', setting ? 'menuitemcheckbox' : 'menuitem');
    if (setting) button.setAttribute('aria-checked', String(on()));
    button.onclick = () => {
      if (!stays) closeMenu();
      item[1]();
      if (setting) button.setAttribute('aria-checked', String(on()));
    };
    return button;
  };
  menu.replaceChildren(
    ...items.filter((item, i) => item || i > 0).flatMap((item) => {
      if (!item) return [make('hr')];
      if (!item.group) return [entry(item)];
      const head = make('button', { className: 'group', textContent: item.group });
      head.setAttribute('role', 'menuitem');
      head.setAttribute('aria-expanded', 'false');
      const inner = make('div', { className: 'inner', role: 'group', hidden: true }, ...item.items.map((one) => entry(one, true)));
      inner.setAttribute('aria-label', item.group);
      head.onclick = () => {
        inner.hidden = !inner.hidden;
        head.setAttribute('aria-expanded', String(!inner.hidden));
        place();
      };
      return [head, inner];
    })
  );
  menu.hidden = false;
  $('dock').classList.toggle('has-menu', Boolean(e.currentTarget.closest?.('#dock')));
  // at the pointer, but above the bar, or under a button, rather than over what it's about;
  // above the button instead when there's no room under it
  const from = e.currentTarget.getBoundingClientRect?.();
  const gap = PHONE ? 16 : 5;
  const anchor = e.currentTarget.closest?.('#dock') ? { x: from.left, y: from.top - 14 }
    : button || !(e.clientX || e.clientY) ? { x: from.left, y: from.bottom + gap, above: from.top - gap }
      : { x: e.clientX, y: e.clientY };
  let up = null; // which way it went first, so opening a group doesn't move it about
  const place = () => {
    const { width, height } = menu.getBoundingClientRect();
    up ??= anchor.y + height > innerHeight - 8;
    menu.style.left = `${Math.max(8, Math.min(anchor.x, innerWidth - width - 8))}px`;
    menu.style.top = `${Math.max(8, up ? (anchor.above ?? anchor.y) - height : Math.min(anchor.y, innerHeight - height - 8))}px`;
  };
  place();
  menu.querySelector('button')?.focus({ preventScroll: true });
}

// some browsers say no
const toggleFullScreen = () =>
  (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())
    .catch(() => toast('This browser won’t go full screen.'));

$('star').onclick = toggleLauncher;
$('bubble').onclick = () => {
  togglePanel('chats');
  if (!$('chats').hidden) chats.open();
};
$('bubble').oncontextmenu = (e) => slotMenu(e, 'chats');
$('bell').onclick = () => showNotices('all');
$('sigil').onclick = () => {
  code = null;
  if (PHONE) return showNotices('all'); // with what's here on a computer at the top
  togglePanel('system');
  drawSystem();
};
// in a phone's row, these move about as apps do
if (PHONE) {
  $('star').onpointerdown = (e) => grabApp($('star'), e, ':star', 'row');
  $('sigil').onpointerdown = (e) => grabApp($('sigil'), e, ':sigil', 'row');
}
$('desk').addEventListener('contextmenu', (e) => {
  if (e.target.closest('.window, .placed, #find')) return;
  closePanels();
  showMenu(e, [
    ['Change background', () => (settings.go('look'), openSettings())],
    ['Minimise all windows', () => windows.minimiseAll()],
    [document.fullscreenElement ? 'Leave full screen' : 'Full screen', toggleFullScreen],
  ]);
});
addEventListener('pointerdown', (e) => {
  // taking apps out of the bar or putting them in is part of using the list
  if (!e.target.closest('.panel, #find, #star, #status button, .dock-app, #row, .placed, .bar-app, .ask')) closePanels();
}, true);
windows.addEventListener('touch', () => closePanels());
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closePanels();
  if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
    e.preventDefault();
    find.text.focus();
  }
});
$('menu').addEventListener('keydown', (e) => {
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (!step) return;
  e.preventDefault();
  const buttons = [...$('menu').querySelectorAll('button')].filter((button) => !button.closest('[hidden]'));
  buttons.at((buttons.indexOf(document.activeElement) + step) % buttons.length).focus();
});

// --- search ------------------------------------------------------------------

const find = new Find(ship, new Publishers(ship), {
  apps: () => apps.list(),
  publishers: () => apps.publishers(),
  open: (app) => openApp(app),
  places: [['Settings', openSettings], ['Profile', openProfile], ['Notifications', () => showNotices('all', true)], ['For app developers', openOurs(guideSpec)]],
  opened: () => closePanels('find'),
  toast,
  me: () => ({ name: me.name, picture: me.picture }),
  lookUp: (who, said) => lookUp(ship, who, said),
  // what apps on the ship offer to do with someone
  buttons: async (who) => {
    const list = apps.list().filter((app) => app.state === 'ready' && app.url);
    const links = await Promise.all(list.map((app) => linksOf(app).catch(() => null)));
    return list.flatMap((app, i) => {
      const person = links[i]?.person;
      return person ? [{ title: person.title || app.title, app, go: () => openApp(app, person.at(who)) }] : [];
    });
  },
});
apps.addEventListener('change', () => find.draw());

// --- look ------------------------------------------------------------------

const dark = matchMedia('(prefers-color-scheme: dark)');
function drawBackground() {
  const own = prefs.background === 'own' ? prefs.own : null;
  const chosen = prefs.background === 'own' && !own ? FIRST : prefs.background; // taken away
  const url = own ? own.url : chosen === 'none' ? null : `/apps/starscape/wall/${chosen}.jpg`;
  $('wallpaper').style.backgroundImage = url ? `url("${url}")` : '';
  // what the names on the desktop are drawn over
  document.documentElement.dataset.over = !url ? 'plain' : own ? own.over : DARK.includes(chosen) ? 'dark' : 'light';
}

// --- your own picture --------------------------------------------------------
// Kept in your storage, as your profile picture is, where anyone with its link
// can open it. The link is kept with the layout, so every browser you use has
// it, and so is whether it's light or dark, worked out here before it goes up:
// a browser isn't always let look into a picture from another site.

const LARGEST = [3840, 2400]; // what's kept of a picture: enough for a 4K screen

// its link, as a browser writes one (so with no quotes in it), and what's drawn over it
function asPicture({ url, over } = {}) {
  try {
    const link = new URL(url);
    return /^https?:$/.test(link.protocol) && ['light', 'dark'].includes(over) ? { url: link.href, over } : undefined;
  } catch {
    return undefined;
  }
}

// whether dark names or light ones read better on a picture
function lookAt(picture) {
  const canvas = make('canvas', { width: 64, height: 40 });
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  pen.drawImage(picture, 0, 0, 64, 40);
  const { data } = pen.getImageData(0, 0, 64, 40);
  const linear = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum += 0.2126 * linear(data[i]) + 0.7152 * linear(data[i + 1]) + 0.0722 * linear(data[i + 2]);
  return sum / (data.length / 4) > 0.19 ? 'light' : 'dark'; // where the two contrast equally
}

// Drawing it again keeps it to a sensible size, and leaves behind whatever the
// camera wrote in the file, like where it was taken.
async function tidyPicture(file) {
  let picture;
  try {
    picture = await createImageBitmap(file);
  } catch {
    throw new Error('unreadable');
  }
  const scale = Math.min(1, LARGEST[0] / picture.width, LARGEST[1] / picture.height);
  const canvas = make('canvas', { width: Math.round(picture.width * scale), height: Math.round(picture.height * scale) });
  const pen = canvas.getContext('2d');
  pen.fillStyle = '#000';
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.9, 0.8, 0.7]) {
    const jpeg = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', quality));
    if (jpeg && jpeg.size < 7.5e6) return jpeg;
  }
  throw new Error('too big');
}

// A new picture, or with none, no picture. One that's taken away stays in your
// storage: there's no taking a file out of it from here.
async function setOwn(file) {
  if (file) {
    const jpeg = await tidyPicture(file);
    const over = lookAt(await createImageBitmap(jpeg));
    const stored = (err) => Object.assign(err, { storage: true });
    const url = await storage.upload(jpeg, 'background.jpg').catch((err) => {
      throw stored(err);
    });
    const picture = asPicture({ url, over });
    if (!picture) throw stored(new Error(`storage gave back ${url}`));
    prefs.own = picture;
    prefs.background = 'own';
  } else {
    prefs.own = null;
    if (prefs.background === 'own') prefs.background = FIRST;
  }
  save();
  applyLook();
}
function applyLook() {
  drawBackground();
  const isDark = prefs.theme === 'dark' || (prefs.theme === 'auto' && dark.matches);
  document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
}
dark.addEventListener('change', applyLook);

const settings = makeSettings({
  ship, apps, shared, toast, guide,
  hearing: {
    // every app, and any other desk that has sent a notification
    list: () => [...apps.list(), ...notices.desks().filter((desk) => !apps.all.has(desk)).map((desk) => ({ ...unknownApp(desk), bare: true }))],
    icon: (app) => icon(app),
    onIcon, setOnIcon,
    onBell, setOnBell,
    // the icons on the right an app uses
    tray: {
      kinds: usedKinds,
      name: switchName,
      on: (id, kind) => !prefs.trayOff.includes(`${id}/${kind}`),
      set: (id, kind, on) => setTrayOff(id, kind, !on),
    },
  },
  // apps' own pages in Settings, from a line in their main page (see cards.js)
  theirs: {
    find: async () => {
      const list = apps.list().filter((app) => app.state === 'ready' && app.url);
      const links = await Promise.all(list.map((app) => linksOf(app).catch(() => null)));
      return list.flatMap((app, i) => {
        const page = links[i]?.settings;
        return page ? [{ app, url: page.url, title: page.title || app.title, from: page.from && nameOf(page.from) }] : [];
      });
    },
    follow: (id, link) => followCard(id, link),
  },
  look: {
    prefs,
    pictures: PICTURES,
    own: { url: () => prefs.own?.url, set: setOwn, storage },
    set: (changes) => {
      Object.assign(prefs, changes);
      save();
      applyLook();
    },
  },
});

// --- system ----------------------------------------------------------------

// your picture, or your sigil while you have none
let sigil = null;
const starMark = $('sigil').querySelector('svg').cloneNode(true); // until your sigil comes
function face(picture = me.picture) {
  const own = () => (sigil ? document.importNode(sigil, true) : make('span'));
  if (!picture) return own();
  const img = make('img', { src: picture, alt: '', draggable: false });
  img.onerror = () => img.replaceWith(own());
  return img;
}

// what's at the sigil's place, at the end of the row: your picture, your
// sigil, or the star until your sigil comes
const myMark = () => (me.picture ? face() : sigil ? document.importNode(sigil, true) : starMark.cloneNode(true));

function drawMe() {
  $('me-name').textContent = me.name || `~${ship.name}`;
  $('me-name').classList.toggle('named', Boolean(me.name));
  $('me-name').title = me.name ? `~${ship.name}` : '';
  const now = me.picture || (sigil ? 'sigil' : 'star');
  if ($('sigil').dataset.face !== now) {
    $('sigil').dataset.face = now;
    $('sigil').replaceChildren(myMark(), ...$('sigil').querySelectorAll(':scope > .badge'));
  }
  const placed = PHONE && board.node(':sigil'); // on a phone's home screen
  if (placed) paintSystem(placed, ':sigil');
  drawYou();
}

// what your sigil opens: on a phone, with the notifications under it
const drawYou = () => (PHONE ? drawNotices() : drawSystem());

function drawSystem() {
  if ($('system').hidden) return;
  $('system').replaceChildren(...systemItems());
}

function systemItems() {
  const you = make('button', { className: 'you', onclick: openProfile }, make('div', { className: 'face' }, face()),
    make('span', {}, make('b', { textContent: me.name || `~${ship.name}` }), make('small', { textContent: me.name ? `~${ship.name}` : 'Add a name and picture' })));
  return [
    you,
    make('hr'),
    make('button', { textContent: 'Profile', onclick: openProfile }),
    make('button', { textContent: 'Access code', ariaExpanded: String(Boolean(code)), onclick: toggleCode }),
    ...(code ? [make('div', { className: 'code' },
      make('p', { textContent: 'The password to your ship. Don’t share it.' }),
      make('code', { textContent: code }),
      make('button', { className: 'push', textContent: 'Copy', onclick: copyCode }))] : []),
    make('button', { textContent: 'Settings', onclick: openSettings }),
    // not every browser can, a phone's especially
    ...(document.fullscreenEnabled ? [make('button', {
      textContent: document.fullscreenElement ? 'Leave full screen' : 'Full screen',
      onclick: () => { closePanels(); toggleFullScreen(); },
    })] : []),
  ];
}

// your ship's +code, only while you're looking at it
let code = null;
async function toggleCode() {
  try {
    code = code ? null : (await ship.thread('code', 'ship')).replace(/^~/, '');
    drawYou();
  } catch (err) {
    console.warn(err);
    toast('Your ship didn’t answer. Try again in a moment.');
  }
}
function copyCode() {
  // the newer way to copy needs https, which many ships don't have
  getSelection().selectAllChildren(document.querySelector('.code code'));
  toast(document.execCommand('copy') ? 'Copied.' : 'Your browser wouldn’t copy it. It’s selected, so copy it yourself.');
}

async function drawSigil() {
  const res = await fetch(`/apps/starscape/sigil/~${ship.name}.svg`);
  if (!res.ok) return; // the star stands in
  const { documentElement: drawing } = new DOMParser().parseFromString(await res.text(), 'image/svg+xml');
  drawing.setAttribute('aria-hidden', 'true');
  drawing.removeAttribute('style'); // it comes with a size; ours depends on where it is
  sigil = drawing;
  me.dispatchEvent(new Event('change'));
  if (PHONE) board.draw(); // the one on the home screen too
}

// --- start -----------------------------------------------------------------

function drawLink() {
  $('link').textContent = { lost: 'Reconnecting', 'signed-out': 'Signed out' }[ship.status] ?? '';
  if (ship.status === 'signed-out') {
    $('link').replaceChildren(make('a', { href: '/~/login?redirect=/apps/starscape', textContent: 'Sign in again', style: 'color:inherit' }));
  }
}

async function start() {
  applyLook();
  drawRow();
  drawTimes();
  ship.addEventListener('status', drawLink);
  apps.addEventListener('change', () => {
    drawApps();
    drawNotices();
    drawTray();
    freshenIcons(apps.list(), 60000);
  });
  notices.addEventListener('change', () => {
    // what arrives for the app in front of you isn't news
    if (windows.active && !document.hidden && document.hasFocus()) notices.seen(windows.active.id);
    const fresh = new Set(notices.desks(60000));
    if (fresh.size) freshenIcons(apps.list().filter((app) => fresh.has(app.id)), 2000);
    drawNotices();
    drawApps();
  });
  active.addEventListener('change', () => {
    drawActive();
    drawApps();
  });
  tray.addEventListener('change', drawTray);
  added.addEventListener('change', () => {
    apps.redress();
    settings.relook();
  });
  // a desk that stops stops adding, so ask again when apps come or go
  let running = '';
  apps.addEventListener('change', () => {
    const now = [...apps.all.values()].map((app) => `${app.id} ${app.state}`).join();
    if (now !== running && running) added.load().catch(() => {});
    running = now;
  });
  media.addEventListener('change', drawMedia);
  me.addEventListener('change', drawMe);
  keepIconsFresh(() => apps.list());
  let front = null;
  windows.addEventListener('change', () => {
    drawBar();
    drawRow();
    drawCover();
    save();
    if (windows.active !== front) {
      front = windows.active;
      if (front) notices.seen(front.id);
    }
  });
  windows.addEventListener('stuck', () => toast(CROWDED, true));
  windows.addEventListener('unstuck', () => toast(null));
  addEventListener('pagehide', save);

  const slow = setTimeout(() => toast(CROWDED, true), 6000);
  await ship.start();
  shared.addEventListener('change', adopt);
  const sharing = shared.start().catch((err) => console.warn('No shared settings', err));
  me.start();
  added.start();
  drawMe();
  drawSigil().catch(console.warn);
  await apps.start();
  await Promise.race([sharing, new Promise((done) => setTimeout(done, 4000))]); // the layout, if it's quick
  clearTimeout(slow);
  toast(null);
  const specFor = (id) =>
    id === ':settings' ? settingsSpec
      : id === ':guide' ? guideSpec
      : id === ':profile' ? profileSpec
      : id.startsWith(':info-') ? apps.all.has(id.slice(6)) && infoSpec(apps.all.get(id.slice(6)))
      : apps.all.get(id)?.state === 'ready' && apps.all.get(id);
  // An app that's installing, starting or suspended has its window back when it
  // runs, and until it's uninstalled it's kept (see 'gone'). Info about an app
  // that isn't there goes.
  waiting = windows.restore(prefs.windows, specFor).filter((entry) => !entry.id.startsWith(':'));
  apps.addEventListener('change', () => {
    const runs = (entry) => apps.all.get(entry.id)?.state === 'ready' && !leaving.has(entry.id);
    const now = waiting.filter(runs);
    if (!now.length) return;
    waiting = waiting.filter((entry) => !now.includes(entry));
    windows.restore(now.filter((entry) => !windows.find(entry.id)), specFor, true);
  });
  restored = true;
  $('bar').classList.add('ready');
  drawBar();
  drawRow();
  board.draw();
  active.start();
  tray.start();
  await sharing;
  notices.start().catch((err) => console.warn('No notifications', err));
}

if (window.top !== window) {
  document.body.replaceChildren(make('p', { className: 'empty', textContent: 'Starscape is already open.' }));
} else {
  start().catch((err) => {
    console.error(err);
    toast('Starscape couldn’t reach your ship. Reload to try again.');
  });
}
