<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/img/wordmark-dark.png">
    <img src="docs/img/wordmark-light.png" alt="Ode" width="720">
  </picture>
</p>

<p align="center"><strong>A now-playing card for your GitHub profile that actually looks designed.</strong></p>

<p align="center">
  <a href="https://ode.cl0ud-9.workers.dev"><img src="https://img.shields.io/badge/Live%20demo-ode.cl0ud--9.workers.dev-5b4bd5?style=for-the-badge&logo=cloudflare&logoColor=white" alt="Live demo" height="34"></a>
  &nbsp;
  <a href="https://deploy.workers.cloudflare.com/?url=https://github.com/Cl0ud-9/Ode"><img src="https://deploy.workers.cloudflare.com/button" alt="Deploy to Cloudflare" height="34"></a>
</p>

<p align="center">
  <a href="https://github.com/Cl0ud-9/Ode/actions/workflows/ci.yml"><img src="https://github.com/Cl0ud-9/Ode/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-source--available-5b4bd5" alt="License: source-available"></a>
  <img src="https://img.shields.io/badge/runs%20on-Cloudflare%20Workers%20free%20plan-f38020?logo=cloudflare&logoColor=white" alt="Runs on the Cloudflare Workers free plan">
  <img src="https://img.shields.io/badge/data-ListenBrainz-eb743b" alt="Data from ListenBrainz">
</p>

<p align="center">
  <a href="#get-your-own-card">Get your own card</a> &nbsp;·&nbsp;
  <a href="#options">Options</a> &nbsp;·&nbsp;
  <a href="#more-covers">More covers</a> &nbsp;·&nbsp;
  <a href="#listenbrainz-or-lastfm">ListenBrainz or Last.fm</a> &nbsp;·&nbsp;
  <a href="#troubleshooting">Troubleshooting</a> &nbsp;·&nbsp;
  <a href="#how-it-works">How it works</a> &nbsp;·&nbsp;
  <a href="docs/ARCHITECTURE.md">Architecture</a>
</p>

<br>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/img/expressive-dark-playing.png">
    <img src="docs/img/expressive-light-playing.png" alt="The Ode card while a song plays: the cover, the title and artist, and a wavy line" width="620">
  </picture>
</p>

