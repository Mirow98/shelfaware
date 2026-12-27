# Spec 0024: Music

- **Status:** Approved on 2026-12-27 with its mock. Part A in `main` and on the instance since 2026-12-27; part B built on `feat/music`, waiting for the owner's trial
- **Date:** 2026-12-27
- **Owner:** Project owner
- **Related:** [direcionamento.md](../direcionamento.md) (music as a domain of our own), [spec 0005](0005-streaming-intake.md) (preview, review, undo), [spec 0010](0010-calendar-dashboard.md), [spec 0011](0011-discover.md), [spec 0014](0014-queue-backlog-owned.md) (statuses), [spec 0016](0016-videos-and-pictures.md) (YouTube), [spec 0018](0018-sync-screen.md), [spec 0023](0023-letterboxd.md) (in progress, touches the same sync files)

Labels: `[Evidence: path:line]` fact from the code · `[Decision]` confirmed by the owner · `[Assumption]` inferred, not confirmed · `[Open]` waiting for the owner · `[Confirm]` needs a measurement or a human check.

## Summary

Music enters Shelfaware: songs on the shelf, found by title, artist or album, each with score, favourite, lyrics and a YouTube video; albums and artists have pages of their own. The listening history comes from the file Spotify gives, is reviewed by album, and feeds "Seu mês", the Calendário and the Dashboard. Delivered in four parts, each used before the next.

## Problem and goal

- **Problem:** music is among the owner's priority media and is the only one with no place here [Evidence: docs/shelfaware/visao.md, "Ideias de evolução"]. The menu left it out until it existed [Evidence: docs/shelfaware/specs/0001-front-base.md:129].
- **Goal:** log, rate and look back on music as with films and series.
- **Success:** the owner finds an album, rates it and its tracks, and reads the lyrics beside the video; their Spotify history is in after one review, with the hours of the year on the Dashboard.

## Scope

| In scope | Out of scope (non-goals) |
|---|---|
| Album, artist and track pages; search | Playing music from Spotify or from own files |
| Status, score, dates and note of an album | Listens of own files (Jellyfin, Plex, players) [Decision] |
| Score, favourite and play count of a track; a track kept without its album [Decision] | Continuous sync: Spotify's API, Last.fm, ListenBrainz accounts [Decision] |
| Lyrics, fetched and kept; YouTube video by pasted link [Decision] | Searching YouTube; choosing a video by itself [Decision] |
| Import of Spotify's history file, reviewed by album [Decision] | Lyrics following the video line by line [Decision] |
| "Seu mês", Calendário, Dashboard, Descobrir [Decision] | A mini player that goes on across screens [Decision] |
| Releases of followed artists [Decision] | Playlists, concerts, vinyl and CD collection [Assumption] |
| Openings, endings and soundtracks on the pages of other media [Decision] | Podcasts and audiobooks of the Spotify file [Assumption] |

## What was checked

On 2026-12-27, with public sample titles.

