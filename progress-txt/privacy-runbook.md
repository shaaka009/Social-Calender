# Breach and privacy request runbook

Written December 30, 2026 for a US launch. This is an operating checklist. Ask a lawyer before deciding whether a breach must be reported or a request can be refused.

Keep incident and request records outside this repository, which is public.

## Privacy requests

Requests arrive at `support@join-social.com`. Handle them for every user, whether or not a state law applies.

1. **Log it.** Record the date received, the requester, and what they asked.
2. **Acknowledge** within a few days.
3. **Verify.** Reply only to the account's sign-in email and ask the requester to confirm from it. Never ask for a password. If they can't reach that inbox, don't release data.
4. **Finish within 30 days.** Most US state privacy laws allow 45.
5. **Close the log** with the outcome and date.

### What to do

| Request | Action |
|---|---|
| Copy of data | Run the export below and send the file to the sign-in email. |
| Correction | Point to Edit Profile and Settings → Account, or fix it in the ops console. |
| Deletion | Point to Settings → Delete Account. If they can't sign in, delete the account in the ops console or Django admin. |
| Sale or ad sharing | Explain that nothing is sold or shared for advertising. |
| Someone without an account | Ask a lawyer. Entries other users made are private to those users. |

### Exporting data

Run this on your own machine with the production `DATABASE_URL` and the R2 `AWS_*` variables set:

```bash
cd djangoproject
(umask 077; python manage.py export_user_data person@example.com > ~/export.json)
```

The export contains what that user can see in the app:

- Their own notes, tags, and nicknames. Private notes other people wrote about them are left out.
- Events include the invites they sent and received. Accepted invites list the other accepted guests under `guests`. A declined invite shows only the host, because declining ends access to the event. Invites from a suspended host are left out.
- Other app users appear by name only.
- `push_devices` lists the push tokens registered to them, and `profile` includes their notification preferences.
- Photos are embedded in the file. `gallery_photos` holds the gallery photos they uploaded and leaves out ones other people added. Each is about 0.4 MB, so a heavy user's export can be large.
- Blocks and reports made by other people are left out to protect those people. Review them by hand if the requester asks for everything.

Check the file before sending. If it's too large to email, use a link that expires and is limited to the recipient. Delete your copy afterward.

If a database backup is ever restored, repeat any deletions made since that backup.

## Security incidents

### 1. Record and contain (first hours)

Write down when and how you found out. Then, as needed:

- Save the Render logs before they expire (7 days on the Hobby plan).
- Rotate exposed secrets: `DJANGO_SECRET_KEY` (signs everyone out), the database password, R2 keys, `RESEND_API_KEY`, `EXPO_ACCESS_TOKEN`, the Apple push key, and provider passwords.
- To rotate `EXPO_ACCESS_TOKEN`, create a new token at expo.dev/settings/access-tokens, save it on both the API and the `social-calendar-reminders` cron in Render, then revoke the old one. Removing the variable stops all push notifications. Keep enhanced push security on.
- To rotate the Apple push key, run `npx eas-cli credentials -p ios` and replace the push notifications key, then revoke the old key in the Apple Developer account. Users' push tokens keep working. Check the next cron log for `InvalidCredentials`.
- After a forced sign-out, such as rotating `DJANGO_SECRET_KEY`, clear push devices so signed-out phones stop receiving notifications:

  ```bash
  cd djangoproject
  python manage.py shell -c "from accounts.models import PushDevice; PushDevice.objects.all().delete()"
  ```

  Phones register again when their owners sign in.
- Suspend or reset affected accounts in the ops console. Removing a password signs the user out and removes their push devices.
- Ship a fix, or suspend the service in Render if data is still leaking.
- Update the local `.env` after rotating anything.

### 2. Assess

Work out what was accessed, by whom, for how long, and whose data it was. The app holds names, emails, phone numbers, birthdays, cities, photos, notes, push tokens, and hashed passwords. Use profile cities and time zones to estimate which states are affected, and assume any state could be.

### 3. Decide on notice with a lawyer

- Every US state has a breach law, and each affected resident's state applies. Some deadlines are 30 days. Aim to notify within 30 days.
- Many states cover an email address together with a password. Notes may reveal health or other sensitive details that some states also cover.
- Several states also require notice to their attorney general above a threshold.
- Delaware (6 Del. C. § 12B-102): notify residents within 60 days of determining a breach, and the Attorney General no later than that if more than 500 Delaware residents are affected.
- If the FTC Health Breach Notification Rule or a similar rule could apply to health details in notes, ask about that too.

### 4. Notify

Say what happened and when, what data was involved, what you've done, what the person should do, and how to reach you. Send from the usual address and avoid asking people to click links to sign in.

### 5. Follow up

Write down the cause and the fix, and keep the record with the decision on notice.

## Preparation

- Turn on two-factor authentication for Render, Cloudflare, Resend, Expo, GitHub, Apple, Porkbun, and the support mailbox.
- Confirm the Render database is on a paid plan, since the free plan has no backups.
- Save the data processing terms for Render, Cloudflare, Resend, and Expo.
- Keep production credentials off shared machines and delete downloaded backups.
