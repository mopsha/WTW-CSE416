# Release checklist

How to get an iOS build from `main` to App Review. Record each build and every answer from Apple in the
submission log in [app-store.md](app-store.md).

## 1. Before building

- [ ] Every PR meant for this release is merged, and the latest CI run on `main` passed, including
      "Deploy backend to wtw-dev". The backend deploys on merge, so it is already live before any build.
- [ ] `app.json` is right for the release:
  - [ ] `version` is the version being submitted. Build numbers come from EAS (`autoIncrement`), so don't
        set `ios.buildNumber` by hand.
  - [ ] `ios.bundleIdentifier` is `edu.stonybrook.wtw`.
  - [ ] `ios.config.usesNonExemptEncryption` is `false`.
  - [ ] `ios.privacyManifests` lists every required-reason API the app and its libraries use.
  - [ ] `supportsTablet` is `false` (decided: iPhone only).
  - [ ] Each purpose string (location, photo library) says why WTW asks.
- [ ] The EAS `production` environment has only public values: `EXPO_PUBLIC_SUPABASE_URL`,
      `EXPO_PUBLIC_SUPABASE_ANON_KEY` and the optional `EXPO_PUBLIC_*` flags. Anything named
      `EXPO_PUBLIC_*` ends up inside the app, so no secret may ever go there. Check with
      `npx eas-cli env:list production`.
- [ ] Apple and Google sign-in flags stay unset until Apple token revocation ships
      (see [app-store.md](app-store.md)).

## 2. Build and upload

```bash
npx eas-cli@latest build --platform ios --profile production
```

- If EAS asks you to sign in to Apple, do it in your own terminal. It syncs capabilities such as Sign In
  with Apple to the provisioning profile.
- When the build finishes, send it to App Store Connect:

```bash
npx eas-cli@latest submit --platform ios --profile production --id <build-id>
```

- Wait for Apple's email that the build is processed (usually 10–30 minutes), then add it to TestFlight
  testing.
- Add the build to the submission log.

## 3. Test on a physical iPhone

Install from TestFlight on a real iPhone, not the simulator. Use the review account plus a second account.

- [ ] Sign in to the review account with the password, exactly as the review notes say.
- [ ] Follow the five review-note steps word for word. Each one matches what's on screen.
- [ ] Full loop with two accounts: create a Pick, both swipe, Results, vote, winner, RSVP.
- [ ] Friends, groups, a Hang post, history and Discover open and load.
- [ ] Report and block a person from a profile, a message and a group member list.
- [ ] Deny location, then deny notifications. The app still works, and Settings explains how to turn them
      on.
- [ ] Turn on airplane mode mid-flow. Errors show a retry, and nothing spins forever.
- [ ] Delete a disposable account. It signs out, and the account can't sign back in.
- [ ] Legal links (Terms, Privacy Policy) open from sign-up and from Settings.
- [ ] Take the final screenshots from this build if the screens changed.

## 4. Submit in App Store Connect

- [ ] Create the new version (or open it) and attach the tested build.
- [ ] Paste the review notes from [app-store.md](app-store.md). Put the review email and password in
      Sign-in Information.
- [ ] Reset the review account's demo data the day before.
- [ ] Check Age Rating (13+), privacy labels, What's New text, screenshots and support URL.
- [ ] Choose **Manually release this version**.
- [ ] Submit for review, and log the date and build number.

## 5. During and after review

- If Apple asks a question: Alan answers how the app works, Razin answers safety and moderation.
- If Apple rejects: follow "If Apple rejects a build" in [app-store.md](app-store.md).
- When approved: release only when the team agrees. Log the release date.
- Never use an over-the-air update to change what the reviewer saw.
