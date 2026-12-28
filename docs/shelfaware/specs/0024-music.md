# Spec 0024: Music

- **Status:** Parts A, B and B2 in `main` and on the instance since 2026-12-27. B2, asked for by the owner after using the first two, made the song, not the album, hold the record. All three validated by the owner on 2026-12-28. Next: part C
- **Date:** 2026-12-27
- **Owner:** Project owner
- **Related:** [direcionamento.md](../direcionamento.md) (music as a domain of our own), [spec 0005](0005-streaming-intake.md) (preview, review, undo), [spec 0010](0010-calendar-dashboard.md), [spec 0011](0011-discover.md), [spec 0014](0014-queue-backlog-owned.md) (statuses), [spec 0016](0016-videos-and-pictures.md) (YouTube), [spec 0018](0018-sync-screen.md), [spec 0023](0023-letterboxd.md) (in progress, touches the same sync files)

Labels: `[Evidence: path:line]` fact from the code · `[Decision]` confirmed by the owner · `[Assumption]` inferred, not confirmed · `[Open]` waiting for the owner · `[Confirm]` needs a measurement or a human check.

## Summary

Music enters Shelfaware: songs on the shelf, found by title, artist or album, each with status, dates, score, favourite, and lyrics that follow the YouTube video; albums and artists are pages that lead to their songs. The listening history comes from the file Spotify gives, is reviewed by album, and feeds "Seu mês", the Calendário and the Dashboard. Delivered in parts, each used before the next.

## Problem and goal

- **Problem:** music is among the owner's priority media and is the only one with no place here [Evidence: docs/shelfaware/visao.md, "Ideias de evolução"]. The menu left it out until it existed [Evidence: docs/shelfaware/specs/0001-front-base.md:129].
- **Goal:** log, rate and look back on music as with films and series.
- **Success:** the owner marks a song as heard with one click, from its card or from the album's list, and follows the lyrics while the video plays; their Spotify history is in after one review, with the hours of the year on the Dashboard.

## Scope

| In scope | Out of scope (non-goals) |
|---|---|
| Album, artist and track pages; search | Playing music from Spotify or from own files |
| Status, dates, score, note and tags of a **song**; favourite of an album [Decision] | Listens of own files (Jellyfin, Plex, players) [Decision] |
| Play count of a song; score of an album as the average of its songs [Decision] | Continuous sync: Spotify's API, Last.fm, ListenBrainz accounts [Decision] |
| Lyrics, fetched and kept, following the video line by line when they have times; YouTube video by pasted link [Decision] | Searching YouTube; choosing a video by itself [Decision] |
| Import of Spotify's history file, reviewed by album [Decision] | Word by word lyrics, and writing the times of a lyric here [Assumption] |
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
| Season | Album: a page that is a shortcut to its songs, with a favourite of its own and nothing else to fill in [Decision] |
| Episode | **Song: the card on the shelf, and what holds status, dates, score, note and tags** [Decision] |

Three differences from episodes: an album may have several artists, the same recording may be on several albums, and hearing again is the rule. So there is no "next track"; an album only says how many of its songs were heard.

**One album, many editions.** Standard, deluxe and remastered are one album; the user may choose which edition gives the track list, one being offered for each number of tracks, as most others are pressings of the same list [Assumption]. Singles, EPs, live albums, compilations and soundtracks count too, with their kind shown [Assumption].

## Requirements

### A. Catalogue and library

#### Scenario: Searching
- **WHEN** the user searches with "Músicas" chosen
- **THEN** tracks, albums and artists come in separate groups, in this order, each with cover, artist and year [Decision]
- **AND** what is already in the library is marked
- **WHEN** nothing matches the words as typed
- **THEN** it asks once more for words that differ by a letter, as catalogue and people spell some titles differently [Assumption]

#### Scenario: A song heard
- **WHEN** the user presses the heard button of a song, on its card, its page or the album's list
- **THEN** it becomes "Ouvida" with today's date, in one click, and a notice offers "Desfazer" and "Mudar data", which has "Sem data" too [Decision]
- **WHEN** the song was heard before
- **THEN** the same button says "Ouvi de novo" and adds a date: a press always records a hearing and never removes one [Assumption]
- **AND** the number of times is shown beside it, and the dates are listed on the song's page and in its panel, each of which can be changed or removed

