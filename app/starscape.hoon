::  starscape: a desktop for your ship
::
::    Serves the files under /web at /apps/starscape, and any ship's sigil
::    at /apps/starscape/sigil/~ship.svg. The scripts and styles are kept in
::    the ship's runtime too, which hands them out even while the ship is
::    busy (+copies). Keeps your own desktop picture, if you give one, at
::    /apps/starscape/own, where only you can see it, and your profile: a
::    name, a picture and a bio. With Tlon here, that's
::    Tlon's profile (%contacts): we follow it, and the page changes it
::    there first. Most of what the page shows comes from other agents
::    (%docket, %hark, %treaty, %settings), which it talks to directly.
::
::    ACTIVE NOTIFICATIONS, for app developers. While something is going on
::    in your app, like a call or a game, tell us and it's listed above the
::    notifications, with a light on your icon, until it's over. Poke this agent, from yours or from your page, with
::    mark %json:
::
::      {"active": {
::        "app":     "pong",             your desk
::        "id":      "game-7",           yours to choose, one for each thing
::        "title":   "Pong with ~bus",
::        "text":    "6 to 4",           optional
::        "link":    "/apps/pong?g=7",   optional, where a click goes
::        "ring":    true,               optional, asks for attention now
::        "since":   1767225600000,      optional, milliseconds
::        "minutes": 10                  optional, how long it stays
::      }}
::
::    Send it again to change it, or just to keep it: it goes away by itself
::    after "minutes" (5 if you don't say), so a crash leaves nothing behind.
::    An app can have up to 20 going at once; one more is refused.
::    When it's over:
::
::      {"done": {"app": "pong", "id": "game-7"}}
::
::    From an agent:
::
::      =/  =json
::        %+  frond:enjs:format  'active'
::        %-  pairs:enjs:format
::        :~  ['app' s+'pong']
::            ['id' s+'game-7']
::            ['title' s+'Pong with ~bus']
::        ==
::      [%pass /starscape %agent [our.bowl %starscape] %poke %json !>(json)]
::
::    If Starscape isn't installed the poke is refused, which does no harm.
::
::    AVAILABLES: places in Starscape that apps can fill. Two are here, the
::    icons at the bottom right and the chat bubble; the third, a page in
::    Settings, is a line in your app's page (see the guide).
::
::    ICONS ON THE RIGHT. Calls, a wallet, what's playing and what's moving
::    each have an icon in the tray, shared by every app that uses it, hidden
::    until one puts something in it. An app can also have an icon of its
::    own there, and put its chats in the chat bubble. Poke this agent with
::    mark %json:
::
::      {"tray": {
::        "kind":    "calls",            calls, wallet, music, transfers,
::                                       chats (the bubble) or own
::        "app":     "noltbook",         your desk
::        "agent":   "noltbook",         optional, who hears button presses
::        "icon":    "M4 4h12v12H4z",    own only: SVG path data, 20 by 20
::        "title":   "Noltbook",         own only: its name
::        "count":   1,                  optional, a number on the icon
::        "lit":     true,               optional, a light on the icon
::        "ring":    true,               optional, opens its list by itself
::        "rows":    [{"id": "c1", "title": "Call with ~bus", "text": "4:12",
::                     "link": "/apps/noltbook", "progress": 0.5,
::                     "picture": "/apps/noltbook/bus.png",  chats
::                     "time": 1767225600000, "unread": 2,   chats
::                     "actions": [{"id": "end", "label": "Hang up"}]}],
::        "minutes": 10                  optional, gone unless sent again
::      }}
::
::    Each send replaces what your app had in that icon. To take it away:
::
::      {"untray": {"kind": "calls", "app": "noltbook"}}
::
::    A press on a button pokes your agent with mark %json:
::
::      {"starscape": {"kind": "calls", "row": "c1", "action": "end"}}
::
::    More in the guide, at /apps/starscape/guide.html#tray.
::
::    ADDING TO ANOTHER APP. Starscape finds an app's card, its page in
::    Settings and its button for people in the head of the app's own page,
::    and its icon in its docket. Another desk on the ship, such as one that
::    brings several apps together, can add those it hasn't got. Poke this
::    agent with mark %json:
::
::      {"links": {
::        "app":      "pong",                     the app it's for
::        "from":     "extras",                   your desk
::        "card":     "/apps/extras/pong/card.html",
::        "settings": {"url": "/apps/extras/pong/settings.html",
::                     "title": "Pong"},
::        "person":   {"url": "/apps/extras/pong/play/{ship}",
::                     "title": "Play"},
::        "icon":     "/apps/extras/pong/icon.svg"
::      }}
::
::    Each is optional, but at least one, and each an address on the ship.
::    The app's own card, page or button is used where it has one, and its
::    own icon if that's live. One desk at a time adds to an app: the last
::    to send. It shows only while that desk is running, and the person can
::    turn it off in the app's menu. To take it away:
::
::      {"unlink": {"app": "pong", "from": "extras"}}
::
::    More in the guide, at /apps/starscape/guide.html#links.
::
::    YOUR PROFILE, for app developers. Starscape keeps your name, picture
::    and bio, the same as Tlon's profile when Tlon is here. An app that
::    wants them reads them, or hears every change:
::
::      scry   /x/profile/json
::      watch  /profile
::
::      {"profile": {"ship": "~sampel-palnet", "name": "Sam",
::                   "picture": "https://pics.example.com/sampel-palnet/
::                               2026.12.26..12.34.56..1f7c-profile.jpg",
::                   "bio": "", "set": true, "tlon": true}}
::
::    "picture" is an address in your storage, the same as Tlon's, or "".
::    "set" is false until a name, picture or bio has been saved. "tlon"
::    says whether it's kept with Tlon's. Only your own ship can read or
::    watch these. Only Starscape's page, and Tlon, change them.
::
::    Another ship's Starscape that looks you up watches /card, which answers
::    once and closes: {"card": {"name": "Sam", "picture": "https://..."}}.
::    Nothing of it is kept, here or there: a ship that's down shows nothing.
::    The page asks for one through its own ship, at /look/~ship. What a
::    ship publishes is asked the same way, from its %treaty, at
::    /published/~ship, and is kept nowhere either.
::
/-  *treaty
/+  default-agent, dbug, server, sigil, treat=treaty
|%
+$  card  card:agent:gall
+$  thing
  $:  title=@t
      text=@t
      link=@t
      ring=?
      since=@da
      until=@da
  ==
+$  things  (map [app=@t id=@t] thing)
::  claim: what an app has put in one of the icons on the right. icon and
::  title are for an icon of its own: path data, and a name
::
+$  claim
  $:  count=@ud
      lit=?
      ring=?
      rows=(list json)
      agent=@t
      when=@da
      until=(unit @da)
      icon=@t
      title=@t
  ==
+$  claims  (map [kind=@t app=@t] claim)
::  claim-3: as it was before an app could have its own icon
::
+$  claim-3
  $:  count=@ud
      lit=?
      ring=?
      rows=(list json)
      agent=@t
      when=@da
      until=(unit @da)
  ==
::  profile: your name, picture and bio, as Starscape keeps them. set:
::  whether one has ever been saved. look: your picture's address, in your
::  storage
::
+$  profile  $~([| '' '' ''] [set=? name=@t look=@t bio=@t])
::  profile-6: as it was, without a bio
::
+$  profile-6  $~([| '' ''] [set=? name=@t look=@t])
::  profile-5: as it was, with tlon: whether a change was made in Tlon's
::  profile too
::
+$  profile-5  $~([| '' '' &] [set=? name=@t look=@t tlon=?])
::  links: what one desk, .from, adds to an app: a card, a page in
::  Settings and a button for people, each with its title, and an icon.
::  Each an address on the ship, or '' for none
::
+$  links
  $:  from=@t
      card=@t
      settings=@t
      settings-title=@t
      person=@t
      person-title=@t
      icon=@t
  ==
+$  state-any
  $%(state-0 state-1 state-2 state-3 state-4 state-5 state-6 state-7 state-8 state-9)
+$  state-0  [%0 ~]
::  picture: your profile picture, a jpeg, when it was kept here
::
+$  state-1  [%1 picture=(unit octs) =things]
+$  state-2  [%2 picture=(unit octs) =things claims=(map [kind=@t app=@t] claim-3)]
::  backdrop: your own picture for the desktop, a jpeg
::
+$  state-3
  [%3 picture=(unit octs) =things claims=(map [kind=@t app=@t] claim-3) backdrop=(unit octs)]
+$  state-4  [%4 picture=(unit octs) =things =claims backdrop=(unit octs)]
+$  state-5
  [%5 picture=(unit octs) =things =claims backdrop=(unit octs) profile=profile-5]
+$  state-6
  [%6 picture=(unit octs) =things =claims backdrop=(unit octs) profile=profile-6]
::  added: what other desks add to apps, by app
::
+$  state-7
  $:  %7
      picture=(unit octs)
      =things
      =claims
      backdrop=(unit octs)
      profile=profile-6
      added=(map @t links)
  ==
::  tlon: what Tlon's profile said last, its picture's address as it
::  gave it
::
+$  state-8
  $:  %8
      picture=(unit octs)
      =things
      =claims
      backdrop=(unit octs)
      =profile
      added=(map @t links)
      tlon=[name=@t look=@t bio=@t]
  ==
::  without picture: profile pictures are in your storage now
::
+$  state-9
  $:  %9
      =things
      =claims
      backdrop=(unit octs)
      =profile
      added=(map @t links)
      tlon=[name=@t look=@t bio=@t]
  ==
--
^-  agent:gall
%-  agent:dbug
=|  state-9
=*  state  -
=<
|_  =bowl:gall
+*  this  .
    def   ~(. (default-agent this %|) bowl)
    hc    ~(. +> bowl)
::
++  on-init
  ^-  (quip card _this)
  [[bind:hc :(weld tlon-watch:hc copies:hc watch-web:hc)] this]
::
++  on-save  !>(state)
++  on-load
  |=  ole=vase
  ^-  (quip card _this)
  =/  old  !<(state-any ole)
  =?  old  ?=(%0 -.old)  [%1 ~ ~]
  =?  old  ?=(%1 -.old)  [%2 picture.old things.old ~]
  =?  old  ?=(%2 -.old)  [%3 picture.old things.old claims.old ~]
  =?  old  ?=(%3 -.old)
    :*  %4
        picture.old
        things.old
        %-  ~(run by claims.old)
        |=(c=claim-3 `claim`[count.c lit.c ring.c rows.c agent.c when.c until.c '' ''])
        backdrop.old
    ==
  =?  old  ?=(%4 -.old)
    [%5 picture.old things.old claims.old backdrop.old *profile-5]
  =?  old  ?=(%5 -.old)
    =/  was=profile-5  profile.old
    :*  %6  picture.old  things.old  claims.old  backdrop.old
        [set.was name.was look.was]
    ==
  =?  old  ?=(%6 -.old)
    [%7 picture.old things.old claims.old backdrop.old profile.old ~]
  =?  old  ?=(%7 -.old)
    =/  was=profile-6  profile.old
    :*  %8  picture.old  things.old  claims.old  backdrop.old
        [set.was name.was look.was '']
        added.old  ['' '' '']
    ==
  =?  old  ?=(%8 -.old)
    =/  was  profile.old
    =?  look.was  (starts:hc look.was '/apps/starscape/picture/')  ''
    [%9 things.old claims.old backdrop.old was added.old tlon.old]
  ?>  ?=(%9 -.old)
  [[bind:hc :(weld tlon-watch:hc copies:hc watch-web:hc)] this(state old)]
::
++  on-poke
  |=  [=mark =vase]
  ^-  (quip card _this)
  ?+    mark  (on-poke:def mark vase)
      %json
    ?>  =(our src):bowl
    =/  jon  !<(json vase)
    ?:  &(?=([%o *] jon) (~(has by p.jon) 'profile'))
      ?>  ?=([%o *] jon)
      =.  profile  (fix:hc (~(got by p.jon) 'profile'))
      :_  this
      [%give %fact ~[/profile] %json !>(mine:hc)]~
    ?:  ?&  ?=([%o *] jon)
            |((~(has by p.jon) 'tray') (~(has by p.jon) 'untray'))
        ==
      ?>  ?=([%o *] jon)
      =.  claims  (place:hc p.jon)
      :_  this
      [%give %fact ~[/tray] %json !>(show:hc)]~
    ?:  ?&  ?=([%o *] jon)
            |((~(has by p.jon) 'links') (~(has by p.jon) 'unlink'))
        ==
      ?>  ?=([%o *] jon)
      =.  added  (declare:hc p.jon)
      :_  this
      [%give %fact ~[/links] %json !>(declared:hc)]~
    =.  things  (take:hc jon)
    :_  this
    [%give %fact ~[/active] %json !>(tell:hc)]~
  ::
      %handle-http-request
    =+  !<([eyre-id=@ta =inbound-request:eyre] vase)
    ?:  (is-own:hc inbound-request)
      =^  payload  backdrop  (take-own:hc inbound-request)
      :_  this
      (give-simple-payload:app:server eyre-id payload)
    :_  this
    (give-simple-payload:app:server eyre-id (respond:hc inbound-request))
  ==
::
++  on-watch
  |=  =path
  ^-  (quip card _this)
  ?+    path  (on-watch:def path)
      [%http-response *]  `this
  ::
      [%active ~]
    ?>  =(our src):bowl
    :_  this
    [%give %fact ~ %json !>(tell:hc)]~
  ::
      [%tray ~]
    ?>  =(our src):bowl
    :_  this
    [%give %fact ~ %json !>(show:hc)]~
  ::
      [%profile ~]
    ?>  =(our src):bowl
    :_  this
    :-  [%give %fact ~ %json !>(mine:hc)]
    tlon-watch:hc  :: in case Tlon was installed since
  ::
      [%links ~]
    ?>  =(our src):bowl
    :_  this
    [%give %fact ~ %json !>(declared:hc)]~
  ::
  ::  another ship looking you up: an answer, then it's over
  ::
      [%card ~]
    :_  this
    :~  [%give %fact ~ %json !>(answer:hc)]
        [%give %kick ~ ~]
    ==
  ::
  ::  your page looking up another ship: we ask it, and pass on what it says
  ::
      [%look @ ~]
    ?>  =(our src):bowl
    =/  who  (slav %p i.t.path)
    ?:  (~(has by wex.bowl) [path who %starscape])  `this
    :_  this
    [%pass path %agent [who %starscape] %watch /card]~
  ::
  ::  your page looking at what another ship publishes: we ask its %treaty
  ::  once, pass on what it says, and keep none of it
  ::
      [%published @ ~]
    ?>  =(our src):bowl
    =/  who  (slav %p i.t.path)
    ?:  (~(has by wex.bowl) [path who %treaty])  `this
    :_  this
    [%pass path %agent [who %treaty] %watch /alliance]~
  ==
::
++  on-peek
  |=  =path
  ^-  (unit (unit cage))
  ?+  path  (on-peek:def path)
    [%x %active ~]  ``json+!>(tell:hc)
    [%x %tray ~]    ``json+!>(show:hc)
    [%x %profile ~]  ``json+!>(mine:hc)
    [%x %links ~]    ``json+!>(declared:hc)
  ::
      [%x %backdrop ~]
    =/  url=json  ?~(backdrop ~ s+(own-url:hc u.backdrop))
    ``json+!>((frond:enjs:format 'url' url))
  ==
::
++  on-arvo
  |=  [=wire =sign-arvo]
  ^-  (quip card _this)
  ::  the web folder changed: renew the copies, and listen for the next time
  ::
  ?:  ?=([%web ~] wire)
    ?.  ?=([%clay %writ *] sign-arvo)  `this
    :_  this
    ?~  p.sign-arvo  copies:hc
    :_  copies:hc
    =*  seen  q.p.u.p.sign-arvo
    [%pass /web %arvo %c %warp our.bowl q.byk.bowl `[%next %z seen /web]]
  ?.  ?=([%eyre %bound *] sign-arvo)  (on-arvo:def wire sign-arvo)
  ~?  !accepted.sign-arvo
    [dap.bowl 'bind rejected!' binding.sign-arvo]
  `this
::
::  the last page waiting for a ship's answer gave up: stop asking
::
++  on-leave
  |=  =path
  ^-  (quip card _this)
  ?:  ?=([%published @ ~] path)
    ?:  (lien ~(val by sup.bowl) |=([* p=^path] =(p path)))  `this
    [(stop-asking:hc path) this]
  ?.  ?=([%look @ ~] path)  `this
  =/  who  (slav %p i.t.path)
  ?:  (lien ~(val by sup.bowl) |=([* p=^path] =(p path)))  `this
  ?.  (~(has by wex.bowl) [path who %starscape])  `this
  :_  this
  [%pass path %agent [who %starscape] %leave ~]~
::
++  on-agent
  |=  [=wire =sign:agent:gall]
  ^-  (quip card _this)
  ?:  ?=([%published @ *] wire)  [(hear:hc wire sign) this]
  ?:  ?=([%tlon ~] wire)
    ?+    -.sign  `this
        %kick  [tlon-watch:hc this]
    ::
        %watch-ack
      :_  this
      [%give %fact ~[/profile] %json !>(mine:hc)]~
    ::
        %fact
      =/  got  (from-tlon:hc q.q.cage.sign)
      ?~  got  `this
      =.  tlon  -.u.got
      =.  profile  +.u.got
      :_  this
      [%give %fact ~[/profile] %json !>(mine:hc)]~
    ==
  ?.  ?=([%look @ ~] wire)  (on-agent:def wire sign)
  =/  who  (slav %p i.t.wire)
  ?+    -.sign  `this
      %watch-ack
    ?~  p.sign  `this
    :_  this
    :~  [%give %fact ~[wire] %json !>((gone:hc who))]
        [%give %kick ~[wire] ~]
    ==
  ::
      %fact
    =/  said=json
      ?.  =(%json p.cage.sign)  (gone:hc who)
      (heard:hc who !<(json q.cage.sign))
    :_  this
    :~  [%give %fact ~[wire] %json !>(said)]
        [%give %kick ~[wire] ~]
    ==
  ::
      %kick
    :_  this
    [%give %kick ~[wire] ~]~
  ==
::
++  on-fail   on-fail:def
--
::
|_  =bowl:gall
++  bind
  ^-  card
  [%pass /eyre/connect %arvo %e %connect [~ /apps/starscape] dap.bowl]
::
::  +copies: our scripts and styles, as +serve gives them, kept in the
::  ship's runtime, which hands them out itself: they come at once even
::  while the ship is busy with something else. Pages aren't kept. One
::  asked for while signed out has to come to us, to be sent to sign in,
::  where a copy could only refuse. Copies of files that have gone are
::  dropped, and unchanged ones left as they are.
::
++  copies
  ^-  (list card)
  =/  web=path  /(scot %p our.bowl)/[q.byk.bowl]/(scot %da now.bowl)/web
  =/  want=(map @t cache-entry:eyre)
    %-  ~(gas by *(map @t cache-entry:eyre))
    %+  murn  .^((list path) %ct web)
    |=  pax=path
    ^-  (unit [@t cache-entry:eyre])
    =/  file=path  (slag 1 pax)
    ?.  (gte (lent file) 2)  ~
    =/  ext=@ta  (rear file)
    ?.  ?=(?(%js %css) ext)  ~
    =/  site=path  (weld /apps/starscape (snip file))
    :+  ~  (rap 3 (spat site) '.' ext ~)
    [& %payload (serve [[`ext site] ~] ~)]
  =/  have=(map @t [aeon=@ud val=(unit cache-entry:eyre)])
    .^  (map @t [aeon=@ud val=(unit cache-entry:eyre)])
        %e  /(scot %p our.bowl)/cache/(scot %da now.bowl)
    ==
  =/  gone=(list @t)
    %+  murn  ~(tap by have)
    |=  [url=@t * val=(unit cache-entry:eyre)]
    ?.  &(?=(^ val) =('/apps/starscape/' (end [3 16] url)))  ~
    ?:  (~(has by want) url)  ~
    `url
  %+  weld
    %+  turn  gone
    |=(url=@t [%pass /copies %arvo %e %set-response url ~])
  %+  murn  ~(tap by want)
  |=  [url=@t =cache-entry:eyre]
  ^-  (unit card)
  =/  was  (~(get by have) url)
  ?:  &(?=(^ was) =(`cache-entry val.u.was))  ~
  `[%pass /copies %arvo %e %set-response url `cache-entry]
::
::  +watch-web: hear when the web folder changes, to renew the copies, as a
::  commit that leaves this file alone doesn't reload us. A watch from
::  before goes first, so there's only ever one.
::
++  watch-web
  ^-  (list card)
  :~  [%pass /web %arvo %c %warp our.bowl q.byk.bowl ~]
      [%pass /web %arvo %c %warp our.bowl q.byk.bowl `[%next %z da+now.bowl /web]]
  ==
::
::  +going: what is still active now
::
++  going
  ^-  ^things
  %-  ~(gas by *^things)
  (skim ~(tap by things) |=([* =thing] (gth until.thing now.bowl)))
::
::  +take: begin, change or end something
::
++  take
  |=  jon=json
  ^-  ^things
  ?>  ?=([%o *] jon)
  =/  done  (~(get by p.jon) 'done')
  ?^  done
    ?>  ?=([%o *] u.done)
    (~(del by going) [(cord-at p.u.done 'app' 80) (cord-at p.u.done 'id' 80)])
  =/  new  (~(got by p.jon) 'active')
  ?>  ?=([%o *] new)
  =/  key  [app=(cord-at p.new 'app' 80) id=(cord-at p.new 'id' 80)]
  =/  title  (cord-at p.new 'title' 200)
  ?<  |(=('' app.key) =('' title))
  ?>  ((sane %tas) app.key)
  =/  left  going
  =/  old  (~(get by left) key)
  ::  up to 20 at once for each app
  ::
  ?>  ?|  ?=(^ old)
          %+  lth
            (lent (skim ~(tap in ~(key by left)) |=([a=@t *] =(a app.key))))
          20
      ==
  =/  since=@da
    =/  said  (num-at p.new 'since')
    ?^  said  (from-unix-ms:chrono:userlib u.said)
    ?~(old now.bowl since.u.old)
  =/  minutes  (min 1.440 (max 1 (fall (num-at p.new 'minutes') 5)))
  %+  ~(put by left)  key
  :*  title
      (cord-at p.new 'text' 300)
      (cord-at p.new 'link' 1.000)
      =([~ %b &] (~(get by p.new) 'ring'))
      since
      (add now.bowl (mul minutes ~m1))
  ==
::
++  tell
  ^-  json
  =,  enjs:format
  %+  frond  'active'
  :-  %a
  %+  turn  ~(tap by going)
  |=  [[app=@t id=@t] =thing]
  %-  pairs
  :~  ['app' s+app]
      ['id' s+id]
      ['title' s+title.thing]
      ['text' s+text.thing]
      ['link' s+link.thing]
      ['ring' b+ring.thing]
      ['since' (time since.thing)]
      ['until' (time until.thing)]
  ==
::
::  +kinds: the icons apps can use: the shared ones, the chat bubble, and
::  their own
::
++  kinds  (silt `(list @t)`~['calls' 'wallet' 'music' 'transfers' 'chats' 'own'])
::
::  +live: what is still in them now
::
++  live
  ^-  ^claims
  %-  ~(gas by *^claims)
  %+  skim  ~(tap by claims)
  |=([* =claim] ?~(until.claim & (gth u.until.claim now.bowl)))
::
::  +place: put something in one of them, change it, or take it out
::
++  place
  |=  top=(map @t json)
  ^-  ^claims
  =/  gone  (~(get by top) 'untray')
  ?^  gone
    ?>  ?=([%o *] u.gone)
    (~(del by live) [(cord-at p.u.gone 'kind' 40) (cord-at p.u.gone 'app' 80)])
  =/  new  (~(got by top) 'tray')
  ?>  ?=([%o *] new)
  =/  kind  (cord-at p.new 'kind' 40)
  =/  app  (cord-at p.new 'app' 80)
  ?>  (~(has in kinds) kind)
  ?>  &(!=('' app) ((sane %tas) app))
  =/  who  (cord-at p.new 'agent' 80)
  =/  minutes  (num-at p.new 'minutes')
  %+  ~(put by live)  [kind app]
  :*  (min 9.999 (fall (num-at p.new 'count') 0))
      =([~ %b &] (~(get by p.new) 'lit'))
      =([~ %b &] (~(get by p.new) 'ring'))
      (tidy (~(get by p.new) 'rows'))
      ?:(&(!=('' who) ((sane %tas) who)) who app)
      now.bowl
      ?~  minutes  ~
      `(add now.bowl (mul (min 10.080 (max 1 u.minutes)) ~m1))
      ?.(=('own' kind) '' (cord-at p.new 'icon' 4.000))
      ?.(=('own' kind) '' (cord-at p.new 'title' 80))
  ==
::
::  +tidy: an icon's list as we pass it on, with only what we know of, and not
::  too much of it
::
++  tidy
  |=  raw=(unit json)
  ^-  (list json)
  ?.  ?=([~ %a *] raw)  ~
  %+  turn  (scag 20 (skim p.u.raw |=(j=json ?=([%o *] j))))
  |=  j=json
  ^-  json
  ?>  ?=([%o *] j)
  =/  done  (~(get by p.j) 'progress')
  =/  when  (~(get by p.j) 'time')
  =/  acts  (~(get by p.j) 'actions')
  %-  pairs:enjs:format
  :~  ['id' s+(cord-at p.j 'id' 80)]
      ['title' s+(cord-at p.j 'title' 200)]
      ['text' s+(cord-at p.j 'text' 300)]
      ['link' s+(cord-at p.j 'link' 1.000)]
      ['picture' s+(cord-at p.j 'picture' 1.000)]
      ['time' ?:(?=([~ %n *] when) u.when ~)]
      ['unread' (numb:enjs:format (min 9.999 (fall (num-at p.j 'unread') 0)))]
      ['progress' ?:(?=([~ %n *] done) u.done ~)]
      :-  'actions'
      :-  %a
      ?.  ?=([~ %a *] acts)  ~
      %+  turn  (scag 3 (skim p.u.acts |=(a=json ?=([%o *] a))))
      |=  a=json
      ^-  json
      ?>  ?=([%o *] a)
      %-  pairs:enjs:format
      ~[['id' s+(cord-at p.a 'id' 80)] ['label' s+(cord-at p.a 'label' 40)]]
  ==
::
++  show
  ^-  json
  =,  enjs:format
  %+  frond  'tray'
  :-  %a
  %+  turn  ~(tap by live)
  |=  [[kind=@t app=@t] =claim]
  %-  pairs
  :~  ['kind' s+kind]
      ['app' s+app]
      ['agent' s+agent.claim]
      ['count' (numb count.claim)]
      ['lit' b+lit.claim]
      ['ring' b+ring.claim]
      ['rows' a+rows.claim]
      ['when' (time when.claim)]
      ['until' ?~(until.claim ~ (time u.until.claim))]
      ['icon' s+icon.claim]
      ['title' s+title.claim]
  ==
::
::  +declare: what one desk adds to an app, or with "unlink", takes away. An
::  unlink from a desk that has since been replaced changes nothing
::
++  declare
  |=  top=(map @t json)
  ^-  (map @t links)
  =/  gone  (~(get by top) 'unlink')
  ?^  gone
    ?>  ?=([%o *] u.gone)
    =/  app  (cord-at p.u.gone 'app' 80)
    =/  had  (~(get by added) app)
    ?.  ?&  ?=(^ had)
            =(from.u.had (cord-at p.u.gone 'from' 80))
        ==
      added
    (~(del by added) app)
  =/  new  (~(got by top) 'links')
  ?>  ?=([%o *] new)
  =/  app  (cord-at p.new 'app' 80)
  =/  from  (cord-at p.new 'from' 80)
  ?>  &(!=('' app) ((sane %tas) app) !=('' from) ((sane %tas) from))
  ?>  |((~(has by added) app) (lth ~(wyt by added) 200))
  =/  card  (here p.new 'card')
  =/  [settings=@t settings-title=@t]  (titled p.new 'settings' 40)
  =/  [person=@t person-title=@t]  (titled p.new 'person' 24)
  ?>  |(=('' person) ?=(^ (find "\{ship}" (trip person))))
  =/  icon  (here p.new 'icon')
  ?<  &(=('' card) =('' settings) =('' person) =('' icon))
  %+  ~(put by added)  app
  [from card settings settings-title person person-title icon]
::
::  +here: an address on the ship from json, or ''
::
++  here
  |=  [top=(map @t json) name=@t]
  ^-  @t
  =/  at  (cord-at top name 1.000)
  ?:  =('' at)  ''
  =/  next  (cut 3 [1 1] at)
  ?>  &((starts at '/') !=('/' next) !=(`@`92 next))
  at
::
::  +titled: an address on the ship and its title, from {"url", "title"}
::
++  titled
  |=  [top=(map @t json) name=@t most=@ud]
  ^-  [@t @t]
  =/  val  (~(get by top) name)
  ?.  ?=([~ %o *] val)  ['' '']
  =/  url  (here p.u.val 'url')
  ?:  =('' url)  ['' '']
  [url (cord-at p.u.val 'title' most)]
::
::  +declared: what's added to apps, from desks that are running
::
++  declared
  ^-  json
  =,  enjs:format
  =/  maybe  |=(a=@t ?:(=('' a) ~ s+a))
  %+  frond  'links'
  :-  %a
  %+  murn  ~(tap by added)
  |=  [app=@t =links]
  ^-  (unit json)
  ?.  (runs from.links)  ~
  :-  ~
  %-  pairs
  :~  ['app' s+app]
      ['from' s+from.links]
      ['card' (maybe card.links)]
      :-  'settings'
      ?:  =('' settings.links)  ~
      (pairs ~[['url' s+settings.links] ['title' s+settings-title.links]])
      :-  'person'
      ?:  =('' person.links)  ~
      (pairs ~[['url' s+person.links] ['title' s+person-title.links]])
      ['icon' (maybe icon.links)]
  ==
::
::  +runs: whether a desk has an agent running
::
++  runs
  |=  syd=@t
  ^-  ?
  =/  at=path  /(scot %p our.bowl)/(scot %tas syd)/(scot %da now.bowl)/$
  =/  dudes  .^((set [dude:gall ?]) %ge at)
  (lien ~(tap in dudes) |=([* live=?] live))
::
::  +fix: change your profile. Any of name, picture and bio may be left out.
::  Tlon's limits: a name of 64 bytes, a bio of 2.048
::
++  fix
  |=  new=json
  ^-  ^profile
  ?>  ?=([%o *] new)
  =/  nom
    ?.  (~(has by p.new) 'name')  name.profile
    (cord-at p.new 'name' 64)
  =/  pic
    ?.  (~(has by p.new) 'picture')  look.profile
    (cord-at p.new 'picture' 1.000)
  =/  bio
    ?.  (~(has by p.new) 'bio')  bio.profile
    (cord-at p.new 'bio' 2.048)
  ?>  |(=('' pic) (starts pic 'https://') (starts pic 'http://'))
  ?>  &((lte (met 3 nom) 64) (lte (met 3 bio) 2.048))
  [& nom pic bio]
::
::  +tlon-watch: follow Tlon's profile, if Tlon is here and we aren't yet.
::  It answers at once with all of it, then again after each change
::
++  tlon-watch
  ^-  (list card)
  ?:  (~(has by wex.bowl) [/tlon our.bowl %contacts])  ~
  ?.  .^(? %gu /(scot %p our.bowl)/contacts/(scot %da now.bowl)/$)  ~
  [%pass /tlon %agent [our.bowl %contacts] %watch /v1/contact]~
::
::  +tlon-on: whether we're following Tlon's profile. A suspended Tlon keeps
::  our subscription, but takes nothing until it's back
::
++  tlon-on
  ^-  ?
  =/  sub  (~(get by wex.bowl) [/tlon our.bowl %contacts])
  ?&  ?=(^ sub)
      acked.u.sub
      .^(? %gu /(scot %p our.bowl)/contacts/(scot %da now.bowl)/$)
  ==
::
::  +from-tlon: what Tlon's %contacts sent, [%full when contact], each field
::  of the contact tagged with its kind, and our profile after it. A field
::  is taken from Tlon when it changed there, even to nothing; one that
::  didn't, like a picture Tlon never had, stays ours. Nothing if nothing
::  changed, or it isn't what we expect
::
++  from-tlon
  |=  got=*
  ^-  (unit [_tlon ^profile])
  =/  full  ((soft ,[%full wen=@da con=(map @tas *)]) got)
  ?~  full  ~
  =*  con  con.u.full
  =/  text
    |=  key=@tas
    ^-  @t
    =/  val  (~(get by con) key)
    ?~  val  ''
    =/  txt  ((soft ,[%text p=@t]) u.val)
    ?~(txt '' p.u.txt)
  =/  url=@t
    =/  val  (~(get by con) %avatar)
    ?~  val  ''
    =/  look  ((soft ,[%look p=@t]) u.val)
    ?~(look '' p.u.look)
  =/  now=_tlon  [(text %nickname) url (text %bio)]
  ?:  =(now tlon)  ~
  =/  nom  ?:(=(name.now name.tlon) name.profile name.now)
  =/  pic  ?:(=(look.now look.tlon) look.profile (taken look.now))
  =/  bio  ?:(=(bio.now bio.tlon) bio.profile bio.now)
  `[now |(set.profile !=('' nom) !=('' pic) !=('' bio)) nom pic bio]
::
::  +taken: a picture's address from someone's profile, if it is one
::
++  taken
  |=  url=@t
  ^-  @t
  ?.  (lte (met 3 url) 1.000)  ''
  ?:  |((starts url 'https://') (starts url 'http://'))  url
  ''
::
++  mine
  ^-  json
  =,  enjs:format
  %+  frond  'profile'
  %-  pairs
  :~  ['ship' s+(scot %p our.bowl)]
      ['set' b+set.profile]
      ['name' s+name.profile]
      ['picture' s+look.profile]
      ['bio' s+bio.profile]
      ['tlon' b+tlon-on]
  ==
::
::  +answer: what another ship is told when it looks you up: your name and
::  your picture's address
::
++  answer
  ^-  json
  =,  enjs:format
  %+  frond  'card'
  %-  pairs
  :~  ['name' s+?:(set.profile name.profile '')]
      ['picture' s+?:(set.profile look.profile '')]
  ==
::
::  +heard: what a ship said about itself, checked, for the page that asked.
::  A picture is an address in their storage, which your browser fetches, as
::  it does in Tlon
::
++  heard
  |=  [who=@p jon=json]
  ^-  json
  =,  enjs:format
  =/  got  ?.(?=([%o *] jon) ~ (~(get by p.jon) 'card'))
  =/  top=(map @t json)  ?.(?=([~ %o *] got) ~ p.u.got)
  =/  val  (~(get by top) 'picture')
  =/  pic=@t  ?.(?=([~ %s *] val) '' (taken p.u.val))
  %+  frond  'look'
  %-  pairs
  :~  ['ship' s+(scot %p who)]
      ['name' s+(cord-at top 'name' 64)]
      ['picture' s+pic]
  ==
::
::  +hear: what a ship publishes, for the page that asked: first the list of
::  its apps, then each one's details from its own ship, each asked once and
::  left. A refusal of the list is an empty one; a refused app is left out.
::  Nothing is kept.
::
++  hear
  |=  [=wire =sign:agent:gall]
  ^-  (list card)
  ?>  ?=([%published @ *] wire)
  =/  to=path  /published/[i.t.wire]
  =/  who  (slav %p i.t.wire)
  ?+    -.sign  ~
      %watch-ack
    ?~  p.sign  ~
    ?^  t.t.wire  ~
    :~  [%give %fact ~[to] %json !>((frond:enjs:format 'alliance' a+~))]
        [%give %kick ~[to] ~]
    ==
  ::
      %fact
    ?~  t.t.wire
      ?.  =(%alliance-update-0 p.cage.sign)  ~
      =/  news  !<(update:alliance q.cage.sign)
      ?.  ?=(%ini -.news)  ~
      =/  them  (scag 100 ~(tap in init.news))
      :*  [%pass wire %agent [who %treaty] %leave ~]
          :^  %give  %fact  ~[to]
          json+!>((frond:enjs:format 'alliance' (alliance:enjs:treat (silt them))))
          %+  turn  them
          |=  [s=ship d=desk]
          ^-  card
          :+  %pass  (weld to /(scot %p s)/[d])
          [%agent [s %treaty] %watch /treaty/(scot %p s)/[d]]
      ==
    ?.  ?=([@ @ ~] t.t.wire)  ~
    ?.  =(%treaty-0 p.cage.sign)  ~
    =/  got  !<(treaty q.cage.sign)
    :~  [%pass wire %agent [(slav %p i.t.t.wire) %treaty] %leave ~]
        [%give %fact ~[to] %json !>((frond:enjs:format 'treaty' (treaty:enjs:treat got)))]
    ==
  ==
::
::  +stop-asking: the page has gone, so leave whatever we were still asking
::
++  stop-asking
  |=  to=path
  ^-  (list card)
  %+  murn  ~(tap by wex.bowl)
  |=  [[=wire =ship =term] *]
  ^-  (unit card)
  ?.  =(to (scag 2 wire))  ~
  `[%pass wire %agent [ship term] %leave ~]
::
::  +gone: a ship that wouldn't say
::
++  gone
  |=  who=@p
  ^-  json
  =,  enjs:format
  %+  frond  'look'
  (pairs ~[['ship' s+(scot %p who)] ['gone' b+&]])
::
++  starts
  |=  [text=@t start=@t]
  ^-  ?
  =((end [3 (met 3 start)] text) start)
::
::  +cord-at: text from json, cut to at most .most characters
::
++  cord-at
  |=  [from=(map @t json) name=@t most=@ud]
  ^-  @t
  =/  val  (~(get by from) name)
  ?.  ?=([~ %s *] val)  ''
  (crip (tufa (scag most (tuba (trip p.u.val)))))
::
::  +num-at: a whole number from json
::
++  num-at
  |=  [from=(map @t json) name=@t]
  ^-  (unit @ud)
  =/  val  (~(get by from) name)
  ?.  ?=([~ %n *] val)  ~
  (rush p.u.val dem)
::
++  respond
  |=  req=inbound-request:eyre
  ^-  simple-payload:http
  ?.  authenticated.req
    (login-redirect:gen:server request.req)
  ?.  ?=(%'GET' method.request.req)
    [[405 ~] ~]
  (serve (parse-request-line:server url.request.req) header-list.request.req)
::
::  +is-own: whether a request is about your own desktop picture
::
++  is-own
  |=  req=inbound-request:eyre
  ^-  ?
  =/  line=request-line:server
    (parse-request-line:server url.request.req)
  ?=([%apps %starscape %own *] site.line)
::
::  +take-own: show your desktop picture, take a new one, or with an empty
::  body, drop it. It's for no one else.
::
::    Asking for an image content type means no other site can send one
::    here: a browser would have to ask us first.
::
++  take-own
  |=  req=inbound-request:eyre
  ^-  [simple-payload:http (unit octs)]
  ?.  authenticated.req
    [(login-redirect:gen:server request.req) backdrop]
  =/  line=request-line:server
    (parse-request-line:server url.request.req)
  ?:  ?=([%apps %starscape %own ~] site.line)
    ?.  ?&  ?=(%'POST' method.request.req)
            =(`'image/jpeg' (get-header:http 'content-type' header-list.request.req))
        ==
      [[[400 ~] ~] backdrop]
    =/  data=octs  (fall body.request.req [0 0])
    ?:  =(0 p.data)
      [[[204 ~] ~] ~]
    ?.  &((lte p.data 8.000.000) =(0xff.d8ff (end [3 3] q.data)))
      [[[400 ~] ~] backdrop]
    :_  `data
    :-  [200 ['content-type' 'text/plain']~]
    `(as-octs:mimes:html (own-url data))
  ?.  ?&  ?=(%'GET' method.request.req)
          ?=([%apps %starscape %own @ ~] site.line)
      ==
    [not-found:gen:server backdrop]
  ?~  backdrop  [not-found:gen:server ~]
  ?.  =(i.t.t.t.site.line (name u.backdrop))
    [not-found:gen:server backdrop]
  :_  backdrop
  :_  backdrop
  :-  200
  :~  ['content-type' 'image/jpeg']
      ['x-content-type-options' 'nosniff']
      ['cache-control' 'private, max-age=31536000, immutable']
  ==
::
++  own-url
  |=  data=octs
  ^-  @t
  (rap 3 '/apps/starscape/own/' (name data) '.jpg' ~)
::
::  +name: changes with the picture, so browsers can hold on to each one
::
++  name
  |=  data=octs
  ^-  @ta
  (rsh [3 2] (scot %ui (mug data)))
::
++  serve
  |=  [line=request-line:server heads=header-list:http]
  ^-  simple-payload:http
  ?:  ?=([%apps %starscape %sigil @ ~] site.line)
    (draw (slaw %p i.t.t.t.site.line))
  ::  urls without an extension are the page itself
  ::
  =/  ext=@ta  (fall ext.line %html)
  =/  file=path
    ?~  ext.line  /index/html
    (weld (slag 2 site.line) (drop ext.line))
  =/  base=path
    /(scot %p our.bowl)/[q.byk.bowl]/(scot %da now.bowl)/web
  =/  full=path  (weld base file)
  ?.  .^(? %cu full)
    not-found:gen:server
  ::  each file has a tag that changes when it does. Browsers keep the file,
  ::  and ask each time whether the tag still matches, so a commit shows at
  ::  once while an unchanged file costs only a short answer. Pictures are
  ::  kept a week without asking.
  ::
  =/  tag=@t  (rap 3 '"' (scot %uv .^(@uvI %cz full)) '"' ~)
  =/  hold=@t  ?:(=(%jpg ext) 'private, max-age=604800' 'private, no-cache')
  ?:  =(`tag (get-header:http 'if-none-match' heads))
    [[304 ~[['etag' tag] ['cache-control' hold]]] ~]
  :_  `(as-octs:mimes:html .^(@ %cx full))
  :-  200
  :~  ['content-type' (content-type ext)]
      ['etag' tag]
      ['cache-control' hold]
  ==
::
::  +draw: a sigil in the page's own colors, so it follows light and dark, or in
::  black and white when it's shown as a picture
::
++  draw
  |=  who=(unit ship)
  ^-  simple-payload:http
  ?~  who  not-found:gen:server
  =/  pic=manx
    %.  u.who
    %_  sigil
      fg      "var(--panel, #fff)"
      bg      "var(--ink, #14191c)"
      size    26
      margin  |
    ==
  :_  `(manx-to-octs:server pic)
  [200 ['content-type' 'image/svg+xml'] ['cache-control' 'no-store'] ~]
::
++  content-type
  |=  ext=@ta
  ^-  @t
  ?+  ext  'application/octet-stream'
    %html  'text/html; charset=utf-8'
    %css   'text/css; charset=utf-8'
    %js    'text/javascript; charset=utf-8'
    %jpg   'image/jpeg'
  ==
--
