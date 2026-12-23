# Spec 0010: Calendário and Dashboard (slice 5)

- **Status:** Approved by the owner on 2026-12-23; part A implemented and used; part B implemented, waiting for the owner's use
- **Date:** 2026-12-23
- **Owner:** Project owner
- **Related:** [spec 0003](0003-details.md), [spec 0004](0004-home.md), [direcionamento.md](../direcionamento.md), [visao.md](../visao.md). Screens: `Calendario`, `Dashboard`, `Celular-Calendario` and `Celular-Dashboard` in the design mock, approved on 2026-12-23. They are newer than the frozen copy in [mock/](../mock/README.md). Numbers 0005-0009 belong to the streaming specs, on another branch.

Labels: `[Evidence: path:line]` fact from the code · `[Decision]` confirmed by the owner · `[Assumption]` inferred, not confirmed · `[Open]` waiting for the owner · `[Confirm]` needs a measurement or a human check.

## Summary

Two new screens replace the placeholders of the menu. **Calendário** shows, on one month, what comes out and what was watched, played and read, and absorbs the Diário. **Dashboard** looks back: the year in review, habit, genres, ratings and the state of the library.

## Problem and goal

- **Problem:** both menu entries open a placeholder that links to Yamtrack [Evidence: frontend/src/router.tsx, `ALL_SECTIONS`]. Yamtrack keeps releases, history and statistics on three separate screens [Evidence: src/events/views.py:23, src/app/views.py:950, src/app/views.py:1000], and the release calendar says nothing about what was consumed.
- **Goal:** one place answers "what is coming and what did I do?", and another "how was my year?".
- **Success:** the acceptance criteria pass, and the owner uses both screens with their data and says what to change before slice 6.

## Scope

| In scope | Out of scope (non-goals) |
|---|---|
| Calendário: month view and diary view, releases and consumption [Decision] | Week or day views |
| Marking a released episode from the calendar | Editing or deleting past records there (the title page does it) |
| Dashboard: year in review, habit, genres per media, ratings, library status [Decision] | Custom date ranges [Decision: not drawn] |
| Time to clear what is planned | Goals, sharing a retrospective, exporting an image |
| Storing genres, fetched in the background | Genre, year and platform filters in Biblioteca: own spec |
| Desktop and phone, pt-BR and English | Removing Yamtrack's screens |

## Users and scenarios

1. **What is coming:** opens Calendário, sees the episode of today and marks it as seen.
2. **What did I do:** goes back a month and finds the day a game was finished.
3. **The year:** in December opens the Dashboard and reads how many hours, what was best and which genres won.
4. **The backlog:** checks how much is planned and how long it would take.

## What was measured

