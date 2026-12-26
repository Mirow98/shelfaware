# Spec 0021: The episodes of an anime

- **Status:** Approved by the owner on 2026-12-26, all parts in one branch (`feat/anime-episodes`), to be validated before merging
- **Date:** 2026-12-26
- **Owner:** Project owner
- **Related:** [spec 0003](0003-details.md) (title page; this replaces its "Anime episodes"), [spec 0002](0002-library.md) (cards), [spec 0004](0004-home.md) ("Continuar", "Seu mês"), [spec 0010](0010-calendar-dashboard.md) (calendar), [spec 0012](0012-usability.md) (dates asked on marking), [spec 0019](0019-anime-calendar-source.md) (dates from TVDB and MyAnimeList), [spec 0020](0020-anime-seasons-one-card.md) (one card per anime; this is step 3 of the four on anime)

Labels: `[Evidence: path:line]` fact from the code · `[Decision]` confirmed by the owner on 2026-12-26 · `[Assumption]` inferred, not confirmed · `[Open]` not decided · `[Confirm]` needs a measurement or a human check.

## Summary

The page of an anime will list its episodes with picture, title, synopsis and date, as a series does. Each episode is marked on its own: out of order, with its date, and again when rewatched. The specials of each season appear below its episodes. No card records anything from its cover any more.

## Problem and goal

- **Problem:** an anime is one number. The page shows a grid of numbers [Evidence: frontend/src/components/title/AnimeGrid.tsx:10], with no titles, no pictures, no holes and no rewatch of one episode [Evidence: src/app/models.py:1883].
- **Goal:** follow an anime as a series is followed. Success: the owner can tell which episode is which, mark exactly those watched, and see each on the day it was watched.

## Scope

| In scope | Out of scope |
|---|---|
| Episode list from TVDB on the page of a MAL anime [Decision] | Series of TMDB: unchanged |
| Marks per episode: out of order, dated, rewatched [Decision] | Score or notes per episode |
| Specials, shown with the season they aired in [Decision] | Specials counting in progress or in "Seu mês" [Assumption] |
| Netflix, Plex, Jellyfin and Emby mark only what they report [Decision] | Changing Yamtrack's screens, imports or exports: an export carries no marks |
| No quick action on the cover of any card [Decision] | The page of a studio: step 4 |

## Users and scenarios

1. The user opens an anime and reads which episodes there are.
2. They skip a recap: 1, 2, 3 and 5 are marked, 4 is not. The next one offered is 6.
3. They watch an old episode again and record the day.
4. Netflix reports episode 5; only episode 5 is marked.

## Requirements

### Requirement: The card records nothing

The bar over the cover of every card, of every media, SHALL offer score, favourite and "⋯" only [Decision]. Recording stays in the panel of "⋯" and on the title page [Decision].

#### Scenario: A game

- **WHEN** the user points at the card of a game
- **THEN** there is no button for hours, and the panel of "⋯" has it

#### Scenario: Continuar

- **WHEN** the user points at a card on "Continuar"
- **THEN** there is no "+1"

### Requirement: The episode list

The page of a MAL anime SHALL list its episodes in the order and numbering of MyAnimeList, each with picture, title, synopsis, date and its viewings. Long lists come in blocks of 100, as today.

Text is in the language of the screen, then English, then only the number [Assumption]. Unseen episodes show everything, as in series [Assumption]. Wherever data of TVDB shows, there is a visible link to it, a condition of its use. The list shows for an anime outside the library too; marking needs it in the library [Assumption].

#### Scenario: Numbering that differs

- **WHEN** TVDB counts a second season from 13 and MyAnimeList from 1
- **THEN** the page of that entry starts at 1, with the titles of TVDB's 13 onwards

#### Scenario: Two episodes shown as one

- **WHEN** the map joins two episodes of TVDB in one number
- **THEN** the row takes the title, picture and synopsis of the first [Assumption]

#### Scenario: Not in TVDB

- **WHEN** the anime is not in the map, or TVDB does not answer
- **THEN** the rows have the number and the date, and can still be marked

