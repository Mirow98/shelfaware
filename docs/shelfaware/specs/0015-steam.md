# Spec 0015: Games enriched by Steam

- **Status:** Approved on 2026-12-25. Part A tried by the owner on a copy of the library, in `main` and on the instance since 2026-12-25. Part B built on 2026-12-25, tried against the real Steam on a copy of the data, and in `main` and on the instance since 2026-12-25; accepted by the owner the same day, while the first update was still running
- **Date:** 2026-12-25
- **Owner:** Project owner
- **Related:** [spec 0003](0003-details.md) (title page), [spec 0004](0004-home.md) ("Seu mês"), [spec 0012](0012-usability.md) (platforms), [spec 0014](0014-queue-backlog-owned.md) ("Quero jogar", "Adquirido")

Labels: `[Evidence: path:line]` fact from the code · `[Decision]` confirmed by the owner · `[Assumption]` inferred, not confirmed · `[Open]` waiting for the owner · `[Confirm]` needs a measurement or a human check.

## Summary

Yamtrack already imports the Steam library, but only hours, and only when asked. This spec keeps the games up to date by themselves and brings what the import leaves out: when each was last played, achievements, and the wishlist. Each person connects their own Steam account, with their own key.

## Problem and goal

- **Problem:** the import creates each game with its total hours and nothing else: no date, no achievement, no trace of which Steam game it is [Evidence: src/integrations/imports/steam.py:208-228]. Hours go stale between imports.
- **Goal:** the page of a Steam game tells its story without typing anything.
- **Success:** the owner plays, and the next day the hours, the date and the achievements are there.

## What exists today

- The key is set per instance, `STEAM_API_KEY`, like the other integrations [Evidence: src/config/settings.py:414], and the import takes any SteamID with it [Evidence: src/integrations/imports/steam.py:88-101]. Whoever has an account on the instance can thus read what that key can see, its owner's private data included.
- Yamtrack has functions to encrypt what a user connects, used for Trakt, Simkl and AniList [Evidence: src/integrations/imports/helpers.py:298].
- The import runs once or on a schedule, given the 64-bit SteamID, from Yamtrack's import screen [Evidence: src/integrations/views.py:418].
- Matching a Steam game to IGDB works by the Steam number, with no guess by name [Evidence: src/app/providers/igdb.py:110].
- In "overwrite" mode it replaces the hours, and may move the status [Evidence: src/integrations/imports/steam.py:256].

## What Steam gives

| Wanted by the owner | Available | Where | Notes |
|---|---|---|---|
| Hours played | Yes | `IPlayerService/GetOwnedGames` | In use today; also the last two weeks |
| Last time played | Probably | Same answer, `rtime_last_played` | Reported to come only for the account that owns the key, which is one more reason for each person to use theirs; not in the official page [Confirm] |
| Achievements | Yes | `ISteamUserStats/GetPlayerAchievements`, `GetSchemaForGame` | Name, icon, whether unlocked and when; one request per game [Confirm] the fields |
| How rare each one is | Yes | `GetGlobalAchievementPercentagesForApp` | No key needed |
| Wishlist | Yes | `IWishlistService/GetWishlist`, `GetWishlistItemCount` | A private profile and an empty list are reported to answer the same [Confirm] |
| **Date finished** | **No** | - | Steam does not know when a game was finished. All achievements do not mean it either |

The profile's "Game details" must be visible to the key.

## Scope

| In scope | Out of scope (non-goals) |
|---|---|
| Steam in "Sincronização": own key, SteamID, state, sync now, disconnect | Other stores (PSN, Xbox, GOG, Epic) |
| Daily update of hours and last time played | Following the game while it is being played |
| Every game of the Steam library in this one, once | |
| "Na sua Steam": a mark on the game, and a filter | A mark of ownership for other stores or physical copies |
| Achievements on the title page | Achievements of games outside the library |
| Wishlist as "Quero jogar", both ways of the change: in and out | Changing the wishlist on Steam; prices and sales |
| | Saying or asking whether a game was finished: the user marks it [Decision] |

