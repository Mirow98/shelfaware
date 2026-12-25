# Spec 0014: Statuses for the queue, what is owned and what is wanted

- **Status:** Approved by the owner on 2026-12-25 and built on `feat/statuses`. In `main` and on the instance. **Changed the same day after use: see "One status for what is wanted"**
- **Date:** 2026-12-25
- **Owner:** Project owner
- **Related:** [spec 0002](0002-library.md) (statuses, filters), [spec 0004](0004-home.md) (Início), [spec 0011](0011-discover.md) (Descobrir), [spec 0012](0012-usability.md) (status icons, platforms), [spec 0015](0015-steam.md) (Steam). Number 0013 is kept for the genre, year and platform filters

Labels: `[Evidence: path:line]` fact from the code · `[Decision]` confirmed by the owner · `[Assumption]` inferred, not confirmed · `[Open]` waiting for the owner · `[Confirm]` needs a measurement or a human check.

## One status for what is wanted (2026-12-25)

This section wins over what follows it. After using them, the owner found that the queue and the wanted status say the same, "I mean to watch it", and kept only "Adquirido" apart [Decision].

| Status | Means | In Yamtrack |
|---|---|---|
| Quero assistir / jogar / ler ("Desejado" with every media mixed) | I mean to, whether or not I have it | Planning |
| Adquirido, every media | I have it, with no plan for now | Planning, with a record of ours |

- What was in the queue and what was wanted are now one. Migration `shelfaware.0015` deletes the "wanted" records and nothing else; no title changes.
- Suggestions, "Decidir por mim", the film shelf of Início and the calendar read what is wanted. The draw can still look into what is owned.
- "Arrumar a fila" is now "Separar os nunca jogados". What Steam brings and was never played still comes in as "Adquirido".
- Once started or finished, a title no longer says it is owned: this is not an inventory of the collection. That would need a mark of its own.

## Summary

"Na fila" means two things today: "this is next" and "some day, maybe". And nothing says whether something is already at home. This spec adds two statuses beside the queue, for every media, without changing Yamtrack's own.

## Problem and goal

- **Problem:** three situations share one status: a game bought and never opened, a film kept for some day, and the one to watch next. Most of it comes from the Steam import, which gives every game never played the status `Planning` [Evidence: src/integrations/imports/steam.py:292]. In the owner's library that is about four in ten games.
- **Consequence:** whatever reads the queue is diluted: Descobrir's "Da fila" and "Decidir por mim" [Evidence: src/shelfaware/discover.py:418], the film queue of Início [Evidence: src/shelfaware/home.py:133], "Entrou em Quero ver" in Calendário [Evidence: src/shelfaware/agenda.py:370].
- **Goal:** the queue has only what the owner means to start soon, and "do I have it?" has an answer.
- **Success:** the owner opens "Na fila" and recognises every title as a plan.

## The statuses

The owner chose new statuses, and not a mark kept apart from the status [Decision].

| Status | Means | Name shown |
|---|---|---|
| Na fila | What comes next | as today |
| **New** | At home, with no plan yet | "Adquirido", every media [Decision] |
| **New** | Wanted, not yet at hand | By media [Decision]: "Quero assistir" (films, series, anime), "Quero jogar" (games, board games), "Quero ler" (books, manga, comics). With every media mixed: "Desejado" [Assumption] |
| Em andamento, Pausado, Concluído, Abandonado | | as today |

| Case | Status |
|---|---|
| Game bought, no plan to play | Adquirido |
| Bought, is the next one | Na fila |
| Game not bought | Quero jogar |
| Film for some day | Quero assistir |

A title has one status. So once something is started or finished it no longer says whether it is owned [Decision], as a consequence of the choice above.

## Scope

| In scope | Out of scope (non-goals) |
|---|---|
| Two new statuses, for every media type | Changing Yamtrack's own statuses or screens |
| Moving titles between the queue and the new statuses, one by one and many at once | Knowing that a finished title is owned |
| Sorting out what the Steam import put in the queue | Reading the Steam wishlist: spec 0015 |
| Filters and extra shelves for both | Prices, sales and stores |
| | An order set by hand inside the queue [Open] |