### Requirement: Marking

The system SHALL record a viewing per episode. The progress of the entry is the number of different episodes marked [Decision].

- Marking one episode asks the date, with "Sem data", as spec 0012.
- "Marcar todos os que já saíram" records them undated, without asking, as a season of a series [Assumption].
- "Ver de novo" on a marked episode adds a viewing and does not change the progress.
- Unmarking takes back the latest viewing; each date can be edited or deleted, as in series.
- An episode not yet released cannot be marked [Assumption].
- Every change has "Desfazer".

#### Scenario: Out of order

- **WHEN** 1, 2 and 3 are marked and the user marks 5
- **THEN** the progress is 4, and 4 stays unmarked

#### Scenario: The last one, with a hole

- **WHEN** an anime of 12 has 4 unmarked and the user marks 12
- **THEN** the progress is 11 and the anime stays in progress

#### Scenario: Completed by hand

- **WHEN** the user sets "Concluído"
- **THEN** every episode is marked, as Yamtrack sets the progress to the total [Evidence: src/app/models.py:918-930]; those added get the date told, or none

#### Scenario: Lowering a completed one

- **WHEN** an episode of a completed anime is unmarked
- **THEN** the anime stays completed (spec 0003)

#### Scenario: A second time through

- **WHEN** the user chooses "Registrar que revi" and marks episode 1
- **THEN** the new entry has progress 1, and episode 1 lists both viewings

The check of a row is that of the latest entry; earlier viewings are listed on the row [Assumption].

### Requirement: The next episode

The next episode SHALL be the one after the highest marked [Decision]. The button of the panel and the page, "Continuar", the calendar and the next releases all use it. When nothing released comes after the highest one, the anime is up to date, holes or not.

#### Scenario: A hole

- **WHEN** 1, 2, 3 and 5 are marked
- **THEN** the button says 6

### Requirement: What was already watched

Episodes counted before the update SHALL show as 1 to the progress, without a date [Decision]. This is so even where Yamtrack's history knows the day [Decision]. Nothing in that history is deleted.

#### Scenario: Old progress

- **WHEN** an anime had progress 5
- **THEN** episodes 1 to 5 are marked and undated

#### Scenario: A past month

- **WHEN** the calendar shows a month before the update
- **THEN** it has no watched episodes of anime; films, series and games are as before

### Requirement: Calendar and "Seu mês"

What was consumed of an anime SHALL come from the dated viewings, rewatches included, not from the rises of the counter. The calendar names the episodes watched, also when they are not in a row ("1–3, 5").

#### Scenario: Skipped episode

- **WHEN** 3 and 5 are marked today
- **THEN** today shows "3, 5" and counts two episodes

### Requirement: Services

The sync of Netflix and the webhooks of Plex, Jellyfin and Emby SHALL mark only the episodes reported, with their dates [Decision].

#### Scenario: A later episode alone

- **WHEN** Netflix reports episode 5 and nothing is marked
- **THEN** episode 5 is marked and the progress is 1

#### Scenario: Marked unwatched in Jellyfin

- **WHEN** Jellyfin reports episode 5 as not played
- **THEN** only the mark of 5 is taken back

### Requirement: Changes made outside

A change of the progress by Yamtrack SHALL carry to the marks.

#### Scenario: "+1" on a screen of Yamtrack

- **WHEN** the progress goes from 3 to 4 there
- **THEN** the lowest unmarked episode is marked, dated now [Assumption]

#### Scenario: "-1"

- **WHEN** the progress goes down there
- **THEN** the highest marked episode is taken back

#### Scenario: Import

- **WHEN** an import brings an anime with progress 12
- **THEN** 1 to 12 are marked, undated

### Requirement: Specials

Below its episodes, the page of a season SHALL list "Especiais": those of the TVDB series aired from the first day of the season until the next season of the group starts [Decision, "em cada temporada"]. The first season also takes the earlier ones, and the last one the later ones [Assumption]. Each can be marked with a date. They count neither in progress nor in "Seu mês", as specials of series do [Assumption].