## Users and scenarios

1. **Connecting:** in "Sincronização" each person gives their key and SteamID once; the games already in the library are recognised.
2. **After playing:** on the next day the page shows the new hours and the last session, and "Seu mês" counts them.
3. **Achievements:** opens a game and sees 34 of 50, the latest ones, and the rarest one unlocked.
4. **Wishing:** puts a game on the Steam wishlist, and it shows up as "Quero jogar"; takes it off there, and it leaves the library.

## Requirements

### Requirement: Connecting

Each user SHALL connect their own Steam account, with their own Steam key and their 64-bit SteamID, on the screen "Sincronização" [Decision].

#### Scenario: Connecting
- **WHEN** the user gives a key and a SteamID
- **THEN** both are tried on Steam before being stored, and the card shows the name of the profile found, to confirm
- **AND** the card explains where to get the key

#### Scenario: Wrong key, or one that stopped working
- **WHEN** Steam refuses the key
- **THEN** the card says so and asks for another, and nothing is erased

#### Scenario: The key is not shown again
- **WHEN** the card or any answer of the server is read later
- **THEN** it says there is a key, never which

#### Scenario: Another account of the instance
- **WHEN** another person uses the instance
- **THEN** they see nothing of this connection, and neither the key of the instance nor of anyone else is used for them

#### Scenario: Profile not visible
- **WHEN** Steam does not show the games of that account
- **THEN** it says what to change in Steam's privacy settings, and nothing is erased

#### Scenario: Disconnecting
- **WHEN** the user disconnects
- **THEN** updates stop, and the key, the SteamID, the achievements and the mark "Na sua Steam" are deleted
- **AND** games, statuses and hours stay, those of the wishlist included [Assumption]

### Requirement: Hours and last time played

Once a day, and when asked, the system SHALL bring the hours of each Steam game in the library up to date.

#### Scenario: Played since the last update
- **WHEN** the hours grew by 90 minutes
- **THEN** the game gets 90 minutes more, on the day Steam says it was last played
- **AND** they count in "Seu mês" and Calendário [Decision]

#### Scenario: Hours from elsewhere
- **WHEN** the user had added hours by hand, played on another device
- **THEN** they stay: only the growth on Steam is added

#### Scenario: Status
- **WHEN** a game in "Quero jogar", "Adquirido" or paused was played
- **THEN** it becomes "Em andamento"; finished and dropped ones keep their status [Assumption]

#### Scenario: Platform
- **WHEN** a game has hours on Steam
- **THEN** "PC" is marked among the platforms played, once: if the user unmarks it, it stays so

### Requirement: The games on Steam

The library SHALL follow what the person has on Steam, and say it.

#### Scenario: Missing from the library
- **WHEN** a game on Steam is not in the library, at the first update or later
- **THEN** it comes in, once [Decision]
- **AND** as "Adquirido" if never played; "Em andamento" if played in the last two weeks, or bought after connecting; "Pausado" if played before that [Assumption]

#### Scenario: Dates at the first update
- **WHEN** hours that the library did not have are brought by the first update
- **THEN** those of the last two weeks count on the day last played, and the older ones on no day, as Steam places them in none
- **AND** no status of a game already there changes

#### Scenario: Taken out of the library
- **WHEN** the user removes from the library a game they have on Steam
- **THEN** no update brings it back [Assumption]

#### Scenario: The mark
- **WHEN** a game is on the person's Steam, whatever its status, finished included
- **THEN** its page says "Na sua Steam", with the day it was last played there, and the library can be filtered by it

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

### Requirement: Nobody guesses the end

The system SHALL NOT mark a game as finished, nor ask about it, whatever its achievements say [Decision].

### Requirement: Wishlist

With each update, games put on the Steam wishlist SHALL come in as "Quero jogar", and those taken off it SHALL leave the library [Decision], as long as the wishlist is all that put them there.

