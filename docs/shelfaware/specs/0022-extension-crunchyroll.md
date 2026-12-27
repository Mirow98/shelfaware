# Spec 0022: Crunchyroll, by itself

- **Status:** Approved by the owner on 2026-12-26. Built and checked against a fake Crunchyroll; **in local `main` and on the instance since 2026-12-26** (not pushed). Not yet tried as the real extension on the real account
- **Date:** 2026-12-26
- **Owner:** Project owner
- **Related:** [spec 0005](0005-streaming-intake.md) (recognising and recording), [spec 0008](0008-extension-base.md) (extension), [spec 0009](0009-extension-netflix.md) (Netflix, the model for this one), [spec 0018](0018-sync-screen.md) (grid of services), [spec 0021](0021-anime-episodes.md) (marks per episode)

Labels: `[Evidence: path:line]` fact from the code · `[Decision]` confirmed by the owner · `[Assumption]` inferred, not confirmed · `[Open]` waiting for the owner · `[Confirm]` needs a measurement or a human check.

## Summary

The extension also reads the user's Crunchyroll history, once a day or when asked, with the session already open in Firefox, and sends what is new to Shelfaware. The history belongs to the account, so what was watched on the TV or phone comes too.

## Problem and goal

- **Problem:** what is watched on Crunchyroll has to be marked by hand. No history file to download was found, as there is for Netflix.
- **Goal:** what is watched there appears in the library without doing anything.
- **Success:** for two weeks, every episode the owner watches on Crunchyroll shows up by the next day, on the right anime, number and date, and nothing extra.

## Scope

