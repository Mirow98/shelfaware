# Spec 0006: Importing the Netflix file

- **Status:** Implemented on branch `feat/streaming` (2026-12-23) from the formats described below, which are still to be checked against a real file (task 1)
- **Date:** 2026-12-23
- **Owner:** Project owner
- **Related:** [spec 0005](0005-streaming-intake.md) (required; also lists the whole series of specs)

Labels: `[Evidence: path:line]` fact from the code · `[Decision]` confirmed by the owner · `[Assumption]` inferred, not confirmed · `[Open]` waiting for the owner · `[Confirm]` needs a measurement or a human check.

## Summary

The user downloads their history from Netflix, drops the file in "Sincronização", and it goes through the recognition, preview and review of spec 0005.

## Problem and goal

- **Problem:** years of history are on Netflix. The library has part of it, by other imports, often without the real dates.
- **Goal:** bring all of it once, by the path Netflix itself offers.
- **Why first:** it breaks no terms of the service, needs no extension, and tests the hardest part, recognising titles, with real data [Decision].
- **Success:** the owner's file is imported, and the acceptance criteria pass.

## Scope

| In scope | Out of scope (non-goals) |
|---|---|
| The quick file, from "Download all" in the viewing activity of one profile | Downloading the file for the user |
| `ViewingActivity.csv`, from the personal data Netflix sends on request | The whole package Netflix sends, with payments, devices and addresses |
| Instructions on the screen | Files of other services: a later spec each |

## Users and scenarios

1. The user opens "Sincronização", follows the link to Netflix, downloads the quick file and drops it there.
2. Months later they import again, and only what is new is counted.
3. They asked Netflix for their data, and import the complete file, choosing their profile.

## Requirements

### Requirement: Choosing the file

#### Scenario: Instructions

- **WHEN** the user chooses "Importar arquivo da Netflix"
- **THEN** the screen explains in three steps where to get the file, links to the viewing activity page, and warns that each profile has its own file

#### Scenario: Sending

- **WHEN** the user drops or picks a file
- **THEN** it is read, and the import of spec 0005 starts, with its progress and preview

#### Scenario: Wrong file

- **WHEN** the file is neither of the two formats, is empty or is above the limits
- **THEN** the screen says which it is and nothing is stored
- **AND** for the ZIP of the package, it says which file inside to send

### Requirement: Reading the quick file

#### Scenario: Movies and episodes

- **WHEN** a row is read
- **THEN** its name is split as in the table under "Data", and rows with the same beginning help to tell a series from a movie with ":" in its name

#### Scenario: Order of day and month

- **WHEN** the dates of the file can only be read one way, because some day is above 12
- **THEN** that way is used for all rows
- **AND** when both are possible, the user is asked, seeing the first dates written in full

### Requirement: Reading the complete file

#### Scenario: Profiles

- **WHEN** the file has more than one profile
- **THEN** the user chooses which are theirs, and rows of the others are not stored

#### Scenario: What is not a viewing

- **WHEN** a row is a trailer, a preview or another supplement
- **THEN** it is left out

#### Scenario: Watched in pieces

- **WHEN** the same item has several rows within two days
- **THEN** they are one viewing, with the time added up and the date of the last one [Assumption]

### Requirement: Both files

#### Scenario: Quick file first, complete one later

- **WHEN** a viewing already recorded from one file comes in the other
- **THEN** it is recognised as already there, by the rules of spec 0005

### Non-functional requirements

- **Limits:** 10 MB and 50,000 rows; the server in front accepts up to 20 MB [Evidence: nginx.conf].
- **Time:** reading 10,000 rows takes less than 5 s, before recognition starts. Measured with invented rows on the development machine: 0.15 s.

## Affected modules

No Yamtrack file changes.

| Module / file | Change | Evidence | Notes |
|---|---|---|---|
| `src/shelfaware/streaming/netflix_file.py` | new | | Reads both formats into the viewings of spec 0005 |
| `src/shelfaware/streaming/intake.py` | call | spec 0005 | |
| `src/shelfaware/api/` | extend | `urls.py` | `POST sync/files/netflix/` |
| `frontend/src/components/sync/` | extend | spec 0005 | Instructions, file, profile and date order |
| `src/shelfaware/tests/` | test | | Invented files only |

## Design

### Approach

The file is read inside the request, and only the viewings are stored. The importers of Yamtrack pass the file itself to the job [Evidence: src/integrations/tasks.py], which leaves its content in the database with the arguments of the task; here the file is never kept.

### Decisions

| Decision | Options considered | Chosen | Why | Status |
|---|---|---|---|---|
| Formats | Quick / complete / both | Both | The quick one is immediate; the complete one has time and time watched, and tells what was abandoned | [Assumption] |
| Where the file is read | In the request / in the job | In the request | Errors show at once, and the file is not kept | [Assumption] |
| ZIP of the package | Accept / refuse | Refuse | It carries payments and addresses the app has no reason to receive | [Assumption] |
| Date order | Guess by the browser's language / by the file, asking when unclear | By the file | A wrong guess would swap day and month in years of history | [Assumption] |

