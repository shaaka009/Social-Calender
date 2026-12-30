# Moderation procedure

Written December 30, 2026. Akaash Mahinth handles all reports and support alone. This is an operating checklist. Have a lawyer review the child safety and image removal sections before launch.

Keep the moderation log outside this repository, which is public. Record the date, report number, decision, and action. Never put images in the log.

## Deadlines

| What | Deadline |
|---|---|
| Review any report | Within 24 hours |
| Remove a nonconsensual intimate image | As soon as possible, within 48 hours |
| Report child sexual abuse material to NCMEC | As soon as reasonably possible, the same day |
| Credible threat to someone's life | Call 911 or local police immediately |

Check `support@join-social.com` and the open reports at least once a day, weekends included. Turn on phone notifications for that inbox. Plan how you'll keep checking during travel or time off.

## Reviewing a report

1. Open Reports in the ops console, or in Django admin. Read the saved content first and open the photo only if needed.
2. Decide whether it breaks the [rules of conduct](https://join-social.com/terms#conduct).
3. Act:
   - **No violation:** mark resolved.
   - **Minor or first offense** (spam, rude language): remove the content and warn the user by email.
   - **Serious or repeated** (threats, stalking, hate, sexual content, impersonation, scams): remove the content and suspend the account.
4. Log the decision and mark the report resolved.
5. If the reporter emailed, tell them it was reviewed. Don't share details about the other account, and never tell the reported user who reported them.

Look only at what you need. Don't browse private notes or galleries unrelated to the report.

### How to act

- **Suspend:** use Suspend account on the report, or uncheck `is_active`. This signs the user out. Use the console or admin, since raw SQL skips suspension.
- **Remove profile text:** clear the field in the ops console.
- **Remove a profile photo:** clear it on the Person in Django admin.
- **Remove a shared interaction note:** clear the interaction's `notes` field in Django admin or the console's Data tab. Deleting the row also erases the reporter's private note.
- **Remove an event or gallery photo:** delete the row in Django admin or the console's Data tab.
- **Under 18:** delete the account, unless it's needed as evidence.
- **Appeals:** reread the report and reply. Lift the suspension if it was a mistake.

## Child sexual abuse material

This covers sexual images of minors, including AI-generated ones, and grooming or trafficking of a minor (18 U.S.C. § 2258A).

1. **Stop looking.** View only enough to recognize it.
2. **Suspend the account** right away. Don't delete it, don't warn the user, and don't tell them why.
3. **Don't copy it.** No downloads, screenshots, forwards, or email attachments. If someone emailed it, don't forward it, and tell NCMEC how you received it.
4. **Report to NCMEC's CyberTipline** at https://report.cybertip.org/, or through the provider reporting account if registered. Include the account email, name, signup date, upload and report times with time zone, and how it came to light. The app doesn't log IP addresses.
5. **Remove it from view.** The evidence copy on the report stays in private storage. If there's no report copy, take the content out of other users' reach without destroying it.
6. **Preserve for one year** from the NCMEC report: the content, the account details, and related records. Keep the account suspended for that period so it can't be deleted from the app.
7. Log the NCMEC report number and the date the year ends. After that, delete the material and the account unless law enforcement or a lawyer says to keep it.

If a child appears to be in immediate danger, call 911 as well.

## Nonconsensual intimate images

Follow the TAKE IT DOWN Act process (47 U.S.C. § 223a) for every request, including edited and AI-generated images.

1. Note when the request arrived. The 48 hours start then.
2. A complete request has a signature, enough information to find the image, a good-faith statement that it was shared without consent, and contact details. If something is missing, ask right away. Remove clearly abusive images anyway.
3. If the person shown may be a minor, follow the child safety section instead.
4. Delete the image and suspend the uploader.
5. Check the uploader's other photos for identical copies and delete those too.
6. Confirm removal to the requester and log the time.

Treat an in-app report of an intimate image the same way, without waiting for an email.

## Retention

- Delete resolved reports within one year. Reports store only their creation date, so once a month delete resolved reports older than 11 months in the ops console's Data tab or admin.
- Keep a report longer only for a legal hold, an open investigation, or an ongoing safety issue, and note why.
- Delete support email threads two years after they end.

## Before launch

- Confirm a test report reaches the support inbox.
- Register with NCMEC as an electronic service provider (https://esp.ncmec.org/).
- Decide with a lawyer whether shared photo galleries need automated screening, such as PhotoDNA or Thorn's Safer. Adding one means updating the privacy policy.
- Consider registering a DMCA agent with the US Copyright Office.
- Make sure the ops console can show and remove reported gallery photos and event invitations once those ship.
