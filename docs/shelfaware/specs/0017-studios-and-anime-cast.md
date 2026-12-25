# Spec 0017: Studio filter, and the cast of an anime

- **Status:** Approved by the owner on 2026-12-25. Both parts built on `feat/studios`, on top of `feat/anime-calendar`, whose TVDB queries the cast shares
- **Date:** 2026-12-25
- **Owner:** Project owner
- **Related:** [spec 0013](0013-library-filters.md) (the filters this one extends), [spec 0016](0016-videos-and-pictures.md) (what may be loaded from a provider), [spec 0003](0003-details.md) (title page), [spec 0015](0015-steam.md)

Labels: `[Evidence: path:line]` fact from the code · `[Measured]` seen in the providers' answers on 2026-12-25, with the titles of the development database · `[Decision]` confirmed by the owner · `[Assumption]` inferred, not confirmed · `[Confirm]` needs a measurement or a human check.

## Summary

The library can be narrowed by who made a title: studio for anime, films and series; developer and publisher for games. The page of an anime gains the tab "Elenco", with the picture of each character and who voices them.

This is the first of four steps agreed on 2026-12-25 [Decision]. The next ones have specs of their own: seasons of an anime as one card, episodes of an anime, and a page of a studio.

## Problem and goal

- **Problem:** the page of a title says who made it, but the library cannot be narrowed by it [Evidence: src/shelfaware/library.py:193; src/shelfaware/details.py:615].
- **Problem:** films and series have a cast tab, anime do not: Yamtrack asks MyAnimeList for no cast [Evidence: src/app/providers/mal.py:102].
- **Goal:** answer "what else do I have from this studio" in the library, and recognise the characters of an anime on its page.

## What the providers bring

| What | Provider | [Measured] |
|---|---|---|
| Developer and publisher | IGDB | Of 409 games, 401 have a developer and 402 a publisher; 352 developers and 343 publishers, of which 56 and 78 are in two games or more |
| Companies of a film | TMDB | 79 of 80 films have one; 32 have more than three |
| Studios of an anime | MyAnimeList | Already in what is asked today, complete |
| Characters | TVDB | 55 of 59 anime are in the map to TVDB. In their 27 series and films, 638 characters; every one but one has a voice actor in Latin letters. Two are weak: "Saga of Tanya the Evil" has no picture, "Solo Leveling" has 15 of 39 |
| Characters | MyAnimeList | All 42 anime asked have characters, 1,574 of 1,598 with a picture. No voice actor |

- Yamtrack keeps only three companies of a film or series, and joins every company of a game without saying what each did [Evidence: src/app/providers/tmdb.py:607; src/app/providers/igdb.py:432]. So both need a query of our own.
- MyAnimeList's characters are not in its API reference. They work today and could stop.
- TVDB lists the cast of the whole series, not of one season.

## Scope

| In scope | Out of scope (non-goals) |
|---|---|
| Filters: studio, developer, publisher | Titles of a studio that are not in the library: a later spec |
| Names on the title page that open the library filtered | Publishers of books, comics, manga and board games |
| "Elenco" for anime | The channel or streaming service of a series (HBO, Netflix) |
| | Filtering by actor or character, and pages of people |
| | Staff: director, composer |
| | Changing the cast of films and series |

## Requirements

### Requirement: Studio
With "Todas", "Anime", "Filme" or "Série" at the top, the user SHALL narrow the library to the titles of any of the chosen studios.

- **WHEN** "Bones" and "Wit Studio" are chosen **THEN** titles of either show
- **WHEN** two sources write a name with other capitals or accents ("Wit Studio", "WIT STUDIO") **THEN** it is offered once, and matches both
- **WHEN** a film has more than three companies **THEN** it is found by any of them

### Requirement: Developer and publisher
With "Todas" or "Jogo" at the top, the user SHALL narrow by "Desenvolvedora" and by "Publicadora", each on its own.

- **WHEN** a company developed one game and only published another **THEN** choosing it as developer shows only the first
- **WHEN** a developer and a publisher are chosen **THEN** only games with both show
- **WHEN** a company only ported or helped **THEN** the game is not found by it

### Requirement: Only what exists is offered
The choices SHALL be the companies of the user's own titles of the media at the top. A filter with no choice SHALL not show.

- **WHEN** a company is chosen and the top changes to another media **THEN** it stays visible, so it can be taken off

### Requirement: As the other filters
The three SHALL live in the address, count on the "Filtros" button, go away with "Limpar filtros", and show at most four of the chosen names.

### Requirement: From the page to the library
In the tab "Detalhes", each studio, developer and publisher SHALL open the library narrowed by it.

- **WHEN** "Bones" is pressed on the page of an anime **THEN** the library opens with anime at the top and "Bones" chosen
- **WHEN** the title is a game **THEN** developers and publishers are on lines of their own

### Requirement: Filling what is missing
Companies SHALL be fetched in the background for titles already in the library.

- **WHEN** a provider fails **THEN** nothing stored is lost, and it is asked again later
- **WHEN** a provider knows no company **THEN** the title is left out while one is chosen, and is not asked again for ever

### Requirement: The cast of an anime
The page of an anime SHALL have the tab "Elenco" when a provider knows its characters: picture, name, and voice actor when known. At most 30, the main ones first.

