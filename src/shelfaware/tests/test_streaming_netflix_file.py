"""Reading the two files of Netflix. Every row here is invented."""

from datetime import UTC, date, datetime

from django.test import SimpleTestCase

from shelfaware.streaming import netflix_file

QUICK = "Title,Date\n"
COMPLETE = "Profile Name,Start Time,Duration,Title,Supplemental Video Type,Country\n"


def quick(*rows):
    return (QUICK + "".join(f'"{title}","{day}"\n' for title, day in rows)).encode()


def complete(*rows):
    lines = [
        f'{profile},{start},{duration},"{title}",{kind},BR'
        for profile, start, duration, title, kind in rows
    ]
    return (COMPLETE + "\n".join(lines)).encode()


class NameTests(SimpleTestCase):
    def read(self, *titles):
        rows = [(title, "25/03/2025") for title in titles]
        return netflix_file.read(quick(*rows)).entries

    def one(self, title):
        entry = self.read(title)[0]
        entry.pop("watched_at")
        return entry

    def test_a_series_with_a_season(self):
        self.assertEqual(
            self.one("Escuro: Temporada 2: Começos e fins"),
            {
                "kind": "episode",
                "title": "Escuro",
                "season_name": "Temporada 2",
                "episode_name": "Começos e fins",
            },
        )

    def test_the_season_label_divides_a_name_with_colons(self):
        found = self.one("Guerra: A Saga: Season 1: Ambush: Part Two")

        self.assertEqual(
            (found["title"], found["season_name"], found["episode_name"]),
            ("Guerra: A Saga", "Season 1", "Ambush: Part Two"),
        )

    def test_a_limited_series(self):
        found = self.one("Série Curta: Minissérie: Episódio 3")

        self.assertEqual(
            (found["kind"], found["season_name"], found["episode_name"]),
            ("episode", "Minissérie", "Episódio 3"),
        )

    def test_no_season_is_left_for_tmdb_to_decide(self):
        self.assertEqual(
            self.one("Espelho: Caminhos"),
            {"kind": "unknown", "title": "Espelho: Caminhos"},
        )

    def test_a_part_at_the_end_is_not_a_season(self):
        self.assertEqual(self.one("Deserto: Parte 2")["kind"], "unknown")

    def test_a_single_name_is_a_movie(self):
        self.assertEqual(self.one("Parasita"), {"kind": "movie", "title": "Parasita"})

    def test_a_series_seen_with_a_season_elsewhere(self):
        entries = self.read("Escuro: Temporada 1: Um", "Escuro: Especial")

        self.assertEqual(
            (entries[1]["kind"], entries[1]["title"], entries[1]["episode_name"]),
            ("episode", "Escuro", "Especial"),
        )

    def test_a_season_that_has_a_name_instead_of_a_number(self):
        entries = self.read("Horror: Convento: Um", "Horror: Convento: Dois")

        self.assertEqual(
            (entries[0]["title"], entries[0]["season_name"]),
            ("Horror", "Convento"),
        )

    def test_the_language_comes_from_the_labels(self):
        portuguese = netflix_file.read(quick(("A: Temporada 1: B", "25/03/2025")))
        english = netflix_file.read(quick(("A: Season 1: B", "25/03/2025")))
        neither = netflix_file.read(quick(("Filme", "25/03/2025")))

        self.assertEqual(
            (portuguese.language, english.language, neither.language),
            ("pt-BR", "en-US", ""),
        )


