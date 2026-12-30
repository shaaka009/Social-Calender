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

### Reported gallery photos

A photo report has a `gallery_photo` entry in its content, with the photo's id, the uploader's person id, and the upload time in UTC. The photo on the report is a copy of the reported photo. Other reports carry the reported person's profile photo there instead.

Reporting removes the photo from the gallery for both people at once, so there's nothing left to take down. The copy on the report is the only one. It can't be restored to the gallery, even when there's no violation. Photos aren't screened automatically.

### How to act

- **Suspend:** use Suspend account on the report, or uncheck `is_active`. This signs the user out and hides their gallery photos, hosted events, and place on event guest lists from other people while keeping the data. Use the console or admin, since raw SQL skips suspension.
- **Remove profile text:** clear the field in the ops console.
- **Remove a profile photo:** clear it on the Person in Django admin.
- **Remove a shared interaction note:** clear the interaction's `notes` field in Django admin or the console's Data tab. Deleting the row also erases the reporter's private note.
- **Remove an event:** delete the row in Django admin or the console's Data tab.
- **Remove a gallery photo:** delete it under Contact photos in Django admin, or in the console's Data tab if the console uses Django to delete. Search by the uploader's email in admin to find their other photos. Deleting through Django also deletes the stored file. Raw SQL leaves the file behind.
- **Under 18:** delete the account, unless it's needed as evidence.
- **Appeals:** reread the report and reply. Lift the suspension if it was a mistake.

## Child sexual abuse material

This covers sexual images of minors, including AI-generated ones, and grooming or trafficking of a minor (18 U.S.C. § 2258A).

1. **Stop looking.** View only enough to recognize it.
2. **Suspend the account** right away. Don't delete it, don't warn the user, and don't tell them why.
3. **Don't copy it.** No downloads, screenshots, forwards, or email attachments. If someone emailed it, don't forward it, and tell NCMEC how you received it.
4. **Report to NCMEC's CyberTipline** at https://report.cybertip.org/, or through the provider reporting account if registered. Include the account email, name, signup date, upload and report times with time zone, and how it came to light. The app doesn't log IP addresses.
5. **Remove it from view.** A reported gallery photo is already out of the gallery, and its evidence copy stays on the report in private storage. If there's no report copy, suspend the uploader, which hides their gallery photos without destroying them.
6. **Preserve for one year** from the NCMEC report: the content, the account details, and related records. Keep the account suspended for that period so it can't be deleted from the app.
7. Log the NCMEC report number and the date the year ends. After that, delete the material and the account unless law enforcement or a lawyer says to keep it.

If a child appears to be in immediate danger, call 911 as well.

## Nonconsensual intimate images

Follow the TAKE IT DOWN Act process (47 U.S.C. § 223a) for every request, including edited and AI-generated images.

1. Note when the request arrived. The 48 hours start then.
2. A complete request has a signature, enough information to find the image, a good-faith statement that it was shared without consent, and contact details. If something is missing, ask right away. Remove clearly abusive images anyway.
3. If the person shown may be a minor, follow the child safety section instead.
4. Suspend the uploader and delete the image. A photo reported in the app is already gone from the gallery.
5. Search Contact photos in Django admin for the uploader's email, check their profile photo too, and delete identical copies.
6. Confirm removal to the requester and log the time.

Treat an in-app report of an intimate image the same way, without waiting for an email.

## Retention

- Delete resolved reports within one year. Reports store only their creation date, so once a month delete resolved reports older than 11 months in Django admin, or in the console's Data tab if it uses Django to delete. That also deletes their photo copies.
- Keep a report longer only for a legal hold, an open investigation, or an ongoing safety issue, and note why.
- Delete support email threads two years after they end.

## Before launch

- Confirm a test report reaches the support inbox.
- Register with NCMEC as an electronic service provider (https://esp.ncmec.org/).
- Galleries launch without automated screening. Ask a lawyer whether that holds, or whether to add a service such as PhotoDNA or Thorn's Safer. Adding one means updating the privacy policy.
- Consider registering a DMCA agent with the US Copyright Office.
- Make sure the ops console shows `gallery_photo` details and the photo copy on reports, and can handle event invitations. Check that deleting a photo or report there goes through Django, so the stored file goes too.
