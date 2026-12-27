import os

# Loaded automatically because the process starts in this directory.
# Access lines are every request that reached gunicorn. A profile-photo
# attempt with no access line was stopped by Cloudflare or Render's proxy
# before Django.
workers = int(os.environ.get("WEB_CONCURRENCY", "2"))
timeout = 30

accesslog = "-"
errorlog = "-"
access_log_format = '%(t)s %(m)s %(U)s %(s)s %(b)s %(M)sms cf=%({cf-ray}i)s cl=%({content-length}i)s'
