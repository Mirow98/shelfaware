# Spec 0031: Two-way sync with Simkl

- **Status:** Archived by the owner on 2026-12-28, before the feature existed. Nothing of it is in the app. See "Why it was archived"
- **Date:** 2026-12-28
- **Owner:** Project owner
- **Related:** [spec 0005](0005-streaming-intake.md) (preview, review, undo), [spec 0014](0014-queue-backlog-owned.md) ("Adquirido"), [spec 0018](0018-sync-screen.md) and [spec 0025](0025-sync-screen-redesign.md) (the screen), [spec 0023](0023-letterboxd.md) (Letterboxd, unchanged)

Labels: `[Evidence: path]` fact from the code · `[Decision]` confirmed by the owner · `[Assumption]` inferred, not confirmed · `[Open]` waiting for the owner · `[Confirm]` needs a measurement or a human check.

## Why it was archived

Read this first if two-way sync comes up again. The rest of the document is the plan as it was when it stopped.

**The reason [Decision]:** Simkl's new login does not accept an application registered for the old one, which Yamtrack's import uses. A person who runs an instance would have to register two applications on Simkl for one project. The owner found that too much to ask.

| Service | What was found | Why it stopped |
|---|---|---|
| Simkl | Its official API writes status, dated viewings and scores | Two registrations |
| Simkl, by the old login | Would work with the application in use | Not chosen: that login is to end around April 2027, and everybody would connect again |
| Steam wishlist | The user's key cannot write: 401, tried on 2026-12-28. A test extension reached the store but saw no account signed in, so the way by the browser's session was **never really tried** | Taken out by the owner |
| Letterboxd | No API for personal projects | Stays by file (spec 0023) |
| Crunchyroll, Netflix | See "Later" | Never started |

**What could change the decision**

- The project registering one application of the new kind and shipping its identifier, as Yamtrack ships a default one for the old login. That kind has no secret and its daily limit is counted per person, so nobody would register anything. Not looked into: whether Simkl's rules allow one identifier for many instances [Confirm].
- Yamtrack moving its import to the new login: one application would then serve both.
- When the old login ends, Yamtrack's import from Simkl stops unless Yamtrack moves, and a new registration will be needed anyway.

**What is left:** the login by code was built and tested only against a stand-in; no real account was ever connected. It is in the local branch `feat/two-way-sync` (24a1922b), with a migration `shelfaware.0039` that is not in `main`: the number is free to use.

## Summary

Films, series and anime go to Simkl with status, dates and scores, and what changes on Simkl comes back, after a review.

## Problem and goal

- **Problem:** Simkl is only an import, done once or on a schedule, without a preview.
- **Goal:** say something once, here or on Simkl.
- **Success:** after the first review, the library and Simkl agree on every title both know, with no invented date and nothing repeated.

## Scope

| In scope | Out of scope |
|---|---|
| Status, viewings with date, scores, both ways [Decision] | Written notes, tags, favourites and lists [Assumption] |
| First sending reviewed, the next ones by themselves [Decision] | More than one viewing of a title on Simkl: only paid accounts have it |
| Simkl's new login | Letterboxd: stays as it is, by file [Decision] |
| | Steam wishlist: taken out by the owner on 2026-12-28, see "Later" |
| | Crunchyroll and Netflix watchlists: see "Later" |

## What was checked

The pages of Simkl were read on 2026-12-28. Nothing was tried with a real Simkl account.

### Simkl

