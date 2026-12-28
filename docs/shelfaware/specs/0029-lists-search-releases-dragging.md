# Spec 0029: Lists: finding titles, titles not out yet, and dragging

- **Status:** Approved by the owner on 2026-12-28. Built. In `main` and on the instance, validated by the owner on 2026-12-28
- **Date:** 2026-12-28
- **Owner:** Project owner
- **Related:** [spec 0002](0002-library.md) (search), [spec 0020](0020-anime-seasons-one-card.md) (`AnimeEntry`), [spec 0026](0026-lists-and-goals.md) (lists; this changes how a goal counts)

Labels: `[Evidence: path]` fact from the code · `[Decision]` confirmed by the owner · `[Assumption]` inferred, not confirmed · `[Confirm]` needs a measurement.

## Summary

A title is found by any of its names, not only the one stored. A season that waits is found by its status. A goal leaves out what has not come out yet, and takes it in on the day it does. Titles are dragged between sections in the list itself, also on the phone.

## Problem

- The search of the library compares one name [Evidence: src/shelfaware/library.py, `_matcher`]. For an anime that is the Japanese one, so "your lie in april" finds nothing. Of 20 anime sampled, 14 have another name in English.
- It looks for the whole text: "spy f" does not find "SPY x FAMILY".
- "Adicionar títulos" shows only the first page of the catalogue [Evidence: frontend/src/components/lists/AddDialog.tsx]. What comes after it, often what is not out yet, cannot be reached. Nothing filters those titles on purpose.
- An anime is one card, with the status of the entry that matters now, so a season still to come vanishes from "Quero assistir". On a real library, 7 anime did.
- A title not out yet counts in the total, the pace and the draw of a goal, though it cannot be watched.
- Dragging exists only in "Organizar", by a grip that the phone does not have, with no sign of where the title will fall.

## Part A: Finding titles

### Requirement: Any name

Every search of the library SHALL look at the stored name and at the other names of the title: English, synonyms, original and Portuguese, when the source has them [Decision].

- Each word typed must be found in the same name, in any order, as a part of it [Assumption].
- The name shown in the app stays the stored one. In search results and in "Adicionar títulos", the English name comes below it when it is another [Decision].

#### Scenario: English name
- **WHEN** the user types "your lie in april"
- **THEN** "Shigatsu wa Kimi no Uso" is found, with "Your Lie in April" below

#### Scenario: Loose words
- **WHEN** the user types "spy f"
- **THEN** "SPY x FAMILY" is found

### Requirement: A season that waits

The filter of a waiting status ("Quero assistir", "Adquirido") SHALL find an anime when any of its entries has that status, out or not [Assumption]. The card then stands for the first such entry: its status, its place among the seasons, and what is done on the card is recorded on it. Without that filter the card is as spec 0020 says. Other statuses follow the card.

#### Scenario: An announced season
- **WHEN** the first season is completed and the next, not out, is wanted
- **THEN** "Quero assistir" lists the anime, and the library with no filter goes on showing it as completed

### Requirement: The rest of the catalogue

"Adicionar títulos" SHALL offer "Ver mais" while the catalogue has more pages [Decision]. Results of the catalogue show the year, or "Ainda não lançado", when the source tells it in the same answer [Assumption].

When the library has nothing with that name, the button to search the catalogue is the main one, beside the message [Assumption].

## Part B: Not out yet

### Requirement: Waiting for release

A title of a goal that is not out SHALL stay in its place, with "Estreia em {date}" or "Sem data de estreia", and SHALL be left out of the total, the pace, the time left, "Decidir por mim" and "Feito" [Decision]. The goal says how many wait: "0 de 16, 3 aguardando estreia".

On the day it comes out it counts by itself, with no action of the person [Decision].

#### Scenario: Only the month is known
- **WHEN** the source says "2027-10"
- **THEN** it shows "Estreia em outubro de 2027" and waits until the source gives the day or says it is out

#### Scenario: The day comes
- **WHEN** a goal of 16 has a title that comes out today
- **THEN** the total is 17, and the pace is worked out again

#### Scenario: Out, whatever the source says
- **WHEN** the person has watched or is watching a title said to be not out
- **THEN** it counts, as on the card of an anime [Evidence: src/shelfaware/anime_cards.py, `is_out`]

### Requirement: A season still airing

An anime SHALL count from its premiere, not from its last episode [Decision]. When the number of episodes is known and one a week would end after the goal does, the title says "Deve terminar depois do prazo" [Decision]. With the number unknown there is no such notice.

### Requirement: Closing a goal

- Everything out is done, and something still comes out within the goal: the goal SHALL stay open, "Em dia, aguardando N" [Decision].
- What is left has no date, or comes out after the end: it SHALL NOT keep the goal open [Decision].
- After the end date the goal closes as today. "Repetir com o que ficou" takes also what never came out [Assumption]. A goal that ended goes by what was out on its last day, so a later release does not change its numbers [Assumption].

