from django.core.cache import caches
from django.test import SimpleTestCase
from django.test.runner import DiscoverRunner


def _clear_all_caches():
    for cache in caches.all():
        cache.clear()


class ThrottleSafeTestRunner(DiscoverRunner):
    """Clear every cache before each test.

    DRF throttles keep request history in the cache, and the whole suite shares
    one process and one client IP, so without this the throttle limits leak
    across tests.
    """

    def setup_test_environment(self, **kwargs):
        super().setup_test_environment(**kwargs)
        self._original_pre_setup = SimpleTestCase._pre_setup
        original = self._original_pre_setup

        def _pre_setup(test_case):
            _clear_all_caches()
            original(test_case)

        SimpleTestCase._pre_setup = _pre_setup

    def teardown_test_environment(self, **kwargs):
        SimpleTestCase._pre_setup = self._original_pre_setup
        super().teardown_test_environment(**kwargs)
