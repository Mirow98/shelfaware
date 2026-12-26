# Spec 0012: Adjustments from real use

- **Status:** Approved by the owner on 2026-12-24, with three changes (date asked on every screen, a whole season recorded undated, an "x" on each tag). Parts A and B implemented on `feat/usability` (2026-12-24). Part C, from the owner's notes after using part B, implemented on 2026-12-25. Validated by the owner on 2026-12-26. In `main` and on the instance
- **Date:** 2026-12-24
- **Owner:** Project owner
- **Related:** [spec 0001](0001-front-base.md) (shelf), [spec 0002](0002-library.md) (card actions, filters, tags), [spec 0003](0003-details.md) (episodes), [spec 0011](0011-discover.md) (Descobrir)

Labels: `[Evidence: path:line]` fact from the code · `[Decision]` confirmed by the owner · `[Assumption]` inferred, not confirmed · `[Open]` waiting for the owner · `[Confirm]` needs a measurement or a human check.

## Summary

After using the front on desktop and on a real phone, the owner approved it and listed ten things to improve. This spec turns them into two parts: **A**, what gets in the way today; **B**, better controls for score, lists, tags and shelves.

## Problem and goal

- **Problem:** some episodes cannot be marked, marking one records a date nobody chose, a notice covers the phone's screen, and score, lists and tags take more steps than they should.
- **Goal:** everyday records take fewer steps, and nothing on screen is in the way.
- **Success:** the acceptance criteria pass, and the owner no longer has to correct a date after marking an episode.

## Scope

| In scope | Out of scope (non-goals) |
|---|---|
| Marking episodes with no air date [Decision] | Fetching the missing dates from another provider |
| Asking the date wherever something is marked as watched, on every screen [Decision] | Asking it for hours played and pages read, which have their own form [Assumption] |
| Closing the undo notice [Decision] | A history of notices |
| Phone shelf where covers do not pass over the furniture [Decision] | A new look for the shelf |
| Status icons wherever a status is shown or chosen [Decision] | New statuses |
| Ten stars with halves, everywhere a score is given [Decision] | Changing the 0 to 10 scale |
| One searchable multiple choice, for lists and for the tag filter [Decision] | Genre, year and platform filters: spec 0013, which will reuse it |
| Adding and removing own tags beside the genres [Decision] | Tags scoped to media types (spec 0002, "Later") |
| Shelves that slide on desktop [Decision] | Capturing the ordinary wheel [Decision] |
| pt-BR and English, desktop and phone | Yamtrack's screens |

## Users and scenarios

1. **Old series:** the owner opens a series whose episodes have no air date and marks the ones they remember, without a date.
2. **After an episode:** taps the mark on the phone, sees today filled in, confirms; the notice does not hide what they want to press next.
3. **Rating:** slides a finger over the stars to 8.5 and lifts it.
4. **Browsing:** drags a shelf of Descobrir with the mouse.

## What was measured

Read from the owner's instance on 2026-12-24, read-only.

| Fact | Consequence |
|---|---|
| 267 scores, all in whole or half points, none 0 | Ten stars with halves can show every one |
| Quick-mark preference: current date | Today comes filled in |
| 2 lists, 1 own tag | Search matters as they grow; with few options it must not get in the way |

## Requirements

### Part A

### Requirement: Episodes with no air date

An episode without an air date SHALL be markable [Decision]. Today it counts as not released, except in manual series [Evidence: src/shelfaware/details.py:299], and both the button and the server refuse it [Evidence: frontend/src/components/title/Episodes.tsx:238; src/shelfaware/episodes.py:134].

An episode with a date in the future SHALL stay unmarkable.

#### Scenario: Marking one
- **WHEN** the user marks an episode the provider lists without a date
- **THEN** it is recorded and can be undone, like any other
- **AND** its line still says there is no air date

