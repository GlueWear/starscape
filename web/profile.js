// Your name and picture, as others see them.

import { make } from './dom.js';

const SIZE = 480; // a picture's sides, in pixels
const LONGEST = 64; // a name, in bytes, as Tlon allows
const BIO = 2048; // a bio, in bytes, as Tlon allows
const bytes = (text) => new TextEncoder().encode(text).length;

// Drawing it again makes it small and square, and leaves behind whatever the
// camera wrote in the file, like where it was taken.
async function tidy(file) {
  const picture = await createImageBitmap(file);
  const side = Math.min(picture.width, picture.height);
  const canvas = make('canvas', { width: SIZE, height: SIZE });
  const pen = canvas.getContext('2d');
  pen.fillStyle = '#fff';
  pen.fillRect(0, 0, SIZE, SIZE);
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(picture, (picture.width - side) / 2, (picture.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  return new Promise((done, fail) => canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error('empty'))), 'image/jpeg', 0.88));
}

// face(picture): that picture, or your sigil if it's ''. Nothing is kept until
// Save: a chosen or removed picture shows at the top until then.
export function renderProfile(body, { ship, me, face, toast }) {
  let busy = false;
  let typed = null; // the name being typed, so an update doesn't undo it
  let told = null; // the same for the bio
  let chosen = null; // a picture not saved yet: { jpeg, url }, or { jpeg: null } to remove yours

  const named = () => (typed ?? me.name).trim();
  const about = () => (told ?? me.bio).trim();
  const changed = () => named() !== me.name || about() !== me.bio || Boolean(chosen);
  const choose = (next) => {
    if (chosen?.url) URL.revokeObjectURL(chosen.url);
    chosen = next;
    draw();
  };

  const pick = (file) => file && tidy(file).then(
    (jpeg) => choose({ jpeg, url: URL.createObjectURL(jpeg) }),
    (err) => {
      console.warn(err);
      toast('That picture couldn’t be used. Try a JPEG or PNG.');
    });

  // no picture: yours goes at Save, or there was none to begin with
  const remove = () => choose(me.picture ? { jpeg: null } : null);

  const save = async () => {
    if (busy || !changed()) return;
    const name = named();
    const bio = about();
    if (bytes(name) > LONGEST) return toast('That name is too long. Try one under 64 letters.');
    if (bytes(bio) > BIO) return toast('That bio is too long. Try one under 2,000 letters.');
    busy = true;
    draw();
    try {
      const changes = {};
      if (name !== me.name) changes.name = name;
      if (bio !== me.bio) changes.bio = bio;
      if (chosen) changes.picture = chosen.jpeg ? await me.upload(chosen.jpeg) : '';
      await me.save(changes);
      if (chosen && !chosen.jpeg) await me.upload(null);
      Object.assign(me, { name, bio });
      typed = null;
      told = null;
      choose(null);
      toast('Your profile is saved.');
    } catch (err) {
      console.warn(err);
      toast(err.tlon ? 'Tlon didn’t take that. A name can’t have a ship’s name in it.' : 'Your ship didn’t take that. Try again in a moment.');
    }
    busy = false;
    draw();
  };

  function draw() {
    if (!me.here) return body.replaceChildren(make('p', { className: 'empty', textContent: 'Getting your profile…' }));
    const focused = document.activeElement?.closest?.('.profile') && document.activeElement.name;
    const shown = chosen ? chosen.url ?? '' : me.picture;
    const name = make('input', { name: 'name', value: typed ?? me.name, placeholder: `~${ship.name}`, autocomplete: 'off', spellcheck: false });
    name.oninput = () => {
      typed = name.value;
      title.textContent = named() || `~${ship.name}`;
      button.disabled = busy || !changed();
    };
    // braces: a handler that gives back false stops the key from typing
    name.onkeydown = (e) => {
      if (e.key === 'Enter') save();
    };
    const bio = make('textarea', { name: 'bio', value: told ?? me.bio, rows: 4, placeholder: 'A little about you', spellcheck: true });
    bio.oninput = () => {
      told = bio.value;
      button.disabled = busy || !changed();
    };
    const button = make('button', { className: 'push', textContent: busy ? 'Saving…' : 'Save', disabled: busy || !changed(), onclick: save });
    const title = make('b', { textContent: named() || `~${ship.name}` });

    const file = make('input', { type: 'file', accept: 'image/*', hidden: true, onchange: () => pick(file.files[0]) });

    body.replaceChildren(make('div', { className: 'profile settings' },
      make('header', {}, make('div', { className: 'face' }, face(shown)), make('div', {},
        title, make('p', { textContent: `~${ship.name}` }))),
      make('section', {},
        make('h2', { textContent: 'Name' }),
        make('div', { className: 'row' }, name)),
      make('section', {},
        make('h2', { textContent: 'Picture' }),
        make('div', { className: 'row' },
          make('button', { className: 'push', disabled: busy, textContent: 'Choose a picture…', onclick: () => file.click() }),
          ...(shown ? [make('button', { className: 'push', disabled: busy, textContent: 'Remove', onclick: remove })] : []), file)),
      make('section', {},
        make('h2', { textContent: 'Bio' }),
        make('div', { className: 'row' }, bio)),
      make('div', { className: 'row' }, button),
      make('p', { textContent: 'Anyone who looks you up in Starscape sees this name and picture. Apps on your ship can use them too.' })));
    if (focused) {
      const field = body.querySelector(`[name="${focused}"]`);
      field?.focus();
    }
  }

  const refresh = () => (body.isConnected ? draw() : me.removeEventListener('change', refresh));
  draw();
  me.addEventListener('change', refresh);
}
