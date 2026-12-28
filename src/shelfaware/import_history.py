"""Yamtrack's imports, kept beyond the week Celery keeps them (spec 0025).

Only what the history shows is copied: never the arguments of the task, which
may carry tokens and file contents.
"""

import re

from users import helpers

# The names of Yamtrack's tasks, as `User.get_import_tasks` lists them.
SOURCES = {
    "Import from Trakt": "trakt",
    "Import from SIMKL": "simkl",
    "Import from MyAnimeList": "myanimelist",
    "Import from AniList": "anilist",
    "Import from Kitsu": "kitsu",
    "Import from Yamtrack": "yamtrack",
    "Import from HowLongToBeat": "hltb",
    "Import from Steam": "steam",
    "Import from IMDB": "imdb",
    "Import from GoodReads": "goodreads",
}
STATES = {
    "SUCCESS": "done",
    "FAILURE": "failed",
    "REVOKED": "failed",
    "STARTED": "running",
}
ENDED = ("done", "failed")
_USER = re.compile(r"'user_id': (\d+)[,}]")


def _told(task):
    """Return how a task is, and what Yamtrack says of it."""
    state = STATES.get(task.status, "waiting")
    if state not in ENDED:
        return state, "", ""
    try:
        processed = helpers.process_task_result(task)
        summary, errors = processed.summary, processed.errors
    except (AttributeError, IndexError, KeyError, TypeError, ValueError):
        # A shape Yamtrack did not have before: shown as it came.
        summary, errors = str(task.result or ""), ""
    # A failure keeps its traceback in the server.
    return state, summary or "", (errors or "") if state == "done" else ""


def keep(task, records, users):
    """Copy what Celery says of one task into our table, if it is an import.

    The models are given so that the first copy, in a migration, uses its own.
    """
    record = records.objects.filter(task_id=task.task_id).first()
    if record is None:
        # A later save may come without the name and the arguments.
        source = SOURCES.get(task.task_name)
        found = _USER.search(task.task_kwargs or "")
        if not source or not found:
            return
        user_id = int(found[1])
        if not users.objects.filter(pk=user_id).exists():
            return
        record = records(task_id=task.task_id, user_id=user_id, source=source)
    record.state, record.summary, record.warnings = _told(task)
    record.date = task.date_done
    record.save()
