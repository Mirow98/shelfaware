# Spec 0002: Biblioteca (slice 2)

- **Status:** Implemented (2026-12-22); the last acceptance criterion waits for the owner's use
- **Date:** 2026-12-22
- **Owner:** Project owner
- **Related:** [spec 0001](0001-front-base.md), [direcionamento.md](../direcionamento.md), [interface mock](../mock/README.md) (`Biblioteca.dc.html`, `Card.dc.html`)

Labels: `[Evidence: path:line]` fact from the code · `[Decision]` confirmed by the owner · `[Assumption]` inferred, not confirmed · `[Open]` waiting for the owner · `[Confirm]` needs a measurement or a human check.

## Summary

The new front gets its Biblioteca screen: the whole library on shelves, with search, filters, sorting, favourites and own tags, actions on every card, and a search of the online catalogue to add titles. It is the first screen that changes data.

## Problem and goal

- **Problem:** `/app/biblioteca` only links to Yamtrack [Evidence: frontend/src/app/sections.ts:37], and the new front cannot change anything. Everyday actions still happen on the old screens.
- **Goal:** the owner finds any title, records what was watched or played, and adds new titles without leaving the new front.
- **Success:** the acceptance criteria pass, and the owner uses Biblioteca for a few days and notes what to change before slice 3.

## Scope

| In scope | Out of scope (non-goals) |
|---|---|
| Biblioteca screen: all titles, rows of shelves with covers | Genre, year and platform filters (slice 3) |
| Text search, filters, sorting | Title pages (slice 3); covers keep opening Yamtrack's |
| Favourites with foil glow; own tags | Notes, history, rewatches, removing a title: stay in Yamtrack |
| Card actions: quick action, score, favourite, status, lists, tags | Creating or editing lists; manual titles ("Cadastrar título") |
| Online catalogue search and adding | "Não recomendar mais" (slice 6) |
| Card actions also on the Início shelf | Bulk actions; choosing a secondary provider |

## Users and scenarios

1. **Finding:** opens Biblioteca, types part of a name or opens "Filtros", and narrows the list. Going back from a title keeps the filters.
2. **Recording:** on a card, marks the next episode, logs two hours of a game, gives a score. A mistap is undone.
3. **Adding:** switches the search to "Catálogo online", searches, and adds a title as "Na fila".
4. **Organising:** marks favourites, tags titles, puts one in a list, and later filters by these.

## Requirements

### Requirement: Listing the library

Biblioteca SHALL list every title of the logged-in user's enabled media types, following the media chosen at the top, as rows of shelves that show covers only. [Decision]

#### Scenario: Rows

- **WHEN** the screen is 1440 px wide
- **THEN** titles fill rows of the shelf furniture, as many covers per row as fit, with no books and no arrows
- **AND** the count ("19 títulos") is shown above them

#### Scenario: Phone

- **WHEN** the window is narrower than 768 px
- **THEN** rows wrap (at least 2 covers at 360 px) and nothing slides sideways

#### Scenario: Long library

- **WHEN** the user approaches the end of what is loaded
- **THEN** more titles are appended
- **AND** a "Carregar mais" button does the same by keyboard

### Requirement: Searching and filtering

The screen SHALL filter by text, status, minimum score, "sem nota", favourites and own tags. [Decision]

#### Scenario: Text

- **WHEN** the user types "pokemon"
- **THEN** "Pokémon" matches: case and accents are ignored

#### Scenario: Combining

- **WHEN** two statuses, "7 ou mais" and a tag are chosen
- **THEN** the list has titles with either status, a score of 7 or more and that tag
- **AND** "Filtros" shows how many filters are active and "Limpar filtros" removes them

#### Scenario: Several tags

- **WHEN** two tags are chosen
- **THEN** only titles with both remain

#### Scenario: Nothing matches

- **WHEN** no title passes the filters
- **THEN** the screen says so and offers "Limpar filtros" and, if there is text, searching the online catalogue

