"""How long a page waits for what it can do without.

Yamtrack's request function waits up to two minutes and tries four times, which is
right for background tasks. A page asks for its optional parts through here: it stops
waiting after a few seconds, and for a while does not ask that provider again.
"""

from concurrent.futures import ThreadPoolExecutor

import requests
from django.core.cache import cache

# Answers take less than one second, and about three with the mapping of the anime.
SECONDS = 5
# How long a provider that did not answer is left alone.
REST = 60 * 2

# Threads start at the first question, so after the server has made its processes.
_pool = ThreadPoolExecutor(max_workers=8, thread_name_prefix="patience")


class NoAnswerError(requests.RequestException):
    """The provider took too long, or did a moment ago."""


def _key(provider):
    return f"shelfaware_no_answer_{provider}"


def ask(provider, function, *args, rest=REST, pool=None):
    """Return what the function returns, or raise NoAnswerError or its own error.

    The function goes on after the page gives up. One that keeps its answer in the
    cache leaves it there for the next visit. It must not use the database: the
    connection of its thread would stay open.
    """
    key = _key(provider)
    if cache.get(key):
        message = f"{provider} did not answer a moment ago"
        raise NoAnswerError(message)

    def run():
        answer = function(*args)
        # It answers after all.
        cache.delete(key)
        return answer

    future = (pool or _pool).submit(run)
    try:
        return future.result(timeout=SECONDS)
    except TimeoutError as error:
        # Still waiting for a free thread: nobody needs it any more.
        future.cancel()
        cache.set(key, value=True, timeout=rest)
        message = f"{provider} did not answer in {SECONDS} seconds"
        raise NoAnswerError(message) from error
    except (requests.ConnectionError, requests.Timeout):
        cache.set(key, value=True, timeout=rest)
        raise
