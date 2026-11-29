# App Store

Release owner: Mike. App questions during review: Alan. Safety and moderation questions: Razin.

|               |                                                                           |
| ------------- | ------------------------------------------------------------------------- |
| App           | WTW: What's the Word?                                                     |
| Listing       | https://apps.apple.com/us/app/wtw-whats-the-word/id6829039300             |
| Bundle ID     | `edu.stonybrook.wtw`                                                      |
| Build profile | `production` in `eas.json` (build numbers come from EAS, `autoIncrement`) |
| Release       | Manual: an approved version goes live only when the team agrees           |

The steps for building, testing and submitting are in [release-checklist.md](release-checklist.md). How the
review account is set up is in [app-review.md](app-review.md).

## Review notes

Paste this into App Store Connect > App Review Information > Notes. The email and password go in the
Sign-in Information fields, never in this file. (About 130 words.)

> WTW helps a group of friends pick one place to go. Everyone privately swipes the same options, and WTW
> ranks them and names a winner.
>
> 1. Tap Log In, then "Log in with a password instead", and enter the review email and password.
> 2. On the Picks tab, open the "Friday Dinner Crew" Pick that is already in progress.
> 3. Swipe Yes, Maybe or No on each place.
> 4. Results show the top three and why. Vote for one to see the winner.
> 5. On the winner, RSVP Going.
>
> Report and block are under "…" on any person, message or group member. Delete account is on the Profile
> tab. Location and notifications are optional; the app works if both are denied.

**To confirm before pasting (Alan):** steps 2–4 depend on the demo Pick's state. Run them on the
submitted build with the reset demo data, and reword any step that doesn't match what the reviewer sees.

Before each submission, check every step on the build being submitted, and reset the review account's demo
data (friend Alex Rivera, the "Friday Dinner Crew" group with messages, an open Pick with no deadline). If
the reviewer deleted the account, follow [app-review.md](app-review.md) again.

## App Store Connect settings to keep right

- **Age rating.** The Terms require users to be 13 or older, so the age rating must not be 4+. Set it to
  13+ in Age Rating before submitting 1.1.0.
- **Privacy labels.** Must match [privacy-inventory.md](privacy-inventory.md). Profile photos (#49) add
  Photos. If contact invitations (#98) ship, they read one contact on the phone and upload nothing, so no
  Contacts label is needed; recheck when it merges.
- **Sign in with Apple** is built but turned off. Guideline 4.8 only applies once Google sign-in is shown on
  iOS, and both stay off until account deletion also revokes the Apple token (guideline 5.1.1(v)).
- **Export compliance.** `usesNonExemptEncryption` is `false` in `app.json`.
- **Never** change what the reviewer saw with an over-the-air update. Native or behavior changes need a new
  build and a new submission.

## Submission log

Add a row for every build that goes to App Store Connect, and every answer from Apple.

| Date       | Version (build) | Commit    | What happened                                                                                            |
| ---------- | --------------- | --------- | -------------------------------------------------------------------------------------------------------- |
| 2026-11-13 | 1.0.0 (10)      | `ba65070` | Submitted for review with the review account and notes. Approved and released the same day.              |
| 2026-11-16 | 1.1.0 (11)      | `da4bbc7` | Uploaded to TestFlight. Not submitted for review.                                                        |
| 2026-11-18 | 1.1.0 (12)      | `11eb9d6` | Uploaded to TestFlight. Not submitted for review.                                                        |
| 2026-11-24 | 1.1.0 (13)      | `8c24d66` | Build failed: the provisioning profile had no Sign In with Apple capability. EAS synced it for build 14. |
| 2026-11-24 | 1.1.0 (14)      | `8c24d66` | Built and sent to App Store Connect.                                                                     |
| 2026-11-28 | 1.1.0 (15)      | `1d12f2d` | Built and sent to App Store Connect. Includes #91, #96, #99.                                             |

1.1.0 has not been submitted for review yet. #94, #97 and #100 merged after build 15, so the next build
includes them.

## If Apple rejects a build

1. Copy the exact guideline and Apple's message into the submission log.
2. Assign the fix the same day, with a PR that names the guideline.
3. Build, test on a phone, submit, and reply briefly in the Resolution Center saying what changed.
4. Log the resubmission.
