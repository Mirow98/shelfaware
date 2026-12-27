# Spec 0005: Streaming history, from a list of names to the library

- **Status:** Implemented on 2026-12-23 and tried with the owner's file. In `main`; open question 1 was answered on 2026-12-26
- **Date:** 2026-12-23
- **Owner:** Project owner
- **Related:** [spec 0003](0003-details.md), [spec 0004](0004-home.md), [spec 0006](0006-netflix-file.md), [spec 0007](0007-sync-api.md), [spec 0008](0008-extension-base.md), [spec 0009](0009-extension-netflix.md), [organizacao-do-codigo.md](../organizacao-do-codigo.md)

Labels: `[Evidence: path:line]` fact from the code · `[Decision]` confirmed by the owner · `[Assumption]` inferred, not confirmed · `[Open]` waiting for the owner · `[Confirm]` needs a measurement or a human check.

## The five specs

Together they bring what was watched on streaming services into Shelfaware, without the server ever holding a password or a session of those services [Decision].

| Spec | Delivers | Needs |
|---|---|---|
| **0005** (this one) | Recognising titles and episodes, avoiding duplicates, recording, and the screen to review doubts | 0003 finished |
| [0006](0006-netflix-file.md) | Importing the file Netflix offers for download | 0005 |
| [0007](0007-sync-api.md) | The address the extension sends to, and pairing it with an account | 0005 |
| [0008](0008-extension-base.md) | The Firefox extension: project, installation, conversation with the app | 0007 |
| [0009](0009-extension-netflix.md) | Reading the Netflix history in the extension, by itself | 0008 |

The owner tries the result at three points: after 0006, after 0008 and after 0009. **0005 has nothing to use on its own**, so it is implemented and tried together with 0006. Task 1 of spec 0008 is a short probe that shows whether the extension is viable in the owner's Firefox; it comes before 0007, so nothing is built on a wrong guess.

The owner asked for this work to run beside spec 0004, on its own branch (2026-12-23) [Decision]. Both change the API, so this one keeps its endpoints in its own module, and the generated files (`openapi.yaml`, `schema.d.ts`) are generated again when the branches meet.

## Summary

Every source, a file or the extension, hands over the same simple list: "this service says this was watched on this day". This spec turns that list into viewings in the library, asks the user only about what it cannot recognise, and can take an import back.

## Problem and goal

- **Problem:** streaming services give names, not identifiers. The webhooks of Yamtrack receive TMDB, IMDB or TVDB ids and always record the current time [Evidence: src/integrations/webhooks/movie.py:98], so they cannot take a history. The importers skip a series that is already in the library, new episodes included, or delete it and create it again [Evidence: src/integrations/imports/helpers.py:58].
- **Goal:** what was watched on a service appears in the library with its real date, without duplicates and without undoing anything the user did.
- **Success:** the acceptance criteria pass with the owner's real Netflix file.

## Scope

| In scope | Out of scope (non-goals) |
|---|---|
| Movies, series and anime | Reading any service: specs 0006 and 0009 |
| Recognising the title and the episode | Games, music and books |
| Finding what is already in the library | Sending anything back to a service |
| Preview, review and undo | Scores: a "like" on the service is not a score |
| Remembering each answer | Sharing answers between users of the instance |

## Users and scenarios

1. **First import:** a history of years arrives. The user sees what was understood, answers the doubts, confirms, and the library has the dates.
2. **Every day:** two episodes arrive. They wait in the preview; the user confirms [Decision, 2026-12-27].
3. **Doubt:** a title has two possible matches. The user picks one, and every episode of it is resolved at once.
4. **Regret:** the import was a mistake and is undone as a whole.

## Requirements

### Requirement: One format for every source

The system SHALL accept viewings in one format, described under "Data", whatever the source.

#### Scenario: Little information

- **WHEN** a source sends only a name and a day
- **THEN** the viewing is accepted, and recognising works with what there is

#### Scenario: Sent again

- **WHEN** a viewing already received arrives again
- **THEN** it is counted as repeated and nothing else happens

### Requirement: Recognising the title

The system SHALL decide which title of the catalogue a name is, and SHALL ask when it is not sure.

#### Scenario: Known answer

- **WHEN** the same title of the same service was recognised or answered before
- **THEN** that answer is used, with no search

#### Scenario: In the library

- **WHEN** the name is the same as exactly one title of the user's library, of the right type
- **THEN** that title is used

#### Scenario: Sure match

