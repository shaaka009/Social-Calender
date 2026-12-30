from django.contrib import admin
from .models import Account, Report, Event, Notification, Person, Connection, Interaction

admin.site.register(Event)
admin.site.register(Notification)
admin.site.register(Person)
admin.site.register(Connection)
admin.site.register(Interaction)


@admin.register(Account)
class AccountAdmin(admin.ModelAdmin):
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