class DateTests(SimpleTestCase):
    def days(self, *written, **options):
        rows = [(f"Filme {index}", day) for index, day in enumerate(written)]
        reading = netflix_file.read(quick(*rows), **options)
        return [entry["watched_at"] for entry in reading.entries]

    def test_the_day_first_when_the_file_shows_it(self):
        self.assertEqual(
            self.days("03/04/25", "25/04/25"),
            [date(2025, 4, 3), date(2025, 4, 25)],
        )

    def test_the_month_first_when_the_file_shows_it(self):
        self.assertEqual(
            self.days("3/4/2025", "4/25/2025"),
            [date(2025, 3, 4), date(2025, 4, 25)],
        )

    def test_iso_dates_need_no_order(self):
        self.assertEqual(self.days("2025-04-03"), [date(2025, 4, 3)])

    def test_asks_when_both_are_possible(self):
        with self.assertRaises(netflix_file.ChoiceNeededError) as asked:
            self.days("03/04/25")

        self.assertEqual(asked.exception.what, "date_order")
        self.assertEqual(
            asked.exception.options[0],
            {
                "value": "dmy",
                "examples": [{"written": "03/04/25", "date": "2025-04-03"}],
            },
        )

    def test_the_answer_is_used(self):
        self.assertEqual(
            self.days("03/04/25", date_order="mdy"),
            [date(2025, 3, 4)],
        )


class FileTests(SimpleTestCase):
    def refused(self, data):
        with self.assertRaises(netflix_file.BadFileError) as error:
            netflix_file.read(data)
        return error.exception.reason

    def test_what_is_not_a_history_file(self):
        self.assertEqual(self.refused(b""), "empty")
        self.assertEqual(self.refused(b"Title,Date\n"), "empty")
        self.assertEqual(self.refused(b"PK\x03\x04anything"), "zip")
        self.assertEqual(self.refused(b"Name,Value\na,b\n"), "format")
        self.assertEqual(self.refused(b"\x00\x01\x02" * 40), "format")
        self.assertEqual(self.refused(b"x" * (netflix_file.MAX_BYTES + 1)), "too_large")

    def test_too_many_rows(self):
        rows = "a,25/03/2025\n" * (netflix_file.MAX_ROWS + 1)

        self.assertEqual(self.refused((QUICK + rows).encode()), "too_many_rows")

    def test_saved_again_by_a_spreadsheet(self):
        data = "Title;Date\nAção;25/03/2025\n".encode("cp1252")

        reading = netflix_file.read(data)

        self.assertEqual(reading.entries[0]["title"], "Ação")

    def test_rows_that_cannot_be_read_are_counted_and_the_rest_goes_on(self):
        data = (QUICK + "Sem data\nBom,25/03/2025\nRuim,31/02/2025\n").encode()

        reading = netflix_file.read(data)

        self.assertEqual(len(reading.entries), 1)
        self.assertEqual((reading.unreadable, reading.examples), (2, [2, 4]))


class CompleteFileTests(SimpleTestCase):
    ROWS = (
        ("Ana", "2025-03-10 21:00:00", "00:20:00", "Filme Raro", ""),
        ("Ana", "2025-03-11 22:00:00", "01:10:00", "Filme Raro", ""),
        ("Ana", "2025-03-20 22:00:00", "01:30:00", "Filme Raro", ""),
        ("Ana", "2025-03-12 10:00:00", "00:01:00", "Filme Raro", "TRAILER"),
        ("Bia", "2025-03-13 10:00:00", "00:50:00", "Segredo da Bia", ""),
    )

    def test_asks_which_profiles_are_theirs(self):
        with self.assertRaises(netflix_file.ChoiceNeededError) as asked:
            netflix_file.read(complete(*self.ROWS))

        self.assertEqual(
            (asked.exception.what, asked.exception.options),
            ("profiles", ["Ana", "Bia"]),
        )

    def test_only_theirs_without_trailers_and_pieces_joined(self):
        reading = netflix_file.read(complete(*self.ROWS), profiles=["Ana"])

        self.assertEqual(
            [
                (entry["title"], entry["watched_at"], entry["seconds_watched"])
                for entry in reading.entries
            ],
            [
                ("Filme Raro", datetime(2025, 3, 11, 22, tzinfo=UTC), 5400),
                ("Filme Raro", datetime(2025, 3, 20, 22, tzinfo=UTC), 5400),
            ],
        )

    def test_the_number_after_the_name_is_left_out(self):
        rows = (
            (
                "Ana",
                "2025-03-10 21:00:00",
                "00:45:00",
                "Escuro: Temporada 1: Um (Episódio 1)",
                "",
            ),
        )

        entry = netflix_file.read(complete(*rows)).entries[0]

        self.assertEqual(entry["episode_name"], "Um")
