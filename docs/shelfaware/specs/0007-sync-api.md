# Spec 0007: The address the extension talks to

- **Status:** Built on 2026-12-23, tried with a command-line client; waits for spec 0008 to be used
- **Date:** 2026-12-23
- **Owner:** Project owner
- **Related:** [spec 0005](0005-streaming-intake.md) (required; also lists the whole series of specs), [spec 0008](0008-extension-base.md)

Labels: `[Evidence: path:line]` fact from the code · `[Decision]` confirmed by the owner · `[Assumption]` inferred, not confirmed · `[Open]` waiting for the owner · `[Confirm]` needs a measurement or a human check.

## Summary

The server gains a small API for the extension: connect it to an account, receive viewings, and know the state of each service. The key it uses can do only this and can be cancelled at any time.

## Problem and goal

- **Problem:** the extension works in the background, with no Shelfaware page open and possibly with the user logged out. It needs its own way in. The key Yamtrack uses for webhooks is one per user, goes in the address and ends up in the logs [Evidence: src/integrations/urls.py, nginx.conf].
- **Goal:** the extension delivers the history with the least access possible.
- **Success:** the acceptance criteria pass. Until spec 0008 exists, this is tried with a command-line client.

## Scope

| In scope | Out of scope (non-goals) |
|---|---|
| Connecting, listing and disconnecting browsers | The extension itself: spec 0008 |
| Receiving viewings, in parts | Recognising and recording: spec 0005 |
| State of each service, shown on any device | Commands from the server to a closed browser: not possible without a push service |
| | Reading the library through this key |

## Users and scenarios

1. The user presses "Conectar extensão" in "Sincronização", and the extension is connected.
2. Every day the extension asks where it stopped and sends what is new.
3. The user changes computers and disconnects the old one.
4. On the phone, the user sees that Netflix needs a new login on the computer.

## Requirements

### Requirement: Connecting

The system SHALL connect an extension through a short code created by the logged-in user.

#### Scenario: Code

- **WHEN** the user asks to connect
- **THEN** a code is shown, valid for 10 minutes and for one use

#### Scenario: Exchange

- **WHEN** the extension sends a valid code
- **THEN** it receives its key, shown this once, and the connection appears in the list with the name of the browser

#### Scenario: Wrong code

- **WHEN** the code is wrong, used or expired
- **THEN** the answer is the same in the three cases, and attempts are limited per address

### Requirement: The key

#### Scenario: Only for this

- **WHEN** the key is used in any other address of the API
- **THEN** the answer is 401

#### Scenario: Disconnecting

- **WHEN** the user disconnects a browser
- **THEN** its key stops working at once, and what it sent stays

#### Scenario: Account disabled

- **WHEN** the user's account is not active
- **THEN** the key does not work

### Requirement: Receiving

The system SHALL accept viewings in the format of spec 0005, in parts of up to 200.

#### Scenario: New ones

- **WHEN** a part arrives
- **THEN** it is stored with the language the service names things in, the answer says how many were new and how many repeated, and processing goes on in a job

#### Scenario: Several parts

- **WHEN** a sync has several parts
- **THEN** they form one import in the screen, which starts to be processed when the extension says it ended, or 10 minutes after the last part

#### Scenario: Connection lost

- **WHEN** the same part is sent twice
- **THEN** nothing is duplicated

#### Scenario: One bad item

- **WHEN** one viewing of the part is invalid
- **THEN** the others are accepted, and the answer says which were refused, by their position in the part

#### Scenario: Old extension

- **WHEN** the version of the format is no longer supported
- **THEN** the answer says so, for the extension to ask for an update

### Requirement: Where it stopped

#### Scenario: Asking

- **WHEN** the extension asks about a service and profile
- **THEN** it receives the date of the latest viewing sent by it, or none, which means "send everything"
- **AND** viewings imported from a file do not count, since they may have holes

#### Scenario: After undoing

- **WHEN** the user undoes an import that came from the extension
- **THEN** the next sync does not record it again [Decision, 2026-12-23]
- **AND** when the import undone was the first one, the next one waits in preview again

