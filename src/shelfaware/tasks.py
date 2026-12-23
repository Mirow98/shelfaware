from celery import shared_task

from shelfaware.covers import compute_pending
from shelfaware.durations import fetch_pending

# The worker runs one task at a time: imports and notifications must not wait
# behind a long batch. What is left goes in the next run.
SECONDS_PER_RUN = 60


# No stored result: it runs all day and has nothing to report to anyone.
@shared_task(name="Compute cover colors", ignore_result=True, track_started=False)
def compute_cover_colors():
    """Fill the colours of new or changed covers."""
    compute_pending(seconds=SECONDS_PER_RUN)


@shared_task(name="Fetch durations", ignore_result=True, track_started=False)
def fetch_durations():
    """Ask how long what is newly watched or played takes."""
    fetch_pending(seconds=SECONDS_PER_RUN)
