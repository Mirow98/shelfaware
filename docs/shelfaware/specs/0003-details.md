# Spec 0003: Title pages (slice 3)

- **Status:** Approved by the owner on 2026-12-22, after a review against the code of spec 0002 (see "What the review changed"). Part A implemented on 2026-12-22; part B on 2026-12-23, with the owner's change to the status rules (see "Nothing completed is taken back"). Validated by the owner on 2026-12-23. In `main`
- **Date:** 2026-12-22
- **Owner:** Project owner
- **Related:** [spec 0001](0001-front-base.md), [spec 0002](0002-library.md), [direcionamento.md](../direcionamento.md), [interface mock](../mock/README.md) (`Filme.dc.html`, `Jogo.dc.html`, `Serie.dc.html`, `Celular-Serie.dc.html`)

Labels: `[Evidence: path:line]` fact from the code · `[Decision]` confirmed by the owner · `[Assumption]` inferred, not confirmed · `[Open]` waiting for the owner · `[Confirm]` needs a measurement or a human check.

## Summary

Movies, games, series and anime get their own page in the new front: what the title is, what the user did with it, and every everyday change, including notes, dates and watching again. Covers stop opening Yamtrack's pages.

## Problem and goal

- **Problem:** a cover in the new front opens Yamtrack's page [Evidence: frontend/src/components/Card.tsx]. Episodes, dates, notes and rewatches can only be handled there.
- **Goal:** the owner follows a series, finishes a game or watches a movie again without leaving the new front.
- **Success:** the acceptance criteria pass, and the owner uses the pages for a few days and notes what to change before slice 4.

## Scope

| In scope | Out of scope (non-goals) |
|---|---|
| Title page for movies, games, series and anime [Decision] | Manga, comics, books, board games: covers keep opening Yamtrack |
| Status, score, favourite, tags, lists, quick action | Rules of those already defined in spec 0002 |
| Notes, start and finish dates, watching or playing again [Decision] | History: a link to Yamtrack [Decision] |
| Episodes: mark, unmark, watch again, edit the date | Score, status and notes of a single season: stay in Yamtrack |
| Sequence, expansions, similar titles, cast, details, where to watch | Genre, year and platform filters: own spec [Decision] |
| Game sequence through our own IGDB query [Decision] | Removing a title; "notify me" buttons for unreleased episodes |
| Titles not yet in the library, with "Adicionar" | Translating what providers return |

## Users and scenarios

1. **Following a series:** opens it from the shelf, marks tonight's episode, checks when the next one airs.
2. **Watching again:** opens a movie seen years ago and records that it was seen today.
3. **Playing:** logs hours, sees how far the story's end is, finds the expansions.
4. **Fixing:** corrects a finish date or unmarks an episode pressed by mistake.
5. **Discovering:** follows "Parecidos" to a title not in the library and adds it.

## What the review changed

Found by reading the code on 2026-12-22; the requirements below already include them.

| Draft said | The code says | Now |
|---|---|---|
| "Registrar que revi" on a completed title | A series has one entry per user [Evidence: src/app/models.py:973] | Movies, anime and games only. A series is watched again episode by episode |
| With the provider down, the user's data can be changed | Yamtrack asks the provider when an episode is saved, a title is completed or progress moves [Evidence: src/app/models.py:898, :1783] | Score, favourite, tags, lists, notes and dates always work; the rest answers "provider unavailable" and changes nothing |
| "Marcar todos" records each episode | Saving a gap after the finale puts the season back to "Em andamento" [Evidence: src/app/models.py:1783] | Records them together and then applies the statuses, as Yamtrack's own completion does |
| Editing a series | Its start and finish dates are computed, not stored | A series entry has only the note; dates belong to episodes |
| Cards open the page | A card does not carry the provider identity [Evidence: src/shelfaware/api/serializers.py] | `Title` gains `source` and `media_id` |
| Address from the provider identity | The id is written into provider addresses and into the IGDB query [Evidence: src/app/providers/igdb.py:268] | Ids are validated before any provider call |

