# Spec 0020: The seasons of an anime as one card

- **Status:** Approved by the owner on 2026-12-25. Both parts accepted on 2026-12-26. In `main` and on the instance since 2026-12-26
- **Date:** 2026-12-25
- **Owner:** Project owner
- **Related:** [spec 0017](0017-studios-and-anime-cast.md) (the first of the four steps on anime; this is the second), [spec 0002](0002-library.md) (library), [spec 0003](0003-details.md) (title page), [spec 0004](0004-home.md) (Início), [spec 0014](0014-queue-backlog-owned.md) (statuses), [spec 0019](0019-anime-calendar-source.md) (dates of anime)

Labels: `[Evidence: path:line]` fact from the code · `[Decision]` confirmed by the owner on 2026-12-25 · `[Assumption]` inferred, not confirmed · `[Open]` not decided · `[Confirm]` needs a measurement or a human check.

## Summary

MyAnimeList has one entry per season, so an anime of four seasons fills four places on the shelf. The library and Início will show one card per anime, and its page will move between seasons, films and extras. This is display only: the database keeps one entry per season, each with its own status, score, progress and dates.

## Problem and goal

- **Problem:** the library makes one row per item, and each season is an item [Evidence: src/shelfaware/library.py:85-160]. A series of TMDB does not suffer from this: its seasons are hidden behind it [Evidence: src/shelfaware/library.py:41-43].
- **Problem:** nothing in the project knows which anime go together. MyAnimeList says it, and says how, but Yamtrack drops the kind of relation [Evidence: src/app/providers/mal.py:385-398] and keeps the answer only in the cache.
- **Goal:** one anime, one card, that shows where the user is in it. Success: no anime appears twice in the library because of its seasons, and recording an episode from the card always changes the right season.

## Scope

| In scope | Out of scope |
|---|---|
| One card per anime in the library and on Início [Decision] | Calendar, search, Descobrir and Dashboard: they stay per season [Decision] |
| Seasons, parts, films, OVAs, specials and recaps of the same story [Decision] | Spin-offs and alternative versions: cards of their own [Decision] |
| A page that moves between seasons, with films in a tab of their own [Decision] | Episodes of an anime with marks of their own: step 3 |
| Seasons and films missing from the library, with a button to add them [Decision] | Adding a whole anime at once; adding new seasons by itself |
| Separating and joining by hand [Decision] | A score, status or note of the anime as a whole |
| Anime from MyAnimeList | Anime recorded as a TMDB film or series; manga |
| | Yamtrack's own screens, exports, imports, streaming sync and the extension: unchanged |

## Users and scenarios

1. The user opens the library and sees each anime once, with the name of the anime, the cover of the latest season out, and where they are in it.
2. From the card they record the next episode. It goes to the season in progress.
3. They press the card, land on the season in progress, and move to another season or to the films without going back to the library.
4. They see that a film is missing, and add it from there.
5. A special they do not consider part of the anime is separated. It gets its own card, and stays that way.

## Vocabulary

- **Entry:** one title of MyAnimeList, such as a season or a film.
- **Main line:** the entries linked to each other as sequel or prequel.
- **Season:** an entry of the main line whose format is TV or ONA. **Film:** any entry whose format is film. **Extra:** the rest.
- **Group:** a main line, with what hangs from it.
- **Members:** the entries of a group that are in the user's library.
- **Current entry:** the member the card stands for at the moment (see "The current entry").

## Requirements

### Requirement: What goes together

The system SHALL group entries by the kind of relation MyAnimeList gives, in this order:

1. Sequels and prequels form a main line.
2. A main line that is a side story, summary or part of the full story of another hangs from it, whole.
3. A link is refused when either side calls it spin-off, alternative version, alternative setting, character or other.

#### Scenario: Seasons with a gap

- **WHEN** the user has seasons 1 and 3, and 2 links them
- **THEN** both are in one card

#### Scenario: Another version

- **WHEN** the user has "Fullmetal Alchemist" and "Fullmetal Alchemist: Brotherhood", which MyAnimeList calls alternative versions
- **THEN** they are two cards

#### Scenario: Sides that disagree

- **WHEN** A says B is its spin-off, and B says A is its parent story
- **THEN** they are not grouped

#### Scenario: A meeting of two anime

- **WHEN** one special hangs from two main lines that are not otherwise linked
- **THEN** it goes with the one whose first entry came out first, and the two stay separate

