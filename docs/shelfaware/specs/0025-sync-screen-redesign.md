# Spec 0025: Sincronização, redesigned

- **Status:** Built on 2026-12-27 (parts A to D), in `main` and on the instance the same day; validated by the owner on 2026-12-28
- **Date:** 2026-12-27
- **Owner:** Project owner
- **Related:** [spec 0018](0018-sync-screen.md) (the screen this replaces), [spec 0005](0005-streaming-intake.md) (recognition and review), [spec 0007](0007-sync-api.md), [spec 0009](0009-extension-netflix.md), [spec 0020](0020-anime-seasons-one-card.md), [spec 0021](0021-anime-episodes.md), [spec 0023](0023-letterboxd.md), [spec 0024](0024-music.md) (part C adds a Spotify card), mockup approved on 2026-12-27: <https://claude.ai/artifact/JSJQUPAnK3cjY2v9pD4Eht>

Labels: `[Evidence: path:line]` fact from the code · `[Decision]` confirmed by the owner · `[Assumption]` inferred, not confirmed · `[Open]` not decided · `[Confirm]` needs a measurement or a human check.

## Summary

"Sincronização" gets media filters, cards of one shape with tabbed panels, one history with status badges, and a review window for each import. In the review, the episode is chosen from a list with pictures, with a suggestion ready, and may belong to another series or anime.

## Problem and goal

- **Problem:** the owner finds the screen very bad. All cards show at once [Evidence: frontend/src/components/sync/ServiceGrid.tsx:240]; the Letterboxd panel stacks import and export [Evidence: frontend/src/components/sync/LetterboxdPanel.tsx:192]; imports are plain text lines [Evidence: frontend/src/components/sync/History.tsx:16]; doubts of every import are in one block, and an episode is answered by typing two numbers [Evidence: frontend/src/components/sync/Review.tsx:128].
- **Goal:** find a service, see what happened and what waits, and answer a doubt by recognising the episode instead of knowing its numbers.
- **Success:** the owner reviews a real import without looking up a season or episode number elsewhere.

## Scope

| In scope | Out of scope (non-goals) |
|---|---|
| Media chips, cards, tabs in the panels [Decision] | New sources; the Spotify card (spec 0024, part C) |
| Export of the Yamtrack CSV from the screen [Decision, in the mockup] | Changing what the CSV holds: it has no anime episode marks (spec 0021) |
| One history, kept by us, with badges [Decision] | Undo, title lists and counts for Yamtrack's imports [Decision] |
| Review window per import [Decision] | Changing how a title is chosen among candidates |
| Episode picker for doubts, and for the preview before recording [Decision] | Swapping an episode of an import already recorded [Decision] |
| Remembering another series or anime as a suggestion [Decision] | Automatic matching: what is recognised today stays as it is |

Yamtrack's code is not changed (spec 0018).

## Users and scenarios

1. The owner marks "Jogos" and sees Steam, HowLongToBeat and the CSV.
2. They open Letterboxd and pick "Exportar".
3. A strip says one import waits to be checked and five items wait for an answer.
4. In the history, a Netflix import shows "4 para revisar"; the window walks the four, one at a time.
5. Crunchyroll reported an episode with no season: they pick it by name from another anime of the same story.

## Requirements

### Requirement: Filtering by media

The screen SHALL offer chips for Todos, Filmes, Séries, Animes, Mangás, Jogos and Livros, several at once, filtering the service cards only.

| Service | Media |
|---|---|
| Netflix, Trakt, IMDb | Filmes, Séries |
| Letterboxd | Filmes |
| Crunchyroll | Animes |
| SIMKL | Filmes, Séries, Animes |
| MyAnimeList, AniList, Kitsu | Animes, Mangás |
| Steam, HowLongToBeat | Jogos |
| Goodreads | Livros |
| CSV do Yamtrack | all |

#### Scenario: Two chips
- **WHEN** "Jogos" and "Livros" are on
- **THEN** only Steam, HowLongToBeat, Goodreads and CSV do Yamtrack show

#### Scenario: Back to all
- **WHEN** the user picks "Todos", or turns off the last chip
- **THEN** every card shows

#### Scenario: Media turned off
- **WHEN** the user has a media type disabled
- **THEN** its chip is not offered [Assumption]

### Requirement: Cards and panels

Each card SHALL show icon, name, what it brings, a state badge with icon and colour, and its action. A panel with more than one way or part SHALL use tabs.