#### Scenario: Coming back

- **WHEN** the user leaves and uses the browser's back button
- **THEN** text, filters and sorting are as before, because they are in the address [Assumption]

### Requirement: Sorting

The screen SHALL sort by "Mexidos por último" (default), "Adicionados por último", "Concluídos por último", "Nota" and "Título". [Assumption]

#### Scenario: Last touched

- **WHEN** the user records an episode of a series
- **THEN** that series comes first under "Mexidos por último"

#### Scenario: Missing values

- **WHEN** sorting by score or by finish date
- **THEN** titles without one come last

### Requirement: Favourites

The user SHALL mark and unmark favourites, which glow like foil on covers and books. [Decision]

#### Scenario: Marking

- **WHEN** the user presses the heart on a card
- **THEN** the cover glows at once, the heart is filled and its state is announced
- **AND** if saving fails, the card returns to how it was and says so

#### Scenario: Reduced motion

- **WHEN** the system asks for reduced motion
- **THEN** favourites have a still golden border

### Requirement: Own tags

The user SHALL create, assign and remove tags; they are private to each user and belong to the title, not to one viewing.

#### Scenario: New tag

- **WHEN** the user types a name that does not exist and confirms
- **THEN** the tag is created and assigned, and appears as a suggestion on other titles and in the filters

#### Scenario: Same name

- **WHEN** the user types "Rever" and "rever" exists
- **THEN** the existing tag is used

#### Scenario: Another user

- **WHEN** another user of the instance looks at tags
- **THEN** none of mine appear

### Requirement: Card actions

Every card SHALL offer the quick action, score, favourite and a menu with status, lists, tags and "Abrir no Yamtrack" [Decision]. The Início shelf uses the same cards, so it gets them too [Assumption].

#### Scenario: Desktop and keyboard

- **WHEN** the pointer is over a card or focus is inside it
- **THEN** the cover rises and the action bar appears, without moving other cards

#### Scenario: Touch

- **WHEN** the device has no hover
- **THEN** a "⋯" button is always visible and opens the actions in a panel with targets of at least 44 px

### Requirement: Quick action

The quick action SHALL record progress with the same rules Yamtrack applies.

| Media | Label | Effect |
|---|---|---|
| Movie | Marcar como visto | Completed; finish date follows the user's Yamtrack preference |
| Series | Próximo episódio | Watches the next episode of the season in progress, starting the next season when needed |
| Anime, manga, comic | Próximo episódio / capítulo / edição | Progress + 1 |
| Board game | Registrar partida | Progress + 1 |
| Game | Registrar horas | Asks hours and minutes, adds them [Decision] |
| Book | Registrar páginas | Asks a number, adds it |

#### Scenario: Not started yet

- **WHEN** the title is "Na fila", "Pausado" or "Abandonado" and the user records progress
- **THEN** it becomes "Em andamento" first (movies go straight to "Concluído")

#### Scenario: Last episode

- **WHEN** the recorded episode is the last one released and there is nothing after it
- **THEN** the title becomes "Concluído", as in Yamtrack

#### Scenario: Already completed

- **WHEN** the title is completed
- **THEN** no quick action is offered, except "Registrar horas" for games. Rewatches stay in Yamtrack. [Decision]

#### Scenario: Undo

- **WHEN** a quick action succeeds
- **THEN** a notice offers "Desfazer" for some seconds, which restores progress, status and finish date [Assumption]

#### Scenario: Slow provider

- **WHEN** the action needs data from the provider and it is slow or unavailable
- **THEN** the button shows it is working, cannot be pressed twice, and reports failure without changing the card

### Requirement: Score and status

The user SHALL set a score from 0 to 10 in steps of 0.5, remove it, and change the status.

#### Scenario: Finer score already stored

- **WHEN** a title has 7.3
- **THEN** it is shown as 7,3 and only changes if the user saves another value

#### Scenario: Completing a series