#### Scenario: Not known yet

- **WHEN** an entry has just been added, or MyAnimeList did not answer
- **THEN** it has a card of its own, as today, until its relations are known

### Requirement: The card

The library and the shelves of Início SHALL show one card for each group with two or more members. An entry that is the only member of its group keeps today's card.

| On the card | Value | Status |
|---|---|---|
| Name | The first season's; without seasons, the first entry's | [Assumption] |
| Cover, and colours of the spine | The latest season out, among the members | [Decision] |
| Status | That of the current entry | [Decision] |
| Score | Average of the seasons with a score, one decimal; films and extras do not count | [Decision] |
| Line under the name | With two or more seasons, which one is current, and the episode: "3 de 4 · Ep. 5" | [Decision], with the mock |
| Favourite | When any member is. The button of the card stays that of the current entry | [Assumption] |

#### Scenario: Cover

- **WHEN** the members are seasons 1 and 2, already out, and season 3, announced
- **THEN** the cover is that of season 2
- **AND** a season being aired counts as out

#### Scenario: No season out

- **WHEN** no member is a season already out
- **THEN** the cover is that of the latest film or extra out, or else of the first member

#### Scenario: Score

- **WHEN** the seasons have 9, 8 and none, and a film has 6
- **THEN** the card shows 8.5

#### Scenario: Only films have a score

- **WHEN** the group has seasons and none has a score
- **THEN** the card has no score; the average of films is used only when no member is a season

### Requirement: The current entry

An entry not yet released does not count, unless no member is out [Decision]. The system SHALL choose the current entry among the others by the first rule that finds one:

1. in progress, the last touched;
2. paused, the last touched;
3. not seen yet (to watch, or owned), the first in order: seasons, then films and extras, each by release;
4. dropped, when it is the last season among the members;
5. completed, the last season; without seasons, the last entry.

What is missing from the library never changes the status of the card [Decision].

#### Scenario: Different statuses

- **WHEN** season 1 is completed, 2 is in progress and 3 is in the queue
- **THEN** the card is in progress, and appears under that filter only. Since [spec 0029](0029-lists-search-releases-dragging.md), a waiting entry of it also appears under its own status

#### Scenario: Between seasons

- **WHEN** season 1 is completed and 2 is in the queue
- **THEN** the card is in the queue, not among the completed

#### Scenario: A film left

- **WHEN** every season is completed and a film is in the queue
- **THEN** the card is in the queue

#### Scenario: Next season announced

- **WHEN** every season out is completed, and season 4, not yet released, is in the queue
- **THEN** the card is completed, and the release shows in "Próximos lançamentos" and in the calendar

#### Scenario: Nothing out yet

- **WHEN** the only members are announced ones
- **THEN** the current entry is chosen among them by the same rules

#### Scenario: Dropped

- **WHEN** season 1 is completed and 2, the last one, was dropped
- **THEN** the card is dropped

#### Scenario: New season not added

- **WHEN** every member is completed and season 4 exists outside the library
- **THEN** the card is completed

### Requirement: Actions on the card

Every action of the card and its panel SHALL apply to the current entry alone, and the panel SHALL name it [Assumption]. None applies to several entries.

#### Scenario: Next episode

- **WHEN** season 1 is completed, 2 is in the queue, and the user records an episode from the card
- **THEN** episode 1 of season 2 is recorded

#### Scenario: Last episode, and undo

- **WHEN** the user records the last episode of season 2, and season 3 is in the queue
- **THEN** the notice names season 2, and the card goes on to season 3
- **AND** "Desfazer" takes back the episode of season 2

#### Scenario: Giving a score

- **WHEN** the user presses the star of the card
- **THEN** the score opened is that of the current entry, under its name, and the average changes after saving

#### Scenario: Removing

- **WHEN** the user removes from the library through the card
- **THEN** the question names the season, and only it is removed

### Requirement: Finding and sorting

Filters, sorting, counting and paging of the library SHALL work on cards.

- **Status, minimum score, no score:** those of the card.
- **Text:** the name of any member, or of the group.
- **Genre, studio, year, tag, favourite, list, finished:** the card passes when one member does. What is asked of a genre, studio and year must be true of the same member.
- **Sorting:** last touched, added, finished and listed use the latest of the members; score and name use the card's.

#### Scenario: Year

- **WHEN** seasons came out in 2019 and 2024, and the filter is from 2023 on
- **THEN** the card appears

