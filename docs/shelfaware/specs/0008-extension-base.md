# Spec 0008: The Firefox extension, installed and connected

- **Status:** Approved by the owner on 2026-12-23. Built the same day; the owner signed and installed the file, and it was still there and connected after restarting Firefox. In `main`
- **Date:** 2026-12-23
- **Owner:** Project owner
- **Related:** [spec 0005](0005-streaming-intake.md) (lists the whole series of specs), [spec 0007](0007-sync-api.md) (required, except for task 1), [spec 0009](0009-extension-netflix.md)

Labels: `[Evidence: path:line]` fact from the code · `[Decision]` confirmed by the owner · `[Assumption]` inferred, not confirmed · `[Open]` waiting for the owner · `[Confirm]` needs a measurement or a human check.

## Summary

A Firefox extension that can be developed, tested, signed and installed, and that talks with the open Shelfaware page in both directions. It does not read any service yet; it ends with a trial sync of invented data.

## Probe result (task 1)

Run on 2026-12-23 in the owner's Firefox, with a temporary extension (Manifest V3, permission for `www.netflix.com` only) that was removed afterwards.

| Check | Answer |
|---|---|
| The background script reaches the history page with the user's session | Yes, with no Netflix tab needed for the request |
| It works in V3 | Yes |
| With the permissions `cookies` | Not needed: Firefox attaches them to the request |
| With Netflix opened in a container | Not tested, and not needed to begin: the session was found outside any container |

What the answers of Netflix contain is in [spec 0009](0009-extension-netflix.md).

## Problem and goal

- **Problem:** only something running in the user's browser can read the history of a service without taking the session out of it.
- **Goal:** all the parts around the reading in place, so that spec 0009 deals only with Netflix.
- **Success:** the owner installs the signed file, connects it, closes and opens Firefox, and it is still there and connected.

## Scope

| In scope | Out of scope (non-goals) |
|---|---|
| Project in `extension/`, in this repository [Decision] | A repository of its own |
| Firefox on the computer [Decision] | Publishing in the store of Mozilla or Chrome |
| Signed file, installed by hand | Chrome: the code avoids what only Firefox has, but it is not tested |
| Connecting, conversation with the page, icon with state | Firefox for Android |
| Trial sync with invented data | Reading Netflix: spec 0009 |

## Users and scenarios

1. The user installs the file, opens Shelfaware, presses "Conectar extensão" and authorises the address.
2. In Shelfaware, they press "Sincronizar agora" and follow the progress on the same screen.
3. They click the icon and see the state, without opening Shelfaware.

## Requirements

### Requirement: Installing

#### Scenario: Signed file

- **WHEN** the user opens the signed file in the usual Firefox
- **THEN** it installs, with the permissions explained by Firefox, and stays after restarting

#### Scenario: New version

- **WHEN** the user installs a newer file
- **THEN** the connection and the preferences stay

### Requirement: Connecting

#### Scenario: From the page

- **WHEN** the extension is installed and the user presses "Conectar extensão" in Shelfaware
- **THEN** the extension asks for permission for that address only, and connects by the code of spec 0007

#### Scenario: By hand

- **WHEN** the page and the extension have not met yet
- **THEN** the user types the address and the code in the extension's window

#### Scenario: Address without HTTPS

- **WHEN** the address is `http` and is not the computer itself
- **THEN** the extension warns that the history would travel unprotected, and asks for confirmation

#### Scenario: Disconnected

- **WHEN** the server refuses the key
- **THEN** the extension erases it, stops syncing and offers to connect again

### Requirement: Talking with the page

#### Scenario: Extension present

- **WHEN** Shelfaware is open in a browser with the extension connected
- **THEN** "Sincronização" shows it, with "Sincronizar agora"
- **AND** without the extension it explains how to install, with no error

#### Scenario: Page asks

- **WHEN** the page asks for a sync
- **THEN** the extension starts and tells the progress until the end, and the page updates what it shows

#### Scenario: Extension tells

- **WHEN** something needs the user, such as an expired login
- **THEN** the open page shows a notice with a button, and the icon shows a mark even with no page open

#### Scenario: Stranger

- **WHEN** another site, or another address of the same machine, sends the same messages
- **THEN** the extension ignores them

### Requirement: Working by itself

#### Scenario: Schedule

- **WHEN** Firefox is open and 24 hours have passed since the last sync, or Shelfaware is opened after more than 6 hours [Assumption]
- **THEN** a sync starts, one at a time

#### Scenario: Computer off

- **WHEN** the time passed with Firefox closed
- **THEN** it syncs a few minutes after opening

### Requirement: The extension's window

#### Scenario: Clicking the icon

- **WHEN** the user clicks the icon
- **THEN** a small window shows the address, the state of each service, the last sync, and the buttons "Sincronizar agora", "Abrir Shelfaware" and "Desconectar"

