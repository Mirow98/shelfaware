# Spec 0015: Games enriched by Steam

- **Status:** Draft, waiting for the owner. No code yet
- **Date:** 2026-12-25
- **Owner:** Project owner
- **Related:** [spec 0003](0003-details.md) (title page), [spec 0004](0004-home.md) ("Seu mês"), [spec 0012](0012-usability.md) (platforms), [spec 0014](0014-queue-backlog-owned.md) (owned, wishlist)

Labels: `[Evidence: path:line]` fact from the code · `[Decision]` confirmed by the owner · `[Assumption]` inferred, not confirmed · `[Open]` waiting for the owner · `[Confirm]` needs a measurement or a human check.

## Summary

Yamtrack already imports the Steam library, but only hours, and only when asked. This spec keeps the games up to date by themselves and brings what the import leaves out: when each was last played, achievements, and the wishlist.

## Problem and goal

- **Problem:** the import creates each game with its total hours and nothing else: no date, no achievement, no trace of which Steam game it is [Evidence: src/integrations/imports/steam.py:208-228]. Hours go stale between imports.
- **Goal:** the page of a Steam game tells its story without typing anything.
- **Success:** the owner plays, and the next day the hours, the date and the achievements are there.

## What exists today

- The key is set per instance, `STEAM_API_KEY`, like the other integrations [Evidence: src/config/settings.py:414]. **So the key of the owner's instance can be used as it is.**
- The import runs once or on a schedule, given the 64-bit SteamID, from Yamtrack's import screen [Evidence: src/integrations/views.py:418].
- Matching a Steam game to IGDB works by the Steam number, with no guess by name [Evidence: src/app/providers/igdb.py:110].
- In "overwrite" mode it replaces the hours, and may move the status [Evidence: src/integrations/imports/steam.py:256].

## What Steam gives

| Wanted by the owner | Available | Where | Notes |
|---|---|---|---|
| Hours played | Yes | `IPlayerService/GetOwnedGames` | In use today; also the last two weeks |
| Last time played | Probably | Same answer, `rtime_last_played` | Reported to come only for the account that owns the key; not in the official page [Confirm] |
| Achievements | Yes | `ISteamUserStats/GetPlayerAchievements`, `GetSchemaForGame` | Name, icon, whether unlocked and when; one request per game [Confirm] the fields |
| How rare each one is | Yes | `GetGlobalAchievementPercentagesForApp` | No key needed |
| Wishlist | Yes | `IWishlistService/GetWishlist` | A private profile and an empty list answer the same |
| **Date finished** | **No** | - | Steam does not know when a game was finished. An achievement can only suggest it |

The profile's "Game details" must be visible to the key.

## Scope

| In scope | Out of scope (non-goals) |
|---|---|
| Steam in "Sincronização": SteamID, state, sync now, disconnect | Other stores (PSN, Xbox, GOG, Epic) |
| Daily update of hours and last time played | Following the game while it is being played |
| Achievements on the title page | Achievements of games outside the library |
| Suggesting that a game was finished | Marking it as finished without asking |
| Wishlist as "Quero comprar" (needs spec 0014) | Prices and sales |

## Users and scenarios

1. **Connecting:** in "Sincronização" the owner gives the SteamID once; the games already in the library are recognised.
2. **After playing:** on the next day the page shows the new hours and the last session, and "Seu mês" counts them.
3. **Achievements:** opens a game and sees 34 of 50, the latest ones, and the rarest one unlocked.
4. **Finished?:** a game reaches every achievement, and its page asks whether it was finished, with that day filled in.

## Requirements

### Requirement: Connecting

The user SHALL connect a Steam account by its 64-bit SteamID, on the screen "Sincronização".

#### Scenario: No key
- **WHEN** the instance has no `STEAM_API_KEY`
- **THEN** the card says so and how to get one, and offers nothing else

#### Scenario: Profile not visible
- **WHEN** Steam does not show the games of that account
- **THEN** it says what to change in Steam's privacy settings, and nothing is erased

#### Scenario: Disconnecting
- **WHEN** the user disconnects
- **THEN** updates stop, hours stay, and what came only from Steam is deleted

### Requirement: Hours and last time played

Once a day, and when asked, the system SHALL bring the hours of each Steam game in the library up to date.

#### Scenario: Played since the last update
- **WHEN** the hours grew by 90 minutes
- **THEN** the game gets 90 minutes more, on the day Steam says it was last played
- **AND** they count in "Seu mês" and Calendário [Open]

#### Scenario: Hours from elsewhere
- **WHEN** the user had added hours by hand, played on another device
- **THEN** they stay: only the growth on Steam is added

#### Scenario: Status
- **WHEN** a game in the queue, saved or paused was played
- **THEN** it becomes "Em andamento"; finished and dropped ones keep their status [Assumption]

#### Scenario: Platform
- **WHEN** a game has hours on Steam
- **THEN** "PC" is marked among the platforms played, once: if the user unmarks it, it stays so

### Requirement: Achievements

The page of a Steam game SHALL show how many achievements were unlocked, which ones and when.

#### Scenario: Tab
- **WHEN** the game has achievements
- **THEN** there is a tab with the unlocked ones, latest first, and then the others, each with icon, name and how rare it is

#### Scenario: Secret ones
- **WHEN** an achievement is hidden and not unlocked
- **THEN** only its name shows, and its description on request

#### Scenario: Steam is down
- **WHEN** Steam does not answer
- **THEN** the page shows what was stored, and its date

### Requirement: Suggesting the end