#### Scenario: Count

- **WHEN** the library has 60 anime entries in 35 cards
- **THEN** the counter says 35

#### Scenario: Entries of a list

- **WHEN** a list has seasons 1 and 2 of an anime of the library
- **THEN** the list shows one card, and neither counts as outside the library

### Requirement: Início

"Continuar", the next releases and the extra shelves SHALL show one card per anime.

#### Scenario: Card that stays put

- **WHEN** recording an episode makes another season the current one
- **THEN** the card stays in its place on "Continuar"

#### Scenario: Two seasons with a release

- **WHEN** two members have a release coming
- **THEN** the anime appears once, with the soonest one, and the season it belongs to is named

"A seguir", on the calendar, asks for the same releases as Início [Evidence: frontend/src/components/calendar/NextUp.tsx:13], so it shows an anime once too. The month of the calendar stays per season.

### Requirement: The page

The page of any entry of a group SHALL show the name of the anime and a selector with the parts "Temporadas", "Filmes" and "Extras", showing only those that have something. Below it is today's page of the chosen entry: status, score, dates, synopsis, episodes and tabs.

#### Scenario: From the card

- **WHEN** the user presses the card
- **THEN** the page opens on the current entry, with it marked in the selector

#### Scenario: Another season

- **WHEN** the user chooses another season
- **THEN** its page takes the place of this one, and "Voltar" returns to where the user came from, not to the season before

#### Scenario: From elsewhere

- **WHEN** a season is opened from the calendar, search or Descobrir
- **THEN** that season opens, with the same selector

#### Scenario: Missing from the library

- **WHEN** season 3 or a film exists and is not in the library
- **THEN** it appears dimmed, in its place in the order, with a button to add it
- **AND** adding works as today, for that entry only

#### Scenario: Only one entry

- **WHEN** MyAnimeList knows no other entry of the anime
- **THEN** the page is as today, with no selector

#### Scenario: Related titles

- **WHEN** an entry is already in the selector
- **THEN** it leaves "Da mesma história" on the page; spin-offs and other versions stay there

### Requirement: Correcting a group

The user SHALL be able to take an entry out of a group and to put a card in another, from the "⋯" menu of an anime in the library. The choice is of each user and wins over MyAnimeList.

#### Scenario: Separate

- **WHEN** the user chooses "Separar deste anime"
- **THEN** that entry gets its own card, the others stay together, and the notice offers "Desfazer"

#### Scenario: Join

- **WHEN** the user chooses "Juntar a outro anime" and picks one of the anime in the library
- **THEN** every entry of the first group goes to the chosen one, and the notice offers "Desfazer"

#### Scenario: After an update

- **WHEN** the relations are fetched again
- **THEN** what was separated or joined stays so

#### Scenario: Going back

- **WHEN** an entry was moved by hand
- **THEN** its menu offers "Voltar ao grupo original"

### Non-functional requirements

- **Speed:** a page of 40 cards still answers within 300 ms with the copied library, and the number of queries does not grow with the number of titles, as in spec 0002. `[Confirm]`
- **Provider:** relations are fetched only in the background, never while answering a request, within the 30 requests a minute already set for MyAnimeList [Evidence: src/app/providers/services.py:49-52].
- **Accessibility:** the selector works by keyboard and says which entry is open; the card says how many entries it stands for. Checked at 360 and 1440 px.

## Design

### Approach

The card of a group **is** the card of its current entry, with the name, cover, colours and score of the anime on top. The `id` in the answer stays that of a real entry. The actions already work by this `id` [Evidence: frontend/src/components/card/CardActions.tsx:60-68; frontend/src/app/record.ts:66-72], so they reach the right season with no change on the way to the database.

1. **Relations.** A background job asks MyAnimeList for each anime of the library and follows the accepted relations, also through entries the user does not have. The groups are worked out and stored at the end.
2. **Library.** `library()` reads one row per title in Python, then filters, sorts and cuts the page [Evidence: src/shelfaware/library.py:332-387]. A new step between reading and filtering folds the rows of a group into one. `title_rows()` does not change: Dashboard, Descobrir and continuations use it and stay per season [Evidence: src/shelfaware/stats.py:95; src/shelfaware/discover.py:120; src/shelfaware/completion.py:56].
3. **Page.** The address stays one per entry, `/titulo/anime/mal/{id}`. The answer about the title gains the group, and the selector moves between addresses, replacing the current one in the history.