#### Scenario: Also an entry of MyAnimeList

- **WHEN** a special maps to an entry that is already in "Extras" or "Filmes"
- **THEN** it is left out of "Especiais"

#### Scenario: No date

- **WHEN** a special has no date
- **THEN** it shows with the last season [Assumption]

### Non-functional requirements

- **Speed:** the page waits at most 5 s for TVDB [Evidence: src/shelfaware/patience.py:17-55] and then shows numbered rows. Time of an anime of more than 1,000 episodes `[Confirm]`.
- **Queries:** the calendar, Início and "Seu mês" do not ask once per anime.
- **Images:** only `https` from TVDB's picture host, jpg, png, webp or gif, with no referrer, as the characters [Evidence: src/shelfaware/cast.py:26-28] `[Confirm]` that stills use that host.
- **Accessibility:** as the episode list of series, checked at 360 and 1440 px.

## Design

### Approach

Mirror the episodes of series: the list of [Evidence: frontend/src/components/title/Episodes.tsx:180-262], the writes of [Evidence: src/shelfaware/episodes.py:128-277], in a table of our own.

1. **Marks.** A new module writes the viewing and then the progress, in one transaction.
2. **Reading.** One function gives the marks of a set of entries. Where the progress is higher than the marks, the lowest unmarked numbers count as seen and undated. So old progress and imports need no backfill.
3. **First write on an entry** stores those implied marks before changing anything, so that a later hole does not move them.
4. **Outside writes.** A signal on the save of an anime adds or removes marks when the progress changed and the marks do not match it. Bulk writes of imports send no signal, and rule 2 covers them.
5. **TVDB data** is fetched when the page is opened and cached, as the list of a series. Dates come from what spec 0019 already stores.

### Decisions

| Topic | Choice | Rejected | Status |
|---|---|---|---|
| Where marks are | A table of the fork, linked to Yamtrack's `Anime` entry | Deriving from the history of the counter: no holes, no rewatch of one episode. `Season` and `Episode` of Yamtrack: would change its models [Evidence: src/app/models.py:1752-1766] | [Assumption] |
| What the progress means | Number of episodes marked | Highest number: Yamtrack would complete an anime with holes | [Decision] |
| Old progress | Implied on reading | A migration that writes every mark: more to go wrong, same result | [Assumption] |
| Title, picture, synopsis | Fetched on opening, cached for a day | A table filled by a job: needed by the page only, and would age | [Assumption] |
| Mapping of numbers | The function of spec 0019 [Evidence: src/shelfaware/anime_calendar.py:117-136] | A second mapping | [Assumption] |
| Webhooks | Routes of the fork over Yamtrack's three, with processors that inherit and change only the anime step [Evidence: src/integrations/urls.py:40-52; docs/shelfaware/organizacao-do-codigo.md:72] | Editing Yamtrack's processor; leaving them, against the decision | [Assumption] |

### Data and interfaces

