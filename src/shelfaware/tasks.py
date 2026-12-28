import time

from celery import shared_task

from shelfaware import anime_groups, discover_fill, durations, imdb, info, states, steam
from shelfaware.covers import compute_pending
from shelfaware.models import TitleState
from shelfaware.music import colors
from shelfaware.streaming import processing

# The worker runs one task at a time: imports and notifications must not wait
# behind a long batch. What is left goes in the next run.
SECONDS_PER_RUN = 60


# No stored result: it runs all day and has nothing to report to anyone.
@shared_task(name="Compute cover colors", ignore_result=True, track_started=False)
def compute_cover_colors():
    """Fill the colours of new or changed covers."""
    end = time.monotonic() + SECONDS_PER_RUN
    compute_pending(seconds=SECONDS_PER_RUN)
    colors.compute_pending(seconds=max(0, end - time.monotonic()))


@shared_task(name="Fetch durations", ignore_result=True, track_started=False)
def fetch_durations():
    """Ask how long new titles take, then their genres, then how anime relate."""
    end = time.monotonic() + SECONDS_PER_RUN
    _, _, down = durations.fetch_pending(seconds=SECONDS_PER_RUN)
    # What is left of the minute; who did not answer is not asked again.
    _, _, down = info.fetch_pending(seconds=max(0, end - time.monotonic()), skip=down)
    anime_groups.fetch_pending(seconds=max(0, end - time.monotonic()), skip=down)


@shared_task(name="Fetch IMDb scores", ignore_result=True, track_started=False)
def fetch_imdb_scores():
    """Keep the scores IMDb publishes, downloaded once a day."""
    imdb.fetch()


@shared_task(name="Fill suggestions", ignore_result=True, track_started=False)
def fill_suggestions():
    """Fetch what Descobrir shows: rankings, recommendations and their titles."""
    discover_fill.fill(seconds=SECONDS_PER_RUN)


# Imports write in bulk and send no signal: a status they changed is noticed here.
@shared_task(name="Tidy title statuses", ignore_result=True, track_started=False)
def tidy_title_statuses():
    """Forget the statuses of our own that no longer hold."""
    states.forget_stale(TitleState.objects.all())


# Only the number of the batch goes in the arguments: Celery keeps them for days,
# and what a person watches does not belong there.
@shared_task(name="Process streaming import", ignore_result=True, track_started=False)
def process_streaming_import(batch_id):
    """Recognise and record an import, in short runs."""
    if processing.run(batch_id, seconds=SECONDS_PER_RUN):
        # To the back of the queue, so other jobs are not held back.
        process_streaming_import.delay(batch_id)


@shared_task(name="Resume streaming imports", ignore_result=True, track_started=False)
def resume_streaming_imports():
    """Take up again what stopped: a provider down, a restart or a quiet sync."""
    for batch_id in [*processing.close_quiet(), *processing.stalled()]:
        process_streaming_import.delay(batch_id)


# No arguments: whose key to use is read from the database.
@shared_task(name="Update Steam", ignore_result=True, track_started=False)
def update_steam():
    """Bring the games of the connected Steam accounts up to date."""
    end = time.monotonic() + SECONDS_PER_RUN
    for account in steam.due():
        left = end - time.monotonic()
        if left <= 0:
            break
        steam.update(account, seconds=left)