### Non-functional requirements

- **Permissions:** only storage, alarms and page scripts, plus the address of the instance, asked when connecting. Each service adds its own address in its spec.
- **Languages:** pt-BR and en, following Firefox.
- **Minimum version:** Firefox 140, the first with the data consent that Mozilla requires from new extensions.

## Affected modules

| Module / file | Change | Evidence | Notes |
|---|---|---|---|
| `extension/` | new | mirrors `frontend/` | Own `package.json`, TypeScript 5.9, Vitest |
| `extension/src/api/schema.d.ts` | generated | `frontend/openapi.yaml` | Types of the API, from the same file as the front |
| `frontend/src/app/extension.ts` | new | | The page's side of the conversation |
| `frontend/src/components/sync/` | extend | spec 0007 | Connect, sync now, progress, how to install |
| `.dockerignore`, `.gitignore` | extend | .dockerignore:19 | `extension/node_modules` and builds. The image needs no other change: it copies only `src` and `frontend` [Evidence: Dockerfile:56, Dockerfile.shelfaware] |
| `scripts/` | new | `build-image.sh` | `build-extension.sh`: build; `sign-extension.sh`: sign and install, step by step |
| `docs/shelfaware/organizacao-do-codigo.md` | extend | | Structure, commands and points of contact |

## Design

### Approach

```text
Shelfaware page ◄── messages ──► page script ◄──► background script ──► server (key)
   (React)                        (extension)       alarm, state, key
                                                         │
                                                         └──► services (spec 0009)
```