### Requirement: State of each service

#### Scenario: Telling

- **WHEN** the extension finishes, fails or finds the session of a service expired
- **THEN** it tells the server, and "Sincronização" shows it on any device: up to date, needs login, service changed or blocked

#### Scenario: Silence

- **WHEN** nothing arrives from a connected browser for 7 days
- **THEN** the screen says since when [Assumption]

### Non-functional requirements

- **Speed:** a part of 200 is answered in less than 1 s. Measured on the development machine: 0.1 s for 200 titles not seen before.
- **Compatibility:** the endpoints of the front and of Yamtrack do not change.

## Affected modules

No Yamtrack file changes.

| Module / file | Change | Evidence | Notes |
|---|---|---|---|
| `src/shelfaware/models.py`, `migrations/` | extend | `SyncBatch` | `ExtensionLink`, `ServiceState`; `SyncBatch` gains `sync_id` and a "receiving" state |
| `src/shelfaware/api/link_auth.py` | new | | Reads the key; declared only in the views below |
| `src/shelfaware/api/link.py` | new | mirrors `api/sync.py` | The calls of this spec, kept apart from those of the browser |
| `src/shelfaware/api/urls.py` | extend | `path("sync/", ...)` | |
| `src/shelfaware/streaming/intake.py`, `processing.py`, `decisions.py`, `tasks.py` | extend | below | |
| `src/config/settings_shelfaware.py` | not changed | `DEFAULT_AUTHENTICATION_CLASSES` | The key must not enter the default list, or it would open the whole API |
| `frontend/src/components/sync/` | extend | spec 0005 | Connections and states |
| `frontend/openapi.yaml` | generated | `gen:api` | The extension uses the same file for its types |

## Design

### Approach

```text
Shelfaware page (logged in)            Extension
  "Conectar extensão" ── code ───────►  exchanges the code for its key
                                        keeps the key, and only uses it here:
                                          where did I stop?
                                          viewings, in parts
                                          state of the service
```

The page passes the **code**, never the key. A code read by another program on the page is useless minutes later, or as soon as it is used.

### What the code of spec 0005 does not do yet

| Today | Needed here | Evidence |
|---|---|---|
| Each call of `receive()` creates a new import | Parts with the same `sync_id` join one, which stays "receiving" until the last part or 10 quiet minutes; the job that runs every 5 minutes closes it | `streaming/intake.py`, `receive`; `settings_shelfaware.py`, beat |
| A refused viewing is only counted | Its position is returned | `streaming/intake.py`, `receive` |
| Unknown fields are ignored | The new address refuses them | `streaming/intake.py`, `_read` |
| Undoing erases the viewings received, so they are new again | For imports of the extension they are kept, marked as undone, and count as repeated; files stay as they are | `streaming/decisions.py`, `undo` |
| An undone first import still counts as confirmed | It does not | `streaming/processing.py`, `_move_on` |

`ServiceState.last_viewing_at` answers "where did I stop", so that erasing what was received does not make the extension send everything again.

### Decisions

| Decision | Options considered | Chosen | Why | Status |
|---|---|---|---|---|
| Way in | Session cookie of the browser / the webhook key / the session token of allauth headless / own key | Own key | The cookie and the session token open the whole account, and the cookie expires; the webhook key is one for everything and goes in the address | [Assumption] |
| Delivering the key | The page passes it / code exchanged by the extension / pasted by hand | Code | The key never goes through the page; typing the code works when the automatic path fails | [Assumption] |
| Storing the key | As it is / encrypted / only its digest | Digest | It never needs to be read back; a leaked database does not reveal it | [Assumption] |
| Processing | In the request / in the job | In the job | Recognition asks TMDB, and may take minutes | [Assumption] |

### Data, configuration and interfaces

**New tables** (one migration):

- `ExtensionLink(user, name, code_digest, code_expires_at, key_digest, created_at, last_used_at)`. Disconnecting deletes the row.
- `ServiceState(link, service, profile, state, checked_at, last_viewing_at)`.

**API**, under `/api/shelfaware/v1/sync/`:

