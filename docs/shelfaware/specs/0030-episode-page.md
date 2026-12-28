# Spec 0030: The page of an episode, with score and note

- **Status:** Approved by the owner on 2026-12-28. Built (parts A, B and C). In `main` and on the instance, validated by the owner on 2026-12-28
- **Date:** 2026-12-28
- **Owner:** Project owner
- **Related:** [spec 0003](0003-details.md) (title page), [spec 0020](0020-anime-seasons-one-card.md) (score of an anime), [spec 0021](0021-anime-episodes.md) (episodes of an anime; this brings in what it left out), [spec 0024](0024-music.md) (the page of a song, the pattern)

Labels: `[Evidence: path]` fact from the code · `[Decision]` confirmed by the owner · `[Assumption]` inferred, not confirmed · `[Confirm]` needs a measurement.

## Summary

Each episode of a series or anime gets a page of its own, with score, note and favourite, as a song has beside its album. A season without a score of the person's takes the average of its episodes. Later the page also tells who made the episode and what the public thinks of it.

## Scope

| In scope | Out of scope |
|---|---|
| Episodes of TMDB series and MyAnimeList anime, and specials [Decision] | Manual titles and other sources [Assumption] |
| One score, note and favourite per episode [Decision] | A score for each time it was watched [Decision] |
| Average of the season, when it has no score [Decision] | Writing averages into Yamtrack's tables |
| Director, writers, animators, guests and public score, from TMDB [Decision] | "Filler" and recap marks: no source found |

## Requirements

### Requirement: The page

The name of an episode in the list of its title SHALL lead to its page [Decision], which has:

- the way back to the title, with its cover and name, and the season;
- picture, number, name, date, length and synopsis;
- the times it was watched, with mark, watch again, edit and delete, as on the row;
- score, note and favourite;
- the previous and the next episode.

It opens for titles outside the library too, without the parts that record. An episode not seen shows everything, as in the list [Decision, spec 0021]. The visible link to TheTVDB stays wherever its data shows.

#### Scenario: From one to the next
- **WHEN** the user is on the last episode of a season of a series
- **THEN** "Próximo" leads to the first of the next season, when there is one; for an anime, whose seasons are entries of their own, there is no next

#### Scenario: The source does not answer
- **WHEN** TheTVDB or TMDB is down
- **THEN** the page shows the number, the date, and what the person recorded

### Requirement: Score, note and favourite

The person SHALL give an episode a score (0 to 10, one decimal, as every score here), a note and a favourite mark, each saved at once, with "Desfazer" [Decision].

- One for each episode, however many times it was watched [Decision].
- It takes a title in the library and an episode already out. It does not mark the episode as watched [Assumption].
- The row of the list shows the score and the favourite.
- Unmarking the episode keeps them. Taking the title out of the library erases them, as it does with its own score and notes [Assumption].

### Requirement: The score of a season

A season SHALL show [Decision]:

1. the score the person gave it, when there is one;
2. otherwise, the average of the scores of its episodes;
3. otherwise, none.

The average is of the episodes with a score, to one decimal; specials stay out [Assumption]. It says what it is, as "8,4, média de 9 episódios", and does not look like a score that was given. Giving the season a score replaces it; removing that score brings the average back.

#### Scenario: Not rated
- **WHEN** a season has no score and three episodes have 8, 9 and 10
- **THEN** it shows 9,0, average of 3 episodes

#### Scenario: Rated by the person
- **WHEN** the person gives that season 7
- **THEN** it shows 7,0, and the 9,0 only beside it, as information

#### Scenario: Seasons mixed
- **WHEN** season 1 of an anime has the person's 8 and season 2 only an average of 9
- **THEN** the card of the anime shows 8,5

### Requirement: Where it counts

- **Anime:** each season is an entry of its own. The score of the card is already the average of its seasons [Evidence: src/shelfaware/anime_cards.py, `score_of`], and now takes the average of the episodes where a season has no score.
- **Series:** Yamtrack stores a score per season, but this app does not show it. The episodes tab gets the score of the season, to see and to give. A series with no score of its own shows the average of its seasons, by the same rule [Assumption].
- The calculated score counts in the card, sorting, the filter of minimum score, automatic lists, "Seu mês", Calendário and Dashboard [Assumption].
- "Sem nota" goes on listing what the person did not rate, with an average or not [Assumption].
- Descobrir goes on using only scores the person gave to the title: one good episode says little of a taste [Assumption].
- Yamtrack's own screens and its exports do not show it.

### Requirement: Who made it

