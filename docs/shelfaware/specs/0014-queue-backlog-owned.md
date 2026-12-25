# Spec 0014: Queue, backlog and what is owned

- **Status:** Draft, waiting for the owner. No code yet
- **Date:** 2026-12-25
- **Owner:** Project owner
- **Related:** [spec 0002](0002-library.md) (statuses, filters), [spec 0004](0004-home.md) (Início), [spec 0011](0011-discover.md) (Descobrir), [spec 0012](0012-usability.md) (status icons, platforms), [spec 0015](0015-steam.md) (Steam). Number 0013 is kept for the genre, year and platform filters

Labels: `[Evidence: path:line]` fact from the code · `[Decision]` confirmed by the owner · `[Assumption]` inferred, not confirmed · `[Open]` waiting for the owner · `[Confirm]` needs a measurement or a human check.

## Summary

"Na fila" means two things today: "this is next" and "some day, maybe". And nothing says whether a game is owned. This spec separates the queue from a backlog, and records what the owner has and what they want to buy, without changing Yamtrack's statuses.

## Problem and goal

- **Problem:** three situations share one status: a game bought and never opened, a film kept for some day, and the one to watch next. Most of it comes from the Steam import, which gives every game never played the status `Planning` [Evidence: src/integrations/imports/steam.py:292]. In the owner's library that is about four in ten games.
- **Consequence:** whatever reads the queue is diluted: Descobrir's "Da fila" and "Decidir por mim" [Evidence: src/shelfaware/discover.py:418], the film queue of Início [Evidence: src/shelfaware/home.py:133], "Entrou em Quero ver" in Calendário [Evidence: src/shelfaware/agenda.py:370].
- **Goal:** the queue has only what the owner means to start soon, and "do I have it?" has an answer.
- **Success:** the owner opens "Na fila" and recognises every title as a plan.

## The idea

Two questions, each with its own answer:

| Question | Answers |
|---|---|
| What will I do with it? | Na fila · **Guardado** (new) · Em andamento · Pausado · Concluído · Abandonado |
| Do I have it? (games) | not said · **Tenho** · **Quero comprar** |

How the owner's four cases fit:

| Case | First answer | Second answer |
|---|---|---|
| Bought, no plan to play | Guardado | Tenho |
| Bought, is the next one | Na fila | Tenho |
| Not bought, wants it | Guardado or Na fila | Quero comprar |
| Film for some day | Guardado | not said |

"Adquirido" as a status would not fit: a game stays owned after it is started and finished, and a title has one status at a time.

## Scope

| In scope | Out of scope (non-goals) |
|---|---|
| A sixth state, "Guardado", for every media type | Changing Yamtrack's own statuses or screens |
| "Tenho" and "Quero comprar" for games | Prices, sales and stores |
| Moving titles between queue and backlog, one by one and many at once | An order set by hand inside the queue [Open] |
| Sorting out what the Steam import put in the queue | Reading the Steam wishlist: spec 0015 |
| Filters and extra shelves for both | Physical copies of films and books [Open] |

## Users and scenarios

1. **Cleaning up:** the owner opens the queue, chooses "Arrumar a fila", and all the games never played go to "Guardado" at once; they put back the three they want next.
2. **Adding:** finds a film on Descobrir and saves it for some day, without it becoming the next one.
3. **Choosing:** "Decidir por mim" draws from the queue, and can be told to look into what is saved too.
4. **Buying:** marks a game as "Quero comprar", and later opens the shelf with all of them.

## Requirements

### Requirement: Saved for later

A title SHALL be able to be "Guardado": in the library, not started, with no plan.

#### Scenario: Choosing it
- **WHEN** the user opens any menu of statuses
- **THEN** "Guardado" is offered after "Na fila", with its own icon
- **AND** choosing it offers "Desfazer"

#### Scenario: In Yamtrack
- **WHEN** a saved title is opened on Yamtrack's screens
- **THEN** it shows as "Planning", as today

#### Scenario: Changed elsewhere
- **WHEN** a saved title gets another status, here, in Yamtrack or by an import
- **THEN** it is no longer saved
- **AND** going back to "Planning" later puts it in the queue

### Requirement: The queue is a plan

Início, Descobrir, "Decidir por mim" and "Entrou em Quero ver" SHALL read only the queue, without what is saved.

#### Scenario: Too short
- **WHEN** "Decidir por mim" finds nothing in the queue for the time chosen
- **THEN** it offers to look into what is saved

#### Scenario: Releases
- **WHEN** something saved is about to be released
- **THEN** it still shows in Calendário and "Próximos lançamentos" [Assumption]

### Requirement: What is owned

A game SHALL be able to be marked "Tenho" or "Quero comprar", never both, whatever its status, on its page and in its card panel.

#### Scenario: Bought
- **WHEN** a game marked "Quero comprar" is marked "Tenho"
- **THEN** the first mark goes away, with "Desfazer"

#### Scenario: Leaving the library
- **WHEN** the title is removed from the library
- **THEN** the mark goes with it

### Requirement: Sorting out the queue

The queue SHALL offer to move many titles to "Guardado" at once.

#### Scenario: Games never played
- **WHEN** the user confirms "Guardar os jogos importados que nunca joguei"
- **THEN** the number moved is the number announced, and "Desfazer" brings all back

