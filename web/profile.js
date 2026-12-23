// Your name and picture, as others see them.

import { make } from './dom.js';

const SIZE = 480; // a picture's sides, in pixels
const LONGEST = 64; // what Starscape keeps, in bytes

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

// face(): your picture, or your sigil
export function renderProfile(body, { ship, me, face, toast }) {
  let busy = '';
  let typed = null; // the name being typed, so an update doesn't undo it

  const attempt = async (what, work, wrong) => {
    busy = what;
    draw();
    try {
      await work();
    } catch (err) {
      console.warn(err);
      toast(wrong);
    }
    busy = '';
    draw();
  };

  const saveName = () => {
    const name = (typed ?? me.name).trim();
    if (new TextEncoder().encode(name).length > LONGEST) return toast('That name is too long. Try one under 64 letters.');
    return attempt('name', async () => {
      await me.save({ name });
      me.name = name;
      typed = null;
      toast(name ? 'Your name is changed.' : 'Your name is removed. You’ll show as your ship.');
    }, 'Your ship didn’t take that name.');
  };

  const usePicture = (file) => file && attempt('picture', async () => {
    const jpeg = await tidy(file);
    await me.save({ picture: await me.upload(jpeg) });
    toast('Your picture is changed.');
  }, 'That picture couldn’t be used. Try a JPEG or PNG.');

  const remove = () => attempt('picture', async () => {
    await me.save({ picture: '' });
    await me.upload(null);
    toast('Your picture is removed.');
  }, 'Your ship couldn’t remove the picture.');

  function draw() {
    if (!me.here) return body.replaceChildren(make('p', { className: 'empty', textContent: 'Getting your profile…' }));
    const focused = document.activeElement?.closest?.('.profile') && document.activeElement.name;
    const name = make('input', { name: 'name', value: typed ?? me.name, placeholder: `~${ship.name}`, autocomplete: 'off', spellcheck: false });
    name.oninput = () => {
      typed = name.value;
      save.disabled = typed.trim() === me.name;
    };
    name.onkeydown = (e) => e.key === 'Enter' && saveName();
    const save = make('button', { className: 'push', textContent: 'Save', disabled: Boolean(busy) || (typed ?? me.name).trim() === me.name, onclick: saveName });

    const file = make('input', { type: 'file', accept: 'image/*', hidden: true, onchange: () => usePicture(file.files[0]) });

    body.replaceChildren(make('div', { className: 'profile settings' },
      make('header', {}, make('div', { className: 'face' }, face()), make('div', {},
        make('b', { textContent: me.name || `~${ship.name}` }), make('p', { textContent: `~${ship.name}` }))),
      make('section', {},
        make('h2', { textContent: 'Name' }),
        make('div', { className: 'row' }, name, save)),
      make('section', {},
        make('h2', { textContent: 'Picture' }),
        make('div', { className: 'row' },
          make('button', { className: 'push', disabled: Boolean(busy), textContent: busy === 'picture' ? 'Saving…' : 'Choose a picture…', onclick: () => file.click() }),
          ...(me.picture ? [make('button', { className: 'push', disabled: Boolean(busy), textContent: 'Remove', onclick: remove })] : []), file)),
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
