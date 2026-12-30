from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from accounts.models import delete_user_account

UNVERIFIED_ACCOUNT_DAYS = 7


def stale_unverified_users():
    cutoff = timezone.now() - timedelta(days=UNVERIFIED_ACCOUNT_DAYS)
    return get_user_model().objects.filter(
        is_active=False,
        is_staff=False,
        date_joined__lt=cutoff,
        account__suspended=False,
        # Set at signup and cleared on verification. Waiting on the latest code
        # spares someone who is verifying right now.
        account__verification_code_expires_at__lt=cutoff,
        # Sign-in never sets last_login, so use traces of activity to spare
        # accounts an operator deactivated before suspension existed.
        outstandingtoken__isnull=True,
        events__isnull=True,
        account__timezone="UTC",
        account__person__connections__isnull=True,
        account__person__connected_to__isnull=True,
        account__person__interactions_made__isnull=True,
        account__person__interactions_received__isnull=True,
        account__person__tags__isnull=True,
        account__person__blocks_made__isnull=True,
        account__person__reports_made__isnull=True,
        account__person__reports_received__isnull=True,
    )


class Command(BaseCommand):
    help = f"Delete signups left unverified for {UNVERIFIED_ACCOUNT_DAYS} days."

    def handle(self, *args, **options):
        count = 0
        for pk in list(stale_unverified_users().values_list("pk", flat=True)):
            with transaction.atomic():
                user = stale_unverified_users().select_for_update(of=("self",)).filter(pk=pk).first()
                if user:
                    delete_user_account(user)
                    count += 1
        self.stdout.write(f"Purged {count} unverified accounts")
