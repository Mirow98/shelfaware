from django.core.management.base import BaseCommand

from shelfaware.durations import fetch_pending, pending_items


class Command(BaseCommand):
    """Fill the durations of the whole library at once."""

    help = "Ask the providers how long the titles that do not have it yet take."

    def add_arguments(self, parser):
        """Add the command options."""
        parser.add_argument("--limit", type=int, help="At most this many titles.")

    def handle(self, *args, **options):  # noqa: ARG002
        """Fetch in batches, reporting progress."""
        total = pending_items().count()
        if options["limit"]:
            total = min(total, options["limit"])
        self.stdout.write(f"{total} durations to fetch")
        found = blank = 0
        down = set()
        while found + blank < total:
            batch = min(50, total - found - blank)
            more, more_blank, now_down = fetch_pending(limit=batch, skip=down)
            if not more + more_blank and now_down == down:
                break
            found, blank, down = found + more, blank + more_blank, now_down
            self.stdout.write(f"{found + blank}/{total}")
        if down:
            self.stderr.write(f"No answer from: {', '.join(sorted(down))}")
        self.stdout.write(self.style.SUCCESS(f"{found} found, {blank} unknown"))