#### Scenario: Marking the season
- **WHEN** the user marks all the released episodes of a season
- **THEN** an undated episode is included if a later episode of the season or a later season has aired, or the series has ended [Assumption]
- **AND** the number in the button, in the question and in what is recorded is the same

#### Scenario: Announced, not dated
- **WHEN** a series still airing has undated episodes after the last one that aired
- **THEN** "mark all" and "what comes next" leave them out, and each can still be marked by itself

### Requirement: The date of what was watched

Wherever the user marks something as watched, the system SHALL first ask when, with now filled in [Decision]: the episode line and main button of the title page, the quick button and panel of a card (Início, Biblioteca), Calendário, the grid of anime episodes, a status changed to "Concluído" and a title added from the catalogue as "Concluído". The dialog already exists for watching again [Evidence: frontend/src/components/title/WhenDialog.tsx], and Descobrir's "Já vi" already asks.

A whole season or series is the exception: see below.

#### Scenario: Today
- **WHEN** the user confirms without changing anything
- **THEN** it gets the current date

#### Scenario: No date
- **WHEN** the user presses "Sem data"
- **THEN** it is recorded without a date in that one press
- **AND** it does not count in "Seu mês" nor appear in Calendário's consumption

#### Scenario: Giving up
- **WHEN** the dialog is closed
- **THEN** nothing is recorded, and the focus returns to where it was

#### Scenario: Another day
- **WHEN** the user picks a past day for an anime episode, which has no date of its own
- **THEN** it counts on that day in "Seu mês", Calendário and Dashboard

"Sem data" SHALL also be offered when watching again.

### Requirement: A whole season or series

Marking a season's released episodes, and completing or adding a series as "Concluído", SHALL record every episode without a date and without asking for one [Decision]. The confirmation that says how many episodes will be marked stays [Assumption].

#### Scenario: Mark all
- **WHEN** the user confirms "mark all" of a season
- **THEN** the episodes are recorded undated, and can be undone

#### Scenario: What comes next
- **WHEN** episodes after the latest dated one were already recorded without a date
- **THEN** what comes next skips them, instead of offering to watch one of them again

### Requirement: Closing the notice

Every notice SHALL have a close button with a target of at least 44 px on touch [Decision].

#### Scenario: Closing
- **WHEN** the user closes a notice that offers "Desfazer"
- **THEN** it goes away at once and what was recorded stays

#### Scenario: Touch
- **WHEN** a finger touches the notice and leaves
- **THEN** the time to disappear runs again. Today a touch may hold it, since pointer and focus pause it [Evidence: frontend/src/app/notices.tsx:58] [Confirm]

#### Scenario: Panel open
- **WHEN** a notice shows while a panel or dialog is open on a phone
- **THEN** it does not cover the buttons at the bottom of that panel

### Requirement: Shelf on the phone

While the covers slide, they SHALL NOT appear over the parts of the furniture that stand still. Today the furniture is the background of the box that scrolls, so its sides stay behind the covers [Evidence: frontend/src/components/shelf/Shelf.tsx:88; frontend/src/components/shelf/size.ts:30]. The cause of what the owner saw is to be reproduced first [Confirm].

#### Scenario: Sliding
- **WHEN** the user slides a shelf at 360 px
- **THEN** each cover disappears behind the sides of the furniture, and stands on the board
- **AND** the height of the shelf does not change

### Requirement: Status icons

Every place that shows or offers a status SHALL use the icons that the title page already has [Decision] [Evidence: frontend/src/components/title/statusIcons.ts]: the filter, the card panel, the options of the status menu, the menu that adds a title, and the line of the card when it says the status.

#### Scenario: Icon and name
- **WHEN** a status is shown
- **THEN** the icon comes with its name, and is hidden from screen readers

### Part B

### Requirement: Ten stars

Wherever a score is given, the system SHALL show ten stars, each worth one point, with halves [Decision]. It replaces the minus and plus buttons of the card, of the card panel and of the title page, and the ten numbers of "Já vi" in Descobrir [Evidence: frontend/src/components/card/ScoreStepper.tsx; frontend/src/components/title/About.tsx:78; frontend/src/components/discover/SeenForm.tsx].