- **WHEN** the user sets a series to "Concluído"
- **THEN** a confirmation warns that all released episodes will be marked as watched [Evidence: src/app/models.py:1067]

### Requirement: Lists

The card menu SHALL add the title to, or remove it from, the lists the user owns or collaborates on [Evidence: src/lists/models.py:30].

#### Scenario: Someone else's list

- **WHEN** a request names a list the user neither owns nor collaborates on
- **THEN** it answers 404 and nothing changes

### Requirement: Online catalogue

The search field SHALL switch between "Na biblioteca" and "Catálogo online", which searches Yamtrack's default provider of one media type. [Decision: in this slice]

#### Scenario: Searching

- **WHEN** the user submits a text
- **THEN** results show cover and title, and those already in the library say so with their status
- **AND** nothing is sent to providers while typing [Assumption]

#### Scenario: Choosing the type

- **WHEN** "Todas as mídias" is chosen at the top
- **THEN** the search asks which type, starting with the one used last [Decision]

#### Scenario: Adding

- **WHEN** the user adds a result and picks a status
- **THEN** it enters the library as Yamtrack would save it, the card shows it, and "Desfazer" removes that entry
- **AND** adding something already there creates nothing

#### Scenario: Provider error

- **WHEN** the provider fails or limits requests
- **THEN** the screen says which provider failed and offers to try again

#### Scenario: From elsewhere

- **WHEN** the user presses the search button at the top or "Buscar" on the phone bar
- **THEN** Biblioteca opens with the search field focused

### Non-functional requirements

- **Speed:** a page of 40 titles, filtered or not, answers within 300 ms with the copied library (about 1180 titles), and the number of queries does not grow with the number of titles. `[Confirm]`
- **Ownership:** every read and write is limited to the logged-in user; another user's title answers 404.
- **Accessibility:** every action works by keyboard; dialogs trap and return focus; state is never shown by colour alone; results of actions are announced.
- **Languages and motion:** all texts in pt-BR and en; no transitions with reduced motion.

## Affected modules

No Yamtrack file changes.

| Module / file | Change | Evidence | Notes |
|---|---|---|---|
| `src/shelfaware/library.py` | extend | :38-95 | Filters, sorting, paging across types |
| `src/shelfaware/actions.py` | new | | Every write, calling Yamtrack's own rules |
| `src/shelfaware/models.py`, `migrations/` | extend | | `Favorite`, `Tag`, `TaggedItem` |
| `src/shelfaware/api/` | extend | urls.py | Endpoints below, with `login_not_required` |
| Yamtrack `get_media_list` | call | src/app/models.py:226 | Latest entry per title |
| Yamtrack `increase_progress`, `Season.watch` | call | src/app/models.py:948, :1551, :1577 | Quick actions |
| Yamtrack `media_save` logic | mirror | src/app/views.py:619 | Adding a title |
| Yamtrack `resolve_watch_date` | call | src/users/models.py:609 | Finish date |
| Yamtrack `get_user_lists_with_item` | call | src/lists/models.py:30 | Lists menu, rules of src/lists/views.py:297 |
| Yamtrack `providers.services.search` | call | src/app/providers/services.py:252 | Online catalogue |
| Yamtrack `get_owned_media_or_404` | mirror | src/app/helpers.py:23 | Ownership |
| `frontend/src/routes/library.tsx` | new | | Screen |
| `frontend/src/components/Card.tsx`, `shelf/` | extend | Card.tsx:19 | Actions, glow, wrapping rows |
| `frontend/src/app/sections.ts`, `router.tsx` | extend | sections.ts:37-46 | Route, search buttons |
| `frontend/src/i18n/` | extend | | |

## Design

### Approach

Reads extend the library endpoint from slice 1. Writes go through one module, `actions.py`, that does what Yamtrack's own views do (load the user's entry, call the model method or form), so completion, history, calendar and notifications behave as today. The client addresses titles by item id; the server picks the user's latest entry, the one the library shows.

