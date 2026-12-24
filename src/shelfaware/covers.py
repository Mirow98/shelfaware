"""Colours of each title's book spine, read from its cover.

Runs in the background (see tasks.py), never while answering a request.
"""

import ipaddress
import socket
import time
from datetime import timedelta
from io import BytesIO
from urllib.parse import urljoin, urlsplit

import requests
from django.conf import settings
from django.db.models import F, Q
from django.utils import timezone
from PIL import Image
from requests.adapters import HTTPAdapter
from urllib3.connection import HTTPConnection, HTTPSConnection
from urllib3.connectionpool import HTTPConnectionPool, HTTPSConnectionPool
from urllib3.exceptions import NewConnectionError
from urllib3.util.connection import create_connection

from app.models import Item
from shelfaware.library import LIBRARY_TYPES
from shelfaware.models import ItemLook

PAGE = (28, 30, 36)  # background of the front, so a spine never vanishes in it
LIGHT = (238, 239, 241)
DARK = (23, 25, 30)
TEXT_CONTRAST = 4.5
PAGE_CONTRAST = 1.3

TIMEOUT = 10
MAX_BYTES = 5 * 1024 * 1024
MAX_PIXELS = 25_000_000
MAX_REDIRECTS = 3
# What covers come in. Pillow would try dozens of formats, each a decoder that a
# made-up file could break.
FORMATS = ("JPEG", "PNG", "WEBP", "GIF")
SRGB_LINEAR_LIMIT = 0.04045  # WCAG relative luminance
RETRY_AFTER = timedelta(days=1)


class CoverError(Exception):
    """The cover cannot be used."""


def small_cover_url(url):
    """Ask TMDB and IGDB for a thumbnail: the colours do not need more."""
    if url.startswith("https://image.tmdb.org/t/p/"):
        head, _, rest = url.partition("/t/p/")
        return f"{head}/t/p/w154/{rest.partition('/')[2]}"
    if url.startswith("https://images.igdb.com/"):
        return url.replace("/t_original/", "/t_cover_small/")
    return url


def _public_addresses(host):
    """Return the addresses of a host, none of them inside a private network."""
    found = [address[0] for *_, address in socket.getaddrinfo(host, None)]
    if not all(ipaddress.ip_address(address).is_global for address in found):
        msg = "address inside a private network"
        raise CoverError(msg)
    return list(dict.fromkeys(found))


class _PublicOnly:
    """Connect to the very addresses that were checked.

    Looking the name up again to connect could give another answer, chosen by
    whoever owns the name.
    """

    def _new_conn(self):
        failed = None
        for address in _public_addresses(self.host):
            try:
                return create_connection(
                    (address, self.port),
                    self.timeout,
                    socket_options=self.socket_options,
                )
            except OSError as error:
                failed = error
        msg = f"no address answered: {failed}"
        raise NewConnectionError(self, msg) from failed


class _PublicHTTPConnection(_PublicOnly, HTTPConnection):
    pass


class _PublicHTTPSConnection(_PublicOnly, HTTPSConnection):
    pass


class _PublicHTTPPool(HTTPConnectionPool):
    ConnectionCls = _PublicHTTPConnection


class _PublicHTTPSPool(HTTPSConnectionPool):
    ConnectionCls = _PublicHTTPSConnection


class _PublicAdapter(HTTPAdapter):
    def init_poolmanager(self, *args, **kwargs):
        super().init_poolmanager(*args, **kwargs)
        self.poolmanager.pool_classes_by_scheme = {
            "http": _PublicHTTPPool,
            "https": _PublicHTTPSPool,
        }


def _session():
    session = requests.Session()
    session.mount("http://", _PublicAdapter())
    session.mount("https://", _PublicAdapter())
    return session


def _check_public(url):
    """Refuse addresses inside the server's own network.

    A manual title takes its cover address from whoever typed it. The connection
    checks again; this one also covers a server that goes out through a proxy.
    """
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        msg = "not a web address"
        raise CoverError(msg)
    _public_addresses(parts.hostname)


def download(url):
    """Return the image bytes, checking every address on the way."""
    for _ in range(MAX_REDIRECTS + 1):
        _check_public(url)
        with (
            _session() as session,
            session.get(
                url,
                timeout=TIMEOUT,
                stream=True,
                allow_redirects=False,
                headers={"User-Agent": "Shelfaware"},
            ) as response,
        ):
            if response.is_redirect:
                url = urljoin(url, response.headers["Location"])
                continue
            response.raise_for_status()
            data = response.raw.read(MAX_BYTES + 1, decode_content=True)
        if len(data) > MAX_BYTES:
            msg = "file too large"
            raise CoverError(msg)
        return data
    msg = "too many redirects"
    raise CoverError(msg)


