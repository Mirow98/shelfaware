# Spec 0013: Genre, year and platform filters in the library

- **Status:** Approved by the owner on 2026-12-25 to be built, and built the same day on `feat/filters`. Not on the instance yet
- **Date:** 2026-12-25
- **Owner:** Project owner
- **Related:** [spec 0002](0002-library.md) (the library and its filters), [spec 0010](0010-calendar-dashboard.md) (stored genres), [spec 0012](0012-usability.md) ("played here")

Labels: `[Evidence: path:line]` fact from the code · `[Decision]` confirmed by the owner · `[Assumption]` inferred, not confirmed.

The owner approved building it before reading a spec, so every choice of behaviour below is `[Assumption]` until used.

## Summary

The panel "Filtros" of the library gains genre, release year and, for games, platform.

## Problem and goal

- **Problem:** with hundreds of titles, the library narrows only by name, status, score, favourite and own tags [Evidence: src/shelfaware/library.py:187].
- **Goal:** answer "an RPG from the 2000s I have on Switch" from the library.

## Scope

| In scope | Out of scope (non-goals) |
|---|---|
| Genre, release year, platform of games, platform played on | Sorting or grouping by year or genre |
| Keeping year and platforms, as genres already are | Filters in Início, Descobrir or the Dashboard |
| | Filling by hand what the provider does not know |

## Requirements

### Requirement: Genre
The user SHALL narrow the library to the titles of any of the chosen genres.

- **WHEN** "Ação" and "RPG" are chosen **THEN** titles with either show
- **WHEN** two sources name a genre differently and both translate to the same word **THEN** it is offered once, and matches both
- **WHEN** a title has no genre stored **THEN** it is left out while a genre is chosen

### Requirement: Release year
The user SHALL narrow by a first year, a last year, or both.

- **WHEN** "De" is 2000 and "Até" is 2009 **THEN** titles released in those ten years show, ends included
- **WHEN** only one is filled **THEN** the other end is open
- **WHEN** a title has no year stored **THEN** it is left out while a year is filled

A series counts by the year of its first episode.

### Requirement: Platform
With "Jogo" or "Todas" at the top, the user SHALL narrow by "Plataforma" (where the game exists) and by "Joguei em" (what was marked on the title page).

- **WHEN** two platforms are chosen **THEN** games on either show
- **WHEN** nothing was marked as played anywhere **THEN** "Joguei em" is not offered
- **WHEN** a platform is chosen and the top is changed to another media **THEN** it stays visible, so it can be taken off

### Requirement: Only what exists is offered
The choices SHALL be the genres and platforms of the user's own titles of the media at the top.

### Requirement: Many choices take one line or two
Genre and year SHALL be on lines of their own, and the panel SHALL show at most four of the chosen tags, genres or platforms [Decision, 2026-12-25, after use].

- **WHEN** ten genres are chosen **THEN** four show, followed by "e mais 6"
- **WHEN** "e mais 6" is pressed **THEN** a dialog shows the other six, and pressing one takes it out

### Requirement: Kept with the other filters
The new filters SHALL live in the address, count on the "Filtros" button and go away with "Limpar filtros", as the others.

### Requirement: Filling what is missing
Year and platforms SHALL be fetched in the background for titles already in the library, and genres already stored SHALL not be lost if the provider then fails or knows nothing.

## Design

| Topic | Choice | Rejected | Status |
|---|---|---|---|
| Where year and platforms are kept | Two columns in `ItemInfo`, filled by the same job | Asking the provider while filtering: too slow | [Assumption] |
| Knowing what was not asked yet | A column `detailed`, false in the rows of today | Treating an empty year as not asked: it would ask again for ever | [Assumption] |
| Where filtering happens | In `library.py`, with the other filters | A query per filter in the database: genres and platforms are lists | [Assumption] |
| Several genres | Any of them | All of them, as with tags: names differ between sources, so "all" would empty the list across media | [Assumption] |
| Year | From and to | A list of years: ten picks for a decade | [Assumption] |

### Data and interfaces

- Migration `shelfaware.0014`: `ItemInfo.year`, `ItemInfo.platforms`, `ItemInfo.detailed`.
- `GET library/` takes `genre`, `year_from`, `year_to`, `platform`, `played_on`.
- `GET library/facets/?media=` answers the genres, platforms, platforms played on, and first and last year of the user's titles. The two year fields show these as a starting point, and only a whole year between 1500 and 2100 filters.

## Affected modules

`src/shelfaware/{models,info,library}.py`, `api/{serializers,views,urls}.py`; `frontend/src/{routes/library-search.ts,routes/library.tsx,components/FilterPanel.tsx,components/YearRange.tsx,components/ui/NumberInput.tsx,app/library.ts,app/changes.ts,i18n}`.

## Rollout

The migration only adds columns. After updating, `manage.py fetch_info` fills everything at once; without it the background job does, a minute at a time. Until then, year and platform leave out what is not filled yet.

## Tasks

1. Columns and job - **Verify:** server tests, with a failing and an empty provider. **Done.**
2. Filters and facets - **Verify:** server tests of each filter, alone and together. **Done.**
3. Panel - **Verify:** front tests; browser at 360 and 1440 px on a copy of the data. **Done.**

## Verification

[Measured] on 2026-12-25:

| Check | Result |
|---|---|
| Server tests (`shelfaware`) | 598 passed |
| Front tests, types, build | 294 passed; no type errors; build done |
| Filling a copy of the data (1,178 titles, real providers) | A few minutes. Year on all but one, genre on all but one, platforms on all 413 games |
| Browser, 1440 and 360 px | 82 genres, none twice; RPG: 104; RPG from 2000 to 2009: 6; Nintendo Switch: 176. Filters kept after reloading; no sideways scroll; no console error |

## Risks

| Risk | Mitigation |
|---|---|
| Refetching about 1,200 titles takes several minutes | In the background, at the providers' own rate limits |
| A provider writes dates in an unexpected way | Only a four-digit year is read; otherwise no year |
