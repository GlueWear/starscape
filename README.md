# Starscape

A desktop for your Urbit ship.

Starscape replaces Landscape's home screen with a desktop:

- Apps sit in a bar and in a list under the star. On the desktop they show as
  icons or live cards, and they open in windows.
- Notifications are under a bell.
- A tray holds calls, music, transfers, a wallet and chats, from apps that
  fill them.
- On a phone you get a home screen instead.

Only the interface changes. Landscape's agents (%docket, %hark, %treaty,
%settings and %storage) keep doing their jobs, so your apps, notifications and
settings carry over.

## Install on a development ship

Starscape targets `[%zuse 408]` and needs Landscape installed. There's no
frontend build step.

1. Run `|new-desk %starscape` and then `|mount %starscape` in Dojo.
2. Copy `app`, `lib`, `mar`, `sur`, `web`, `desk.bill`, `desk.docket-0` and
   `sys.kelvin` into the mounted `starscape/` directory.
3. Run `|commit %starscape` and then `|install our %starscape`. While signed
   in to your ship, open `/apps/starscape`.

## For app developers

Your app works in Starscape as it is. To add a live icon, a card,
notifications, the tray, chats, a page in Settings and more, read the
[developer guide](web/guide.html). Any ship with Starscape also serves it at
`/apps/starscape/guide.html`. The agent's contract is at the top of
[app/starscape.hoon](app/starscape.hoon).

## License

MIT. See [LICENSE](LICENSE). Third-party parts are listed in
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
