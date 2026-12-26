"""Videos and pictures of a title: what is accepted, and what is dropped."""

from unittest.mock import patch

import requests
from django.core.cache import cache
from django.test import SimpleTestCase

from shelfaware import gallery, spa

REQUEST = "shelfaware.gallery.services.api_request"
MAL = "https://cdn.myanimelist.net/images/anime/1675"


def tmdb(videos=(), backdrops=()):
    """Answer as TMDB does."""
    return {
        "videos": {"results": list(videos)},
        "images": {"backdrops": [{"file_path": path} for path in backdrops]},
    }


def clip(key, *, kind="Trailer", site="YouTube", language="en", **fields):
    """Return a video of TMDB."""
    return {
        "key": key,
        "name": key,
        "type": kind,
        "site": site,
        "iso_639_1": language,
        **fields,
    }


def mal_video(url):
    """Return a video of MyAnimeList."""
    return {"title": "PV", "url": url}


class GalleryTestCase(SimpleTestCase):
    """Ask with a provider's answer, from an empty cache."""

    def setUp(self):
        """Forget what was asked before."""
        cache.clear()

    def of(self, answer, media_type="movie", media_id="5"):
        """Return the gallery built from this answer."""
        cache.clear()
        with patch(REQUEST, return_value=answer):
            return gallery.of(media_type, media_id)


class PictureTests(GalleryTestCase):
    """Only the provider's own host, in the four formats of covers."""

    def test_tmdb_pictures_become_addresses_of_ours(self):
        found = self.of(tmdb(backdrops=["/a.jpg", "/b.PNG", "/c.webp"]))

        self.assertEqual(
            found["pictures"][0],
            {
                "small": "https://image.tmdb.org/t/p/w780/a.jpg",
                "large": "https://image.tmdb.org/t/p/w1280/a.jpg",
                "upright": False,
            },
        )
        self.assertEqual(len(found["pictures"]), 3)

    def test_tmdb_drops_other_formats_and_paths(self):
        refused = [
            "/a.svg",
            "/a.avif",
            "/a.html",
            "/a",
            "/a.jpg.svg",
            "/../a.jpg",
            "/a/b.jpg",
            "a.jpg",
            "/a.jpg?x=1",
            "/a.jpg\n",
            "//evil.example/a.jpg",
            None,
            5,
        ]

        found = self.of(tmdb(backdrops=[*refused, "/ok.jpg"]))

        self.assertEqual(
            [one["large"].rsplit("/", 1)[1] for one in found["pictures"]],
            ["ok.jpg"],
        )

    def test_mal_accepts_its_host_only(self):
        refused = [
            "http://cdn.myanimelist.net/images/anime/1/2.jpg",
            "https://cdn.myanimelist.net.example.com/images/anime/1/2.jpg",
            "https://evil.example/images/anime/1/2.jpg",
            "https://user@cdn.myanimelist.net/images/anime/1/2.jpg",
            "https://cdn.myanimelist.net:8443/images/anime/1/2.jpg",
            "https://cdn.myanimelist.net/other/1/2.jpg",
            "https://cdn.myanimelist.net/images/anime/../secret.jpg",
            "https://cdn.myanimelist.net/images/anime/1/2.svg",
            "https://cdn.myanimelist.net/images/anime/1/2",
            "javascript:alert(1)",
            "//cdn.myanimelist.net/images/anime/1/2.jpg",
            None,
        ]
        pictures = [{"medium": url, "large": url} for url in refused]
        pictures.append({"medium": f"{MAL}/1.jpg", "large": f"{MAL}/1l.jpg"})

        found = self.of({"pictures": pictures}, "anime")

        self.assertEqual(
            found["pictures"],
            [{"small": f"{MAL}/1.jpg", "large": f"{MAL}/1l.jpg", "upright": True}],
        )

    def test_mal_shows_the_large_one_when_the_small_is_refused(self):
        picture = {"medium": "https://evil.example/1.jpg", "large": f"{MAL}/1l.jpg"}

        found = self.of({"pictures": [picture]}, "anime")

        self.assertEqual(found["pictures"][0]["small"], f"{MAL}/1l.jpg")

    def test_igdb_takes_only_a_plain_id(self):
        refused = ["a/../b", "a.jpg", "A1", "", "a b", None]

        kept = [gallery.igdb_picture({"image_id": one}) for one in refused]

        self.assertEqual(kept, [None] * len(refused))
        self.assertTrue(gallery.igdb_picture({"image_id": "sc_8a1"}))