| Panel | Tabs |
|---|---|
| Netflix | Extensão, Arquivo |
| Letterboxd | Importar, Exportar |
| Steam | Conta, Lista de desejos |
| Trakt | Usuário, Entrar na conta, Arquivo |
| AniList | Usuário, Entrar na conta |
| CSV do Yamtrack | Importar, Exportar |
| Others | none |

Letterboxd and CSV cards have two buttons, "Importar" and "Exportar", each opening its tab.

#### Scenario: Export button
- **WHEN** the user presses "Exportar" on Letterboxd
- **THEN** the panel opens on the export tab

#### Scenario: Letterboxd export
- **WHEN** that tab is open
- **THEN** it lists the files with their counts, the options, and the notices folded under "avisos"; the warning that Letterboxd cannot undo stays in view

#### Scenario: Yamtrack CSV export
- **WHEN** the user presses "Baixar o CSV"
- **THEN** the file of `export/csv` downloads [Evidence: src/integrations/urls.py:38] `[Confirm]` through the proxy of the instance

### Requirement: What is waiting

A strip above the cards SHALL say how many imports wait to be checked and how many items wait for an answer, with a way to each. It is absent when nothing waits.

#### Scenario: Old import with doubts
- **WHEN** an import with doubts is older than the list shows
- **THEN** it is counted and listed all the same

### Requirement: History

One section SHALL list, newest first, the imports of the streaming services and of Yamtrack, with tabs "Histórico", "Agendadas" and "Ignorados" [Decision].

| Badge | Streaming import | Yamtrack import |
|---|---|---|
| Em andamento | receiving, recognising, recording, undoing | waiting, running |
| Falta conferir | preview | – |
| Concluída | done | done |
| Com avisos | done with unreadable or undated lines [Assumption] | done with warnings |
| Falhou | – | failed |
| Desfeita | undone | – |

A streaming row expands to its counts, "Ver os títulos" and "Desfazer" (or "Restaurar"). A Yamtrack row expands to Yamtrack's text, in English. A failed one offers "Tentar de novo", which opens the panel of its source [Assumption].

#### Scenario: In progress
- **WHEN** a streaming import is running
- **THEN** its row shows the progress, updated without reloading

#### Scenario: Waiting for a provider
- **WHEN** TMDB does not answer
- **THEN** the row stays "Em andamento" and says it will go on by itself

#### Scenario: Long history
- **WHEN** there are more imports than the first page
- **THEN** "Ver mais" shows the older ones [Assumption: 20 at a time]

### Requirement: Keeping Yamtrack's results

The system SHALL keep each Yamtrack import of a user beyond the 7 days Celery keeps it [Decision; Evidence: src/config/settings.py:551]: source, date, state, summary and warnings. It SHALL NOT keep the arguments of the task, which may hold tokens or file contents.

#### Scenario: A week later
- **WHEN** an import ran 30 days ago
- **THEN** it is still in the history with its text

#### Scenario: At the update
- **WHEN** the instance is updated
- **THEN** the results Celery still holds are copied in

### Requirement: Review per import

A row with doubts SHALL show a second badge, "N para revisar", that opens a window with that import's doubts: a list on the left (titles, then episodes), the question on the right. On a phone, one at a time with previous and next.

#### Scenario: Answering a title
- **WHEN** the user presses "É este"
- **THEN** it is saved at once and the next open item shows

#### Scenario: One title in two imports
- **WHEN** a title in doubt came in two imports
- **THEN** both count it, and one answer clears both

#### Scenario: Closing half way
- **WHEN** the user closes after two of four
- **THEN** the two answers stay and the badge says 2

#### Scenario: Ignored
- **WHEN** a title is ignored
- **THEN** it is in "Ignorados", with "Restaurar"

### Requirement: Choosing an episode

For each viewing the system SHALL show what the service said and, when there is one, a suggested episode with picture, name, series or anime, number and the reason. The reasons, in order of preference, are: chosen before, same name, same air date, same number. A reason counts only when it points to a single episode. With none, the row asks "Qual episódio foi?".

Suggestions SHALL NOT be recorded without the user's confirmation, and SHALL NOT change what is recognised automatically (spec 0009: name before number, otherwise review).

#### Scenario: All suggestions right
- **WHEN** every row has an episode and the user presses "Confirmar N episódios"
- **THEN** all are saved

#### Scenario: One unanswered
- **WHEN** a row has no episode
- **THEN** the button says how many are missing and is off