#### Scenario: Pressing
- **WHEN** the user presses the left or the right half of the eighth star
- **THEN** the score is 7.5 or 8, saved at once, with "Desfazer"

#### Scenario: Sliding
- **WHEN** the user presses and slides over the stars, with finger or mouse
- **THEN** the stars and the number follow, in half points, and it is saved when released
- **AND** neither the page nor the panel scrolls meanwhile

#### Scenario: Giving up
- **WHEN** a slide ends far above or below the stars, or Esc is pressed
- **THEN** the earlier score stays

#### Scenario: Removing
- **WHEN** a title has a score
- **THEN** a "Tirar nota" button removes it, with "Desfazer"

#### Scenario: Keyboard and screen reader
- **WHEN** the stars have the focus
- **THEN** they are one slider: arrows change half a point, Home and End go to 0.5 and 10, Enter saves, and the value is read as "8,5 de 10"

#### Scenario: Small covers
- **WHEN** the score is opened over a cover where ten stars do not fit
- **THEN** they open in a small panel beside it, not over the cover

#### Scenario: Phone
- **WHEN** the window is 360 px wide
- **THEN** the ten stars fit in one row, at least 28 px wide and 44 px high each

### Requirement: Searchable multiple choice

The system SHALL have one component to choose several options with a search field, used by "Listas" of a title and by "Minhas tags" in the filter of Biblioteca [Decision]. Both are rows of chips today [Evidence: frontend/src/components/card/ListPicker.tsx:63; frontend/src/components/FilterPanel.tsx:24].

#### Scenario: Choosing
- **WHEN** the user opens it and types part of a name, without minding case or accents
- **THEN** only the matching options stay, the chosen ones marked
- **AND** several can be chosen without it closing

#### Scenario: What is chosen
- **WHEN** it is closed
- **THEN** the chosen options stay in sight, each with a button to take it out

#### Scenario: Nothing found
- **WHEN** no option matches
- **THEN** it says so

#### Scenario: Keyboard
- **WHEN** it is used without a mouse
- **THEN** arrows move, Enter chooses, Esc closes, and the focus returns to where it was

### Requirement: Tags on the title page

The row of genres and tags SHALL end with a "+" that adds an own tag without opening "Listas e tags", and each own tag SHALL have an "x" that removes it [Decision]. The row already shows own tags [Evidence: frontend/src/components/title/About.tsx:118].

#### Scenario: Adding
- **WHEN** the user presses "+" and types
- **THEN** existing tags are suggested, and a new name creates one
- **AND** the tag shows in the row at once, with "Desfazer"

#### Scenario: Without genres or tags
- **WHEN** a title in the library has neither
- **THEN** the "+" shows, with its name

#### Scenario: Pressing a tag
- **WHEN** the user presses a tag in the row
- **THEN** it opens Biblioteca filtered by it, as today

#### Scenario: Removing
- **WHEN** the user presses the "x" of a tag
- **THEN** it leaves the title, with "Desfazer"

#### Scenario: Not in the library
- **WHEN** the title is not in the library
- **THEN** there is no "+"

### Requirement: Shelves that slide on desktop

Rows that scroll sideways SHALL also move by dragging with the mouse, by the sideways gesture of a touchpad and by Shift with the wheel [Decision]. The ordinary wheel SHALL keep scrolling the page [Decision]. In Descobrir they also get previous and next buttons [Assumption].

#### Scenario: Dragging
- **WHEN** the user drags a row by a cover
- **THEN** the row follows, and letting go does not open the title

#### Scenario: Shelves with pages
- **WHEN** the user drags a shelf of Início or Biblioteca sideways, or uses the gesture or Shift with the wheel
- **THEN** it turns one page per movement, with the same buttons as today [Evidence: frontend/src/components/shelf/ShelfRow.tsx:35]

