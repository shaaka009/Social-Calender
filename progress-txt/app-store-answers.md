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
| Location | Coarse Location | City chosen on the profile |
| Contacts | Contacts | Contacts the user adds and their connections |
| User Content | Photos or Videos | Profile and contact photos |
| User Content | Other User Content | Notes, interactions, events, tags, social links, reports |
| Identifiers | User ID | Account ID |
| Other Data | Other Data Types | Birthday, organization, time zone |

Leave everything else unselected. The app has no ads, analytics, crash reporting, payments, or device location.

Judgment calls:

- **Address book matching.** Emails are sent for matching and not stored. Apple doesn't count data used only to serve a request in real time, but Contacts is declared anyway.
- **Signup birth date.** Checked and discarded, so it isn't declared. The optional profile birthday is.
- **Server logs.** Operational logs with no analytics use. Declare Diagnostics only if crash reporting is added.
- **Search History.** Searches aren't stored.

## Age rating

Answer in App Information → Age Ratings.

| Question | Answer | Why |
|---|---|---|
| Parental Controls | No | |
| Age Assurance | No | A self-entered birth date isn't one of Apple's examples. |
| Unrestricted Web Access | No | Only fixed legal pages open in the app. Other links open outside it. |
| User-Generated Content | Yes | Profiles are searchable and users share notes. |
| Messaging and Chat | Yes | No chat, but two people can write to each other in shared notes. |
| Shared Location | Yes | Connections see the chosen city. Apple includes approximate location. |
| Social Media | No | No feed, likes, or reshares. Content stays between two connected people. |
| Advertising | No | |
| Dating and Relationships | No | The app is for people the user already knows. |
| All content questions | None | The app itself supplies no mature, medical, violent, or gambling content. |

Under Age Categories and Override, choose **Override to Higher Age Rating → 18+** to match the terms. The "Yes" answers above are the cautious reading and don't change the final 18+ rating.

## App Review notes

Provide a verified demo account that already has one accepted connection and a shared interaction.

> Social Calendar is a personal contacts and calendar app for adults 18+. Users can report or block another user from that person's contact page or from a received connection request, and report a shared interaction from its edit screen. Blocked people are listed in Settings → Blocked people. Names and shared notes pass through a content filter. Reports go to support@join-social.com. Delete an account in Settings → Delete Account.