#### Scenario: Put on the wishlist
- **WHEN** a game is on the wishlist and not in the library
- **THEN** it comes in as "Quero jogar"

#### Scenario: Taken off
- **WHEN** a game the wishlist brought is no longer on it, was not bought, and was not touched in the library
- **THEN** it leaves the library, and the card says which ones left

#### Scenario: Bought
- **WHEN** a game leaves the wishlist because it was bought, which Steam does by itself
- **THEN** it stays as "Quero jogar", now "Na sua Steam"

#### Scenario: Touched in the library
- **WHEN** the user gave it another status, a score, hours, a note, a tag, a favourite or a list
- **THEN** it never leaves by itself

#### Scenario: Already there
- **WHEN** a game on the wishlist was already in the library, whatever its status
- **THEN** nothing changes, neither when it goes in nor when it goes out

#### Scenario: Removed here
- **WHEN** the user removes from the library a game still on the wishlist
- **THEN** it does not come back while it stays on it

#### Scenario: Empty, private or no answer
- **WHEN** the wishlist comes back empty, or does not come
- **THEN** nothing is removed; if some had come from it, the card says the list came empty, with a button to remove them

### Non-functional requirements

- **Requests:** only games whose hours grew are asked for achievements. The first time runs in short rounds in the background, like the durations [Evidence: src/shelfaware/tasks.py]. The limit is reported as 100,000 requests a day [Confirm].
- **Speed:** opening a page never waits for Steam.

## Affected modules

| Module | Change | Notes |
|---|---|---|
| `src/shelfaware/steam.py` | New: requests, matching and updating | Uses `external_game`, and Yamtrack's request function if its errors do not carry the address |
| `src/shelfaware/models.py` | New: account, Steam game of a title, achievements | One migration per part, that only adds tables |
| `src/shelfaware/tasks.py`, `config/settings_shelfaware.py` | A daily task | Mirrors the existing ones |
| `src/shelfaware/activity.py` | Hours that Steam brought count on their day | [Confirm] how it tells an import apart |
| `src/shelfaware/details.py`, `api/` | Achievements and the mark | |
| `src/shelfaware/library.py`, `frontend/src/components/FilterPanel.tsx` | The filter "Na sua Steam" | Beside "Joguei em", spec 0013 |
| `frontend/src/components/sync/` | The Steam card | Mirrors `Connections` |
| `frontend/src/components/title/TitleTabs.tsx` | The new tab | |

Yamtrack's code is not changed, and its own import keeps working.

## Design

### Decisions

| Topic | Options | Recommended | Reason | Status |
|---|---|---|---|---|
| Key | A. the instance's / B. one per user, stored / C. B, and without it the instance's | B | It is the account of a person, not a source of titles. In C anyone could give the SteamID of the owner of the instance's key and read their private data | [Decision] for one per user; [Assumption] for no way around it |
| Key of the instance | Drop it / leave it to Yamtrack's import | Leave it | Yamtrack's import is not changed | [Assumption] |
| Update | A. schedule Yamtrack's import in "overwrite" / B. our own | B | A replaces hours added by hand, moves statuses and brings no date | [Assumption] |
| Hours that grew | A. on the day last played / B. on the day of the update / C. on no day | A | It is when the last session was. After days without an update, all fall on that one day | [Assumption] |
| First connection | A. counts as an import, on no day / B. spread over the achievements | A | Old hours have no known day | [Assumption] |
| Hours at the first connection | A. raise each game to Steam's number / B. add Steam's number / C. leave them | A | The library has 403 games already imported from Steam: B would count them twice. Nothing is ever lowered | [Assumption] |
| Games on Steam at the first connection, not in the library | A. leave them out / B. bring them all | B | The library should follow the account. Games removed here before connecting come in once more | [Decision] |
| Where the key goes in a request | A. in the address, as Yamtrack's import does / B. in the `x-webapi-key` header | B | The address is what errors and logs carry. Accepted with a real key, 2026-12-25 | [Assumption] |
| Finished | A. never / B. ask at 100% / C. let the user choose which achievement means the end | A | Every achievement does not mean the game was finished, nor the reverse | [Decision] |
| Off the wishlist | A. remove always / B. remove what the wishlist brought and nobody touched / C. never | B | A would erase what the user wrote | [Decision] to remove; [Assumption] for the limits |
| Achievements stored | A. asked at every visit / B. stored, updated when hours grow | B | The page does not wait | [Assumption] |

