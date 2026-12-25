# Spec 0016: Videos and pictures for films, series and anime

- **Status:** Approved by the owner on 2026-12-25 and built on `feat/gallery`. On the instance since the same day
- **Date:** 2026-12-25
- **Owner:** Project owner
- **Related:** [spec 0003](0003-details.md) (title page), [spec 0012](0012-usability.md) part C (the tab, for games). Number 0013 is kept for the genre, year and platform filters

Labels: `[Evidence: path:line]` fact from the code · `[Measured]` seen in the providers' answers on 2026-12-25 · `[Decision]` confirmed by the owner · `[Assumption]` inferred, not confirmed · `[Open]` waiting for the owner · `[Confirm]` needs a measurement or a human check.

## Summary

The page of a game has a tab with trailers and pictures. This spec gives the same tab to films, series and anime, from the providers already in use. It also sets one rule for all four media: only pictures and videos from a known place, in a known format, reach the page.

## Problem and goal

- **Problem:** the tab exists only for games, because only IGDB is asked [Evidence: src/shelfaware/details.py:650]. Yamtrack does not ask the other providers for videos and pictures [Evidence: src/app/providers/tmdb.py:161; src/app/providers/mal.py:102].
- **Problem:** what protects the tab today is partial. A video id is checked before it becomes part of an address, a picture id is not [Evidence: src/shelfaware/igdb_series.py:113, 119]. With two more providers, which send whole addresses, that is not enough.
- **Goal:** open a film, a series or an anime and see its trailer without leaving the page, with nothing unexpected loaded.
- **Success:** the tab is there whenever the provider has something, and nothing outside the list in "What is accepted" is ever loaded by it.

## What the providers bring

[Measured] on 5 films, 4 series, 6 anime and 4 games:

| Media | Provider | Videos | Pictures | Format |
|---|---|---|---|---|
| Film | TMDB | 6 to 45 | 76 to 105 | All `.jpg`; 188 videos on YouTube and 1 on Vimeo |
| Series | TMDB | 1 to 26 | 50 to 213 | Same |
| Anime | MyAnimeList | 1 to 5 | 9 to 20, upright: other covers, not scenes | All `.jpg`, from one host; all videos on YouTube |
| Game | IGDB | as today | as today | The provider gives an id, and the address is ours |

- Of the TMDB videos, 177 are in English and 12 in Portuguese. Without asking for English, few titles would have any.
- MyAnimeList's `videos` field is not in its API reference; `pictures` is. It works today and could stop.
- Manga, books, comics and board games have no title page in Shelfaware: they open in Yamtrack [Evidence: src/shelfaware/details.py:38].

## Scope

| In scope | Out of scope (non-goals) |
|---|---|
| The tab for films, series and anime | Manga, books, comics and board games: there is no page to put it on |
| One check for what every provider sends, games included | Covers and cast photos elsewhere: as today |
| Upright pictures shown whole | Videos hosted outside YouTube |
| | Videos of one season or episode |
| | Choosing one of the pictures as the cover |
| | Keeping copies of pictures on the server |

## Users and scenarios

1. **Deciding:** the owner opens a suggested film, goes to "Vídeos e imagens" and watches the trailer.
2. **Browsing:** opens the pictures of a series and goes through them with the arrow keys, as in a game.
3. **Nothing there:** an obscure title has no tab, and no empty space.

## Requirements

### Requirement: The tab for the other media

The page of a film, series or anime SHALL have the tab "Vídeos e imagens" when its provider has any that is accepted.

#### Scenario: With videos and pictures
- **WHEN** the page of a film with a trailer opens
- **THEN** the tab is there, with the videos first and then the pictures, as in a game

#### Scenario: Nothing to show
- **WHEN** the provider has none, or none is accepted, or the title was typed by hand
- **THEN** the tab is not there

#### Scenario: The provider fails
- **WHEN** the request for videos and pictures fails
- **THEN** the rest of the page shows as today, and the next visit asks again

### Requirement: Only what is expected is loaded

The server SHALL pass on only what is in "What is accepted", for every provider, and drop the rest without failing the page.

#### Scenario: Another format
- **WHEN** a provider sends a picture ending in `.svg`, `.avif`, `.html`, or with no extension
- **THEN** it is not in the answer, and the others are

#### Scenario: Another place
- **WHEN** an address is of another host, of a look-alike such as `cdn.myanimelist.net.example.com`, has a user name or a port, or is not `https`
- **THEN** it is not in the answer

#### Scenario: Another video site
- **WHEN** a video is on Vimeo, or its id is not 11 letters, digits, `-` or `_` without accents
- **THEN** it is not in the answer

#### Scenario: Games
- **WHEN** IGDB sends a picture id with anything besides lower-case letters, digits and `_`
- **THEN** that picture is not in the answer

