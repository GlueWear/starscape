// Settings: how Starscape looks, and what Landscape keeps in its own settings.
// Anything about a single app is in that app's menu instead, but for where its
// notifications show: that's here too, for every app at once.

import { make, askFirst } from './dom.js';
import { toShip } from './names.js';
import { Line } from './line.js';
import { GUIDE } from './cards.js';

const outside = (href, text) => make('a', { href, target: '_blank', rel: 'noopener', textContent: text });
const push = (text, onclick, props = {}) => make('button', { type: 'button', className: 'push', textContent: text, onclick, ...props });
const say = (...text) => make('p', {}, ...text);
const section = (title, ...rest) => make('section', {}, make('h2', { textContent: title }), ...rest);

// --- where updates come from -------------------------------------------------
// For the system and for any app. Whoever it follows can put code on your ship,
// so we ask first. what: how to call it in a sentence; desk(): what the ship says
// of it now; changed(): read that again
export function updatesFrom({ ship, apps, toast }, { id, what, desk, changed }) {
  const node = make('div', { className: 'source' });
  let typed = null; // the ship's name so far, while you're choosing one
  let busy = false;

  const attempt = async (work, done, wrong) => {
    busy = true;
    draw();
    try {
      await work();
      typed = null;
      toast(done);
    } catch (err) {
      console.warn(err);
      toast(wrong);
    }
    busy = false;
    await changed();
    draw();
  };

  const follow = async () => {
    const who = toShip(typed);
    const now = desk()?.sync;
    if (!who) return toast('That isn’t a ship’s name. One looks like ~sampel-palnet.');
    if (who === `~${ship.name}`) return toast('That’s your own ship. Choose another to get updates from.');
    if (who === now?.ship) return stopTyping();
    const sure = await askFirst(`Get updates from ${who}?`,
      `${what} will come from there from now on, and new versions install by themselves. That code runs on your ship, so only choose a ship you trust.`, 'Get updates');
    if (sure) await attempt(() => apps.follow(id, who, now?.desk), `Updates will come from ${who}.`, 'Your ship couldn’t change that. Try again in a moment.');
  };
  const stop = async () => {
    const sure = await askFirst('Stop updates?', `${what} stays at the version it has until you choose a ship to get updates from again.`, 'Stop updates');
    if (sure) await attempt(() => apps.unfollow(id, desk().sync), 'Updates are stopped.', 'Your ship couldn’t stop them. Try again in a moment.');
  };
  const startTyping = () => {
    typed = '';
    draw();
    focus();
  };
  const stopTyping = () => {
    typed = null;
    draw();
  };

  function draw() {
    const had = node.contains(document.activeElement);
    fill();
    if (had) focus();
  }
  const focus = () => node.querySelector('input:enabled, button:enabled')?.focus({ preventScroll: true });

  function fill() {
    const now = desk();
    if (!now) return node.replaceChildren(say('Asking your ship…'));
    const from = now.sync;
    const line = say(...(from ? ['Automatic, from ', make('b', { textContent: from.ship })] : ['None. It isn’t following a ship.']));
    if (typed === null) {
      return node.replaceChildren(line, make('div', { className: 'row' },
        push(from ? 'Change…' : 'Choose a ship…', startTyping, { disabled: busy }),
        ...(from ? [push('Stop updates…', stop, { disabled: busy })] : [])));
    }
    const name = make('input', { value: typed, placeholder: from?.ship ?? '~sampel-palnet', ariaLabel: 'Ship to get updates from', autocomplete: 'off', autocapitalize: 'none', spellcheck: false, disabled: busy });
    const go = push('Save', follow, { disabled: busy || !typed.trim() });
    name.oninput = () => {
      typed = name.value;
      go.disabled = !typed.trim();
    };
    name.onkeydown = (e) => {
      if (e.key === 'Enter' && typed.trim()) follow();
      if (e.key === 'Escape') (e.stopPropagation(), stopTyping());
    };
    node.replaceChildren(line, make('div', { className: 'row' }, name, go, push('Cancel', stopTyping, { disabled: busy })));
  }
  draw();
  return { node, draw, focus };
}

// --- the window --------------------------------------------------------------