| In scope | Out of scope (non-goals) |
|---|---|
| History of one Crunchyroll profile (the owner's account has only one) | Following playback in real time |
| Login in a small window when the session expires | Logging in by itself, or storing a password |
| First sync with the whole history, with preview | Getting around a block by Crunchyroll or Cloudflare |
| Bringing back an import that was undone | Watchlist, ratings, manga, music videos and concerts |
| A card of its own in "Sincronização" | Writing anything to Crunchyroll |
| | Logos of the services, in the repository or in the instance [Decision] |
| | ~~Dating episodes the library already has without a date~~: in scope since 2026-12-27 (spec 0005, "Viewing without a date") |

## The terms: is it the same case as Netflix?

Read at the source on 2026-12-26 ([terms](https://www.crunchyroll.com/tos/); the page shows no date). This is a reading by the project, not legal advice.

| Point | Netflix (spec 0009) | Crunchyroll |
|---|---|---|
| Automated reading | Forbidden, section 1.8 | Forbidden: "any robot, spider, scraper [...] or other automated data gathering or extraction tool" to access or copy "any portion of the Services" |
| What can happen | Service restricted or ended | Account suspended or ended "for any reason or no reason", with no refund when for a breach |
| What opens the history | The session cookie alone | The cookie is exchanged for a **temporary pass** (access token), as Crunchyroll's own page does |
| Trace in the account | None known | The exchange registers a **device**, and Crunchyroll may send a "new device" e-mail. Plans may limit registered devices |
| Security clause | Not at issue | Forbids to "breach or circumvent any security or authentication measures" |

**Conclusion:** the main discussion is the same: forbidden, a risk to the person's own account, opt-in and moderate. The owner asked to go on in that case. Two things are new, and the owner should know them before approving:

1. The extension asks for the pass with the identifier of Crunchyroll's web player, which is public and has no secret. Nothing is broken into: it is the user's own session, at the address their page uses. Still, Crunchyroll could read the security clause against it more easily than with Netflix.
2. For a few minutes the extension holds something that opens the account. It never held anything of the kind.

The owner was told both and decided to go on [Decision, 2026-12-26].

## How the reading works

First taken from the code of [Universal Trakt Scrobbler](https://github.com/trakt-tools/universal-trakt-scrobbler/tree/master/src/services/crunchyroll) (MIT, already credited), then measured with the probe.

1. `POST /auth/v1/token`, form body `grant_type=etp_rt_cookie`, `device_id` (a UUID) and `device_type` (the name shown in the account), with the web player's public identifier. Firefox attaches the cookie. The answer has `access_token`, `account_id`, `profile_id`, `expires_in` (300 s) and also a `refresh_token`, which is not used.
2. `GET /accounts/v1/me/profile` gives `profile_name`.
3. `GET /content/v2/<account>/watch-history?page=&page_size=100&locale=en-US`, newest first, items in `data`, more pages told by `meta.next_page`.

Everything is on `www.crunchyroll.com`. There is no request per series.

### What the probe showed

2026-12-26, the owner's account, Firefox 154, the 200 newest items.

| # | Question | Answer |
|---|---|---|
| 1 | Does the background script get the pass? | Yes, no Cloudflare page |
| 2 | Still logged in afterwards? | Yes on the browser. The TV and the next day: `[Confirm]` |
| 3 | A device and an e-mail? | A device "Shelfaware" is in the account. No e-mail, in two runs |
| 4 | Which identifier does the profile have? | `profile_id`, in the answer of the pass; the profile answer has no identifier, only the name. Switching profiles not tried: the account has one |
| 5 | Which history address? | Both v1 and v2 work, 100 items a page. `total` counts the page, not the history |
| 6 | `playhead`, empty items, films | `playhead` in seconds, `duration_ms` in milliseconds. No item without `panel`. All 200 of type `episode`; 1 without `episode_number`; no film seen |
| 7 | What is `episode_air_date`? | A day, at 00:00 UTC. Not the day it arrived on Crunchyroll in most items (`availability_starts` differs in 166 of 200). Whether it is the day in Japan shows in the first preview `[Confirm]` |
| 8 | A rewatch? | Not answered: nothing changed between the two runs `[Confirm]` |
| 9 | Which `locale`? | Names are translated (in `pt-BR`, 96 of 100 episode names differ). `en-US` is used; no empty or numbered-only name in it |

Numbering: of 126 items of season 2 or later, 69 have a number above 12, so numbers running on across seasons are common.

## Requirements

### Requirement: As Netflix

Unless said otherwise here, Crunchyroll SHALL behave as spec 0009 asks: profile confirmed by the user, nothing read with another profile active, preview on the first sync, reading back to two days before the last item received, login window, one state per failure, a stop of a day after a refusal and of good after three.

#### Scenario: Both on

- **WHEN** Netflix and Crunchyroll are on and one of them fails
- **THEN** the other syncs all the same, and each one shows its own state

#### Scenario: First import of its own

- **WHEN** Netflix was already confirmed and Crunchyroll syncs for the first time
- **THEN** Crunchyroll waits in the preview [Evidence: src/shelfaware/streaming/processing.py:397-411]

### Requirement: Knowing the conditions

#### Scenario: Before turning on

- **WHEN** the user turns on Crunchyroll
- **THEN** the text says what is read and where it goes; that the terms forbid it and the account may be suspended; that the extension asks for a temporary pass, kept only in memory; and that a device called "Shelfaware" and an e-mail about it may appear
- **AND** nothing is asked of Crunchyroll before the user agrees

### Requirement: The pass

The pass SHALL exist only in the memory of the background script.

#### Scenario: Where it goes

- **WHEN** a sync runs
- **THEN** the pass is sent only to `https://www.crunchyroll.com`, and never stored, logged, shown, or sent to Shelfaware or its page
- **AND** the `refresh_token` of the same answer is never read

#### Scenario: Expired in the middle

- **WHEN** the pass expires during a long reading
- **THEN** another is asked for once and the reading goes on; a second refusal in a row means "precisa entrar"

#### Scenario: Always the same device

- **WHEN** several syncs run
- **THEN** all use one device identifier, made at random for this installation, and the name "Shelfaware"
- **AND** the extension never passes for a phone, a TV or another browser

### Requirement: Reading

#### Scenario: Progress

- **WHEN** an item says it was fully watched
- **THEN** 100% is sent; otherwise the percentage, and spec 0005 leaves below 80% as unfinished [Evidence: src/shelfaware/streaming/processing.py:29]

#### Scenario: Film

- **WHEN** an item may be a film
- **THEN** it is sent as of unknown kind, and the server looks for films and series [Evidence: src/shelfaware/streaming/matching.py:27]; in doubt, it asks

#### Scenario: Same episode in two audios

- **WHEN** an episode was watched subtitled and dubbed on the same day
- **THEN** it is recorded once; on days apart, the second is a rewatch, by the rule of spec 0005

#### Scenario: Items to leave out

- **WHEN** an item is a music video or concert, or left the catalogue and has no data
- **THEN** it is skipped, and the sync goes on
- **AND** when a whole page comes in an unknown format, the state is "o serviço mudou" and nothing of it is sent

### Requirement: The right anime

#### Scenario: Two titles with one name

- **WHEN** a series of Crunchyroll has the name of both an anime and a live-action series, in TMDB or in the library
- **THEN** the animation is taken; when that does not leave exactly one, it goes to review

Today a series of that name in the library is taken without looking at what it is [Evidence: src/shelfaware/streaming/matching.py:213].

#### Scenario: Episode by name

- **WHEN** an episode arrives
- **THEN** its name is looked for first, as today

#### Scenario: Episode by date and number

- **WHEN** the name finds none, or several
- **THEN** the episode aired within one day of the date sent is taken, **if** its number, in its season or counted from the start of the series, is the number sent
- **AND** otherwise it goes to review

Both must agree: a premiere delayed by a week would point to the episode before, and a number alone may be counted another way.

### Requirement: Bringing back

There is no file to send again, so undoing or discarding a Crunchyroll import must not be final.

#### Scenario: Undone by mistake

- **WHEN** the user opens an undone import of the extension and presses "Trazer de novo"
- **THEN** its viewings are recognised again from what the server kept, with no request to the service, and it waits in the preview

#### Scenario: Not by itself

- **WHEN** a later sync runs
- **THEN** what was undone stays undone, as today

### Requirement: The screen

#### Scenario: Two cards

- **WHEN** the user opens "Sincronização"
- **THEN** there is a card for Netflix and one for Crunchyroll, each with its own state and only its own warnings
- **AND** connecting a browser in either serves both

#### Scenario: Texts

- **WHEN** Crunchyroll changes, or an import of it is undone
- **THEN** no text suggests a history file or speaks of Netflix [Evidence: extension/src/texts.ts:43; frontend/src/i18n/pt-BR.ts:1122-1127]

### Non-functional requirements

- **Moderation:** one request at a time, at least 1 s apart, one automatic sync a day. A normal day: three requests (pass, profile, one page).
- **Permission:** `https://www.crunchyroll.com/*` only, asked when turning it on. Still no permission for cookies.
- **Precision before reach:** in the first real sync, no title recognised without asking is wrong `[Confirm]`.
- **Languages and phone:** pt-BR and en; the grid checked at 360 and 1440 px.

## Design

### Approach

A new folder beside Netflix's, with the same contract [Evidence: extension/src/services/types.ts]. Schedule, login window, sending and states already work for any number of services [Evidence: extension/src/background.ts]. The server takes any service name, and has its own preview per service. What is really new: the pass, recognising anime better, and "Trazer de novo".

### Decisions

| Topic | Chosen | Rejected | Status |
|---|---|---|---|
| Source | The addresses the site itself uses | Reading the visible history page: just as forbidden, needs an open tab, and has no identifiers or time. Asking for the personal data (LGPD): allowed, but by hand; the content is unknown | [Assumption] |
| Where it runs | The extension | The server with a copied cookie, as other importers do: it would keep a session on the server, which this project does not do | [Decision, spec 0005 series] |
| Device | Own name, one fixed identifier | A made-up phone or TV, as some tools do: a disguise | [Assumption] |
| Language of the names | `en-US`, which the probe shows to be translated apart from the others | Language of the profile: TMDB often lacks episode names of anime in Portuguese | [Assumption] |
| Finding the episode | Name, then date with number, then review | Season numbers of Crunchyroll: often wrong. Asking for the size of each season, as in Netflix: one more request per season | [Assumption] |
| Undone imports | "Trazer de novo", for any import of the extension | Reading everything again from the service: more requests, same data | [Assumption] |
| Cards | One per service, both with "Navegadores conectados" | A card only for the extension: hides what each service needs | [Assumption] |

### Data and interfaces

- **To the server**, in the format of spec 0005, plus one optional field, `air_date` (a day). Nothing about the account, plan or device; the profile goes as a digest, as in Netflix.
- **Since 2026-12-27** every sync waits in the preview, not only the first (spec 0005): Crunchyroll told one day, 2026-10-09, for dozens of episodes of two series.
- **Database:** a column for that date in `StreamingViewing`. Migration `0022`, after the `0021` of the anime episodes.
- **API:** `POST sync/batches/{id}/restore/`; 409 when the import is not an undone one of the extension.
- **Stored in the extension:** the device identifier. Disconnecting erases it with the rest.
- **An older Shelfaware** refuses fields it does not know [Evidence: src/shelfaware/streaming/intake.py:118-123]. The existing check of the extension, that stops without losing anything, must cover `air_date` too [Evidence: extension/src/sync.ts:47-51].

### Errors and edge cases

| Case | Behaviour |
|---|---|
| The pass is refused (400 or 401) | "Precisa entrar" |
| 403, 429 or a Cloudflare page | Refused: stop until the next day, no attempt to pass the check |
| VPN on | Cloudflare may refuse more. The terms also forbid a VPN to get around the region; the extension does nothing about it |
| Device limit reached, or the device removed by the user | Shown as refused or as needing login; the extension does not register another by itself |
| Free account, or subscription ended | The history is read if Crunchyroll gives it |
| "Apagar dados recebidos" | As today: past history comes again only after disconnecting the browser and connecting it |
| Episode already marked without a date | Takes the date (spec 0005, changed on 2026-12-27) |

## Logos on the cards

The request was to add them only if the terms cause no trouble. **For Netflix they do; for Crunchyroll there is no permission to rely on.**

- **Netflix**, [brand terms](https://brand.netflix.com/en/terms/): "To the extent Netflix does not provide express approval, You shall not use Netflix Brand Assets", and silence is not approval. The [logo rules](https://brand.netflix.com/en/assets/logos/) also forbid changing its colour and placing it in a shape, which rules out the one-colour versions of icon packs.
- **Crunchyroll:** the terms keep logos as exclusive property. No public rules for using them were found.
- **Icon packs** do not solve it: Simple Icons itself [says](https://raw.githubusercontent.com/simple-icons/simple-icons/develop/DISCLAIMER.md) that its free license does not cover each brand, and that permission is up to who uses it.

Many projects show such logos to name a service, and that is often tolerated. But this repository is public, so adding the files would distribute them.

| Option | For | Against |
|---|---|---|
| **A. Own drawing per service, name in text** (recommended) | No question of terms; already so for Netflix [Evidence: frontend/src/components/sync/ServiceGrid.tsx:108-112] | Less recognisable |
| B. A, plus an image the owner may place in their own instance, outside the repository | The logo appears on their screen; the project distributes nothing | A little more code; Netflix's terms still ask for approval |
| C. Logos in the repository | Simplest, prettiest | Against Netflix's text, in public |

**Chosen: A, and no logo anywhere, neither in the repository nor in the instance** [Decision, 2026-12-26]. The logos that came with Yamtrack stay as they are.

## Affected modules

| Module | Change | Evidence |
|---|---|---|
| `extension/src/services/crunchyroll/` (new) | Pass, profile, history, reading of the items | mirrors `services/netflix/` |
| `extension/src/services/netflix/requests.ts` | The queue with 1 s between requests becomes shared | :11-52 |
| `extension/src/services/index.ts`, `types.ts`, `store.ts` | Second service; device identifier | index.ts:4 |
| `extension/src/texts.ts`, `popup.ts` | Conditions and "o serviço mudou" per service | texts.ts:21, :43 |
| `extension/src/sync.ts` | Older Shelfaware | :47-51 |
| `src/shelfaware/api/link.py`, `streaming/intake.py`, `models.py`, `migrations/0022_*` | The date of the episode | link.py:148; intake.py:31 |
| `src/shelfaware/streaming/matching.py`, `tmdb_data.py` | Animation first; date with number | :134, :201-215, :322 |
| `src/shelfaware/streaming/decisions.py`, `api/sync.py` | "Trazer de novo" | decisions.py:181-215 |
| `src/shelfaware/streaming/processing.py` | An import brought back waits in the preview, even when others of the service were already confirmed | :397-411 |
| `frontend/src/components/sync/{ServiceGrid,Connections,Summary}.tsx`, `panels.ts`, `app/sync.ts`, `i18n/` | Card, state per service, button, texts | ServiceGrid.tsx:93-128; sync.ts:193 |
| `frontend/openapi.yaml` and both `schema.d.ts` | Generated | |
| `NOTICE.md`, `extension/public/LICENSES.txt`, `extension/README.md` | Credit also for this part; how to turn it on | |

No file of Yamtrack changes.

## Security and privacy

- **The pass opens the account while it lasts.** Memory only, one address only, a test for each. It is never in an error message.
- **Cookies are not read**, as before: Firefox attaches them.
- Only the address of the pass, of the profile and of the history are used. The pass is the only `POST`; nothing in the history is changed.
- Real history, a saved answer or a watched title never go into the repository. The probe notes only names of fields, counts and yes or no.
- The extension stays unlisted. The source is in the public repository, so pushing this part is for the owner to decide, as with Netflix.

## Rollout

- New signed file, extension 0.3.0. **Shelfaware is updated first**, then the extension.
- Existing Netflix connections and settings stay.
- Turning Crunchyroll off stops everything, and what was recorded stays. The migration only adds columns, the required one with its default in the database, so the previous image still works (tried on a copy).

## Tasks

**Part A, the probe.** Nothing else starts before it.

1. Throwaway extension, outside the repository, run by the owner with their account: one pass, the profile, two pages of history. **Verify:** each question of the probe answered here; the owner still logged in on the browser and on the TV the next day.

**Part B, the server** (needs spec 0021 in `main`, where it is since 2026-12-26)

2. `air_date`, animation first, date with number. **Verify:** tests with an invented catalogue: numbers running on across seasons, premiere a week late, two episodes on one day, live action of the same name in the library; the tests of Netflix unchanged.
3. "Trazer de novo". **Verify:** tests: undo, bring back, record, undo again; a later sync brings nothing back; another user gets 404.

**Part C, the extension**

4. Shared queue, pass, profile, history. **Verify:** tests with invented answers: expired pass, refusal, Cloudflare page, film, item without data, other format; the pass never in storage, messages or the request to Shelfaware.
5. Conditions, states and texts. **Verify:** no request before agreeing; tests of the icon's window with both services.

**Part D, the screen**

6. Card, state per service, texts. **Verify:** front tests; browser at 360 and 1440 px, with one service failing and the other not.

**Part E, real use**

7. Headless Firefox against a fake Crunchyroll, as was done for Netflix. **Verify:** first sync, next one, expired session, other profile, cancelling, turning off.
8. Signed file; first sync of the owner, on a copy of the database first. **Verify:** acceptance criteria.

## Acceptance criteria

- [ ] The probe found no reason to stop.
- [ ] The first sync of the owner goes through the preview, and none of the titles recognised without asking is wrong.
- [ ] An episode watched on the TV appears by the next day, on the right anime, number and date.
- [ ] After two weeks the owner was never logged out, and no more than one "new device" e-mail came.
- [x] The pass is only in memory and only goes to Crunchyroll (automated test).
- [x] An undone import can be brought back.
- [ ] Netflix works as before.

## As implemented

Beyond what the design says:

- **Anime in the library** (`user.anime_enabled`) receives what Crunchyroll sends through the same way Netflix's anime does (specs 0019 to 0021): TMDB recognises, MyAnimeList keeps.
- **A live-action series already in the library does not stand** for an anime of the same name.
- **The date of the episode is never a reason to refuse a record.** A day that cannot be read is ignored.
- **The pass is renewed** when it runs out. If the new one is of another profile, the reading stops as "outro perfil".
- The shared queue of requests is `extension/src/services/requests.ts`.

### Known limits

- **Undoing an older import of an anime.** When a later import added episodes to the same anime, undoing the older one keeps the whole anime, counted among the "later edits kept". Netflix's anime behaves the same; this spec did not change it.
- The **login address** (`https://www.crunchyroll.com/login`) was not tried on the real site.
- What the probe left as `[Confirm]` stays so: rewatch, the TV and the next day, and whether the air date is the day in Japan. No film was seen in the real history.

## How it was checked

2026-12-26, headless Firefox with the built extension, a throwaway instance with an empty database and a fake Crunchyroll with invented history (public titles, so that the real catalogues answer).

| Scenario | Result |
|---|---|
| Turning on | Nothing asked of Crunchyroll before agreeing; profile confirmed before the history |
| First sync | One pass, profile, one page; at least 1 s apart; device "Shelfaware"; waited in the preview |
| Recognising | A wrong name with a number counted from the start of the series found by date; the anime taken over the live action; unfinished one left out |
| Next sync | One new episode recorded without preview |
| Expired session | "Precisa entrar"; the login window brought it back |
| Another profile | Nothing of the history asked |
| Cancelling | The request under way aborted, none after |
| Undo, "Trazer de novo" | Back in the preview, recorded again |
| Turning off | No request after |
| Screen | Grid and panel at 1440 and 360 px, no sideways scrolling |

Automated tests: 24 new on the server, and those of the extension and the front pass. The server has 4 failures that happen without this change too (3 only when tests run in parallel, 1 also in `main`).

## Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Crunchyroll suspends the account | Low, not measurable | High | Few requests, no disguise, stop at the first refusal, conscious choice |
| Asking for the pass ends the session of the page | Unknown | High | Question 2 of the probe stops the work |
| Cloudflare refuses the extension | Medium | High | Question 1 of the probe; no way around is tried |
| The web player's identifier or the addresses change | High, over time | Medium | Clear state; nothing is lost, the history stays there. In June 2025 the other project had to fix its login |
| Many episodes in review, by numbering | Medium | Medium | Date with number; the preview shows how many before recording |
| Collides with spec 0021, being built now | High if together | Medium | Part B waits for it; the probe does not |

## Open questions

None. Answered on 2026-12-26: go on, with the temporary pass and the registered device; no logos; the account has one profile.

## References

- [Crunchyroll terms](https://www.crunchyroll.com/tos/), [Netflix brand terms](https://brand.netflix.com/en/terms/) and [logo rules](https://brand.netflix.com/en/assets/logos/), read on 2026-12-26.
- Universal Trakt Scrobbler: [`CrunchyrollApi.ts`](https://github.com/trakt-tools/universal-trakt-scrobbler/blob/master/src/services/crunchyroll/CrunchyrollApi.ts).
- [yamtrack-importer](https://github.com/reneabreu/yamtrack-importer): the other history address. Read only for comparison.