When every achievement of a game was unlocked, its page SHALL ask whether it was finished, with the day of the last one filled in.

#### Scenario: Not now
- **WHEN** the user refuses
- **THEN** it is not asked again for that game

### Requirement: Wishlist

With spec 0014 in place, games of the Steam wishlist SHALL be offered as "Quero comprar".

#### Scenario: Empty or private
- **WHEN** the wishlist comes back empty
- **THEN** no mark is taken away

### Non-functional requirements

- **Requests:** only games whose hours grew are asked for achievements. The first time runs in short rounds in the background, like the durations [Evidence: src/shelfaware/tasks.py]. The limit is reported as 100,000 requests a day [Confirm].
- **Speed:** opening a page never waits for Steam.

## Affected modules

| Module | Change | Notes |
|---|---|---|
| `src/shelfaware/steam.py` | New: requests, matching and updating | Uses Yamtrack's request function and `external_game` |
| `src/shelfaware/models.py` | New: account, Steam game of a title, achievements | One migration that only adds tables |
| `src/shelfaware/tasks.py`, `config/settings_shelfaware.py` | A daily task | Mirrors the existing ones |
| `src/shelfaware/activity.py` | Hours that Steam brought count on their day | [Confirm] how it tells an import apart |
| `src/shelfaware/details.py`, `api/` | Achievements and suggestion | |
| `frontend/src/components/sync/` | The Steam card | Mirrors `Connections` |
| `frontend/src/components/title/TitleTabs.tsx` | The new tab | |

Yamtrack's code is not changed, and its own import keeps working.

## Design

### Decisions

| Topic | Options | Recommended | Reason | Status |
|---|---|---|---|---|
| Key | A. the instance's / B. one per user, stored / C. A, with B as an option | A | It exists and is how the other integrations work. A second person needs a visible profile | [Open] |
| Update | A. schedule Yamtrack's import in "overwrite" / B. our own | B | A replaces hours added by hand, moves statuses and brings no date | [Assumption] |
| Hours that grew | A. on the day last played / B. on the day of the update / C. on no day | A | It is when the last session was. After days without an update, all fall on that one day | [Open] |
| First connection | A. counts as an import, on no day / B. spread over the achievements | A | Old hours have no known day | [Assumption] |
| Finished | A. never / B. suggest at 100% / C. also let the user choose which achievement means the end | B | C can come later | [Open] |
| Achievements stored | A. asked at every visit / B. stored, updated when hours grow | B | The page does not wait | [Assumption] |

### Data

- `SteamAccount`: user, SteamID, last update, last problem.
- `SteamGame`: user, item, Steam number, minutes at the last update, last played, suggestion refused.
- `SteamAchievement`: the game's list, shared by users; and what each user unlocked, with the day.

### Errors and edge cases

| Case | Behaviour |
|---|---|
| Hours went down (refund, family sharing) | Nothing is taken away; the new number is the next starting point |
| Two Steam games are the same IGDB game | Their hours are added |
| A game IGDB does not match | Listed in the card, as Yamtrack's import warns today |
| Too many requests | Stops, and continues in the next round |

## Security and privacy

- The key stays in `.env`; it is never sent to the browser nor written to the log. Requests carry it in the address, so errors must not log the address [Confirm].
- The SteamID and what is played are personal data, stored for that user only and deleted on disconnecting.
- One new address contacted by the server, `api.steampowered.com`, already used by the import. Icons load from Steam's servers in the browser.

## Rollout and compatibility

Off until connected. If the owner has a scheduled Yamtrack import from Steam, the card asks to turn it off, so hours are not written twice [Confirm] whether there is one.

## Acceptance criteria

- [ ] Connecting recognises the games the import had brought, without repeating any.
- [ ] After playing, hours and date are right on the next day, and hours added by hand stay.
- [ ] Achievements show with the day each was unlocked.
- [ ] A game with every achievement asks once whether it was finished.
- [ ] A private profile, a missing key and Steam down each say what happened, and erase nothing.

## Tasks

1. Try the real answers with the owner's key: fields, last time played, limits - **Verify:** a table of what came, without personal data.
2. Account, matching and first update - **Verify:** tests with recorded answers; on a scratch copy, no repeated game.
3. Daily update and the days it counts on - **Verify:** tests for growth, no growth, drop and hours by hand.
4. Card in "Sincronização" - **Verify:** front tests for each problem.
5. Achievements - **Verify:** tests; browser at 360 and 1440 px.
6. Suggestion and platform - **Verify:** tests; asked only once.
7. Wishlist, after spec 0014 - **Verify:** tests with an empty answer.

## Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Last time played does not come | Medium | Hours on the wrong day | Task 1 first; else the day of the update |
| Both imports running | Medium | Hours counted twice | The card detects the schedule |
| Hundreds of games on the first time | High | Slow start | Short rounds; games with hours first |

## Open questions (owner)

1. Is the key of the instance enough, or should each person have their own?
2. Should the hours Steam brings count in "Seu mês" and Calendário?
3. Is suggesting "finished" at 100% useful, or would you rather point to one achievement per game?

## References

`src/integrations/imports/steam.py`, `src/app/providers/igdb.py`; [IPlayerService](https://partner.steamgames.com/doc/webapi/IPlayerService), [ISteamUserStats](https://partner.steamgames.com/doc/webapi/ISteamUserStats), [wishlist endpoint, as used by another project](https://github.com/jpechaves/steam_api/issues/104), [last time played, report by a user](https://steamcommunity.com/discussions/forum/7/4361249282371665215/?l=english).
