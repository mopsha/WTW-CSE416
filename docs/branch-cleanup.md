# Remote branch cleanup (proposal)

**This is a list for the team to approve. Nothing has been deleted.** Once everyone has
signed off, a repo admin can delete the approved branches on GitHub (or with
`git push origin --delete <branch>`). Each owner should confirm their own branches.

Snapshot taken 2026-11-29 after `git fetch --prune origin`; `origin/main` tip is from 2026-11-28.

Commands used:

```sh
git branch -r
git branch -r --merged origin/main
git branch -r --no-merged origin/main
gh pr list --state open --json number,headRefName
```

Excluded: `origin/main` (and `origin/HEAD`), and `josh/contacts-friend-discovery`, the
branch of open PR #98. No other open PR uses a remote branch.

"Merged" means the branch tip is an ancestor of `origin/main`, so deleting it loses no
commits. A branch squash-merged and then changed would show as unmerged instead.

## Not merged into main (1)

| Branch                    | Last commit | Last commit author | Open PR                          |
| ------------------------- | ----------- | ------------------ | -------------------------------- |
| `mike/razin-merge-helper` | 2026-10-20  | mike               | None (no PR ever opened from it) |

It holds two merge commits (`mike/m3-loop` into `razin/m3-security`, then into the helper)
from the Milestone 3 integration. Likely safe to delete, but Mike and Razin should confirm
nothing on it is still needed.

## Fully merged into main (98), proposed for deletion

None of these has an open PR.

