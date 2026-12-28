# Spec 0028: Sync on demand, and dates judged by the length of the episode

- **Status:** Approved by the owner and built on 2026-12-28. In `main` and on the instance, validated by the owner on 2026-12-28
- **Date:** 2026-12-28
- **Owner:** Project owner
- **Related:** [spec 0022](0022-extension-crunchyroll.md), [spec 0025](0025-sync-screen-redesign.md), [spec 0027](0027-sync-auto-approval.md) (this replaces its limit of 5 minutes and part of its rule 5)

Labels: `[Decision]` confirmed by the owner · `[Assumption]` inferred, not confirmed · `[Confirm]` needs a check.

## Summary

Two episodes are "too close" when less than half the length of the second one passed between them. "Sincronizar agora" is on the card of the service too, and the card says what the last sync found. An undone import can be brought back under the automatic rule.

## Problem

- 5 minutes is the same limit for an episode of 12 minutes and for a film.
- A sync that finds nothing new leaves no trace, so it looks as if it did not run. What was undone does not come back by a sync, and nothing says so.
- The button is inside the panel of the service.
- A browser connected again may have its services off, and they stop syncing in silence.
- An import brought back always waits, so the automatic rule cannot be tried on it.

## What was measured

366 gaps between finished episodes of a real Crunchyroll history, against the lengths of TheTVDB:

| Limit | Held |
|---|---|
| 5 minutes | 63 |
| **50% of the length** | **65** |
| 75% | 71 |
| 100% | 160 |

Gaps that look real start at 57% of the length; the false ones go up to about 33%. People skip openings and endings, so the full length cannot be the limit.

Of 398 entries, 31 were under 80% watched. Those are never recorded, so an episode opened by accident is already left out.

## Requirements

### Requirement: Dates too close

A sync SHALL wait in the preview when a finished episode of it comes less than 50% of the length of the later episode after another finished one of the same service [Decision].

- The length is that of the later of the two, whichever of them is in this sync.
- Unknown length counts as 24 minutes [Assumption].
- The two halves of a joined episode are one item, with the sum of their lengths [Assumption].
- Everything else of spec 0027 stays: which viewings are compared, and the reason shown.

#### Scenario: Opening and ending skipped
- **WHEN** two episodes of 24 minutes end 16 minutes apart
- **THEN** the sync is recorded by itself

#### Scenario: Marked, not watched
- **WHEN** two episodes of 24 minutes end 8 minutes apart
- **THEN** the sync waits, for its dates

#### Scenario: Short episodes
- **WHEN** two episodes of 4 minutes end 4 minutes apart
- **THEN** the sync is recorded by itself

### Requirement: The button on the card

The card of a service read by the extension SHALL offer "Sincronizar agora" when the extension of this browser is connected and the service is on [Decision]. While it reads, the card shows how many items were read and offers to cancel.

Extension 0.3.0 has no request for a single service, so the button syncs all that are on, and says so when there is more than one [Decision]. A request for one service waits for the next version of the extension.

#### Scenario: Service off
- **WHEN** the extension is connected and the service is off in it
- **THEN** the card says it does not sync, and to turn it on in the icon of the extension

### Requirement: What a sync found

When a sync ends, asked for by the person or not, the card of the service SHALL say what it found, also when nothing is new [Decision]:

- "N novos", with how it went on: recorded by itself, or waiting for a check;
- "Nada novo";
- "N desfeitos antes não voltam sozinhos", with a link to bring them back.

It keeps the day and time of that sync, and it stays until the next one.

#### Scenario: Only what was undone
- **WHEN** the only items sent belong to an undone import
- **THEN** the card says there is nothing new and how many were undone before, and nothing is recorded

### Requirement: Bring back

"Trazer de novo" SHALL go on waiting in the preview. For a service that spec 0027 trusts, there SHALL also be "Trazer e aprovar se estiver tudo certo", which follows the automatic rule [Decision].

#### Scenario: Clean import
- **WHEN** the user chooses the second on an undone import with nothing wrong
- **THEN** it is recorded by itself, and the history says "Aprovada sozinha"

#### Scenario: Something wrong, or the first one
- **WHEN** it has close dates, a stray series, or no other confirmed sync of the service is left
- **THEN** it waits in the preview, with the reason

## Design

| Topic | Choice | Rejected |
|---|---|---|
| Length of an episode | What the app already has: the TheTVDB episode for an anime, `ItemDuration`, then the TMDB season. Asked in the background job, where `decide` runs | `duration_ms` of Crunchyroll: exact, but needs a new signed extension |
| Limit | One constant, `CLOSE_SHARE = 0.5`, in `streaming/approval.py` | A setting on screen |
| Where the result is | `ServiceState`, one per browser and service: `synced_at`, `new`, `undone`, `batch_id`, written when the last part arrives; the card shows the latest | An empty import in the history: it would fill with nothing, once a day |
| Undone items | Counted apart from `repeated` in `intake.py` | Telling them from `repeated`: it mixes them with what is recorded |
| Bring back | `POST sync/batches/{id}/restore/` takes `auto`; without it, as today | A new route |

If a provider does not answer, the length is unknown and the default is used: the sync never stops for it.

## What was checked

- The server tests of the fork, the front tests and those of the extension.
- On a copy of the real data: 65 gaps held, and the 63 under 5 minutes among them.
- The card at 360 and 1440 px, with a fake extension and made-up data.
- Not checked: a sync in a real browser with the real extension.

## Later, with the next version of the extension

- Sync one service.
- Send where the video stopped. Today the extension sends 100% whenever Crunchyroll says "fully watched" and drops the position. It may tell an episode marked by hand from one watched `[Confirm]`: look at a real answer first.

## Out of scope

Netflix, files and Letterboxd approving by themselves; turning a service on from the page.

## Tasks

1. The limit by length. **Verify:** a test per scenario; on a copy of real data, 65 held of 366, and every one of the 63 of today among them.
2. The record of what a sync found, and undone items counted apart. **Verify:** tests with new, repeated and undone items, and an empty sync.
3. Bring back with the automatic rule. **Verify:** a test per scenario.
4. The card, the message and the notice of a service that is off. **Verify:** front tests; browser at 360 and 1440 px.
5. A real sync by the owner.

## Risks

| Risk | Mitigation |
|---|---|
| Someone watching at 2x falls under the limit | It only waits in the preview; nothing is lost |
| A wrong length holds a clean sync, or lets a bad one pass | "Desfazer" stays, and the reason is shown |
