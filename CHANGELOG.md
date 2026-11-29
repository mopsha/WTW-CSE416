# Changelog

All notable changes to WTW — What's the Word? are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

Pull request numbers (like #85) refer to pull requests merged into `main` on GitHub.
Some changes need both a server update and a new app build. Server changes reach everyone
when they are deployed. App changes reach people when they install a new build.

## [Unreleased]

Merged into `main` after 1.1.0 build 15. Not in any build yet. The server parts of #94 and
#97 are already live.

### Activity and notifications

- Activity is redesigned like a social feed, with avatars, clear messages and times such as
  "2h ago" (#94, including #95).
- New activity for friend requests, accepted friend requests and Hang RSVPs. RSVPs to the
  same Hang are grouped into one entry that moves back to the top when someone new answers
  (#94).
- Fewer duplicate, outdated or irrelevant notifications. Adding someone to a draft Pick
  stays in the app instead of sending a push, and the extra "results are in" alert on your
  own phone is gone (#94).
- Reminders follow a Pick's new time when it is rescheduled (#94).
- If you leave a group, block someone or they delete their account, related notifications
  stop opening private screens (#94).
- If older activity fails to load, what is already shown stays, with a Retry button (#94).

### Discover

- Search Discover around any city, neighborhood or address, without turning on location
  (#97).
- A place you chose by hand is kept if GPS fails (#97).

### Look and feel

- A soft periwinkle accent on a few highlights: the Home empty state, the For You sparkle,
  the Pick winner label and Past Moves. Coral stays the main color for buttons (#100).

## [1.1.0] — in TestFlight

Builds uploaded to App Store Connect and TestFlight: build 11 (Nov 16), build 12 (Nov 18),
build 14 (Nov 24, `main` 8c24d66, through #85) and build 15 (Nov 28, `main` 1d12f2d,
through #99). 1.1.0 has not been submitted for App Review yet. Changes since 1.0.0:

### Sign-in and accounts

- Log in with your username or email and a password. "Forgot password? Email me a code"
  is the fallback. Sign Up still confirms your email with a 6-digit code (#85).
- The welcome screen suggests a username from your name, checks it as you type and offers
  a free alternative if it is taken (#85).
- Logging in with an email that has no account now says so plainly and points to Sign Up
  (#99).
- A first-run intro carousel before sign-in, and onboarding shown one idea per screen.
  The app asks for location and notifications only when you tap (#62).
- Join and invite links ask "Join this Pick?" or "Accept this invite?" before doing
  anything, so a link or QR code can't add you without a tap (#65).

### Taste and onboarding

- Onboarding plays short animated scenes and includes a practice swipe deck that fills in
  your preferences for you (#73).
- Picks learn your taste from your swipes, votes and winners, including Google places,
  and show a "Matches your taste" badge (#75, #78).

### Picks

- New Pick is redesigned with native grouped settings and a separate location editor
  (#70).
- Optional scheduled Picks: propose a time, friends answer Yes, Maybe or Can't, and only
  people who are available vote (#72). Ships turned off and is switched on from the server.
- After a scheduled Pick, people can suggest another time and the host can accept it
  without redoing the vote (#76). Ships turned off and is switched on from the server.
- The swipe timer now starts when the host starts the Pick, not when it was created (#79).
- City search results show the city's name (#79).
- If an area has no places, Start widens the search automatically, up to 50 km, and
  says so plainly if there are still none (#80).
- Guests can leave a Pick from the lobby or waiting screen. The round no longer waits for
  them (#80).
- Friendlier error messages and invite text in the Pick flow (#80).
- The results screen is redesigned, with a native date and time picker, quick presets
  and clearer RSVPs (#58).

### Hang

- Hang planning is redesigned with quick times and invites to several friends and groups
  at once (#81).
- Hang cards show who's going, with attendee photos that open their profiles (#81, #96).
- Fixed a crash in the Hang feed while someone's account was being deleted (#91).

### Discover

- New filters and sorting: price, minimum rating, Open now, distance, cuisine and
  activity type, sorted by Recommended, Nearest, Highest rated or Most reviewed (#60).
- The price filter applies only to food and matches the exact price level you pick (#82).
- Filters now search Google again instead of trimming the same popular list (#82).
- Discover uses your device location instead of always using Stony Brook (#82).
- Photos load only when their card is on screen, which uses far fewer Google requests
  (#71).

### Groups, friends and profiles

- Group Details opens with native navigation and back-swipe, and shows a member preview
  (#59).
- Profiles have a compact header and favorites that fit any screen size (#96).

### Look, feel and accessibility

- New app icon and splash screen (#64, #88).
- Decorative emoji replaced with simple icons and the app logo (#84).
- Skeleton loading screens and image placeholders instead of spinners (#63).
- Saving favorites and RSVPs updates right away, and removing a saved place can be undone
  (#67).
- Tighter spacing across Home, History, Friends, Profile and Discover (#69).
- Larger touch targets, better sheets, keyboard handling and Reduce Motion support (#66).
- Double taps can't create duplicates, and refreshes never show another account's data
  (#61).

### Security

- Fixes from a security audit: links ask before joining, the place website button opens
  only secure (https) links, and other small hardening (#65).

## [1.0.0] — 2026-11-13

Build 10 (`main` ba65070). Submitted, approved and live on the App Store the same day:
<https://apps.apple.com/us/app/wtw-whats-the-word/id6829039300>

### Features by functional requirement

- **FR-01 Account and profile:** sign up and log in with a 6-digit email code, choose a
  name and unique username, edit your profile (name, username, favorites, optional
  birthday with no year, profile photo), sign out and delete your account (#5, #22, #33,
  #49, #51, #54).
- **FR-02 Preference survey:** a short survey during onboarding that you can edit later
  from your profile. Your answers stay private (#5, #35).
- **FR-03 Friends:** find friends by username, send, accept or decline requests,
  unfriend, block, and share your profile link (#24, #34, #44, #51).
- **FR-04 Groups:** create, rename and delete a group, invite members (they accept
  first), remove members or leave. Each group has a chat and a list of Group Ideas (#30,
  #35, #42, #55).
- **FR-05 Pick for friends or a group:** start a Pick from a saved group, or invite
  friends with a code or link from the lobby. A Hang can turn into a Pick for everyone
  who's down (#27, #30, #35).
- **FR-06 Pick settings:** Food, Activities, both or Custom options, a map pin, radius,
  price and Open now (#16, #26, #27, #52, #53).
- **FR-07 Nearby places:** each Pick builds a limited deck of live Google places near the
  chosen spot, with Stony Brook places as a fallback (#16, #26, #48).
- **FR-08 Joining:** join with a code or a WTW invite link. Links expire and can be
  revoked, and repeated wrong codes are blocked (#17, #34).
- **FR-09 Swiping:** one answer per place, and you can go back and change your answers
  (#2, #13, #14).
- **FR-10 Saved progress:** answers are saved on the server, so you can close the app
  and pick up where you left off (#12, #14).
- **FR-11 Hidden answers:** during swiping, people see only how many have finished, never
  what others chose (#14, #35).
- **FR-12 Closing:** the round closes when everyone finishes, when the host closes it,
  or when the timer runs out (#4, #13, #16).
- **FR-13 Ranking:** the same answers always give the same scores, and the top three go
  to a vote (#1, #13).
- **FR-14 Reasons:** each finalist gets a plain-language reason with no numbers (#13).
- **FR-15 Final vote:** vote for one of the three finalists and change your vote until
  it closes (#4, #13, #14).
- **FR-16 Winner:** ties are broken by rank, so there is always one winner, and it is
  saved (#4, #13).
- **FR-17 Discover:** up to 20 nearby places with photos, ratings and specific labels,
  ranked by popularity, rating and your survey. Save places you like (#25, #26, #37,
  #39, #40).
- **FR-18 History:** your past Picks with the winner, finalists and who went, a Recent
  Picks list on the Picks tab, Pick again, and Past Moves on your profile (#35, #42, #56).

### Also in 1.0.0

- **Hang ("Who's down"):** post a plan and see which friends and groups are in (#27,
  #35, #50).
- **Messaging:** group chats and direct messages between friends (#42, #55).
- **Plans:** set a time for the winner, RSVP, and answer "Did you go?" afterwards (#31,
  #35).
- **Notifications:** push and in-app notifications for invites, messages, Picks and
  deadline reminders (#31).
- **Look:** a dark design with WTW branding throughout (#41, #43, #47).

### Safety and privacy

- **Report and block:** report or block someone from Pick screens, chats, individual
  messages, profiles, group member lists and profile photos (#34, #44, #57).
- **Moderation:** reports go to a moderation queue for review, and a reported photo can
  be removed. Custom Pick options pass a text filter (#34, #57).
- **Account deletion:** delete your account in Settings. Your profile, photos and owned
  content are removed (#33, #35, #49).
- **Data access rules:** every table has row-level security, so people can only read what
  they're allowed to see. Writes go through the app's server (#5, #35).
- **Rate limits:** limits on wrong join codes, Pick creation and refresh, Discover
  requests, username lookups and Google calls (#26, #34, #35, #51).
- **Legal pages:** Privacy Policy, Terms of Use and Support are linked from sign-up and
  Settings. Signing up means agreeing to the Terms and being 13 or older (#45).
- **App Review:** a password sign-in for one review account only, so Apple's reviewer
  can log in (#46).

## Known issues

- **Older builds show new notification types as a placeholder.** On 1.0.0 and 1.1.0 up to
  build 15, friend requests, accepted friend requests and Hang RSVPs appear in the inbox
  as "WTW — Something happened." The next build shows them properly.
- **Apple and Google sign-in are off.** They are built (#85) but stay hidden until
  deleting an account also revokes Apple's sign-in token.
- **Contact invitations are not in the app yet.** Inviting friends from your contacts is
  still waiting on testing on real iPhone and Android devices.
- **Scheduled Picks and time suggestions need 1.1.0.** If they are switched on, people
  still on 1.0.0 can't answer availability or RSVP to scheduled Picks.
- **Profile photo uploads are off in production.** The feature shipped (#49), but uploads stay
  off until photo moderation is turned on (`moderation_ready` in the photo moderation settings).
- **Picking individual friends.** A Pick can't be sent to chosen friends from the New
  Pick screen. Use a group, or share the lobby's code or link.
- **Refresh in the lobby.** The deck can be refreshed only while swiping, and doing so
  clears everyone's answers. The team has not decided whether this should change.
