"""When each episode of an anime comes out, without AniList (spec 0019).

Takes the place of Yamtrack's `process_anime_bulk`: AniList's terms forbid it to
trackers. The map the project already downloads says which episodes of TVDB an
anime is; TVDB gives the day of each, in Japan, and MyAnimeList the hour of all.

Whatever fails leaves the stored entries alone: what is not sent back is deleted
(see `events.calendar.main.cleanup_invalid_events`).
"""

import logging
from collections import defaultdict
from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

import requests
from django.conf import settings
from django.core.cache import cache
from django.utils import timezone

from app.models import MediaTypes
from app.providers import services, tvdb
from events.calendar.helpers import date_parser, resolve_episode_datetimes
from events.calendar.other import process_other
from events.models import Event
from integrations.webhooks import anime_mappings

logger = logging.getLogger(__name__)

FAILURES = (services.ProviderAPIError, requests.RequestException)
# Changing the status of ten seasons of a show asks about it ten times.
KEEP_FOR = 60 * 60
# More pages than any show has: an answer that never ends must not hold the job.
MOST_PAGES = 20
A_DAY = timedelta(days=1)
JAPAN = ZoneInfo("Asia/Tokyo")


class UnavailableError(Exception):
    """Nobody can say when the episodes are."""


def process_anime_bulk(items, events_bulk):
    """Add the entries of each anime to the list."""
    if not items:
        return
    try:
        mapping = anime_mappings.fetch_mapping_data()
    except FAILURES:
        logger.warning("No map of anime: their dates stay as they are", exc_info=True)
        return

    shows = {}
    for item in items:
        try:
            entries = _entries(item, mapping, shows)
        except UnavailableError:
            logger.warning("%s: no answer from TVDB, dates kept", item)
            continue
        except (AttributeError, KeyError, TypeError, ValueError):
            # One odd range in the map must not stop the calendar of everything.
            logger.exception("%s: unreadable in the map, dates kept", item)
            continue
        if entries:
            events_bulk.extend(entries)
        elif item.event_set.filter(content_number__isnull=False).count() > 1:
            # Dates by episode are stored: the single one below would erase them.
            logger.info("%s: not in TVDB, dates kept", item)
        else:
            process_other(item, events_bulk)


def _entries(item, mapping, shows):
    """Return the entries of one anime, none when TVDB does not have it."""
    found = {}
    for show_id, season, ranges in _targets(mapping, item.media_id):
        if show_id not in shows:
            shows[show_id] = _seasons(show_id)
        for number, day in _numbered(shows[show_id].get(season, {}), ranges):
            found.setdefault(number, day)
    if not found:
        return []

    details = _details(item)
    total, end_date = details.get("episodes"), details.get("end_date")
    hour = broadcast_hour(details)
    dates = {
        number: _moment(day, hour)
        for number, day in found.items()
        if not total or number <= total
    }
    if total and total not in dates:
        # TVDB does not list it all yet, and the last one says how many there are.
        dates[total] = _parsed(end_date)
    stored = dict(
        item.event_set.filter(content_number__in=dates).values_list(
            "content_number",
            "datetime",
        ),
    )
    dates = {
        number: _with_hour(when, stored.get(number)) for number, when in dates.items()
    }
    return [
        Event(item=item, content_number=number, datetime=when)
        for number, when in sorted(
            resolve_episode_datetimes(dates, timezone.now()).items(),
        )
    ]


def _targets(mapping, media_id):
    """Return the (show, season, ranges) of TVDB an anime is, specials last."""
    found = []
    for descriptor, ranges in (mapping.get(f"mal:{media_id}") or {}).items():
        provider, show_id, *rest = descriptor.split(":")
        if provider == "tvdb_show" and rest and rest[0][1:].isdigit():
            found.append((show_id, int(rest[0][1:]), ranges))
    return sorted(found, key=lambda target: target[1] == 0)


def _span(text, last):
    """Return the numbers of a range: "3", "1-12", or "13-" up to the last one."""
    start, dash, end = text.partition("-")
    if not dash:
        return range(int(start), int(start) + 1)
    return range(int(start), (int(end) if end else last) + 1)


