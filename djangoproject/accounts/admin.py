from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from .models import ContactPhoto, Account, Report, Event, EventInvite, Notification, Person, Connection, Interaction, User, delete_user_account


class DeletesWholeAccount:
    """Deleting any part of an account removes the user and their profile."""

    def delete_model(self, request, obj):
        account = Account.objects.filter(**{self.account_lookup: obj}).select_related("user").first()
        if account:
            delete_user_account(account.user)
        else:
            super().delete_model(request, obj)

    def delete_queryset(self, request, queryset):
        for obj in queryset:
            self.delete_model(request, obj)


class AccountUserAdmin(DeletesWholeAccount, UserAdmin):
    account_lookup = "user"


class PersonAdmin(DeletesWholeAccount, admin.ModelAdmin):
    account_lookup = "person"


admin.site.unregister(User)
admin.site.register(User, AccountUserAdmin)

admin.site.register(Event)
admin.site.register(EventInvite)
admin.site.register(Notification)
admin.site.register(Person, PersonAdmin)
admin.site.register(Connection)
admin.site.register(Interaction)


@admin.register(Account)
class AccountAdmin(DeletesWholeAccount, admin.ModelAdmin):
    account_lookup = "pk"
    list_display = ("user", "suspended")
    list_filter = ("suspended",)
    search_fields = ("user__email", "user__first_name", "user__last_name")
    fields = ("user", "suspended", "terms_version", "terms_accepted_at")
    readonly_fields = ("user", "terms_version", "terms_accepted_at")

    def has_add_permission(self, request):
        return False


@admin.register(Report)
class ReportAdmin(admin.ModelAdmin):
    list_display = ("id", "reason", "reported", "reporter", "created_at", "resolved")
    list_filter = ("resolved", "reason")
    readonly_fields = ("reporter", "reported", "reason", "content", "photo", "created_at")

    def has_add_permission(self, request):
        return False


@admin.register(ContactPhoto)
class ContactPhotoAdmin(admin.ModelAdmin):
    list_display = ("id", "uploader", "contact", "created_at")
    list_select_related = ("uploader", "contact")
    search_fields = ("uploader__account__user__email", "uploader__first_name", "uploader__last_name")
    readonly_fields = ("uploader", "contact", "image", "created_at")

    def has_add_permission(self, request):
        return False
