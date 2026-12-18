# Loaded automatically because the process starts in this directory.
# Access lines are every request that reached gunicorn. A profile-photo
# attempt with no access line, and no "profile update arrived" line, was
# stopped by Cloudflare or Render's proxy before Django.
accesslog = "-"
errorlog = "-"
access_log_format = '%(t)s %(m)s %(U)s %(s)s %(b)s %(M)sms cf=%({cf-ray}i)s cl=%({content-length}i)s'
