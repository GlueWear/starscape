// The icons on the right that apps can use: calls, what's playing, what's
// moving, and a wallet, shared by every app that uses them; an icon of an app's
// own; and the chat bubble, shared by every app that has chats. Each
// stays hidden until an app on your ship puts something in it. What to send is
// at the top of app/starscape.hoon, and in the guide at
// /apps/starscape/guide.html#tray.

export const KINDS = {
  calls: {
    name: 'Calls',
    draw: '<path d="M7.4 3.2 5.3 3C4 2.9 2.9 4 3 5.3c.5 6.3 5.4 11.2 11.7 11.7 1.3.1 2.4-1 2.3-2.3l-.2-2.1-3.3-1.4-1.7 1.7a8.6 8.6 0 0 1-4.3-4.3l1.7-1.7z"/>',
  },
  music: {
    name: 'Now playing',
    draw: '<path d="M7.6 14.6V4.5l8.8-1.8v10.1"/><circle cx="5.4" cy="14.6" r="2.2"/><circle cx="14.2" cy="12.8" r="2.2"/>',
  },
  transfers: {
    name: 'Transfers',
    draw: '<path d="M6.6 16.5v-13M3.4 6.7l3.2-3.2 3.2 3.2M13.4 3.5v13M10.2 13.3l3.2 3.2 3.2-3.2"/>',
  },
  wallet: {
    name: 'Wallet',
    draw: '<path d="M14.6 6.4V3.8L3 5v11.2h14V6.4H3M17 9.5h-3.6v3.6H17"/>',
  },
};

// besides the shared ones: the chat bubble, and an app's own icon
export const OTHER = ['chats', 'own'];

// what an icon is called, as a switch
export const kindName = (kind) => KINDS[kind]?.name ?? (kind === 'chats' ? 'Chat bubble' : 'Icon on the right');

export class Tray extends EventTarget {
  #told = [];
  #timer = null;

  constructor(ship) {
    super();
    this.ship = ship;
  }

  start() {
    this.ship.subscribe('starscape', '/tray', (fact) => {
      this.#told = (fact.tray ?? []).filter((claim) => claim.kind in KINDS || OTHER.includes(claim.kind));
      this.#changed();
    });
  }

  // { kind, app, agent, count, lit, ring, rows, when, until, icon, title }: what
  // hasn't run out
  get list() {
    const now = Date.now();
    return this.#told.filter((claim) => claim.until === null || claim.until > now);
  }

  // what's in one icon, by app, so the list keeps its order as it changes
  of(kind) {
    return this.list.filter((claim) => claim.kind === kind).sort((a, b) => a.app.localeCompare(b.app));
  }

  // the icons an app has something in
  kinds(app) {
    return [...Object.keys(KINDS), ...OTHER].filter((kind) => this.list.some((claim) => claim.app === app && claim.kind === kind));
  }

  // someone pressed one of an app's buttons: tell it
  press(claim, row, action) {
    return this.ship.poke(claim.agent, 'json', { starscape: { kind: claim.kind, row: row.id, action: action.id } });
  }

  #changed() {
    this.dispatchEvent(new Event('change'));
    clearTimeout(this.#timer);
    const ends = this.list.map((claim) => claim.until).filter(Number.isFinite);
    if (ends.length) this.#timer = setTimeout(() => this.#changed(), Math.min(2 ** 31 - 1, Math.min(...ends) - Date.now() + 100));
  }
}
