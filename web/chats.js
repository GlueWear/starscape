// The chat bubble: the conversations of any app that puts its chats here, each
// under its name (see tray.js).

import { $, make, icon, ago } from './dom.js';

// A person's or a group's picture, or a color in place of one.
function picture(chat) {
  const plain = /^#[0-9a-f]{6}$/i.test(chat.picture) ? chat.picture : '#5f6d74';
  return icon({ id: chat.id || '?', title: chat.name, color: plain, image: plain === chat.picture ? null : chat.picture || null });
}

// one conversation: { id, name, picture, text, time, unread, fresh }
export function chatRow(chat, go) {
  const row = make('button', { className: 'chat' }, picture(chat),
    make('div', {},
      make('b', { textContent: chat.name }),
      make('p', { textContent: chat.text })),
    make('aside', {}, make('time', { textContent: Number.isFinite(chat.time) ? ago(chat.time) : '' }),
      ...(chat.unread ? [make('b', { className: 'badge', textContent: chat.unread > 99 ? '99+' : chat.unread })] : [])));
  row.classList.toggle('unread', Boolean(chat.fresh));
  row.onclick = go;
  return row;
}

export class Chats {
  // parts(): each app's part, from what it puts here
  constructor(parts) {
    this.parts = parts;
  }

  open() {
    this.draw();
    $('chats').querySelector('.list')?.scrollTo(0, 0);
  }

  draw() {
    const panel = $('chats');
    if (panel.hidden) return;
    const scrolled = panel.querySelector('.list')?.scrollTop ?? 0;
    const list = make('div', { className: 'list' }, ...this.parts());
    panel.replaceChildren(make('header', {}, make('h1', { textContent: 'Chats' })), list);
    list.scrollTop = scrolled;
  }
}