- **WHEN** TVDB has the title and pictures for at least half of its characters **THEN** its cast shows, with voice actors
- **WHEN** it does not, or does not answer **THEN** the characters of MyAnimeList show, with no voice actor
- **WHEN** MyAnimeList has none either **THEN** the few of TVDB show
- **WHEN** neither has any **THEN** there is no tab, and the rest of the page works
- **WHEN** TVDB writes "カンナ / Kanna" **THEN** "Kanna" shows; "Chihiro / Sen", two names, shows whole
- **WHEN** a character has no picture **THEN** the drawing of a person shows, as in films

### Requirement: Only known pictures
Pictures of characters SHALL come only from the known addresses of TVDB and MyAnimeList, in the formats of spec 0016.

- **WHEN** an answer carries a picture from anywhere else **THEN** the character shows without it

### Requirement: Credit to TVDB
When the cast comes from TVDB, the tab SHALL show a direct link to it, as its terms ask.

## Design

| Topic | Choice | Rejected | Status |
|---|---|---|---|
| Where companies are kept | Three lists in `ItemInfo`, filled by the same job, as platforms are | Tables of companies with ids: only the page of a studio needs them, and that spec can add them | [Assumption] |
| How they are asked | Queries of our own in a new module, through Yamtrack's request function | Changing Yamtrack's providers: conflicts at each new version | [Assumption] |
| Asking again for what is stored | The migration marks every row as not detailed; the values already there stay in use meanwhile | A new flag for each new column | [Assumption] |
| Same name, other spelling | Compared without capitals and accents, as tags | Joining by hand "Rockstar Games" and "Rockstar North": they are different companies | [Assumption] |
| Source of the cast | TVDB, then MyAnimeList | Only MyAnimeList: no voice actors. AniList: its terms forbid it to trackers | [Decision] |
| Finding the title in TVDB | The AniBridge map the project already downloads | Searching by name | [Assumption] |
| Keeping the cast | In the cache, as the gallery | In the database: nothing filters by it | [Assumption] |

### Data and interfaces

- Migration: `ItemInfo.studios`, `ItemInfo.developers`, `ItemInfo.publishers`; every row back to `detailed=False`.
- `GET library/` takes `studio`, `developer`, `publisher`, each repeatable.
- `GET library/facets/` also answers `studios`, `developers`, `publishers`.
- The answer about a title gains `developers`, `publishers` and `cast_source`. In `cast`, `name` may be empty (no voice actor known); for an anime, `image` is the character's.

## Affected modules

| Module | Change |
|---|---|
| `src/shelfaware/companies.py`, `src/shelfaware/cast.py`, `src/shelfaware/tvdb_data.py` (new) | The queries to IGDB, TMDB, TVDB and MyAnimeList |
| `src/shelfaware/{models,info,library,details}.py`, `api/{serializers,views}.py` | Columns, job, filters, answers |
| `src/integrations/webhooks/anime_mappings.py` | Read only: `fetch_mapping_data` |
| `src/app/providers/tvdb.py` | Read only: `get_access_token` |
| `frontend/src/routes/library-search.ts`, `components/FilterPanel.tsx`, `app/library.ts` | The three filters |
| `frontend/src/components/title/{Cast,Details,TitleTabs}.tsx`, `i18n` | Cast of an anime, names that open the library |

## Rollout

The migration adds columns and marks rows to be asked again; nothing is erased. After updating, `manage.py fetch_info` fills everything at once; without it the background job does, a minute at a time. Genre, year and platform keep working meanwhile. Going back to the previous image leaves the new columns unused.

## Tasks

**Part A, filters**

1. Columns, queries and job - **Verify:** server tests with a failing provider, an empty one, a film with five companies and a game whose company only ported it.
2. Filters and facets - **Verify:** server tests of each, alone, together, and with two spellings of a name.
3. Panel and links from the page - **Verify:** front tests; browser at 360 and 1440 px on a copy of the data, with the time the list of studios takes to open.

**Part B, cast**

4. Cast of an anime - **Verify:** server tests of TVDB, of the fallback, of neither, of a picture from elsewhere and of a name in two alphabets.
5. The tab - **Verify:** front tests; browser on a series, a film, "Saga of Tanya the Evil" (fallback) and an anime outside the map.

## Risks

| Risk | Mitigation |
|---|---|
| Films bring many companies, and the list gets long | It has a search field already, and 924 names open in 0.12 s |
| Refetching about 1,200 titles | In the background, at the providers' own rate limits |
| The cast of a whole series tells of characters of later seasons | Main ones first, at most 30. If it bothers in use, MyAnimeList's cast is by season |
| MyAnimeList stops answering characters | Only the fallback is lost |
| The key to TVDB is the one Yamtrack ships | If refused, the fallback shows. The instance can set `TVDB_API` |

## Verification

On 2026-12-25, with a copy of the owner's data (1,181 titles):

- Filled by `fetch_info`: 680 of 687 films, 10 of 10 series and 66 of 67 anime have a studio; 406 of 414 games a developer and 407 a publisher.
- Films make the list of studios long: 924 names, against 354 developers and 345 publishers. Each opens in under 0.2 s, at 360 and 1440 px, with the search field at the top.
- All 67 anime have a cast: 57 from TVDB, 10 from MyAnimeList. 16 of 1,314 characters have no picture.
- Choosing something no title has used to show the whole library, since spec 0013. It shows none now.

## Open questions

None that stop the work. Names on screen ("Estúdio", "Desenvolvedora", "Publicadora") are a proposal.
