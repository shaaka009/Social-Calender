from django.contrib import admin
from .models import Account, Event, Notification, Person, Connection, Interaction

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
    fields = ("user", "suspended")
    readonly_fields = ("user",)

    def has_add_permission(self, request):
        return False