- **WHEN** a search returns exactly one title whose name or original name is the same, ignoring case and accents, and the year, when known, differs by one at most
- **THEN** it is used without asking

#### Scenario: Doubt

- **WHEN** there is no such title, or more than one
- **THEN** the title goes to review with up to five candidates, and nothing of it is recorded

#### Scenario: Another language

- **WHEN** the service gives names in Portuguese and the instance uses English for TMDB
- **THEN** titles and episodes are compared in the language of the source and in the original one

### Requirement: Recognising the episode

The system SHALL find the season and episode by number when the source gives them, and by name otherwise.

#### Scenario: By number

- **WHEN** season and episode numbers were sent and exist in TMDB
- **THEN** that episode is used

#### Scenario: By name

- **WHEN** only the names of the season and episode were sent
- **THEN** the episode with that name is used, looking first in the season its label suggests and then in all of them
- **AND** a name like "Episódio 5" means number 5 of that season

#### Scenario: Not found

- **WHEN** no episode fits, or more than one does, and the next scenario does not apply
- **THEN** those episodes go to review under their series, and the ones recognised are not held back

#### Scenario: Episode unknown, anime already watched

- **WHEN** no episode fits, the user has anime enabled, and every episode already aired of the season named is completed as anime in the library
- **THEN** the viewing counts as already there: which episode it was makes no difference [Decision, 2026-12-23]
- **AND** with no season label, or one the catalogue does not have, every season must be completed
- **AND** a name of unknown kind is read as an episode of such a series only when at least two other names under it are episodes of it by name, so a movie of the same franchise is still asked about

#### Scenario: Anime

- **WHEN** the user has anime enabled and the episode has a match on MyAnimeList in the mapping Yamtrack uses
- **THEN** it is recorded as anime, as the webhooks do [Evidence: src/integrations/webhooks/tv.py:86]
- **AND** when the library already has that title as a series, it stays a series [Assumption]

### Requirement: Recording

The system SHALL record a recognised viewing once, on the date it happened. The service is taken as more truthful than what the library says: what it shows on a date the library does not have is recorded, without asking [Decision, 2026-12-23]. The date is what tells two viewings apart, so importing the same history twice counts nothing twice.

#### Scenario: New viewing

- **WHEN** the movie or episode has no viewing in the library
- **THEN** one is recorded with the date of the source
- **AND** titles not in the library are added

#### Scenario: Already there

- **WHEN** the library has a viewing of it on the same day, give or take one
- **THEN** nothing is recorded, and the existing viewing keeps its date

#### Scenario: Viewing without a date

- **WHEN** no viewing of it is within a day, and the library has one with no date
- **THEN** that viewing takes the date of the source, and no other is created [Decision, 2026-12-27]
- **AND** the preview counts it apart, as "só ganham a data"
- **AND** it moves no status, and undoing the import takes only the date back
- **AND** for an anime, an episode counted by the progress is one with no date; a completed anime with no finish date takes it from its last episode
- **AND** a finished anime counted as seen because the episode cannot be told gets no date: there is no episode to put it on

#### Scenario: Seen again

- **WHEN** the library has viewings of it, all of them dated, none within a day, later ones included [Decision, 2026-12-27]
- **OR** an earlier viewing arrives after a later one was imported, as when the complete file follows the quick one
- **THEN** one more viewing is recorded, and the preview counts it apart, as "vistos de novo"
- **AND** it moves no status

#### Scenario: Anime seen again

- **WHEN** an anime already completed is seen again
- **THEN** it counts when the viewings include its first episode, as another time through
- **AND** a single episode seen again takes one more mark of its own (spec 0021), and the counter does not move [Decision, 2026-12-27]

#### Scenario: Not finished

- **WHEN** the source says less than 80% was watched [Assumption]
- **THEN** it is kept as unfinished and not recorded, and it is replaced if the same item comes back further along
- **AND** when the source does not say how much, it counts as watched

#### Scenario: Statuses

- **WHEN** a viewing happened before the last time the status of the title was changed
- **THEN** the status stays: a series dropped in 2024 is not taken back by an episode of 2022 [Assumption]
- **AND** a later viewing changes it by the rules of spec 0003, where nothing completed is taken back

#### Scenario: Old series not finished

- **WHEN** a series enters the library by an import, incomplete, and its last viewing is more than six months old
- **THEN** it enters as "Pausado" [Decision]

### Requirement: Preview

The first import of each source SHALL wait for the user before recording anything.

#### Scenario: Summary