#### Scenario: Wheel
- **WHEN** the pointer is over a shelf and the wheel turns
- **THEN** the page scrolls and the shelf stays

### Non-functional requirements

- **Accessibility:** everything by keyboard with visible focus; touch targets of at least 44 px, except the width of a star; dragging is never the only way.
- **Size:** at 360 px the page does not scroll sideways.
- **Stability:** nothing on the page moves when a score, a tag or a list changes, except the row that grows.
- **Languages:** pt-BR and English.

## Affected modules

| Module | Change |
|---|---|
| `src/shelfaware/details.py`, `episodes.py`, `actions.py` | One rule for "can be marked" and one for "counts as released" [Evidence: details.py:299; episodes.py:134, 182; actions.py:281] |
| `src/shelfaware/api/` | The season answers whether each episode can be marked and counts as released; schema and client types regenerated |
| `frontend/src/components/title/` | `Episodes`, `MainAction`, `WhenDialog`, `About`, `StatusMenu` |
| `frontend/src/components/card/` | `ScoreStepper` gives way to the stars; `ListPicker`, `StatusPicker`, `TagEditor`, `CardActions`, `TitlePanel` |
| `frontend/src/components/shelf/`, `discover/` | Furniture and scrolling; sliding on desktop; `SeenForm` |
| `frontend/src/components/FilterPanel.tsx`, `catalogue/AddMenu.tsx` | Tag filter and icons |
| `frontend/src/app/notices.tsx` | Close button, touch |
| `frontend/src/components/ui/` | New: stars and multiple choice |

Yamtrack's code is not changed, and there is no migration.

## Design

### Decisions

| Topic | Options | Choice | Reason | Status |
|---|---|---|---|---|
| Date when marking | Always without a date / follow the account's preference / ask, with today filled in | Ask on every screen, with "Sem data" beside it | Dates feed "Seu mês" and Calendário; one more tap | [Decision] |
| Date of a whole season | Ask / today / none | None, without asking | One date for dozens of episodes is rarely true | [Decision] |
| Date of an anime episode | Move the history record to that day / keep the record and write the day beside it | Keep it, and write the day beside it | Moving it would reorder the history that the counts are read from | [Assumption] |
| Wheel over a shelf | Turns the shelf / keeps scrolling the page | Keeps scrolling the page | The page would stop at every shelf | [Decision] |
| Undated episodes in "mark all" | Always / never / when they are known to be out | When known to be out | "Always" would mark episodes only announced | [Assumption] |
| Saving a score | On release / with a confirm button | On release, with "Desfazer" | One step, as in Letterboxd | [Assumption] |
| Stars | A library / own component | Own, over a `slider` role | Halves, sliding and the shelf's colours; no new dependency | [Assumption] |
| Multiple choice | `cmdk` or similar / own, over the Radix dialog already in use | Own | Two uses and a third in spec 0013; no new dependency | [Assumption] |
| Own tags in the row | An "x" on each / removing in the panel | An "x" on each | One press; "Desfazer" covers a mistake | [Decision] |

### Errors and edge cases

| Case | Behaviour |
|---|---|
| The score fails to save | The earlier score returns, with a notice |
| Two scores in a row | The last one stays; "Desfazer" returns to the one before it |
| A score with other decimals (7.3, from an import) | The number shows as it is; the star is filled up to 7.5; it only changes if the user acts |
| The limit of 20 tags | The notice that exists today |
| A series whose seasons have no first date | The season can be opened and its episodes marked; "what comes next" does not start it by itself |
| A list deleted elsewhere | As today: the choice returns and the lists are read again |

## Security and privacy

No new data, address or permission. Marking an undated episode keeps the checks of who owns the title.

## Rollout and compatibility

Branch `feat/usability`. Part A goes first and can be used without part B. Rolling back is going back to the previous image: there is no migration.