### Decisions

| Decision | Options considered | Chosen | Why | Status |
|---|---|---|---|---|
| Filters in this slice | Own data only / also genre, year, platform | Own data | Providers have them, Yamtrack does not store them: they come with title pages | [Decision] |
| Card actions | Full set / only mark, score, favourite | Full set, notes and history in Yamtrack | Everyday use needs it | [Decision] |
| Online catalogue | Now / later | Now | Adding titles is everyday use | [Decision] |
| Grid | Rows of shelves / plain grid | Shelves | Same identity as Início | [Decision] |
| Writing data | Own endpoints over Yamtrack's models / bring in the API from Yamtrack's `dev` / post to Yamtrack's HTML views | Own endpoints | `dev` already has `/api/v1/` for media, lists and search, but it is not in a stable release and bringing it in breaks the fork's rule of following stable versions; HTML views return pages, not data. Revisit when a release ships the API | [Assumption] |
| Listing across types (one table each in Yamtrack) | Merge in Python from light per-type queries / SQL `UNION` / own index table | Merge in Python | Simple, allows accent-insensitive search, fine for a few thousand titles; an index table would have to be kept in sync | [Assumption] |
| "Last touched" | Yamtrack's history tables / `progressed_at` / own column | History tables, plus episode dates for series | Score and status changes count too; nothing new to keep in sync | [Assumption] `[Confirm]` speed |

### Data, configuration and interfaces