#### Scenario: Status of a song
- **WHEN** the user picks a status
- **THEN** there are two, "Quero ouvir" and "Ouvida" [Decision]
- **AND** scoring or hearting a song that is not in the library, or scoring one in "Quero ouvir", makes it "Ouvida" with no date [Assumption]
- **AND** a song whose last date is removed stays "Ouvida" [Assumption]
- **AND** taking a song out of the library removes its record, and can be undone

#### Scenario: Album page
- **WHEN** an album is opened
- **THEN** it shows cover, artists, year, kind, length, how many of its songs were heard, their average, its heart, and the songs by disc
- **AND** each song has its heard button, score and heart right there, and its name opens its page
- **AND** there is no status, date, score, note or tag of the album [Decision]
- **AND** changing the edition changes only the list shown

#### Scenario: Score of an album
- **WHEN** songs of the album shown have scores
- **THEN** its score is their plain average, with how many of them were scored, and it cannot be typed [Decision]
- **WHEN** none has
- **THEN** there is no score, rather than a zero

#### Scenario: The whole album at once
- **WHEN** the user presses "Ouvi o álbum"
- **THEN** the date is asked once, with today filled in and "Sem data" available, and it goes to every song of the list [Decision]
- **AND** if some were heard already, the user chooses between all songs and only those missing [Assumption]
- **AND** "Quero ouvir todas" puts in the library the songs that are not there and changes no other [Assumption]
- **AND** one "Desfazer" takes back the whole action

#### Scenario: Artist page
- **WHEN** an artist is opened
- **THEN** their albums come grouped by kind, newest first, each with how many songs were heard and their average
- **AND** the header is made of their album covers: the catalogue has no artist photos [Assumption]

#### Scenario: The shelf
- **WHEN** "Músicas" is chosen in the Biblioteca
- **THEN** every card is a song, with the cover of its album; there are no cards of albums or artists [Decision]
- **AND** each card opens the song, and its artist and album names open their pages
- **AND** each card has the bar of the other cards over its cover: heard, score, heart and "⋯" [Decision]
- **AND** the panel of "⋯" is all about the song: status, "Ouvi de novo", dates, score, heart, note and tags [Decision]
- **WHEN** all media are chosen
- **THEN** music appears as songs too, among the other titles [Decision]
- **AND** only favourite and scored songs are among them, so that albums and imports do not bury films and series [Assumption]
- **AND** square covers are shown whole and no other card changes size

#### Scenario: What is in the library
- **WHEN** a song has a status
- **THEN** it is in the library, whatever happens to the other songs of its album
- **AND** the heart of an album puts no song in the library [Assumption]

#### Scenario: Searching the library
- **WHEN** the user types in the music library
- **THEN** songs match by title, artist or album, without regard to accents or case and allowing small typing mistakes [Decision]
- **AND** an artist's name brings all their songs in the library, and an album's name all its songs [Decision]
- **AND** with several words, each has to match one of the three, not all the same one [Assumption]
- **AND** title matches come first, then by album and track order, and what matched is highlighted [Assumption]

#### Scenario: Filters
- **WHEN** the user filters the music library
- **THEN** there are "Favoritas", "Com nota", "Quero ouvir" and "Ouvidas" [Assumption]

#### Scenario: Undo and removal
- **WHEN** a song is added, changed or removed, alone or with its album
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
- **THEN** it plays inside the page and stops when they leave
- **AND** the page is vertical at every width: video above, lyrics below in a box that scrolls by itself [Decision]
- **AND** the video and the current line are visible together in a window 800 px high, and on a phone [Assumption]
- **AND** YouTube is asked for nothing before that press, as in spec 0016
- **AND** "Abrir no YouTube" is always there, for videos that refuse to play elsewhere