- **Background script:** the only one with the key and the only one that talks to the server and to services. Firefox stops it when idle, so everything it needs is stored, not kept in memory.
- **Page script:** a bridge that runs only in the connected address. It passes a fixed set of messages.
- **Tool:** [WXT](https://wxt.dev), which opens a separate Firefox with the extension, reloads it on each change and generates the manifest.

### Decisions

| Decision | Options considered | Chosen | Why | Status |
|---|---|---|---|---|
| Place | This repository / another | This one | API, front and extension change together | [Decision] |
| Browser | Firefox / Chrome / both | Firefox | What the owner uses | [Decision] |
| Distribution | Signed and unlisted / listed in the store / temporary | Signed, unlisted | Stays installed, without a public page | [Assumption] |
| Tool | WXT / web-ext with Vite / no tool | WXT | Same Vite and TypeScript as the front, and generates Chrome later | [Assumption] |
| Manifest | V2 / V3 | V3 | Firefox accepts both, Chrome only V3. WXT uses V2 for Firefox by default, so `--mv3` is needed | [Assumption] |
| Talking to the page | Direct channel between site and extension / page script | Page script | Firefox does not have the first | [Assumption] |
| Updates | By hand / file checked by Firefox | By hand | Few users | [Decision] |

### Data, configuration and interfaces

**Messages** (each with the version of the conversation and an identifier):

| Direction | Messages |
|---|---|
| Page to extension | `hello`, `pair` (code), `sync`, `open-login` (service) |
| Extension to page | `state` (connected, version, services), `progress`, `needs-login`, `done` |

No message carries the key, a cookie or what was watched. The page gets the results from the server, as always.

**Stored in the extension:** address, key, state and date of the last sync per service. Nothing goes to Firefox Sync.

**Details of Firefox to respect:**

- Address patterns have no port: permission for `http://127.0.0.1/*` covers all ports. The page script must compare the whole address, port included, before listening.
- The default security policy of V3 turns `http` requests into `https`, which would break an instance without a certificate. The manifest declares its own policy. `[Confirm]`
- The extension needs a fixed identifier, `extension@shelfaware`, or an update would be another extension [Assumption].
- The data consent has to declare what leaves the browser: `websiteContent`, since the history goes to the user's server. `[Confirm]` with Mozilla's validation.

**Signing:** `web-ext sign --channel unlisted`, with the credentials of the owner's Mozilla account in environment variables, never in the repository. Mozilla validates automatically, and may review the code later; since the code is bundled, the source is sent too.

### Errors and edge cases

| Case | Behaviour |
|---|---|
| Development and real instances | One address at a time; the development Firefox of WXT has its own profile, so both exist side by side |
| Shelfaware open in several tabs | All receive the state; the sync is one |
| Extension updated with the page open | The page notices the silence and asks to reload |
| Permission for the address removed in Firefox | Asked again at the next use |
| Private window | Does not work there, by Firefox's default |
| Invented data of the trial sync confirmed by mistake | The trial uses a service name of its own, `trial`, and never `netflix`, so it does not count as the first import of Netflix |

## Security and privacy

- The page script checks the address and the sender of each message, and accepts only the ones in the table.
- The page is never trusted with more than asking: it cannot choose which address is read, nor receive content of a service.
- Connecting to another address turns the services off: the choice to send the history was made for the address of then.
- No measurement, error report or request to anyone besides the instance and, in spec 0009, the service.
- Dependencies are kept to a minimum, since they run next to the user's sessions; versions are locked.

## Rollout and compatibility

- The app works the same without the extension.
- Removing it from Firefox erases what it stored; the connection remains in the list until disconnected there.

## Acceptance criteria

- [x] The signed file installs in the owner's Firefox and survives a restart.
- [x] Connecting works from the page and by hand, in the development and real addresses.
- [x] "Sincronizar agora" sends invented data, with progress on the page, and it appears in the preview of spec 0005.
- [x] Messages from another address or port are ignored (automated test).
- [x] The page never receives the key (automated test).
- [x] The Docker image has the same content as before.
- [x] Tests and type check of the front and of the extension pass.

## Tasks

1. **Probe, before spec 0007:** a throwaway extension, outside the repository, loaded temporarily in the owner's Firefox. It checks that the background script reaches the Netflix history page with the user's session, in V3, and with containers if they are used. **Verify:** yes or no for each, written here and in spec 0009. If the answer is no, specs 0007 to 0009 are reviewed before anything else.
2. Project, development command, tests, ignore files. **Verify:** WXT opens Firefox with it; the image builds as before.
3. Connecting, by the page and by hand, and the window of the icon. **Verify:** tests with a simulated browser; both addresses.
4. Conversation with the page, and the screen. **Verify:** tests of strange senders; page without the extension.
5. Schedule and trial sync. **Verify:** invented data reaches the preview; Firefox closed and reopened.
6. Build, signature and instructions. **Verify:** the owner installs the signed file.

## Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Firefox isolates the session, and the background script does not see it | Low | High | The probe read it without containers. Alternative: read from a Netflix tab opened in the background |
| Mozilla refuses to sign | Low | Medium | Firefox Developer Edition and ESR can accept unsigned files, by a setting |
| Rules for extensions change | Medium | Low | Little code depends on them |

## Open questions

None for the owner.

Answered on 2026-12-23: each new file is installed by hand to begin with; the owner creates the free Mozilla account that signing needs (before task 6); containers are left out of the first version.

## As implemented

Where the code differs from the design above, or says more than it:

- **First connection from the page takes one click on the icon.** Before connecting, the extension runs on no site, because permission is asked only for the instance address, so the page cannot talk to it. The user presses "Conectar extensão", which shows the code, then clicks the icon: the window reads the address and the code from that tab and only "Conectar" is left. Once connected, the page talks with it by itself; if the server refused the key, a new code goes straight to it. Rejected: a page script on every site.
- **One more permission, `activeTab`:** it gives access only to the tab in which the icon was clicked. The manifest declares `http://*/*` and `https://*/*` as optional, and only the address of the instance is ever asked.
- **Security policy:** `script-src 'self'; object-src 'self';`. Confirmed in Firefox 162: calls to an `http` address that is not the computer itself work, with no CORS headers on the server (also open in spec 0007).
- **Trial sync:** service `trial`, three invented items dated today, only when asked. A scheduled run with no automatic service just asks the server where it stopped, which shows it is alive and finds a revoked key.
- **Schedule:** a run counts only when the server was reached; after a failure to reach it, the next hour tries again.
- **Permission prompt:** the background script waits up to 2 minutes for it, since the window may close meanwhile.
- **Notices on the page** are on the "Sincronização" screen only; the mark on the icon covers the rest.
- **Server, outside the scope above:** a title with nothing left to record (import discarded or undone) no longer waits for an answer in the review.

### How it was checked

Automated tests of the extension (69) and of the page, and a script in a headless Firefox 162 with the extension loaded as temporary, against a throwaway instance: connecting through the icon and by hand, on the built front, on the Vite server and on an `http` address outside the computer; the real permission prompt, denied and allowed; the trial sync up to the preview; a page on another port of the same machine, where the bridge runs and stays silent; disconnecting; and, with the background script stopped by Firefox for being idle, the alarm waking it to call the server and the page still able to ask for a sync.

Checked by the owner with the signed file: installation and restart. Mozilla accepted the data consent when signing. Not checked yet: a newer version over the older one. Long syncs while Firefox may stop the idle background script are for spec 0009.

## References

- Signing and distribution: <https://extensionworkshop.com/documentation/publish/signing-and-distribution-overview/>
- Permissions in V3: <https://extensionworkshop.com/documentation/develop/manifest-v3-migration-guide/>
- Data consent: <https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/>
- Address patterns: <https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Match_patterns>
- WXT and browsers: <https://wxt.dev/guide/essentials/target-different-browsers.html>
