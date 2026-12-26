from django.core.management.base import BaseCommand

from shelfaware.anime_groups import fetch_pending, pending


class Command(BaseCommand):
    """Fetch the relations of every anime of the library at once."""

    help = "Ask MyAnimeList how the anime of the libraries relate, and group them."

    def add_arguments(self, parser):
        """Add the command options."""
        parser.add_argument("--limit", type=int, help="At most this many entries.")

    def handle(self, *args, **options):  # noqa: ARG002
        """Fetch in batches, reporting progress."""
        limit = options["limit"]
        total = 0
        while limit is None or total < limit:
            batch = 50 if limit is None else min(50, limit - total)
            asked = fetch_pending(limit=batch)
            if not asked:
                break
            total += asked
            self.stdout.write(f"{total} asked")
        left = len(pending())
        if left and limit is None:
            self.stderr.write(f"{left} left: MyAnimeList did not answer")
        self.stdout.write(self.style.SUCCESS(f"{total} entries asked"))