#### Scenario: Lyrics that follow the video
- **WHEN** the lyrics have times and the video plays
- **THEN** the current line stands out and the box keeps it in the middle, while the page itself does not move [Decision]
- **WHEN** the user scrolls the lyrics
- **THEN** they stop following, and "Voltar à linha atual" takes them back [Assumption]
- **WHEN** the user presses a line
- **THEN** the video goes to that moment [Assumption]
- **WHEN** the video starts earlier or later than the recording the times were made for
- **THEN** the user moves the lyrics half a second at a time, and that is kept for their video [Assumption]
- **WHEN** the lyrics have no times, there is no video, or the player tells no time
- **THEN** the lyrics are plain text in the same box, with no notice of failure
- **AND** for who asked for less motion, the line changes without a glide

#### Scenario: Times in lyrics of one's own
- **WHEN** the user pastes lyrics with `[mm:ss.xx]` marks
- **THEN** they follow the video too; without marks they are plain text, and the original's times are not used for them [Assumption]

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

#### Scenario: Which songs enter the library
- **WHEN** an import is reviewed
- **THEN** songs heard at least a number of times become "Ouvida" in the library; the review proposes 3, and the user may change it before confirming [Decision]
- **AND** the review says how many songs each number would bring
- **AND** plays of the others are recorded too and count in the numbers, without a card in the library [Decision]
- **AND** score, heart, note, tags and hand-written dates of a song already there never change, and one in "Quero ouvir" that reaches the number becomes "Ouvida" [Assumption]

#### Scenario: Not recognised
- **WHEN** no album fits, or several do
- **THEN** the listen waits under "Não reconhecidas", where the user searches, chooses or ignores; the answer holds for every listen of that name

#### Scenario: Sending a newer file
- **WHEN** a later file repeats plays already sent
- **THEN** only the new ones are offered

#### Scenario: Undo
- **WHEN** the import is undone
- **THEN** its listens leave, and the songs it added too, except what the user edited since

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

## What was checked for part B2

On 2026-12-27, before writing it.

- **Times are common:** 11 of 12 sample songs have timed lyrics in LRCLIB. Today they are thrown away when plain ones exist [Evidence: src/shelfaware/music/lrclib.py:106].
- **The player tells its time without any script of YouTube's:** the frame already in use, asked by `postMessage`, reports the current second about four times per second and obeys a jump to another. The page's rules for outside content need no change [Evidence: src/shelfaware/spa.py:10].
- **That conversation is not documented by YouTube.** Its official way is a script of theirs running in our page, which would open the page to code from outside. If the undocumented one stops, the lyrics go back to plain scrolling.
- **What exists to be converted:** the instance has no music recorded yet. The development copy has 6 albums and 21 songs.

## What building part B2 showed

Measured on 2026-12-27.

- **Conversion of the development copy:** 21 songs became 53, 46 of them from the 6 albums and 7 that were there on their own. The 6 album dates became 46 song dates, 11 tags came along, and the 19 scores, 9 song hearts and 2 album hearts stayed as they were. Nothing else in the database changed.
- **With a real video**, each line stood out between 3 and 259 ms after its moment, pressing a line moved the video there, and the page did not move while the lyrics scrolled.
- **Some videos refuse to play here** and say so in the same conversation. The lyrics then stay plain text, and the page says why and offers to change the video. All five videos linked on the instance were refused (error 150, on both YouTube domains): an artist's official channel and its automatic "Topic" one. Firefox also holds autoplay by default, so a second press inside the player may be needed.
- **A double click recorded two hearings:** our own server answers between the two presses, so waiting for the answer was not enough. A second press within 0.8 s is ignored.
- **Searching an album by its whole name highlighted titles that only had its "a" or "de"** and never the album. A field that matched only part of what another matched is no longer said to match, and artist and album now show the highlight.
- **The score stays beside the video on a wide screen too**, above the dates, instead of in the header as drawn, so that it is in the same place as on the phone.

## Mock

