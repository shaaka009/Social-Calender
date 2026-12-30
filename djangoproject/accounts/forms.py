from django import forms
from django.contrib.auth.forms import UserCreationForm
from django.contrib.auth.models import User

from .content_filter import BLOCKED_MESSAGE, has_blocked_terms
from .dates import UNDERAGE_MESSAGE, is_underage


class UserRegistrationForm(UserCreationForm):
    email = forms.EmailField(required=True)
    first_name = forms.CharField(required=True)
    last_name = forms.CharField(required=True)
    # Checked and discarded: the profile birthday is optional and shown to contacts.
    birth_date = forms.DateField(
        required=True,
        error_messages={"required": "Date of birth is required. Update the app if you can't enter it."},
    )

    class Meta:
        model = User
        fields = ("email", "first_name", "last_name", "password1", "password2")

    def clean_email(self):
        email = self.cleaned_data["email"].strip().lower()
        if User.objects.filter(email__iexact=email).exists() or User.objects.filter(username__iexact=email).exists():
            raise forms.ValidationError("An account with this email already exists.")
        return email

    def clean_birth_date(self):
        birth_date = self.cleaned_data["birth_date"]
        if is_underage(birth_date):
            raise forms.ValidationError(UNDERAGE_MESSAGE)
        return birth_date

    def clean(self):
        cleaned = super().clean()
        first = cleaned.get("first_name") or ""
        last = cleaned.get("last_name") or ""
        # "Jo" + "L" is enough. "A" + "B" is not. Spaces and punctuation do not count.
        if first and last and sum(ch.isalpha() for ch in f"{first}{last}") < 3:
            self.add_error("last_name", "First and last name together need at least 3 letters.")
        if has_blocked_terms(first, name=True):
            self.add_error("first_name", BLOCKED_MESSAGE)
        elif has_blocked_terms(f"{first or ''} {last or ''}", name=True):
            self.add_error("last_name", BLOCKED_MESSAGE)
        return cleaned

    def save(self, commit=True):
        user = super().save(commit=False)
        user.email = self.cleaned_data["email"]
        user.first_name = self.cleaned_data["first_name"]
        user.last_name = self.cleaned_data["last_name"]
        # Set username to email since Django User model requires a username
        user.username = self.cleaned_data["email"]
        if commit:
            user.save()
        return user