## Acceptance criteria

- [x] An undated episode can be marked and undone; one with a future date cannot.
- [x] "Mark all" records the number it announces, with undated episodes in an ended series and in one still airing.
- [x] Marking asks the date on every screen; "Sem data" takes one press; a whole season is recorded undated without asking.
- [x] The notice closes by its button, and goes away by itself after a touch.
- [x] On a real phone, covers do not pass over the furniture.
- [x] Every status shown has its icon.
- [x] A score with a half can be given by press, slide and keyboard, in every place that gives scores, and removed.
- [x] Lists and the tag filter use the same searchable choice.
- [x] A tag can be added beside the genres.
- [x] Shelves slide by drag, gesture and Shift with the wheel; the wheel scrolls the page.
- [x] Everything works at 360 px, by keyboard, in pt-BR and English.
- [x] The owner used it on desktop and phone.

## Tasks

**Part A: what gets in the way**

1. Rules for undated episodes, API and client types - **Verify:** tests for an undated episode in an ended series, between aired ones, after the last aired one, with a future date, and in a manual series.
2. Date dialog with "Sem data" on every screen, and whole seasons undated - **Verify:** server tests of the counted day per media; front tests for today, no date, another date and giving up.
3. Notice with a close button and touch - **Verify:** front tests; in the browser with emulated touch, with a panel open at 360 px.
4. Phone shelf: reproduce, then fix - **Verify:** images before and after at 360 and 390 px, while sliding; height unchanged.
5. Status icons - **Verify:** front tests; a search shows no status without its icon.

**Part B: better controls**

6. Stars, in the four places - **Verify:** tests for press, slide, keyboard, giving up and removing; at 360 px in the browser.
7. Multiple choice, in lists and tag filter - **Verify:** tests for search with accents, several choices and keyboard.
8. "+" in the row of tags - **Verify:** tests for an existing tag, a new one, the limit, and a title with no tags.
9. Sliding on desktop - **Verify:** in the browser: drag without opening the title, gesture, Shift with the wheel, ordinary wheel.
10. Phone, translations, docs, image, and the outdated status lines of specs 0001 to 0011 - **Verify:** full tests, type check and build; 360 to 1440 px.

## Part A verification

2026-12-24. Server tests: 549 passed. Front tests: 252 passed. Type check and build pass; no migration.

In headless Chromium with a touch phone of 360 px (390 px too for the shelf), against a scratch copy of the development database:

| Checked | Result |
|---|---|
| A season with no air dates (39 episodes, ended series) | One marked with the filled-in date, "mark all" announced and recorded the other 38 |
| "Sem data" on an episode | One press, sent with no date |
| Notice after a touch | Gone 11 s later |
| Notice with a card panel open | At the top, clear of the panel; its "x" closes it and leaves the panel open |
| Shelf while sliding | Before, covers passed over the side walls; after, they go behind them. Same height, page does not scroll sideways |
| Status icons | Card line, card panel, filter |

Not checked in the browser, covered by front tests: Calendário, the anime grid, the status menu and the menu that adds a title.

Left to the owner: the real phone, where the date field follows the device's language.

## Part B verification

2026-12-24. Front tests: 277 passed. Type check and build pass. Server unchanged since part A.

In headless Chromium, against a scratch copy of the development database:

| Checked | Result |
|---|---|
| Stars with a finger, sliding crookedly | 8.5 saved on release; the panel did not scroll |
| Slide ending far above the stars | Nothing saved |
| Star width | 32 px in the card panel and 30.8 px in "Já vi", at 360 px |
| Stars over a cover (1280 px) | Small panel below the cover |
| "+" and "x" on the title page | Tag added by name; the "x" is 44 px on the phone |
| Choice list on a touch phone | Opens from the top and leaves the keyboard closed until the field is pressed |
| Dragging a row of Descobrir by a cover | The row follows and the title does not open |
| Shelf with pages | One page per drag and per Shift with the wheel; the ordinary wheel scrolls the page |
| Widths 360, 390, 768, 1024 and 1440 px, seven pages | No sideways scroll, no script error |