In a second delivery, the page SHALL show, from TMDB [Decision]: public score with the number of votes, director, writers, storyboard and animation directors, guest cast, and other pictures; videos when there are any.

Each block shows only when there is something in it. Without an answer from TMDB, the rest of the page is the same.

#### What was measured
Of 61 episodes drawn from 33 anime, TMDB had 59, found by the TheTVDB id already kept; 58 had the same date. 51 had 10 votes or more, 49 a director, 44 guests. Few votes make the public score unsteady, so the number of votes always shows.

## Design

| Topic | Choice | Rejected |
|---|---|---|
| Where it is kept | A table of the fork, `EpisodeNote`: `user`, `item` (the series or the anime entry), `season` (series only), `number` or `special` (TheTVDB id), `score`, `note`, `favorite`, `changed_at`. One per person and episode | Columns in Yamtrack's `Episode`: it is one row per viewing, and Yamtrack's tables are not changed. `AnimeViewing`: also one per viewing |
| The average | Worked out when read, by one function that the library, Início, Calendário, Dashboard and title page call, with one query for all titles | Stored: it would go stale, and could be taken for the person's |
| Address | `/titulo/{media}/{source}/{id}/episodio/{code}`: `s2e14` for a series, `14` for an anime, `especial-{id}` for a special | An id of the database: an episode never watched has none |
| Reading | One route for the page, `GET titles/{media}/{source}/{id}/episodes/{code}/`, over the lists that `details.season` and `anime_episodes.episodes` already give; `PATCH` for score, note and favourite | Putting it all in the list: notes and credits would weigh on it |
| TMDB episode of an anime | `find/{TheTVDB id}`, then the episode; kept for a day, waited for as other sources (`patience.py`) | Matching by number: seasons differ between the two |
| Screen | `ScoreField`, `EpisodeRow` parts and the layout of the song page | New components for the same things |

## Tasks

**Part A: page, score and note**
1. Table and routes. **Verify:** tests for series, anime and special; no person reads or changes what is another's.
2. The page, and the row that leads to it. **Verify:** front tests; browser at 360 and 1440 px; keyboard.

**Part B: the score of a season**
3. The function, and every place that reads a score. **Verify:** a test per scenario; on a copy of the library, with no episode rated, every score is the same as before; the number of queries does not grow with the titles.
4. The score of a season of a series, on the episodes tab. **Verify:** Yamtrack's own screen shows the score given here.

**Part C: who made it**
5. TMDB data. **Verify:** tests with everything, with nothing and with TMDB down; the time the page takes to open.

Each part can go to the instance alone, in this order.

## Risks

| Risk | Mitigation |
|---|---|
| One episode with 10 makes a season 10 | The number of episodes always shows beside the average |
| A place that reads scores is forgotten, and two screens disagree | One function, and a test that compares the screens |
| The map of an anime changes and its numbers move | Notes are by the number of MyAnimeList, which does not move; specials, by their id |

## As built

### Part A (2026-12-28)

- The page is at the address above; the name of an episode in the list leads to it, and the row shows the score and the favourite.
- "Anterior" and "Próximo" replace the address instead of adding to the history, so "Voltar" leaves the episodes. Specials lead only to specials.
- While TMDB does not answer, a series episode shows its number and the viewings; marking is off, and "Anterior" and "Próximo" are not there.
- Checked with tests and, with made-up data, in a browser at 360 and 1440 px and by keyboard. The migration was rehearsed on a copy of the database.

### Part B (2026-12-28)

- A card shows an average with an outline star, in the soft colour; a given score keeps the filled one. Calendário, Dashboard and "Seu mês" count the average without marking it.
- A season of a series takes a score only once something of it was watched: scoring one never touched would take making up a status for it in Yamtrack [Assumption].
- A card of an anime that mixes both counts both: "Sem nota" still goes by the scores given.
- On a copy of the library, with no episode rated, all 1378 titles had the same score as before, and the filters of minimum score and "Sem nota" the same counts. Two series with scored seasons and no score of their own now show their average, and so changed place in the order by score.

### Part C (2026-12-28)

- TMDB is asked apart, at `.../episodes/{code}/credits/`, so the page never waits for it; kept for a day. When it does not answer, the page shows without these blocks and says nothing.
- Guests show the person first, also in an anime: the picture is theirs.
- The picture the page already shows is left out of the other pictures.
- On the instance, with real data: the page in 1.0 s or less, TMDB in about 0.5 s more.

## References

[organizacao-do-codigo.md](../organizacao-do-codigo.md) (own tables, own addresses), the specs above and the code cited.
