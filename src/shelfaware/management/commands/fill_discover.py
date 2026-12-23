from django.core.management.base import BaseCommand

from shelfaware.discover_fill import fill


class Command(BaseCommand):
    """Fetch everything the suggestions need at once."""

    help = "Ask the providers for all that Descobrir shows."

    def handle(self, *args, **options):  # noqa: ARG002
        """Run to the end and report."""
        done, down = fill()
        if down:
            self.stderr.write(f"No answer from: {', '.join(sorted(down))}")
        self.stdout.write(
            self.style.SUCCESS(
                f"{done['rankings']} rankings, {done['lists']} lists, "
                f"{done['continuations']} continuations, {done['titles']} titles",
            ),
        )