### Data, configuration and interfaces

**Formats**, from memory and public descriptions. The quick file was checked against the owner's on 2026-12-23: columns `Title,Date`, dates as month/day/year with two digits, and names as below; some series have no season segment at all, and no row has an episode number. The complete file is still to be checked. `[Confirm]`

| | Quick file | Complete file |
|---|---|---|
| Columns | `Title`, `Date` | `Profile Name`, `Start Time`, `Duration`, `Title`, `Supplemental Video Type`, `Device Type`, `Bookmark`, `Country`, and others |
| Date | Only the day, in the order of the account's language | Date and time, in UTC |
| How much was watched | Not said | `Duration` |

**Splitting the name:**

| Name | Read as |
|---|---|
| "Dark: Temporada 2: Começos e fins" | Series, season 2, episode by name |
| "Star Wars: The Clone Wars: Season 1: Ambush" | The segment that looks like a season divides it; the series keeps its ":" |
| "Black Mirror: Bandersnatch" | No season: tried as a movie with the full name, then as an episode |
| "Série: Minissérie: Episódio 3" | Series, season 1, episode 3 |
| "Parasita" | Movie |

Labels known: "Season", "Temporada", "Part", "Parte", "Volume", "Book", "Livro", "Limited Series", "Minissérie", in English and Portuguese. Any other language falls to the rules without a label.

**API:** `POST sync/files/netflix/`, with the file and, when asked, `profiles` and `date_order`. It answers with the import created, or with what must be chosen first; in that case nothing is stored and the browser sends the file again with the choice.

### Errors and edge cases

| Case | Behaviour |
|---|---|
| Rows that cannot be read | Counted and shown, up to ten examples; the others go on |
| File saved again by a spreadsheet (other separator or encoding) | Accepted when the columns are recognised |
| Movie started and abandoned, in the quick file | Counts as watched, since the file does not say; the preview warns about it |
| Shared profile | Everything is taken as the user's; the instructions say so |

## Security and privacy

- The file is text from outside: it is only read as CSV, with limits of size, rows and length of names.
- **No real file, or piece of one, goes to the repository or to the tests**, which use invented names.
- The complete file has data of everyone in the account. Rows of other profiles are discarded while reading, and devices, countries and addresses are never stored.

## Rollout and compatibility

No migration beyond spec 0005. Removing the feature leaves the imported viewings.

## Acceptance criteria

- [x] Both formats are read, in Portuguese and English (automated tests, with invented files).
- [x] A file with ambiguous dates asks; one that is clear does not (automated test).
- [x] Rows of other profiles and trailers are not stored (automated test).
- [ ] The file is not on disk, in the database or in the logs after the import.
- [ ] The owner's file was imported, and precision and reach of spec 0005 were measured and written here.
- [ ] Tests, type check, build and image pass.

## Tasks

1. Check the real formats: the owner downloads the quick file and keeps it outside the repository; columns, dates and labels are noted here. **Verify:** the tables of this spec updated.
2. Reading the quick file. **Verify:** tests with every row of "Splitting the name" and the date orders.
3. Reading the complete file. **Verify:** tests with profiles, trailers and viewings in pieces.
4. Endpoint and screen. **Verify:** wrong, large and empty files; keyboard and phone.
5. Trial on a scratch copy of the development database, then by the owner. **Verify:** acceptance criteria; a manual check of 100 titles.

## As implemented

- **"(Episode N)"** at the end of a name is dropped, and not used as the number of the episode until a real file shows what it counts.
- **A season** is a part between the series and the episode that is a known label with a number, or "Limited Series" / "Minissérie". Without one: the row is an episode when its first part shows a season elsewhere in the file; "Series: X" seen with two or more different endings makes X a season with a name; anything else is left for recognition to decide.
- **Files saved again** are read in UTF-8, UTF-16 or Windows-1252, with comma, semicolon or tab.
- **Language** of the names: from the labels in the file; when there is none, the language of the app.
- **The file** is read inside the request and no part of it is stored but the viewings. This is by design and has no automated test.

## Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| The formats are not as described | Medium | Medium | Task 1 comes first |
| Abandoned titles recorded as watched, from the quick file | High | Low | Warning in the preview, where titles can be ignored; the complete file does not have this problem |
| Names of episodes on Netflix differ from TMDB | Medium | Medium | Review per series; counted in the trial |

## Open questions

For the owner:

1. **Real file:** can you download the quick file now, and request the complete one? Netflix may take up to 30 days to send the second, so it is worth asking early.
2. **Your profile:** does anyone else watch on it?

## References

- How to download both files: <https://takeoutday.org/guides/how-to-download-netflix-data>
- Netflix, viewing activity: <https://www.netflix.com/viewingactivity>