#### Scenario: Picking
- **WHEN** the user presses "Trocar" or "Escolher"
- **THEN** a list of episodes opens with pictures and a search by name or number, with chips for the seasons and related anime, and "Outra série ou anime"

#### Scenario: Following the order
- **WHEN** an episode is picked with "Seguir a ordem nos próximos" on
- **THEN** the following unanswered rows take the next episodes of that season, in the order of viewing, and stop at its end [Assumption]

#### Scenario: Leaving one out
- **WHEN** the user presses "Não gravar este"
- **THEN** that viewing is not recorded and the others are not affected

#### Scenario: No list
- **WHEN** the provider has no episodes, or does not answer
- **THEN** the row says so and can be left out or answered later

#### Scenario: Anime without TVDB
- **WHEN** an anime is not in the TVDB map
- **THEN** its episodes show by number, with no name or picture

### Requirement: The pick of one viewing

A pick SHALL apply to that viewing only, and SHALL win over what the title was recognised as, a series already in the library included [Assumption]. Anime SHALL not be offered when the user has anime off.

#### Scenario: Two anime under one name
- **WHEN** three viewings of one title are picked in three anime
- **THEN** each anime gets its own episode

#### Scenario: In the preview
- **WHEN** an import is not yet recorded
- **THEN** recognised episodes can be swapped too, and nothing is written until "Conferir e gravar"

#### Scenario: Import already recorded
- **WHEN** doubts of a recorded import are confirmed
- **THEN** they are recorded right away; the button is the confirmation [Assumption]

#### Scenario: Undo
- **WHEN** an import with picks is undone
- **THEN** what it recorded on each target is taken back, and later edits stay

#### Scenario: The title is corrected
- **WHEN** the user says the title is another one
- **THEN** the picks of its viewings and its remembered choice are dropped [Assumption]

### Requirement: Remembering the choice

When a pick points away from the title's own series, the system SHALL remember it for that title and service season, and offer it later as a suggestion [Decision]. It is never applied by itself.

#### Scenario: Next episode
- **WHEN** a later sync brings episode 2 of a season whose episode 1 was picked in another anime
- **THEN** it waits for review, suggesting episode 2 of that anime with "Escolhido antes"

This holds even when the number also exists in the title's own series, which today would be recorded without asking. So every new episode of such a season waits for one confirmation [Decision, 2026-12-27].

#### Scenario: Changing back
- **WHEN** the user picks the title's own series for that season
- **THEN** the memory is dropped

### Non-functional requirements

- **Width:** usable at 360, 800 and 1440 px, as in the mockup.
- **Access:** chips say whether they are on; tabs and the windows work by keyboard; a badge never tells by colour alone.
- **Speed:** the history does not ask the database once per row beyond what it does today. Time of the review of a few hundred viewings `[Confirm]`.
- **Reading:** opening the picker SHALL not change the library.

## Affected modules

| Module / file | Change | Evidence | Notes |
|---|---|---|---|
| `frontend/src/routes/sync.tsx` | extend | frontend/src/routes/sync.tsx:126-160 | Strip instead of the single "current" card; `?review=<batch>` |
| `components/sync/ServiceGrid.tsx`, `services.ts`, `panels.ts` | extend | ServiceGrid.tsx:207-253, services.ts:6-18 | `Brings` is too coarse for the chips: add a media list |
| `components/sync/ImportPanel.tsx`, `LetterboxdPanel.tsx`, `SteamPanel.tsx`, `UploadCard.tsx`, `Connections.tsx` | UI | ImportPanel.tsx | Methods become tabs |
| `components/sync/History.tsx`, `Scheduled.tsx` | rewrite | History.tsx:65-76 | Badges, expanding, tabs; "erase received data" stays here |
| `components/sync/Review.tsx`, `ChooseTitle.tsx` | rewrite | Review.tsx:128-253 | Window; picker replaces the number fields |
| `components/sync/Summary.tsx`, `TitleList.tsx` | extend | Summary.tsx:139 | "Revisar" opens the window; "Ver episódios" in the preview |
| `frontend/src/i18n/{pt-BR,en}.ts`, generated `schema.d.ts` (front and extension) | extend | | `npm run gen:api` |
| `src/shelfaware/models.py`, migration 0031+ | new | models.py:392-440 | Pick fields, remembered choice, import record |
| `src/shelfaware/signals.py` | extend | signals.py:51-67 | Copy each Yamtrack result when it is saved |
| `src/shelfaware/api/sync.py`, `api/imports.py` | extend | api/sync.py:315-330; api/imports.py:148-163 | Review and suggestions per batch; history from our table |
| `src/shelfaware/streaming/summary.py` | extend | summary.py:218-241 | Review filtered by batch |
| `src/shelfaware/streaming/processing.py` | extend | processing.py:61-164 | A pick decides the target |
| `src/shelfaware/streaming/decisions.py` | extend | decisions.py:71-95, 147-164, 201-213 | Answers with a target; preview swaps |
| `src/shelfaware/streaming/matching.py` | extend | matching.py:299-459 | Candidates with a reason |
| `src/shelfaware/streaming/tmdb_data.py` | extend | tmdb_data.py:90-138 | Keep the still; new cache key |
| `src/shelfaware/anime_episodes.py` | extend | anime_episodes.py:93-103 | A read-only list: today it writes marks on read |
| `extension/src/api.ts` | none | | Its routes and `/app/sincronizacao` stay [Assumption] |
| Tests: `test_streaming_api.py`, `test_streaming_recording.py`, `test_imports.py`, `sync.test.tsx`, `imports.test.tsx`, `letterboxd.test.tsx`, `steam.test.tsx` | test | | |

