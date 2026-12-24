# Spec 0009: Netflix, by itself

- **Status:** In `main`. The first sync with a real account matched the file (2026-12-23). Still to try: an episode seen the day before, an expired session, another profile and two weeks of use
- **Date:** 2026-12-23
- **Owner:** Project owner
- **Related:** [spec 0005](0005-streaming-intake.md) (lists the whole series of specs), [spec 0008](0008-extension-base.md) (required)

Labels: `[Evidence: path:line]` fact from the code · `[Decision]` confirmed by the owner · `[Assumption]` inferred, not confirmed · `[Open]` waiting for the owner · `[Confirm]` needs a measurement or a human check.

## Summary

The extension reads the user's Netflix history once a day, or when asked, and sends what is new to Shelfaware. Since the history belongs to the account, what was watched on the TV or phone comes too.

## What the probe showed

2026-12-23, one page of the history and one series of the owner's account (task 1 of spec 0008). The background script reaches the history with the user's session, in V3: **yes**. With containers: not tested.

| Item | Finding |
|---|---|
| History page `/settings/viewed/` | Gives `authURL`, the profile name and `userGuid` |
| History call | Works. One page brought 20 items although 50 were asked |
| Each item | Identifier and moment of viewing; series identifier when it is an episode |
| How far it was watched | **Not given** by the history call (no `bookmark` or `duration` in any item of the page) |
| Series details | Seasons and their episodes, each with its number (`seq`), matched to the history by identifier |

Not measured yet `[Confirm]`: the field with the number of the season, and whether the details say how far each episode was watched and how long it is.

The calls, as tried:

- `GET /settings/viewed/`; the profile is in `"userInfo":{"data":{"name", "userGuid"`.
- `POST /api/aui/pathEvaluator/web/%5E2.0.0?method=call&callPath=["aui","viewingActivity",<page>,<size>]&falcor_server=0.1.0`, form body `param={"guid": <userGuid>}`, header `x-netflix.request.routing: {"path":"/nq/aui/endpoint/%5E1.0.0-web/pathEvaluator","control_tag":"auinqweb"}`. Items are in `jsonGraph.aui.viewingActivity.value.viewedItems`; episodes have `series`, and `movieID` identifies the item.
- `GET /nq/website/memberapi/release/metadata?languages=<language>&movieid=<series>`; episodes are in `video.seasons[].episodes[]`, with `id` and `seq`.

## Problem and goal

- **Problem:** the file of spec 0006 has to be downloaded and sent by hand every time.
- **Goal:** what is watched on Netflix appears in the library without doing anything.
- **Success:** for two weeks, everything the owner watches on Netflix shows up by the next day, with the right date and nothing extra.

## Scope

| In scope | Out of scope (non-goals) |
|---|---|
| History of one Netflix profile | Following playback in real time |
| Login in a small window when the session expires | Logging in by itself, or storing a password |
| First sync with the whole history | Getting around a block by Netflix |
| | Prime Video, HBO Max and Crunchyroll: a spec each, later. Disney+ offers no history to read, as far as known |

## Users and scenarios

1. In the evening the user watches two episodes on the TV. The next day they are in the library.
2. The session expired. Shelfaware says so, the user presses "Entrar", logs in to Netflix in the small window, it closes and the sync goes on.
3. Someone else's profile is active in the browser: nothing of it is read.

## Requirements

### Requirement: Choosing the profile

#### Scenario: First time

- **WHEN** the first sync starts
- **THEN** the user confirms which profile is theirs, seeing the name of the one active in the browser, and nothing is read before that

#### Scenario: Another profile active

- **WHEN** the browser is in another profile
- **THEN** nothing is read, the state says which profile is expected, and the extension does not change it by itself

### Requirement: Reading

#### Scenario: First sync

- **WHEN** the profile is confirmed
- **THEN** the whole history is read and goes through the preview of spec 0005, with progress and "Cancelar"

#### Scenario: Next ones

- **WHEN** a later sync runs
- **THEN** it reads from the newest back to two days before the last one received, and stops