Read from the development database (a copy of the owner's instance), 2026-12-23, read-only.

| Fact | Consequence |
|---|---|
| 247 games have progress, about 3,640 h in all; only 1 has a start date and 6 an end date (imports) | A year cannot hold them; "Tudo" does |
| 686 movie entries, 669 dated; one day holds 274 of them, another 74 | A day must stay readable with hundreds of titles |
| 160 planned games were created on the same day | "Added to the list" lines are grouped |
| Planned: 17 movies, 15 anime, 160 games, no series | The backlog needs about 200 new duration requests |

## Requirements

"Counts on a day" means what spec 0004 defined for "Seu mês": dated viewings, and progress added here, not what an import brought [Evidence: src/shelfaware/activity.py:101].

### Requirement: Calendar month

The system SHALL show a month as a grid of days, starting the week as the user's preference says, with arrows to any month, "Hoje", and the media chosen at the top applied.

#### Scenario: A day with things
- **WHEN** a day has consumption or releases
- **THEN** its cell shows their covers, with hours on a game and the count on several episodes
- **AND** with more than 3 titles it shows 2 and "+N"

#### Scenario: Releases told apart from consumption
- **WHEN** a release is not seen yet
- **THEN** its cover is dimmed with a dashed outline, and the legend and the cell's accessible name say "lançamento"

#### Scenario: What to show
- **WHEN** the user picks "Tudo"
- **THEN** days show consumption and the releases not seen yet
- **WHEN** they pick "Lançamentos"
- **THEN** days show every release, seen or not, and nothing else
- **WHEN** they pick "O que vi"
- **THEN** days show only consumption

#### Scenario: Nothing moves
- **WHEN** the month or a filter changes
- **THEN** the grid keeps 6 rows and its height

### Requirement: Which releases

The system SHALL list releases of the titles Yamtrack's calendar follows, so paused and dropped ones are left out [Evidence: src/events/models.py:87]. A release is **seen** when: a series has that episode recorded; an anime, manga, comic, book or board game has progress of at least that number, or is completed; a movie is completed; a game is completed, in progress or has time played [Assumption].

#### Scenario: Seen later
- **WHEN** an episode is watched two days after it came out
- **THEN** "Tudo" shows it on the day watched, not on the release day

#### Scenario: No exact time
- **WHEN** the release has no time of day
- **THEN** none is shown

### Requirement: The chosen day

The system SHALL show, beside the grid (below it on a phone), the chosen day's releases and consumption, and "A seguir": the next release of up to 4 followed titles. Today is chosen when the current month opens.

#### Scenario: Choosing a day
- **WHEN** a day is pressed
- **THEN** the panel shows each title with cover, what (episodes, hours, chapters), duration when known, and the score when it was finished that day
- **AND** pressing a title opens its page

#### Scenario: A very full day
- **WHEN** a day has more than 10 titles
- **THEN** the panel shows 10 and "Ver todos (N)", which shows the rest in place

#### Scenario: A release further on
- **WHEN** an item of "A seguir" is pressed
- **THEN** its month opens with its day chosen

#### Scenario: Empty day
- **THEN** the panel says "Nada registrado neste dia", or "Nada previsto para este dia" for a future one

### Requirement: Marking from the calendar

The system SHALL offer "Marcar como assistido" on a released episode not seen: any episode of a series; for an anime only the next one (progress = number − 1) [Assumption].

#### Scenario: Marking
- **WHEN** it is pressed
- **THEN** the episode is recorded as on the title page (one press, dated now, as spec 0003 decided) with an undo notice
- **AND** Início, Biblioteca and the Dashboard reflect it

#### Scenario: Movies, games and later episodes of an anime
- **THEN** there is no button; the title page records them

### Requirement: Diary view

The system SHALL offer "Diário" as a second view of the same month: days newest first, only the ones with something, each with its total time [Decision: it replaces the Diário in the menu].

#### Scenario: What is listed
- **THEN** it lists consumption, releases not seen, "Terminado" with the score on the day a title was finished, and "Entrou em Quero ver" on the day an entry was created as planned
- **AND** other changes (pausing, editing a score) are not listed; Yamtrack's journal keeps them

#### Scenario: Many additions at once
- **WHEN** more than 5 titles were planned on one day
- **THEN** one line says how many, and opens them

#### Scenario: The old address
- **WHEN** `/app/diario` is opened
- **THEN** Calendário opens in the diary view, and the menu has no "Diário" entry

#### Scenario: Month and view in the address
- **WHEN** the user goes back in the browser
- **THEN** month, view and filter are as they left them

### Requirement: Calendar actions

The system SHALL offer "Atualizar lançamentos" (queues Yamtrack's refresh [Evidence: src/events/views.py:110]) and "Assinar no seu calendário" (shows the user's feed link with a copy button [Evidence: src/events/views.py:120]).

#### Scenario: Refresh
- **WHEN** it is pressed
- **THEN** a notice says the refresh was asked for and takes a while

### Requirement: Dashboard period and media

The system SHALL let the user pick a year with records or "Tudo" (current year first, previous, "Tudo", older years in a menu), combined with the media at the top. Both stay in the address. Each section loads and fails on its own.

#### Scenario: A year
- **THEN** it counts only what has a date in that year

#### Scenario: Everything
- **WHEN** "Tudo" is chosen
- **THEN** it counts everything in the library, dated or not: every completed movie, every recorded episode, the progress of every entry [Decision]

#### Scenario: Nothing for that media
- **THEN** the screen says so, and the controls stay

### Requirement: Year in review

The system SHALL show the total hours, a sentence with the media that took most time and the fullest month, the numbers of the period (movies, episodes, games finished, chapters, pages, issues, plays: only those above zero; average score), and a stacked chart of hours per month, one colour per media as on "Seu mês", with a table view.

#### Scenario: Comparison
- **WHEN** the current year is chosen
- **THEN** the total is compared with the same span of the year before (1 January to today's date) [Assumption]
- **WHEN** a past year is chosen
- **THEN** whole year is compared with whole year
- **AND** with nothing before, no comparison is shown

#### Scenario: Everything
- **THEN** the chart has one column per year, and a line says how many hours have no year

#### Scenario: Unknown durations
- **WHEN** something consumed has no known duration
- **THEN** it is in the counts, not in the hours, and a line says how many

#### Scenario: Reading the chart
- **WHEN** a column is hovered, focused or tapped
- **THEN** its total and parts are written under the chart

### Requirement: Best of the period

The system SHALL show up to 7 titles with the highest score among those consumed in the period ("Tudo": among all scored), newest first on a tie, each opening its page.

#### Scenario: Nothing scored
- **WHEN** no title of the period has a score
- **THEN** the section is hidden

### Requirement: Habit

The system SHALL show, for the chosen year ("Tudo": the current one), a grid of its days shaded by time (none, up to 1 h, 2 h, 4 h, more), the current and longest runs of days with consumption, how many days had any, the busiest weekday and the average per weekday.

#### Scenario: Current run
- **WHEN** the run ends today or yesterday
- **THEN** it is the current one [Assumption]
- **AND** otherwise it shows 0 and the length of the last run

#### Scenario: Unknown duration
- **WHEN** a day has consumption with no known duration
- **THEN** it is shaded as up to 1 h

#### Scenario: A past year
- **THEN** "current run" is replaced by the run at the end of that year

### Requirement: Genres

The system SHALL show, per media, how many titles of the period have each genre: the 5 most frequent of each media, or the 8 of the one chosen. Genre names known to the app are translated; others appear as the source sends them [Decision].

#### Scenario: Not fetched yet
- **WHEN** titles have no genre stored
- **THEN** a line says how many are left out

### Requirement: My ratings

The system SHALL show the average score and how many titles have each score (whole part, 0 to 10; 0 only when used) among those of the period.

#### Scenario: Opening a score
- **WHEN** a bar is pressed
- **THEN** its titles appear below, at most 30 with the total written
- **AND** the page does not move

### Requirement: Library status

The system SHALL show today's titles per status and media, by the same rule as Biblioteca, marked "como está hoje": the period does not change it.

#### Scenario: Opening a status
- **WHEN** a status is pressed
- **THEN** Biblioteca opens filtered by it

### Requirement: Time to clear the plans

The system SHALL estimate the time to clear planned titles: a movie's runtime, episodes × runtime for series and anime, a game's normal time to beat.

#### Scenario: Partly known
- **WHEN** some have no known time
- **THEN** it says "cerca de X h" and over how many of the planned titles

#### Scenario: Nothing planned
- **THEN** the estimate is hidden

### Requirement: Phone

The system SHALL fit both screens to 360 px without horizontal page scroll. The calendar cells show dots (colour per media, hollow for not seen) instead of covers; the habit grid shows the last 19 weeks.

### Non-functional requirements

- A calendar month answers in under 300 ms and the Dashboard in under 1 s on the owner's data [Confirm: measure on a copy].
- No request to a provider while answering these screens.
- Every chart has its numbers in text (table view, readout or labels); no meaning by colour alone; everything reachable by keyboard.
- Texts in pt-BR and English.

## Affected modules

| Module / file | Change | Evidence | Notes |
|---|---|---|---|
| src/shelfaware/activity.py | extend | `sessions` :45, `done` :101 | Also say the number reached, to name anime episodes and chapters |
| src/shelfaware/agenda.py | new | | A month's days: consumption, releases, additions. Not `calendar.py`, which would hide Python's own name |
| src/shelfaware/stats.py | new | | Dashboard numbers; shares the minute rule with `home.month` (:418, :473) |
| src/shelfaware/home.py | call | `releases` :153 | "A seguir" |
| src/shelfaware/library.py | call | `_rows` :72, `library` :221 | Status rule and title fields |
| src/shelfaware/info.py | new | | Genres and episode counts in the background |
| src/shelfaware/durations.py | extend | `pending_items` :54 | Planned titles too |
| src/shelfaware/tasks.py, models.py, migrations/ | extend | `ItemDuration` | `ItemInfo`, migration 0006 |
| src/shelfaware/api/ | extend | urls.py | New read routes and the refresh |
| src/events (Yamtrack) | call | models.py:87, tasks `reload_calendar`, views.py:120 | No change |
| src/shelfaware/episodes.py, actions.py | call | `watch` :119, `record` :283 | Through the routes that exist |
| frontend/src/routes, components/calendar, components/dashboard | new | | |
| frontend/src/router.tsx, app/sections.ts | change | sections.ts:61-83 | Two screens built; "Diário" leaves the menu and redirects |
| frontend/src/app/changes.ts | extend | `useRefreshLibrary` | Invalidate the new reads |

## Design

### Approach

Two read-only views over data that already exists, built like "Seu mês": a fork module computes, one API route serves, a page draws with plain HTML and CSS. Releases come from Yamtrack's `Event` table and its own rule of what is followed. The only new data is what Yamtrack does not keep (genres, episode count), filled by a background job that mirrors `durations.py`.

### Decisions

| Decision | Options considered | Chosen | Why | Status |
|---|---|---|---|---|
| Diário | Own screen / a view of Calendário | View of Calendário | Same days, same data | [Decision] |
| "Tudo" | Only dated records / everything in the library | Everything | Imported hours have no date | [Decision] |
| Genre names | As sent / translated on screen | Translated, with fallback | Sources answer in different languages | [Decision] |
| Genres storage | Fetch when the screen opens / columns in `ItemDuration` / new table | New table `ItemInfo` | A screen never waits for providers; genres apply to media with no duration | [Assumption] |
| Dashboard reads | One route for all / one per area | `dashboard/`, `dashboard/scores/`, `dashboard/library/` | Status does not depend on the period; a score's list is asked when opened | [Assumption] |
| Charts | A chart library / HTML and CSS | HTML and CSS | Same as "Seu mês", no new dependency | [Assumption] |

### Data, configuration and interfaces

- **Model** `shelfaware.ItemInfo`: `item` (one to one with `app.Item`), `genres` (list), `episodes` (number, may be empty), `checked_at`. Blank answers are asked again after 30 days, as durations are.
- **Job:** the existing 5-minute schedule also fills `ItemInfo` for tracked titles (series through the series item); titles typed by hand are skipped. A command runs it at once. A provider that fails is left for the next run.
- **Routes** under `/api/shelfaware/v1/`: `GET calendar/?month=&media=` (days, titles, feed link), `POST calendar/refresh/`, `GET dashboard/?period=<year|all>&media=`, `GET dashboard/scores/?period=&media=&score=`, `GET dashboard/library/?media=`.
- **Addresses:** `/app/calendario?mes=&vista=&mostrar=`, `/app/dashboard?periodo=`.

### Errors and edge cases

| Case | What happens |
|---|---|
| A provider is down while genres are fetched | Nothing on screen changes; the "left out" line stays |
| Refresh of releases fails in the worker | Old releases stay. It fails today in the development setup with "too many SQL variables", not in the instance |
| Time zone | A day is the instance's local day, as everywhere in the fork |
| Release with an unknown date (far-future sentinel) | Not in the calendar |
| A season of specials | Releases follow Yamtrack's calendar; consumption of specials counts nowhere, as today |

## Security and privacy

The feed link carries the user's secret token: it is shown only to its owner, on request. Genre requests go to providers already in use, with the title's identifier only. No new personal data.

## Rollout and compatibility

One added table (migration `shelfaware.0006`); removing the routes and pages rolls back. The first genre fill asks about 1,000 titles once, a few minutes in the background [Confirm]. The streaming branch also adds a migration 0006 and touches `tasks.py`: whichever merges second renumbers. Yamtrack's screens are unchanged.

## Acceptance criteria

- [ ] A month shows consumption and releases told apart; the three filters and the media at the top apply.
- [ ] A day with 274 movies is readable and does not stretch the grid.
- [ ] An episode released today can be marked from the calendar and undone.
- [ ] The diary view lists the same days, groups mass additions, and `/app/diario` leads to it.
- [ ] A year's hours equal the sum of its months on "Seu mês".
- [ ] "Tudo" includes the imported game hours and says how many have no year.
- [ ] Genres appear per media, translated, with the count of titles still without.
- [ ] Ratings, status table and backlog estimate match Biblioteca.
- [ ] Both screens work at 360 px, by keyboard, in pt-BR and English.
- [ ] The owner used both with their data.

## Tasks

**Part A: Calendário**

1. Calendar data and routes (month, seen rule, additions, refresh) - **Verify:** tests for each scenario of "Calendar month", "Which releases" and "Diary view".
2. Month view, day panel, "A seguir", filters and marking; menu entry - **Verify:** front tests; in the browser on a copy, a full day and an empty month.
3. Diary view, "Diário" out of the menu, redirect - **Verify:** front tests for the address and the grouping.
4. Phone, translations, timing on a copy, docs - **Verify:** 360 to 1440 px, no horizontal scroll; month under 300 ms.

**Part B: Dashboard**

5. `ItemInfo`, background fill, command, planned titles in durations - **Verify:** tests with mocked providers; a fill on a copy, with time and blanks written down.
6. Numbers of the period: hours, counts, comparison, best, habit - **Verify:** tests, including a year equal to the sum of its months and "Tudo" with undated records.
7. Genres, scores, library status, backlog - **Verify:** tests against what `library` returns.
8. Dashboard page - **Verify:** front tests; browser check of chart, table view, period and media.
9. Phone, translations, timing, docs - **Verify:** 360 px; Dashboard under 1 s on a copy.

## Part A verification (2026-12-23)

- Whole suite: 971 tests, 970 passing; the failure is `test_hardcover_book`, which depends on what Hardcover answers today. Front: 167, type check and build. No Yamtrack file changed, no migration.
- A month answers in 47 to 97 ms on a copy of the database, the two heaviest months included (430 titles each).
- In the browser, on the copy: 360, 390, 768, 1024 and 1440 px with no horizontal scroll; a day with 274 movies; an empty month; marking and undoing a release; the journal with 191 titles planned on one day; keyboard; pt-BR and English.
- The media name in the top bar is now short ("Todas") below 1024 px: at 768 px it cut "Calendário".
- Added on the way: `can_mark`, `status` and `yamtrack_url` in the answer of `calendar/`, and the month picker of Início, which now takes a last month.
- Not checked: a screen reader, a real phone, the image.

## Part B verification (2026-12-23)

- Fork and Yamtrack tests: 1001, 999 passing. The failures depend on the internet: `test_hardcover_book`, as before, and one of the AniBridge mapping tests, which passes when run alone. Front: 180, type check and build. No Yamtrack file changed; one migration, `shelfaware.0006`.
- On a copy of the database: every Dashboard route answers in 10 to 60 ms. Each year equals the sum of its months on "Seu mês", and the status table equals Biblioteca.
- Genre fill: 1,157 titles, 1,155 with genres and 2 without. Timed on an empty cache with 100 of them: 41 s, about 8 minutes for all. Durations: 191 asked, 89 unknown.
- In the browser: 360, 390, 768, 1024 and 1440 px with no horizontal page scroll (on 360 px the status table scrolls inside its box); the score list does not move the page; keyboard, including the habit grid by arrows; a status opens Biblioteca; pt-BR and English.
- Fixed during the check: in "Tudo" the media that took most time came from the chart, which leaves undated hours out, and named films instead of games. It now comes from the totals (`media_minutes`).
- Added beyond the requirements: with one media chosen, the numbers the mock shows (days with a film, series or anime completed, games played); a game marked finished in a year counts among its titles; a planned series with no runtime takes the middle runtime of its first season; a chart with no dated hours gives way to a line saying so.
- What the owner's data shows: 424 movies of 2020 are all dated in December (the import's dates); "Tudo" has 3,864 h with no year; of 191 planned titles 102 have a known duration, about 3,030 h, of which 1,486 are IGDB's figure for Ark.
- Not checked: a screen reader, a real phone, the image.

## Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Dates that came with an import make odd years (424 movies in 2020) | High | The review of that year looks wrong | Shows what is recorded; the owner corrects dates on the title page |
| Reading all history for "Tudo" is slow | Medium | Slow screen | Time it on the copy; only "Tudo" reads current entries, not history |
| Genre lists are noisy for books (subjects) | Medium | Odd bars | Top 5 only; revisit after use |
| Migration number clash with the streaming branch | High | Merge stops | Renumber on merge |

## Open questions

None blocking. The items marked [Assumption] are open to change when approving or after use.

## References

`src/shelfaware/{activity,home,library,durations,tasks,models}.py`, `src/events/{models,views}.py`, `src/app/{views,statistics,history_processor}.py`, `frontend/src/{router.tsx,app/sections.ts,app/changes.ts}`.