## Requirements

### Requirement: Opening a title

Every movie, game, series and anime cover, and every result of the online search, SHALL open the title's page, at an address that works for titles in the library and outside it [Assumption].

#### Scenario: From the shelf

- **WHEN** the user presses a cover in Biblioteca and then goes back
- **THEN** the page opens in the new front, and going back restores filters and sorting

#### Scenario: Slow provider

- **WHEN** the provider takes long to answer
- **THEN** title, cover, status, score and tags of a title in the library show first, and the rest follows with a loading state

#### Scenario: Provider error

- **WHEN** the provider fails
- **THEN** the user's data still shows, and the page says which provider failed and offers to try again
- **AND** score, favourite, tags, lists, notes and dates can be changed; an action that Yamtrack checks with the provider says so and changes nothing

#### Scenario: Not in the library

- **WHEN** the title is not in the user's library
- **THEN** the page shows its information and "Adicionar" with a status, as in spec 0002, and no personal data

### Requirement: Page layout

The page SHALL follow the mock: the cover filling the height of a hero in the poster's colours; title, facts, provider score and own score, genres and tags, synopsis; a panel with status, main action and the user's numbers; then tabs [Decision: mock].

#### Scenario: Phone

- **WHEN** the window is narrower than 768 px
- **THEN** everything stacks with no sideways scrolling, with favourite and "⋯" at the top as in `Celular-Serie` [Assumption for movies and games, which have no phone mock]

#### Scenario: No colours

- **WHEN** the colours of the cover are not known
- **THEN** the hero uses the neutral background

#### Scenario: Tags

- **WHEN** the user presses one of their own tags
- **THEN** Biblioteca opens filtered by it
- **AND** genres and platforms are shown but are not pressable
- **AND** tags and lists are edited from the panel's "Listas e tags" [Assumption: the mock has no other place]

### Requirement: Content per media type

The page SHALL show what the media type's provider offers and omit empty blocks and tabs.

| | Movie (TMDB) | Series (TMDB) | Anime (MAL) | Game (IGDB) |
|---|---|---|---|---|
| Facts | year, runtime, language, studio | on air since, seasons, episode length, language | year, episodes, episode length, studio | year, platforms, game type |
| Tabs | Sequência, Elenco, Parecidos, Detalhes | Episódios, Parecidos, Detalhes | Episódios, Parecidos, Detalhes | Sequência, Expansões e edições, Parecidos, Detalhes |
| Extra block | Onde assistir | Onde assistir | related titles, inside Parecidos | Tempo até zerar |

#### Scenario: Movie in a collection

- **WHEN** the movie belongs to a collection
- **THEN** "Sequência" lists it in release order, numbered, the current one highlighted, each with the user's status
- **AND** the next part, if any, is also named under the synopsis as "Continua em", with its release date when it is not out yet

#### Scenario: Game in a series

- **WHEN** IGDB knows the game's series
- **THEN** "Sequência" lists it the same way, in release order
- **AND** a game with no series, or a failed query, shows no tab and the rest of the page works

#### Scenario: Expansions

- **WHEN** a game has expansions, DLC, remakes or remasters
- **THEN** each is listed with its kind and a "Pôr na fila" button, or the user's status if already in the library

#### Scenario: Time to beat

- **WHEN** IGDB has times for the game
- **THEN** bars compare the hours played with story only, normal pace and everything, saying how much is left

#### Scenario: Where to watch

- **WHEN** the user has chosen a region in Yamtrack
- **THEN** subscription, free, rent and buy services of that region are listed, crediting JustWatch
- **AND** with no region chosen, the block links to the setting

### Requirement: Episodes

The series page SHALL list the episodes of one season at a time, specials included, starting on the season in progress.

#### Scenario: Marking