**`AnimeViewing`**: `entry` (Yamtrack's `Anime`, deleted with it), `number` or `special` (TVDB episode id), `watched_at` (empty means undated), `created_at`. Several rows of one number are rewatches. Migration `0021`.

**Answers:** `GET titles/anime/mal/{id}/episodes/?lang=` returns `episodes` and `specials`, each shaped as an episode of a season [Evidence: src/shelfaware/details.py:531-600]. Marking, unmarking, editing a date and marking all mirror the routes of series episodes. `next` comes from the server wherever `progress + 1` is used today.

**Undo:** the signed token of today [Evidence: src/shelfaware/actions.py:508-545] also carries what the change did to the marks.

## Affected modules

| Module | Change | Evidence |
|---|---|---|
| `frontend/src/components/card/CardActions.tsx` | Quick button leaves the bar | :111-130 |
| `src/shelfaware/anime_episodes.py` (new), `models.py`, `migrations/0021_*` | Marks and their rules | mirrors episodes.py |
| `src/shelfaware/tvdb_data.py`, `anime_calendar.py` | Names, synopses, pictures, specials | anime_calendar.py:117-177 |
| `src/shelfaware/details.py`, `api/{urls,views,serializers}.py` | The list and the writes | details.py:531-600 |
| `src/shelfaware/actions.py` | Every writer of anime progress, undo, removal, sync | :250-276, :356-446, :508-644, :796-845 |
| `src/shelfaware/signals.py` | Changes made outside | |
| `src/shelfaware/urls.py`, webhook processors (new) | Only the reported episode | src/integrations/webhooks/anime.py:14 |
| `src/shelfaware/activity.py` | Anime read from the marks | :68-118 |
| `src/shelfaware/agenda.py` | Markable and seen by mark | :266-330 |
| `src/shelfaware/home.py` | Next episode | :291-312 |
| `src/shelfaware/streaming/{matching,processing}.py` | "Already seen" by mark | matching.py:362-397 |
| `frontend/src/components/title/*`, `calendarText.ts`, `i18n/{pt-BR,en}.ts`, `api/schema` | List instead of grid, button, texts | TitleTabs.tsx:47-49; MainAction.tsx:35 |

## Security and privacy

- What goes to TVDB is what goes today: ids of public series.
- Marks are personal data, read and changed only by their owner.

## Rollout

The migration only adds a table. Going back to the previous image keeps the progress, which stays right in Yamtrack's own tables; marks made meanwhile would not show holes or new dates. Back up the database first, as before.

## Tasks

**Part A, the card** (can go alone)

1. Remove the quick button of the bar. **Verify:** front tests; the panel still records, for each kind; browser at 1440 px and touch.

**Part B, marks**

2. Measure TVDB on the copied library: endpoint per language, picture host, specials, time of a long anime. **Verify:** numbers written here.
3. Table, rules and signal, with no change on screen. **Verify:** a test per scenario of "Marking", "What was already watched" and "Changes made outside"; progress of every anime of the copy is the same before and after.
4. Readers: calendar, "Seu mês", Dashboard, Início, next releases. **Verify:** tests with holes and rewatches; no extra query per anime; series, films and games answer as before.
5. The list and the button on the page and panel, in place of the grid. **Verify:** front tests; browser at 360 and 1440 px on a long anime and one outside TVDB.
6. Netflix and the three webhooks. **Verify:** tests of a later episode alone, unplayed, and repeated reports.

Tasks 3 to 6 reach the instance together: with marks written and readers still on the counter, the calendar would be wrong.

**Part C, specials**

7. "Especiais" per season, with marks. **Verify:** tests of the season windows and of the special that is also an entry; the owner checks a long anime.

## Acceptance criteria

- [ ] No card of any media records from its cover.
- [ ] Each anime of the copied library has the same progress and status before and after the update.
- [ ] An episode can be marked, unmarked, redated and rewatched alone, and each change can be undone.
- [ ] A day of the calendar names exactly the episodes marked on it.
- [ ] Netflix and the webhooks never mark an episode they did not report.
- [ ] No table of Yamtrack changes.

## Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Marks and progress drift apart through a path not seen | Medium | High | One reading function; a test per writer |
| Past months lose their anime in calendar and "Seu mês" | Certain | Low | Chosen by the owner; the history stays in the database |
| A skipped recap keeps an anime "em andamento" | High | Low | Mark it, or set "Concluído" |
| The map puts a title on the wrong number | Medium | Medium | Marks are by number of MyAnimeList, so only the text is wrong |
| An import that replaces entries erases their marks | Low | Medium | As the history today; back up before importing |
| TVDB's specials do not split well by date | Medium | Low | Measured in task 2, before part C |

## Open questions

| # | Question | Owner | Blocks |
|---|---|---|---|
| 1 | Are the assumptions of "Requirements" right, above all specials outside "Seu mês" and "marcar todos" undated? | Project owner | Nothing until approval |
| 2 | Is a mock needed? The list copies that of series, with "Especiais" below | Project owner | Task 5 |

## References

`docs/shelfaware/organizacao-do-codigo.md` (own tables, URLs over Yamtrack's, tests), the specs above and the code cited.
