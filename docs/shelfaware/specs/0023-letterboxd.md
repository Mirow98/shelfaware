# Spec 0023: Letterboxd, both ways

- **Status:** Approved on 2026-12-27. Built, with the official icon, and tried by the owner
- **Date:** 2026-12-27
- **Owner:** Project owner
- **Related:** [spec 0005](0005-streaming-intake.md) (recognising, preview, review, undo), [spec 0006](0006-netflix-file.md) (file upload), [spec 0018](0018-sync-screen.md) (grid of services), [spec 0022](0022-extension-crunchyroll.md) (rule about logos)

Labels: `[Evidence: path:line]` fact from the code · `[Decision]` confirmed by the owner · `[Assumption]` inferred, not confirmed · `[Open]` waiting for the owner · `[Confirm]` needs a measurement or a human check.

## Summary

A Letterboxd card in "Sincronização". It reads the `.zip` that Letterboxd exports, with preview, review and undo, and it writes the films of the library in the format Letterboxd imports.

## Problem and goal

- **Problem:** there is no way between the two. Films that came from Letterboxd by other tools carry the day they were *marked* there as the day they were *watched*.
- **Goal:** bring a Letterboxd account in, and take the library out, without inventing dates.
- **Success:** the owner's export is imported with every film recognised or put in review, no viewing duplicated and no invented date; and Letterboxd accepts the exported file with every film matched by its ID.

## Scope

| In scope | Out of scope (non-goals) |
|---|---|
| Import of the `.zip`: watched, diary, ratings, likes, watchlist, reviews | Reading Letterboxd's site or using its API |
| Correcting dates that are only the day of marking | `profile.csv` (has the e-mail address), comments, `deleted/`, `orphaned/`, liked reviews and lists |
| Export as CSV for Letterboxd's two import pages | Custom lists, until a real export with one is seen |
| Official logo on the card, if its rules allow | Series marked on Letterboxd: listed, not recorded |
| | Repeating by schedule: Letterboxd only gives a file by hand |

## What was checked

### 1. The logo

`letterboxd.com` and its help centre refuse automated reading (HTTP 403), so the pages were known here only by search excerpts, which may be old. The owner read them and confirmed what follows [Decision].