### Data

- `SteamAccount`: user, key (encrypted), SteamID, name of the profile, last update, last problem, whether games are still to be recognised.
- `SteamGame`: user, Steam number, name, item if matched, owned or not, minutes Steam said, how many of them the library has had (none while the game is not in it), minutes of the last two weeks, last played, whether it is still to come in, whether it was bought after connecting, whether "PC" was marked.
- Part B adds what the wishlist needs, in a table of its own.
- `SteamAchievement`: the game's list, shared by users; and what each user unlocked, with the day.

### Errors and edge cases

| Case | Behaviour |
|---|---|
| Hours went down (refund, family sharing) | Nothing is taken away; the new number is the next starting point |
| Two Steam games are the same IGDB game | Their hours are added |
| A game IGDB does not match | Listed in the card, as Yamtrack's import warns today |
| Hours grew on a game the user removed | Nothing: it stays out |
| Free game or demo tried once | Comes in like the others [Confirm] how many there are |
| Account with no right to a key: Steam asks for a minimum spent [Confirm] | The card says so; Yamtrack's import is still there |
| The instance's `SECRET` changed | The key can no longer be read: the card asks for it again |
| Too many requests | Stops, and continues in the next round |

## Security and privacy

- The key of each person is stored encrypted, with Yamtrack's functions. It is written once, never sent back to the browser, and never logged. Requests carry it in the address, and the errors of the `requests` library include the address: ours must not log nor store them, with a test for it.
- Encrypting protects a copy of the database, not the whole machine: who has `SECRET` too can read it.
- The key gives access to what its owner sees of their own account; it does not buy nor change anything [Confirm]. Steam lets it be revoked at any time.
- The SteamID and what is played are personal data, stored for that user only and deleted on disconnecting.
- One new address contacted by the server, `api.steampowered.com`, already used by the import. Icons load from Steam's servers in the browser.

## Rollout and compatibility

Off until connected. If the owner has a scheduled Yamtrack import from Steam, the card asks to turn it off, so hours are not written twice. There is none on the owner's instance today.

Two parts, the second after the owner has used the first:

- **Part A:** connecting, hours, games bought, the mark and its filter (tasks 1 to 5).
- **Part B:** achievements and wishlist (tasks 6 and 7).

## Acceptance criteria

- [ ] Connecting recognises the games the import had brought, without repeating any.
- [ ] Two accounts of the instance connect two Steam accounts, and neither sees anything of the other.
- [ ] The key is in no answer of the server, no log and no stored error.
- [ ] After playing, hours and date are right on the next day, and hours added by hand stay.
- [ ] "Na sua Steam" shows and filters, on finished games too.
- [ ] Achievements show with the day each was unlocked, and finish nothing.
- [ ] Off the wishlist, an untouched game leaves; one touched, bought or already there stays; an empty answer removes nothing.
- [ ] A private profile, a wrong key and Steam down each say what happened, and erase nothing.

## Tried with a real key (task 1, 2026-12-25)

Field names and counts only.

| Asked | What came |
|---|---|
| Key in the `x-webapi-key` header | Accepted |
| Games | `appid`, `name`, `playtime_forever`, `playtime_2weeks` (only on the few played lately), `rtime_last_played` |
| Last time played | On every game with hours; none on the others |
| History of hours by day | None: only the total, the last two weeks and the last day |
| Wishlist | `appid`, `date_added`, `priority`; the count matches the list |
| Achievements of one game | `apiname`, `name`, `description`, `achieved`, `unlocktime` |