#### Scenario: Numbers of the episodes

- **WHEN** an episode is read
- **THEN** its season and episode numbers, and how many episodes that season has, are obtained from Netflix, once per series, and the names go along
- **AND** when Netflix hides the numbers, only the names are sent

#### Scenario: Numbers that differ from the catalogue

Netflix may split or join seasons in another way than TMDB, and the code built for spec 0005 takes a number that exists there without looking at the name [Evidence: src/shelfaware/streaming/matching.py, `find_episode`].

- **WHEN** an episode arrives with numbers
- **THEN** the name is looked for first; the numbers are used only when the name finds none, or several of which they pick one, and the season has as many episodes in TMDB as Netflix says
- **AND** otherwise it goes to review [Decision, 2026-12-23]

#### Scenario: Language

- **WHEN** the history is read
- **THEN** the details of series are asked in the language of the profile, so that all names are in one language, and that language goes with what is sent

#### Scenario: Not finished

- **WHEN** Netflix says how far the user got
- **THEN** the time watched or the percentage is sent, and spec 0005 decides; the same item comes again when it is finished
- **AND** when it does not say, the item counts as watched, as with the file, and the screen says that abandoned titles may be among them

The history call does not say it. It is sent only if the details of series do, which costs no extra request for episodes [Assumption].

### Requirement: Expired session

#### Scenario: Notice

- **WHEN** Netflix asks for login
- **THEN** the state becomes "precisa entrar", with a notice in the open page and a mark on the icon, and no new attempt is made until the user acts or the next day

#### Scenario: Logging in

- **WHEN** the user presses "Entrar"
- **THEN** a small window opens with the real Netflix page, its address visible, over Shelfaware
- **AND** after the login it closes, and the sync goes on

#### Scenario: Giving up

- **WHEN** the user closes the window without logging in
- **THEN** the state stays as it was, with no insistence

### Requirement: Failures

#### Scenario: Telling them apart

- **WHEN** something fails
- **THEN** the state says which: needs login, another profile, Netflix changed, Netflix refused, no internet, or Shelfaware out of reach

#### Scenario: Refused

- **WHEN** Netflix answers that there were too many requests or refuses them
- **THEN** the extension stops and waits for the next day; after three days in a row it stops until the user asks

#### Scenario: Netflix changed

- **WHEN** the answer is not in the expected format
- **THEN** nothing doubtful is sent, and the screen suggests the file of spec 0006 meanwhile

### Requirement: Knowing the conditions

#### Scenario: Before turning on

- **WHEN** the user turns on Netflix in the extension
- **THEN** a short text says what is read, where it goes, and that the terms of Netflix do not allow automated access, which could lead to restrictions on the account; and the user confirms

### Non-functional requirements

- **Moderation:** one request at a time, at least 1 s apart, one automatic sync a day.
- **First sync:** `[Confirm]` how long the owner's history takes; at 20 items per page and one request per series, a few minutes are expected.

## Affected modules

| Module / file | Change | Evidence | Notes |
|---|---|---|---|
| `extension/src/services/netflix/` | new | | Session, history, numbers of episodes |
| `extension/src/services/index.ts` | new | | What every service must offer, so that the next one is a new folder |
| `extension/` manifest | extend | spec 0008 | Permission for `www.netflix.com` only |
| `extension/src/login.ts` | new | | Small window and noticing the login |
| `frontend/src/components/sync/` | extend | spec 0008 | Profile, login notice, conditions |
| `NOTICE.md` | extend | | Credit and MIT license of Universal Trakt Scrobbler |
| `src/shelfaware/streaming/intake.py`, `models.py`, `migrations/` | extend | spec 0005 | Keeps how many episodes the season has |
| `src/shelfaware/streaming/matching.py` | extend | `find_episode` | Name before number; nothing in it is particular to Netflix |

## Design

### Approach