- **WHEN** recognising ends
- **THEN** the screen says how many movies and episodes will be recorded, how many are already there, how many need review and how many were unfinished, with the list of titles
- **AND** nothing in the library changed yet

#### Scenario: Confirming

- **WHEN** the user presses "Gravar na biblioteca"
- **THEN** what was recognised is recorded, and the doubts stay in review for whenever the user wants

#### Scenario: Later syncs

- **WHEN** the extension sends viewings after a first import was confirmed
- **THEN** they wait in the preview too: nothing is recorded that the user did not confirm, because a service may tell a date wrong [Decision, 2026-12-27]
- **AND** a later sync with nothing to record and nothing to answer closes itself
- **AND** the preview shows the dates of each title, warns of ten or more on one day, and lets one date of one title be left out of this import

### Requirement: Review

The user SHALL answer once per title, not once per viewing.

#### Scenario: Choosing

- **WHEN** the user picks a candidate, or searches the catalogue for another title
- **THEN** every viewing waiting under that name is recognised again with it, and the answer is remembered

#### Scenario: Ignoring

- **WHEN** the user ignores a title
- **THEN** its viewings, now and in future syncs, are not recorded, and the title can be found and brought back

#### Scenario: Wrong match

- **WHEN** a title was recognised as another one
- **THEN** the user can correct it from the list of the import: what was recorded under the wrong one is removed and recorded under the right one

### Requirement: Undoing an import

The user SHALL be able to undo an import as a whole.

#### Scenario: Undo

- **WHEN** the user undoes an import
- **THEN** the viewings it recorded are removed, and the titles it added leave the library when nothing else was done with them
- **AND** what the user edited after the import stays, and the screen says how many were kept

### Requirement: Progress and failures

#### Scenario: Long import

- **WHEN** thousands of viewings are being processed
- **THEN** the screen shows how far it is and can be closed, and other jobs of the instance are not held back

#### Scenario: Provider down

- **WHEN** TMDB does not answer
- **THEN** the import stops where it is, says so, and continues by itself later, with nothing recorded twice

### Non-functional requirements

- **Precision before reach:** in a sample of 100 titles of the owner's file recognised without asking, none is wrong. `[Confirm]`
- **Reach:** at least 85% of the titles of that file are recognised without asking. `[Confirm]`
- **Jobs:** at most 60 s per run, as the cover colours, because the worker runs one task at a time [Evidence: src/shelfaware/tasks.py:5].
- **Ownership:** everything is limited to the logged-in user.
- **Languages, keyboard and phone:** as in the previous specs.

## Affected modules

No Yamtrack file changes.

| Module / file | Change | Evidence | Notes |
|---|---|---|---|
| `src/shelfaware/models.py`, `migrations/` | extend | | Three tables, below |
| `src/shelfaware/streaming/intake.py` | new | | Receives viewings, discards repeated ones, runs the steps |
| `src/shelfaware/streaming/matching.py` | new | mirrors `igdb_series.py` | Title and episode; own TMDB query through Yamtrack's request function and rate limit |
| `src/shelfaware/episodes.py` | extend | `watch_released()` | Several viewings of a season at once, with their dates |
| `src/shelfaware/actions.py` | extend | `add()` | Movie and anime with a date; undoing an import. All writing stays in these two files, as the project's rule says |
| `src/shelfaware/tasks.py` | extend | `compute_cover_colors` | One job, in short runs |
| `src/shelfaware/text.py` | call | `fold()` | Comparing names |
| `src/shelfaware/api/` | extend | `urls.py` | Endpoints below |
| Yamtrack `tmdb.search` | not used | src/app/providers/tmdb.py:102 | Its results have neither year nor original name |
| Yamtrack `get_media_metadata` | call | `episodes._season_data()` | Seasons |
| Yamtrack `anime_mappings` | call | src/integrations/webhooks/anime_mappings.py | From the TVDB id that TMDB gives |
| `frontend/src/routes/sync.tsx`, `components/sync/` | new | | Screen "Sincronização" |
| `frontend/src/app/sections.ts`, `router.tsx`, `i18n/` | extend | | Path `/sincronizacao`, in the second group of the menu [Assumption] |

## Design

### Approach

```text
source ──► viewings (stored as they came)
              │  1. title     remembered answer → library → search → review
              │  2. episode   number → name → review
              │  3. library   new · already there · seen again · unfinished
              ▼
           preview (first time) ──► recording (episodes.py, actions.py)
```

What arrives is stored first and processed later by a job. A failure in the middle loses nothing, a doubt can wait for weeks, and correcting a match does not require reading the service again.

