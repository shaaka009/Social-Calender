"""Data export, retention, image handling, and account deletion."""

from datetime import timedelta
from io import StringIO

from django.contrib import admin
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase
from django.utils import timezone
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken
from rest_framework_simplejwt.tokens import RefreshToken

from .models import Account, Connection, Person
from .test_main import create_user_with_person

User = get_user_model()


class AdminDeletionTests(TestCase):
    def test_admin_deletes_user_and_profile_together(self):
        for model in (User, Account, Person):
            for bulk in (False, True):
                with self.subTest(model=model.__name__, bulk=bulk):
                    user, person = create_user_with_person("gone@example.com")
                    Person.objects.create(owner=person, first_name="Manual")
                    RefreshToken.for_user(user)
                    obj = {User: user, Account: user.account, Person: person}[model]
                    model_admin = admin.site._registry[model]
                    if bulk:
                        model_admin.delete_queryset(None, model.objects.filter(pk=obj.pk))
                    else:
                        model_admin.delete_model(None, obj)
                    self.assertFalse(User.objects.exists())
                    self.assertFalse(Person.objects.exists())
        self.assertEqual(BlacklistedToken.objects.count(), 6)

    def test_admin_can_still_delete_rows_without_an_account(self):
        for obj in (Person.objects.create(first_name="Solo"), User.objects.create(username="solo")):
            admin.site._registry[type(obj)].delete_model(None, obj)
        self.assertFalse(User.objects.exists())
        self.assertFalse(Person.objects.exists())


class PurgeUnverifiedTests(TestCase):
    def signup(self, name, days=8, **account):
        user, person = create_user_with_person(f"{name}@example.com")
        then = timezone.now() - timedelta(days=days)
        User.objects.filter(pk=user.pk).update(is_active=False, date_joined=then)
        Account.objects.filter(pk=person.pk).update(**{"verification_code_expires_at": then, **account})
        return user

    def test_purges_only_stale_unverified_signups(self):
        self.signup("stale")
        self.signup("recent", days=6)
        self.signup("retrying", verification_code_expires_at=timezone.now())
        self.signup("suspended", suspended=True)
        self.signup("verified", verification_code_expires_at=None)
        self.signup("used", timezone="America/New_York")
        active, other = create_user_with_person("active@example.com")
        User.objects.filter(pk=active.pk).update(date_joined=timezone.now() - timedelta(days=30))
        Connection.objects.create(owner=self.signup("connected").account.person, target=other)

        out = StringIO()
        call_command("purge_unverified_accounts", stdout=out)
        self.assertIn("Purged 1 ", out.getvalue())
        self.assertFalse(User.objects.filter(email="stale@example.com").exists())
        self.assertFalse(Person.objects.filter(first_name="Stale").exists())
        self.assertEqual(User.objects.count(), 7)
