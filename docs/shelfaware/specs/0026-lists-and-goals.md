# Spec 0026: Lists and goals

- **Status:** Approved by the owner on 2026-12-27 ("pode implementar tudo"), after the mockup
- **Date:** 2026-12-27
- **Owner:** Project owner
- **Mockup:** https://claude.ai/artifact/DBCcUccq4RnX7XJ5pgNreB (private)
- **Related:** [spec 0004](0004-home.md) (Início), [spec 0010](0010-calendar-dashboard.md) (Calendário), [spec 0012](0012-usability.md) (ask the date), [spec 0014](0014-queue-backlog-owned.md) (statuses)

Labels: `[Decision]` confirmed by the owner · `[Assumption]` inferred, not confirmed.

## Summary

"Listas" becomes a screen of the app. Beside what Yamtrack's lists already do (name, description, collaborators, titles), a list can have a deadline (a goal), fill itself from a filter, be split in sections, be ordered by hand and be a favourite. Albums and songs stay out [Decision].

## Where it is kept

Yamtrack's `lists` app is not changed. The name, description, owner, collaborators and titles of a list stay in `CustomList` and `CustomListItem`, so Yamtrack's screens show the same lists. Ours, in `shelfaware`:

| Table | Keeps |
|---|---|
| `ListDetails` | Goal dates and rule, filters of an automatic list, which covers are shown |
| `ListSection`, `ListPlace` | Sections and the order of the titles |
| `ListFavorite` | Who marked the list as a favourite |
| `ListCounted` | Titles a person counted by hand for a goal |

An automatic list keeps no titles of its own: Yamtrack's screens show it empty [Assumption].

## Requirements

### Lists
- Create, edit, duplicate and delete (with confirmation) [Decision]. Only the owner deletes and changes who else may edit.
- Search, sort (last added, name, size), filters "Todas, Metas, Automáticas, Compartilhadas, Encerradas". The media chosen at the top keeps the lists that have it.
- Favourites are of each person and come first [Decision].
- Titles are added from the library or the catalogue; one added from the catalogue does not enter the library.

### Goals
- A goal is a list with a start and an end date, made of chosen titles [Decision]. An automatic list is not one; its titles can be copied into a goal.
- **Progress is of each person** who sees the list [Decision].
- What counts is chosen per goal [Decision]:
  - "Só o que eu terminar a partir do começo": finished between the two dates.
  - "Também o que eu já tinha terminado": anything completed by the end date, or completed with no date.
- A title completed before the start can be counted by hand ("Contar"). "Feito" asks the date and records it, as everywhere else.
- **A series counts when it is completed; the episodes already watched come off the time left** [Decision].
- Shown: done of total, time left, pace needed, forecast at the present pace, and "Adiantada", "No ritmo" (within 5 points of the elapsed time) or "Atrasada" [Assumption].
- After the end date, or with everything done, the goal is closed: it keeps its result and offers to extend it or to repeat it with what was left [Decision].

### Automatic lists
- Filters: media, status, minimum score, maximum duration, genres, years, tags and platforms. Evaluated when read; per person.

### Inside a list
- Sections, order by hand (arrows and dragging), "Todos / Faltam / Feitos", and "Decidir por mim" among what is left, by time available [Decision].

### Elsewhere
- Início: a section "Metas" with the open goals.
- Calendário: the day a goal ends.
- Title page: create a list with the title.

## Out of scope
Music, notes per item, bulk actions, goals by number ("12 films, any") or by hours.