## Design

### Approach

The screen keeps its address parameters (`service`, `batch`, `login`) and gains `review`. The review window mirrors the per-batch routes of the preview (`batches/{id}/...`) and uses the `DialogPanel` and Radix tabs already in the app.

### Decisions

| Decision | Options considered | Chosen | Why | Status |
|---|---|---|---|---|
| Where the tabs are | In the card / in the panel | Panel | The content does not fit a card | [Decision, mockup] |
| Yamtrack rows | Read Celery as today / our own table | Our table | The history outlives 7 days | [Decision] |
| Filling that table | Copy on `post_save` of `TaskResult` / copy when read / periodic job | On save | Nothing is lost if the screen is not opened | [Assumption] `[Confirm]` the worker saves through the ORM |
| Which viewings can be picked | Doubts only / doubts and preview | Doubts and preview | A wrong recognition can be fixed before recording | [Decision] |
| Where a pick is stored | Reuse `season`/`episode`/`answered` / new fields on the viewing | New fields | The service's numbers are kept, and numbers never go to the wrong series | [Assumption] |
| Where the memory is | Derived from past viewings / own table | Own table | Undoing a file deletes its viewings [Evidence: src/shelfaware/streaming/decisions.py:216-228] | [Assumption] |
| Suggestions | Stored at recognition / computed when asked | When asked | No stale data; the provider answers are cached | [Assumption] |
| CSV export | New API / link to `export/csv` | Link | It already exists | [Assumption] |

### Data, configuration and interfaces

- **`StreamingViewing`:** `picked_source` (`tmdb`/`mal`, empty by default), `picked_media_id`, `picked_season` (empty for anime), `picked_episode`. `_again` and `restore` keep them. When set, `resolve()` takes the target from them, then applies the finished-percentage and disabled-type checks. Rows already answered with `answered=True` keep working as today.
- **`EpisodeChoice`** (new): user's `StreamingTitle`, service season (name, else number), target (`source`, `media_id`, `season`), `offset` between the service's number and the target's. One per title and season. Erased with "erase received data".
- **`ImportRecord`** (new): user, task id (unique), source, date, state, summary, warnings. Updated on each change of the task. Kept until the account is deleted [Assumption].
- **API:**
  - `GET batches/{id}/review/`: the doubts of one import, titles and episodes.
  - `GET batches/{id}/titles/{title}/viewings/`: each viewing with its current or suggested episode and the reason.
  - `GET episodes/?source=&media_id=&season=`: the list of the picker, plus the seasons and related anime to offer. Search for another one reuses the catalogue search, with anime added from MyAnimeList.
  - `POST viewings/answer/` accepts a list of `{id, source, media_id, season, episode}` or `skip`. In a preview, recognised viewings are accepted too.
  - `GET imports/history/`: paged, ours. `batches/` pages too and always includes those waiting.
- **Related anime offered:** those the mapping links to the seasons of the series, and the others of their group (spec 0020) [Assumption].

### Errors and edge cases

- Provider down while listing or suggesting: 503; the window shows the rows without suggestion and offers to try again.
- An answer for an import that left the preview meanwhile: 409, and the window reloads.
- A picked episode that no longer exists: the viewing goes back to review.
- A viewing in review for another reason (odd data set aside) has no episode list: it can only be left out [Evidence: src/shelfaware/streaming/processing.py:572-585].
- Two viewings of one day picked onto one episode count once, as today [Evidence: src/shelfaware/streaming/processing.py:292-345].

