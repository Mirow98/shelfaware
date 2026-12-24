# Spec 0001: Front base (slice 1)

- **Status:** Implemented on 2026-12-22 and used by the owner on desktop and phone (accepted on 2026-12-24). In `main`
- **Date:** 2026-12-22
- **Owner:** Project owner
- **Related:** [direcionamento.md](../direcionamento.md) (decisions 3 to 7), [organizacao-do-codigo.md](../organizacao-do-codigo.md), [interface mock](../mock/README.md)

Labels: `[Evidence: path:line]` fact from the code · `[Decision]` confirmed by the owner · `[Assumption]` inferred, not confirmed · `[Open]` waiting for the owner · `[Confirm]` needs a measurement or a human check.

## Summary

The new front at `/app/` today is one page that says hello after login. This slice turns it into a real application shell: visual identity, navigation on desktop and phone, login screen and the pieces every later screen reuses. It ends with one provisional shelf on Início showing real titles, so the shelf can be judged in use before other screens depend on it.

## Problem and goal

- **Problem:** the front has a single route and a placeholder screen [Evidence: frontend/src/router.tsx:4-11, frontend/src/routes/home.tsx:65-96]. Every planned screen needs the same menu, colours, cards and shelf, and none exist. The owner likes much of the mock but expects to settle the doubtful parts by using it, above all the shelf.
- **Goal:** the owner logs in at `/app/` on desktop and phone, moves between sections, and uses the shelf with their own library.
- **Success:** the acceptance criteria pass, and the owner has used the shelf on both devices and written down what to keep or change before slice 2 starts.

## Scope