## Users and scenarios

1. **Cleaning up:** the owner opens the queue, chooses "Arrumar a fila", and all the games never played go to "Adquirido" at once; they put back the few they want next.
2. **Adding:** finds a film on Descobrir and keeps it as "Quero assistir", without it becoming the next one.
3. **Choosing:** "Decidir por mim" draws from the queue, and can be told to look further.
4. **Wishing:** marks a game as "Quero jogar", and later opens the shelf with all of them.

## Requirements

### Requirement: The two statuses

A title SHALL be able to be "Adquirido" or wanted ("Quero assistir", "Quero jogar", "Quero ler"): in the library, not started, out of the queue.

#### Scenario: Choosing
- **WHEN** the user opens any menu of statuses
- **THEN** both are offered after "Na fila", each with its own icon, with the name of that media
- **AND** choosing one offers "Desfazer"

#### Scenario: In Yamtrack
- **WHEN** such a title is opened on Yamtrack's screens
- **THEN** it shows as "Planning", as today

#### Scenario: Changed elsewhere
- **WHEN** it gets another status, here, in Yamtrack or by an import
- **THEN** it is no longer either of the two
- **AND** going back to "Planning" later puts it in the queue

#### Scenario: Leaving the library
- **WHEN** the title is removed from the library
- **THEN** its status goes with it

### Requirement: The queue is a plan

Início, Descobrir, "Decidir por mim" and "Entrou em Quero ver" SHALL read only the queue.

#### Scenario: Too short
- **WHEN** "Decidir por mim" finds nothing in the queue for the time chosen
- **THEN** it offers to look into "Adquirido" and the wanted ones

#### Scenario: Releases
- **WHEN** a wanted title is about to be released
- **THEN** it still shows in Calendário and "Próximos lançamentos" [Assumption]

### Requirement: Suggestions are kept as wanted

The button that keeps a suggestion ("Descobrir", ranking, related titles) SHALL give the wanted status, named by media, and not the queue [Decision].

#### Scenario: Keeping a suggestion
- **WHEN** the user presses "Quero assistir" on a film suggested
- **THEN** it is in the library as wanted, and the queue does not change

### Requirement: Sorting out the queue

The queue SHALL offer to move many titles to "Adquirido" at once.

#### Scenario: Games never played
- **WHEN** the user confirms moving the imported games never played
- **THEN** the number moved is the number announced, and "Desfazer" brings all back

#### Scenario: Next imports
- **WHEN** a Steam import adds a game never played
- **THEN** it comes in as "Adquirido", not in the queue

### Requirement: Finding them

Biblioteca SHALL filter by each status, and "Personalizar" SHALL offer a shelf for each of the two new ones.

### Non-functional requirements

- **Upstream:** no change to Yamtrack's tables or code.
- **Speed:** the library answers as fast as today, with the statuses read in one query for the page [Confirm].
- **Accessibility and size:** as in spec 0012.

## Affected modules

| Module | Change | Evidence |
|---|---|---|
| `src/shelfaware/models.py` | One new table | mirrors `Favorite` |
| `src/shelfaware/library.py` | The status shown, filters, counts | `describe`, `_marks` |
| `src/shelfaware/actions.py` | Writing the status, and moving many | `change`, `set_favorite` |
| `src/shelfaware/{discover,home,agenda,stats}.py` | Reading the queue without the two new ones | discover.py:418, home.py:133, agenda.py:370, stats.py:478 |
| `src/shelfaware/states.py` (new), `signals.py`, `tasks.py` | The rules of the two statuses; forgetting one when the status changes, giving "Adquirido" to what Steam brings, and a clean-up every 5 minutes for bulk writes | imports write in bulk, and bulk writes send no signal |
| `frontend/src/routes/library-search.ts`, `components/title/statusIcons.ts` | The two new states, named by media | library-search.ts:7 |
| Menus that offer a status | Two more options | `StatusMenu`, `StatusPicker`, `AddMenu` |

## Design

### Decisions