As implemented:

- The stars over a cover always open in the small panel: ten of them never fit a cover at a usable size.
- Dragging with the mouse works on every row that scrolls sideways, not only on the shelves.
- English is covered by the translation test, not looked at on screen.

Not checked: a real touchpad gesture, Firefox, and a real phone.

## Part C: notes after using part B

2026-12-25. The owner sent ten notes and asked for what fits to go into this branch, and the rest into other specs [Decision].

| Note | What was done |
|---|---|
| A day of the month should lead to the calendar | Pressing a day in "Seu mês", or in the year of the Dashboard, opens it in Calendário. On touch the first press only reads the day, as the bars are narrow, and what is read is the link |
| The cover moves when the synopsis opens | Beside the cover a long synopsis scrolls in the space left and the header never grows. On the phone, where it is below the cover, it still opens in full |
| Number fields look raw | One field with its own minus and plus, in hours, minutes, pages, season and episode. Minutes go by 5; any number can be typed |
| Platforms with icons, as badges, and which one was played | Badges in a box of their own, each a button that says "joguei aqui". Several can be marked |
| Tags cannot be searched in "Listas e tags" | The searchable choice of part B everywhere a tag is chosen, now also creating a tag |
| Trailers and gameplay images | A tab for games, from IGDB. YouTube is contacted only when a video is opened |
| The current title should stand out in its sequence, with the progress of the franchise | A larger cover with "Você está aqui", and how many of the released parts are finished |
| Sequence and expansions together | One tab, "Franquia", with a shelf for each |
| The cover still looked odd beside a tall right column (note after trying part C) | It stands at the top of its column, level with the title, on tablet and desktop |
| "Adquirido", backlog, wishlist | [Spec 0014](0014-queue-backlog-owned.md) |
| Steam | [Spec 0015](0015-steam.md) |

Choices made while building [Assumption]:

- The icon library has no brand logos: the drawing says the kind of device, and the colour says PlayStation, Xbox or Nintendo.
- Where a game was played is about the title, not about each time it was played, and leaves with it when it is removed from the library.
- The sequence of a game is IGDB's collection, spin-offs included, so the count includes them too.
- Films, series and anime have no tab of videos and images: IGDB covers only games.

It adds a migration, `shelfaware.0012`, with one new table. The earlier image works with it.

**Verification.** Server tests: 552 passed. Front tests: 285 passed. Type check and build pass. In headless Chromium, on a scratch copy of the development database and with the real IGDB:

| Checked | Result |
|---|---|
| Long synopsis, 1454 px | Scrolls in 140 px; the header does not depend on its length |
| Platform marked and unmarked | Saved, with "Desfazer" |
| Videos and images | 17 and 29 for one game; the arrow keys move between them |
| Opening a video | Nothing asked of YouTube before the press; the player loads after it |
| A day, with the mouse | Opens in Calendário, also in another month |
| A day, on touch | Stays on the page and reads it; the link opens it |
| 360 px, title page and Início | No sideways scroll |

Not checked: Firefox, a real phone.

## Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Sliding over the stars scrolls the page on the phone | Medium | Wrong scores | The row takes the touch for itself; "Desfazer"; trial on the real phone |
| Dragging a shelf opens titles | Medium | Annoying | A minimum distance separates a press from a drag |
| An episode only announced is marked by hand | Low | A wrong record | Its line says it has no date; "Desfazer" |
| One more tap per episode tires | Medium | Slower records | "Mark all" stays; revisit after use |

## Open questions

None blocking. The items marked [Assumption] are open to change when approving or after use.

## References

`src/shelfaware/{details,episodes,actions}.py`, `frontend/src/{app/notices.tsx,components/{title,card,shelf,discover,ui}/}`; the owner's notes of 2026-12-24.
