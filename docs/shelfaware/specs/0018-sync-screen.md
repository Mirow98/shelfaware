# Spec 0018: Sincronização as a grid of services

- **Status:** Approved on 2026-12-25. Parts A and B in `main` and on the instance since 2026-12-25; part C built on `feat/sync-logins`, a real login still to be tried by the owner
- **Date:** 2026-12-25
- **Owner:** Project owner
- **Related:** [spec 0006](0006-netflix-file.md) (Netflix file), [spec 0009](0009-extension-netflix.md) (extension), [spec 0015](0015-steam.md) (Steam)

Labels: `[Evidence: path:line]` fact from the code · `[Decision]` confirmed by the owner · `[Assumption]` inferred, not confirmed · `[Open]` waiting for the owner.

## Summary

"Sincronização" becomes a grid of three columns with one card per service, icon and name, as Yamtrack's import page does in two. Every import Yamtrack has can be run from it, without leaving the app.

## Problem and goal

- **Problem:** the screen is one long column of unlike blocks (Netflix file, browsers, Steam), and the other imports live in Yamtrack's screens.
- **Goal:** one place where every source is seen at once, with how each one is.
- **Success:** the owner runs any import without opening Yamtrack's page.

## Scope

| In scope | Out of scope (non-goals) |
|---|---|
| Grid with 11 services [Decision: all, inside the app] | Webhooks (Jellyfin, Plex, Emby), which stay under Yamtrack's "Integrações" |
| Netflix and Steam as they work today, in their cards | Export |
| Imports by user name and by file, once or scheduled | Changing how Yamtrack imports: same tasks, same results |
| Imports with a login (Trakt private, SIMKL, AniList private) | Translating the messages Yamtrack's imports write |
| Scheduled imports and past ones, on the same screen | Yamtrack's Steam import: the Steam card replaces it |

## The screen

```
[ import that needs attention, if any ]

[ Netflix          ] [ Steam             ] [ Trakt           ]
[ 1 navegador, ok  ] [ Conectada, 16:40  ] [                 ]
[ Abrir            ] [ Abrir             ] [ Importar        ]

[ SIMKL ]        [ MyAnimeList ]    [ AniList ]
[ Kitsu ]        [ HowLongToBeat ]  [ IMDb ]
[ Goodreads ]    [ CSV do Yamtrack ]

[ Para revisar ]
[ Agendadas ]
[ Importações ]
```

Three columns on wide screens, two on tablets, one on phones.

| Service | What the card asks, in its panel | Brings |
|---|---|---|
| Netflix | As today: extension, connected browsers, file | Films and series |
| Steam | As today: key and SteamID, state | Games |
| Trakt | User name, or login, or export `.zip` | Films and series |
| SIMKL | Login | Films, series, anime |
| MyAnimeList | User name | Anime and manga |
| AniList | User name, or login | Anime and manga |
| Kitsu | User ID | Anime and manga |
| HowLongToBeat | `.csv` | Games |
| IMDb | `.csv` | Films and series |
| Goodreads | `.csv` | Books |
| CSV do Yamtrack | `.csv` | Everything |

## Requirements

### Requirement: The grid

The screen SHALL show one card per service, with its icon, name, what it brings and how it is.

#### Scenario: State
- **WHEN** a service is connected, scheduled, running or in trouble
- **THEN** its card says so without being opened

#### Scenario: Opening
- **WHEN** the user opens a card
- **THEN** a panel shows that service's fields and help, and closing it returns to the grid

### Requirement: Importing from the app

Each import of Yamtrack SHALL be run from its panel, with the choices Yamtrack offers: only new items or overwrite, and once, every day or every two days at a given time [Evidence: src/templates/users/import_data.html:25].

#### Scenario: Once
- **WHEN** the user gives a user name or a file and imports
- **THEN** the same background task as Yamtrack's page runs, and it shows under "Importações" with its result

#### Scenario: Scheduled
- **WHEN** a frequency other than once is chosen
- **THEN** it shows under "Agendadas", with the next run and a button to remove it

#### Scenario: File
- **WHEN** the source is a file
- **THEN** only "once" is offered