It mirrors the fold of TMDB seasons into their series on Início [Evidence: src/shelfaware/home.py:176-198] and, on screen, the "Franquia" row of films and games [Evidence: frontend/src/components/title/Franchise.tsx].

### Decisions

| Topic | Choice | Rejected | Status |
|---|---|---|---|
| Source of the groups | MyAnimeList's relations. They say the kind of link, which the rule needs, and give what is missing from the library | TVDB's series, from the AniBridge map: gives season numbers, but 4 of 59 anime were not in the map, some films have no series there, and it does not tell a spin-off. Both together: two sources that may disagree | [Assumption], measured in task 1 |
| What the card is | The current entry, dressed as the anime | A row of its own for the anime: needs an id, and every action and mark would have to learn it | [Assumption] |
| Where the fold happens | In `library()`, on the server | In the front: it only has pages of 40, so counts and pages would be wrong | [Assumption] |
| Where relations are kept | A table by MyAnimeList id, with entries outside the library too | Columns in `ItemInfo`: it has rows only for items, and a missing season has none | [Assumption] |
| Corrections | A table per user | Changing the stored relations: the next update would erase it, and it would affect everyone | [Decision] that it exists; [Assumption] on how |
| Address of the page | One per entry, as today | One per anime: the links from calendar, search and Descobrir would need a translation, and the anime has no id | [Assumption] |

### Data and interfaces

Two tables, one migration each. No table of Yamtrack changes. `AnimeEntry` is `0019_anime_entry`, after `0018_steam_achievements_wishlist` of spec 0015 part B, which reached `main` first. `AnimePlace` comes with task 7.

**`AnimeEntry`**, public data, the same for every user:

| Field | Content |
|---|---|
| `media_id` | MyAnimeList id, unique |
| `title`, `image`, `kind`, `episodes` | What the selector shows; `kind` is the raw format |
| `start_date`, `airing_status` | Order, and whether it is out. The date may have only year, or year and month |
| `relations` | List of id and kind, all kinds, so that a change of rule needs no new fetch |
| `group`, `trunk` | The group, and whether the entry is of its main line; worked out by the job |
| `checked_at` | When it was asked |

**`AnimePlace`**, a correction by a user: `user`, `media_id`, `anchor`. The anchor is the entry whose card this one goes with; itself means a card of its own. One per user and entry.

**Answers:**

- `GET library/`, `home/continue/` and `home/releases/`: a title that stands for several entries gains `group`, absent when alone: `{key, name, image, colors, score, favorite, position, seasons, entries}`. `favorite` says that another member is a favourite; the title's own mark is as before. A release also gains `part`, the name of the entry it belongs to.
- Answers to changes do not carry `group`. They are about one entry, and the front merges them into the card it has [Evidence: frontend/src/app/changes.ts:18-32]; the reading that follows brings the new group.
- `keep`, of "Continuar" and of the releases, accepts the id of any member and finds its card.
- `GET titles/anime/mal/{id}/`: gains `moved` and `group`, null for an anime of one entry: `{key, name, score, entries}`. Each entry is a related title of today [Evidence: src/shelfaware/details.py:222] with `part` (`seasons`, `films`, `extras`), `kind`, `out` and `score`, in the order of release.
- `GET library/` and the lists built on it: a title whose place was corrected gains `moved`, for the panel to offer the way back.
- `PUT` and `DELETE items/{id}/group/`: joins (`{"with": id}`) or separates (`{"with": null}`); `DELETE` returns to the original. Each answers a signed token, and `POST items/{id}/group/undo/` puts back what the change found, also earlier corrections. 409 with `alone`, `same_group`, `not_moved` or `undo_expired`.

**Job:** in the "Fetch durations" task, after what it already does and within its minute [Evidence: src/shelfaware/tasks.py:19-27]; and a command, `fetch_anime_groups`, that does everything at once. First what was never asked, then what is old: 7 days for a group with something being aired or announced, 30 for the others [Assumption]. A walk stops at 100 entries, and what is beyond is left out [Assumption].

### Errors and edge cases

| Case | Behaviour |
|---|---|
| MyAnimeList does not answer | What is stored stays; asked again in the next run |
| An entry no longer exists there | Its stored data stays while someone has it in the library |
| Relations that go around in circles | Each entry is visited once |
| Several viewings of a season | Today's rule: the latest entry of the title counts, before grouping |
| No date | After those with one, by id |
| The group changes because a new relation appeared | The cards follow at the next reading; corrections stay |
| Joining to a title that was itself moved | It goes to where that one is |
| Two devices correct the same entry | The last one wins |
| Separating an entry that others were joined to | They stay with the others, not with the one that leaves |
| Name of a group joined by hand | Same rule: the first season by release, of either side |