Episodes are recorded per season, in one transaction, without the automatic status changes of each save; the statuses are applied once at the end. `watch_released()` already works like this [Evidence: src/shelfaware/episodes.py].

### Decisions

| Decision | Options considered | Chosen | Why | Status |
|---|---|---|---|---|
| Where the history is read | On the server, with stored sessions / in the browser | In the browser, or from a file | No password or session of a service on the server | [Decision] |
| Processing | One intake for all / one importer per source, as in Yamtrack | One intake | Recognising titles is the hard part and is the same for all | [Assumption] |
| When in doubt | Take the best candidate / ask | Ask | A wrong title pollutes the library silently; a question is seen | [Assumption] |
| Rewatches | Record / ask / never | Record | The service knows better than a record made by hand when something was watched | [Decision] |
| Memory of answers | Per user / shared by the instance | Per user | One person's mistake must not reach another's library | [Assumption] |
| Keep what arrived | Store it / process and discard | Store it | Allows review later, correction and undo | [Assumption] |
| Search | Yamtrack's / own query | Own query | Needs year, original name and the language of the source | [Assumption] |

### Data, configuration and interfaces

**A viewing, as every source sends it:**

| Field | Required | Example |
|---|---|---|
| `kind` | yes | `movie`, `episode` or `unknown` |
| `title` | yes | "Dark" (the series, for an episode) |
| `watched_at` | yes | A moment, or only a day |
| `external_id`, `external_series_id` | no | The service's own ids |
| `year`, `season`, `episode` | no | Numbers |
| `season_name`, `episode_name` | no | "Temporada 2", "Começos e fins" |
| `progress` or `seconds_watched` | no | Percentage, or time compared with the runtime of the title |

With only a day, midday of that day in the instance's time zone is stored, so no time zone shows the day before [Assumption].

**New tables** (one migration):

- `SyncBatch(user, service, origin, state, created_at)`: one import. `origin` is `file` or `extension`.
- `StreamingTitle(user, service, external_id, name, kind, state, media_type, source, media_id, candidates)`: a title as the service names it, and what it is here. It is also the memory of answers.
- `StreamingViewing(batch, title, ..., state, entry_type, entry_id)`: one viewing as it came, its state and the record it created. Unique per user, service, item and day.

**API**, under `/api/shelfaware/v1/sync/`, for the logged-in browser:

| Call | Purpose |
|---|---|
| `GET batches/`, `GET batches/{id}/` | Imports, with state, progress and numbers |
| `POST batches/{id}/confirm/` | Record what was recognised |
| `DELETE batches/{id}/` | Undo |
| `GET review/` | Titles and episodes with doubts, and what is ignored |
| `POST titles/{id}/` | Choose the title, ignore it or correct it |
| `POST viewings/` | Answer about episodes, one or many |
| `DELETE data/` | Erase everything received, keeping the library |

### Errors and edge cases

| Case | Behaviour |
|---|---|
| Movie "Na fila" or "Em andamento" | Completed on the date of the viewing |
| Date in the future, or before 1998 | Refused and counted as invalid |
| Series on Netflix split in parts, or numbered differently | Found by the name of the episode; otherwise review |
| Title in TMDB as a movie and on the service as an episode (specials, anthologies) | Review, where the user may choose either type |
| Same title twice in one import, two days or more apart | Each one is a viewing |
| Two imports waiting in preview, then both confirmed | Compared again when recording, so nothing counts twice |
| Media type disabled in Yamtrack | Not recorded, and the summary says how many |
| Title deleted from the library by the user after an import | Not added again by the same viewings |
| Import running and another arrives | Waits its turn |

## Security and privacy

- The history says what a person watches and when. It is visible only to that user, and logs carry counts, never names.
- TMDB receives the names searched, from the server, as in any search of the catalogue.
- Jobs receive only the id of the import: Celery stores the arguments of tasks in the database for seven days [Evidence: src/config/settings.py:548].

## Rollout and compatibility

- One migration adding three tables. Rolling back the image leaves them unused, and what was recorded are ordinary viewings.
- "Seu mês" of spec 0004 counts movies and episodes on their dates, so an import fills past months, as intended. For anime it counts the day the progress was recorded; the import records it with the date of the viewing, as the Simkl importer does with `_history_date` [Evidence: src/integrations/imports/simkl.py].
- Recommended before the first real import: a backup of the database, besides the undo.

## Acceptance criteria