#### Scenario: Refused
- **WHEN** the field is empty, or the same schedule exists
- **THEN** the panel says why, and nothing is queued

### Requirement: Imports with a login

#### Scenario: Coming back
- **WHEN** the user logs in on Trakt, SIMKL or AniList from the app
- **THEN** they return to "Sincronização", not to Yamtrack's page

#### Scenario: Not set up
- **WHEN** the instance has no application registered for that service
- **THEN** the panel says so instead of offering the login

## Design

### Decisions

| Topic | Options | Recommended | Reason | Status |
|---|---|---|---|---|
| Fields | A. in the card, as Yamtrack / B. in a panel the card opens | B | Netflix and Steam do not fit in a card, and the choices of each import neither; cards stay the same size | [Decision] |
| Mode and frequency | A. one block above the grid, as Yamtrack / B. in each panel | B | The choice is seen where it applies | [Assumption] |
| Starting an import | A. the browser posts to Yamtrack's forms / B. own API calling the same tasks | B | A answers with a page and messages meant for it | [Assumption] |
| Coming back from a login | A. new callback addresses / B. wrap Yamtrack's three | B | The addresses are registered at each service; ours runs Yamtrack's and then returns to the app | [Assumption] |
| Netflix icon | A. its logo / B. a neutral drawing | B | The other logos come with Yamtrack; this one would be added to the repository | [Assumption] |

### Affected modules

| Module | Change | Notes |
|---|---|---|
| `frontend/src/routes/sync.tsx`, `components/sync/` | The grid and the panels | Netflix and Steam blocks move into panels |
| `src/shelfaware/api/imports.py` (new) | Start, schedule, remove, list | Calls `integrations.tasks` and `create_import_schedule` [Evidence: src/integrations/imports/helpers.py:222]; history from `get_import_tasks` [Evidence: src/users/models.py:656] |
| `src/shelfaware/urls.py` | The three login returns | Listed before Yamtrack's, as today |

Yamtrack's code is not changed, and its page keeps working.

### Errors and risks

| Case | Behaviour |
|---|---|
| A new Yamtrack version renames a task or an argument | A test pins names and arguments, and fails |
| `create_import_schedule` reports problems as page messages, not as a result [Evidence: src/integrations/imports/helpers.py:233] | The API checks the time before calling, and hears what the helper says: after that, only "already scheduled" is left |
| The import fails | Its message, in English, under "Importações" |
| Login service with no application set up | The card says so |

## Tasks

Three parts, each usable on its own.

**A. The grid**
1. Cards, panels for Netflix and Steam; the other nine open Yamtrack's page for now - **Verify:** front tests; browser at 360, 800 and 1440 px.

**B. User name and file**
2. API: start and schedule, pinned to Yamtrack's tasks - **Verify:** a test per source, with no call to any service.
3. Their panels, "Agendadas" and "Importações" - **Verify:** front tests; one real import on a scratch copy.

Part B as built: MyAnimeList, AniList, Kitsu and Trakt take a user name; Trakt, HowLongToBeat, IMDb, Goodreads and Yamtrack CSV take a file up to 19 MB (the image's proxy takes 20 MB). Netflix imports and Yamtrack's share the "Importações" list. The private logins of Trakt and AniList, and SIMKL, still open Yamtrack's page. A real import was tried on an empty throwaway database (Yamtrack CSV, one made-up title): queued, run by a worker, listed as done.

**C. Login**
4. Trakt, SIMKL and AniList, coming back to the app - **Verify:** tests with the service faked; a real login tried by the owner.

Part C as built: the app asks `imports/login/` for the page of the service (Yamtrack's start view builds it) and keeps the `state` in the session. The three callback addresses are wrapped: a login with a kept `state` returns to "Sincronização" with how it went; any other is left to Yamtrack's page as before. Where the instance has no application registered, the panel shows the callback address to register and the two settings to fill. SIMKL has Yamtrack's default application; Trakt and AniList have none. The round trip was tried in a browser with the service's page intercepted (refused); no real login was made.

## Open questions (owner)

None. Fields open in a panel (2026-12-25).