## Affected modules

| Module | Change | Evidence |
|---|---|---|
| `src/shelfaware/anime_groups.py` (new) | Relations, groups, corrections | mirrors src/shelfaware/info.py:43-107 |
| `src/shelfaware/anime_cards.py` (new) | The fold: current entry, name, cover and score | |
| `src/shelfaware/models.py`, `migrations/0019_*` | Two tables | see "Data and interfaces" |
| `src/shelfaware/tasks.py`, `management/commands/fetch_anime_groups.py` (new) | The job | tasks.py:19-27 |
| `src/shelfaware/library.py` | Fold, filters and sorting on cards, `keep`, `_outside` | :167-240, :332-412 |
| `src/shelfaware/home.py` | Releases: today it looks up each card by the id it asked for, which fails when another season answers | :199-207 |
| `src/shelfaware/details.py`, `api/{serializers,views,urls}.py` | Group in the answers; the correction | details.py:204-219; serializers.py:144; views.py:98 |
| `src/app/providers/mal.py`, `services.py` | Read only | mal.py:94-154 |
| `src/shelfaware/sources.py` | A query like `sequels()`, with every kind of relation | :163-183 |
| `frontend/src/components/{Card,LibraryShelves}.tsx`, `card/*`, `shelf/{Book,Shelf}.tsx`, `title.ts` | Name, cover, score and line of the anime; the season in the panel | Card.tsx:52-110 |
| `frontend/src/app/{home,changes}.ts` | Keys that survive a change of season | home.ts:30-49 |
| `frontend/src/routes/title.tsx`, `components/title/*` | Selector, menu, related titles | title.tsx; TitleTabs.tsx:30-92 |
| `frontend/src/i18n/{pt-BR,en}.ts`, `api/schema` | Texts; `npm run gen:api` | |

## Security and privacy

- What goes to MyAnimeList is what goes today: ids of public titles. Walking the relations also asks about entries the user does not have.
- Corrections are personal data of each user, and are only read and changed by their owner. The two ids of a correction must be of titles in their library.
- Covers of missing entries come only from the addresses already accepted for MyAnimeList.

## Rollout

The migration only adds tables. Until the job runs, every season has its own card, as today; `fetch_anime_groups` fills everything at once, with an estimated 5 to 10 minutes for about 200 entries at 30 a minute `[Confirm]`. Going back to the previous image leaves the tables unused and nothing else changes, since no entry was touched.

## Tasks

**Part A, groups and library**

1. Table, query and job, with no change on screen. Run on a copy of the owner's data and **show the owner the list of groups** before going on. **Verify:** tests of the rules (gap, alternative version, sides that disagree, special of two anime, circle, failing provider); count of groups, entries asked, and time.
2. Mock of the card and of the page, on desktop and phone, approved by the owner. **Verify:** answers questions 1 and 2.
3. Fold in `library()`: current entry, card, filters, sorting, counts, lists. **Verify:** a test per scenario; number of queries; time of a page on the copy; Dashboard and Descobrir answer the same as before.
4. Início: "Continuar", releases and shelves. **Verify:** tests of two seasons with a release, and of the card that stays put after the last episode.
5. Card, spine and panel. **Verify:** front tests, including undo after the change of season; browser at 360 and 1440 px.

**Part B, page and corrections**

6. Group in the answer, selector, missing entries, related titles. **Verify:** tests with and without a group, and with the title outside the library; browser on a long anime and on one with films.
7. Separate, join and go back. **Verify:** tests of each, of another user's title, and of a new fetch after the correction; undo in the browser.

Part A can go to the instance alone: the card opens the page of the current season, whose "Da mesma história" still leads to the others.

### Task 1, measured on 2026-12-25

With a copy of the instance's database, against MyAnimeList:

- 67 anime of the library became **32 cards**; 13 of them join two or more of the owner's entries.
- 147 entries asked in 4 min 8 s. The largest group has 24.
- One pair of the owner's stays apart though MyAnimeList links it: a music video, called "other".
- No line with two or more TV seasons ended up hanging as an extra.
- Short ONA series of the main line count as seasons, and one of them can name the group (a film series of "Biohazard" takes the name of its 2021 ONA).
- **Five anime with everything released already seen would show "Quero assistir"**, because the next season, not out before 2027, is in the queue. Decided on 2026-12-25: they do not count.

