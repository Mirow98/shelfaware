from django.core.management.base import BaseCommand

from shelfaware.covers import compute_pending, pending_items


class Command(BaseCommand):
    """Fill the cover colours of the whole library at once."""

    help = "Compute the colours of the covers that do not have them yet."

    def add_arguments(self, parser):
        """Add the command options."""
        parser.add_argument("--limit", type=int, help="At most this many titles.")

    def handle(self, *args, **options):  # noqa: ARG002
        """Compute in batches, reporting progress."""
        total = pending_items().count()
        if options["limit"]:
            total = min(total, options["limit"])
        self.stdout.write(f"{total} covers to read")
        done = failed = 0
        while done + failed < total:
            batch = min(100, total - done - failed)
            batch_done, batch_failed = compute_pending(limit=batch)
            if not batch_done + batch_failed:
                break
            done, failed = done + batch_done, failed + batch_failed
            self.stdout.write(f"{done + failed}/{total}")
        self.stdout.write(self.style.SUCCESS(f"{done} read, {failed} unreadable"))