## Security and privacy

Every new route is limited to the logged-in user. `ImportRecord` holds no task arguments. Stills come only from the TMDB and TVDB picture hosts already allowed. New outgoing calls are searches and episode lists at providers the app already uses.

## Rollout and compatibility

Migrations only add tables and columns; old code ignores them, so rolling back is restoring the previous image. The one data step copies the results Celery still holds. Parts A to D are delivered in order, each usable alone.

## Acceptance criteria

- [x] Chips filter the cards as in the table, several at once.
- [x] Every card has a state badge; the panels have the tabs listed.
- [x] The Yamtrack CSV downloads from the screen.
- [x] The history shows both kinds of import with badges, older than 7 days included.
- [x] A review window shows only its import's doubts.
- [x] An episode can be picked by name, from another anime, and is recorded there only.
- [x] Undo of that import takes it back.
- [x] A later episode of that season waits, with the choice suggested.
- [x] No suggestion is recorded without confirmation.

## Tasks

**A. Screen and panels (front only)**
1. Chips and cards with badges - **Verify:** front tests; browser at 360, 800, 1440 px.
2. Tabs in the panels, Letterboxd tidied, CSV export - **Verify:** front tests; one real download on a scratch copy.

**B. History**
3. `ImportRecord`, the copy on save and the first copy - **Verify:** tests with a faked task in each state; one real import on a scratch copy.
4. History with badges, tabs, "Ver mais", and the strip - **Verify:** front tests for each badge.

**C. Review per import**
5. API of the doubts of a batch - **Verify:** tests with one title in two batches.
6. The window, with title doubts and today's number fields - **Verify:** front tests; keyboard and phone width.

**D. Episode picker**
7. Pick fields, `resolve`, answers, undo - **Verify:** tests for series to anime, three anime under one title, undo, restore, correction of the title.
8. Suggestions and episode lists - **Verify:** tests with faked TMDB and TVDB, one per reason and the no-answer case; no library write on read.
9. Remembered choice - **Verify:** a later sync waits and suggests; picking back forgets.
10. Picker in the window and in the preview - **Verify:** front tests; a real import of the owner on a copy of the data.

## As built (2026-12-27)

**Checked** with the server, front and extension tests, and in Chromium at 360, 800 and 1440 px on a scratch copy of the owner's data with a real worker: CSV downloaded and imported back, a Netflix preview with six doubts answered by suggestion, recorded and undone, and another anime found by search and listed. The CSV was not downloaded through the instance's proxy, and the time of a review with hundreds of viewings was not measured. The owner used it on the instance and validated it on 2026-12-28.

**Differences and additions:**

- The episode list opens on the season the service named ("Volume 4"), when there is no suggestion.
- "Same name" also reads the names in the screen's language. A Netflix file in Portuguese is read as `pt`, which TMDB answers in European Portuguese, so none of six real episodes matched. **Recognition is unchanged** and still asks in `pt`.
- A finished anime is "already in the library" with no episode to point at: its row says so, with no suggestion.
- A Yamtrack import still waiting or running after a day is shown as failed.
- "Com avisos" for a streaming import means lines it could not read.
- Correcting a title now also records again what other titles had put on the same anime or movie (first risk below).
- The API still takes the old answer by season and episode numbers; the screen no longer uses it.

## Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| A pick survives where it should not and records on the wrong series | Medium | High | Own fields; tests for correct, undo and restore |
| Correcting one title removes entries another title recorded on the same target, more likely with picks [Evidence: src/shelfaware/streaming/decisions.py:104-143] | Medium | High | Take out by the records of this title's viewings; test with two titles on one anime |
| A wrong suggestion confirmed in one click | Medium | Medium | Reason shown; single candidate only; undo |
| The remembered choice makes every new episode ask | High | Low | One click confirms; accepted |
| A new Yamtrack version changes task names or result text | Low | Medium | Tests pin names; unknown text is shown as it is |

## Open questions

None. Answered on 2026-12-27:

1. A season with a remembered choice waits for one confirmation on every new episode.
2. "Ignorados" is a third tab of the history.
3. "Erase received data" does not erase the history of Yamtrack's imports.

## References

Specs 0005, 0007, 0009, 0018, 0020, 0021, 0023, 0024; `src/shelfaware/streaming/`, `src/shelfaware/api/sync.py`, `api/imports.py`, `src/users/helpers.py`, `frontend/src/components/sync/`.
