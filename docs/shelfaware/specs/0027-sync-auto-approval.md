# Spec 0027: A clean Crunchyroll sync records by itself

- **Status:** Approved by the owner on 2026-12-28 and built the same day. In `main` and on the instance, validated by the owner on 2026-12-28
- **Date:** 2026-12-28
- **Related:** [spec 0005](0005-streaming-intake.md) (recording), [spec 0022](0022-extension-crunchyroll.md), [spec 0025](0025-sync-screen-redesign.md)

## Problem

Every sync waited in the preview, since a service may tell a date wrong (decision of 2026-12-27). The second Crunchyroll sync had nothing in doubt and still waited.

## Rules

This changes the rule of 2026-12-27 for Crunchyroll only. Netflix, files and Letterboxd are as before.

1. A sync of the extension that is not the first of its service is recorded by itself. Titles and episodes in doubt stay waiting.
2. It waits in the preview when:
   - a finished episode (80% or more, to be recorded or in doubt) is less than 5 minutes from another one of the service. Real data: 64 such episodes on 2026-10-09 were dates of marking, and no other episode to be recorded was that close; (Since 2026-12-28 the limit is half the length of the episode: [spec 0028](0028-sync-on-demand.md).)
   - an episode would be recorded in a series that the library also has as anime.
3. Once it waits, it goes on waiting: answering a doubt records nothing by itself.
4. The history says "Aprovada sozinha" and keeps "Desfazer".
5. The first sync, and an import brought back, always wait.

## The menu

"Sincronização" shows how many imports wait to be checked plus how many titles of other imports are in doubt. On the phone, also on "Mais".

## Fewer doubts

- Two episodes shown as one, `A \ B`, are recorded as two, each found by its name.
- An episode left halfway and not found asks nothing.
- A name that is only a number ("Episódio 12") is not looked for among the names, where a special may have it.

## Anime stays anime

- When the numbering of TMDB has no MyAnimeList episode, the mapping goes through AniList. AniDB is not used: for Re:ZERO it counts one apart.
- A series in the library holds what comes later only if it has episodes of a regular season, or the library has none of its anime.

## Where a sync stops

Kept by account, service and profile, not by connected browser. A browser connected again reads from there. "Apagar dados recebidos" forgets it, so the next sync reads everything, and waits in the preview as a first one.