// what each of the icons on the right an app can use is, as a switch
const TRAY_TEXT = {
  shared: 'What it has going on, in that icon at the bottom right, with any other app using it.',
  chats: 'Its conversations in the chat bubble at the bottom right, with any other app’s.',
  own: 'An icon of its own at the bottom right.',
};

// look: { prefs, set(changes), pictures, own: { url(), set(file), storage } }; guide(text):
// a link to the guide; hearing: where each app's notifications show (see main.js);
// theirs: { find() the apps' own pages, as [{ app, url, title }], follow(id, link)
// for a link in one }
export function makeSettings({ ship, apps, shared, toast, look, guide, hearing, theirs }) {
  let page = 'look';
  let drawn = null; // the page on show, kept where it was scrolled to when drawn again
  let body = null;
  let live = []; // what on this page shows a setting, kept right without drawing it all again
  let saving = false; // your own picture, on its way to your storage
  let pages = []; // the apps' own pages, from the last look
  let looked = false; // whether we've looked since Settings opened
  let line = null; // the connection an app's page on show shares

  const PAGES = {
    look: ['Look', drawLook],
    ship: ['Your ship', drawShip],
    notices: ['Notifications', drawQuiet],
    storage: ['Storage', drawStorage],
    makers: ['Developers', drawMakers],
  };

  const freshen = () => live.forEach((show) => show());
  const kept = (button, name, on) => {
    live.push(() => button.setAttribute(name, String(on())));
    live.at(-1)();
    return button;
  };

  const theirsAt = (id) => pages.find((one) => `app:${one.app.id}` === id);

  function draw() {
    live = [];
    if (page.startsWith('app:') && !theirsAt(page) && looked) page = 'look';
    const button = (id, name) => {
      const it = make('button', { textContent: name, onclick: () => go(id) });
      if (id === page) it.setAttribute('aria-current', 'page');
      return it;
    };
    const list = make('nav', { ariaLabel: 'Settings' }, ...Object.entries(PAGES).map(([id, [name]]) => button(id, name)),
      ...(pages.length ? [make('h3', { textContent: 'From your apps' }), ...pages.map((one) => button(`app:${one.app.id}`, one.title))] : []));
    const had = body.contains(document.activeElement);
    // an app's page stays as it is, as drawing it again would load it again
    const frame = body.querySelector('iframe.theirs');
    if (drawn === page && frame && frame.dataset.url === theirsAt(page)?.url) {
      body.querySelector('.prefs nav').replaceWith(list);
      if (had && !frame.contains(document.activeElement)) list.querySelector('[aria-current]')?.focus({ preventScroll: true });
      return;
    }
    stopTheirs();
    const box = make('div', { className: 'settings' });
    const top = drawn === page ? body.scrollTop : 0;
    body.replaceChildren(make('div', { className: 'prefs' }, make('div', {}, list, box)));
    if (had) list.querySelector('[aria-current]')?.focus({ preventScroll: true });
    if (page.startsWith('app:')) drawTheirs(box, theirsAt(page));
    else PAGES[page][1](box);
    body.scrollTop = top;
    drawn = page;
  }

  // An app's own page, as it is, sharing our connection as its window would. It's
  // as tall as it needs to be, and Settings scrolls.
  function drawTheirs(box, one) {
    box.classList.add('theirs');
    if (!one) return box.append(make('p', { className: 'getting', textContent: 'Getting it…' }));
    const frame = make('iframe', { className: 'theirs', title: `${one.title} settings` });
    frame.dataset.url = frame.src = one.url;
    if (one.from) box.append(say(`Added to ${one.app.title} by ${one.from}. You can turn it off in ${one.app.title}’s menu.`));
    box.append(frame);
    const here = (link) => link.split('#')[0] === frame.contentWindow.location.href.split('#')[0];
    const mine = new Line(ship, frame.contentWindow, () => mine.held > 0 && console.warn(`${one.app.title}: its page in Settings holds a connection of its own. See ${GUIDE}#settings`),
      (link, inside) => (inside || here(link) ? false : theirs.follow(one.app.id, link)), one.app.id);
    line = mine;
    frame.onload = () => {
      try {
        const doc = frame.contentDocument;
        const fit = () => (frame.style.height = `${Math.max(120, doc.documentElement.scrollHeight)}px`);
        new ResizeObserver(fit).observe(doc.documentElement);
        if (doc.body) new ResizeObserver(fit).observe(doc.body);
        fit();
      } catch {
        frame.style.height = '480px'; // another site: as tall as we can guess
      }
    };
  }

  function stopTheirs() {
    line?.close();
    line = null;
  }

  // the apps' own pages: asked for each time Settings opens, though each app's
  // answer is kept until it changes
  async function lookForTheirs() {
    looked = false;
    let found = [];
    try {
      found = await theirs.find();
    } catch (err) {
      console.warn(err);
    }
    found.sort((a, b) => a.title.localeCompare(b.title));
    const said = (list) => list.map((one) => `${one.app.id} ${one.url} ${one.title} ${one.from}`).join();
    const changed = said(found) !== said(pages);
    pages = found;
    looked = true;
    if ((changed || page.startsWith('app:')) && body?.isConnected) draw();
  }

  function go(to) {
    page = to;
    if (body?.isConnected) draw();
  }

  // a setting that's on or off, kept on the ship with Landscape's
  const toggle = (name, text, bucket, key) => {
    const on = () => shared.get(bucket, key) === true;
    const button = make('button', { className: 'switch' },
      make('span', {}, make('b', { textContent: name }), make('small', { textContent: text })), make('i'));
    button.setAttribute('role', 'switch');
    button.onclick = () => shared.set(bucket, key, !on()).catch((err) => {
      console.warn(err);
      toast('Your ship couldn’t save that. Try again in a moment.');
    });
    return kept(button, 'aria-checked', on);
  };

  // a box to fill in, with its name over it
  const field = (name, value, props = {}) => {
    const input = make('input', { value, autocomplete: 'off', autocapitalize: 'none', spellcheck: false, ...props });
    return { input, node: make('label', {}, make('span', { textContent: name }), input) };
  };

  // boxes to fill in together. save(changes) gets the ones that are different
  const form = (fields, save) => {
    const was = Object.fromEntries(Object.entries(fields).map(([id, { input }]) => [id, input.value]));
    const changes = () => Object.entries(fields).map(([id, { input }]) => [id, input.value.trim()]).filter(([id, value]) => value !== was[id]);
    const button = make('button', { className: 'push', textContent: 'Save', disabled: true });
    const node = make('form', {}, ...Object.values(fields).map((one) => one.node), make('div', { className: 'row' }, button));
    node.oninput = () => (button.disabled = !changes().length);
    node.onsubmit = async (e) => {
      e.preventDefault();
      const now = changes();
      button.disabled = true;
      try {
        if (!now.length || (await save(Object.fromEntries(now))) === false) return;
        for (const [id, value] of now) was[id] = fields[id].input.value = value;
        toast('Saved.');
      } catch (err) {
        console.warn(err);
        toast('Your ship couldn’t save that. Try again in a moment.');
      } finally {
        button.disabled = !changes().length;
      }
    };
    return node;
  };

  // --- look ------------------------------------------------------------------

  function drawLook(box) {
    const { prefs, set, pictures, own } = look;
    const { storage } = own;
    storage.start();
    const pick = (key, value, props) => kept(
      make('button', { ...props, onclick: () => (set({ [key]: value }), freshen()) }), 'aria-pressed', () => prefs[key] === value);
    const keep = async (file) => {
      if (saving) return;
      saving = true;
      if (body?.isConnected) draw();
      try {
        await own.set(file);
      } catch (err) {
        console.warn(err);
        toast(err.storage ? 'Your storage didn’t take the picture. Check its settings in Settings › Storage.' : {
          unreadable: 'That picture couldn’t be read. A JPEG or PNG will do.',
          'too big': 'That picture is too big to keep.',
        }[err.message] ?? 'That didn’t work. Try again in a moment.');
      }
      saving = false;
      if (body?.isConnected) draw();
    };
    const file = make('input', { type: 'file', accept: 'image/*', hidden: true, onchange: () => file.files[0] && keep(file.files[0]) });
    const url = own.url();
    const nowhere = storage.here && !storage.way; // no storage to put one in
    const tiles = Object.entries(pictures).map(([id, name]) => {
      const button = pick('background', id, { title: name, ariaLabel: name });
      button.style.backgroundImage = `url(/apps/starscape/wall/${id}.jpg)`;
      return button;
    });
    if (url) {
      const mine = pick('background', 'own', { title: 'Your picture', ariaLabel: 'Your picture' });
      mine.style.backgroundImage = `url("${url}")`;
      tiles.push(mine);
    } else if (!nowhere) {
      tiles.push(make('button', { className: 'add', textContent: saving ? 'Saving…' : 'Your own…', disabled: saving || !storage.here, onclick: () => file.click() }));
    }
    tiles.push(pick('background', 'none', { title: 'None', ariaLabel: 'None', textContent: 'None' }));
    const away = url ? [make('button', { className: 'push', textContent: 'Remove', disabled: saving, onclick: () => keep(null) })] : [];
    const yours = nowhere
      ? [say('A picture is kept in your storage, and you haven’t set one up yet.'),
        make('div', { className: 'row' }, make('button', { className: 'push', textContent: 'Set up storage…', onclick: () => go('storage') }), ...away)]
      : [...(url ? [make('div', { className: 'row' },
        make('button', { className: 'push', textContent: saving ? 'Saving…' : 'Choose another…', disabled: saving, onclick: () => file.click() }), ...away)] : []),
      say('Your own picture is kept in your storage, where anyone with its link can open it.')];
    box.append(
      section('Background', make('div', { className: 'walls' }, ...tiles), ...yours, file),
      section('Appearance', make('div', { className: 'choice' },
        ...[['auto', 'Match system'], ['light', 'Light'], ['dark', 'Dark']].map(([id, textContent]) => pick('theme', id, { textContent })))),
      say('These are kept on your ship, so they’re the same wherever you sign in. So are your bar and desktop, but phones have a home screen of their own, apart from computers’, as they have less room.'));
  }

  // --- your ship ---------------------------------------------------------------

  async function drawShip(box) {
    let desks = null;
    const facts = make('dl');
    const held = make('div', { className: 'held' });
    const source = updatesFrom({ ship, apps, toast }, { id: 'base', what: 'Your ship’s system', desk: () => desks?.base, changed: read });
    let runtime = 'Checking…';
    let kernel = null;

    const tell = () => {
      const rows = { Ship: `~${ship.name}`, 'Base hash': desks?.base?.hash ?? 'Asking your ship…', Kernel: kernel, Runtime: runtime };
      facts.replaceChildren(...Object.entries(rows).filter(([, value]) => value).flatMap(([name, value]) => [
        make('dt', { textContent: name }), make('dd', {}, value)]));
    };

    async function read() {
      const lag = ship.scry('hood', '/kiln/lag').catch(() => false);
      desks = await apps.desks().catch(() => desks);
      tell();
      source.draw();
      held.replaceChildren(...waiting(desks ?? {}, await lag, read));
    }

    box.append(section('System', facts, held), section('System updates', source.node));
    tell();
    read();

    // the ship asks urbit.org what the latest one is, so this can take a moment
    const number = (one) => /~\.(\d[\w.-]*)/.exec(one?.rev ?? '')?.[1];
    try {
      const { cur, next } = await ship.thread('runtime-version', 'vere-update');
      const have = number(cur);
      const latest = number(next) ?? have;
      if (cur.zuse) kernel = `%zuse ${cur.zuse}`;
      runtime = latest === have ? `Vere ${have}, the latest`
        : make('span', {}, `Vere ${have}. Version ${latest} is out. `, outside('https://docs.urbit.org/user-manual/os/updates', 'How to update it'));
    } catch (err) {
      console.warn(err);
      runtime = 'Couldn’t check. Try again in a moment.';
    }
    tell();
  }

  // A system update that can't go in yet: the runtime is too old for it, or apps are.
  // Suspending those lets it through, and they come back when they're updated.
  function waiting(desks, lag, read) {
    const next = Math.max(...(desks.base?.wefts ?? []).map((weft) => weft.kelvin));
    if (!Number.isFinite(next)) return [];
    const behind = Object.keys(desks).filter((id) => id !== 'base' && desks[id].zest === 'live' && !desks[id].wefts.some((weft) => weft.kelvin === next));
    const names = behind.map((id) => apps.all.get(id)?.title ?? `%${id}`).join(', ');
    const tryIt = (text) => push(text, async () => {
      if (behind.length && !lag && !(await askFirst('Update your system?', `These stop until their makers update them: ${names}. Their data stays on your ship.`, 'Suspend and update'))) return;
      try {
        await ship.poke('hood', 'kiln-bump', null);
        toast('Your ship is trying the update. This can take a few minutes.');
      } catch (err) {
        console.warn(err);
        toast('Your ship couldn’t start the update. Try again in a moment.');
      }
      read();
    });
    const ours = behind.find((id) => id === 'landscape' || id === 'starscape'); // we'd be gone too
    if (lag) return [say('A system update is waiting for a newer runtime. Update the runtime, then try again.'), make('div', { className: 'row' }, tryIt('Try again'))];
    if (ours) return [say(`A system update is waiting for a new version of ${ours === 'landscape' ? 'Landscape' : 'Starscape'}. Nothing to do until then.`)];
    if (!behind.length) return [say('A system update is ready but hasn’t gone in.'), make('div', { className: 'row' }, tryIt('Try again'))];
    return [say(`A system update is waiting for ${behind.length === 1 ? 'an app that doesn’t' : `${behind.length} apps that don’t`} work with it yet: ${names}.`),
      make('div', { className: 'row' }, tryIt('Suspend and update…'))];
  }

  // --- notifications ---------------------------------------------------------------
  // Landscape's bell goes by the same switch. Then each app's own, as in its menu,
  // folded away until you open it.

  const opened = new Set(); // apps showing their switches

  function drawQuiet(box) {
    const { list, icon, onIcon, setOnIcon, onBell, setOnBell, tray } = hearing;
    box.append(section('Notifications',
      toggle('Turn off the bell', 'It shows no number and doesn’t open by itself. Click it to see what came in.', 'display', 'doNotDisturb'),
      say('Icons aren’t affected.')));

    // where an app's show, in a few words
    const where = (app) => {
      const on = [!app.bare && onIcon(app.id) && 'icon', onBell(app.id) && 'bell'].filter(Boolean);
      if (!on.length) return 'Off';
      const text = on.join(' and ');
      return text[0].toUpperCase() + text.slice(1) + (on.length === 1 && !app.bare ? ' only' : '');
    };
    const one = (app) => {
      const flip = (name, text, on, set) => {
        const button = make('button', { className: 'switch' },
          make('span', {}, make('b', { textContent: name }), make('small', { textContent: text })), make('i'));
        button.setAttribute('role', 'switch');
        button.onclick = () => (set(app.id, !on(app.id)), freshen());
        return kept(button, 'aria-checked', () => on(app.id));
      };
      const now = make('small');
      live.push(() => (now.textContent = where(app)));
      live.at(-1)();
      const head = make('button', { className: 'fold' }, icon(app), make('b', { textContent: app.title }), now);
      const inner = make('div', { className: 'unfolded', hidden: !opened.has(app.id) },
        ...(app.bare ? [] : [flip('On icon', 'A number on its icon, and a light while something’s going on there.', onIcon, setOnIcon)]),
        flip('On bell', 'Listed and counted under the bell. A call or the like opens a card above the bar.', onBell, setOnBell),
        // the icons on the right it has used
        ...tray.kinds(app.id).map((kind) => flip(tray.name(kind), TRAY_TEXT[kind] ?? TRAY_TEXT.shared,
          (id) => tray.on(id, kind), (id, on) => tray.set(id, kind, on))));
      head.setAttribute('aria-expanded', String(!inner.hidden));
      head.onclick = () => {
        if (!opened.delete(app.id)) opened.add(app.id);
        inner.hidden = !opened.has(app.id);
        head.setAttribute('aria-expanded', String(!inner.hidden));
      };
      return make('div', { className: 'hears' }, head, inner);
    };
    box.append(section('Apps',
      say('An app’s notifications can show on its icon, under the bell, both or neither. An app that uses the icons at the bottom right or the chat bubble has a switch for each. The same switches are under Notifications when you right-click it.'),
      make('div', { className: 'hearing' }, ...list().map(one))));
  }

  // --- storage ---------------------------------------------------------------------

  async function drawStorage(box) {
    const about = say('Where apps keep the pictures and files you share: S3 storage of your own. ', outside('https://docs.urbit.org/user-manual/os/s3', 'How to set it up'));
    box.append(section('File storage', about, say('Asking your ship…')));
    let keys;
    let place;
    try {
      [keys, place] = (await Promise.all([ship.scry('storage', '/credentials'), ship.scry('storage', '/configuration')])).map((told) => Object.values(told['storage-update'])[0]);
    } catch (err) {
      console.warn(err);
      return box.replaceChildren(section('File storage', about, say('Your ship’s storage settings didn’t answer. Try again in a moment.')));
    }
    const change = (json) => ship.poke('storage', 'storage-action', json);
    const fields = {
      'set-endpoint': field('Endpoint', keys.endpoint, { placeholder: 'https://' }),
      'set-access-key-id': field('Access key ID', keys.accessKeyId),
      'set-secret-access-key': field('Secret access key', keys.secretAccessKey, { className: 'secret' }),
      'set-region': field('Region', place.region),
      'set-current-bucket': field('Bucket', place.currentBucket),
      'set-public-url-base': field('Public address (usually left empty)', place.publicUrlBase),
    };
    const parts = [about];
    // ships on Tlon's hosting come with some
    if (place.presignedUrl || place.service === 'presigned-url') {
      let hosted = place.service === 'presigned-url';
      const button = make('button', { className: 'switch' }, make('span', {}, make('b', { textContent: 'Use Tlon’s storage' }), make('small', { textContent: 'It comes with Tlon’s hosting. Turn this off to use your own, below.' })), make('i'));
      button.setAttribute('role', 'switch');
      button.onclick = async () => {
        hosted = !hosted;
        freshen();
        await change({ 'toggle-service': hosted ? 'presigned-url' : 'credentials' }).catch(() => {
          hosted = !hosted;
          freshen();
          toast('Your ship couldn’t save that. Try again in a moment.');
        });
      };
      parts.push(kept(button, 'aria-checked', () => hosted));
    }
    parts.push(form(fields, async (changes) => {
      for (const [what, value] of Object.entries(changes)) await change({ [what]: value });
    }));
    box.replaceChildren(section('File storage', ...parts));
  }

  function drawMakers(box) {
    const parts = [
      ['icon', 'A live icon', 'An icon the app draws itself, like today’s verse or a score. It can tell the time, too.'],
      ['card', 'A card', 'A small live page that takes over from the icon when it’s made bigger on the desktop.'],
      ['notify', 'Notifications', 'News under the bell, and a count on the icon, from %hark as for Landscape.'],
      ['active', 'Active notifications', 'Calls, games and anything going on right now, in a card above the bar.'],
    ];
    const availables = [
      ['tray', 'Icons on the right', 'Calls, Now playing, Transfers and Wallet, shared by every app, or an icon of the app’s own.'],
      ['chats', 'The chat bubble', 'An app’s conversations, with any other app’s, counted on the bubble.'],
      ['settings', 'A page in Settings', 'The app’s own settings, here under From your apps.'],
      ['profile', 'Your profile', 'The name and picture set here, for an app to use instead of asking again.'],
      ['person', 'A button for people', 'Something to do with someone found in the search box, like Message or Invite.'],
      ['links', 'Adding to another app', 'A card, a page in Settings, a button for people or an icon, from another desk, for an app that hasn’t got its own.'],
      ['style', 'Style guide', 'Fonts, sizes, colors and icons that fit in, and a stylesheet to use if you like.'],
    ];
    const list = (items) => make('dl', { className: 'parts' }, ...items.flatMap(([part, name, what]) => [make('dt', {}, guide(name, part)), make('dd', { textContent: what })]));
    box.append(section('For app developers',
      say('Apps work in Starscape as they are. This is what they can add.'),
      list(parts)),
    section('Availables',
      say('Places in Starscape that are open to any app.'),
      list(availables),
      say(guide('The whole guide'), ', with examples.')));
  }

  shared.addEventListener('change', freshen);
  // whether there's storage for your own picture, once Look has asked
  look.own.storage.addEventListener('change', () => page === 'look' && body?.isConnected && draw());
  return {
    go,
    render: (into) => {
      body = into;
      drawn = null;
      draw();
      lookForTheirs();
    },
    redraw: () => body?.isConnected && draw(),
    freshen: () => body?.isConnected && freshen(),
    // the apps' own pages may have changed
    relook: () => body?.isConnected && lookForTheirs(),
    // the window is gone: so is the app's page in it
    closed: () => stopTheirs(),
  };
}