Follow the open extension [Universal Trakt Scrobbler](https://github.com/trakt-tools/universal-trakt-scrobbler), MIT licensed, which does this today and works in Firefox. Its code, read on 2026-12-23, does the following in `src/services/netflix/NetflixApi.ts`:

1. Opens `/settings/viewed/` with the user's session and takes from the page the name and identifier of the profile. No name means no session.
2. Asks for the history, in pages, at the internal address `/api/aui/pathEvaluator/...` (`viewingActivity`). Each item has the identifier, the series and the date and time; that project also reads how far it was watched, which the probe did not receive.
3. For each series, asks for its details at `/nq/website/memberapi/...`, which gives season and episode numbers.

Parts may be adapted with the credit, not copied whole: the rest of that project is about Trakt.

### Decisions

| Decision | Options considered | Chosen | Why | Status |
|---|---|---|---|---|
| Source of the data | Internal addresses / reading the visible page | Internal addresses | They give identifiers, time and numbers; the page gives only name and day | [Assumption] |
| Login | Inside Shelfaware (iframe) / small window / new tab | Small window | Netflix forbids the first, and removing that protection would weaken the user's account | [Assumption] |
| Profile | The active one / one chosen | One chosen | A shared account would mix histories | [Assumption] |
| Unofficial access | Accept / only the file | Accept, with notice and moderation | The owner knows the terms; the file remains as the alternative | [Assumption] |

### Data, configuration and interfaces

- To the server, in the format of spec 0005: `external_id`, `external_series_id`, names, numbers, `season_size` (new), year, moment and percentage or time watched. Nothing about the account, the device or the profile besides its identifier, which is sent as a digest [Assumption].
- What each service offers: `check()` (session and profile), `history(until)` in pages, and the address of its login.

### Errors and edge cases

| Case | Behaviour |
|---|---|
| Netflix opened inside a container | Outside the first version; the screen explains |
| An item continued days later changes its date | The unfinished one is replaced, by spec 0005 |
| Item hidden or removed from the history by the user | Never reaches Shelfaware; one already sent stays |
| Firefox closed in the middle | The parts sent are kept; the next sync completes it |
| An episode the file left in doubt arrives with its numbers | It is recorded; the old doubt from the file stays in review until answered or ignored, and answering it records nothing twice |
| Account without a subscription | Treated as needing login, and the window shows what Netflix says |
| Several Netflix profiles of the same person | One per connection, for now |

## Security and privacy

- **Cookies are never read, stored or sent.** Firefox attaches them to the requests to Netflix, and the extension does not ask for the permission to see them.
- The password is typed only on Netflix's page.
- Only the address of the history, of the details and of the login are used, always reading. Nothing on the account is changed.
- **Terms:** section 1.8 of the [Netflix terms](https://help.netflix.com/legal/termsofuse), updated on 2026-04-10, forbids "any robot, spider, scraper or other automated means" and allows the service to be restricted or ended. Running in the user's own browser makes it more discreet, not permitted. For this reason the extension stays unlisted, each person turns it on knowingly, and it never tries to get around a refusal.

## Rollout and compatibility

- Comes in a new signed file. The new permission is asked when turning Netflix on, since Firefox does not show permissions added by an update.
- Turning Netflix off stops everything, and what was recorded stays.

## Acceptance criteria

- [ ] The first sync of the owner's profile goes through the preview, and the count matches the file of spec 0006, with the differences explained.
- [ ] What was already imported from the file is not duplicated.
- [ ] An episode watched on the TV appears by the next day, with the right date.
- [ ] With the session ended, the notice, the small window and the continuation work.
- [x] With another profile active, nothing is sent (automated test).
- [x] The permissions do not include cookies, and no request goes to other addresses (automated test).
- [x] Each failure of the list shows its own message (automated tests with recorded and altered answers, with invented data).
- [ ] Two weeks of use by the owner.

## Tasks

1. Session, profile and the text of conditions. **Verify:** tests with invented pages, with and without session; the owner's browser.
2. History and numbers of episodes; measure the two items marked `[Confirm]` in "What the probe showed"; name before number on the server. **Verify:** tests with invented answers: movie, series, hidden numbers, other format; a season split differently goes to review.
3. Sending, where it stopped, cancelling, moderation. **Verify:** closing Firefox in the middle; count of requests per sync.
4. Login window, notices and failures. **Verify:** ending the session of the browser on Netflix; closing the window; each failure simulated.
5. Credits, signed file and the owner's two weeks. **Verify:** acceptance criteria.

## As implemented

Where the code differs from the design above, or says more than it:

- **Name before number** holds for what arrives from outside. A number the user gave when answering a doubt is taken as given.
- **History pages** are asked with 20 items, what Netflix returned in the probe. Reading stops at a page with nothing new, or two days before the last one received.
- **Where it stopped** only moves when a sync ends, so one cancelled or cut in the middle is read again from the start, and what repeats is discarded. A first sync the user cancelled does not start again by itself; what was already sent stays in the import.
- **Once a day** counts the attempt. With no internet and nothing read, the next hour tries again. A refusal blocks the service for 24 hours, also when asked.
- **Login window:** when turning Netflix on, after the login the icon gets a mark and the user still confirms the profile. With another profile active after a login, the window stays open.
- **Keeping the background alive:** Firefox stops an idle background script after 30 s, and a request to the network in progress does not count as activity. During a sync the extension calls a browser API every 20 s.
- **Server answering 500** is asked again twice, as when it is out of reach: repeating duplicates nothing.
- **Turning off** removes the permission and the profile. Disconnecting does too; connecting again (a new code) keeps the service on.
- **An older Shelfaware** refuses episodes that carry `season_size`. When every numbered episode of a part is refused, the extension stops with a notice and does not end the sync, so nothing is skipped. The end is always a part of its own, sent after everything was accepted.
- **The trial service of spec 0008 is gone.** Imports made with it keep their name on the screen.

### How it was checked

Automated tests of the extension (128), of the page and of the server, with invented answers. A script in a headless Firefox 162 with the extension loaded as temporary, against a throwaway instance and a fake Netflix over HTTPS on the same machine (`www.netflix.com` resolved to it): conditions before any request; no session, login window that closes by itself, profile confirmed before the history; a first sync of 100 items with the window closed, up to the preview, never less than 1 s between requests, with the `SameSite=Lax` and `SameSite=Strict` cookies going along; the next sync reading only the end; session ended, with the notice on the page and the sync going on after the login; another profile, nothing read; turning off; cancelling. With the idle limit of Firefox lowered to 8 s, the background script was stopped in the middle of a sync without the periodic call and survived with it every 4 s.

### Not checked: needs the real account

The fake Netflix answers in the shape this code expects, taken from the probe and from Universal Trakt Scrobbler. Only real use can confirm:

- the profile name and identifier in the history page, and the language in its `<html lang>`;
- the address Netflix sends to without a session, and the page after a login and after choosing a profile;
- the fields of the series details: season number, season title, and whether `bookmark`, `runtime` and `creditsOffset` come;
- that Netflix accepts the requests in this volume, and how long the owner's history takes.

## Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Netflix changes the internal addresses | High, over time | Medium | It happened in July 2025 and took weeks to be fixed in the other project. The failure is clear, the file keeps working, and nothing is lost because the history stays on Netflix |
| Netflix restricts the account | Low | High | Moderation, stopping at the first refusal, conscious choice of each person |
| Dates or percentages differ from the expected | Medium | Medium | Comparison with the file in the first sync |

## Open questions

For the owner:

1. **Next service**, after two weeks of Netflix: which one do you and your friends use most? Crunchyroll, Prime Video and HBO Max have a readable history.

Answered on 2026-12-23: the name of an episode is trusted first, and its number only when the season has the same size on both sides.

## References

- Universal Trakt Scrobbler: <https://github.com/trakt-tools/universal-trakt-scrobbler>, and the change of July 2025: <https://github.com/trakt-tools/universal-trakt-scrobbler/issues/424>