Drawn on 2026-12-27, page "Músicas" of [the mockup](https://claude.ai/artifact/RYczQUVRRa2cV6dk6J8xEw), approved on 2026-12-27: library (songs only, with the search), album, artist and track, on desktop and phone, and songs among the other titles. All names, covers and lyrics are invented. The review of an import and the numbers of parts C and D are not drawn yet.

Redrawn on 2026-12-27 for part B2, and approved the same day: the album as a list to mark, the song with status, dates and lyrics that follow the video, the panel of a song, and the library.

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
| What holds the record | A. the album, as in part A / B. the song / C. both | B | The owner thinks of songs. C would need rules for when the two disagree | [Decision] |
| Statuses of a song | A. two / B. the six of the other media | A | A song takes minutes: nobody pauses or drops one | [Decision] |
| Score of an album | A. average of its songs / B. typed / C. weighted by length | A | One source, nothing to keep in step. C is hard to explain | [Decision] |
| Time of the video | A. `postMessage` to the frame / B. YouTube's script | A | B runs outside code in our page and needs looser rules | [Assumption] |
| Old album data | A. convert to the songs / B. drop | A | Costs one migration step, and the copies in use keep their dates | [Assumption] |
| Import record | A. `SyncBatch` with contents of its own / B. everything new / C. the streaming tables | A | History, states and undo already work on it; the streaming titles are shaped for films and episodes | [Assumption] |

### Data

**Catalogue, shared by all users**

| Table | Holds |
|---|---|
| `MusicArtist` | MusicBrainz ID, name, kind, when it was last checked |
| `MusicAlbum` | ID of the release group, title, kind, first date (may be only a year), cover and its colours, default edition |
| `MusicCredit` | Artists of an album or track, in order, with the joining words ("feat.") |
| `MusicTrack` | ID of the recording, title, length, lyrics, the same with times when they exist, and their state (not asked, found, none, instrumental) |
| `MusicPosition` | Which track is at which disc and number of which edition |
| `MusicLink` | Track or album and the title it comes from (part D) |

**Of each user**

| Table | Holds |
|---|---|
| `TrackEntry` | Status, score, note, favourite. Having one is being in the library |
| `TrackHearing` | Each time the song was heard, by hand; the date may be empty |
| `TrackTag` | Tags of the song |
| `AlbumEntry` | Favourite and chosen edition, no more |
| `TrackExtra` | Own lyrics, YouTube ID, how far to move the lyrics. Apart, so that having them does not put the song in the library |
| `ArtistFollow` | Artist followed (part D) |
| `HeardName` | Track, artist and album as Spotify writes them, and what the user said they are |
| `Listen` | Batch, `HeardName`, end time, seconds played. One per user, name and time |

Tags reuse the user's `Tag`.

**Migration of part B2** (`0028` adds, `0029` converts, `0030` drops; it cannot be undone). Each album date becomes a date on every song of the chosen edition; an album in "Ouvido" makes its songs "Ouvida", any other status makes them "Quero ouvir"; album tags go to its songs; the album's note goes to its first song, so that it is not lost or repeated; a song kept or scored on its own becomes "Ouvida" if it has a score or heart, else "Quero ouvir". The typed score of an album is dropped, as it is now an average. Then `AlbumHearing`, `AlbumTag` and the emptied columns go. Lyrics already found are asked for once more, to get their times. [Assumption]

### Errors and edge cases

| Case | Behaviour |
|---|---|
| Compilation of many artists | "Vários artistas" on the card; each track with its own |
| Same recording on two albums | One song: status, dates, score, heart and lyrics are the same, and it counts on both albums; the listen goes to the album Spotify named |
| Track removed by a change of edition | Its score and listens stay, and it appears among the user's tracks |
| MusicBrainz joins two entries | The new ID is followed, and the user's records move to it |
| Song marked by hand on a day that also has listens of it | The hours count once |
| Another version in the video (live, clip with an intro) | The lyrics can be moved in time; if they never fit, the user scrolls them by hand |
| Album with songs already heard, marked whole | Those get one more date only if the user picks "todas" |
| Two quick presses on the heard button | One hearing: the button waits for the answer |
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
- Parts A and B only added tables. **Part B2 removes some: an older image does not run on the migrated database**, so going back needs the backup taken before the update.
- "Músicas" can be hidden per user, as the other media are. That switch lives in Yamtrack's own table, so music needs one of its own.
- Yamtrack's CSV export does not include music [Evidence: src/integrations/exports.py:52]. Until there is one of our own, the database backup is the only copy.

## Acceptance criteria

- [x] An album is found, added, scored, noted, finished with a date, undone and removed (automated, and in the browser). *Part A; the record moves to the song in B2.*
- [x] A track is kept without its album (automated).
- [x] Opening a stored album or track makes no outside request (automated).
- [x] No request goes to YouTube before the video is pressed (automated).
- [x] A song is marked as heard in one click from the card, the page and the album's list, heard again, moved to another day, undone and removed (automated, and in the browser).
- [x] The score of an album is the average of its songs, and there is nowhere to type it (automated).
- [x] A whole album is marked with one date and undone with one press (automated).
- [x] The migration keeps every date, tag, note, heart and song score of the development copy, counted before and after (on a scratch copy).
- [x] With a real video, the highlighted line is within half a second of the player's time, pressing a line moves the video, and nothing goes to YouTube before the first press (browser).
- [x] With the player silent, the lyrics can still be read and scrolled (automated).
- [ ] An invented Spotify zip with every case above is read, and no IP address or user name is in the database after it (automated).
- [ ] Nothing of an import shows anywhere before it is confirmed, and undoing leaves the copy as it was (automated).
- [ ] The owner's real file, on a scratch copy: at least 90% of the plays recognised without asking, and a manual check of 50 `[Confirm the target]`.
- [ ] The screens of the other media look the same at 360, 800 and 1440 px. *Part A: Início and Biblioteca of films, series, anime and games were identical, pixel by pixel, to those of `main`. Part B2: the same, but for the glint that moves over favourite covers.*
- [ ] Tests, type check, build and image pass. *Parts A and B2: they do.*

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

**B2. The song holds the record** (approved and built on 2026-12-27)

- B2.1. Mock of album, song, panel and library, desktop and phone. **Verify:** the owner approves it.
- B2.2. Tables and migration. **Verify:** a test for each rule of the conversion; the development copy migrated on a scratch database, with counts before and after.
- B2.3. Recording and undo by song and by album; endpoints. **Verify:** a test for each scenario of part A that changed.
- B2.4. Card, panel, song page, album list, artist page and filters. **Verify:** front tests; browser at 360, 800 and 1440 px; the other media unchanged.
- B2.5. Lyrics with times, kept and served. **Verify:** tests with and without times, own lyrics with marks, and broken marks.
- B2.6. Lyrics that follow the video. **Verify:** front tests with an invented player; one real video in the browser, with a jump, a scroll by hand and the adjustment.

**C. Listens**

8. Reading the file. **Verify:** invented, wrong and large files; dropped fields.
9. Recognising and review by album. **Verify:** tests; the streaming tests stay as they are.
10. Recording, songs that enter the library, undo. **Verify:** tests.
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
| YouTube changes the undocumented conversation with its player | Medium | Low | One module talks to it; without answer the lyrics are plain, and the video goes on |
| Times made for another recording do not fit the video | High | Low | Adjustment kept per video; pressing a line shows at once if they fit |
| Marking song by song is tiring for who thinks in albums | Medium | Medium | "Ouvi o álbum" and "Quero ouvir todas" on the album page |
| Large history slows SQLite | Medium | Medium | Measured before the real file; PostgreSQL is supported |
| Listens get old, as each update needs a new file | High | Low | The card shows the date of the last listen and how to ask for the file |
| LRCLIB or another free service ends | Low | Medium | What was fetched is kept; each source is in one module |
| The fields of the real file differ from the description | Medium | Low | Read by name, and checked with the real file in task 12 |

## Open questions

None. The owner answered on 2026-12-27 the one that was left: songs enter the library from a number of plays, and all plays count in the numbers.

The owner answered the five of the first draft on 2026-12-27: hours of music apart, SQLite with the measurement of task 11, the public repository in the User-Agent, albums heard in part stay out of the library (replaced the same day by the number of plays of each song), and a mock before the code.