| Service | Found | Consequence |
|---|---|---|
| **MusicBrainz** (catalogue) | Search, albums and tracks without a key. [One request per second](https://musicbrainz.org/doc/MusicBrainz_API/Rate_Limiting), and a User-Agent with a contact address. About half of the test requests got 503; they had a generic User-Agent, and those share one limit, which is the likely cause | Keep everything in the database, retry on 503, identify the app. Building part A: identified requests are refused too, on searches far more than on lookups (see below) |
| **Cover Art Archive** | Cover served after two redirects to `archive.org` | Fits the limit of three [Evidence: src/shelfaware/covers.py:37] |
| **Deezer** | Answers without a key, but its [terms](https://developers.deezer.com/termsofuse) forbid local copies and building a database | Not used, not even as a fallback |
| **LRCLIB** (lyrics) | Plain and timed lyrics without a key, found by artist, track, album and length | Source of the lyrics. Usage rules not found `[Confirm]` |
| **Last.fm** | Reading the history [needs a paid account](https://blog.masoko.net/lastfm-api-pro-required-alternatives/) of the key's owner since 2026-12-01. Second-hand: the official notice was not opened | No longer the main source; replaces that row of direcionamento.md |
| **Spotify, API** | [50 plays per request](https://developer.spotify.com/documentation/web-api/reference/get-recently-played), [Premium for the owner and five other users](https://developer.spotify.com/documentation/web-api/concepts/access-tiers), and a [policy](https://developer.spotify.com/policy) against analysing its content or joining it with other services | Not used |
| **Spotify, file** | The [extended history](https://support.spotify.com/us/article/understanding-my-data/) covers the life of the account: end time in UTC, time played, track, artist, album, and also IP address and user name | Source of the listens |
| **ListenBrainz** (public data) | Similar artists and most heard albums of an artist, without an account | Source for Descobrir. The first is an experimental address `[Confirm]` |
| **AnimeThemes** | The GraphQL address answers and looks an anime up by its ID on another site; the older one gave 503 | Source of openings and endings `[Confirm]` |
| **Soundtracks** | MusicBrainz links albums to films by their IMDb page; tried with one film | Source for films and series. Coverage unknown, and games have no such link `[Confirm]` |

## How music is organised

| Other media | Music |
|---|---|
| Series | Artist: a page that gathers albums, not a card [Decision] |
| Season | Album: a page with status, score and tracks, not a card [Decision] |
| Episode | **Track: the card on the shelf** [Decision] |

Three differences from episodes: an album may have several artists, the same recording may be on several albums, and hearing again is the rule. So there is no "next track", and no numeric progress.

**One album, many editions.** Standard, deluxe and remastered are one album; the user may choose which edition gives the track list, one being offered for each number of tracks, as most others are pressings of the same list [Assumption]. Singles, EPs, live albums, compilations and soundtracks count too, with their kind shown [Assumption].

## Requirements

### A. Catalogue and library

#### Scenario: Searching
- **WHEN** the user searches with "Músicas" chosen
- **THEN** tracks, albums and artists come in separate groups, in this order, each with cover, artist and year [Decision]
- **AND** what is already in the library is marked
- **WHEN** nothing matches the words as typed
- **THEN** it asks once more for words that differ by a letter, as catalogue and people spell some titles differently [Assumption]

#### Scenario: Album page
- **WHEN** an album is opened
- **THEN** it shows cover, artists, year, kind, length, status, score, note, tags and the tracks by disc
- **AND** each track has its length, score, heart and, from part C, how many times it was heard

#### Scenario: Artist page
- **WHEN** an artist is opened
- **THEN** their albums come grouped by kind, newest first, with the user's status and score on each
- **AND** the header is made of their album covers: the catalogue has no artist photos [Assumption]

#### Scenario: Status of an album
- **WHEN** the user picks a status
- **THEN** the choices are "Quero ouvir", "Ouvindo", "Ouvido", "Pausado", "Largado" and "Adquirido", with the meanings of spec 0014 [Assumption]
- **AND** "Ouvido" asks when, with today filled in and "Sem data" available, and "Ouvi de novo" adds another date

#### Scenario: Scores
- **WHEN** tracks have scores
- **THEN** their average appears beside the album's own score and never replaces it [Assumption]

#### Scenario: A track on its own
- **WHEN** the user scores, hearts or keeps a track of an album that is not in the library
- **THEN** the track is in the library and the album is not [Decision]

#### Scenario: The shelf
- **WHEN** "Músicas" is chosen in the Biblioteca
- **THEN** every card is a song, with the cover of its album; there are no cards of albums or artists [Decision]
- **AND** each card opens the song, and its artist and album names open their pages
- **AND** each card has the bar of the other cards over its cover: score, heart and "⋯" [Decision]
- **AND** the panel of "⋯" has what is of the song (heart, score, keeping it) and what is of its album (status and dates, "Ouvi de novo", favourite, note, tags), as dates are of the album [Assumption]
- **WHEN** all media are chosen
- **THEN** music appears as songs too, among the other titles [Decision]
- **AND** only favourite and scored songs are among them, so that albums and imports do not bury films and series [Assumption]
- **AND** square covers are shown whole and no other card changes size

#### Scenario: What is in the library
- **WHEN** an album is added
- **THEN** all its songs are in the library [Assumption]
- **AND** a song kept without its album is there on its own

#### Scenario: Searching the library
- **WHEN** the user types in the music library
- **THEN** songs match by title, artist or album, without regard to accents or case and allowing small typing mistakes [Decision]
- **AND** an artist's name brings all their songs in the library, and an album's name all its songs [Decision]
- **AND** with several words, each has to match one of the three, not all the same one [Assumption]
- **AND** title matches come first, then by album and track order, and what matched is highlighted [Assumption]

#### Scenario: Filters
- **WHEN** the user filters the music library
- **THEN** there are "Favoritas", "Com nota" and the status of the song's album [Assumption]

#### Scenario: Undo and removal
- **WHEN** an album or track is added, changed or removed
- **THEN** undo and confirmation work as for the other titles

#### Scenario: MusicBrainz does not answer
- **WHEN** a page needs it and it is busy
- **THEN** what is stored is shown, or a notice with "Tentar de novo", within the 5 seconds a page may wait [Evidence: src/shelfaware/patience.py:14]
- **AND** the question goes on being asked behind the page, and the screen tries again by itself a few times before showing the notice [Assumption]

### B. Lyrics and video

#### Scenario: Opening a track
- **WHEN** a track is opened for the first time
- **THEN** its lyrics are fetched from LRCLIB and kept, and later visits ask nobody [Decision]
- **AND** a song not found by its exact artist and album names is searched by title and first artist, and taken if the length is within 5 seconds [Assumption]
- **AND** one with no lyrics is asked again only after 30 days [Assumption]
- **WHEN** it is instrumental or has none
- **THEN** the page says which, and offers "Colar letra"

#### Scenario: Correcting
- **WHEN** the user edits or pastes lyrics
- **THEN** theirs is shown to them alone, and "Voltar à original" brings the other back

#### Scenario: Linking a video
- **WHEN** the user pastes a YouTube address on a track
- **THEN** the video is linked for that user, and can be changed or removed
- **AND** neither a video nor lyrics of one's own put the track in the library [Assumption]
- **AND** addresses of `youtube.com`, `youtu.be` and `music.youtube.com` are taken, and anything else is refused with the reason

#### Scenario: Playing
- **WHEN** the user presses the video
- **THEN** it plays inside the page, beside the lyrics, or above them on a phone, and stops when they leave [Decision]
- **AND** YouTube is asked for nothing before that press, as in spec 0016
- **AND** "Abrir no YouTube" is always there, for videos that refuse to play elsewhere

### C. Listens

#### Scenario: Sending the file
- **WHEN** the user sends the `.zip`, or the `.json` files in it, on the Spotify card of "Sincronização"
- **THEN** it is read in memory, and an import starts with its progress
- **AND** IP address, user name, country, device, podcasts and videos are dropped before anything is stored

#### Scenario: What counts
- **WHEN** a play lasted less than 30 seconds
- **THEN** it is left out, and the preview says how many were [Assumption]
- **WHEN** plays were made in a private session
- **THEN** they are counted apart and start unticked [Assumption]

#### Scenario: Review by album
- **WHEN** the listens are recognised
- **THEN** they wait grouped by album, with first and last date and number of plays, and one button confirms all [Decision]
- **AND** nothing is in the library, the numbers or the Calendário before that

#### Scenario: Status suggested
- **WHEN** the listens cover every track of an album
- **THEN** the review proposes "Ouvido" with the day the last missing track was heard, and the user may change it before confirming [Decision]
- **WHEN** they cover only part of it
- **THEN** the listens are recorded and the album is **not** added to the library, unless the user asks [Decision]
- **AND** the status, score and dates of an album already there are never changed by themselves

#### Scenario: Not recognised
- **WHEN** no album fits, or several do
- **THEN** the listen waits under "Não reconhecidas", where the user searches, chooses or ignores; the answer holds for every listen of that name

#### Scenario: Sending a newer file
- **WHEN** a later file repeats plays already sent
- **THEN** only the new ones are offered

#### Scenario: Undo
- **WHEN** the import is undone
- **THEN** its listens leave, and the albums it added too, except what the user edited since

#### Scenario: Numbers
- **WHEN** listens are recorded
- **THEN** the track shows how many times and when it was heard
- **AND** "Seu mês" and the Dashboard show hours, most heard artists, albums and tracks, and the year's retrospective includes them [Decision]
- **AND** the hours of music have a number of their own and are not added to those of the other media [Decision]

#### Scenario: Calendar
- **WHEN** a day has listens
- **THEN** the Calendário shows the albums heard on it, one line each with the number of tracks, never a line per track

### D. Discovering and connecting

#### Scenario: Following an artist
- **WHEN** the user follows an artist
- **THEN** their announced and new albums appear in the Calendário and in "Próximos lançamentos" [Decision]
- **AND** nobody is followed without the user asking [Assumption]

#### Scenario: Descobrir
- **WHEN** "Músicas" is chosen in Descobrir
- **THEN** it suggests albums by artists similar to those the user scored well or heard most, each with its reason, and "Quero ouvir", "Já ouvi" and "Nunca sugerir" as the other media have

#### Scenario: Openings and endings
- **WHEN** an anime page is opened
- **THEN** a "Músicas" tab lists its openings and endings, with artist and episodes, and each can be kept as a track [Decision]
- **AND** the track page says which anime it comes from

#### Scenario: Soundtracks
- **WHEN** a film, series or game has a soundtrack linked
- **THEN** its page shows the album, and the album shows the title
- **WHEN** none is linked
- **THEN** the user can search for the album and link it

### Non-functional requirements

- **Requests:** at most one per second to MusicBrainz for the whole instance, whatever the number of users and processes.
- **Pages:** a stored album or track opens without asking any other service.
- **Import:** in rounds of at most 60 seconds, as the other jobs [Evidence: src/shelfaware/tasks.py:12]. About two requests per album: 1,000 albums take more than half an hour. The screen says it can be left.
- **Volume:** 200,000 listens for one user, with "Seu mês" and the Dashboard no more than 0.5 s slower than without music `[Confirm]`.
- **Languages:** every text in Portuguese and English.

## What building part A showed

Measured on 2026-12-27 with the real services.

- **MusicBrainz refuses many searches:** about five in six got "server busy" that day, while lookups answered. So an answer can take some seconds, and at a bad hour the screen may show the notice. What was opened once is kept.
- **Covers are slow:** about 3 s each, after two redirects that the browser does not keep. A drawn cover stands in meanwhile. Keeping copies of our own would be a later change `[Open]`.
- **Ten albums** of different kinds and countries were opened by hand: the track count of each was the expected one. One was only found after the second search, by its spelling.

## What building part B showed

Measured on 2026-12-27 with the real services.

- **LRCLIB** answered in under half a second. Two of seven sample songs were only found by the search: one by two artists, one with another album name.
- **Videos:** some refuse to play inside other sites; the player says so, and "Abrir no YouTube" stays below it.

## Mock

Drawn on 2026-12-27, page "Músicas" of [the mockup](https://claude.ai/artifact/RYczQUVRRa2cV6dk6J8xEw), approved on 2026-12-27: library (songs only, with the search), album, artist and track, on desktop and phone, and songs among the other titles. All names, covers and lyrics are invented. The review of an import and the numbers of parts C and D are not drawn yet.

Proposed there, to be confirmed: the colour of music is `#E8C547`, apart from the four in use also for colour-blind readers; among the other titles the square cover stands at the bottom of a card of the usual size, with a record showing above it, or else over a background of its own colour. The owner accepted the artist header without a photo and the colour of music on 2026-12-27.

## Affected modules

Paths are relative to the repository. No Yamtrack file changes.

| Module | Change | Evidence |
|---|---|---|
| `src/shelfaware/music/` (new) | Catalogue, recording, lyrics, Spotify file, recognising, numbers | Fork code stays in its own app: `docs/shelfaware/organizacao-do-codigo.md` |
| `src/shelfaware/models.py` | New tables; the migration comes after `0025_letterboxd` | Yamtrack's `Item` cannot take a new type without changing its code: `src/app/models.py:52` |
| `src/shelfaware/api/` | New endpoints under `music/`; upload; music among the user's media | `api/urls.py:6`, `NetflixFileView` in `api/sync.py:518` |
| `src/shelfaware/library.py` | Songs among the titles of all media, and the fuzzy search over title, artist and album (time with thousands of songs `[Confirm]`) | `LIBRARY_TYPES` :38 |
| `src/shelfaware/home.py`, `activity.py` | "Seu mês", releases, continue | `TIMED_TYPES` `home.py:41`, `done` `activity.py:140` |
| `src/shelfaware/agenda.py`, `stats.py` | Calendário and Dashboard | `month` `agenda.py:30`, `dashboard` `stats.py:173` |
| `src/shelfaware/discover.py` | Part D | `MEDIA` :34 |
| `src/shelfaware/covers.py` | Colours of album covers; only the function that takes an address is reused | `colors_of` :245 |
| `src/shelfaware/gallery.py` | Its video ID check is reused; `music.youtube.com` added | `YOUTUBE_ADDRESS` :39 |
| `src/shelfaware/spa.py` | None: the YouTube player is already allowed | `FRAMES` :10 |
| `src/shelfaware/tasks.py`, `src/config/settings_shelfaware.py` | Jobs of the import, covers and releases | |
| `frontend/src/router.tsx` | Routes of album, artist and track | `/titulo/$media/$source/$id` |
| `frontend/src/components/Poster.tsx` | Square cover, whole | Already done for board games |
| `frontend/src/components/media.ts`, `index.css`, `icons.tsx` | Colour and icon of music | Four media have a colour today |
| `frontend/src/components/sync/` | Spotify card, panel and review by album | `panels.ts` |
| `docs/shelfaware/direcionamento.md`, `visao.md` | Last.fm row, order of PostgreSQL, state of the idea | |

## Design

### Approach

Music has tables of its own, as direcionamento.md decided. So nothing comes for free: status, dates, tags, favourites, undo and numbers are written for it, following the shape of what exists. The public catalogue is one for the instance, as `AnimeEntry` is; what a person records points to it, as `AnimeViewing` does.

### Decisions

| Topic | Options | Chosen | Reason | Status |
|---|---|---|---|---|
| Card | A. album / B. artist / C. both, switchable / D. song | D | Changed after the first mock: the owner wants songs, and artist and album as ways to find them | [Decision] |
| Source of listens | A. Spotify's file / B. file and ListenBrainz / C. Spotify's API / D. paid Last.fm | A | Whole history, no third party, no monthly cost. A new file has to be asked for to update | [Decision] |
| Review | A. by album / B. only new or doubtful / C. first time only | A | Keeps the rule that nothing is recorded without review | [Decision] |
| Video | A. pasted link / B. search and confirm / C. automatic | A | No key and no quota | [Decision] |
| Tables | A. our own / B. music as a type in Yamtrack's `Item` | A | B means changing Yamtrack's code and migrations, forbidden in this fork | Already decided in direcionamento.md |
| Catalogue | A. MusicBrainz only / B. with Deezer behind it | A | Deezer's terms forbid keeping its data | [Assumption] |
| Listens | A. a row for each / B. a count per month | A | Needed for the Calendário, for repeated files and for undo; B cannot be undone or compared | [Assumption] |
| Database | A. stay on SQLite / B. PostgreSQL first | A | The rule was written for scrobbles arriving all day; a file arrives rarely and is written in bulk. PostgreSQL stays required before the VPS. Measured in task 11, before the real file | [Decision] |
| Import record | A. `SyncBatch` with contents of its own / B. everything new / C. the streaming tables | A | History, states and undo already work on it; the streaming titles are shaped for films and episodes | [Assumption] |

### Data

**Catalogue, shared by all users**

| Table | Holds |
|---|---|
| `MusicArtist` | MusicBrainz ID, name, kind, when it was last checked |
| `MusicAlbum` | ID of the release group, title, kind, first date (may be only a year), cover and its colours, default edition |
| `MusicCredit` | Artists of an album or track, in order, with the joining words ("feat.") |
| `MusicTrack` | ID of the recording, title, length, lyrics and their state (not asked, found, none, instrumental) |
| `MusicPosition` | Which track is at which disc and number of which edition |
| `MusicLink` | Track or album and the title it comes from (part D) |

**Of each user**

| Table | Holds |
|---|---|
| `AlbumEntry` | Status, score, note, favourite, chosen edition |
| `AlbumHearing` | Each time the album was heard by hand; the date may be empty |
| `TrackEntry` | Score, favourite, kept |
| `TrackExtra` | Own lyrics, YouTube ID. Apart, so that having them does not put the track in the library |
| `ArtistFollow` | Artist followed (part D) |
| `HeardName` | Track, artist and album as Spotify writes them, and what the user said they are |
| `Listen` | Batch, `HeardName`, end time, seconds played. One per user, name and time |

Tags reuse the user's `Tag`, with a link table for albums. Existing data does not change.

### Errors and edge cases

| Case | Behaviour |
|---|---|
| Compilation of many artists | "Vários artistas" on the card; each track with its own |
| Same recording on two albums | One track: score, heart and lyrics are the same; the listen goes to the album Spotify named |
| Track removed by a change of edition | Its score and listens stay, and it appears among the user's tracks |
| MusicBrainz joins two entries | The new ID is followed, and the user's records move to it |
| Album heard by hand on a day that also has listens of it | The hours count once |
| Listen near midnight | Goes to the day in the user's time zone |
| 503 from MusicBrainz | Waits and tries again; an import stops and is taken up later |
| Cover missing | Drawn cover, as today |

## Security and privacy

- **The Spotify file is outside data:** read in memory, only by the expected names, with limits of 20 MB sent [Evidence: nginx.conf:19] and 500 MB unpacked, one inner file at a time `[Confirm with the real file]`. It is never stored nor logged.
- **What leaves the server:** LRCLIB and MusicBrainz learn which track or album was opened, but not by whom. The User-Agent carries the address of the public repository and never a personal e-mail [Decision].
- **Lyrics** are shown as plain text, never as HTML. They belong to their authors: they are for those who log in, appear on no public page and in no export.
- **Video:** only the 11-character ID is stored, never the pasted address.
- **Scope:** records of another person answer 404.
- **Tests** use invented names and lyrics; no real history goes to the repository.

## Rollout and compatibility

- Starts after spec 0023 is in `main`, because of the shared sync files and the order of migrations.
- Only new tables, so an older image still runs on the migrated database.
- "Músicas" can be hidden per user, as the other media are. That switch lives in Yamtrack's own table, so music needs one of its own.
- Yamtrack's CSV export does not include music [Evidence: src/integrations/exports.py:52]. Until there is one of our own, the database backup is the only copy.

## Acceptance criteria

- [x] An album is found, added, scored, noted, finished with a date, undone and removed (automated, and in the browser).
- [x] A track is kept without its album (automated).
- [x] Opening a stored album or track makes no outside request (automated).
- [x] No request goes to YouTube before the video is pressed (automated).
- [ ] An invented Spotify zip with every case above is read, and no IP address or user name is in the database after it (automated).
- [ ] Nothing of an import shows anywhere before it is confirmed, and undoing leaves the copy as it was (automated).
- [ ] The owner's real file, on a scratch copy: at least 90% of the plays recognised without asking, and a manual check of 50 `[Confirm the target]`.
- [ ] The screens of the other media look the same at 360, 800 and 1440 px. *Part A: Início and Biblioteca of films, series, anime and games were identical, pixel by pixel, to those of `main`.*
- [ ] Tests, type check, build and image pass. *Part A: they do.*

## Tasks

**A. Base** (done on 2026-12-27)
1. Mock of the album, artist and track pages and of the shelf, desktop and phone. **Verify:** the owner approves it.
2. Catalogue: tables, MusicBrainz with its own limit, covers and colours. **Verify:** tests with invented answers, including 503 and joined entries; a manual check of ten albums.
3. Recording and undo. **Verify:** a test for each scenario of part A.
4. Endpoints, search and pages. **Verify:** front tests; browser at 360, 800 and 1440 px.
5. Biblioteca, Início shelves, colour, icon and the switch. **Verify:** tests; the other media unchanged in the browser.

**B. Lyrics and video** (built on 2026-12-27)

6. Lyrics. **Verify:** found, none, instrumental, own version, and service down.
7. Video beside the lyrics. **Verify:** tests of each kind of address; a video playing in the browser, and one that refuses to.

**C. Listens**

8. Reading the file. **Verify:** invented, wrong and large files; dropped fields.
9. Recognising and review by album. **Verify:** tests; the streaming tests stay as they are.
10. Recording, status suggested, undo. **Verify:** tests.
11. Numbers in "Seu mês", Calendário and Dashboard. **Verify:** 200,000 invented listens on a scratch copy, timed; this settles the database question.
12. Trial with the owner's file on a scratch copy. **Verify:** acceptance criteria.

**D. Discovering and connecting**

13. Check ListenBrainz, AnimeThemes and the IMDb links on 30 titles of the library, and revise this part. **Verify:** coverage written here, and the owner agrees.
14. Followed artists. **Verify:** tests; a real announced album in the Calendário.
15. Descobrir. **Verify:** tests; the owner uses it.
16. Openings, endings and soundtracks. **Verify:** tests; ten titles checked by hand.

Docs are updated at the end of each part.

## Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Size of the work: four parts, each touching several screens | High | High | One part at a time, used before the next |
| MusicBrainz often busy | Medium | High | Stored catalogue, identified requests, retries |
| Wrong album among editions, singles and compilations | High | Medium | Group editions; review by album; the answer is remembered |
| Large history slows SQLite | Medium | Medium | Measured before the real file; PostgreSQL is supported |
| Listens get old, as each update needs a new file | High | Low | The card shows the date of the last listen and how to ask for the file |
| LRCLIB or another free service ends | Low | Medium | What was fetched is kept; each source is in one module |
| The fields of the real file differ from the description | Medium | Low | Read by name, and checked with the real file in task 12 |

## Open questions

| # | Question | Owner | Blocks |
|---|---|---|---|
| 1 | Songs heard on Spotify from albums heard only in part: in the library on their own, now that the card is a song? So far they stay out | Project owner | Part C |

The owner answered the five of the first draft on 2026-12-27: hours of music apart, SQLite with the measurement of task 11, the public repository in the User-Agent, albums heard in part stay out of the library, and a mock before the code.