def _numbered(episodes, ranges):
    """Yield (number on MyAnimeList, day) for one season of TVDB."""
    if not ranges:
        yield from episodes.items()
        return
    last = max(episodes, default=0)
    for source, target in ranges.items():
        theirs = [
            number
            for part in target.partition("|")[0].split(",")
            for number in _span(part, last)
        ]
        first = int(source.partition("-")[0])
        ours = _span(source, first + len(theirs) - 1)
        # "1-51" may be "1-102": two short episodes shown together.
        together = "|" in target
        for index, number in enumerate(ours):
            at = index * len(theirs) // len(ours) if together else index
            if at < len(theirs) and theirs[at] in episodes:
                yield number, episodes[theirs[at]]


def _day(text):
    try:
        return date.fromisoformat(str(text))
    except ValueError:
        return None


def _tvdb_page(show_id, page):
    url = f"{tvdb.BASE_URL}/series/{int(show_id)}/episodes/default"
    for attempt in range(2):
        token = tvdb.get_access_token()
        if not token:
            raise UnavailableError
        try:
            return services.api_request(
                tvdb.PROVIDER,
                "GET",
                url,
                params={"page": page},
                headers={"Authorization": f"Bearer {token}"},
            )
        except requests.HTTPError as error:
            if error.response.status_code == requests.codes.not_found:
                return {}
            # An expired token is forgotten there, and asked for again here.
            if attempt or not tvdb.handle_error(error):
                raise
    raise UnavailableError


def _tvdb_episodes(show_id):
    """Return the (season, number, day) of every episode TVDB lists of a show."""
    key = f"shelfaware_tvdb_episodes_{show_id}"
    found = cache.get(key)
    if found is not None:
        return found
    found = []
    try:
        for page in range(MOST_PAGES):
            answer = _tvdb_page(show_id, page)
            found += [
                (row["seasonNumber"], row["number"], _day(row.get("aired")))
                for row in (answer.get("data") or {}).get("episodes") or []
            ]
            if not (answer.get("links") or {}).get("next"):
                break
    except (*FAILURES, AttributeError, KeyError, TypeError, ValueError) as error:
        logger.warning("Episodes of show %s not available", show_id, exc_info=True)
        raise UnavailableError from error
    cache.set(key, found, KEEP_FOR)
    return found


def _seasons(show_id):
    """Return the day of each episode of a show, by season and number."""
    seasons = defaultdict(dict)
    for season, number, day in _tvdb_episodes(show_id):
        seasons[season][number] = day
    return seasons


def _details(item):
    """Return what MyAnimeList says of an anime, nothing without an answer."""
    try:
        data = services.get_media_metadata(
            MediaTypes.ANIME.value,
            item.media_id,
            item.source,
        )
    except FAILURES:
        logger.warning("%s: no answer from MyAnimeList", item, exc_info=True)
        return {}
    return (data.get("details") or {}) | {"episodes": data.get("max_progress")}


def broadcast_hour(details):
    """Return the hour an anime airs at in Japan, None when it is not on a channel.

    Yamtrack hands it over as a day of the week and an hour of the instance, turned
    from Japan's on the day the anime started; this turns it back.
    """
    try:
        _, hour = details["broadcast"].split()
        first = datetime.strptime(f"{details['start_date']} {hour}", "%Y-%m-%d %H:%M")  # noqa: DTZ007
    except (AttributeError, KeyError, TypeError, ValueError):
        return None
    return first.replace(tzinfo=settings.TZ).astimezone(JAPAN).time()


def _parsed(text):
    try:
        return date_parser(text) if text else None
    except ValueError:
        return None


def _moment(day, hour):
    if not day:
        return None
    if hour is None:
        return date_parser(day.isoformat())
    return datetime.combine(day, hour, tzinfo=JAPAN).astimezone(UTC)


def _with_hour(when, stored):
    """Keep the hour already known when only the day is known now."""
    if when is None or stored is None:
        return when
    if not Event(datetime=when).is_sentinel_time:
        return when
    if Event(datetime=stored).is_sentinel_time:
        return when
    return stored if abs(stored - when) <= A_DAY else when
