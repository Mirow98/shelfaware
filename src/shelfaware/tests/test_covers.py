import socket
from datetime import timedelta
from http.server import BaseHTTPRequestHandler, HTTPServer
from io import BytesIO, StringIO
from threading import Thread
from unittest.mock import MagicMock, patch

import requests
from django.conf import settings
from django.core.management import call_command
from django.test import TestCase
from django.utils import timezone
from PIL import Image, ImageDraw, UnidentifiedImageError

from app.models import Item, MediaTypes, Sources
from shelfaware import covers
from shelfaware.models import ItemLook

IMAGE = "https://image.tmdb.org/t/p/w500/a.jpg"


def cover(kind, *colors, size=(40, 60)):
    """Draw a cover: the first colour fills most of it."""
    image = Image.new("RGB", size, colors[0])
    draw = ImageDraw.Draw(image)
    for index, color in enumerate(colors[1:]):
        draw.rectangle((0, index * 10, size[0], index * 10 + 9), fill=color)
    buffer = BytesIO()
    image.save(buffer, kind)
    return buffer.getvalue()


def png(*colors, **kwargs):
    return cover("PNG", *colors, **kwargs)


def rgb(hex_color):
    return tuple(bytes.fromhex(hex_color[1:]))


class SpineColorsTests(TestCase):
    """Colours taken from an image."""

    def test_uses_the_main_and_the_vivid_colour(self):
        background, accent, _ = covers.spine_colors(png((30, 60, 140), (240, 200, 40)))

        self.assertGreater(rgb(background)[2], rgb(background)[0])
        self.assertEqual(rgb(accent), (240, 200, 40))

    def test_text_is_readable_on_any_cover(self):
        for color in [
            (0, 0, 0),
            (255, 255, 255),
            (128, 128, 128),
            (255, 0, 0),
            (0, 160, 90),
            (110, 120, 200),
        ]:
            background, _, text = covers.spine_colors(png(color))

            self.assertGreaterEqual(
                covers.contrast(rgb(background), rgb(text)), 4.5, color
            )

    def test_a_black_cover_does_not_vanish_in_the_page(self):
        background, _, _ = covers.spine_colors(png((0, 0, 0)))

        self.assertGreaterEqual(covers.contrast(rgb(background), covers.PAGE), 1.3)

    def test_reads_the_formats_covers_come_in(self):
        for kind in ("JPEG", "PNG", "WEBP", "GIF"):
            with self.subTest(kind):
                background, _, _ = covers.spine_colors(cover(kind, (30, 60, 140)))
                self.assertGreater(rgb(background)[2], rgb(background)[0])

    def test_never_opens_any_other_format(self):
        for kind in ("JPEG2000", "TIFF", "BMP", "ICO", "PPM"):
            with self.subTest(kind), self.assertRaises(UnidentifiedImageError):
                covers.spine_colors(cover(kind, (30, 60, 140)))

    def test_asks_for_thumbnails(self):
        self.assertEqual(
            covers.small_cover_url(IMAGE), "https://image.tmdb.org/t/p/w154/a.jpg"
        )
        self.assertEqual(
            covers.small_cover_url(
                "https://images.igdb.com/igdb/image/upload/t_original/co1.jpg"
            ),
            "https://images.igdb.com/igdb/image/upload/t_cover_small/co1.jpg",
        )


def resolves_to(address):
    return patch.object(
        socket, "getaddrinfo", return_value=[(None, None, None, "", (address, 0))]
    )


