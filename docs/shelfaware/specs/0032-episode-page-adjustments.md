# Spec 0032: Episode page after the first use

- **Status:** Built. In `main` and on the instance, validated by the owner on 2026-12-28
- **Date:** 2026-12-28
- **Owner:** Project owner
- **Related:** [spec 0030](0030-episode-page.md) (the page), [spec 0016](0016-videos-and-pictures.md) (gallery), [spec 0017](0017-studios-and-anime-cast.md) (cast of an anime)

Labels: `[Decision]` confirmed by the owner · `[Assumption]` inferred, not confirmed.

## What was wrong
The public score of an episode did not say its scale, and TMDB's was misleading: with 50 to 70 votes, episodes of one series sat near 4 or 5 of 10 while IMDb, with over ten thousand, gave them about 8. "Anterior" and "Próximo" did not show the season. The cast showed only guests, with pictures of the voices. The gallery of an anime had covers only.

## Requirements

- **Score:** the public score of an episode SHALL be IMDb's, shown "de 10", with its votes, a link and the credit IMDb asks for. Without one there, none shows: TMDB's is not used [Decision].
- **Season:** the page SHALL show the episodes of the season side by side, this one larger, each with number, picture, whether it was seen and the person's score; arrows beside the title go to the previous and next; a series links to the seasons around it [Decision]. An anime of more than 100 episodes shows the block of 100, as its list does [Assumption].
- **Cast:** regular cast and guests; in an anime, with the picture of the character when one is surely theirs, and the voice's name under it [Decision].
- **Gallery:** the title of an anime SHALL show the pictures of the episodes seen, each leading to its page, with the covers after [Decision].
- **Spoilers:** the picture of an episode not seen SHALL be blurred wherever it shows (list, season row, page) until asked for, and the pictures and videos of its page wait behind a button; names and synopses stay [Decision]. This holds outside the library too, where nothing is seen [Assumption].

## Design

| Topic | Choice |
|---|---|
| IMDb | The file of scores it publishes daily, downloaded whole (about 9 MB) by a task and kept as a database of its own beside the main one. Nothing of what is looked at is sent out. Personal and non-commercial use only |
| IMDb id of an episode | `external_ids` of the episode on TMDB, asked with the rest |
| Character pictures | Matched against TheTVDB and MyAnimeList: by the words of the character's name, or by a voice that has only one character there |

## What was measured
IMDb had a score for 41 of the 43 episodes of a sample. A picture of the character was found for 93% of the regular cast and 58% of the guests; the rest are mostly unnamed parts.
