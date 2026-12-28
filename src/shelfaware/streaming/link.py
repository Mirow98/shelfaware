"""The browsers connected to an account: the code, the key and what they send.

The key opens only the addresses of api/link.py. Neither it nor the code is kept,
only their digests.
"""

import hashlib
import secrets
from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from shelfaware.models import (
    ExtensionLink,
    ServiceState,
    StreamingViewing,
    SyncBatch,
    SyncMark,
)
from shelfaware.streaming import approval, decisions, intake, processing

# Without 0, 1, I, L and O, which are read one for another.
CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
CODE_LENGTH = 10
CODE_VALID = timedelta(minutes=10)


def digest(value):
    """Return what is kept in place of a code or a key."""
    return hashlib.sha256(value.encode()).hexdigest()


@transaction.atomic
def new_code(user):
    """Return a code to connect a browser and until when it is good.

    An earlier one not used stops working.
    """
    ExtensionLink.objects.filter(user=user, key_digest="").delete()
    code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LENGTH))
    expires_at = timezone.now() + CODE_VALID
    ExtensionLink.objects.create(
        user=user,
        code_digest=digest(code),
        code_expires_at=expires_at,
    )
    return code, expires_at


def pair(code, name):
    """Exchange a code for a key; None when it is wrong, used or expired."""
    typed = "".join(one for one in code.upper() if one.isalnum())
    key = secrets.token_urlsafe(32)
    # One update, so the same code cannot be taken twice.
    taken = ExtensionLink.objects.filter(
        code_digest=digest(typed),
        code_expires_at__gt=timezone.now(),
        key_digest="",
        user__is_active=True,
    ).update(code_digest="", code_expires_at=None, key_digest=digest(key), name=name)
    return key if taken else None


def _batch_of(link, service, sync_id, language):
    """Return the import the parts of a sync go into, ready to receive."""
    batch = (
        SyncBatch.objects.filter(link=link, service=service, sync_id=sync_id)
        .order_by("-id")
        .first()
    )
    if batch:
        processing.lock(batch)
        # Parts of a sync that was undone are kept as undone.
        if batch.state in (SyncBatch.State.RECEIVING, SyncBatch.State.UNDONE):
            return batch
        # Closed for being quiet, with nothing recorded yet: still the same sync.
        waiting = (SyncBatch.State.RECOGNISING, SyncBatch.State.PREVIEW)
        if batch.state in waiting and not batch.confirmed_at:
            batch.state = SyncBatch.State.RECEIVING
            batch.save(update_fields=["state", "updated_at"])
            return batch
    return SyncBatch.objects.create(
        user=link.user,
        service=service,
        origin=SyncBatch.Origin.EXTENSION,
        state=SyncBatch.State.RECEIVING,
        language=language,
        link=link,
        sync_id=sync_id,
    )


def _completed(link, batch, profile):
    """Note that a sync ended, what it found and where the next one can stop."""
    service, latest_at = batch.service, batch.latest_at
    state, _ = ServiceState.objects.get_or_create(
        link=link,
        service=service,
        profile=profile,
        defaults={"checked_at": timezone.now()},
    )
    state.state = ServiceState.State.OK
    state.checked_at = state.synced_at = timezone.now()
    state.undone = batch.undone
    # What will never be recorded is not news.
    state.new = batch.viewings.filter(
        approval.FINISHED,
        state=StreamingViewing.State.PENDING,
    ).count()
    state.batch_id = batch.pk if state.new else None
    if latest_at:
        state.last_viewing_at = max(state.last_viewing_at or latest_at, latest_at)
    state.save()
    if latest_at:
        mine = {"user": link.user, "service": service, "profile": profile}
        mark, _ = SyncMark.objects.get_or_create(
            **mine,
            defaults={"last_viewing_at": latest_at},
        )
        mark.last_viewing_at = max(mark.last_viewing_at, latest_at)
        mark.save()


@transaction.atomic
def receive_part(link, part):
    """Store one part of a sync; `last` ends it.

    Where it stopped only moves when the sync ends: parts come newest first, and
    one cut in the middle has to be read again.
    """
    batch = _batch_of(link, part["service"], part["sync_id"], part["language"])
    received = intake.add(batch, part["viewings"], strict=True)
    if part["last"]:
        _completed(link, batch, part["profile"])
        if batch.state != SyncBatch.State.UNDONE and processing.close(batch):
            decisions.process(batch)
    return received


def stopped_at(link, service, profile):
    """Return the latest viewing sent to the account, or None to send all."""
    mark = SyncMark.objects.filter(
        user=link.user,
        service=service,
        profile=profile,
    ).first()
    return mark and mark.last_viewing_at


def report(link, service, profile, state):
    """Keep what the extension says of a service."""
    ServiceState.objects.update_or_create(
        link=link,
        service=service,
        profile=profile,
        defaults={"state": state, "checked_at": timezone.now()},
    )