Still to see: a private and an empty wishlist (part B), and the limits.

## Part B as built (2026-12-25)

- **Code:** `shelfaware/steam_web.py` (the requests), `steam_achievements.py`, `steam_wishlist.py`; migration `shelfaware.0018`, new tables only. In the front, the tab "Conquistas" and the part "Lista de desejos" of the Steam card.
- **Which games are asked:** those in the library, on Steam and with hours. One never played shows no tab until it is played.
- **Order of a run:** games, then wishlist, then achievements, in the same minute; what is left goes in the next.
- **Failures:** one game without an answer waits (a day for the wishlist, an hour or more for achievements); three in a row stop the run. A wishlist that does not come changes nothing and the card says so.
- **Languages:** names and descriptions are kept in Portuguese and English.
- **Icons:** only pictures of Steam's own hosts, in the four formats of the covers.
- **Untouched:** one entry, the one the list created, still planned, with no hours, score, note or date, saved only once, and no "Adquirido", favourite, tag, list or platform.
- **Unrecognised on the wishlist:** Steam sends no names, so the card links each to its page in the store.
- **Seen from the real Steam** (2026-12-25, counts only): the wishlist gives `appid`, `priority` and `date_added`; a game without achievements answers 400; 2 games of 60 answered 500 to their achievements; every icon is on `steamcdn-a.akamaihd.net`.
- **Secret achievements have no description** anywhere in the API, unlocked ones included (0 of 226, in both languages). "Its description on request" cannot be done: the card says Steam does not give it. The button stays in case one ever comes.
- **Not yet seen** [Confirm]: a private wishlist and the limits.

On a copy of the owner's data: of 218 wishlist games, 213 came in as "Quero jogar", 2 were already there and 3 are unknown to IGDB; 214 games got the tab and 3 had no answer from Steam. No other status changed. The first fill took 29 min without stopping, so in rounds of one minute every five it takes about two and a half hours.

Verified with a stand-in Steam: `shelfaware/tests/test_steam_extras.py`, front tests, and the two screens in a browser at 360 and 1440 px on made-up data, with no sideways scroll and no page error.

## Tasks

1. Try the real answers with the owner's own key: fields, last time played, private and empty wishlist, limits - **Verify:** a table of what came, without personal data.
2. Account, encrypted key, matching and first update - **Verify:** tests with recorded answers, with two users, and searching logs and answers for the key; on a scratch copy, no repeated game.
3. Daily update, the days it counts on, games bought, platform - **Verify:** tests for growth, no growth, drop, hours by hand and a removed game.
4. Card in "Sincronização" - **Verify:** front tests for each problem.
5. The mark and its filter - **Verify:** tests; browser at 360 and 1440 px.
6. Achievements - **Verify:** tests; browser at 360 and 1440 px.
7. Wishlist - **Verify:** a test for each scenario, the empty answer first.

## Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Last time played does not come | Medium | Hours on the wrong day | Task 1 first; else the day of the update |
| A partial or empty wishlist removes games | Medium | They leave the library | Only untouched ones can leave, an empty list removes nothing, and they come back with the next complete one |
| Both imports running | Medium | Hours counted twice | The card detects the schedule |
| Hundreds of games on the first time | High | Slow start | Short rounds; games with hours first |

## Open questions (owner)

None. Answered on 2026-12-25: each person uses their own key; nothing is asked about finishing; the wishlist comes in as "Quero jogar" and what is taken off it leaves.

## References

`src/integrations/imports/steam.py`, `src/app/providers/igdb.py`; [IPlayerService](https://partner.steamgames.com/doc/webapi/IPlayerService), [ISteamUserStats](https://partner.steamgames.com/doc/webapi/ISteamUserStats), [wishlist endpoint, as used by another project](https://github.com/jpechaves/steam_api/issues/104), [last time played, report by a user](https://steamcommunity.com/discussions/forum/7/4361249282371665215/?l=english).
