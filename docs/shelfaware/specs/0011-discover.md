# Spec 0011: Descobrir (slice 6)

- **Status:** Approved by the owner on 2026-12-23; part A used and approved; part B built, waiting for the owner to use it
- **Date:** 2026-12-23
- **Owner:** Project owner
- **Related:** [spec 0003](0003-details.md), [spec 0004](0004-home.md), [spec 0010](0010-calendar-dashboard.md), [direcionamento.md](../direcionamento.md). Screens: `Descobrir`, `Celular-Descobrir`, `Descobrir-decidir` and the "Descobrir" section of `Main` and `Celular-Inicio` in the design mock, approved on 2026-12-23 and adjusted the same day to the owner's answers. They are newer than the frozen copy in [mock/](../mock/README.md).

Labels: `[Evidence: path:line]` fact from the code · `[Decision]` confirmed by the owner · `[Assumption]` inferred, not confirmed · `[Open]` waiting for the owner · `[Confirm]` needs a measurement or a human check.

## Summary

One new screen, **Descobrir**, replaces the two placeholders "Recomendações" and "Em alta". It answers three questions: what could I start that I do not know yet, what is the world watching and playing, and what do I pick from my queue tonight.

## Problem and goal

- **Problem:** both menu entries open a placeholder [Evidence: frontend/src/router.tsx, `ALL_SECTIONS`]. Yamtrack shows recommendations only inside one title's page [Evidence: src/shelfaware/details.py:248] and has nothing about what is popular.
- **Goal:** the owner finds something to start without leaving the app.
- **Success:** the acceptance criteria pass, the owner uses the screen with their data, and puts at least one suggestion in the queue.

## Scope

| In scope | Out of scope (non-goals) |
|---|---|
| Films, series, anime and games [Decision] | Books, manga, comics, board games |
| Featured suggestion, "Para você" shelves in five bases [Decision] | A recommendation engine of our own, or other users' tastes |
| "Complete o que você começou", "Decidir por mim" [Decision] | "Seu gosto" panel (later) |
| "Em alta no mundo", with taste and genre filters [Decision] | Trends per country |
| "Nunca sugerir" and its list [Decision] | Changing the recommendations of the title page |
| One "Descobrir" section on Início [Decision] | Notifications of new suggestions |
| Desktop and phone, pt-BR and English | Removing Yamtrack's screens |

## Users and scenarios

1. **Something new:** opens Descobrir, reads the featured suggestion and puts it in the queue, or says it was already seen.
2. **Browsing:** picks "Pelos favoritos" and scrolls the shelves.
3. **Tonight:** presses "Uma noite" and gets one title from the queue.
4. **The world:** looks at what is popular in games, filtered by their taste.

## What was measured