Ode reads your listening from [ListenBrainz](https://listenbrainz.org), takes its colours from the album art, and draws an SVG you drop into your profile README. Anything that scrobbles to ListenBrainz and sends what is playing right now works, for example [LastWave](https://github.com/Clash-Projects/LastWave-native) on Android. It needs no API key and costs nothing. [Last.fm](https://www.last.fm) still works as an optional provider, but since 1 December 2026 it asks for its Pro plan for the key (see [ListenBrainz or Last.fm](#listenbrainz-or-lastfm)).

The [live demo](https://ode.cl0ud-9.workers.dev) is the author's own deployment, so it shows the author's listening. Add `?demo` to its address to see the sample card instead.

The website also has a cassette player for that listening: turn the tape, flip it over for earlier songs, hold and drag it to another corner, and play a 30-second preview from Apple Music when Apple has the song.

<br>

<p align="center">
  <img src="docs/img/expressive-light-idle.png" alt="The expressive card in light mode, showing the last song played" width="400" align="middle">
  &nbsp;
  <img src="docs/img/expressive-dark-noart.png" alt="The expressive card with a generated placeholder instead of a cover" width="400" align="middle">
</p>

<p align="center">
  <img src="docs/img/minimal-dark-playing.png" alt="The minimal theme, a compact single row" width="400" align="middle">
  &nbsp;
  <img src="docs/img/terminal-dark-playing.png" alt="The terminal theme, a command prompt showing the track" width="400" align="middle">
</p>

<p align="center"><sub>Three themes: <b>expressive</b> (the default, shown above and top row), <b>minimal</b> and <b>terminal</b>. Top row: a song that last played, and a track no source had a cover for.</sub></p>

<br>

## What you get

<table>
  <tr>
    <td width="50%" valign="top"><b>Colours from the cover</b><br>A Material-style tonal palette is built from each album, with contrast checked so text stays readable in light and dark.</td>
    <td width="50%" valign="top"><b>A cover for every song</b><br>Ode asks Apple's iTunes, YouTube Music and MusicBrainz with the Cover Art Archive (and Genius, with a free token), and as a last resort reads the official cover off the artist's YouTube "Topic" upload. If none has it, the card draws a tonal placeholder, seeded from the artist and album so each one gets its own colours.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><b>A wave while you listen</b><br>The Material 3 Expressive wavy line spans the card and travels while a song plays. It is not a progress bar: neither ListenBrainz nor Last.fm reports where you are in a song. When nothing plays, there is no line at all.</td>
    <td width="50%" valign="top"><b>Motion that matches the music</b><br>Each song's tags (from MusicBrainz, then its genre on Apple Music) set the card's tempo: a slow, low wave for ambient or devotional music, a fast, tall one for EDM or metal. Songs those catalogues do not know stay at a steady tempo.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><b>Material You colour styles</b><br><code>scheme=</code> picks Android's dynamic-colour variants: tonal spot, vibrant, expressive, fidelity or monochrome, or the cover's own colours (the default).</td>
    <td width="50%" valign="top"><b>Calm when nothing plays</b><br>It shows what you last listened to, how long ago, and how often you have played it, and how your week went: a bar for each of the last seven days, how many songs you played in them and your streak of days in a row. Empty and error states are designed too, and a recent good card is served if the music service has a bad moment.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><b>Light, dark or follow the viewer</b><br>One image adapts to the reader's colour scheme.</td>
    <td width="50%" valign="top"><b>Gentle motion, never required</b><br>All motion honours reduced motion and can be switched off with <code>still=1</code>.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><b>No database, no always-on server</b><br>One Cloudflare Worker on the free plan. No API key is needed.</td>
    <td width="50%" valign="top"><b>Yours alone</b><br>Ode is not a shared service. Each person runs their own copy, so your card is fast and private to you, and never competes with anyone else for limits.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><b>A comic-panel look</b><br>Speed lines, halftone dots and a two-ink outline round the cover. The expressive card sets the song title in a comic face that travels inside the image, and the minimal card its status line.</td>
    <td width="50%" valign="top"><b>Extras for your README</b><br>A strip of the covers you played just before (<code>recent=</code>), a one-line <a href="#a-badge-for-one-line-of-text">badge</a>, and a <a href="#make-the-card-open-the-song">link that opens the song on the card</a>.</td>
  </tr>
</table>

<br>

## Get your own card

Ode is not a shared service. Each person runs their own copy on a free Cloudflare account, so your card is fast, private to you, and never competes with anyone else for limits. It takes about five minutes and needs no command line.

### 1. Send your plays to ListenBrainz

Make a free account at [listenbrainz.org](https://listenbrainz.org) and point your scrobbler at it (LastWave on Android has a ListenBrainz option in its settings; the token it asks for is on your ListenBrainz settings page, and goes into the app only). Ode reads only what ListenBrainz shows publicly, so it needs no key of yours.

Want your old plays too, so the idle card's week and streak start full? ListenBrainz can import your Last.fm history from its import page, and that is a copy: nothing changes on Last.fm.

Your player has to send "now playing", not only finished plays, for the card to show a song while it plays.

### 2. Deploy to Cloudflare

Press the **Deploy to Cloudflare** button above. Sign in (or create a free account) and let it copy Ode into your GitHub account. The optional keys below can be left empty for now.

Then tell your copy whose listening to show. In your copy of the repository, open `wrangler.toml` and set your ListenBrainz username:

```toml
[vars]
PROVIDER = "listenbrainz"
LISTEN_USER = "your-listenbrainz-name"
TIMEZONE = "Asia/Kolkata"
```

`TIMEZONE` is your own timezone (an [IANA name](https://en.wikipedia.org/wiki/List_of_tz_database_time_zones) such as `Europe/London` or `America/New_York`). The week on the idle card counts your days, so a play at 00:30 for you is today's. It is optional and counts in UTC when left out.

Commit the change and Cloudflare redeploys. Only the users named here get cards from your deployment: anyone else sees a card inviting them to deploy their own, so nobody can spend your keys or limits. (Set `OPEN_TO_ALL = "true"` under `[vars]` if you do want to serve any user.)

<details>
<summary>Prefer a terminal?</summary>

<br>

Clone the repository, then:

```bash
npm install
npx wrangler login
npm run deploy                           # prints your Worker's address
```

</details>

### 3. Open your Worker and copy the snippet

Your Worker's address looks like `https://ode.YOUR-SUBDOMAIN.workers.dev`. Open it: that is Ode's website, showing your live card. Scroll to **Yours in five minutes**, enter your Worker address and username, pick a theme and colour style, and press **Copy snippet**.

### 4. Paste it into your profile README

Your profile README is the file `README.md` in a repository named exactly like your GitHub username. Paste the snippet there. It looks like this:

```html
<a href="https://listenbrainz.org/user/YOUR_NAME/"><img src="https://YOUR-WORKER.workers.dev/api/now?user=YOUR_NAME" alt="Now playing" width="480" height="150"></a>
```

Keep the `width` and `height` (use `height="87"` for the minimal theme): GitHub fetches a fresh card on every page load, and without a size the section collapses for the moment it takes to arrive. The outer link makes the card open your profile; GitHub does not follow links inside an SVG, so the link has to wrap the image.

To follow GitHub's own theme instead of the viewer's system setting:

```markdown
<a href="https://listenbrainz.org/user/YOU/">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://YOUR-WORKER.workers.dev/api/now?user=YOU&mode=dark">
  <img alt="Now playing" src="https://YOUR-WORKER.workers.dev/api/now?user=YOU&mode=light" width="480" height="150">
</picture>
</a>
```

### 5. Check it

Open your profile, start a song, and reload. You can also test without playing anything: add `&demo=playing` to the card address (no user or key needed).

### Updating your copy

The button gives you a copy of Ode, not a link to this repository, so new versions do not arrive by themselves. To take one, add this repository as a second remote and merge it in:

```bash
git remote add upstream https://github.com/Cl0ud-9/Ode.git
git pull upstream main     # keep your own LISTEN_USER and PROVIDER if wrangler.toml conflicts
git push                   # Cloudflare redeploys on its own
```

[CHANGELOG.md](CHANGELOG.md) says what changed in each version. To hear about new ones, use **Watch**, then **Custom**, then **Releases** on this repository.

## Options

| Parameter | Values | Default |
|---|---|---|
| `user` | Your ListenBrainz username (or Last.fm's, with `PROVIDER = "lastfm"`) | required |
| `theme` | `expressive`, `minimal`, `terminal` | `expressive` |
| `mode` | `auto`, `light`, `dark` | `auto` |
| `scheme` | `content`, `tonal`, `vibrant`, `expressive`, `fidelity`, `mono` | `content` |
| `recent` | `2`, `3` or `4`: a strip of the covers of the songs played just before this one (expressive theme, ListenBrainz, your own deployment's user) | none |
| `still` | `1` for no animation | off |
| `demo` | `playing`, `idle`, `noart`, `empty`, `error` (no key or user needed) | none |
| `fallback` | `artist`: use the artist's latest release when a track has no official cover (skips the fast path) | placeholder |

### A badge for one line of text

`/api/badge?user=YOU` is a small shields-style badge, "now playing: Artist – Title" in green, or "last played" in grey, for a README line or a profile:

```md
![now playing](https://YOUR-WORKER.workers.dev/api/badge?user=YOU)
```

Like the card, it answers only for the user your deployment tracks.

### Make the card open the song

The snippet generator on the website has a **When the card is clicked** choice that writes this for you. By hand:

An image on a README cannot link to something that changes, but the link around it can point at your Worker, which sends the visitor on to the song on the card (what is playing, or what last played):

```html
<a href="https://YOUR-WORKER.workers.dev/api/go?user=YOU&to=spotify"><img src="https://YOUR-WORKER.workers.dev/api/now?user=YOU" alt="Now playing" width="480" height="150"></a>
```

| `to=` | Opens |
|---|---|
| `song` (the default) | The song's page on Last.fm, or a search for it on MusicBrainz when you use ListenBrainz (it has no page per song) |
| `spotify`, `youtube`, `apple` | A search for the song on Spotify, YouTube Music or Apple Music |
| `profile` | Your profile on ListenBrainz or Last.fm, which is what the website's snippet generator links to unless you choose otherwise |
| `lastfm` | Your Last.fm profile, whichever provider the card reads: for someone who reads ListenBrainz but still scrobbles to Last.fm. If your Last.fm name differs, add `&lastfm=NAME` |

It also opens your profile when nothing has played yet. It works only for the users your deployment serves, and is never cached.

## More covers

Ode asks several places for a cover, all at once, and uses the best answer. Three need nothing from you (iTunes, YouTube Music and MusicBrainz with the Cover Art Archive). Two are free extras worth adding if some of your songs show a placeholder. With `PROVIDER = "lastfm"`, Last.fm's own catalogue is asked as well, and first.

| Source | Set up | Notes |
|---|---|---|
| Genius | `npx wrangler secret put GENIUS_TOKEN` (free client access token from [genius.com/api-clients](https://genius.com/api-clients)) | Strong for songs the others lack, including many Indian and regional releases. Its limit belongs to your token, not to a shared IP. |
| YouTube | `npx wrangler secret put YOUTUBE_API_KEY` (free key, YouTube Data API v3) | Reads the label's official cover off the artist's auto-generated "Topic" upload. Works from anywhere. Only your own `LISTEN_USER` spends its daily quota. |
| YouTube Music | nothing | Its own song search, which holds the official art of nearly every release, independent and regional ones included, and answers from Cloudflare where Apple does not. It has no public API, so it is read the way the site's own pages read it, and a change on YouTube's side could stop it; the other sources carry on. |
| iTunes | nothing | Apple throttles shared cloud IPs, so from Cloudflare it often answers "too many requests". It helps when it answers. |
| MusicBrainz | nothing | Official release art from the Cover Art Archive. Slower (a few seconds), and it asks callers to stay under about one request a second, so under load it is skipped for a minute rather than treated as "no cover". |

Every match is on the same artist and the same song, so a common name never borrows another song's cover. A song that no source has gets a generated placeholder, never a wrong cover.

<details>
<summary>See which songs are missing a cover</summary>

<br>

```bash
cp .dev.vars.example .dev.vars          # optional keys (Genius, YouTube) go in it; ListenBrainz needs none
npm run covers -- --user YOUR_NAME      # reads your listening from ListenBrainz (or Last.fm, see below)
```

This checks your most recent songs (add `--top` for your most played of the last three months, `--limit 60` for more) against the same sources a deployment uses, and prints which source found each cover, and which songs have none anywhere. It reads the provider your deployment uses (`PROVIDER`, else Last.fm when a key is set, else ListenBrainz); force one with `--provider listenbrainz` or `--provider lastfm`. `--top` needs ListenBrainz to have computed your statistics, which takes a while on a new account. With Last.fm it also lists the songs Last.fm had no cover for but another source rescued, and it needs `LASTFM_API_KEY`. To check one song with no account at all: `npm run covers -- --track "Artist | Title | Album"`.

To see where a live card's cover came from, look at the `X-Ode-State` header: `curl -sI "https://YOUR-WORKER/api/now?user=YOU"`.

</details>

## ListenBrainz or Last.fm

Ode reads your listening from ListenBrainz by default. Last.fm stays available as an option. Last.fm announced that from 1 December 2026 an API key works only while its owner has Last.fm Pro, so every deployment that used Last.fm would have needed the person running it to pay. ListenBrainz is free and its public data needs no key. (Only the person who runs a deployment needs the key; people viewing a card never do.)

They are not identical. This is what changes:

| | ListenBrainz (default) | Last.fm (`PROVIDER = "lastfm"`) |
|---|---|---|
| Cost to run | Free, no key | Needs a key, and Last.fm Pro for it |
| Now playing | Yes, if your player sends it | Yes, if your player sends it |
| Covers | Apple, YouTube Music, MusicBrainz and the Cover Art Archive, plus Genius and YouTube with their free keys | The same, with Last.fm's own catalogue asked first |
| Mood (the wave's tempo) | From MusicBrainz tags, then the artist's, then the song's genre on Apple Music. Less reliable: songs those catalogues lack stay at a steady tempo | From Last.fm's tags, usually richer |
| Song length | From MusicBrainz when it lists the studio recording, else from the song's YouTube Music listing; unknown only when neither has it | From Last.fm |
| "47 plays" on the idle card | Not shown: ListenBrainz gives no per-song count for a listener | Shown |
| The week and the streak | Counted from your listens, so importing your Last.fm history fills it from the first day | Counted from Last.fm's per-day totals |

To change provider, set `PROVIDER` in `wrangler.toml` (and `LASTFM_API_KEY` as a secret for Last.fm). The week is kept separately for each, so counts from the two services are never mixed.

## Troubleshooting

<details>
<summary>What you see, and what to do about it</summary>

<br>

| What you see | Why, and what to do |
|---|---|
| A "PRIVATE" card that says "Get your own card" | Your username is not in `LISTEN_USER` for this Worker. Fix it in `wrangler.toml` and redeploy. Case does not matter, but the spelling must match. |
| "All quiet, Nothing played yet" | Nothing has been scrobbled to this account yet, or your scrobbler is sending to a different one. Open `https://listenbrainz.org/user/YOU/` while signed out to see what the public sees. |
| The card does not change while the page is open | GitHub shows images as they were when the page loaded. Reload the page. Your Worker's own home page does update by itself. |
| A placeholder instead of the cover | No source had it. Run `npm run covers`, then add `GENIUS_TOKEN` and `YOUTUBE_API_KEY` (above). |
| An "OFFLINE" card ("Taking a breather") | The music service was busy or unreachable for a moment (ListenBrainz sometimes shows a "Verifying your browser" page instead of data). The card refreshes on its own. If it stays with Last.fm, check that `LASTFM_API_KEY` is set. |
| Broken image on GitHub | Open the card address in a browser tab. If it loads there, check that the `<img>` has no spaces in the address and that the snippet's `&` characters are not escaped twice. |
| It says "playing" when you stopped | Some players never clear the "now playing" flag. After 20 minutes Ode shows the song as last played. |

</details>

## How it works

```
ListenBrainz  <- every 5 s --  presence object (current track, cover, palette, kept ready)
                                   |  one in-memory read
GitHub image proxy  ->  Worker /api/now  ->  SVG (fresh on every page load: max-age=0)
```

A presence object (a Cloudflare Durable Object, free plan) watches your listening in the background. When the track changes it fetches the official cover straight away, so a card request never waits on the music service or a lookup: it is one read and a render. Users not in `LISTEN_USER` use the plain path (one lookup on each request). When nothing is playing, the same object works out the idle card's week in the background, at most once an hour. With ListenBrainz it reads your recent listens, newest first, one or two requests, and counts them into your days (the days that are over are kept); with Last.fm it makes one call for each day it has not seen, then only today and yesterday.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the data model, caching and how to add another music source.

## Honest limits

<details>
<summary>What Ode cannot do, and why</summary>

<br>

- **On GitHub it updates on reload.** GitHub's image proxy used to keep each card for about a minute; Ode now sends `max-age=0`, which the proxy honours, so every reload shows the current song. The image itself cannot be swapped while the page stays open, though its animation keeps running.
- **"Now playing" depends on your player.** It appears only if the app tells ListenBrainz (or Last.fm) what is playing right now. Otherwise you see the last scrobble. If the service briefly drops the flag mid-song, the track seen playing in the last 90 seconds is kept, so the card does not flip back to the previous song.
- **No progress bar.** Neither service reports a playback position, so the wave simply spans the card while something plays rather than inventing progress.
- **How fast.** A new song is noticed within about 5 seconds of the service hearing about it, and its cover is fetched at that moment, so a reload shortly after shows both. If a cover takes over 1.5 seconds, the song appears first and the cover a moment later.
- **Free-plan budget.** Polling every 5 seconds is about 17,000 Durable Object requests a day (the free plan allows 100,000). Polling slows after hours of silence and stops for users no longer in `LISTEN_USER`.
- **Fonts vary by device.** The comic lettering travels inside the card, in capitals. All other text, and any letter that face does not have, uses the reader's system fonts. Titles are measured conservatively and shortened with an ellipsis rather than overflowing, and Latin, Indic, Arabic, CJK and emoji titles are all fitted.
- Verify SVG behaviour on GitHub itself: see [docs/VERIFY-ON-GITHUB.md](docs/VERIFY-ON-GITHUB.md).

</details>

## Development

```bash
npm install
npm run check      # typecheck + tests
npm run dev        # run locally (no key needed with ListenBrainz; see .dev.vars.example)
npm run preview    # render every theme and state to ./preview (PNG + SVG)
npm run covers     # check which of your songs get a cover (see above)
```

The website is plain HTML, CSS and JavaScript in [site/](site), with no build step. See [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request, and [SECURITY.md](SECURITY.md) to report a vulnerability.

## License

Ode is **source-available**: Copyright 2026 Cloud/9, all rights reserved. You can read the source, deploy your own copy for your own profile, and fork it to contribute back. Redistributing it, publishing modified or rebranded copies, running a public instance for other people, selling it, or using it to train AI models is not allowed without written permission. See [LICENSE](LICENSE) for the full terms.

Bundled libraries, fonts and the icon keep their own licenses, listed in [NOTICE](NOTICE).

<br>

<p align="center">
  <sub>Made by <a href="https://github.com/Cl0ud-9">Cloud/9</a>. If Ode makes your profile nicer, a star on the repository is a good way to say so.</sub>
  <br>
  <sub>Ode is an independent project. It is not affiliated with or endorsed by ListenBrainz, MetaBrainz, Last.fm or any music player. Last.fm is a trademark of its owner.</sub>
</p>