| Point | What the excerpts say | Source |
|---|---|---|
| Cleared in advance | Linking to Letterboxd, and editorial coverage | [brand page](https://letterboxd.com/about/brand/) |
| Needs express consent | Commercial use, or implying a relationship beyond being a platform or API user | same |
| Forbidden | Modified logo, implied partnership, misleading context; the permission can be withdrawn by written notice | [terms, clause 19](https://letterboxd.com/legal/terms-of-use/) |
| Files | Logo in SVG, PNG, PDF and EPS, for light and dark backgrounds, and a PNG icon | brand page |

**Reading of the project, not legal advice:** a non-commercial card fits when the logo is unmodified, links to Letterboxd and nothing suggests a partnership. Spec 0022 keeps logos of services out because their terms forbid them; this is a different case, and that rule stays for Netflix and Crunchyroll. The card uses the icon the owner downloaded, unmodified, and `NOTICE.md` says it is not under the AGPL [Evidence: frontend/src/components/sync/ServiceGrid.tsx].

### 2. The format Letterboxd imports

From excerpts of the [official page](https://letterboxd.com/about/importing-data/) and guides that quote it: [Cultbox](https://www.mycultbox.com/guides/letterboxd-export-import), [Achriom](https://www.achriom.com/blog/trakt-to-letterboxd/), [a MovieLens converter](https://gist.github.com/DenverCoder1/f218260e3f5cfc6551fab88e7b07d9f0).

UTF-8 CSV with a header; column order is free and unknown columns are ignored.

| Column | Value | We write |
|---|---|---|
| `tmdbID`, `imdbID`, `LetterboxdURI` | Exact match | `tmdbID`, which the library has |
| `Title`, `Year`, `Directors` | Used to guess when there is no ID | `Title`, `Year` when known |
| `Rating` | 0.5 to 5, in halves | Score divided by 2, to the nearest half |
| `Rating10` | 1 to 10 | No: with both, the later column wins |
| `WatchedDate` | `YYYY-MM-DD`; creates a diary entry | When chosen |
| `Rewatch`, `Tags` | Only with `WatchedDate` | When chosen |
| `Review` | Text, limited HTML | When chosen |

Not confirmed on the official page, and only affecting the export: the limit of 1 MB per file (only third parties say so), `Rewatch` written `Yes` as in Letterboxd's own export, and tags separated by commas. The trial of a small file on Letterboxd checks them `[Confirm]`.

Watched films go in at `letterboxd.com/import`; the watchlist has its own page, "Import films to watchlist", so it is a second file.

### 3. The format Letterboxd exports

No official description was found. This comes from two real exports of the owner (2026-12-21 and 2026-12-27), with the same 16 files.

| File | Columns | Used as |
|---|---|---|
| `watched.csv` | `Date`, `Name`, `Year`, `Letterboxd URI` | Every film watched. `Date` is the day of **marking** |
| `diary.csv` | + `Rating`, `Rewatch` (`Yes` or empty), `Tags`, `Watched Date` | Viewings with a real date |
| `ratings.csv` | + `Rating` | The current rating, 0.5 to 5 |
| `watchlist.csv` | as `watched.csv` | "Quero assistir" |
| `likes/films.csv` | as `watched.csv` | Favourites |
| `reviews.csv` | diary + `Review` | Notes. Empty in both exports `[Confirm]` |

- **There is no TMDB or IMDb ID.** `Letterboxd URI` is a short link to the film, or to the entry in `diary.csv` and `reviews.csv`: the same film has different links, so rows are joined by name and year.
- In the export every film of the diary, ratings and likes is also in `watched.csv`, and no two films share name and year.
- A film can be both watched and on the watchlist.

### Measured with the real export

Read only, on a scratch copy of the development database, 2026-12-27. 746 films: 729 watched and 17 only on the watchlist.

| How it is recognised | Films |
|---|---|
| Today's rule: one film of that name, a year apart at most [Evidence: src/shelfaware/streaming/matching.py:126] | 561 |
| New: several fit, but only one is of the exact year | 101 |
| New: still several, and only one is already in the library | 32 |
| Episode of an anthology series, listed as a film | 35 |
| Exists only as a series | 12 |
| For review: another year or name in the catalogue | 5 |

In the 32 ambiguous ones, the first result of TMDB was the film in the library 31 times. That library first came from Letterboxd by another tool, so this shows agreement with it, not independent proof.

**Dates:** 653 films of the library have, as the day watched, the day they were marked on Letterboxd; 274 fall on a single day. Of 33 of them also in the diary, 15 have a different real date there.

## Requirements

### Requirement: The card

#### Scenario: Two directions
- **WHEN** the user opens the Letterboxd card
- **THEN** the panel offers "Importar" and "Exportar", each with its steps and a link to the page of Letterboxd where the file comes from or goes to

### Requirement: Reading the export

#### Scenario: The zip
- **WHEN** the user sends the `.zip` of Letterboxd
- **THEN** only the six files in use are read, in memory, and an import starts with its progress and preview
- **AND** the zip and the profile are not stored

#### Scenario: Wrong file
- **WHEN** it is not a zip, has no `watched.csv`, or is above the limits
- **THEN** the panel says which it is, and nothing is stored

### Requirement: Recognising

#### Scenario: Several films of one name
- **WHEN** more than one film fits the name and year
- **THEN** the one of the exact year is taken, or else the only one in the library, or else it goes to review with the likeliest first

#### Scenario: Episode listed as a film
- **WHEN** a name is "Series: Episode" and the series has an episode of that name
- **THEN** it is recorded as that episode, without comparing the year, which is of the episode and not of the series

#### Scenario: Series
- **WHEN** a name is only found as a series
- **THEN** it is listed as "série, não importada" with a link to its page, and nothing is recorded: Letterboxd does not say which episodes were watched

### Requirement: Dates

#### Scenario: Film in the diary
- **WHEN** a film has diary entries
- **THEN** each different `Watched Date` is one viewing

#### Scenario: Film only marked
- **WHEN** a film is in `watched.csv` and not in the diary
- **THEN** it is recorded as watched, without a date [Decision]

#### Scenario: Date of marking already in the library
- **WHEN** a film in the library has as its date the day of marking, and the diary does not confirm that day
- **THEN** the preview counts these and offers, unticked, to put the diary's date in its place, or no date when there is none [Decision]
- **AND** ticked or not, that record is the same viewing: the diary does not add a second one

### Requirement: What the library already has

#### Scenario: Ratings
- **WHEN** the library has no score for the film
- **THEN** it takes the rating times two
- **WHEN** it has a different one
- **THEN** it stays, and the preview lists the difference with a choice to take Letterboxd's [Decision]

#### Scenario: Likes, watchlist and reviews
- **WHEN** a film is liked, on the watchlist or reviewed
- **THEN** it becomes a favourite, "Quero assistir" when it is not in the library, or its note when it has none [Assumption]
- **AND** nothing is unmarked, moved back or replaced; a watched film never goes to "Quero assistir"

#### Scenario: Sending it again
- **WHEN** the same or a later export is sent
- **THEN** only what is new is offered

#### Scenario: Undo
- **WHEN** the import is undone
- **THEN** records, dates, scores, favourites and notes return to what they were, except what the user edited since

### Requirement: Exporting

#### Scenario: Choosing
- **WHEN** the user opens "Exportar"
- **THEN** they choose among dates, tags and written notes [Decision], seeing how many films go, how many diary entries that creates and how many films are left out, and why
- **AND** notes start unticked, with the warning that they become public reviews [Assumption]

#### Scenario: Dates that are not real
- **WHEN** a date is known to be the day of marking, from the last import
- **THEN** the film goes without it
- **WHEN** more than ten films fall on one day
- **THEN** the panel warns that each becomes a diary entry of that day

#### Scenario: Watchlist
- **WHEN** the user asks for "Quero assistir"
- **THEN** a second file is downloaded, with a link to the watchlist page [Decision]

#### Scenario: Large library
- **WHEN** a file would pass 1 MB
- **THEN** it comes in numbered parts, each with the header

### Non-functional requirements

- **Limits:** 10 MB sent, 20 MB unpacked, 50,000 rows [Assumption]; the server in front takes 20 MB [Evidence: nginx.conf:19].
- **Time:** recognition runs in the background. The measurement took 7 minutes for 746 films, one at a time and asking about series for all of them; the import asks about series only when no film is found.
- **Privacy:** no real export, or piece of one, goes to the repository or the tests.

## Affected modules

No Yamtrack file changes.

| Module | Change | Evidence |
|---|---|---|
| `src/shelfaware/letterboxd/` (new) | Reading the zip, recognising, ratings and dates, writing the CSV | mirrors `src/shelfaware/streaming/netflix_file.py` |
| `src/shelfaware/streaming/` | Viewings without a date; the date of marking; the groups "série" and "Quero assistir"; undo | `processing.py`, `summary.py`, `decisions.py` |
| `src/shelfaware/models.py` | Date of a viewing may be empty; new table with the marks of a film | `StreamingViewing` :365, `watched_at` :406 |
| `src/shelfaware/actions.py`, `episodes.py` | Recording without a date | `Changes` :780, `record_movie` :834, `undo_import` :1042 |
| `src/shelfaware/api/letterboxd.py` (new) | Upload, the choices of the preview, the export | `NetflixFileView` in `api/sync.py` |
| `frontend/src/components/sync/` | Card, panel, and the new lines of the preview | `panels.ts`, `ServiceGrid.tsx`, `UploadCard.tsx` |
| `NOTICE.md` | The logo belongs to Letterboxd and is not under the AGPL | |

## Design

### Decisions

| Topic | Options | Recommended | Reason | Status |
|---|---|---|---|---|
| Path of the import | A. an importer in Yamtrack's style / B. the import with preview of spec 0005 / C. a new one of our own | B | A has neither preview, review nor undo, and skips any title already there; C repeats what exists | [Assumption] |
| Exact film | A. open each short link to find its ID / B. name and year | B | The site refuses automated reading, and it would be hundreds of requests | [Assumption] |
| What is not a viewing | A. more columns in the viewing / B. a table of its own per film: rating, like, watchlist, note, day of marking | B | A film has one rating and many viewings; the day of marking also serves the export | [Assumption] |
| Logo | A. official / B. neutral drawing | A | The owner confirmed the rules on 2026-12-27 | [Decision] |
| Download | A. one zip / B. a CSV per page of Letterboxd | B | Letterboxd takes CSV, so a zip would have to be unpacked | [Assumption] |

### Data

- `StreamingViewing.watched_at` and `day` become nullable, with a second constraint so that a title has a single viewing without a date per item. An older image can still write after the migration.
- New `LetterboxdFilm`: user, title, day of marking, rating, liked, on the watchlist, note, and the choices made in the preview.

### Errors and edge cases

| Case | Behaviour |
|---|---|
| Two diary entries of one film on the same day | One viewing |
| Watched on Letterboxd, "Quero assistir" here | Completed, as any import does |
| Paused or dropped here | Stays, as in spec 0005 |
| Film that the library keeps as anime | Goes to the anime, by the rule in use; in the export it takes the TMDB ID from the mapping, and is left out and counted when there is none |
| Score 6.5 here | 3.25, written as 3.5. Not exact: bringing it back gives 7, which is why the library's score is never replaced by itself |
| TMDB does not answer | The import waits and goes on later, as today |

## Security

- The zip is outside data: read in memory by exact names, with a limit on the unpacked size, never extracted to disk.
- Text of reviews is stored as text, without HTML.
- Cells that start with `=`, `+`, `-` or `@` are kept as they are: Letterboxd would show an added mark as part of the text.

## Acceptance criteria

- [x] An invented zip with every case above is read (automated).
- [x] The owner's export on a scratch copy: at least 690 of 746 films recognised without asking, and a manual check of 50.
- [x] No diary entry duplicates a film dated by the day of marking (automated, and on the copy).
- [x] Undoing returns the copy to what it was (automated).
- [x] Letterboxd accepts an exported file with a few films, up to its confirmation screen, tried by the owner.
- [x] Tests, type check, build and image pass.

## Tasks

**A. Import**
1. Reading the zip. **Verify:** invented files, wrong ones and large ones.
2. New recognition rules. **Verify:** a test for each; the Netflix and Crunchyroll tests stay as they are.
3. Migration, viewings without a date, marks of a film, undo. **Verify:** tests; migration on a copy.
4. Endpoint, card and preview. **Verify:** front tests; browser at 360, 800 and 1440 px.
5. Trial on a scratch copy with the owner's export. **Verify:** acceptance criteria.

**B. Export**
6. CSV and endpoint. **Verify:** tests of every column, parts, and dates left out.
7. Panel. **Verify:** front tests; the owner tries a small file on Letterboxd.

**C. Logo**
8. File and notice, after the owner confirms. **Verify:** the card on light and dark backgrounds, logo unmodified.

## As built

Trial on a scratch copy with the owner's export, 2026-12-27: 741 of 746 films recognised without asking, 5 for review. All have the name Letterboxd gives (two differ only in the kind of dash) and a year one apart at most, except the episodes of an anthology. After the date fix and the recording, no film was there twice, no day had more than two, and the undo left movies, anime, series, episodes and favourites as before. Sending the same file again offered nothing new.

- Recognition is in `letterboxd/recognise.py`; the rules of the streaming services were not changed.
- The date fix is for films. Episodes of an anthology that only have the day of marking come in without a date, but dates already in the library are left.
- Tags of the diary are not imported.
- The watchlist is counted on its own, not among the viewings to record. A film both watched and on the watchlist is only watched.
- A film kept as anime is counted as a film in the preview.
- Exported columns: `tmdbID`, `Title`, `Year`, `Rating`, then `WatchedDate` and `Rewatch`, `Tags`, `Review` as chosen. `Year` comes from the library, or else from what an import recognised.

## Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Wrong film among several of one name | Low | Medium | Exact year first; the preview shows cover and year |
| Import on Letterboxd cannot be undone | High | Medium | Warning in the panel; try a small file first |
| Letterboxd changes the export | Low | Medium | Columns found by name; a missing file is said |
| Letterboxd withdraws the permission to use the logo | Low | Low | Remove the file and draw our own, as for the streaming services |