| In scope | Out of scope (non-goals) |
|---|---|
| Colours, font, icons, motion rules | Biblioteca: search, filters, tags, full list (slice 2) |
| Sidebar, top bar, phone bottom bar | Actions on cards: mark as seen, rate, favourite, menu (slice 2) |
| Login screen, route protection, logout | Favourites and their glow effect (slice 2, needs its own table) |
| Pieces: poster, card, shelf, loading/empty/error states | Detail pages (slice 3) |
| Provisional shelf on Início with real titles | "Seu mês", Continuar, Recomendações, Em alta, releases (slices 4 to 6) |
| Read endpoint for that shelf; enabled media types in `/me/` | "Personalizar": add, remove, drag and reorder home sections (slice 4) |
| pt-BR and English texts | Sign-up, password reset and social login screens (Yamtrack's pages stay) |
| Placeholder screens linking to the Yamtrack equivalent | Music, light theme, offline, desktop packaging |

The shelf paging arrows from the current mock are **in** scope: they are part of the shelf itself.

## Users and scenarios

1. **Logging in:** a visitor opens any `/app/` address, sees the login screen, enters username and password and lands on the address they asked for.
2. **Browsing on desktop:** the user moves through the sidebar, collapses it, and picks a media type at the top. The choice survives a reload.
3. **Browsing on a phone:** the user reaches the same sections from the bottom bar and its "Mais" menu.
4. **Using the shelf:** the user sees covers first and books last, points at a book to see its cover, switches media on the shelf menu, and turns pages.
5. **Reaching what is not ready:** the user opens "Calendário", reads that the screen is not built yet, and follows the link to Yamtrack's calendar.

## Requirements

### Requirement: Login and route protection

The front SHALL show the login screen to anyone without a session, and return the user to the address they asked for after login.

#### Scenario: Deep link without a session

- **WHEN** a visitor without a session opens `/app/biblioteca`
- **THEN** the login screen appears
- **AND** after a valid login the address is `/app/biblioteca`

#### Scenario: Wrong password

- **WHEN** the login is refused
- **THEN** the message appears next to the form, announced to screen readers, and the username stays filled in

#### Scenario: Session expires while in use

- **WHEN** an API call answers 401 or 403 because the session ended
- **THEN** the login screen appears, and after login the user returns to the same address

#### Scenario: Return address from outside

- **WHEN** the return address in the URL points to another site
- **THEN** it is ignored and the user goes to Início

#### Scenario: Logging out

- **WHEN** the user chooses "Sair"
- **THEN** the session ends, cached personal data is cleared from memory and the login screen appears

The login screen is shown in place, at the address the user asked for, so no return address travels in the URL and there is none to tamper with: the "Return address from outside" scenario is met by construction.

The login screen SHALL also link to Yamtrack's login page, which keeps sign-up and social login [Evidence: src/config/urls.py:51-53].

### Requirement: Navigation

The front SHALL offer the mock's sections: Início, Biblioteca, Recomendações, Calendário, Em alta, Dashboard, and below a divider Listas, Diário, Cadastrar título.

#### Scenario: Collapsing the sidebar

- **WHEN** the user collapses the sidebar
- **THEN** it shrinks from 232 px to 72 px, shows only icons with accessible names, and stays collapsed after a reload

#### Scenario: Phone

- **WHEN** the window is narrower than 768 px
- **THEN** the sidebar is replaced by a bottom bar with Início, Biblioteca, Buscar, Calendário and Mais
- **AND** "Mais" lists the remaining sections

#### Scenario: Section not built yet

- **WHEN** the user opens a section whose screen does not exist yet
- **THEN** the page says so and, when Yamtrack has an equivalent, links to it

| Section | Yamtrack equivalent | Evidence |
|---|---|---|
| Biblioteca | `/<username>/<media type>` | src/app/urls.py:11 |
| Buscar | Yamtrack home (its search bar; `/search` needs a query and a media type) | src/app/views.py:277-283 |
| Calendário | `/calendar` | src/events/urls.py:6 |
| Dashboard | `/statistics` | src/app/urls.py:88 |
| Listas | `/lists` | src/lists/urls.py:6 |
| Diário | `/journal` | src/app/urls.py:89 |
| Cadastrar título | `/create` | src/app/urls.py:81 |
| Recomendações, Em alta | none | Not identified |

### Requirement: Top bar

The top bar SHALL show the page title, a search button, the media selector and the profile menu.

#### Scenario: Only enabled media

- **WHEN** the user has disabled a media type in Yamtrack's preferences
- **THEN** the media selector does not list it

#### Scenario: Choosing a media type

- **WHEN** the user picks "Filmes"
- **THEN** Início shows only films, the shelf's own media menu disappears, and the choice survives navigation and a reload

#### Scenario: Profile menu

- **WHEN** the user opens the profile menu
- **THEN** it offers Preferências, Notificações, Integrações and Importar e exportar, which open Yamtrack's settings pages, a language choice, and Sair

"Meu perfil" from the mock is left out until a profile screen exists. "Músicas" is left out until music exists. `[Assumption]`

### Requirement: Poster and card

A card SHALL show the cover, title, media icon, a short detail line and the user's score when there is one.

#### Scenario: Cover missing or failing to load

- **WHEN** a title has no cover, or the image does not load
- **THEN** a drawn cover with the title and media icon takes its place, at the same size

#### Scenario: Opening a title

- **WHEN** the user clicks a cover
- **THEN** Yamtrack's page for that title opens (until slice 3)

#### Scenario: Cover size

- **WHEN** a shelf loads covers from TMDB or IGDB
- **THEN** it requests a reduced size, never the stored one

Stored addresses are TMDB `w500` and IGDB `t_original`, the full-size file. Loading dozens of those on one shelf would be slow, mostly on a phone.

### Requirement: Shelf on phones

Below 768 px the shelf SHALL show covers in a row that slides with the finger, without books or arrows.

#### Scenario: Phone shelf

- **WHEN** the window is narrower than 768 px
- **THEN** the covers slide sideways and the page itself does not
- **AND** the media menu is a line of buttons above the covers

### Requirement: Shelf

The shelf SHALL show as many covers as fit and turn only the remaining titles of the page into books.

#### Scenario: Everything fits

- **WHEN** all titles fit as covers of at least 150 px
- **THEN** there are no books and no paging arrows

#### Scenario: Not everything fits

- **WHEN** the titles do not all fit
- **THEN** the shelf shows covers first, one display slot, and the following titles as books, in one single row

#### Scenario: Opening a book

- **WHEN** the pointer rests on a book for about 220 ms, or the user clicks it or focuses it with the keyboard
- **THEN** its cover appears in the display slot and no other element moves
- **AND** passing the pointer across books without stopping changes nothing

#### Scenario: Turning pages

- **WHEN** the user presses the next arrow
- **THEN** the titles that were books become covers, and the page indicator is updated ("2/5")

#### Scenario: Switching media on the shelf

- **WHEN** "Todas as mídias" is selected at the top and the user picks "Jogos" on the shelf's vertical menu
- **THEN** only that shelf changes, it returns to its first page, covers keep the size they had, and the content below does not move

#### Scenario: Long titles

- **WHEN** a title is longer than the book or the card
- **THEN** it is cut with an ellipsis, and the full title is in the accessible name

#### Scenario: Resizing

- **WHEN** the window width changes
- **THEN** the number of covers is recalculated and the first visible title stays visible

#### Scenario: Phone

- **WHEN** the window is narrower than 768 px
- **THEN** the shelf is a row of covers that slides with the finger, without books or arrows
- **AND** the shelf's media menu is a line of buttons above it

### Requirement: Cover colours

The system SHALL compute the colours of each title from its cover, in the background, and never while answering a request.

#### Scenario: New title

- **WHEN** a title is added to Yamtrack, or its cover changes
- **THEN** its colours are computed shortly after, without delaying the action that added it

#### Scenario: Cover unavailable

- **WHEN** the cover cannot be downloaded or read
- **THEN** the title keeps the media colour and a later run tries again

#### Scenario: Readable text

- **WHEN** colours are computed
- **THEN** the text on the book has a contrast of at least 4.5:1 with its background

### Requirement: Provisional shelf on Início

Início SHALL show one shelf, "Sua biblioteca", with titles from the logged-in user's library, marked as provisional in the code and removed in slice 4.

#### Scenario: Order within one media type

- **WHEN** the shelf shows a single media type
- **THEN** titles in progress come first, then the most recently finished, then the most recently added

#### Scenario: Order in "Todas"

- **WHEN** the shelf shows all media
- **THEN** media types take turns, so one large import does not fill the whole shelf

Taking turns is needed because imported titles share almost the same creation date, and most imported games have no finish date.

#### Scenario: Another user's data

- **WHEN** two users have libraries on the same instance
- **THEN** each one sees only their own titles

### Requirement: Loading, empty and error states

#### Scenario: Loading

- **WHEN** data takes longer than 200 ms
- **THEN** placeholders with the final size appear, so nothing jumps when data arrives

#### Scenario: Empty library

- **WHEN** the user has no titles
- **THEN** the shelf says so and links to where titles are added

#### Scenario: Server unavailable

- **WHEN** a request fails for a reason other than an expired session
- **THEN** the shelf explains the failure and offers "Tentar de novo", and the menu keeps working

### Requirement: Languages

All texts SHALL come from translation files in pt-BR and English.

#### Scenario: Language choice

- **WHEN** the browser is not in Portuguese and no choice was saved
- **THEN** the interface appears in English
- **AND** a choice made in the profile menu is remembered

### Non-functional requirements

- **Accessibility:** every action works by keyboard with visible focus; text contrast is at least 4.5:1; touch targets are at least 44 px on phones (books are the exception, at least 36 px wide `[Confirm]`). Media type is never shown by colour alone.
- **Reduced motion:** with that system preference on, there are no transitions.
- **Speed:** the shelf endpoint answers within 300 ms on the development machine with the copied library, and its number of queries does not grow with the number of titles. `[Confirm]`
- **No external requests except covers:** the font is served by the app, not by Google.
- **Browsers:** current Firefox, Chrome and Safari, from 360 px wide.

## Affected modules

No Yamtrack file changes.

| Module / file | Change | Evidence | Notes |
|---|---|---|---|
| `frontend/src/router.tsx` | extend | :4-11 | Layout route, protection, section routes |
| `frontend/src/routes/home.tsx` and its test | replace | :6-96 | `useMe` and the login form move out; the tests are rewritten |
| `frontend/src/index.css` | extend | :1 | Colour, font and motion tokens (Tailwind v4 `@theme`) |
| `frontend/src/main.tsx` | extend | :8-10 | Expired-session handling, translations |
| `frontend/src/api/auth.ts`, `csrf.ts`, `client.ts` | reuse | auth.ts:9-29 | Login and logout already work |
| `frontend/src/app/`, `components/`, `i18n/` | new | | Shell, pieces, texts |
| `frontend/package.json` | extend | :14-20 | Dependencies listed below |
| `src/shelfaware/api/{views,serializers,urls}.py` | extend | views.py:14-21, urls.py:5-8 | Same pattern as `MeView`, including `login_not_required` |
| `src/shelfaware/library.py` | new | | Query and ordering, separate from the API layer |
| Yamtrack `BasicMedia.objects.get_media_list` | call | src/app/models.py:226-257 | Already removes repeated entries and loads related data |
| Yamtrack `User.get_enabled_media_types` | call | src/users/models.py:629-641 | For `/me/` |
| Yamtrack `media_url` | call | src/app/templatetags/app_tags.py:285 | Link to Yamtrack's title page |
| `src/shelfaware/tests/` | extend | tests/test_api.py | |
| `docs/shelfaware/direcionamento.md` | docs | "Ordem de execução" | The slice order replaces "Estatísticas first" |

## Design

### Approach

One layout route checks the session once and renders the shell; sections are its children. Data goes through TanStack Query and the typed client, as `useMe` already does. The shelf is a single component that receives a list of titles and knows nothing about where they come from, so slices 2 to 6 reuse it and a change of mind costs one file.

**How the shelf decides.** The rule lives in a pure function (width, number of titles, page) → (covers, books, pages), tested without a browser. It starts from the mock's numbers: 150 px minimum cover, 52 px book, 72 px reserved for the arrows. With `usable` as the width left after the arrows, `covers = max(2, floor((usable − 150) / 202))`, plus the display slot and up to that many books. The mock forces at least 4 covers, which breaks into a second row on narrow windows; here the row never wraps. Where even 2 covers would be narrower than 120 px (desktop layout between 768 px and about 900 px, with the media menu), the shelf shows 1 cover, the display slot and 1 book. The cover width depends only on the shelf width, never on the number of titles, so switching media keeps it; for the same reason "everything fits" means fitting at that width.

**Colour tokens** (from the mock):

| Use | Value | Use | Value |
|---|---|---|---|
| Background | `#1C1E24` | Text | `#EEEFF1` |
| Sidebar | `#17191E` | Secondary text | `#C3C7D0` |
| Panel | `#25282F` | Quiet text | `#A9AEBA` |
| Control | `#30343D` | Dividers | `#3B404B` |
| Selected in menu | `#454A56` | Shelf back | `#141519` |
| Shelf sides | `#3B2E25` | Shelf plank | `#6A503D`, edge `#93755A` |

**The shelf as furniture** (changed on 2026-12-22 after the owner's first use: a 6 px line read as a page divider): a recessed back, two sides and a dark wooden plank with thickness and shadow, drawn by the shelf from end to end. The media colour is a tag on the front of the plank. The shelf board colour of the mock (`#3B404B`) is no longer used.

**Media colours:** film `#6891FD`, series `#BD551B`, anime `#B34EAE`, game `#24A880`. They replace the mock's set, whose orange and yellow are too close for colour-blind readers. Other media types use neutral grey plus their icon, since nine colours cannot all be told apart. `[Assumption]`

**Font:** Archivo, variable in weight and width, bundled with the app (`@fontsource-variable/archivo`). `[Confirm]` that the package includes the width axis; otherwise the font file is added by hand with its licence.

### Decisions

| Decision | Options considered | Chosen | Why | Status |
|---|---|---|---|---|
| Delivery | All screens at once / one slice at a time | One slice at a time | Doubts are settled by use | [Decision] |
| Content of slice 1 | Shell only / shell plus provisional shelf | Shell plus provisional shelf | The shelf is the biggest doubt | [Decision] |
| Test data | Tiny dev database / copy of the instance | Copy of the instance | Real titles, long names, missing dates. Done on 2026-12-22 | [Decision] |
| Covers before books | Mostly books / mostly covers | Mostly covers, as many as fit | Asked for on the mock | [Decision] |
| Shelf data source | Throwaway endpoint / first version of the library endpoint / Yamtrack's HTML | First version of `library/` | Slice 2 adds search and filters to it instead of replacing it | [Assumption] |
| Menus and dialogs | Hand-made / shadcn on Radix | shadcn on Radix, only the pieces used | Already in the approved stack; solves keyboard and focus | [Assumption] |
| Remembering sidebar, media and language | Server / browser storage | Browser storage | No new table; device-specific choices | [Assumption] |
| Colour of the books | From the cover, now / one colour per media type for now | From the cover, now | The look of the shelf depends on it | [Decision] |
| Shelf on phones | Sliding covers without books / featured title with books below | Sliding covers, media menu as a line of buttons above | No pointer and little width | [Decision] |
| Books on wide screens | Only what does not fit / always a few | Only what does not fit | Covers matter more than books | [Decision] |

### Data, configuration and interfaces

**`GET /api/shelfaware/v1/me/`** gains `media_types`: the enabled types in Yamtrack's order, without `season`. Existing fields stay.

**`GET /api/shelfaware/v1/library/`** (new, read only)

- `media`: one media type, or absent for all enabled ones. `limit`: 1 to 60, default 40. Invalid values answer 400.
- Each title:

```json
{
  "id": 12, "media_type": "movie", "title": "…", "image": "https://… or null",
  "status": "Completed", "score": 8.5, "progress": 1,
  "yamtrack_url": "/details/tmdb/movie/603/the-matrix",
  "colors": null
}
```

- `image` is null when Yamtrack stores its "no image" address [Evidence: src/config/settings.py:355].
- The response also has `media_types`: the enabled types that have at least one title. The shelf menu lists only those.
- `colors` is `{background, accent, text}` or null. It is null until the background task has read the cover; the front then falls back to the media colour.
- Seasons are not listed separately; the series represents them.

**Development links:** the Vite server does not forward Yamtrack's pages [Evidence: frontend/vite.config.ts:9], so links to them use a configurable base address: empty in production, the Django address in development.

**Computing the colours** (`src/shelfaware/covers.py`): a Celery Beat task runs every 5 minutes, for at most 60 seconds, over titles with no colours, a changed cover, or a failure older than one day. Signals are not used because Yamtrack changes covers and imports titles in bulk, which fires none. `manage.py compute_cover_colors` fills a whole library at once (1153 covers took 8.5 minutes on 2026-12-22). A manual title takes its cover address from the user, so the server refuses addresses that resolve inside a private network, on every redirect too.

**New front dependencies:** Radix primitives through shadcn, `lucide-react` (icons), `i18next` and `react-i18next`, `@fontsource-variable/archivo`. Motion and Recharts wait until a slice needs them.

**Database:** one new table of our own, `ItemLook`, linked one-to-one to Yamtrack's `Item`: the cover address it was computed from, the three colours and the date. Yamtrack's tables do not change.

### Errors and edge cases

| Case | Behaviour |
|---|---|
| Session ends between two calls | One redirect to login, not one per failed call |
| Cover host offline | Drawn cover; the shelf keeps working |
| Saved media type was disabled later | Falls back to "Todas" |
| Square covers (board games) | Shown whole on a neutral background, not cropped |
| Title in a non-Latin script | The book keeps vertical text without overflowing `[Confirm]` |
| Only one enabled media type | No media menu on the shelf |

## Security and privacy

- The endpoint filters by the logged-in user and accepts no user parameter.
- The login screen appears at the requested address; no return address is read from the URL.
- Covers come from TMDB, IGDB, MyAnimeList and BoardGameGeek, as in Yamtrack today; the front does not send the page address to them (`referrerPolicy="no-referrer"`). `[Confirm]` that no host refuses this.
- The development database is now a copy of real data: git-ignored and readable only by its owner. No screenshots of it go into the public repository.

## Rollout and compatibility

- `/app/` is replaced; Yamtrack's screens and `/` stay as they are.
- One migration, which only adds a table of our own.
- Rolling back means going back to the previous image; nothing in Yamtrack's data changes.

## Acceptance criteria

- [x] Login, wrong password, expired session, logout and return address behave as described.
- [x] Every section opens on desktop and phone, and unfinished ones link to Yamtrack when there is an equivalent.
- [x] At 1024, 1440 and 1920 px the shelf stays in a single row, with at least as many covers at each larger width.
- [x] Switching media on the shelf changes the page height by 0 px.
- [x] The shelf is fully usable by keyboard, and with reduced motion on.
- [x] No IGDB `t_original` address is requested by the shelf.
- [x] Two users see different libraries (automated test).
- [x] No request leaves the app except for covers.
- [x] Front and `src/shelfaware` tests, type check and build pass; the Docker image builds and serves `/app/`.
- [ ] The owner has used the shelf on desktop and phone and recorded what to change.

## Tasks

1. Copy the mock into `docs/shelfaware/mock/` without its stray texts, and update the order in `direcionamento.md`. The runtime that draws the mock is not ours to redistribute, so screenshots go along with the sources. **Verify:** the screenshots show every screen; docs links work.
2. API: `media_types` in `/me/`, `library/` endpoint, regenerated client types. **Verify:** tests for ordering, limits, repeated entries, two users, no session, and a fixed number of queries.
3. Tokens, bundled font, icons, translations. **Verify:** no request to Google; both languages have the same keys (test).
4. Session handling: protected layout, login screen, expired session, logout. **Verify:** tests for each login scenario, then by hand with a real account.
5. Shell: sidebar, top bar, bottom bar, placeholder screens. **Verify:** component tests and screenshots at 390, 1024 and 1440 px.
6. Poster, card and states. **Verify:** tests for missing and failing covers; reduced sizes in the network log.
7. Shelf: the pure function first, then the component. **Verify:** unit tests at several widths, then a browser test for one row, 0 px shift, keyboard and pages.
8. Cover colours: own table, background task, command to fill existing titles. **Verify:** test with local images; the whole copied library filled without errors.
9. Provisional shelf on Início. **Verify:** real library, all media types, phone and desktop.
10. Final pass: full test suite, image build, accessibility check, update `organizacao-do-codigo.md`. **Verify:** the acceptance criteria above.

Tasks 2 and 3 are independent. Task 7 depends on 6, and 9 on 2 and 7. Each task is one commit.

## Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| The shelf looks good in the mock and tiring in use | Medium | Medium | Isolated component, used with real data before slice 2 |
| Real covers look busier than the mock's drawings | High | Medium | Neutral interface around them; judged in task 9 |
| The mock keeps changing during implementation | Medium | Medium | Copy frozen in task 1; later changes become notes for the next slice |
| A new Yamtrack version changes the functions we call | Low | Medium | All calls in `library.py`, covered by tests |
| Slice grows | Medium | Medium | Non-goals above; card actions wait for slice 2 |

## Open questions

None. The three questions about the shelf were answered on 2026-12-22 (see Decisions).

## References

- Mock, version of 2026-12-22 (screens Início, Início personalizando, Biblioteca, Celular; pieces Sidebar, Topbar, Card, Poster, Estados)
- [direcionamento.md](../direcionamento.md), [organizacao-do-codigo.md](../organizacao-do-codigo.md), [visao.md](../visao.md)
- `src/shelfaware/api/`, `src/shelfaware/tests/test_api.py`, `frontend/src/`
- `src/app/models.py`, `src/app/urls.py`, `src/users/models.py`, `src/config/settings.py`
