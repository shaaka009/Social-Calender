from django.urls import path
from rest_framework.routers import DefaultRouter
from rest_framework_simplejwt.views import TokenRefreshView

from . import views


router = DefaultRouter()
router.register("connections", views.ConnectionViewSet, basename="connection")
router.register("users/search", views.UserSearchViewSet, basename="user-search")
router.register("interactions", views.InteractionViewSet, basename="interaction")
router.register("events", views.EventViewSet, basename="event")
router.register("blocks", views.BlockViewSet, basename="block")
router.register("tags", views.TagViewSet, basename="tag")

urlpatterns = [
    path("healthz/", views.healthz, name="healthz"),
    path("signup/", views.signup, name="signup"),
    path("verify-email/", views.verify_email, name="verify_email"),
    path("verify-email/resend/", views.resend_verification_email, name="resend_verification_email"),
    path("login-email/change/request/", views.request_login_email_change, name="request_login_email_change"),
    path("login-email/change/verify/", views.verify_login_email_change, name="verify_login_email_change"),
    path("signin/", views.signin, name="signin"),
    path("signout/", views.signout, name="signout"),
    path("push-devices/", views.register_push_device, name="push_devices"),
    path("user/", views.get_user, name="get_user"),
    path("token/refresh/", TokenRefreshView.as_view(), name="token_refresh"),
    path("password-reset/", views.password_reset, name="password_reset"),
    path("password-reset/<str:uid>/<str:token>/", views.password_reset_confirm, name="password_reset_confirm"),
    path("reports/", views.ReportAPIView.as_view(), name="report"),
    path("users/match/", views.UserMatchAPIView.as_view(), name="user-match"),
    path("dashboard/", views.DashboardAPIView.as_view(), name="dashboard"),
    path("profile/", views.UserProfileAPIView.as_view(), name="user_profile"),
    path("account/change-password/", views.ChangePasswordAPIView.as_view(), name="change_password"),
    path("account/delete/", views.DeleteAccountAPIView.as_view(), name="delete_account"),
] + router.urls
