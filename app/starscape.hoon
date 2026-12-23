::  starscape: a desktop for your ship
::
::    Serves the files under /web at /apps/starscape, and any ship's sigil
::    at /apps/starscape/sigil/~ship.svg. Keeps your own desktop picture, if
::    you give one, at /apps/starscape/own, where only you can see it, and
::    your profile: a name and a picture. Most of what the page shows comes
::    from other agents (%docket, %hark, %treaty, %settings), which it talks
::    to directly.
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
::    YOUR PROFILE, for app developers. Starscape keeps your name and
::    picture. An app that wants them reads them, or hears every change:
::
::      scry   /x/profile/json
::      watch  /profile
::
::      {"profile": {"ship": "~sampel-palnet", "name": "Sam",
::                   "picture": "/apps/starscape/picture/0v1a2b.jpg",
::                   "set": true}}
::
::    "picture" is an address on your ship, another site's, or "". "set" is
::    false until a name or picture has been saved. Only your own ship can
::    read or watch these. Only Starscape's page changes them.
::
::    Another ship's Starscape that looks you up watches /card, which answers
::    once and closes: {"card": {"name": "Sam", "picture": "data:image/jpeg;
::    base64,..."}}, the picture itself so it shows wherever they are.
::    Nothing of it is kept, here or there: a ship that's down shows nothing.
::    The page asks for one through its own ship, at /look/~ship.
::
/+  default-agent, dbug, server, sigil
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
::  profile: your name and picture, as Starscape keeps them. set: whether one
::  has ever been saved. look: your picture's address, ours at
::  /apps/starscape/picture/..., or another site's
::
+$  profile  $~([| '' ''] [set=? name=@t look=@t])
::  profile-5: as it was, with tlon: whether a change was made in Tlon's
::  profile too
::
+$  profile-5  $~([| '' '' &] [set=? name=@t look=@t tlon=?])
+$  state-any  $%(state-0 state-1 state-2 state-3 state-4 state-5 state-6)
+$  state-0  [%0 ~]
::  picture: your profile picture, a jpeg, if it's kept here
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
  [%6 picture=(unit octs) =things =claims backdrop=(unit octs) =profile]
--
^-  agent:gall
%-  agent:dbug
=|  state-6
=*  state  -
=<
|_  =bowl:gall
+*  this  .
    def   ~(. (default-agent this %|) bowl)
    hc    ~(. +> bowl)
::
++  on-init
  ^-  (quip card _this)
  [~[bind:hc] this]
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
  ?>  ?=(%6 -.old)
  [~[bind:hc] this(state old)]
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
    =^  payload  picture  (respond:hc inbound-request)
    :_  this
    (give-simple-payload:app:server eyre-id payload)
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
    [%give %fact ~ %json !>(mine:hc)]~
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
  ==
::
++  on-peek
  |=  =path
  ^-  (unit (unit cage))
  ?+  path  (on-peek:def path)
    [%x %active ~]  ``json+!>(tell:hc)
    [%x %tray ~]    ``json+!>(show:hc)
    [%x %profile ~]  ``json+!>(mine:hc)
  ::
      [%x %backdrop ~]
    =/  url=json  ?~(backdrop ~ s+(own-url:hc u.backdrop))
    ``json+!>((frond:enjs:format 'url' url))
  ==
::
++  on-arvo
  |=  [=wire =sign-arvo]
  ^-  (quip card _this)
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
  =/  word
    |=  [from=(map @t json) name=@t]
    ^-  @t
    =/  val  (~(get by from) name)
    ?.  ?=([~ %s *] val)  ''
    p.u.val
  =/  count
    |=  [from=(map @t json) name=@t]
    ^-  (unit @ud)
    =/  val  (~(get by from) name)
    ?.  ?=([~ %n *] val)  ~
    (rush p.u.val dem)
  =/  done  (~(get by p.jon) 'done')
  ?^  done
    ?>  ?=([%o *] u.done)
    (~(del by going) [(word p.u.done 'app') (word p.u.done 'id')])
  =/  new  (~(got by p.jon) 'active')
  ?>  ?=([%o *] new)
  =/  key  [app=(word p.new 'app') id=(word p.new 'id')]
  =/  title  (word p.new 'title')
  ?<  |(=('' app.key) =('' title))
  =/  since=@da
    =/  said  (count p.new 'since')
    ?^  said  (from-unix-ms:chrono:userlib u.said)
    =/  old  (~(get by going) key)
    ?~(old now.bowl since.u.old)
  =/  minutes  (min 1.440 (max 1 (fall (count p.new 'minutes') 5)))
  %+  ~(put by going)  key
  :*  title
      (word p.new 'text')
      (word p.new 'link')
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
::  +fix: change your profile. Either of name and picture may be left out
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
  ?>  ?|  =('' pic)
          (starts pic '/apps/starscape/picture/')
          (starts pic 'https://')
          (starts pic 'http://')
      ==
  [& nom pic]
::
::  +shown: your picture's address, if it's still there
::
++  shown
  ^-  @t
  ?.  (starts look.profile '/apps/starscape/picture/')  look.profile
  ?~  picture  ''
  =/  ours  (rap 3 '/apps/starscape/picture/' (name u.picture) '.jpg' ~)
  ?:(=(ours look.profile) ours '')
::
++  mine
  ^-  json
  =,  enjs:format
  %+  frond  'profile'
  %-  pairs
  :~  ['ship' s+(scot %p our.bowl)]
      ['set' b+set.profile]
      ['name' s+name.profile]
      ['picture' s+shown]
  ==
::
::  +answer: what another ship is told when it looks you up: your name, and
::  your picture itself, so it shows even where a browser can't reach your
::  ship
::
++  answer
  ^-  json
  =,  enjs:format
  =/  pic=@t
    =/  at  shown
    ?.  (starts at '/apps/starscape/picture/')  at
    ?~  picture  ''
    ?:  (gth p.u.picture 300.000)  ''
    (cat 3 'data:image/jpeg;base64,' (en:base64:mimes:html u.picture))
  %+  frond  'card'
  %-  pairs
  :~  ['name' s+?:(set.profile name.profile '')]
      ['picture' s+?:(set.profile pic '')]
  ==
::
::  +heard: what a ship said about itself, checked, for the page that asked.
::  A picture is its own data or an outside address, and not too big.
::
++  heard
  |=  [who=@p jon=json]
  ^-  json
  =,  enjs:format
  =/  got  ?.(?=([%o *] jon) ~ (~(get by p.jon) 'card'))
  =/  top=(map @t json)  ?.(?=([~ %o *] got) ~ p.u.got)
  =/  val  (~(get by top) 'picture')
  =/  pic=@t  ?.(?=([~ %s *] val) '' p.u.val)
  =/  fine
    ?&  (lte (met 3 pic) 420.000)
        ?|  =('' pic)
            (starts pic 'data:image/jpeg;base64,')
            (starts pic 'https://')
            (starts pic 'http://')
        ==
    ==
  %+  frond  'look'
  %-  pairs
  :~  ['ship' s+(scot %p who)]
      ['name' s+(cord-at top 'name' 64)]
      ['picture' s+?:(fine pic '')]
  ==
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
  ^-  [simple-payload:http (unit octs)]
  =/  line=request-line:server
    (parse-request-line:server url.request.req)
  ::  your profile picture is for everyone to see
  ::
  ?:  ?&  ?=(%'GET' method.request.req)
          ?=([%apps %starscape %picture @ ~] site.line)
      ==
    :_  picture
    ?~  picture  not-found:gen:server
    ?.  =(i.t.t.t.site.line (name u.picture))  not-found:gen:server
    :_  picture
    :-  200
    :~  ['content-type' 'image/jpeg']
        ['x-content-type-options' 'nosniff']
        ['cache-control' 'public, max-age=31536000, immutable']
    ==
  ?.  authenticated.req
    [(login-redirect:gen:server request.req) picture]
  ?:  ?=([%apps %starscape %picture ~] site.line)
    (keep request.req)
  ?.  ?=(%'GET' method.request.req)
    [[[405 ~] ~] picture]
  [(serve line) picture]
::
::  +keep: take in a new profile picture, or with an empty body, drop it.
::
::    Asking for an image content type means no other site can send one
::    here: a browser would have to ask us first.
::
++  keep
  |=  req=request:http
  ^-  [simple-payload:http (unit octs)]
  ?.  ?&  ?=(%'POST' method.req)
          =(`'image/jpeg' (get-header:http 'content-type' header-list.req))
      ==
    [[[400 ~] ~] picture]
  =/  data=octs  (fall body.req [0 0])
  ?:  =(0 p.data)
    [[[204 ~] ~] ~]
  ?.  &((lte p.data 2.000.000) =(0xff.d8ff (end [3 3] q.data)))
    [[[400 ~] ~] picture]
  :_  `data
  :-  [200 ['content-type' 'text/plain']~]
  `(as-octs:mimes:html (rap 3 '/apps/starscape/picture/' (name data) '.jpg' ~))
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
::  body, drop it. Unlike your profile picture, it's for no one else.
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
  |=  line=request-line:server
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
  :_  `(as-octs:mimes:html .^(@ %cx full))
  :-  200
  :~  ['content-type' (content-type ext)]
      ::  pictures keep; code must be fresh after every commit
      ::
      :-  'cache-control'
      ?:(=(%jpg ext) 'private, max-age=604800' 'no-store')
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
