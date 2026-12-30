"""Data export, retention, image handling, and account deletion."""

from django.contrib import admin
from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken
from rest_framework_simplejwt.tokens import RefreshToken

from .models import Account, Person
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
