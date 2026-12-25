# Spec 0019: Anime dates in the calendar without AniList

- **Status:** Approved by the owner on 2026-12-25 and built on `feat/anime-calendar`. Waits for the owner to see what moves (task 3) before it goes to the instance
- **Date:** 2026-12-25
- **Owner:** Project owner
- **Related:** [spec 0010](0010-calendar-dashboard.md) (Calendário), [spec 0017](0017-studios-and-anime-cast.md) (same source for the cast), [organizacao-do-codigo.md](../organizacao-do-codigo.md) (touching Yamtrack's files)

Labels: `[Evidence: path:line]` fact from the code · `[Measured]` seen in the providers' answers on 2026-12-25 · `[Decision]` confirmed by the owner · `[Assumption]` inferred, not confirmed · `[Confirm]` needs a measurement or a human check.

## Summary

The air dates of anime episodes come from AniList, whose terms forbid its use by anime trackers. They will come from TVDB, with the hour of broadcast from MyAnimeList.

## Problem and goal

- **Problem:** Yamtrack asks AniList for the schedule of every tracked anime [Evidence: src/events/calendar/anime.py:186]. AniList's [terms](https://github.com/AniList/docs/blob/master/docs/guide/terms-of-use.md) forbid "anime and manga list or tracker services", for data about titles too, with no exception for private instances.
- **Problem:** the app may ask AniList 85 times a minute [Evidence: src/app/providers/services.py:55], while AniList allows 30 today [Measured].
- **Goal:** the same calendar, with no request to AniList.
- **Success:** no anime episode the calendar shows today is lost, except where listed under "What is lost".

## What the providers bring

[Measured] with the 59 anime of the development database:

| Provider | What it gives |
|---|---|
| TVDB | Lists 719 of the 730 episodes of the 49 anime mapped to a series. The 11 missing are of "Dungeon Meshi Season 2". Date, no hour |
| MyAnimeList | Start, end and number of episodes of every title; day and hour of broadcast of what airs on Japanese television |
| TVmaze | 714 of 726 numbered episodes with date, 678 with the hour. Not used: see below |

- The spec approved took the hour from TVmaze. Building it showed that TVmaze is often a day late for what airs after midnight, so the hour comes from MyAnimeList. Against the dates stored today, which came from AniList:

| Hour from | Same moment | Under 3 h apart | About a day apart | A week or more |
|---|---|---|---|---|
| TVDB's day with MyAnimeList's hour | 645 | 5 | 4 | 26 |
| TVmaze | 447 | 140 | 67 | 22 |

- Of 22 anime airing now, 13 are in the map to TVDB; most of the other 9 are Chinese or short web series.

## Scope

| In scope | Out of scope (non-goals) |
|---|---|
| Where the dates of anime episodes come from | How the Calendário looks |
| | Importing one's own list from AniList: it runs only when the person asks, with their account |
| | Episode titles and pictures: the spec of anime episodes |
| | Dates of films, series and manga |

## Requirements

### Requirement: No request to AniList
Refreshing the calendar SHALL not contact AniList.

### Requirement: Dates by episode
An anime in the map to TVDB SHALL have one entry for each episode TVDB dates, with the numbers of MyAnimeList.

- **WHEN** a season on MyAnimeList is episodes 13 to 22 of a season on TVDB **THEN** they show as 1 to 10
- **WHEN** MyAnimeList knows the hour of broadcast **THEN** each episode has it, on the day TVDB gives, both in the time of Japan
- **WHEN** no hour is known **THEN** the entry has the date only, as other releases without an hour, unless an hour within a day of it is already stored
- **WHEN** MyAnimeList says how many episodes there are **THEN** none is numbered beyond that
- **WHEN** an episode has no date yet **THEN** it counts as not released, by the rule series already follow

### Requirement: Outside the map
An anime TVDB does not have SHALL keep what Yamtrack does today for titles AniList does not know: one entry, on the end date of MyAnimeList.

- **WHEN** dates by episode are already stored for it **THEN** they stay, instead of turning into that single entry

### Requirement: A failure loses nothing
- **WHEN** TVDB does not answer or refuses the key **THEN** the entries already stored for that anime stay as they are
- **WHEN** only MyAnimeList does not answer **THEN** the hours already stored stay, and new entries have the date only
- **WHEN** the map cannot be downloaded **THEN** no anime entry changes

This needs care: entries of a processed title that are not in the new list are deleted [Evidence: src/events/calendar/main.py:134], so a failure must not end in the single entry of "Outside the map".

## What is lost

An airing anime that is not in the map has no date for each episode, only the end date. Among the 22 airing now, 9 are so. In the owner's library, no anime loses its dates (see Verification).

## Design

| Topic | Choice | Rejected | Status |
|---|---|---|---|
| Date and numbering | TVDB: the map speaks its numbering | TVmaze: numbers long shows by year, so the map does not fit it | [Decision] |
| Hour | The broadcast hour of MyAnimeList, on TVDB's day | TVmaze: often a day late. None: the calendar would lose hours it shows today | Changed while building, from the measurement above |
| Outside the map | As today | Guessing a weekly date from the day of broadcast: wrong at every pause | [Decision] |
| Where the code lives | A module of ours, and one marked line in Yamtrack's calendar to call it | Rewriting `events/calendar/anime.py`: conflicts at each new version | [Decision] |
| Other sources | None | AnimeSchedule: its terms forbid mirroring its data into a database. Kitsu: 15 of the anime already aired have no episode dates | [Decision] |

## Affected modules

| Module | Change |
|---|---|
| `src/shelfaware/anime_calendar.py` (new) | The schedule, from the map, TVDB and MyAnimeList |
| `src/events/calendar/main.py` | The import of `process_anime_bulk`, marked `# shelfaware:`, in a commit of its own |
| `docs/shelfaware/organizacao-do-codigo.md` | The first Yamtrack source file in the table of contact points |
| `src/integrations/webhooks/anime_mappings.py`, `src/app/providers/tvdb.py` | Read only |

Yamtrack's own tests of `events/calendar/anime.py` keep passing, as the file does not change.

## Tasks

1. The schedule - **Verify:** server tests of a season in the middle of another, an hour after midnight in Japan, an episode with no date, and each failure above.
2. The line in Yamtrack's calendar - **Verify:** its tests and ours pass; a test fails if anything asks AniList during a refresh.
3. Comparison on a copy of the data - **Verify:** list every entry that disappears or changes day between the dates stored today and the new ones; the owner sees the list before it goes to the instance.

## Risks

| Risk | Mitigation |
|---|---|
| One hour serves the whole season, and a special first episode may air at another | Seen in 2 episodes of the 718 |
| Yamtrack hands the hour already turned into the time zone of the instance | Turned back with the same start date it used |
| The key to TVDB is the one Yamtrack ships | If refused, nothing stored is lost. The instance can set `TVDB_API` |
| A new season takes days to enter the map | Shows the end date meanwhile, and is asked again at each refresh |
| Yamtrack changes `events/calendar/main.py` | One line, listed in the table of contact points |

## Verification

On 2026-12-25, with a copy of the owner's data (67 anime, 718 dates stored):

- 681 keep the day, 675 of them with the same hour.
- 36 move. 26 by one or two weeks, around breaks in the broadcast or an episode counted as zero; 10 by two days or less.
- 94 are new: seasons that had only the last episode stored.
- 1 is gone: an episode 13 of a season that MyAnimeList counts as having 12.
- 4 anime not yet announced by TVDB stay as they are.

Our 16 tests of the schedule and Yamtrack's own of the calendar pass.

## Open questions

None that stop the work.