class DownloadTests(TestCase):
    """The server only fetches public addresses."""

    def test_refuses_private_addresses(self):
        for address in (
            "127.0.0.1",
            "10.0.0.5",
            "192.168.1.10",
            "169.254.169.254",
            "::1",
        ):
            with resolves_to(address), patch.object(requests.Session, "get") as get:
                with self.assertRaises(covers.CoverError):
                    covers.download("http://cover.example/a.jpg")
                get.assert_not_called()

    def test_refuses_a_redirect_into_the_private_network(self):
        redirect = MagicMock(
            is_redirect=True, headers={"Location": "http://inside.example/a.jpg"}
        )
        redirect.__enter__.return_value = redirect

        def resolve(host, *_):
            address = "10.0.0.5" if host == "inside.example" else "93.184.216.34"
            return [(None, None, None, "", (address, 0))]

        with (
            patch.object(socket, "getaddrinfo", side_effect=resolve),
            patch.object(requests.Session, "get", return_value=redirect) as get,
        ):
            with self.assertRaises(covers.CoverError):
                covers.download("http://cover.example/a.jpg")
        get.assert_called_once()

    def serve(self, answer):
        """Start a server on this computer; return its port and what it was asked."""
        asked = []

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                asked.append(self.headers["Host"])
                self.send_response(200)
                self.end_headers()
                self.wfile.write(answer)

            def log_message(self, *_):
                pass

        server = HTTPServer(("127.0.0.1", 0), Handler)
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        Thread(target=server.serve_forever, daemon=True).start()
        return server.server_port, asked

    def test_refuses_a_name_that_changes_address_after_the_check(self):
        port, asked = self.serve(b"inside")
        real = socket.getaddrinfo
        answers = iter(["93.184.216.34"])

        def resolve(host, *args, **kwargs):
            if host != "cover.example":
                return real(host, *args, **kwargs)
            address = next(answers, "127.0.0.1")
            return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", (address, port))]

        with (
            patch.object(socket, "getaddrinfo", side_effect=resolve),
            self.assertRaises(covers.CoverError),
        ):
            covers.download(f"http://cover.example:{port}/a.jpg")
        self.assertEqual(asked, [])

    def test_connects_to_the_address_that_was_checked(self):
        port, asked = self.serve(b"cover")

        with patch.object(covers, "_public_addresses", return_value=["127.0.0.1"]):
            data = covers.download(f"http://cover.example:{port}/a.jpg")

        self.assertEqual(data, b"cover")
        self.assertEqual(asked, [f"cover.example:{port}"])

    def test_tries_the_next_address_when_one_does_not_answer(self):
        port, _ = self.serve(b"cover")
        # Nothing listens on the first one.
        addresses = ["127.0.0.2", "127.0.0.1"]

        with patch.object(covers, "_public_addresses", return_value=addresses):
            data = covers.download(f"http://cover.example:{port}/a.jpg")

        self.assertEqual(data, b"cover")

    def test_refuses_other_schemes(self):
        with self.assertRaises(covers.CoverError):
            covers.download("file:///etc/passwd")


@patch.object(covers, "download", return_value=png((30, 60, 140), (240, 200, 40)))
class PendingTests(TestCase):
    """Which titles get their colours computed."""

    def add(
        self, title="Filme", image=IMAGE, media_type=MediaTypes.MOVIE.value, **kwargs
    ):
        return Item.objects.create(
            media_id=str(Item.objects.count() + 1),
            source=Sources.TMDB.value,
            media_type=media_type,
            title=title,
            image=image,
            **kwargs,
        )

    def test_computes_once(self, download):
        item = self.add()

        self.assertEqual(covers.compute_pending(), (1, 0))
        self.assertEqual(covers.compute_pending(), (0, 0))
        self.assertTrue(ItemLook.objects.get(item=item).background.startswith("#"))
        download.assert_called_once_with("https://image.tmdb.org/t/p/w154/a.jpg")

    def test_computes_again_when_the_cover_changes(self, _):
        item = self.add()
        covers.compute_pending()

        item.image = "https://image.tmdb.org/t/p/w500/b.jpg"
        item.save()

        self.assertEqual(covers.compute_pending(), (1, 0))

    def test_a_failed_cover_is_tried_again_only_later(self, download):
        item = self.add()
        download.side_effect = requests.ConnectionError

        self.assertEqual(covers.compute_pending(), (0, 1))
        self.assertEqual(ItemLook.objects.get(item=item).background, "")
        self.assertEqual(covers.compute_pending(), (0, 0))

        ItemLook.objects.update(computed_at=timezone.now() - timedelta(days=2))
        download.side_effect = None
        self.assertEqual(covers.compute_pending(), (1, 0))

    def test_a_file_that_is_not_an_image_counts_as_unreadable(self, download):
        self.add()
        download.return_value = b"<html></html>"

        self.assertEqual(covers.compute_pending(), (0, 1))

    def test_skips_missing_covers_and_episodes(self, _):
        self.add(image=settings.IMG_NONE)
        self.add(media_type=MediaTypes.SEASON.value, season_number=1)

        self.assertEqual(covers.compute_pending(), (0, 0))

    def test_command_fills_the_whole_library(self, _):
        for _index in range(3):
            self.add()

        call_command("compute_cover_colors", stdout=StringIO())

        self.assertEqual(ItemLook.objects.count(), 3)