| Call | Who | Purpose |
|---|---|---|
| `POST links/` | Browser, logged in | Creates the code |
| `GET links/`, `DELETE links/{id}/` | Browser, logged in | Connections and their states |
| `POST pair/` | Anyone with the code | Exchanges it for the key |
| `GET services/{service}/` | Key | Where it stopped |
| `PUT services/{service}/` | Key | State of the service |
| `POST viewings/batch/` | Key | A part: `format`, `sync_id`, `service`, `profile`, `language`, `last`, `viewings` |
| `DELETE pair/` | Key | The extension disconnects itself |

The key goes in the `Authorization: Bearer` header. The code has 10 characters, without those easily confused.

### Errors and edge cases

| Case | Behaviour |
|---|---|
| Two computers with the same Netflix account | Each has its connection; repeated viewings are discarded by spec 0005 |
| Two profiles, two users of the instance | Each connects with their own account; the profile is part of the state |
| Instance under a sub-path (`BASE_URL`) | The address includes it |
| Server restarted during a sync | The extension sends the part again |
| Address changed (new domain) | Connect again |

## Security and privacy

- Limited attempts on `pair/`, counted in Redis; with 10 characters and 10 minutes, guessing is not realistic.
- Requests come from the extension, with no cookie, so CSRF does not apply. No CORS header is added: a common site cannot call these addresses from a browser. `[Confirm]` that Firefox lets the extension call without them, given its permission for the address.
- Neither the key nor the code nor names of titles go to the logs.
- **The server refuses cookies and passwords by design:** the format has no field for them, and unknown fields are rejected.

## Rollout and compatibility

One migration adding two tables and the fields of `SyncBatch`. Without an extension, nothing changes for the user besides the "Conectar extensão" button, which stays hidden until spec 0008 is ready.

## Acceptance criteria

- [x] The key works only in its addresses, and not after disconnecting (automated test that goes through every route of the API).
- [x] A code cannot be used twice or after 10 minutes (automated test).
- [x] The same part sent twice changes nothing (automated test).
- [x] The database has no readable key or code.
- [x] Two users do not see each other's connections or states (automated test).
- [x] Tests, type check, build and image pass.

## Tasks

1. Tables, code, exchange and authentication. **Verify:** tests of codes, attempts and routes.
2. Receiving in parts, end of a sync, where it stopped. **Verify:** tests with repeated, invalid and lost parts.
3. States, and the connections part of the screen. **Verify:** component tests; a command-line client connects and sends an invented list on a scratch copy.

## Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Someone gets the key from the computer | Low | Low | It only adds viewings to one library, which can be undone, and tells the date of the last one |
| The instance is reached without HTTPS on a network | Medium | Medium | The extension warns when the address is not HTTPS and not the computer itself (spec 0008) |

## Open questions

None for the owner.

Answered on 2026-12-23: what is undone from an automatic sync does not come back by itself; the history file of spec 0006 remains as the way to bring it back.

## As implemented

Where the code differs from the design above, or says more than it:

- **The key elsewhere:** the other addresses answer it as they answer a stranger (403 on the API, the login page on Yamtrack), not 401: changing that would change what the front receives. A test compares every route with and without the key.
- **Files:** the endpoints are in `api/link.py`, the key and the limit of attempts in `api/link_auth.py`, the logic in `streaming/link.py`.
- **Limit:** 10 codes tried per hour from one address.
- **States** also include `other_profile`, which spec 0009 asks for. A sync that ends is "ok".
- **Where it stopped** moves only when a sync ends with `last`. Parts come newest first, so one cut in the middle is read again, and what is repeated is discarded.
- **A sync with nothing new** leaves no import behind.
- **A part that arrives after the 10 quiet minutes** joins the same import, when nothing of it was recorded yet.
- **Undone:** parts still arriving from an undone sync are kept as undone too. What was unfinished is not kept, so it can still be finished. The history file brings back what was undone.
- **Not confirmed yet:** that Firefox lets the extension call these addresses without CORS headers (spec 0008).

## References

- `src/shelfaware/api/`, `src/config/settings_shelfaware.py`, `src/integrations/views.py`