- **WHEN** the user marks a released episode, in any order
- **THEN** it is recorded with today's date by Yamtrack's rules, which may start or complete the season and the series
- **AND** the progress shown is updated

#### Scenario: Unmarking

- **WHEN** the user presses a watched episode and chooses "Desmarcar"
- **THEN** only the latest viewing of that episode is removed, and season and series statuses follow Yamtrack's rules [Decision]
- **AND** a completed series stays completed when the episode is still seen, or is a special

#### Scenario: Watching again

- **WHEN** the user chooses "Ver de novo" on a watched episode
- **THEN** another viewing is recorded and the episode says how many times it was seen
- **AND** no status changes

#### Scenario: Nothing completed is taken back

- **WHEN** the user records an episode of a completed season or series
- **THEN** a completed season stays completed [Decision, 2026-12-23]
- **AND** a completed series goes back to "Em andamento" only for an episode never seen of a season not completed yet, that is, a new season; rewatches, specials and holes in old seasons change nothing [Decision, 2026-12-23; "new season" is our reading of the owner's "something new"]
- **AND** Yamtrack's own screens keep their rule

#### Scenario: All released

- **WHEN** the user presses "Marcar todos os que já saíram" and confirms the number of episodes
- **THEN** every released and unwatched episode of that season is recorded, gaps included, dated by the user's Yamtrack preference

#### Scenario: Not released

- **WHEN** an episode has not aired
- **THEN** it shows its date and cannot be marked

### Requirement: Anime episodes

The anime page SHALL show episodes as a numbered grid, because Yamtrack keeps anime as one counter [Evidence: src/app/models.py:1883] [Assumption].

#### Scenario: Pressing a number

- **WHEN** the user presses number 7
- **THEN** progress becomes 7, and the title is completed if 7 is the last, as in Yamtrack
- **AND** lowering the progress asks for confirmation; a completed anime stays completed, as in Yamtrack [Decision, 2026-12-23]
- **AND** pressing the last watched number unmarks it

#### Scenario: Unknown total

- **WHEN** the number of episodes is unknown
- **THEN** the grid goes to the next one after the progress, and nothing completes by itself

### Requirement: Main action

The panel SHALL offer the quick action of spec 0002, with the same undo, and, on a completed movie or anime, "Registrar que revi" (games: "Jogar de novo"). For a series the button names the episode it will record, and says "Rever" when that episode was already seen.

#### Scenario: Watching a movie again

- **WHEN** the user presses "Registrar que revi"
- **THEN** a new viewing is added, dated today, and earlier ones stay unchanged
- **AND** "Desfazer" removes only the new one

#### Scenario: Score after a new viewing

- **WHEN** a title with a score gets a new viewing
- **THEN** the new viewing starts with that score, so cards and filters do not lose it
- **AND** notes stay with their own viewing [Decision]

#### Scenario: Playing again

- **WHEN** the user presses "Jogar de novo"
- **THEN** a new entry starts as "Em andamento" with no hours

#### Scenario: Nothing left to watch

- **WHEN** a series has no released episode to watch
- **THEN** the button says until when the user is up to date and records nothing

### Requirement: Dates, hours and notes

The user SHALL edit the start and finish dates and the note of each viewing of a title, and the hours played of a game.

#### Scenario: Several viewings

- **WHEN** a title has been seen twice
- **THEN** the panel shows how many times, the first and the last, and "Editar" lets the user pick which one to change

#### Scenario: Correcting hours

- **WHEN** the user changes the hours played of a game in "Editar"
- **THEN** that entry's total becomes the value typed, and the status does not change on its own [Decision]
- **AND** other media types change progress only through their own buttons

#### Scenario: Series dates

- **WHEN** the user edits a date of a series
- **THEN** it is the date of an episode, because series dates come from episodes [Evidence: src/app/models.py:1048]
- **AND** changing it changes no status
- **AND** "Editar" on the series itself has only the note

#### Scenario: Invalid dates

- **WHEN** the finish date is before the start date
- **THEN** nothing is saved and the form says why [Assumption]

#### Scenario: Time of day

- **WHEN** the instance tracks time (`TRACK_TIME`)
- **THEN** date and time are edited, and otherwise only the date [Evidence: src/app/forms.py:225]

#### Scenario: Note

- **WHEN** the user saves a note
- **THEN** it is the same note Yamtrack shows, and line breaks are kept
- **AND** leaving with unsaved text asks first

### Requirement: Dates of viewings

Added after the owner tried part B, on 2026-12-23 [Decision].

#### Scenario: Watching again asks when

- **WHEN** the user chooses "Registrar que revi", "Jogar de novo" or "Ver de novo" on an episode, or presses "Rever" on a series
- **THEN** the page asks for the date, filled with now; it can be changed or left empty
- **AND** a first viewing is still recorded in one press, dated now

#### Scenario: Deleting

- **WHEN** the user deletes one viewing and confirms
- **THEN** only that viewing is removed, and no rewatch removal reopens anything completed
- **AND** removing the only viewing of an episode is the same as "Desmarcar"
- **AND** the only viewing of a movie, anime or game cannot be deleted here, because that removes the title from the library

#### Scenario: Removing the title (added 2026-12-23)
- **WHEN** "Remover da biblioteca" is chosen, in the status menu of the page or in the panel of a card, and confirmed
- **THEN** every viewing of the title leaves the library, with its score, notes, progress and, for a series, its episodes
- **AND** lists, tags and the favourite mark stay, and the title can be added again [Decision: the owner asked for an "unwatch"]
- **AND** there is no "Desfazer": the confirmation says so

#### Scenario: Removing only the date

- **WHEN** the user clears a date field and saves
- **THEN** the viewing stays, with no date

### Requirement: The user's numbers

The panel SHALL summarise what was done with the title.

#### Scenario: Numbers

- **WHEN** the title has been watched or played
- **THEN** it shows: movie, times seen, first, last and time watched; series and anime, episodes of the total, started, last seen and approximate time watched; game, hours played, started, last played and time this week
- **AND** values that cannot be known are omitted

### Requirement: History

The page SHALL link to the title in Yamtrack for its history. [Decision]

#### Scenario: Opening

- **WHEN** the user presses "Histórico"
- **THEN** Yamtrack's page of the title, or of the season being shown, opens, where its history button is. The history view itself is a fragment and cannot be linked [Evidence: src/app/views.py:875]

### Non-functional requirements

- **Speed:** the user's own data of a title answers within 200 ms; with the provider's answer cached, the whole page within 500 ms. `[Confirm]`
- **Provider use:** one season is fetched at a time; nothing is fetched for hidden tabs beyond the title's own request. Answers are cached for 24 h, as Yamtrack's [Evidence: src/config/settings.py:237].
- **Ownership:** every read and write of user data is limited to the logged-in user; another user's viewing or episode answers 404.
- **Accessibility:** tabs, episode toggles and dialogs work by keyboard; state is never shown by colour alone; results of actions are announced.
- **Languages and motion:** interface texts in pt-BR and en; no transitions with reduced motion.

## Affected modules

No Yamtrack file changes.

| Module / file | Change | Evidence | Notes |
|---|---|---|---|
| `src/shelfaware/details.py` | new | | One shape per media type, from provider and library |
| `src/shelfaware/igdb_series.py` | new | | The only provider query of our own |
| `src/shelfaware/actions.py` | extend | `record()`, `undo()` | Viewings, dates, notes, anime progress |
| `src/shelfaware/episodes.py` | new | | Marking, unmarking, "all released", episode dates, and the status rule |
| `src/shelfaware/library.py` | extend | `describe()` | User data of one title and its viewings |
| `src/shelfaware/api/` | extend | `urls.py` | Endpoints below, with `login_not_required` |
| Yamtrack `get_media_metadata` | call | src/app/providers/services.py:205 | All catalogue data |
| Yamtrack `movie`, `tv`, `tv_with_seasons`, `game`, `anime` | call (indirect) | src/app/providers/tmdb.py:154, :387, :359, igdb.py:268, mal.py:94 | Fields differ per type |
| `src/shelfaware/catalogue.py` `owned()` | call | | User status of related titles; Yamtrack's preference to hide completed recommendations is applied as its `enrich_items_with_user_data` does [Evidence: src/app/helpers.py:189] |
| Yamtrack `igdb.get_access_token`, `services.api_request` | call | src/app/providers/igdb.py:80 | Sequence query |
| Yamtrack `Season.watch`, `unwatch` | call | src/app/models.py:1577, :1595 | Episodes |
| Yamtrack `media_save`, `episode_save` logic | mirror | src/app/views.py:619 | Creating viewings, seasons |
| Yamtrack `resolve_watch_date` | call | src/users/models.py:609 | Bulk marking |
| `frontend/src/routes/title.tsx`, `components/title/` | new | | Page, tabs, episode list, dialogs |
| `frontend/src/components/card/`, `Card.tsx` | extend | the cover link | Reuse actions; covers open the page |
| `frontend/src/router.tsx`, `i18n/` | extend | router.tsx:30 | |

## Design

### Approach

Mirrors the Biblioteca: reads live in our modules over Yamtrack's models and provider functions, writes go through `actions.py`, which applies Yamtrack's own model rules, and the front is typed from the OpenAPI schema. The page asks twice, for the user's data (database only) and for the catalogue (provider), so a slow provider never hides the user's own records.

A title is addressed by `media type / source / provider id`, which exists before the title is in the library. Writes keep addressing the item id, as in spec 0002.

### Decisions

| Decision | Options considered | Chosen | Why | Status |
|---|---|---|---|---|
| Media in this slice | Movie and game first / all four | All four | Owner's choice | [Decision] |
| Notes, dates, rewatch | In the page / stay in Yamtrack | In the page; history stays | The page is where they are used | [Decision] |
| Genre, year, platform filters | Here / own spec | Own spec | They need provider data stored for the whole library | [Decision] |
| Game sequence | Own IGDB query / omit | Own query | The mock has it, and Yamtrack's query does not ask for it [Evidence: src/app/providers/igdb.py:268] | [Decision] |
| Page address | Item id / provider identity | Provider identity | "Parecidos" and search lead to titles with no item yet | [Assumption] |
| Loading | One request / user data and catalogue apart | Apart | Providers can be slow or down | [Assumption] |
| Watching again | New entry, as Yamtrack / counter of our own | New entry | Old screens, statistics and history stay right | [Assumption] |
| Editing an episode date | `Episode.save()` / update only the date | Only the date, keeping history | `save()` recomputes season and series statuses [Evidence: src/app/models.py:1783] | [Assumption] |
| Marking all released | Set the season to "Concluído" / record each missing one | Each one | Yamtrack's completion fills only after the last watched [Evidence: src/app/models.py:1676] | [Assumption] |
| Watch providers | Yamtrack's filter / our own | Our own | Its filter drops rent and buy [Evidence: src/app/providers/tmdb.py:674] | [Assumption] |
| Score of a new viewing | Start empty, as Yamtrack / copy the previous one | Copy | The library shows the latest viewing, so the score would vanish from the card | [Decision] |
| Unmarking an episode | Here / only in Yamtrack | Here, latest viewing only | Corrects a mistap; removing the whole title came later (see "Removing the title") | [Decision] |
| Correcting hours | In "Editar" / only in Yamtrack | In "Editar", games only | "Desfazer" lasts only a while | [Decision] |
| Completed status | Yamtrack's rule / never taken back by watching | Never, except by a new season | Rewatching must not reopen what was finished | [Decision] |
| Undo of episode marks | Only "Desmarcar" / also "Desfazer" | Also "Desfazer" | It puts the statuses back too, which unmarking does not always do | [Assumption] |
| Anime episodes | Numbered grid / list with titles | Grid | MAL gives a count, not an episode list | [Assumption] |

### Data, configuration and interfaces

**No new tables and no new settings.** Tags, favourites and colours come from the tables of earlier slices.

**API**, under `/api/shelfaware/v1/` (exact shapes follow the code of spec 0002):

| Call | Purpose |
|---|---|
| `GET titles/{media}/{source}/{id}/` | User data: item id if any, title as in the library, viewings with dates and notes, numbers |
| `GET titles/{media}/{source}/{id}/info/` | Catalogue: facts, synopsis, scores, genres, related groups with the user's status, cast, watch providers, time to beat |
| `GET titles/{media}/{source}/{id}/seasons/{n}/` | Episodes of a season with air date and viewings |
| `POST items/{id}/viewings/` | Watch or play again; answers the new entry |
| `PATCH entries/{media}/{entry}/` | `start_date`, `end_date`, `notes`; `progress` (minutes) for games only |
| `DELETE entries/{media}/{entry}/` | From spec 0002: undoes a recent addition, or a new viewing |
| `POST` / `DELETE items/{id}/seasons/{n}/episodes/{e}/` | Record a viewing; remove the latest one |
| `POST items/{id}/seasons/{n}/watch-released/` | Record every released, unwatched episode |
| `PATCH episodes/{id}/` | `end_date` |
| `DELETE episodes/{id}/` | Delete that viewing |
| `POST items/{id}/progress/` | From spec 0002, plus `to` for the anime grid, so the press can be undone |

**Provider data notes:**

- Yamtrack keeps the movie collection but not the release dates of its parts [Evidence: src/app/providers/tmdb.py:650]; the next part's date needs that movie's own metadata.
- Movie runtime arrives as text ("1h 58m") [Evidence: src/app/providers/tmdb.py:556] and is parsed to add up time watched.
- Series time watched is episodes watched times the average length, shown as approximate, to avoid fetching every season.
- Game "last session" and "this week" come from the differences between Yamtrack's history records, so manual corrections count too [Assumption].
- Game sessions are the increases between history records, not counting the record that created the entry (an import would otherwise count every hour as played today); a decrease cancels the latest increase, so an undone session disappears.
- TMDB often has no series-wide episode length; the loaded season's average is used then.
- Going back from a title restores the scroll position of the previous screen.
- A game's sequence lists the main games and standalone expansions of its most specific IGDB collection that have a release date, plus the game itself. DLC, editions, remasters and mods stay out. Spin-offs that IGDB calls main games stay in. "Continua em" is shown for a game only when a later part is not out yet, and a 31 December date in the future is shown as the year alone.
- Text comes in the instance's `TMDB_LANG` (default `en`) [Evidence: src/config/settings.py:368]; IGDB and MAL answer in English.

### Errors and edge cases

| Case | Behaviour |
|---|---|
| Unknown title or media type out of scope | "Not found" with a link to Biblioteca |
| Manual title | Page from stored data, with no related tabs or where to watch |
| Series with no season tracked yet | Shows season 1; marking creates series and season, as Yamtrack does |
| Marking on a title not in the library | The episode buttons appear only after "Adicionar" |
| Same action from two tabs | The page reloads its data after every action |
| Episode removed or renumbered by the provider | The viewing stays in the database and is listed under the progress; nothing is deleted |
| Very long series or anime | One season at a time; the anime grid is split in blocks of 100 |
| Session expires during an action | Login screen; the action is not repeated |

## Security and privacy

- New writes: viewings, episodes, dates and notes check that the object belongs to the user; CSRF as in the login.
- Notes are personal text: stored in Yamtrack's own field, rendered as plain text, never sent to providers.
- Catalogue requests leave from the server. The new IGDB query sends only the game id, with the instance's own credentials.
- Ids taken from the address must be digits for TMDB, MAL and IGDB, and the source must be the one the search uses (or manual, for a title that exists); nothing else reaches a provider.
- Provider text and links are shown as text; external links only to the provider's address.

## Rollout and compatibility

- No migration. Everything written uses Yamtrack's models, so its screens show the same data.
- Rolling back the image brings covers back to Yamtrack's pages; changes made to titles remain.
- Development uses the copy of the real data.

## Acceptance criteria

- [x] Covers of the four media types open the new page; back returns to the same place.
- [ ] Each type shows its own tabs and blocks, with empty ones omitted, on desktop and phone.
- [ ] With the provider down, the user's data still shows; score, favourite, tags, lists, notes and dates can be changed, and nothing is left half saved.
- [x] Marking, unmarking, rewatching and "all released" leave the data as Yamtrack would, except that nothing completed is taken back by watching (automated tests, including season finale, last episode, gaps, specials and a new season).
- [x] A movie, anime and game can be seen or played again, and undone, without altering earlier viewings.
- [x] Dates, notes and game hours edited here appear in Yamtrack; editing an episode date changes no status.
- [x] Two users cannot read or change each other's viewings, episodes or notes (automated test).
- [ ] A title reached through "Parecidos" can be added.
- [ ] Tests, type check, build and image pass.
- [ ] The owner has used the pages for real records and noted what to change.

## Tasks

One commit each. Part A can be tried before part B starts. Spec 0002 has to be finished first.

**Part A: seeing**

1. User data and catalogue endpoints for the four types. **Verify:** tests with providers mocked; two users; one real request per type.
2. Page shell: hero, facts, panel with the actions of spec 0002 and the summary of numbers (brought forward from task 7), covers pointing to it. **Verify:** component tests; screenshots at 390, 1024 and 1440 px.
3. Tabs for related titles, cast and details; where to watch; time to beat. **Verify:** a title with and without each block.
4. Game sequence query. **Verify:** one real query that IGDB's collection fields give the series (done: `collections`, type "Series"); tests for none and for failure.

**Part B: recording**

5. Episodes of a series: list, mark, unmark, again, all released. **Verify:** tests per rule against Yamtrack's behaviour.
6. Anime grid. **Verify:** tests for last episode, unknown total and lowering.
7. Watching again, dates, notes, numbers. **Verify:** tests with two viewings; dates with and without `TRACK_TIME`.
8. Final pass: full suite, image, accessibility, docs. **Verify:** the acceptance criteria.

## Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| The slice is larger than the previous one | High | Medium | Two parts, each usable on its own |
| Series rules produce wrong statuses | Medium | High: changes real history | Rule tests before the buttons exist; confirmation for bulk marking |
| Spec 0002 changes while it is finished or used | Medium | Medium | Review this draft against it before approval |
| Many episodes mean many slow writes | Medium | Medium | One season at a time, one transaction, measured on a long season |
| IGDB series data is missing or noisy | Medium | Low | The tab simply does not appear |
| A new Yamtrack version changes provider fields | Medium | Medium | All reading in `details.py`, with tests |

## Open questions

None. Answered by the owner on 2026-12-22: a new viewing starts with the previous score; an episode can be unmarked here, one viewing at a time; "Editar" also corrects the hours of games.

## References

- Mock: `docs/shelfaware/mock/Filme.dc.html`, `Jogo.dc.html`, `Serie.dc.html`, `Celular-Serie.dc.html`, `screens/`; the live version of these four was read on 2026-12-22
- `src/app/models.py`, `src/app/views.py`, `src/app/forms.py`, `src/app/helpers.py`, `src/app/providers/`, `src/users/models.py`, `src/config/settings.py`
- `src/shelfaware/`, `frontend/src/`
