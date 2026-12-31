# Changelog

What changed in each version of Ode. To take a new version into your own copy, see
[Updating your copy](README.md#updating-your-copy).

The format follows [Keep a Changelog](https://keepachangelog.com), and the versions follow
[Semantic Versioning](https://semver.org).

## [Unreleased]

### Fixed

- The website asks for less: a new song's card is fetched once instead of three times, side B no longer has a request of its own, and the cassette and share button share one Apple Music search.
- A new song is no longer held back by the card's break-apart effect on a slow device (11 seconds was measured in testing).
- A song with no preview gets a shake of the cassette with its message, and a browser without sound says so instead of raising an error.
- Colour changes are smooth: a new song cross-fades the whole page slowly, the cassette fades from its old paint to its new, and the card no longer blurs out and back.
- The song no longer sticks in the top bar of a page that has not been scrolled.
- On phones the colour styles are evenly sized pills, and the theme names have room in their switch.
- On phones the foot of the page no longer leaves a wide empty space above the name.
- The cassette keeps turning and playing while its colours change, and the chosen colour style now reaches songs played before as well.

### Added

- Browser tests of the website (`npm run test:e2e`), run in CI.
- **A recent plays strip**: `recent=2` to `4` draws the covers of the songs played just before the current one, small and rounded, beside the pill
  on the expressive card. The presence object looks them up in the background (the covers are mostly remembered already), keeping only songs
  that have a cover, and the snippet generator has a "Recent songs strip" choice. ListenBrainz and tracked users only.
- **`/api/badge?user=`**, a small shields-style SVG of what is playing (or last played), for a README line.
- **A song's length also comes from YouTube Music** when MusicBrainz has none, so a song playing from ListenBrainz ends when its length is up even for
  independent and regional releases that MusicBrainz lacks. It shares one search with the song's cover.
- **YouTube Music is a cover source**, keyless and on by default. Apple throttles Cloudflare's shared addresses, so a song only iTunes knew showed a
  placeholder; YouTube Music's own search holds the official art of nearly every release and answers from Cloudflare.
- **`npm run covers` reads ListenBrainz** (no key) as well as Last.fm, following the same `PROVIDER` choice, with `--provider` to force one.
- **`to=lastfm` on the card's link** opens your Last.fm profile, for those who read ListenBrainz but still scrobble to Last.fm.
  `&lastfm=NAME` names it when it differs from the card's user. The snippet generator has it as "My Last.fm profile".

### Changed

- **ListenBrainz is now the default source of your listening, and needs no key.** Last.fm announced that from 1 December 2026 an
  API key works only while its owner has Last.fm Pro, which would have made every deployment's owner pay. Set `PROVIDER` to
  `listenbrainz` or `lastfm` in `wrangler.toml`; when it is left out, Last.fm is used if a `LASTFM_API_KEY` is set (so
  deployments from before keep working) and ListenBrainz otherwise. `LISTEN_USER` names the user and takes the place of
  `LASTFM_USER`, which still works. See "ListenBrainz or Last.fm" in the README for what differs.
- With ListenBrainz: the week and streak are counted from your listens (read newest first, a page at a time) rather than asked
  per day; a song's length and mood come from MusicBrainz, then the artist's tags, then the song's genre on Apple Music, and are
  asked for again a few times when MusicBrainz fails; there is no play count on the idle card. A 200 answer that is not JSON
  (ListenBrainz's bot check) is treated as a failed read, never as an empty account. The week is kept apart for each provider.
- Last.fm's own catalogue is asked for covers only when Last.fm is the provider, even if a key is still set.
- The website's snippet generator links to your profile through `/api/go`, so it is right for either provider.
- Card texts that named Last.fm now say "the music service": "Unknown user", "The service is busy" and "Can't reach the service", and "Nothing played yet".

### Added

- The card of a song that is not playing shows how your week went, under the album line: a bar for each of the last seven days
  (today on the right, brightest), "31 plays in 7 days" (all your songs, the last seven days), and a chip with your streak of days in a
  row when it is two or more. A card with no album line also gets a weekday letter under each bar, today in bold.
  The presence object works it out in the background, at most once an hour and only while nothing plays: one Last.fm call for each
  day it has not seen (days that are over are kept), then only today and yesterday, so card requests cost nothing extra. Days
  are your own: set `TIMEZONE` in `wrangler.toml` to an IANA name such as `Asia/Kolkata` (UTC when left out). A week with no plays
  draws nothing, a long total keeps the whole line and drops the streak chip, a title that needs two lines leaves the row out for
  lack of room, and the other themes are unchanged.
- The website's snippet generator has a **When the card is clicked** choice: your Last.fm profile (as before, and still the
  default), the song on Last.fm, a search for it on Spotify, YouTube Music or Apple Music, or nothing. The song choices use `/api/go`.
- The card of a song that is not playing says how often you have played it, after the album: "Salt & Static · 42 plays". It comes
  from the same Last.fm lookup that gives the song's length, so it costs no extra request, and it is left out when Last.fm does
  not say, and when the album and the count do not fit on the line together (the album always keeps the line then).
- `/api/go`: the link around the card can open the song on it. Point the README's `<a>` at
  `/api/go?user=YOU&to=song` (or `spotify`, `youtube`, `apple`, `profile`) and the visitor is sent to the song that is on the card
  now, on Last.fm or a search for it on the service they prefer. See "Make the card open the song" in the README.

### Fixed

- Scrolling back up into Features left the nav highlight empty: the top of the page still showed a few pixels behind the bar, and
  that cleared the highlight even though Features was the section being read. The section in the reading band now wins over the
  top of the page, from either direction.
- The nav highlight stayed on Features after scrolling back up to the very top: the top of the page was already on screen, so nothing
  cleared it again. With the top on screen and no section being read, nothing is highlighted, however you got there (wheel, jump, the disc).
- The top bar's highlight and the song chip no longer disappear after a click on a nav link. Reaching a section such as Features
  leaves the last few pixels of the hero behind the bar, which the page counted as "still at the top", so the highlight went and the
  chip was hidden. The strip under the bar no longer counts, and a link that was just clicked keeps its highlight while the page scrolls.
- A song that changes while you are further down the page no longer holds up a frame. The new card's particles used to be worked
  out in one go (about 65 to 75 ms on a phone, four frames) while you scrolled; with the card off screen the work is now shared out in
  small pieces between frames and only the quick last step (6 to 9 ms of uploads) is done at once. A card on screen, and the
  first build, are done in one go as before.
- Scrolling is lighter on a laptop's graphics. The slow drift of the background glows now stands still while the page scrolls and
  resumes a moment after (every glass panel blurs what is behind it again whenever that moves, so a drifting glow made each frame
  of a scroll dearer): on the integrated graphics measured, the median frame while scrolling went from about 34 ms to about 18-26 ms.
- Tapping colour styles quickly no longer logs "Transition was skipped" as an error in the console (the skipped fade's `ready`
  promise was left unhandled).
- The song-length lookup for a song that is not the one shown (an older scrobble Last.fm keeps naming) is made once, not on every
  poll.
- A song that is still playing no longer reads "played 2 min ago". A player that scrobbles part-way through a song (about halfway)
  makes Last.fm drop its playing flag at that moment, and Last.fm dates the scrobble from when the song started, so a 4-minute
  song showed "played 2 min ago" while it played on. A scrobbled song whose length is known now counts as playing until that
  length is up, then reads "just now". Where the length is unknown nothing is assumed, as before.
- A song you listened to that Last.fm never lists no longer gives way to an older one. When the playing flag dropped and Last.fm
  still named an earlier scrobble (the song's own never arrived), the card went back to that older song, "played 9 min ago". A
  play watched for at least 30 seconds is now shown as the last played, from when it was last seen playing, until Last.fm lists
  something newer. A play seen for less (a skip) is left to Last.fm, as before.
- The website's top bar no longer disappears while a colour style fades in on a phone. A sticky bar is not drawn into the pictures
  the page fade is made of, so it vanished for the 0.7 seconds of the fade; for that long it is now pinned in the same place
  (and the page keeps the room it took), and it changes colour with the rest.
- Choosing a colour style answers at once. Its colours and both cards were fetched one after the other (a second or more on a
  phone) after the tap; they are now fetched ahead once the styles are within reach of the screen, kept as local pictures, and a
  tap that finds them changes the page in a frame or two (about 35 ms to the new colours and 270 ms to the new cards on a phone,
  from 260 to 410 ms and 500 to 670 ms). A style asked for before they are ready fetches its colours and cards together instead
  of one after the other, and nothing is fetched ahead on a connection that is saving data or slow. Pictures are used while they are the
  same song and under a minute old, and let go of when nothing shows them.
- A new song's card now settles the way the card does after a touch. When the last particle was home, the particles disappeared in
  one frame and the crisp card took their place, a hard pop from a grainy picture to a sharp one. The crisp card now eases in over
  the particles at rest, as it does after a touch.
- Tapping through the colour styles quickly works again. The browser's cover for the page fade takes every touch while it plays, so
  each tap made in the second after a style was chosen was dropped, and the page could end on a different style from the one
  pressed. The first touch during a fade now ends it and goes on to the control under the finger; a style chosen while another is
  still loading applies at once without a fade, and every style is shown as soon as it arrives, in the order tapped, however fast
  (an answer older than what is already on screen is dropped).
- The particle card no longer shows dark specks beyond its rounded corners while it is liquid (an edge particle read the clear
  space just outside the card, which is black), and its pale colours no longer wash out to white: a light particle is not
  brightened further, and the card's plain background thins as it spreads so the page's colours show through it.
- Choosing a colour style on the website (Vibrant, Monochrome and the rest) cross-fades the whole page softly again, over 0.7
  seconds, instead of snapping to the new colours in a few steps (which a phone drew in three or four frames). It is a View
  Transition, which is one cheap step per frame however many surfaces change; where a browser has none, and under reduced
  motion, the colours change as they did before.
- The page starts with less work on a phone. The button highlights and the tempo waves each measured the page, wrote a style and
  measured again, which made the browser lay the page out again every time; they now measure first, once, and a control in a
  section that is not drawn yet is not measured until the section is about to be seen.
- The particle card asks less of a slow device while it is liquid. It copies the animated card into the particles every 12 ms
  (30 on a low-power device); it now waits longer between copies when a copy takes long on that device, up to 80 ms. A fast
  device is unchanged.
- A song that has just ended no longer reads "played 4 min ago". Last.fm stamps a play with when it started, so a 4-minute song
  that had only just finished looked as if it ended 4 minutes ago, which sounds wrong to someone still listening. When the song's
  length is known, "ago" now counts from when it ended ("just now" at the end of the song). Where the length is unknown, it counts
  from the start as before.
- The website asks about the song far less when nobody is using it. It polled the card every 4 seconds for as long as the tab
  was visible, and each ask drew the whole card: one tab left open all day was about 21,600 requests, and a few of them could use
  up the free plan's daily budget, which the cards on a README share. It now asks a new `/api/key` endpoint, which returns only
  the card's key (nothing is drawn), and slows from every 4 seconds to every 10 after two minutes untouched and every 30 after
  ten, returning to the quick rate the moment the page is used again.
- A long track is no longer called finished after 20 minutes. When Last.fm knows how long a song is, it may play that long and
  five minutes more before it counts as stuck, so a 45-minute mix keeps showing as playing. Where the length is unknown, the
  20 minutes stand, as before.
- A song on repeat stays shown as playing. Some scrobblers flag only the first play as now playing and just scrobble the
  repeats, so between scrobbles Last.fm says "last played" and the card said "played 3 min ago" while the song played on.
  The same song scrobbled again shortly after its previous scrobble is now taken as a loop and kept playing until the next
  scrobble is due (one loop after the last was seen, with a little to spare), then shown as last played once they stop.
  Ode learns how long a song is from its loops and remembers it, so the next time that song is looped, its first repeat is
  recognised at once (the "now playing" flag stays on for much longer than the song) instead of after a second scrobble. A
  song whose flag simply lasts longer than it, with no repeat following, is learned as such and not guessed at again.
- A long press on the dark space above the footer word no longer selects the text near it.
- A tap on the page's text no longer selects the word under the finger (or opens Chrome's search panel); a long press still does.
- Tapping away from a selection clears it again (refusing a tap's selection had left the old one standing), and "Select all" and the selection
  handles are no longer mistaken for a tap.
- A new song whose cover is still being found is waited for (up to 12 seconds) before the card is broken apart, so the song is drawn once, with
  its cover, instead of once as a placeholder and again with the cover. A song with no cover at all is shown at once.
- A new song now breaks the card apart in view, as it does when someone has touched it. For a card nobody had touched, its pieces vanished at once
  (a slightly negative first frame made their positions not a number), so the card snapped away and the new one assembled from nothing.
- A song played again (hours later, or straight away on repeat) shows as playing again. Ode's 20-minute "stuck now
  playing" clock was kept per song rather than per play, so a song heard earlier the same day was judged stuck the
  moment it started again and shown as last played. The clock now starts again when the song was seen finishing, when
  it has not been seen playing for 20 minutes, or when Last.fm has scrobbled anything since the clock started.
- A response from Last.fm that lags behind no longer brings back a song that had already finished as "playing".
- Website: the live card breaks apart into particles and the new card assembles again when the song changes, and now
  also when a song starts or ends, for every visitor. Since the card started being built in the background, this only
  happened for someone who had already touched the card. It does not happen while the card is off screen or shrinking
  away as the page scrolls, and a playing flag that flickers for a few seconds triggers it at most once.
- Website: scrolling fast on a phone no longer leaves a dark strip along the bottom of the screen. The address bar slides away
  as the page scrolls and the screen grows by its height at once, while the page's own viewport only catches up when the
  scrolling stops, so the background wash was shorter than the screen for the length of the scroll. It now covers the screen
  with the bar gone.

## [0.1.0] - 2026-10-20

The first public version.

### The card

- A now-playing SVG for your GitHub profile README, in three themes: **expressive** (Material 3 Expressive, the
  default), **minimal** and **terminal**, in light, dark or following the reader.
- Colours taken from the album art as a Material-style tonal palette, with contrast checked. `scheme=` picks the
  Material You variants: tonal spot, vibrant, expressive, fidelity or monochrome.
- A wavy line that travels while a song plays, with a speed and height set by the song's mood from its Last.fm tags.
  A slowly moving cover. No line when nothing plays.
- Designed quiet and error states, last-played cards that say how long ago, and a day-old good card served if Last.fm
  has a bad moment.
- All motion honours reduced motion, and `still=1` switches it off.

### Covers

- Last.fm's own artwork first, then Genius, iTunes, MusicBrainz with the Cover Art Archive, and the artist's YouTube
  "Topic" uploads, all asked at once and matched on the same artist and song.
- A generated placeholder, seeded from the artist and album, for songs no source has. Never a wrong cover.
- `npm run covers` shows which of your songs get a cover and from where.

### Running it

- One Cloudflare Worker on the free plan, with a presence object that watches Last.fm in the background, so a card
  request is one read and a render. A new song is noticed within about 5 seconds.
- Not a shared service: a deployment only serves the Last.fm users named in `LASTFM_USER`, so nobody can spend your
  keys or limits. `OPEN_TO_ALL` turns that off.
- A **Deploy to Cloudflare** button, and a website on your own Worker that shows your live card and writes the snippet
  for you.

### The website

- A Material 3 Expressive page set in Google Sans Flex, coloured by the song on the live card.
- A hero card that turns to liquid under a finger or the pointer, and settles back into the real, moving card.
- The footer word, printed in halftone dots that part around the pointer.
- Works on phones and with the keyboard, honours reduced motion, and has no build step.
