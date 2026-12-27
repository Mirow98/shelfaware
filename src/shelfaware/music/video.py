"""The YouTube video a user links to a track: only its ID is ever kept."""

from urllib.parse import parse_qs, urlsplit

from shelfaware.gallery import YOUTUBE_ID

HOSTS = ("youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com")
SHORT = "youtu.be"
# youtube.com/<this>/<ID>
PATHS = ("shorts", "embed", "live")


class AddressError(ValueError):
    """The address is not of a YouTube video; the message is the reason."""


def youtube_id(address):
    """Return the ID of the video at this address, or raise AddressError."""
    text = address.strip()
    if "://" not in text:
        text = f"https://{text}"
    try:
        url = urlsplit(text)
        host = url.hostname or ""
    except ValueError as error:
        reason = "not_youtube"
        raise AddressError(reason) from error
    if url.scheme not in ("http", "https") or host not in (*HOSTS, SHORT):
        reason = "not_youtube"
        raise AddressError(reason)

    parts = url.path.strip("/").split("/")
    found = ""
    if host == SHORT:
        found = parts[0]
    elif parts == ["watch"]:
        found = parse_qs(url.query).get("v", [""])[0]
    elif len(parts) == 2 and parts[0] in PATHS:  # noqa: PLR2004
        found = parts[1]
    if not YOUTUBE_ID.fullmatch(found):
        reason = "no_video"
        raise AddressError(reason)
    return found
