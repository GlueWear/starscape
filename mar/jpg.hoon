::  jpg: a photograph, carried as bytes
::
|_  dat=@
++  grow
  |%
  ++  mime  [/image/jpeg (as-octs:mimes:html dat)]
  --
++  grab
  |%
  ++  mime  |=([p=mite q=octs] q.q)
  ++  noun  @
  --
++  grad  %mime
--
