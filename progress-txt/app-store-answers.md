# App Store privacy and age rating answers

Draft for App Store Connect, written December 30, 2026. Check it against the build being submitted.

## Availability

Under Pricing and Availability, select the United States only.

## App Privacy

- Privacy Policy URL: `https://join-social.com/privacy`
- Do you or your third-party partners collect data from this app? **Yes**

For every type below answer: purpose **App Functionality**, linked to the user **Yes**, used for tracking **No**.

| Category | Data type | What it covers |
|---|---|---|
| Contact Info | Name | First and last name |
| Contact Info | Email Address | Sign-in and contact email |
| Contact Info | Phone Number | Optional profile phone |
| Location | Coarse Location | City chosen on the profile, shown on connections' maps |
| Contacts | Contacts | Contacts the user adds and their connections |
| User Content | Photos or Videos | Profile and contact photos, private and shared photo galleries |
| User Content | Other User Content | Private and shared notes, interactions, events, invitations and guest lists, tags, social links, reports |
| Identifiers | User ID | Account ID |
| Identifiers | Device ID | Push token for notifications |
| Other Data | Other Data Types | Birthday, organization, time zone, notification preferences |

These answers cover private notes, event invites, the contacts map, photo galleries, and push notifications. Leave everything else unselected. The app has no ads, analytics, crash reporting, payments, or device location.

Judgment calls:

- **Address book matching.** Emails are sent for matching and not stored. Apple doesn't count data used only to serve a request in real time, but Contacts is declared anyway.
- **Signup birth date.** Checked and discarded, so it isn't declared. The optional profile birthday is.
- **Server logs.** Operational logs with no analytics use. Declare Diagnostics only if crash reporting is added.
- **Push token.** Declared as Device ID as the cautious reading, since it is stored with the account.
- **Search History.** Searches aren't stored.

## Age rating

Answer in App Information → Age Ratings.

| Question | Answer | Why |
|---|---|---|
| Parental Controls | No | |
| Age Assurance | No | A self-entered birth date isn't one of Apple's examples. |
| Unrestricted Web Access | No | Only fixed legal pages open in the app. Other links open outside it. |
| User-Generated Content | Yes | Profiles are searchable and users share notes and photos. |
| Messaging and Chat | Yes | No chat, but people can write to each other in shared notes and event invitations. |
| Shared Location | Yes | Connections see the chosen city on a map. Apple includes approximate location. |
| Social Media | No | No feed, likes, or reshares. Shared content reaches only connected people, apart from the names and photos guests see on an event they accepted. |
| Advertising | No | |
| Dating and Relationships | No | The app is for people the user already knows. |
| All content questions | None | The app itself supplies no mature, medical, violent, or gambling content. |

Under Age Categories and Override, choose **Override to Higher Age Rating → 18+** to match the terms. The "Yes" answers above are the cautious reading and don't change the final 18+ rating.

## App Review notes

Provide a verified demo account that already has one accepted connection, a shared interaction, and a gallery photo added by the other person, so the reviewer can see Report on a photo.

> Social Calendar is a personal contacts and calendar app for adults 18+. Users can report or block another user from the ••• menu at the top right of that person's contact page, of a received connection request, or next to another guest on an event they accepted, and report shared interactions, event invitations, and photos. Each pair of connected users has a photo gallery in the Gallery tab on the contact page that only those two can see. Either person can remove any photo in it, and reporting a photo the other person added removes it immediately. Blocked people are listed in Settings → Blocked people. Names and shared notes pass through a content filter. Reports go to support@join-social.com and are reviewed within 24 hours. Push notifications are optional and carry only reminders, event invitations, and connection requests, with no marketing. Turn them on from the prompt on Home or in Settings → Notifications, where each kind can be turned off. Delete an account in Settings → Delete Account.
