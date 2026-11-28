from rest_framework.views import exception_handler


def api_exception_handler(exc, context):
    """DRF's default handler, plus a `message` copied from `detail`.

    The app shows `data.message` for errors, while DRF's own errors (throttling,
    parse errors, 401/403/405) only carry `detail`.
    """
    response = exception_handler(exc, context)
    if response is None:
        return response
    data = response.data
    if isinstance(data, dict) and "message" not in data and "detail" in data:
        data["message"] = str(data["detail"])
    return response