def _luminance(color):
    channels = [value / 255 for value in color]
    red, green, blue = [
        value / 12.92
        if value <= SRGB_LINEAR_LIMIT
        else ((value + 0.055) / 1.055) ** 2.4
        for value in channels
    ]
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue


def contrast(first, second):
    """Return the WCAG contrast ratio of two RGB colours."""
    high, low = sorted((_luminance(first), _luminance(second)), reverse=True)
    return (high + 0.05) / (low + 0.05)


def _mix(color, other, amount):
    return tuple(round(a + (b - a) * amount) for a, b in zip(color, other, strict=True))


def _stands_out(color, background):
    """Score how good a colour is as the accent over a background."""
    vivid = (max(color) - min(color) + max(color) * 0.3) / 255
    distance = sum((a - b) ** 2 for a, b in zip(color, background, strict=True)) ** 0.5
    return vivid * (1 + distance / 255)


def _hex(color):
    return "#{:02x}{:02x}{:02x}".format(*color)


def spine_colors(data):
    """Return background, accent and text colours for a cover image."""
    with Image.open(BytesIO(data), formats=FORMATS) as image:
        if image.width * image.height > MAX_PIXELS:
            msg = "image too large"
            raise CoverError(msg)
        small = image.convert("RGB")
    small.thumbnail((64, 96))
    reduced = small.quantize(colors=6, method=Image.Quantize.MEDIANCUT)
    palette = reduced.getpalette()
    # Most frequent first.
    shades = [
        tuple(palette[index * 3 : index * 3 + 3])
        for _, index in sorted(reduced.getcolors(), reverse=True)
    ]
    background = shades[0]
    accent = max(shades[1:] or shades, key=lambda c: _stands_out(c, background))

    while contrast(background, PAGE) < PAGE_CONTRAST:
        background = _mix(background, (255, 255, 255), 0.04)
    text = max((LIGHT, DARK), key=lambda c: contrast(background, c))
    away = (0, 0, 0) if text == LIGHT else (255, 255, 255)
    while contrast(background, text) < TEXT_CONTRAST:
        background = _mix(background, away, 0.06)
    # A hint of the cover's accent in the lettering, only while it stays legible.
    tinted = _mix(text, accent, 0.25)
    if contrast(background, tinted) >= TEXT_CONTRAST:
        text = tinted

    return _hex(background), _hex(accent), _hex(text)


def pending_items():
    """Return the titles whose colours are missing, outdated or worth retrying."""
    retry_before = timezone.now() - RETRY_AFTER
    return (
        Item.objects.filter(media_type__in=LIBRARY_TYPES)
        .exclude(image__in=["", settings.IMG_NONE])
        .filter(
            Q(shelfaware_look__isnull=True)
            | ~Q(shelfaware_look__image=F("image"))
            | Q(
                shelfaware_look__background="",
                shelfaware_look__computed_at__lt=retry_before,
            ),
        )
        # Never tried before the ones that failed.
        .order_by(F("shelfaware_look__computed_at").asc(nulls_first=True), "-id")
    )


def colors_of(url):
    """Return the colours of a cover, empty when it cannot be read."""
    try:
        return spine_colors(download(small_cover_url(url)))
    except (
        CoverError,
        requests.RequestException,
        OSError,
        ValueError,
        Image.DecompressionBombError,
    ):
        return "", "", ""


def compute(item):
    """Read one cover and store its colours. Return False if it cannot be read."""
    background, accent, text = colors_of(item.image)
    ItemLook.objects.update_or_create(
        item=item,
        defaults={
            "image": item.image,
            "background": background,
            "accent": accent,
            "text": text,
        },
    )
    return bool(background)


def compute_pending(limit=None, seconds=None):
    """Work through the pending covers; return how many worked and failed."""
    deadline = None if seconds is None else time.monotonic() + seconds
    done = failed = 0
    # A list, not a cursor: SQLite would hold the read open while we write.
    for item in list(pending_items()[:limit]):
        if deadline is not None and time.monotonic() >= deadline:
            break
        if compute(item):
            done += 1
        else:
            failed += 1
    return done, failed