**New tables** (one migration, Yamtrack's untouched):

- `Favorite(user, item, created_at)`, unique per user and item.
- `Tag(user, name, key)`, `key` being the name without case and accents, unique per user; at most 40 characters.
- `TaggedItem(tag, item)`, unique. A tag with no titles is deleted.

**API**, under `/api/shelfaware/v1/`:

| Call | Purpose |
|---|---|
| `GET library/` | Adds `q`, `status` (repeatable), `min_score`, `unrated`, `favorite`, `tag` (repeatable), `sort`, `offset`. Answers also `total` and `next_offset`; each title adds `favorite`, `tags`, `finished_at` and `quick_action`. Without `sort`, keeps the Início order until slice 4 |
| `PATCH items/{id}/` | `status`, `score` (null removes), `favorite`, `tags` |
| `POST items/{id}/progress/` | Quick action; `amount` for hours and pages. Answers the title and what to restore |
| `POST items/{id}/progress/undo/` | Reverses that step |
| `GET tags/` | The user's tags |
| `GET items/{id}/lists/`, `PUT`/`DELETE items/{id}/lists/{list}/` | Membership |
| `GET search/?media=&q=&page=` | Provider results, marked with what the user has |
| `POST library/` | `media_type`, `source`, `media_id`, `status`: adds |
| `DELETE entries/{entry}/` | Only undoes an addition: refused for entries older than a few minutes |

**New front dependency:** Radix dialog and popover.

### Errors and edge cases

| Case | Behaviour |
|---|---|
| Title removed elsewhere meanwhile | 404; the list reloads |
| Same action from two tabs | Each records once; the list reloads after actions |
| Series with no next released episode | Says there is nothing to watch yet; nothing changes |
| Unknown number of episodes or pages | Progress grows without completing, as in Yamtrack |
| Manual title | Actions work from Yamtrack's stored data; not in the online search |
| Session expires during an action | Login screen; the action is not repeated |

## Security and privacy

- New writes: every one checks that the title, list and tag belong to the user; CSRF as in the login.
- The search text goes to the provider (TMDB, IGDB, MyAnimeList and so on), from the server, as Yamtrack's search does.
- Tags and favourites are personal data in the instance database; they are removed with the user or the title.

## Rollout and compatibility

- One migration adding three tables. Writes use Yamtrack's own rules, so the old screens show the same result, and Yamtrack's history records each change.
- Rolling back the image leaves the new tables unused; changes made to titles remain.
- Development uses the copy of the real data, so actions can be tried freely.

## Acceptance criteria

- [x] All titles can be reached, on desktop and phone, in rows of shelves with no sideways scrolling.
- [x] Each filter and sort behaves as described, alone and combined, and survives the back button.
- [x] Each quick action leaves the data as the same action in Yamtrack would (automated tests per media type), and "Desfazer" restores it.
- [x] Score, status, favourite, tags and lists can be changed from the card by mouse, keyboard and touch.
- [x] A title found online can be added once, and undone.
- [x] Two users cannot read or change each other's titles, tags or lists (automated test).
- [x] The library answers within 300 ms with the copied library.
- [x] Tests, type check, build and image pass.
- [ ] The owner has used the screen for real records and noted what to change.

## Tasks

One commit each. Part A can be tried before part B starts.

**Part A: finding and organising**

1. Tables, favourites and tags endpoints. **Verify:** tests with two users.
2. Library filters, sorting and paging. **Verify:** tests per filter and sort, query count, timing on the copied library.
3. Screen: rows of shelves, loading more, search, filters in the address. **Verify:** component tests and screenshots at 390, 1024 and 1440 px.
4. Card actions shell (hover bar, touch panel), favourite with glow, tags. **Verify:** keyboard and touch in the browser; reduced motion.

**Part B: recording and adding**

5. Status, score and lists. **Verify:** tests against Yamtrack's behaviour; confirmation for completing a series.
6. Quick actions and undo. **Verify:** a test per media type, including a season finale and the last episode of a series.
7. Online search and adding, with undo. **Verify:** tests with providers mocked; one real search per configured provider.
8. Final pass: full suite, image, accessibility, docs. **Verify:** the acceptance criteria.

## Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| The slice is large | High | Medium | Two parts, each usable on its own |
| Series rules (seasons, finales) make undo wrong | Medium | High: changes real history | Tests for finales before the button exists; where the reverse is not exact, no "Desfazer" is offered |
| Provider rate limits make actions hang (Yamtrack retries without a limit) | Medium | Medium | Pending state, no double submit; try one real search early |
| Sorting by history is slow | Low | Medium | Measure in task 2; fall back to `progressed_at` |
| A new Yamtrack version changes the rules we call | Medium | Medium | All calls in `actions.py` and `library.py`, with tests |

## Open questions

None. Answered on 2026-12-22 by approving the proposals: online search covers one media type at a time, starting with the last used; completed titles offer no rewatch (games still log hours); a title is not removed from the new front, except by "Desfazer" right after adding.

## As built

Measured and changed during implementation:

- A page of 40 titles answers in 80 to 95 ms through HTTP with 1155 titles, filtered or not.
- One panel (Radix dialog) holds the card's actions on desktop and phone; the popover was not needed.
- Undo of an addition is `DELETE entries/{media_type}/{entry}/`, accepted for 5 minutes. Undo of a quick action is a signed token, accepted for 15 minutes and only if nothing changed since; it is exact for series too, so it is always offered.
- "Desfazer" can also be reached with Ctrl+Z while the notice is on screen.
- Adding a series as "Concluído" asks for the same confirmation as changing its status.

## Later

- **Tags scoped to media types** (raised by the owner on 2026-12-22, not part of this slice): besides global tags, a tag could be offered only on a set of media types. Likely shape: `Tag.media_types`, empty meaning all, so existing tags stay global and the migration only adds a column. Suggestions and filter chips would follow the media chosen at the top. It does not change how other slices are written, since every screen reads tags from the same endpoint.

## References

- Mock: `docs/shelfaware/mock/Biblioteca.dc.html`, `Card.dc.html`, `screens/biblioteca.png`
- `src/app/models.py`, `src/app/views.py`, `src/app/forms.py`, `src/app/helpers.py`, `src/lists/`, `src/users/models.py`, `src/app/providers/services.py`
- `upstream/dev` (2026-12-08): `src/api/`
- `src/shelfaware/`, `frontend/src/`