#### Scenario: Next imports
- **WHEN** a Steam import adds a game never played
- **THEN** it comes in as saved and owned, not in the queue

### Requirement: Finding them

Biblioteca SHALL filter by "Guardado", "Tenho" and "Quero comprar", and "Personalizar" SHALL offer a shelf for what is saved and one for what is to be bought.

### Non-functional requirements

- **Upstream:** no change to Yamtrack's tables or code.
- **Speed:** the library answers as fast as today, with the marks read in one query for the page [Confirm].
- **Accessibility and size:** as in spec 0012.

## Affected modules

| Module | Change | Evidence |
|---|---|---|
| `src/shelfaware/models.py` | New tables for the marks | mirrors `Favorite` |
| `src/shelfaware/library.py` | The status shown, filters, counts | `describe`, `_marks` |
| `src/shelfaware/actions.py` | Writing both, and moving many | `change`, `set_favorite` |
| `src/shelfaware/{discover,home,agenda,stats}.py` | Reading the queue without what is saved | discover.py:418, home.py:133, agenda.py:370, stats.py:478 |
| `src/shelfaware/signals.py` | Forgetting "saved" when the status changes, and marking what Steam brings | [Confirm] imports write in bulk, and bulk writes send no signal |
| `frontend/src/routes/library-search.ts`, `components/title/statusIcons.ts` | The sixth state | library-search.ts:7 |
| Menus that offer a status | One more option | `StatusMenu`, `StatusPicker`, `AddMenu` |

## Design

### Decisions

| Topic | Options | Recommended | Reason | Status |
|---|---|---|---|---|
| How many questions | A. new statuses only ("Adquirido", "Backlog", "Desejado") / B. one more state plus ownership apart / C. tags only | B | A cannot say "owned and finished". C works today but Descobrir and Início would not understand it | [Open] |
| Where "Guardado" is stored | A. new value in Yamtrack's `Status` / B. our own mark on a `Planning` title | B | A changes a list used by every media table, by imports and by user preferences [Evidence: src/app/models.py:771; src/users/models.py:52], so each new version could conflict, and Yamtrack's screens would not know it | [Assumption] |
| Saved title whose status changes by an import | A. signal / B. the mark only counts while the status is `Planning` / C. B plus a clean-up | C | A does not see bulk writes; B alone would bring an old mark back | [Assumption] |
| Name | Guardado / Sem previsão / Backlog / Algum dia | Guardado | Short, fits the shelf | [Open] |
| Ownership for which media | Games / games and books / all | Games | Films and series are mostly watched on services | [Open] |
| "Quero ver" and "Pôr na fila" | Keep going to the queue / go to saved / ask | Keep, with "Guardar" beside it | Two buttons, no question | [Open] |

### Data

- `SavedForLater`: user, item, when.
- `Ownership`: user, item, `owned` or `wanted`, when. Where it is owned (Steam, disc) can come with spec 0015.

### Errors and edge cases

| Case | Behaviour |
|---|---|
| More than one entry for the title | The mark is about the title, and counts while the latest entry is `Planning` |
| A saved title is started from the quick button | It becomes "Em andamento" and the mark goes away |
| "Desfazer" after the title changed elsewhere | That title is skipped, and the notice says how many came back |

## Security and privacy

Two private marks per user. No new address or permission.

## Rollout and compatibility

One migration that only adds tables. Nothing moves by itself: the queue stays as it is until the owner sorts it out. Rolling back to the earlier image shows saved titles in the queue again.

## Acceptance criteria

- [ ] "Guardado" is in every menu and filter of status, with icon, and shows as "Planning" in Yamtrack.
- [ ] Início, Descobrir and "Decidir por mim" ignore what is saved.
- [ ] A game can be owned and finished at the same time.
- [ ] Sorting out moves the number announced, and undoes it.
- [ ] A Steam import no longer fills the queue.
- [ ] pt-BR and English, 360 to 1440 px, by keyboard.

## Tasks

1. Tables, reading and writing of both marks - **Verify:** server tests, including a status changed by an import.
2. Queue readers - **Verify:** tests of each one with a saved title.
3. Menus, icons and filters - **Verify:** front tests; a search shows no list of statuses without it.
4. Ownership on the title page and in the panel - **Verify:** front tests.
5. "Arrumar a fila" and Steam imports - **Verify:** on a scratch copy, count before and after, and undo.
6. Extra shelves, translations, docs - **Verify:** full tests; browser at the usual widths.

## Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Six states are too many to choose from | Medium | Slower to add | "Na fila" stays the first option; revisit after use |
| Yamtrack and the new front disagree on numbers | Low | Confusion | Only the new front splits the queue; written in the docs |
| The mark of an old state comes back | Low | A title disappears from the queue | Clean-up task and tests |

## Open questions (owner)

1. Does the split in two questions make sense, or do you prefer only new statuses?
2. Is "Guardado" a good name?
3. Is "Tenho / Quero comprar" only for games?
4. Should the queue have an order set by hand, so that "next" is literal?

## References

`src/integrations/imports/steam.py`, `src/shelfaware/{discover,home,agenda,library,actions}.py`; the owner's notes of 2026-12-25.