class VideoTests(GalleryTestCase):
    """YouTube only, and only the id."""

    def ids(self, found):
        """Return the ids of the videos kept."""
        return [one["youtube_id"] for one in found["videos"]]

    def test_tmdb_drops_other_sites_and_ids(self):
        videos = [
            clip("abcdefghij1"),
            clip("abcdefghij2", site="Vimeo"),
            clip("short"),
            clip("abcdefghij34"),
            clip("abcdefghij?"),
            clip("abcdéfghij1"),
            clip(None),
        ]

        self.assertEqual(self.ids(self.of(tmdb(videos))), ["abcdefghij1"])

    def test_mal_takes_the_id_out_of_the_address(self):
        videos = [
            mal_video("https://youtu.be/aaaaaaaaaa1"),
            mal_video("https://www.youtube.com/watch?v=aaaaaaaaaa2&t=3"),
            mal_video("https://youtube.com/watch?v=aaaaaaaaaa3"),
            mal_video("http://youtu.be/bbbbbbbbbb1"),
            mal_video("https://youtu.be.example.com/bbbbbbbbbb2"),
            mal_video("https://evil.example/watch?v=bbbbbbbbbb3"),
            mal_video("https://user@youtu.be/bbbbbbbbbb4"),
            mal_video("https://youtu.be/bbbbbbbbbb5/../x"),
            mal_video("https://youtu.be/bbbbbbbbbb66"),
            mal_video(None),
        ]

        found = self.of({"videos": videos}, "anime")

        self.assertEqual(
            self.ids(found),
            ["aaaaaaaaaa1", "aaaaaaaaaa2", "aaaaaaaaaa3"],
        )

    def test_trailers_then_teasers_then_the_rest(self):
        videos = [
            clip("othe0000001", kind="Clip"),
            clip("teas0000001", kind="Teaser"),
            clip("trai0000001"),
            clip("trai0000002", language="pt"),
            clip("trai0000003", official=True),
        ]

        found = self.of(tmdb(videos))

        self.assertEqual(
            self.ids(found),
            [
                "trai0000002",
                "trai0000003",
                "trai0000001",
                "teas0000001",
                "othe0000001",
            ],
        )
        self.assertEqual(
            (found["videos"][0]["language"], found["videos"][-1]["kind"]),
            ("pt", "other"),
        )

    def test_the_same_video_once_and_no_more_than_the_limits(self):
        videos = [clip(f"v{number:010d}") for number in range(40)]
        backdrops = [f"/p{number}.jpg" for number in range(50)]

        found = self.of(tmdb([*videos, videos[0]], [*backdrops, backdrops[0]]))

        self.assertEqual((len(found["videos"]), len(found["pictures"])), (24, 30))
        self.assertEqual(len(set(self.ids(found))), 24)


class AnswerTests(GalleryTestCase):
    """What is asked, what is remembered and what happens when it goes wrong."""

    def test_asks_once_a_day_and_remembers_none(self):
        with patch(REQUEST, return_value=tmdb()) as request:
            self.assertIsNone(gallery.of("movie", "5"))
            self.assertIsNone(gallery.of("movie", "5"))

        self.assertEqual(request.call_count, 1)
        self.assertEqual(
            request.call_args.kwargs["params"]["include_video_language"],
            "pt,en",
        )

    def test_a_series_asks_for_tv(self):
        with patch(REQUEST, return_value=tmdb()) as request:
            gallery.of("tv", "8")

        self.assertTrue(request.call_args.args[2].endswith("/tv/8"))

    def test_a_failure_is_asked_again_only_after_a_while(self):
        with patch(REQUEST, side_effect=requests.ConnectionError) as request:
            self.assertIsNone(gallery.of("movie", "5"))
            self.assertIsNone(gallery.of("movie", "6"))
            self.assertEqual(request.call_count, 1)

            cache.delete("shelfaware_no_answer_tmdb")
            self.assertIsNone(gallery.of("movie", "5"))

        self.assertEqual(request.call_count, 2)

    def test_mal_without_videos_still_shows_the_pictures(self):
        picture = {"medium": f"{MAL}/1.jpg", "large": f"{MAL}/1l.jpg"}

        found = self.of({"pictures": [picture]}, "anime")

        self.assertEqual((found["videos"], len(found["pictures"])), ([], 1))

    def test_a_malformed_answer_is_nothing(self):
        for answer in (
            [],
            "x",
            {},
            {"videos": [], "images": "x"},
            {"videos": {"results": [None, 3]}, "images": {"backdrops": {"a": 1}}},
        ):
            with self.subTest(answer=answer):
                self.assertIsNone(self.of(answer))
                self.assertIsNone(self.of(answer, "anime"))


class FrameTests(SimpleTestCase):
    """The browser frames nothing but YouTube's player without cookies."""

    def test_the_front_says_so(self):
        with patch.object(spa, "INDEX") as index:
            index.exists.return_value = True
            index.read_text.return_value = "<html></html>"
            response = self.client.get("/app/")

        self.assertEqual(
            response.headers["Content-Security-Policy"],
            "frame-src https://www.youtube-nocookie.com",
        )