#### Scenario: A frame that should not be there
- **WHEN** anything tries to put a page other than YouTube's private player in a frame of `/app/`
- **THEN** the browser refuses it

### Requirement: YouTube only when asked

No request SHALL go to YouTube before the user opens a video, as today.

#### Scenario: Opening the tab
- **WHEN** the tab is open and no video was pressed
- **THEN** the browser asked nothing of `youtube` or `ytimg` addresses

### Requirement: Order and amount

Videos SHALL come as trailers, teasers and then the rest; within each, those in the language of the interface first.

#### Scenario: A trailer in Portuguese
- **WHEN** the interface is in Portuguese and a film has trailers in both languages
- **THEN** the Portuguese one is the first

#### Scenario: Too many
- **WHEN** a series has 213 pictures
- **THEN** the page shows the first 30, and at most 24 videos, with no "see more" [Decision]

### Requirement: Upright pictures

A picture that is taller than wide SHALL be shown whole, not cut to a wide frame.

#### Scenario: Anime
- **WHEN** the tab of an anime opens
- **THEN** its pictures are in upright frames, and open whole

### Non-functional requirements

- **Upstream:** no change to Yamtrack's code or tables.
- **Requests:** at most one more per title and day.
- **Speed:** measured 0.4 to 0.8 s more on the first visit of the day to a title, nothing after [Measured].
- **Accessibility and size:** as in spec 0012: by keyboard, 360 to 1440 px, pt-BR and English.

## What is accepted

| | Rule |
|---|---|
| Picture, scheme and host | `https`, and exactly `image.tmdb.org`, `cdn.myanimelist.net` or `images.igdb.com` |
| Picture, path | TMDB: a file name only, put into an address of ours. MyAnimeList: under `/images/anime/`. IGDB: an id only, put into an address of ours |
| Picture, format | `.jpg`, `.jpeg`, `.png`, `.webp`, `.gif`: the four formats covers are opened in [Evidence: src/shelfaware/covers.py:40] |
| Video | YouTube only. What is kept is the 11-character id; the address of the player is always ours [Evidence: frontend/src/components/title/Gallery.tsx:103] |
| MyAnimeList video address | `https`, exactly `youtu.be`, `www.youtube.com` or `youtube.com`; only the id is taken from it |

## Affected modules

| Module | Change | Evidence |
|---|---|---|
| `src/shelfaware/gallery.py` (new) | What is accepted, and asking TMDB and MyAnimeList | mirrors `_gallery` and `_known` |
| `src/shelfaware/igdb_series.py` | Uses the same check; the query stays | igdb_series.py:27, 106-122 |
| `src/shelfaware/details.py` | The gallery of a film, series or anime | details.py:629, 650 |
| `src/shelfaware/api/serializers.py` | `kind` and `language` on a video | serializers.py:657 |
| `src/shelfaware/spa.py` | A header limiting what can be framed | spa.py:13 |
| `frontend/src/components/title/Gallery.tsx` | Order by language, upright frames | Gallery.tsx:11, 83 |
| `frontend/src/components/title/TitleTabs.tsx` | None: the tab follows the answer | TitleTabs.tsx:46 |
| `src/shelfaware/tests/`, `title.test.tsx` | Tests of the rules above | test_details.py |

## Design

### Approach

The game tab is the pattern. `gallery.py` has two small functions that turn what a provider says into an accepted picture or video, or into nothing. Every provider goes through them, so there is one place to review. A film, series or anime makes one request through Yamtrack's own function, with its rate limit, and keeps the answer in the cache for a day under a key of ours, as IGDB does.

- **TMDB:** `/movie/{id}` or `/tv/{id}` with `append_to_response=videos,images`, `include_video_language=pt,en` and `include_image_language=null`, which are the pictures with no text on them.
- **MyAnimeList:** `/anime/{id}?fields=pictures,videos`. Without `videos` in the answer, the pictures still show.

### Decisions

| Topic | Options | Choice | Reason | Status |
|---|---|---|---|---|
| The tab for the media that have it | | Films, series, anime | The owner asked for every one that can | [Decision] |
| A safety measure as in the covers | | Yes | Asked by the owner | [Decision] |
| How a picture is checked | A. by its address / B. the server downloads, opens and serves each one | A | For covers the server opens the file, so the risk was in its decoder. Here the server never touches the file: B would bring that risk back, and up to 30 downloads per page | [Assumption] |
| Second layer in the browser | A. header with `frame-src https://www.youtube-nocookie.com` / B. full policy with `img-src` too / C. none | A | B would break covers typed by hand, which can come from any address | [Assumption] |
| Where it is asked | A. with the page's information, as in games / B. an address of its own, after the page | A | One path for the four media, and the tab does not pop in later. B is better if the wait is felt | [Assumption] |
| Vimeo | Accept / leave out | Leave out | 1 of 189, and another site to trust | [Assumption] |
| Kinds of video | A. all, trailers first / B. trailers and teasers only | A | About two thirds of what TMDB has are other kinds | [Decision] |
| Amount | A. 24 videos and 30 pictures / B. a "see more" | A | Start with these | [Decision] |

