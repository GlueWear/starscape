// Active notifications: what is going on right now, like a call or a game. Not
// something that happened, so it isn't read or cleared; it's there until it ends.
//
// Any app can have them by telling the starscape agent. What to send is written
// at the top of app/starscape.hoon, and in the guide at /apps/starscape/guide.html.

export class Active extends EventTarget {
  #told = []; // from apps that tell us
  #timer = null;

  constructor(ship) {
    super();
    this.ship = ship;
  }

  // { app, id, title, text, link, ring, since, until }, newest first
  get list() {
    const now = Date.now();
    return this.#told.filter((thing) => thing.until > now).sort((a, b) => b.since - a.since);
  }

  has(app) {
    return this.list.some((thing) => thing.app === app);
  }

  start() {
    this.ship.subscribe('starscape', '/active', (fact) => {
      this.#told = fact.active;
      this.#changed();
    });
  }

  #changed() {
    this.dispatchEvent(new Event('change'));
    clearTimeout(this.#timer);
    const ends = this.list.map((thing) => thing.until).filter(Number.isFinite);
    if (ends.length) this.#timer = setTimeout(() => this.#changed(), Math.min(2 ** 31 - 1, Math.min(...ends) - Date.now() + 100));
  }
}