Read from the development database (a copy of the owner's instance), 2026-12-23, read-only.

| Fact | Consequence |
|---|---|
| 669 completed films (54 scored 8 or more), 43 anime (9) | Films and anime have plenty to start from |
| 7 completed games (3 scored 8 or more), 236 paused | Game suggestions also start from paused games |
| 2 series, none completed or scored | Series rely on what is popular until there is history |
| 6 favourites, none a film or series | "Pelos favoritos" also uses scores |
| Planned: 17 films, 15 anime, 160 games | The queue is mostly games |
| Quick-mark preference: no date | "Sem data" comes preselected |

## Requirements

"In the library" means the user has an entry of the title, in any status. "Dismissed" means the user pressed "Nunca sugerir", or "Agora não" less than a week ago.

### Requirement: One screen

The system SHALL replace "Recomendações" and "Em alta" in the menu with "Descobrir" at `/app/descobrir` [Decision].

#### Scenario: Old addresses
- **WHEN** `/app/recomendacoes` or `/app/em-alta` is opened
- **THEN** Descobrir opens

#### Scenario: A media it does not cover
- **WHEN** books, manga, comics or board games are chosen at the top
- **THEN** the screen says it does not suggest that media yet, and the controls stay

### Requirement: Featured suggestion

The system SHALL show one new title at a time, with poster, reason, type, year, duration, genres and synopsis. New means not in the library and not dismissed. Up to 20 titles, ordered by how many of the user's titles lead to each, stable during a day [Assumption].

#### Scenario: Passing without answering
- **WHEN** an arrow is pressed
- **THEN** the next or previous suggestion appears with its position ("3 de 16"), and nothing is recorded

#### Scenario: Wanting it
- **WHEN** "Quero ver" ("Quero jogar") is pressed
- **THEN** the title enters the library as planned, the next suggestion appears, and "Desfazer" is offered

#### Scenario: Never
- **WHEN** "Nunca sugerir" is pressed
- **THEN** the title is dismissed, the next one appears, and "Desfazer" is offered

#### Scenario: Not now
- **WHEN** "Agora não" is pressed
- **THEN** the title leaves every suggestion for 7 days, is not listed under "Fora das sugestões", the next one appears, and "Desfazer" is offered

#### Scenario: Other titles
- **WHEN** there are more than 20 candidates and "Renovar" is pressed
- **THEN** the next 20 are featured at once, going round when they run out, without waiting for the next day and without recording anything
- **AND** the choice is remembered on the device, for the screen and for Início

#### Scenario: Nothing moves
- **WHEN** a suggestion is answered, or its text is longer or shorter
- **THEN** the card keeps its height, on desktop and phone

#### Scenario: Nothing left
- **THEN** the card says there is no new suggestion for now

### Requirement: Already seen

The system SHALL, on "Já vi" ("Já joguei"), ask the date and the score in the same card: "Sem data" (preselected), "Hoje" or "Outro dia"; then a score from 1 to 10, or "Sem nota" [Decision: ask the date]. "Outro dia" opens a date field in place of its button.

#### Scenario: Without a date
- **WHEN** a score is pressed with "Sem data"
- **THEN** the title is completed with that score and no date, and counts in the Biblioteca and in the Dashboard's "Tudo", not in any month or year

#### Scenario: A series
- **WHEN** a series is marked
- **THEN** every released episode is recorded with the chosen date

#### Scenario: Undo
- **WHEN** "Desfazer" is pressed right after
- **THEN** the entry, with its episodes, is removed and the title is suggested again

#### Scenario: Not out yet
- **WHEN** the title has no release date in the past
- **THEN** "Já vi" is not offered

### Requirement: "Para você" shelves

The system SHALL show shelves of new titles, each with its reason, in five bases [Decision]:

| Base | Built from | Reason shown |
|---|---|---|
| Misturado (default) | Up to 3 shelves, one of each kind below, changing daily [Assumption] | Each keeps its own |
| Pelo último visto | The 10 titles of each media finished or played last | "Porque você viu X" / "jogou X" |
| Pelos favoritos | Favourites, then titles scored 8 or more [Decision] | "Porque você favoritou X" / "deu 9 a X" |
| Para variar | Titles of genres that are under 5% of what the user finished in that media [Assumption] | "Para variar: comédias, que você quase não vê" |
| Da fila | Planned titles only [Decision] | "cabem numa noite" (up to 3 h), "combinam com o que você anda vendo", "esperando há mais tempo" |

#### Scenario: What a shelf holds
- **THEN** up to 20 titles, none in the library (except "Da fila") or dismissed
- **AND** a shelf with fewer than 4 is not shown [Assumption]

#### Scenario: Media chosen
- **WHEN** one media is chosen at the top
- **THEN** only its shelves appear, with covers of the same size as in "Todas"

#### Scenario: A card
- **THEN** pressing it opens the title page, and its menu offers "Quero ver", "Agora não" and "Nunca sugerir"

### Requirement: Never suggest

The system SHALL keep the dismissed titles per user, leave them out of the featured card, the shelves, "Complete", "Decidir por mim" and the Início section, and list them under "Fora das sugestões (N)" [Decision].

#### Scenario: Bringing one back
- **WHEN** "Voltar a sugerir" is pressed
- **THEN** it can be suggested again

#### Scenario: A queued title
- **WHEN** "Nunca sugerir da fila" is pressed
- **THEN** it stays in the library as planned and is no longer drawn

#### Scenario: The ranking
- **WHEN** a dismissed title is popular
- **THEN** "Em alta" still shows it, since it is a ranking and not a suggestion [Assumption]

### Requirement: Em alta no mundo

The system SHALL show a ranking per media (podium of 3, then 4 to 10), with its source named: films and series trending this week on TMDB, anime airing on MyAnimeList, games most visited on IGDB.

#### Scenario: In the library
- **THEN** the title shows its mark ("Na sua fila", "Assistindo", "Visto · ★ 9") in place of "Quero ver"

#### Scenario: My taste
- **WHEN** "Do meu gosto" is chosen
- **THEN** only titles with one of the user's 5 main genres of that media stay, keeping their world positions [Assumption]

#### Scenario: Choosing genres
- **WHEN** "Escolher gêneros" is chosen
- **THEN** the genres present in that ranking are offered, and any chosen one keeps a title

#### Scenario: Anime among series
- **THEN** Japanese animation is left out of the series ranking and suggestions, since anime is tracked through MyAnimeList [Assumption]

### Requirement: Complete o que você começou

The system SHALL suggest what continues something the user finished, favourited or scored 8 or more, when it is not in the library [Decision].

| Media | What counts as continuing |
|---|---|
| Film | Another part of its collection: the next one after the last seen, else the earliest missing |
| Anime | A sequel, as MyAnimeList relates them |
| Game | The next part of its series; its expansions and standalone expansions |

#### Scenario: Not out yet
- **WHEN** the continuation has a future date
- **THEN** the card says when it comes out

#### Scenario: Series
- **THEN** there are none: new seasons are on Início and Calendário

#### Scenario: A card
- **THEN** it offers "Quero ver", and a menu with "Agora não" and "Nunca sugerir"

#### Scenario: Several at once
- **THEN** at most 12, what is already out first; the media take turns, each in the order favourites, high scores, latest finished
- **AND** a date the provider knows only to the month or year is said that way

#### Scenario: Nothing to complete
- **THEN** the section says so

### Requirement: Decidir por mim

The system SHALL offer "Uma noite" (up to 3 h), "Um fim de semana" (3 to 12 h) and "Algumas semanas" (over 12 h), and "Escolher mídia e gênero" with four questions: time, media, genre, and from the queue or something new. The answer is one title, drawn at random.

#### Scenario: The time of a title
- **THEN** it is a film's runtime, episodes × runtime of a series or anime, a game's normal time to beat
- **AND** a title with unknown time is drawn only under "Tanto faz"

#### Scenario: Another one
- **WHEN** "Outra" is pressed
- **THEN** a different title appears, without repeating until all were shown

#### Scenario: Starting
- **WHEN** "Começar a ver" ("Começar a jogar") is pressed
- **THEN** the title becomes in progress, and Início shows it under "Continuar"

#### Scenario: No match
- **THEN** it says nothing matches and suggests more time, another genre or "Algo novo"

#### Scenario: The queue
- **THEN** only planned titles that are out are drawn, not paused ones [Decision]

### Requirement: Section on Início

The system SHALL offer a section "Descobrir": the featured suggestion, a shelf of suggestions and a link to the screen [Decision: one section, in place of "Recomendações" and "Em alta"]. On a wide window the card sits beside the shelf with a fixed width (320 px in the mock), only what its content needs, and the shelf takes the rest, so the section is no taller than a shelf; on a narrow window and on the phone the shelf goes below the card [Decision]. With few suggestions the shelf keeps the same cover size and height. It is part of the default sections, so who never used "Personalizar" gets it; the others add it there [Evidence: src/shelfaware/home.py:28].

#### Scenario: Answering on Início
- **THEN** the featured card behaves as on the screen ("Quero ver", "Já vi" with date and score, "Nunca sugerir", arrows, "Desfazer") [Decision]
- **AND** a dismissed title also leaves the shelf

#### Scenario: Media of the section
- **WHEN** a media is chosen in the section
- **THEN** the card and the shelf follow it

#### Scenario: Nothing to suggest
- **THEN** the section is not shown

### Requirement: Stored ahead

The system SHALL answer the screen only from what is stored. Rankings are renewed daily, recommendation lists weekly, title data monthly (weekly when not out yet) [Assumption].

#### Scenario: First use
- **WHEN** nothing is stored yet
- **THEN** the screen says the suggestions are being prepared, and the job is queued once

#### Scenario: A provider is down
- **THEN** what was stored stays, and the other media are renewed

### Non-functional requirements

- The screen answers in under 500 ms on the owner's data [Confirm: measure on a copy].
- No request to a provider while answering it; an action (adding a title) may make one, as today.
- Everything reachable by keyboard; no meaning by colour alone; fits 360 px without horizontal page scroll.
- Texts in pt-BR and English.

## Affected modules

| Module / file | Change | Evidence | Notes |
|---|---|---|---|
| src/shelfaware/discover.py | new | | Seeds, shelves, ranking, completion, drawing |
| src/shelfaware/sources.py | new | | Requests Yamtrack does not make: trending, rankings, anime relations. Mirrors `igdb_series.py` |
| src/shelfaware/igdb_series.py | call | `series_of` :101 | Next part of a game |
| src/shelfaware/details.py | call | `_cards` :202, `owned` in catalogue.py:16 | Marks of what is in the library |
| src/shelfaware/covers.py | call | `spine_colors`, `small_cover_url`, :173 | Colour of the featured card |
| src/shelfaware/actions.py | extend | `add` :479, `_stamp_dates` :117, `remove_entry` :501 | Add with date and score |
| src/shelfaware/home.py | extend | `SECTIONS` :26 | Section `discover` |
| src/shelfaware/models.py, migrations/ | extend | | Migration 0009 |
| src/shelfaware/tasks.py, config/settings_shelfaware.py | extend | schedule :48 | New job |
| src/shelfaware/api/ | extend | urls.py | New routes |
| src/app/providers (Yamtrack) | call | tmdb.py:154, mal.py:94, igdb.py:268 | No change |
| src/app/models.py (Yamtrack) | call | `TV._completed` :1067 | Dates episodes by the account's preference; see Design |
| frontend/src/routes, components/discover | new | | |
| frontend/src/router.tsx, app/sections.ts, components/home | change | sections.ts | One entry, redirects, Início section |

## Design

### Approach

The providers already say what resembles what; the fork only chooses the starting titles, removes what the user has or dismissed, and names the reason. Everything is fetched by a background job and stored, as durations and genres are, so the screen never waits for a provider.

### Decisions

| Decision | Options considered | Chosen | Why | Status |
|---|---|---|---|---|
| Source of suggestions | Providers' lists / an engine of our own / an outside service | Providers' lists | Already there, no new account, reasons are easy to state | [Decision: reuse and complement] |
| Where suggested titles live | Yamtrack's `Item` / a fork table | Fork table | An `Item` asks for release events and belongs to what is tracked | [Assumption] |
| When to fetch | On opening / background job | Background job | A screen never waits; rate limits (MyAnimeList: 30 a minute) | [Assumption] |
| Date of "Já vi" | None / today / ask | Ask, "Sem data" preselected | The date decides what the month and year count | [Decision] |
| Series marked as seen | Change `user.quick_watch_date` / set the episodes' dates after completing | Set after, in one transaction | Does not touch the user's preference | [Assumption] |
| Game popularity | IGDB "Visits" / "Want to Play" / "Playing" | Visits | Closest to "right now" [Confirm on real answers] | [Assumption] |
| Início | Two sections / one / none | One | The two screens became one | [Decision] |

### Data, configuration and interfaces

- **`CatalogTitle`** (shared by users): source, media type, id (unique together), title, cover, release date, genres, runtime, episodes, synopsis, cover colours, `checked_at`.
- **`CatalogList`**: kind (recommendations, continuation, ranking), source, media type, id of the starting title (empty for a ranking), the entries, `fetched_at`.
- **`Dismissed`**: user, source, media type, id, title, `created_at`, `until` (empty: never again).
- **Job:** every 5 minutes, for at most 60 s, as the other fork jobs: what is missing first, then what is old. Starting titles only: at most 10 recent and 10 favourites or high scores per media and user. A command runs it all at once.
- **Routes** under `/api/shelfaware/v1/`: `GET discover/?media=&base=&page=` (featured, shelves, completion), `GET discover/ranking/?media=&mode=&genres=`, `GET discover/pick/?time=&media=&genre=&origin=&seen=`, `POST`/`DELETE discover/dismissed/` (`later` for "Agora não"); adding takes the existing route, extended with date and score.
- **Addresses:** `/app/descobrir?base=`.

### Errors and edge cases

| Case | What happens |
|---|---|
| No history for a media | Featured and ranking come from what is popular, with the reason "Em alta nesta semana"; its personal shelves are not shown |
| A title enters the library elsewhere | It leaves the suggestions at the next read |
| Titles typed by hand | Never starting titles: there is nobody to ask |
| Provider genres in another language | "Do meu gosto" compares names from the same provider only |
| A title with no cover or synopsis | Shown with the text cover; the synopsis line stays empty |
| Adult titles | Each provider's existing setting applies [Confirm for the rankings] |

## Security and privacy

Requests to providers carry only title identifiers, to providers already in use. Lists and title data are shared between users of the instance; what each one dismissed and their reasons are not. No new personal data leaves the instance.

## Rollout and compatibility

Three added tables (migration `shelfaware.0009`, after the streaming sync's `0008`) and one column (`0010`); removing the routes and page rolls back. The first fill asks a few hundred titles once, in the background [Confirm: time it on a copy]. Yamtrack's screens are unchanged.

## Acceptance criteria

- [ ] The menu has "Descobrir" alone, and the old addresses lead to it.
- [ ] The featured card answers "Quero ver", "Já vi" with date and score, and "Nunca sugerir", each undone, without moving the page.
- [ ] "Sem data" leaves "Seu mês" and the year as they were.
- [ ] No shelf suggests something in the library or dismissed; each names its reason.
- [ ] The four rankings show, with marks and both filters.
- [ ] "Complete" shows real continuations of the owner's titles.
- [ ] "Decidir por mim" draws from the queue by time, and says when nothing fits.
- [ ] Início has the section, and "Personalizar" removes it.
- [ ] The screen works at 360 px, by keyboard, in pt-BR and English.
- [ ] The owner used it with their data.

## Tasks

**Part A: suggestions**

1. Tables, providers' lists, ranking requests, job and command - **Verify:** tests with mocked providers; a fill on a copy, with time and failures written down.
2. Seeds, shelves, featured, dismissed and routes - **Verify:** tests for each scenario of "Featured suggestion", "Para você" and "Never suggest".
3. Add with date and score - **Verify:** tests per media, including a series without a date and its undo.
4. Page: featured card, shelves, ranking, list of dismissed; menu and redirects - **Verify:** front tests; in the browser on a copy, at 360 to 1440 px.

**Part B: choosing and continuing**

5. "Complete o que você começou" - **Verify:** tests per media with mocked providers; check on a copy that the cards are true.
6. "Decidir por mim" - **Verify:** tests for the time ranges, unknown time, no repeat and no match.
7. Section on Início - **Verify:** tests for default and customised layouts.
8. Phone, translations, timing on a copy, docs - **Verify:** 360 px; the screen under 500 ms.

## Part A: what was checked (2026-12-23)

On a scratch copy of the development database, with the real providers.

| Check | Result |
|---|---|
| First fill, `manage.py fill_discover` | 689 s: 4 rankings, 47 lists, 691 titles, no failure. 19 titles hidden, 20 covers without colours, 4 empty lists |
| The same through the periodic job alone | 60 s every 5 minutes: about an hour to complete [Assumption: from the figure above, not timed] |
| Answering the screen | Under 40 ms in each of the five bases |
| Widths 360, 390, 768, 1024, 1440 px | No horizontal page scroll; the featured card keeps its height, also while "Já vi" is open |
| Each answer and its undo | Films, series, anime and games, with each kind of date; nothing left behind |

Found while building, different from what was written above:

- A series still airing that is marked "Já vi" gets every released episode and stays in progress, which is Yamtrack's rule; only an ended one becomes completed.
- "Do meu gosto" says the genres come from what was watched or played, not from scores: they are counted over everything seen.
- A pale cover colour is darkened on the featured card, so the lettering is always light.
- "Fora das sugestões" opens as a panel, not as a box under its button.

## Changes asked after part A (2026-12-23)

After using part A the owner asked for a way to skip a suggestion without giving it up for ever, and for a way to renew the twenty without waiting for the next day [Decision]. The name "Agora não", the 7 days and the button "Renovar" were chosen while building [Assumption].

The arrows already passed over a suggestion, but it stayed there; "Agora não" takes it away for a while.

## Part B: what was checked (2026-12-23)

On a new scratch copy of the development database, with the real providers.

| Check | Result |
|---|---|
| Fill after part A, `manage.py fill_discover` | 1168 s: 719 continuation lists, 869 titles, no failure |
| Answering the screen | 10 to 62 ms; a draw 29 to 57 ms |
| "Complete" | The film cards are parts of the named collection and the anime cards sequels in MyAnimeList; 12 films, 6 anime, no series, no game |
| "Decidir por mim" from the queue | 191 titles: 30 for an evening, 44 for a weekend, 28 for weeks, the rest with unknown time |
| Widths 360, 390, 768, 1024, 1440 px | No horizontal page scroll; no button cut; the Início card is 280 px with any title, also while "Já vi" is open |

Found while building, different from what was written above:

- No game card is right for the owner: among the finished or liked games the only series and expansion are already in the library. Ordinary DLCs do not count.
- MyAnimeList often knows only the month of a sequel, so the card says "outubro de 2027" and never invents a day.
- With many more films finished than anything else, one order for all media left the others out: they take turns.
- A personalised Início does not get the section by itself, as written; the owner adds it under "Personalizar".

## Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Recommendation lists repeat the same popular titles | Medium | Dull shelves | Order by how many starting titles agree; "Para variar"; revisit after use |
| Bulk import dates make "last seen" odd | High | Strange reasons | Uses what is recorded; the owner corrects dates on the title page |
| IGDB popularity or MyAnimeList ranking differ from what is assumed | Medium | A ranking changes source | Check both in task 1 before building on them [Confirm] |
| The first fill is slow or hits limits | Medium | Empty screen at first | Small batches, what is visible first |

## Open questions

None blocking. The items marked [Assumption] are open to change when approving or after use.

## References

`src/shelfaware/{details,catalogue,covers,actions,home,igdb_series,tasks}.py`, `src/app/providers/{tmdb,mal,igdb}.py`, `src/app/models.py`, `frontend/src/{router.tsx,app/sections.ts}`; [IGDB API](https://api-docs.igdb.com/) (PopScore), [TMDB trending](https://developer.themoviedb.org/reference/trending-movies).