| Branch                              | Last commit | Last commit author |
| ----------------------------------- | ----------- | ------------------ |
| `alan/smooth-sign-in`               | 2026-11-24  | Joshua Jacob       |
| `alan/taste-onboarding`             | 2026-11-16  | Joshua Jacob       |
| `codex/pr75-taste-learning-fixes`   | 2026-11-17  | Joshua Jacob       |
| `integ/m4`                          | 2026-11-01  | Joshua Jacob       |
| `josh/api-ci`                       | 2026-09-29  | Joshua Jacob       |
| `josh/app-icon-update`              | 2026-11-14  | Joshua Jacob       |
| `josh/availability-first-picks`     | 2026-11-16  | Joshua Jacob       |
| `josh/custom-hang`                  | 2026-10-28  | Joshua Jacob       |
| `josh/design-overhaul`              | 2026-11-04  | Joshua Jacob       |
| `josh/discover`                     | 2026-10-28  | Joshua Jacob       |
| `josh/discover-custom-location`     | 2026-11-28  | Joshua Jacob       |
| `josh/discover-filters-v2`          | 2026-11-14  | Joshua Jacob       |
| `josh/edit-profile-redesign`        | 2026-11-09  | Joshua Jacob       |
| `josh/fix-hang-null-feed`           | 2026-11-24  | Joshua Jacob       |
| `josh/group-chat-redesign`          | 2026-11-09  | Joshua Jacob       |
| `josh/group-details-polish`         | 2026-11-14  | Joshua Jacob       |
| `josh/group-ideas`                  | 2026-11-03  | Joshua Jacob       |
| `josh/hang-composer-redesign`       | 2026-11-19  | Joshua Jacob       |
| `josh/hang-plan-redesign`           | 2026-11-06  | Joshua Jacob       |
| `josh/hang-profile-ui-polish`       | 2026-11-24  | Joshua Jacob       |
| `josh/loading-polish`               | 2026-11-14  | Joshua Jacob       |
| `josh/m3-cleanup`                   | 2026-10-21  | Joshua Jacob       |
| `josh/native-interaction-polish`    | 2026-11-15  | Joshua Jacob       |
| `josh/new-pick-polish`              | 2026-11-06  | Joshua Jacob       |
| `josh/new-pick-redesign`            | 2026-11-15  | Joshua Jacob       |
| `josh/notification-phase1`          | 2026-11-25  | Joshua Jacob       |
| `josh/notification-phase2`          | 2026-11-24  | Joshua Jacob       |
| `josh/periwinkle-accent`            | 2026-11-28  | Joshua Jacob       |
| `josh/pick-results-redesign`        | 2026-11-11  | Joshua Jacob       |
| `josh/post-result-time-suggestions` | 2026-11-17  | Joshua Jacob       |
| `josh/pr78-concurrency-fixes`       | 2026-11-22  | Joshua Jacob       |
| `josh/pr78-deletion-lock-fix`       | 2026-11-23  | Joshua Jacob       |
| `josh/pr80-lifecycle-fixes`         | 2026-11-19  | Joshua Jacob       |
| `josh/pr85-final-main-integration`  | 2026-11-24  | Joshua Jacob       |
| `josh/pr85-sweep-conflict-fix`      | 2026-11-24  | Joshua Jacob       |
| `josh/profile-photo-report-fix`     | 2026-11-09  | Joshua Jacob       |
| `josh/profile-pictures`             | 2026-11-05  | Joshua Jacob       |
| `josh/recent-history-redesign`      | 2026-11-09  | Joshua Jacob       |
| `josh/social-hang-cards`            | 2026-11-19  | Joshua Jacob       |
| `josh/sweep-ci`                     | 2026-10-20  | Joshua Jacob       |
| `josh/ui-redesign`                  | 2026-11-02  | Joshua Jacob       |
| `josh/username-profile-sharing`     | 2026-11-06  | Joshua Jacob       |
| `josh/ux-polish`                    | 2026-11-14  | Joshua Jacob       |
| `josh/visual-density-polish`        | 2026-11-15  | Joshua Jacob       |
| `josh/wtw-branding-update`          | 2026-11-22  | Joshua Jacob       |
| `mike/lazy-discover-photos`         | 2026-11-18  | Joshua Jacob       |
| `mike/pick-flow-blockers`           | 2026-11-19  | Joshua Jacob       |
| `razin/discover-fixes`              | 2026-11-22  | Joshua Jacob       |
| `razin/account-deletion`            | 2026-10-31  | RazinChoudhury     |
| `razin/groups`                      | 2026-10-31  | RazinChoudhury     |
| `razin/invites-safety`              | 2026-11-01  | RazinChoudhury     |
| `razin/m3-security`                 | 2026-10-20  | RazinChoudhury     |
| `razin/onboarding-redesign`         | 2026-11-14  | RazinChoudhury     |
| `razin/remove-emoji`                | 2026-11-19  | RazinChoudhury     |
| `razin/schema-auth`                 | 2026-09-29  | RazinChoudhury     |
| `alan/close-vote`                   | 2026-10-19  | ajohn1215-cse      |
| `alan/google-taste-learning`        | 2026-11-23  | ajohn1215-cse      |
| `alan/history-rsvp`                 | 2026-10-31  | ajohn1215-cse      |
| `alan/lifecycle`                    | 2026-10-19  | ajohn1215-cse      |
| `alan/login-unknown-email`          | 2026-11-25  | ajohn1215-cse      |
| `alan/m3-hardening`                 | 2026-10-19  | ajohn1215-cse      |
| `alan/notifications`                | 2026-11-01  | ajohn1215-cse      |
| `alan/ranking`                      | 2026-09-27  | ajohn1215-cse      |
| `alan/security-hardening`           | 2026-11-14  | ajohn1215-cse      |
| `alan/shared-imports`               | 2026-09-28  | ajohn1215-cse      |
| `alan/taste-learning`               | 2026-11-16  | ajohn1215-cse      |
| `alan/vote-close`                   | 2026-09-29  | ajohn1215-cse      |
| `integ/m3`                          | 2026-10-20  | ajohn1215-cse      |
| `josh/optimistic-updates`           | 2026-11-15  | ajohn1215-cse      |
| `mike/app-shell`                    | 2026-09-29  | ajohn1215-cse      |
| `claude/stoic-mahavira-6aff08`      | 2026-10-30  | mike               |
| `demo/fire-ui`                      | 2026-09-30  | mike               |
| `mike/app-icon`                     | 2026-11-04  | mike               |
| `mike/create-pick`                  | 2026-10-20  | mike               |
| `mike/create-swipe`                 | 2026-10-20  | mike               |
| `mike/demo-places`                  | 2026-10-21  | mike               |
| `mike/discover`                     | 2026-10-21  | mike               |
| `mike/discover-labels-ratings`      | 2026-11-02  | mike               |
| `mike/discover-photos`              | 2026-11-02  | mike               |
| `mike/discover-popular`             | 2026-11-02  | mike               |
| `mike/eas-store-config`             | 2026-10-30  | mike               |
| `mike/fix-deploy-cli-v3`            | 2026-11-02  | mike               |
| `mike/friends`                      | 2026-11-01  | mike               |
| `mike/legal-pages`                  | 2026-11-13  | mike               |
| `mike/live-google-picks`            | 2026-11-04  | mike               |
| `mike/m3-loop`                      | 2026-10-20  | mike               |
| `mike/m4-status-doc`                | 2026-11-02  | mike               |
| `mike/onboarding`                   | 2026-10-30  | mike               |
| `mike/pick-flow-polish`             | 2026-11-19  | mike               |
| `mike/readme-sync`                  | 2026-09-29  | mike               |
| `mike/report-block-everywhere`      | 2026-11-04  | mike               |
| `mike/reviewer-sign-in`             | 2026-11-04  | mike               |
| `mike/show-display-name`            | 2026-10-21  | mike               |
| `mike/signup-names`                 | 2026-10-21  | mike               |
| `mike/taste-aware-picks`            | 2026-11-18  | mike               |
| `mike/version-1.1.0`                | 2026-11-15  | mike               |
| `mopsha-patch-1`                    | 2026-09-30  | mike               |
| `mopsha-patch-2`                    | 2026-09-30  | mike               |

## Approval

- [ ] Mike
- [ ] Josh
- [ ] Alan
- [ ] Razin