| Point | Finding | Source |
|---|---|---|
| Writing | Status, viewings and scores, up to 50 titles a request suggested | [sync](https://api.simkl.org/guides/sync) |
| Reading what changed | `/sync/activities`, then only what is newer | same |
| Login | The one in use ends around April 2027. The new one needs a new registration, and a token that lasts 7 days and is renewed | [migration](https://api.simkl.org/guides/migrating-v1-to-v2) |
| Watched on an unknown day | `1970-01-01T00:00:01Z`. Without a date, Simkl takes the moment of the request | [dates](https://api.simkl.org/conventions/dates), [history](https://api.simkl.org/api-reference/simkl/add-to-history) |
| Identifiers | TMDB and MyAnimeList are accepted. An anime goes with its MyAnimeList number and plain episode numbers, as the library has it | [anime](https://api.simkl.org/guides/anime) |
| Limits | 1 write a second; 500 requests a day on a free account, shared with its other apps | [limits](https://api.simkl.org/resources/rate-limits) |
| Statuses | Simkl may answer with another status than the one sent: a series still airing is never "completed" | [add to list](https://api.simkl.org/api-reference/simkl/add-to-list) |
| Removing | A whole title takes its history with it | [removal](https://api.simkl.org/api-reference/simkl/remove-from-history) |
| How often | Services in the background: at most once a day when idle; name Simkl and link titles to it | [sync](https://api.simkl.org/guides/sync), [rules](https://api.simkl.org/api-rules) |

### Letterboxd

Its API is [not given to personal projects](https://letterboxd.com/api-beta/). Spec 0023 already goes both ways by file, and stays.

## Requirements: sending

### Requirement: The first sending is reviewed

#### Scenario: First time
- **WHEN** the user turns sending on
- **THEN** nothing is sent yet: the panel lists what would go, grouped by what it does ("Status", "Vistos", "Notas"...), all ticked, with search and "Desmarcar todos"
- **AND** only what stays ticked is sent when they confirm [Decision]

#### Scenario: Unticked
- **WHEN** a title was unticked
- **THEN** it is never sent by itself; the panel lists the unticked ones, with "Enviar"

#### Scenario: From then on
- **WHEN** something changes in the library afterwards
- **THEN** it is sent without asking [Decision], after 10 minutes without further changes to that title, so that a mistake undone is not sent [Assumption]

### Requirement: Nothing goes round in circles

What came from Simkl SHALL NOT be sent back as a change, nor what was sent come in as new.

#### Scenario: Echo
- **WHEN** a title sent is read back
- **THEN** nothing changes and nothing enters the preview

#### Scenario: Waiting for review
- **WHEN** something from Simkl still waits in the preview
- **THEN** that title is not sent until it is answered

### Requirement: Telling what was done

#### Scenario: History
- **WHEN** something was sent
- **THEN** the history of "Sincronização" shows it per day, with the titles and what changed

#### Scenario: Not sent
- **WHEN** a title cannot go (not on the service, or refused)
- **THEN** the panel lists it with the reason, and it is not tried again until it changes or the user asks

#### Scenario: Turned off
- **WHEN** the user turns sending off or disconnects
- **THEN** nothing more is sent, and what is on the service stays there

## Requirements: Simkl's account and library

### Requirement: Connecting

#### Scenario: Code
- **WHEN** the user connects
- **THEN** they get a code and a link to type it on Simkl, and the panel notices when it is accepted

#### Scenario: Not registered
- **WHEN** the instance has no application of the new kind
- **THEN** the panel says how to register one, and the import of today goes on working

#### Scenario: Schedule of today's import
- **WHEN** Yamtrack's import from Simkl is scheduled for the same person
- **THEN** the panel offers to turn it off, since it records without asking

### Requirement: Coming in

Everything from Simkl SHALL wait in the preview, every time [Decision].

#### Scenario: First reading
- **WHEN** the account is connected
- **THEN** everything on it is read once and compared: only what the library does not have is offered
- **AND** the first sending (above) is offered only after this preview is answered

#### Scenario: Next readings
- **WHEN** a day has passed, or the user presses "Sincronizar"
- **THEN** only what changed since the last reading is fetched, and with nothing new no import appears

#### Scenario: Recognising
- **WHEN** Simkl gives the TMDB or MyAnimeList number
- **THEN** that is the title, without guessing by name; without a number, it is looked for by name and year, as usual

#### Scenario: Unknown day
- **WHEN** Simkl gives a date before 2000
- **THEN** the viewing comes in without a date

#### Scenario: Status and score
- **WHEN** Simkl has another status or score than the library
- **THEN** the preview shows both, "daqui" and "de lá", following the rule of who wins, below

#### Scenario: Removed there
- **WHEN** a title is taken off Simkl
- **THEN** nothing is removed here: the panel lists it, and offers to take it out or to send it again [Assumption]

### Requirement: Going out

| Here | On Simkl |
|---|---|
| "Quero assistir" | `plantowatch` |
| "Assistindo", "Pausado", "Abandonado", "Completo" | `watching`, `hold`, `dropped`, `completed` |
| "Adquirido" | Not sent: Simkl has no such status [Assumption] |
| Episode or film watched, with a date | Viewing with that moment |
| The same, without a date | Viewing with the "unknown" date of Simkl |
| Score | Whole number, 1 to 10, rounded half up |
| Watched more than once | The first viewing; the panel counts the others |
| Specials of an anime, titles added by hand, music, games | Not sent |

#### Scenario: A date already there
- **WHEN** both have the viewing with different dates at the first sync
- **THEN** neither is changed [Assumption]
- **WHEN** later the user corrects a date here
- **THEN** the date is corrected there

#### Scenario: Simkl changes the status
- **WHEN** Simkl answers with another status than the one sent
- **THEN** what it answered is kept as known, and it is neither sent again nor offered as a change

#### Scenario: Score with a fraction
- **WHEN** 6.5 is sent as 7 and read back
- **THEN** 6.5 stays here

#### Scenario: Taken out of the library
- **WHEN** a title is taken out of the library
- **THEN** it waits in the panel, "Apagar também do Simkl?", and is only removed there when confirmed, because its history goes too [Decision]
- **AND** undoing an import never asks to delete anything there

### Requirement: Who wins

For each title and each piece (status, score, each viewing), what both sides had at the last sync is kept, and compared with both.

| Changed since then | Result |
|---|---|
| Only here | Goes to Simkl |
| Only there | Offered in the preview, ticked |
| Both, to the same | Nothing |
| Both, differently | The library's stays and is sent; the preview shows it, with the choice to take Simkl's [Assumption, as in spec 0023] |
| First sync, no past to compare | Viewings add up; the library's status and score stay |

## Non-functional requirements

- **Speed:** saving in the library never waits for Simkl.
- **Requests to Simkl:** one at a time, at least one second between writes, 50 titles in each; stop until the time it gives when the day's limit ends.
- **Simkl when idle:** one check a day.
- **Repeating is safe:** a sending cut halfway goes on without repeating anything.

## Design

### Decisions

| Topic | Options | Recommended | Reason | Status |
|---|---|---|---|---|
| Finding what changed | A. react to each save / B. compare the library with what Simkl was last known to have | B, with A only to do it sooner | Imports write in bulk and send no signal [Evidence: src/shelfaware/states.py], so A alone loses changes. B also stops echoes and resumes by itself | [Assumption] |
| Simkl's login | A. new one, by code / B. new one, by redirect / C. the one in use | A | B needs the address of the instance registered at Simkl, and its rules say nothing of addresses in a home network. C ends in about four months | [Assumption] |
| Simkl coming in | A. Yamtrack's import / B. the import with preview of spec 0005 | B | A records without review and skips what is there [Evidence: src/integrations/imports/simkl.py] | [Decision] on the review |
| Yamtrack's Simkl import | Change it / leave it | Leave it | Its code is not ours; it stops when Simkl ends the old login, unless Yamtrack moves | [Assumption] |

### Affected modules

| Module | Change | Evidence |
|---|---|---|
| `src/shelfaware/simkl/` (new) | Login, requests, reading, comparing, sending, the first review | Mirrors `steam_web.py` and `letterboxd/` |
| `src/shelfaware/streaming/` | "Quero assistir" of series and anime, not only films; titles already identified; status and score in the preview | `processing.py`: `_wanted`, `_want_group` |
| `src/shelfaware/actions.py` | `remove_title` notes that the user took it out | `remove_title` |
| `src/shelfaware/tasks.py`, `src/config/settings_shelfaware.py` | A job for sending and reading; the setting with the application's id | `update_steam` |
| `src/shelfaware/api/simkl.py` (new) | The panel | Mirrors `api/steam.py` |
| `frontend/src/components/sync/` | Panel, list of the first sending, history | `SteamPanel.tsx`, `LetterboxdChoices.tsx` |

No Yamtrack file changes.

### Data

New tables only:

- **`SimklAccount`:** user, name, tokens (encrypted with the functions already used for Steam's key), mark of the last reading, sending on or off, first review done, last problem.
- **`SimklShared`:** user, title; what Simkl was last known to have (status, score, viewings) and its number there; whether the user left it out; why it could not go. It is the "past" of "Who wins".
- **`SimklSent`:** what was sent, when, and the answer. For the history.

### Errors and edge cases

| Case | Behaviour |
|---|---|
| Added and removed here before being sent | Nothing is sent |
| Simkl's token ended (180 days without use) or was revoked | "Conecte de novo"; what was known is kept |
| Simkl's day limit | Waits until the time it gives; the panel says so |
| Simkl does not know a title | Listed as "Não está no Simkl" |
| Media type turned off by the user | Neither comes in nor goes out |
| Simkl disconnected and connected with another account | What was known is erased, and the first review is asked again |

## Security and privacy

- Simkl's tokens are encrypted, never sent to the browser and never logged. With the login by code there is no secret to keep.
- The panel says, before the first sending, that what goes to Simkl may be public there, depending on the profile.

## Tasks

1. Trial, with the owner: register the application; send a film without a date, a film to watch, an anime with its MyAnimeList number, a series, and a score; read them back and remove them. **Verify:** each is as in "Going out", and the account ends as it was. The answers are written here, without personal data.
2. Login by code, renewal, panel. **Verify:** tests; searching logs and answers for the tokens.
3. Reading into the preview. **Verify:** a test for each scenario of "Coming in"; Netflix, Crunchyroll and Letterboxd tests stay as they are.
4. Comparing and sending, with `SimklShared`. **Verify:** a test for each scenario of "Sending", each line of "Going out" and "Who wins", including imports in bulk; a second run sends nothing.
5. First review and history. **Verify:** front tests; browser at 360, 800 and 1440 px.
6. Trial on a copy of the library, reading only; then the real first sending, by the owner. **Verify:** the day after, no difference on either side.

Task 2 does not depend on the trial; the others do.

**Task 2 as built (2026-12-28):** `shelfaware/simkl/web.py` (requests) and `account.py` (code, tokens), migration `shelfaware.0039`, the setting `SIMKL_V2_ID`, and the tab "Conta" of the card, beside today's import. The code waits in the cache for its 15 minutes, and Simkl is only asked while the page is open. Tried against a stand-in only; the real login comes with the trial.

## Acceptance criteria

- [ ] Nothing is sent before the first review is confirmed.
- [ ] A film watched on an unknown day has no invented date on Simkl.
- [ ] Two syncs in a row with no change send nothing and offer nothing.
- [ ] No token is in an answer of the server, a log or a stored error.

## Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| A mistake here spreads to Simkl | Medium | High: history can be lost there | Review of the first sending, 10 minutes of wait, removal confirmed |
| Anime and series divided differently on Simkl | Medium | Wrong episodes there | Anime goes by MyAnimeList number; task 1 checks a series that Simkl takes for anime |
| Large first sending passes the day's limit | Low | Takes two days | 50 titles in each request; goes on by itself |

## Later

Each would be a spec of its own.

- **Steam wishlist from here:** the user's key cannot write (401). The browser's session was not settled: on 2026-12-28 a test extension reached the store but saw no account signed in, so nothing was asked of Steam. The owner took it out. Spec 0015 stays: the wishlist still comes in.
- **Crunchyroll watchlist:** the extension already has the session, and [unofficial addresses](https://gist.github.com/NicmeisteR/cdc4867cf256c568b6a7f1844ce229f2) read it and add to it. To be seen: its list is of series, and the library's anime are seasons.
- **Netflix "Minha lista":** reading may be possible, but its internal API [is being replaced](https://github.com/CastagnaIT/plugin.video.netflix/pull/1803); no reliable way to write was found.

## Open questions

None when it was archived. Answered on 2026-12-28: taking a title out of the library asks each time whether to delete it on Simkl too; the owner's Simkl account is free, so one viewing of each title and 500 requests a day.