| Topic | Options | Choice | Reason | Status |
|---|---|---|---|---|
| Statuses or a separate mark | New statuses / status plus an ownership mark | New statuses | The owner sees one way of saying where a title is | [Decision] |
| Name for what is owned | Guardado / Adquirido | Adquirido | | [Decision] |
| Media | Games only / every media | Every media | | [Decision] |
| Name for what is wanted | One name / by media | By media | "Quero comprar" says little of a film | [Decision] |
| Where the status is stored | A. new values in Yamtrack's `Status` / B. our own record on a `Planning` title | B | A changes a list used by every media table, by imports and by user preferences [Evidence: src/app/models.py:771; src/users/models.py:52], so each new version could conflict, and Yamtrack's screens would not know it | [Assumption] |
| Status changed by an import | A. signal / B. the record only counts while the status is `Planning` / C. B plus a clean-up | C | A does not see bulk writes; B alone would bring an old record back | [Assumption] |
| "Quero ver" in Descobrir and "Pôr na fila" on related titles | Keep going to the queue / go to wanted | Wanted, named by media | With "Na fila" meaning "next", a suggestion is rather a wish | [Decision] |
| What Steam brings | Hook into Yamtrack's importer / look before and after its task | Before and after the Celery task | No change to Yamtrack; games already there keep their status | [Assumption] |

### Data

`TitleState`: user, item, `Owned` or `Wanted`, when. The API shows these two as statuses; Yamtrack's entry stays `Planning`.

### Errors and edge cases

| Case | Behaviour |
|---|---|
| More than one entry for the title | The record is about the title, and counts while the latest entry is `Planning` |
| Started from the quick button | It becomes "Em andamento" and the record goes away; "Desfazer" brings it back |
| "Desfazer" after the title changed elsewhere | That title is skipped, and the notice says how many came back |
| Added to the library again after being removed | An old record is not brought back |

## Security and privacy

One private record per user and title. No new address or permission.

## Rollout and compatibility

One migration that only adds a table. Nothing moves by itself: the queue stays as it is until the owner sorts it out. Rolling back to the earlier image shows these titles in the queue again.

## Acceptance criteria

- [x] Both statuses are in every menu and filter of status, with icon and the name of the media, and show as "Planning" in Yamtrack.
- [x] Início, Descobrir and "Decidir por mim" read only the queue.
- [x] Sorting out moves the number announced, and undoes it.
- [x] A Steam import no longer fills the queue.
- [x] pt-BR and English, 360 to 1440 px, by keyboard.

## Tasks

1. Table, reading and writing - **Verify:** server tests, including a status changed by an import.
2. Queue readers - **Verify:** tests of each one with an "Adquirido" and a wanted title.
3. Menus, icons, names by media and filters - **Verify:** front tests; a search shows no list of statuses without them.
4. "Arrumar a fila" and Steam imports - **Verify:** on a scratch copy, count before and after, and undo.
5. Extra shelves, translations, docs - **Verify:** full tests; browser at the usual widths.

## Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Seven statuses are too many to choose from | Medium | Slower to add | "Na fila" stays the first option; revisit after use |
| Losing the knowledge that a started game is owned | High | A question without answer | Accepted; a mark could be added later |
| An old record comes back | Low | A title disappears from the queue | Clean-up task and tests |

## Verification

2026-12-25, on `feat/statuses`:

- Server: 571 tests pass, the new ones in `shelfaware/tests/test_states.py` (with a status written in bulk, and the Steam task run against a faked Steam and IGDB).
- Front: 289 tests, type check and build pass.
- Browser, on a scratch copy of the owner's data: the queue went from 191 titles to 32 with "Arrumar a fila" (159 games imported from Steam and never played), and "Desfazer" brought it back to 191; the menu, the title page, the filters, the Dashboard and Descobrir show the new statuses; nothing overflows at 360 or 1440 px.
- Not tried: a real Steam import, and the operation by keyboard of the new dialog beyond what the shared dialog already does.

## Open questions (owner)

1. Should the queue have an order set by hand, so that "next" is literal?

## References

`src/integrations/imports/steam.py`, `src/shelfaware/{discover,home,agenda,library,actions}.py`; the owner's notes of 2026-12-25.