- [x] Nothing changes in the library before the first confirmation (automated test).
- [x] Importing the same thing twice changes nothing the second time (automated test).
- [x] Viewings, dates, notes and statuses that existed before are the same after an import, except the changes listed under "Recording" (automated test).
- [x] One answer resolves every viewing of a title and is remembered.
- [x] Undoing returns the library to what it was, except for later edits (automated test).
- [x] Two users cannot see each other's history, answers or imports (automated test).
- [ ] With the owner's file, precision and reach are met.
- [ ] Tests, type check, build and image pass.

## Tasks

One commit each.

1. Tables and intake: storing, repeated viewings, states. **Verify:** tests with repeated, invalid and two-user lists.
2. Recognising titles. **Verify:** tests with TMDB mocked: same name with other year, translated, two equal names, none.
3. Recognising episodes and anime. **Verify:** tests by number, by name, by "Episódio 5", split seasons, anime mapped and not mapped.
4. Recording and statuses. **Verify:** tests for each scenario of "Recording"; the tests of spec 0003 still pass.
5. Job, continuation after failure, undo. **Verify:** test that stops the provider halfway; undo with and without later edits.
6. API and the screen with progress, preview, review and undo. **Verify:** component tests; keyboard; screenshots at 390 and 1440 px.

Spec 0006 follows, and both are tried together.

## As implemented

Where the code differs from the design above, or says more than it:

- **Names** are compared ignoring case, accents and punctuation (`streaming/names.py`).
- **Library first:** the same name and kind among the TMDB titles of the user; when the source gives a year, it must differ by one at most.
- **Languages** are asked in this order: the service's, the instance's, English. The search stops at the first one with an exact name.
- **Anime:** the mapping by TMDB numbering (`tmdb_show`) is tried first, then TVDB (`tvdb_show`).
- **Tables** hold more than listed: the match shown on screen (`matched_title`, `matched_year`, `image`), the language of the batch, and `changes`, the log that undo reads.
- **API names:** a batch has `stage`, a title has `match` and `named_kind`, so the enums of the other screens keep their names.
- **One more call:** `GET sync/search/?media=movie|tv&q=&language=`. Yamtrack's search gives no year, and two titles of one name cannot be told apart without it.
- **Undo** also erases the stored viewings of that import, so the same file can be imported again. The answers about titles are kept.
- **A title TMDB no longer has** goes to review instead of stopping the import.
- **Episode names differ:** Netflix and TMDB often translate them differently, and neither history file of Netflix has a season or episode number. MyAnimeList has no episode names, so it cannot help to find one; what it does say is what the user already completed. A series not watched yet with other names still goes to review; reading numbers from Netflix itself is left to spec 0009.
- **Calendar:** after an import, only the titles new to the library are asked about. A reload of the whole library kept the one worker busy for minutes, and answers waited behind it.
- **The screen** warns about abandoned titles in every file import: a batch does not say which of the two formats it came from.

## Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Something marked by hand with an earlier date becomes two viewings, such as a season marked with the days it aired | Medium | Medium | The preview counts what is seen again; the import can be undone |
| Too many doubts, and the review is abandoned | Medium | High | One answer per title, most watched first; reach measured with the real file |
| A wrong match goes unnoticed | Low | High | Only exact names are accepted; preview, correction and undo |
| TMDB limits make the first import slow | Medium | Low | One search per title and one request per season; the screen can be closed |
| Statuses change in a way the owner does not expect | Medium | Medium | Preview lists the titles whose status will change |

## Open questions

None.

Answered on 2026-12-26: a series left halfway years ago enters as "Pausado", so that "Continuar" is not flooded with old series.

Answered on 2026-12-23: rewatches are recorded without asking, whatever the source.

Changed by [spec 0007](0007-sync-api.md), for what comes from the extension only: its first sync waits in preview even when a file was imported before, and what an undone import of it received is kept, so that the next sync does not record it again.

## Later

Left by the owner for a later round (2026-12-23); none is needed to use what is built.

- **A season seen whole, told by counting:** when the file has, under one season or series, as many different episodes as the season has, record all of it with no names needed. The date of each episode would come from the order of the file. It would spare most questions about an anime not yet in the library whose names differ.
- **Numbers from Netflix itself:** neither history file has them; the probe of spec 0008 showed that the extension can read them. How far to trust them is in [spec 0009](0009-extension-netflix.md).

## References

- `src/shelfaware/episodes.py`, `actions.py`, `igdb_series.py`, `src/integrations/webhooks/`, `src/integrations/imports/helpers.py`