Lists that are not goals show the date of release too, and count as today [Assumption]. A goal with nothing out yet shows no pace.

## Part C: Dragging

### Requirement: Drag the cover

In a list filled by hand and not closed, a cover SHALL be dragged within its section and to another [Decision]:

- a gap opens where it will fall, and the section under it is highlighted;
- empty sections, hidden otherwise, appear while dragging;
- near the edge, the page scrolls;
- on touch, holding the cover starts it; a short touch opens the title, and sliding scrolls;
- Esc, or letting go outside, changes nothing;
- the change is saved at once, with "Desfazer".

It works with "Todos" on. In "Faltam" and "Feitos" part of the order is hidden, so there it does not start [Assumption].

"Organizar" stays, to name, create and join sections, and for the keyboard: arrows and the choice of section [Decision].

#### Scenario: To an empty section
- **WHEN** the user drags a cover and a section has no titles
- **THEN** the section appears, takes the cover, and stays

#### Scenario: The save fails
- **WHEN** the server does not take the change
- **THEN** the cover goes back and a message says so

## Design

| Topic | Choice | Rejected |
|---|---|---|
| Names of an anime | `AnimeEntry.names` and `.english`, in the request already made to MyAnimeList (`alternative_titles`) | A table of names: one more to keep in step |
| Names of films, series and games | `ItemInfo.names` and `.english`, in the requests `companies.py` already makes (TMDB `translations`, IGDB `alternative_names`); both come in one answer | Asking while the user types |
| Search | The stored names are read only when something is typed, beside `Row.names` | Searching MyAnimeList for each word typed |
| Year and English name in the catalogue | A second request per page of results, of our own, in `sources.py`; without it the results go on | Changing Yamtrack's search: the fork leaves its providers alone |
| Release of an anime | `AnimeEntry.start_date` and `.airing_status`, already refreshed every 7 days for what is not over. Anime that are only on a list are asked too: today only those of the library are [Evidence: src/shelfaware/anime_groups.py, `_seeds`] | Yamtrack's calendar: it has no title that is only on a list |
| Release of the rest | `ItemInfo.released_on`, as the source writes it ("2027", "2027-10" or the day), asked again every 7 days while not out | Keeping only the year, as today |
| Unknown release | Counts as out, except an anime that MyAnimeList says is not | Hiding it from the goal: old titles with no date would vanish |
| Dragging | dnd-kit (`@dnd-kit/core` and `sortable`, MIT): touch, scrolling near the edge, several lists, React 19 | The browser's own dragging, used today in "Organizar": it does not work on touch |
| Saving the order | `PUT lists/{id}/order/`, as today | |

Whether a title is out is worked out when read, in the time zone of the server, so no job has to run on the day.

What is already stored is asked again once, in the background, in the runs of one minute that exist. Until then, a title is found by the name it has now.

## Measured, part A

On a copy of a real library of 1376 titles:

- "your lie in april" found nothing before; it finds the anime now.
- A search took 23 to 36 ms before, and 36 to 53 ms with the other names.
- Asking again: 699 of 704 films and series and 171 of 171 anime came with names; 472 of 634 games. At the pace of the background job, about two hours.
- Not checked: the screens in a browser.

## Measured, part B

On a copy of a real library:

- 3 of the 20 titles of the goal wait; the lists with everything out give the same numbers as before.
- 113 of 1419 stored titles are asked again for their date; 26 of 27 titles on lists came with one.
- The goal and its card at 360 and 1440 px, with made-up data.

## Checked, part C

In a browser, with made-up data and a simulated touch screen: to an empty section and inside one, Esc and letting go outside, a plain click and a short touch open the title, sliding scrolls, holding drags. Not yet tried on a real phone.

## Out of scope

Changing the names shown in the app; goals that count seasons of a series; dragging in automatic lists; dragging from one list to another.

## Tasks

**Part A**
0. A season that waits, found by its status. **Verify:** a test per case; on a copy of a real library, no wanted season is left out. Done first.
1. Names stored, and the search by words. **Verify:** tests with English, Portuguese and loose words; time of a search on a copy of the library, before and after.
2. English name in the results, and "Ver mais". **Verify:** front tests; a title of the second page is added.

**Part B**
3. Release dates, also of titles only on a list. **Verify:** tests with day, month, year and none; the number of requests on a copy.
4. How a goal counts and closes. **Verify:** a test per scenario, with the day moved; goals with everything out give the same numbers as before.
5. The screen: list, panel, cards, Início, draw. **Verify:** front tests; browser at 360 and 1440 px.

**Part C**
6. Dragging. **Verify:** front tests of the order sent and of undoing; browser with mouse and touch, wide and phone.

Each part can go to the instance alone.

## Risks

| Risk | Mitigation |
|---|---|
| A provider moves a date and the total changes | The panel always says how many wait |
| Synonyms bring titles nobody meant | A match in the stored or English name comes first |
| Holding a cover fights with scrolling on the phone | Tried on a real phone by the owner before it is called done |