### Tasks 3 to 5, measured on 2026-12-25

With another copy of the instance's database:

- Anime: **32 cards**, 20 under "Concluído". The five anime above show "Concluído".
- A page of the library, all media (1148 titles): 30 ms and 38 queries. Anime alone: 11 ms and 15 queries; anime completed: 9 ms and 15 queries. The number of queries does not grow with the number of titles (test).
- In the browser at 1440 and 360 px: no page error and nothing wider than the screen. The card being watched reads "3 de 6 · Ep. 3", and the panel names the season under the name of the anime.
- Tests: 765 of 766 of the fork pass; the one that fails (`test_the_preview_announces_no_status_for_what_is_seen_again`, of streaming) also fails on `main`. 343 of the front pass.

### Tasks 6 and 7, measured on 2026-12-25

With the same copy:

- The data of the page of the largest group (24 entries): 169 ms the first time and 16 queries; a group of 8: 7 ms and 16 queries.
- In the browser at 1440 and 360 px: choosing a season does not add to the history, "Voltar" leaves the anime, separate with "Desfazer" and the list of "Juntar" work, no page error and nothing wider than the screen.
- On a wide screen of 900 px of height the tabs of the selector show without scrolling, and the covers do not: the header of the page is taller than in the mock.
- Tests: 785 of 786 of the fork pass (the same one of streaming fails); 352 of the front.

The actions to correct a group are in the panel of the card and under the selector of the page. A card of one entry offers "Juntar" in its panel only.

## Acceptance criteria

- [ ] No anime of the copied library appears in two cards, except versions, spin-offs and what was separated by hand.
- [ ] Each status filter shows an anime at most once, and an anime is under one status only.
- [ ] Recording, scoring, changing status, removing and undoing from the card change only the season named in the panel.
- [ ] The number of entries in Yamtrack, their statuses, scores and dates are the same before and after the update.
- [ ] Dashboard, search, Descobrir and the month of the calendar answer the same as before.
- [ ] From the card, any season or film of the anime is reached in one press on its page.
- [ ] A correction stays after the relations are fetched again.

## Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| MyAnimeList calls "side story" something the owner sees as another anime | Medium | Medium | The list of groups is reviewed in task 1, before any screen; separating by hand |
| Recording in the wrong season | Low | High: changes real history | One entry per card at any moment, named in the panel and in the notice; undo |
| A completed anime leaves "Concluído" because of a forgotten film or special in the queue | Medium | Low | Follows from the decision on status; seen in task 1 with the real data. If it bothers, films and extras stop counting for the status |
| A season finished and not scored is not found under "sem nota", because another has a score | Medium | Low | The selector shows each season's score |
| The Dashboard counts seasons and its links open the library, which counts cards: two numbers for the same thing | High | Low | Question 3 |
| A new season of a group joined by hand comes in alone | Low | Low | Join again |

## Open questions

| # | Question | Owner | Blocks |
|---|---|---|---|
| ~~1~~ | ~~The line under the name~~ "3 de 4 · Ep. 5", choice A of the mock (2026-12-25). "Temporada 3" would be wrong, since MyAnimeList counts "Season 3 Part 2" as an entry of its own | | |
| ~~2~~ | ~~How the selector looks~~ A row of covers, as "Franquia" (2026-12-25) | | |
| 3 | Should the Dashboard say "35 animes · 60 temporadas"? Out of scope today | Project owner, after using it | Nothing |
| ~~4~~ | ~~Do the relations of MyAnimeList group the owner's anime as expected?~~ Answered on 2026-12-25: go on | | |
| ~~5~~ | ~~Should an entry not yet released count for the status of the card?~~ No, unless the group has nothing else (2026-12-25) | | |

## References

Mock: page "Anime" of the [canvas of the other screens](https://claude.ai/artifact/RYczQUVRRa2cV6dk6J8xEw#page-anime): the title page on desktop and phone, the choices for the line under the name (question 1), the selector as covers or buttons (question 2) and the menu to separate and join.

`docs/shelfaware/organizacao-do-codigo.md` (own tables, tests), specs 0002, 0003, 0004, 0014, 0017 and 0019, and the code cited above.