### Data, configuration and interfaces

- No table and no migration.
- `gallery.videos[]` gains `kind` (`trailer`, `teaser`, `other`) and `language` (`pt`, `en` or null).
- `gallery.pictures[]` keeps `small` and `large`, and gains `upright`, true for MyAnimeList.
- MyAnimeList and IGDB give no kind and no language: their videos are `other`, in the order received.
- The server puts Portuguese before English within each kind, so the limit does not cut them; the page then orders by the language of the interface.
- The limits apply to games too.
- Sizes at TMDB: `w780` and `w1280`; the original is several times larger.

### Errors and edge cases

| Case | Behaviour |
|---|---|
| Provider down or slow | No tab, logged, not remembered |
| Provider answers "none" | Remembered for a day |
| The same video twice | Shown once |
| A picture fails to load in the browser | Its frame stays empty, the others are not affected |
| Film with videos and no pictures | The frame of the video has no picture behind it, as in games |

## Security and privacy

- **What is stopped:** a provider's answer, wrong or tampered with, leading the browser to another site, another format or another player.
- **What is not:** an extension is a name, and does not prove what the file is. That rests on accepting only the providers' own hosts, and on a picture never being able to run code inside an image element.
- **A gap closed on the way:** IGDB picture ids, unchecked today, and the check of video ids, which today accepts accented letters and 6 to 20 characters.
- **Who learns what:** opening the tab tells TMDB or MyAnimeList the owner's address, as covers already do, without the page it came from. YouTube learns only on opening a video.
- **Providers:** the server sends only the id of the title.

## Rollout and compatibility

No migration. Rolling back takes the tab away from the three media and nothing else. The gallery of games already in the cache keeps the earlier check for up to a day, unless its key changes; so the key changes.

## Acceptance criteria

- [x] A film, a series and an anime with something to show have the tab; one with nothing does not (the second half by server test).
- [x] Every refused case in "Only what is expected is loaded" has a server test, for each provider it applies to.
- [x] The game tab looks and works as before.
- [x] Nothing is asked of YouTube before a video is opened.
- [x] A frame of another site in `/app/` is refused by the browser, and the player still plays (the block on the development server; the installed image sends the same header).
- [x] pt-BR and English, 360 to 1440 px, by keyboard. No new text on the screen.

## Tasks

1. The checks, and games using them - **Verify:** server tests of each refused and accepted case; the game tests still pass. **Done.**
2. TMDB and MyAnimeList, cache, `info` - **Verify:** server tests with faked answers, with one failing and one without `videos`; one request per title and day. **Done.**
3. The header - **Verify:** in the browser, a trailer plays and another site in a frame is refused; the installed image sends the header. **Done.**
4. Front: order, language, upright frames - **Verify:** front tests; browser at the usual widths on a film, a series, an anime and a game. **Done.**
5. Docs - **Verify:** full tests, and what was measured recorded here. **Done.**

## Verification

[Measured] on 2026-12-25:

| Check | Result |
|---|---|
| Server tests (`shelfaware`) | 587 passed |
| Front tests, types, build | 290 passed; no type errors; build done |
| Lint | Only findings of the same sort as before (test docstrings, one oxlint warning) |
| Browser, real providers, 1440 and 360 px | Film: 24 videos, 30 pictures. Series: 7 and 30. Anime: 5 and 15. Game: 7 and 22 |
| What was loaded | No broken picture; only the three picture hosts; nothing from `youtube` or `ytimg` before a video was opened |
| Layout | No sideways scroll; upright pictures whole in the grid and in the viewer |
| The frame rule | Header sent; the trailer plays in `youtube-nocookie.com`; a frame of another site was blocked |
| Installed image | Sends the header; the same film, series and anime bring the same amounts; no data changed |

## Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| MyAnimeList drops `videos` | Medium | Anime with pictures only | The rest does not depend on it |
| MyAnimeList moves its pictures to another host | Low | Pictures vanish without a message | A line in the log when everything is refused |
| The extra request hangs: Yamtrack waits up to 120 s [Evidence: src/config/settings.py:357] | Low | The page of that title waits | The same provider has just answered; otherwise, option B of "Where it is asked" |
| Videos with spoilers | Medium | A clip gives something away | Trailers first; nothing plays by itself |

## Open questions (owner)

None. Answered on 2026-12-25: every kind of video shows, trailers first; 24 videos and 30 pictures, with no "see more".

## References

`src/shelfaware/{igdb_series,details,covers,spa}.py`; commits a4a7ec5f and 796acabf (covers); [TMDB API](https://developer.themoviedb.org/reference/movie-videos); [MyAnimeList API](https://myanimelist.net/apiconfig/references/api/v2).
