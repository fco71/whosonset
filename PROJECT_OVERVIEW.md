---
title: WhosOnSet Project Overview
last_reviewed: 2026-06-12
status: current operating summary
---

## Source Of Truth

This is the current handoff for WhosOnSet / My Film Jobs. Older files under `docs/` are historical unless they explicitly say they were refreshed on or after 2026-05-30.

Primary collaboration reference: `src/components/Collaboration/IMPLEMENTATION_ROADMAP.md`

Handoff rule: after meaningful code, rules, deploy, QA, or product-state changes, update this file before ending the session. Do not store real passwords, API keys, app passwords, or other secrets in tracked docs.

## Production Targets

- Live site: `https://myfilmjobs.com`
- Firebase project: `my-film-jobs`
- Firebase CLI / Console account: `iam@myfilmjobs.com`
- Production Hosting site: `myfilmjobs-com`
- Secondary Hosting site: `my-film-jobs`

Only deploy Firebase Hosting, Firestore, Storage, Functions, indexes, or secrets from `iam@myfilmjobs.com`.

## Stack

- Frontend: React 18, TypeScript 5.8, Webpack 5, TailwindCSS, SCSS
- Backend: Firebase Auth, Firestore, Storage, Hosting, Cloud Functions v2
- Functions runtime: Node.js 22 in production
- Email: Gmail SMTP through Cloud Functions
- Tests: Vitest
- PDF review: `react-pdf`

## Data Safety

This is a live production app with real user data. Do not run destructive Firestore operations, bulk deletes, schema migrations, collection drops, or account/test-data cleanup without explicit approval in the current conversation.

Current guardrails:

- Firestore PITR is enabled.
- Weekly Firestore backups are scheduled.
- Firestore database delete protection is enabled.
- Capital `Projects/` and lowercase `projects/` are both treated as live until a planned migration proves otherwise.
- Build artifacts such as `dist/`, `bundle-analysis.html`, and `.specstory/` should stay untracked.

## Screenplay Version Safety (user-recoverable content history) — IN PROGRESS 2026-06-14

Problem: the Fountain editor autosaves (debounced) by OVERWRITING the single
`screenplays/{id}.fountainSource` field ("last write wins — no version", per the old
product decision). Undo is browser-textarea-only (lost on reload). So a user who deletes
content, exhausts undo, and lets autosave commit the blank has NO app-level recovery —
only admin PITR. Goal: make screenplay content **user-recoverable**, foolproof against
accidental mass-deletion, without per-keystroke storage bloat. Also reduces autosave cost.

Design (layered):
- **Anti-destruction guard** — a save that shrinks content sharply (new < 50% of prev, prev ≥ 200 chars) always archives the prior version first, regardless of throttle.
- **Throttled bounded revision ring** — archive the just-overwritten source at most every 5 min of editing; keep the newest 25 per screenplay (prune oldest). Worst case ~25×~120KB ≈ 3MB/screenplay.
- **User-facing restore** (DONE 2026-06-14) — a Version History panel listing revisions (time, author, ~pages) with a read-only preview BEFORE overwrite; restoring snapshots the pre-restore state first (reversible). This is how users become aware + self-recover; PITR stays the deep admin backstop. (Line-level diff is a possible later enhancement.)
- **App undo/redo buttons + concurrent-edit guard** (PENDING) — real in-app undo stack (not the flaky textarea one); warn before overwriting when the doc changed since load (matters for pro/concurrent use).

Status:
- DONE (code, typechecks; ships on next push + needs a rules+index deploy first):
  - `src/services/screenplayRevisions.ts` — `shouldSnapshot()` (periodic + shrink-guard), `writeRevision`, `listRevisions`, `pruneRevisions`. Constants: 5-min interval, cap 25, shrink ratio 0.5.
  - `FountainEditor.tsx` save path archives the prior source when warranted + prunes every 5th write. **Cost-opt:** autosave debounce 1500→2500ms; `syncFountainScenes` (the expensive read-all-scenes+write part) throttled to ≥12s during editing (unmount still does a final sync) — this *reduces* current Firestore spend.
  - `firestore.rules`: `screenplayRevisions` block (members read; editors create [immutable, ≤1MB source] + delete-for-prune), mirroring screenplayAnnotations access. Composite index `screenplayRevisions (screenplayId ASC, createdAt DESC)` added to `firestore.indexes.json`.
- DEPLOY ORDER (when ready): (1) `firebase deploy --only firestore:rules` + push the index (or `firebase deploy --only firestore:indexes`) FIRST so client revision writes are permitted; (2) push the client (Hosting) so the editor starts archiving. Until rules ship, the editor's revision writes will be denied (best-effort, swallowed — no user-facing error, just no archive yet).
- DONE (code, typechecks; Hosting-only, ships on push): Restore UI — `src/components/Collaboration/FountainRevisionHistory.tsx` (revision list + read-only preview + confirm-before-restore) opened from a 🕘 History button in the editor header; `FountainEditor.handleRestoreVersion` archives the current content as a `pre_restore` revision before applying the chosen version. EN+ES strings under `fountain.revisions.*`.
- PENDING: app Undo/Redo buttons (real in-editor stack, not the textarea native one) + concurrent-edit guard (warn before overwriting when the doc changed since load). Tracked in task #99.

## Class Join Requests (student request-to-join) — SHIPPED 2026-06-15

Problem: group membership only flows owner→member (the `workspaceInvitations` +
`respondToWorkspaceInvitation` callable). A student left out of / ignored by a group can't
ask in, and can't even see the other groups in their class — `teacherClasses` is
owner-scoped, so students can't read class composition. This is the reverse flow: a student
discovers the other groups in their class and sends a join request; the group **owner OR the
class teacher** approves/denies. On approval, membership is granted through the SAME path
invitation-accept uses (members + memberIds + `workspaceMemberships/{wsId}_{uid}` +
`addUserToWorkspaceScreenplays`). Decisions (confirmed w/ Francisco): the directory exposes
full member names (intra-class only); approver = owner OR teacher; any class group is
requestable. Builds on [class permanent groups] model.

Design:
- **`classDirectory/{classId}`** (NEW collection) — server-maintained, student-readable view
  of a class's groups (`groups[]` w/ name/owner/memberNames/memberCount, `groupWorkspaceIds[]`,
  and the union `memberIds[]`). Read gate: `memberIds.hasAny([uid])`. Students discover via
  `where('memberIds','array-contains', uid)` — never reads the teacher's private class doc.
  Built ONLY by Cloud Functions; `allow write: if false`.
- **`workspaceJoinRequests/{requestId}`** (NEW collection) — self-authored, class-scoped via
  the trusted directory (must be a class member, target must be a class group, not already a
  member; optional ≤1000-char message). `allow update: if false` — approve/deny goes only
  through the `approveJoinRequest` callable (mirrors invitations). Read: requester / group
  owner / group supervisor / class teacher.

Status — DONE (code, backend, backfill, and client deploy):
- `functions/src/workspaceJoinRequests.ts` (exported from `index.ts`): `rebuildClassDirectory`
  helper; `onTeacherClassWritten` + `onWorkspaceWrittenSyncDirectories` triggers (keep
  directories fresh, early-bail on irrelevant writes); `notifyWorkspaceJoinRequestCreated`
  (notifies the real owner); `approveJoinRequest` callable (owner/supervisor/teacher authz;
  grant logic DUPLICATED from `respondToWorkspaceInvitation` on purpose — do not touch the
  live invitation path). Self-contained (own copies of getUserDisplayName/permissionsForRole/
  addUserToWorkspaceScreenplays/notification writes).
- `firestore.rules`: `isWorkspaceMemberByGet` + `isClassTeacherForRequest` helpers + the two
  match blocks above. No new indexes (single-field equality + array-contains are auto-indexed;
  status filtered client-side, mirroring the pendingInvites convention).
- `src/services/joinRequestService.ts`: directory + request subscriptions, `createJoinRequest`
  (dedupes pending), `respondToJoinRequest` (callable).
- UI: student "Other groups in your class" panel in `CollaborationHub` (non-teachers only);
  owner "Join requests" panel in `WorkspaceDetailPage` (mirrors pending-invites); teacher
  "Join requests in this class" panel in `ClassDetailPage`. EN+ES `collaboration.joinRequests.*`
  + `collaboration.notifications.joinRequest*`.
- Tests: 6 behavioral cases in `src/firestoreRules.emulator.test.ts` (directory read gate +
  server-only, class-scoped create, callable-only update, read/delete authz) — all green via
  `npm run test:rules` (20/20); a static guardrail in `src/securityRules.test.ts` (25/25).
- `scripts/backfill-class-directories.cjs` — one-time directory build for existing classes
  (ADC, dry-run default, `--apply`).

Deploy notes: backend was deployed before the client on 2026-06-15. Firestore rules were
dry-run compiled and released; the four new functions were deployed; `node
scripts/backfill-class-directories.cjs --apply` wrote 2 `classDirectory` docs for the current
classes (10 active groups, 27 unique class-directory members across those two docs). No new
index was required. Hosting deploys through the production Actions pipeline on the feature
commit push.

## Week 1 fixes from IMPROVEMENT_REVIEW_2026-12-03.md — SHIPPED 2026-12-03 (commit f7e8d282)

Production hosting deployed by the push (run 47256849205, `main.ca893476.js`; 404 page + 360 px header checked
live; pdf.js worker `9d7b5005635145ac8f9d.mjs` served as `text/javascript`). Functions deployed with the
`Deploy Firebase Functions` workflow (run 47257278992, success) for the chat email link. Pre-push `/code-review`
(high): fixed read-receipt retry, CV exporter load error, desktop bell 99+ cap, long-selection tag prefill.

Plan and findings: `IMPROVEMENT_REVIEW_2026-12-03.md` (repo root). Verified locally: `tsc` clean (app +
functions), vitest 137/137, production webpack build OK, header/404/contact checked in the browser at
320–1024 px in EN and ES. No Firestore rules or data were touched.

Done in code:
- **A1 `screenplaySessions` loop (F14):** ScreenplayViewer no longer creates/updates `screenplaySessions`
  docs (fake presence state, effects and "Active Users" UI removed). The viewer opened ~350K session
  docs/month during the August cohort.
- **A2 phone header (F24):** menu button stays on screen at 320 px; Sign in / Sign up move to the top of
  the menu panel below `sm`; one-button EN/ES toggle on phones; **new: a bell below `xl`** (before, the
  only bell lived in the xl-only nav, so phone/tablet users had no way to see notifications or accept
  group invites). Dropped the hard-coded "Film Professional" subtitle; "My account" localized.
- **B1 tagging (F56/F15):** picker defaults to Cast (or the last category used, in localStorage) instead
  of the hidden legacy `character`; tag text is prefilled from the PDF selection; picker ordered by real
  usage with a "More categories" group. Reports/CSV/scenes panel map legacy `character/costume/makeup`
  to `cast_member/wardrobe/makeup_hair` (`src/components/Collaboration/tagTypes.ts`); no data migration.
- **A4 chat (F27–F29):** read receipts, reactions and delete-message never saved (they scanned ALL
  `conversations`, which the rules reject). Messages now carry `conversationId` from the listener and
  writes go straight to `conversations/{id}/messages/{msgId}` (read receipts batched). Removed the
  client-side chat email (the `notifyNewMessage` trigger already emails, so each message sent two).
  Server email link → `/chat?user=<senderId>` (was the nonexistent `/messages`).
- **A5 (F20/F35):** `NotFoundPage` for unknown URLs and `RouteErrorPage` as route `errorElement`
  (inside the layout via a pathless route; stale-chunk errors reload once via `utilities/staleChunk`).
- **B7b (F61):** Groups "Tasks" tab removed; `?tab=tasks` falls back to Groups. `CollaborativeTasksHub`
  stays (ProjectDashboard uses it).
- **B10 (F51):** pdf.js worker served from our origin (`new URL('pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url)`), not jsDelivr. Dev server serves it as `text/javascript`; confirm on the dev site
  that a PDF opens.
- **G4 (F52):** unused `html2pdf` require removed from ResumeView; EditCrewProfile loads it on click.
- **New F82:** `/contact` form faked success (1 s timeout, nothing sent). It now opens the visitor's
  email app addressed to iam@myfilmjobs.com; page localized EN/ES; removed the unverifiable
  "respond within 24 hours" / "Mon–Fri 9–6" claims.

Pending (needs Francisco):
- **A1 cleanup ⚠️:** TTL policy on `screenplaySessions.createdAt` to delete the ~636K junk docs, then
  `screenplaySessions` rules → `allow read, write: if false` (dry-run first). Only after this client
  is live everywhere.
- **F-6 test endpoints:** not removed. The functions workflow runs `--non-interactive` without
  `--force`, so deleting the exports aborts the next functions deploy unless someone first runs
  `firebase functions:delete testUserData testFollowRequestNotification --project my-film-jobs`.
- Dev-site checks that need a signed-in account: open a PDF (worker + no `screenplaySessions` writes in
  the Network tab), tag a selection (prefill + Cast default), chat between two QA accounts (one email,
  read state, reactions, delete), CV download on Edit Profile.

## A3 group-invite funnel, steps 1–2 — ON DEV SITE 2026-12-03 (uncommitted; not in production)

- **Step 1 (client):** `PendingInvitationsCard` at the top of the Groups tab lists `workspaceInvitations` where
  `inviteeId == uid` and `status == 'pending'` (no index needed; existing read rule). Accept/Decline call
  `respondToWorkspaceInvitation`, then best-effort mark the matching bell notification (`metadata.invitationId`)
  so its Accept button doesn't fail with "already handled". Tests: `PendingInvitationsCard.test.tsx`.
  On the dev site as `main.873dcbca.js`.
- **Step 2 (functions):** `notifyWorkspaceInvitationCreated` now also emails the invitee (bilingual ES/EN,
  `functions/src/workspaceInviteEmail.ts`, link to /collaboration), honoring the `projects` email preference
  and a 12 h cooldown per invitee+group (`emailThrottle` key `wsinv_<uid>_<workspaceId>`). The trigger now
  binds the SMTP secrets. NOT deployed: needs push, then the functions workflow, then a real invite test.
- Step 3 (invite links / class join link) still to do: needs an additive rules change (⚠️ Francisco's OK).

## screenplaySessions cleanup — TTL ENABLED 2026-12-03 (approved by Francisco)

- Before: confirmed backups (weekly schedule, 98-day retention, latest READY 2026-11-29; PITR 7 days; delete
  protection on) and that the collection is junk only: 636,568 top-level docs (collection group = same), all with a
  Timestamp `createdAt`, fields only screenplayId/projectId/participants/activeUsers/timestamps, 0 docs created
  after f7e8d282 went live, no code reads or writes it (only firestore.rules mentions it).
- Action: Firestore TTL policy on `screenplaySessions.createdAt` (REST `fields.patch` with `ttlConfig: {}`;
  equivalent to `gcloud firestore fields ttls update createdAt --collection-group=screenplaySessions --enable-ttl`).
  Deletion started immediately (619,268 left ~15 min later); TTL typically finishes within ~24 h.
- Check: `screenplaySessions` count → 0 and `ttlConfig.state` → ACTIVE. The policy is permanent for that
  collection group (fine: nothing uses it).
- Still pending (⚠️ rules, needs OK): `match /screenplaySessions/{id} { allow read, write: if false; }` (dry-run first).

## Week 2 items — ON DEV SITE 2026-12-03 (uncommitted; not in production)

- **G1 caching:** webpack now emits every content-hashed file under `dist/static/` (js, css, fonts, the pdf.js
  worker); firebase.json (both targets) adds `static/**` and `copro/assets/**` →
  `public, max-age=31536000, immutable`. **Rule order matters: Hosting lets the LAST matching rule win for the
  same header, so these rules sit after the `**` no-cache rule** (placed before it, or as one `@(a|b/c)/**`
  glob, they had no effect — verified on the dev site). HTML and unhashed root files stay `no-cache`.
  Caveat handled: a missing `/static/` file falls through to the SPA rewrite and gets index.html with the
  one-year header; `reloadOnceForStaleChunk` now re-fetches the failed file with `cache: 'reload'` before
  reloading so a bad cached copy can't stick (`staleChunkUrl` + tests). CI integrity step needs no change
  (it scans dist recursively).
- **Footer (C6b part):** localized EN/ES; links the crew directory (`/directorio` or `/directory` by UI language),
  Groups, Productions, Jobs, Blog; dropped the self-link "Website".
- Dev site build: `static/js/main.798de72e.js` (includes A3 step 1 above).

## Crew, cast and project collaboration — LIVE IN PRODUCTION (2026-12-03, last release `6fd7a321`)

Goal (Francisco): crew up a film through My Film Jobs, and make project collaboration reliable — including people who aren't on the site yet.

### What users can do now
- **Crew and cast list per project** (project page → *Crew* / *Cast* tabs, counts on each tab).
  - **Add crew**: one row — Department ▾ (13 standard departments in call-sheet order, or "Other") · Position ▾ (that department's standard roles, ✓/×n if already added, or "Other") · Who · Add. Department stays selected after each add; cursor returns to Position; Undo in the notice.
  - **Add cast**: Character (only required field) · Actor (Who) · Role type (optional: Lead, Supporting, Day Player, Stand-in, Extras), shown as a small tag.
  - **Who** is one name box: type a name → matches people already on the project, site members, "Me", or *Add "X" (not on the site yet)* with optional email. Enter keeps the typed name; ↑/↓ + Enter picks a suggestion; Esc closes. Picking a member only remembers the account — it never sends an invite.
- **People states**, shown on each row: *Not on site* (dashed gray initials), *Not invited yet* (account remembered), *Invited by email*, *Waiting to accept*, *On crew* (photo + green dot), *Declined*, *Just joined* (their email signed up), plus *Owner* / *Editor* / *Editor on join* tags.
- **Invites** (Invite / Resend button → dialog): send *in the app* (accounts only) and/or *by email* (account address, or the typed email for people without an account), with an optional note. Resend shows when/how they were last invited. Withdraw invite, Remove from crew, Leave crew.
  - People invited by email who later sign up with that address find the invite waiting in the app; the owner is told.
  - Joining always requires the person to **Accept** (verified email). Nobody is added or made public without consent.
- **Link account / Change account**: say which site account a placeholder is, even with a different name (Jane Doe → Jane Doe Smith); then send the invite or *Link only, invite later*.
- **Editors** (project admins): owner clicks *Make editor* on accepted crew, or *Editor when they join* / invite-dialog checkbox for people who haven't accepted yet. Editors manage crew/cast, invite, remove crew, and edit project details. Only the owner deletes the project or chooses editors; editors can't remove the owner.
- **Shortlist ("boneyard") per position/character**: *Options* button → private list of candidates with notes; *Choose* fills the role (the previous holder goes back to the options); × removes. Owner/editors only; never invited, never public.
- **Public project page**: confirmed people by name; assigned-but-unconfirmed roles as "Pending confirmation" with no name; declined/open roles hidden.
- **Collaboration**: *Add project* creates a workspace linked to a film project; access = Everyone on the crew / By department / Only people I invite, **plus** individually invited people in any mode. Crew/department access stays in sync automatically (people the sync added are removed when they leave; people added by hand are never removed). Settings can attach a project to an existing workspace and change access. The old General/Project/Department selector is gone (it only colored the icon).
- **Notifications** for invite, accepted, declined, left, removed, just joined, editor granted — in EN/ES; if an old tab lacks a translation, the stored text (with names) shows instead of a raw key.
- **Reliability**: an old tab whose code chunks were replaced by a deploy reloads itself once (no loop) instead of breaking.

### How it works (data, server, rules)
- **Data** (all under `Projects/{projectId}`):
  - `people/{personId}` — name, optional email/phone/notes; `linkState` unlinked | invited | linked | declined; server-owned `linkedUid`, `invitedUid`, `invitedEmail`, `matchedUid`, `editorOnAccept`, `lastInviteEmailAt`; owner/editor-writable `candidateUid` (remembered account). Owner/editor-only read (holds contact details).
  - `positions/{posId}` — `kind` crew | cast, `department` (cast: role type), `title` (cast: character), `order` (catalog = dept×100+index), `assigneeId`; server-denormalized `assigneeName/State/Uid`. Readable by owner, editors and crew.
  - `candidates/{cid}` — shortlist: `positionId`, `personId`, `note`, `order`. Owner/editor only.
  - Project doc server-owned fields: `crewMemberIds` (drives access), `credits` (public list; pending entries have no uid/name), `editorIds`, `crewMembersMigratedAt`.
  - Top-level `projectInvites/{projectId__personId}` (server-written; invitee/owner read), `projectInviteEmailQuota/{uid}_{day}` (server-only).
  - Workspaces: `projectId`, `projectName`, `projectAccess {mode: crew|departments|manual, departments[]}` (`__cast` = cast), server-owned `projectSyncedIds`.
- **Functions** (`functions/src/projectCrew.ts`, `projectWorkspaces.ts`, pure logic + tests in `projectCrewModel.ts`):
  - Callables: `inviteProjectPerson` (channels, note, email via existing Gmail SMTP secrets; limits 1 email/person/12h, 40/owner/day, refunded on failure; email-only invites recorded only after the send succeeds), `respondToProjectInvite` (verified email; applies `editorOnAccept`), `cancelProjectInvite`, `unlinkProjectPerson`, `setProjectEditor` (owner only; `uid` for crew, `personId` for not-yet-accepted).
  - Triggers: `onProjectPersonWritten` / `onProjectPositionWritten` (denormalize assignee fields, recompute `crewMemberIds` + `credits`, prune editors who left, clean up shortlist entries, detect existing accounts for typed emails), 1st-gen `onAuthUserCreatedMatchProjectPeople` (pinned to the Compute SA; flags matches, converts email invites into in-app invites, notifies the owner — never links by itself), `onWorkspaceProjectAccessWritten` + `syncProjectWorkspaces` (workspace membership sync using the existing helpers exported from `workspaceJoinRequests.ts`).
- **Rules** (`firestore.rules`, covered by emulator tests in `src/firestoreRules.emulator.test.ts`): people/candidates owner+editor; positions owner+editor write, crew read; project update by owner or editor but never the server-owned fields or `owner_uid`; only owner deletes; projectInvites read-only; workspace links require owning/editing the project.
- **Client**: `src/components/ProjectCrewCast/` (`ProjectCrewCast.tsx` — panel, forms, Who box, invite dialog, shortlist; `ProjectInviteBanner.tsx`; `positionCatalog.ts` EN/ES catalog), `src/services/projectCrewCastService.ts`, `src/components/Collaboration/ProjectAccessFields.tsx`, `src/utilities/staleChunk.ts`, `src/utilities/notificationHelpers.ts`. Strings under `projectCrew.*` and `collaboration.projectAccess.*`.
- **Index**: collection-group field override `people.emailLower` (signup match).
- **Migration**: `scripts/migrate-project-crew.cjs` (copy-only, dry-run default) moved A_Marte's 2 legacy crew entries into people/positions; legacy `crewMembers[]` kept. CI's `backfill-project-crew-member-ids.cjs` skips migrated projects.

### Release log (2026-12-03, all deployed as iam@myfilmjobs.com + push to main; CI gates passed every time)
- `8f87ac99` Phase 1: crew & cast, placeholders, consent invites (app + email), public credits, rules, migration; pre-release /code-review (7 findings fixed). Also fixed the Genres box dropping commas and removed the duplicate Genre field.
- `4bc1cfea` Editors; project-linked Collaboration workspaces with synced access.
- `58ba1e20` Editor when they join.
- `dbfda04c` Shortlist per position; combined department + individual workspace access; attach project in Settings.
- `ff97a06b` No raw keys in notifications; old tabs reload once after a deploy.
- `6fd7a321` Link account / Change account; "Waiting to accept" label.
- 2026-12-04 Crew directory lists everyone (`63f5a541`; 8 hidden real users republished, backup in `scripts/backups/`, untracked). Two-step project invite: email button "Join the crew of <project>" → `/register?invite=<projectId>` banner; `PendingInvitePrompt` (App layout) shows pending invites on every page for verified users (Accept → project; Later = this session); ID token refreshed before accept; owner notification now "<name> signed up — invite waiting to accept".
- 2026-12-04 `c53ed72f`: gradient letter avatars (`src/utilities/avatarColor.ts`, color from the name; stock bust counts as no photo on Crew pages); invite link auto-joins (`src/utilities/inviteIntent.ts`: `/register?invite=<id>` or `/projects/<id>?invite=accept` remembered in localStorage, accepted automatically once the email is verified; other device → Accept prompt); `emailProjectEditorGranted` (bilingual email on every `project_editor_granted` notification, 12 h cooldown; accept with editorOnAccept now notifies the new editor); Favorites tab fixed (removed an unfiltered test query the rules rejected). Leidy González was added to El Reloj as Line Producer + editor by script at Francisco's request (her click had only created the account); backup in `scripts/backups/`.
- 2026-12-04 `e5179935` Hire, contact sheet, department heads, old dashboard removed. **Hire**: job post can link to an open role on a project the poster owns/edits (`JobProjectRolePicker` → jobPostings.projectId/positionId/positionTitle); Applications page shows *Hire* → callable `hireApplicant` (functions/src/projectHire.ts): poster must manage the project (or head the role's department); finds/creates the person, assigns the role, sends the usual in-app crew invite (they still accept), marks the application hired and closes the post. **Contact sheet**: *Contact sheet* button on the crew panel → callable `getProjectContactSheet` (owner/editors: whole project; department heads: their departments); accepted members' email/phone from their own profile (`crewProfiles/{uid}/private/contact`, then what producers typed, then account email); CSV download (formula-safe, BOM) and Print/Save PDF (`src/utilities/contactSheet.ts`). **Department heads**: `Projects.departmentHeads {uid: [departmentKey]}` (key = crew department lowercased, or `__cast`), set by callable `setDepartmentHead` (owner/editors; target must be accepted crew; pruned in syncProjectCrew when they leave). Heads add/edit/delete roles and use the shortlist in their departments, add people (edit/delete only people they added), invite/resend/withdraw for people holding a role in their departments (server `canManagePerson`); can't remove accepted crew, make editors or edit project details. Heads can read the project's people list (incl. producer-typed contacts) — accepted trade-off. Rules + 2 emulator tests. **Old dashboard** `/projects/:id/manage` (Overview/Crew/Budget/Timeline/Documents/Tasks; all collections empty in prod) deleted; route redirects to the project page.
- 2026-12-04 Crew panel redesign: `CrewDirectory` (cards by department, from public credits; department chips to isolate one department) is what visitors and plain crew see, and managers' default *Crew* view (Crew | Manage switch, remembered in localStorage). Manage rows: status + one main button (Invite/Resend/Assign) + `RowMenu` "⋯" with the rest (options, link account, withdraw, editor toggles with ✓, department head, edit contact, remove, edit/delete role); department chips in Manage too. Crew members no longer see placeholder names/states.
- 2026-12-04 Confirmed without an account: producers mark a person *Confirmed (booked)* (people.confirmed, menu toggle). Server copies it to positions as `assigneeConfirmed`; `computeCredits` lists such people by name (`credits[].name`, `confirmed: true`, no uid/profile link) instead of "pending". Cleared on remove-from-crew; declined never credited. Contact sheet status "Confirmed (not on site)". Rules allow the boolean (emulator test).
- Design history (iterations Francisco rejected: chip board, Short-film/Indie presets, "Someone on your list", separate Add person) is in git history; the current UI is described above.
- Note: the dev site (my-film-jobs.web.app) was last deployed from a clean build of `6fd7a321`, so it no longer shows the other agent's uncommitted "Week 1 fixes" (see that section); redeploy dev from their branch if they need it there.

### Crew/collaboration TO-DO (handoff — pick up here)
1. **Verify with real data** (Claude can't sign in): email invite → sign-up → in-app invite → Accept → on crew; *Editor when they join* → editor on accept; Link account on a renamed account; Add project workspace (crew/departments) adds members within seconds; shortlist Choose. If something looks off, read function logs via the ADC pattern (google-auth-library → logging.googleapis.com `entries:list`, filter `resource.labels.service_name="<function lowercase>"`). Leidy González (El Reloj) is currently *Waiting to accept* — expected until she clicks Accept.
2. **Email deliverability**: invites come from Gmail SMTP (iam@myfilmjobs.com); check spam placement; consider SPF/DKIM/DMARC or a transactional provider.
3. **Older projects' public credits** gain "Pending confirmation" entries only on their next crew change (no backfill run).
4. **Built 2026-12-04**: Hire from a job post, contact sheet export, department heads, old dashboard removed (see release log). Not built: job posts for projects where you're only a department head (picker lists owned/edited projects); a dedicated "you were hired" message (the crew invite is the notice).
5. **Done 2026-12-04**: legacy `crewMembers[]` removed from A_Marte (backup `scripts/backups/A_Marte-crewMembers-2026-12-04.json`; access unchanged); unused `src/components/ProjectCrewManagement.tsx` deleted.
6. **Known limits**: no rate limit on in-app invites; crew (non-managers) can see placeholder names on the sheet; a synced workspace re-adds a removed member while they're still crew (use "Only people I invite" to stop syncing); workspace membership docs keep `projectId: null` when a project is attached later (cosmetic).
- **Contact privacy (deferred, Francisco 2026-12-04)**: email/phone visible only to accepted friends. Not a priority; revisit only at a large user base. Profiles themselves are always listed (no private-profile option).
7. **Deploy rhythm**: functions/rules via CLI as iam@myfilmjobs.com (rules dry-run first; the auto-mode classifier needs Francisco's explicit OK for live backend deploys); hosting = push to main. **Another agent edits this repo in parallel** — commit only your own files (stage locale changes against HEAD if theirs are pending) and build/deploy the dev site from a clean worktree.

### Original problems this replaced (code-verified 2026-12-03)
The old crew panel added people without consent; accept/leave always failed on rules; crew emails were publicly readable on the project doc; member search only scanned 20 profiles; whole-array rewrites lost concurrent updates; job posts weren't linked to projects (still open, item 4); two parallel crew stores (`Projects.crewMembers[]` and the empty `projectCrew` collection).

## Growth audit (no new users) — 2026-10-22 (analysis only, nothing changed)

Findings from the live site:
- Signups come in bursts from direct outreach (Aug 2025 launch ~150, May 2026 class ~45), not from organic search. 209 accounts as of the June audience report.
- Blog = 780 auto-curated posts, exactly 3/day since 2026-02-09 (`BLOG_MAX_POSTS_PER_DAY` in `functions/src/index.ts`). Each post is a headline from IndieWire/Frame.io/etc. + one template sentence ("X reports on film industry developments.") + a link out. The Googlebot prerender has title/meta/JSON-LD but no body text. Google sees this as thin, scaled aggregator content: unlikely to rank, and it may drag down how the whole domain is rated.
- Other indexable surface is almost empty: jobs sitemap has 0 job posts (only `/jobs`), directory sitemap has only `/directory` + `/directorio` (every department/country landing is below the 3-crew noindex threshold).

Recommended direction (owner to pick):
1. Keep the curated feed as an in-app news feed but `noindex` it. Add an indexable "original" post type, 1–2 real articles/week, Spanish first (DR/LatAm crew: rates, how to break in by department, Ley 108-10 incentives, call sheet/budget templates). Check Search Console's `/blog/` clicks before noindexing.
2. Use the free tools (coproduction tool, screenplay editor) as public no-login landing pages that ask for signup only to save/export.
3. Fill the directory and jobs: get class cohorts and past users to publish profiles so DR department pages pass 3 crew; seed real DR/LatAm crew calls.
4. Repeat what worked: schools/classes, DGCINE, festivals, local film Facebook/WhatsApp groups.

### Step 1 — curated noindex + original posts — SHIPPED 2026-10-23 (commit 1280cb51 + bot-UA fix)

Owner checks Search Console → Performance → Pages containing `/blog/` before deploying. Any curated post with real clicks becomes noindex once this ships.

- **Model (additive, no migration):** `blogPosts.postType === "original"` marks our own articles (`bodyHtml`, `lang`, `authorName`, `contentPolicy: "original"`). Missing/other `postType` = curated. The daily RSS curation is unchanged.
- **Prerender (`functions/src/prerender.ts`):** curated → `noindex, follow`, no JSON-LD. Original → indexable, `BlogPosting` JSON-LD, `<html lang>`, and the article HTML placed inside `#root` for crawlers. `/blog/page/N` → `noindex, follow`.
- **Sitemap (`blogSitemap`):** only `/blog` + public originals (no more 43 archive pages / 780 curated URLs).
- **Client:** `BlogPostPage` renders originals (author, body, no "Read Article") and sets matching robots. `BlogPage` page 1 shows a "Guides" section of originals above the headline feed. The feed excludes originals. `/blog/page/N` is noindex. List JSON-LD covers originals only.
- **Authoring:** write `content/blog/<slug>.md` (copy `content/blog/_TEMPLATE.md`), then `node scripts/publish-original-post.cjs content/blog/<slug>.md` (dry run) → `--apply`. Writes only `blogPosts/<slug>`. Refuses to overwrite a non-original doc and rejects raw HTML and non-http links. Re-publishing keeps `createdAt`/`commentsCount`. `marked@13.0.3` added as a devDependency.
- **Index:** new composite `blogPosts (isPublic, postType, publishedAt desc)` in `firestore.indexes.json`. The client falls back to an equality-only query while it builds.
- **Verified:** prerender and sitemap against the Firestore emulator (curated / original / draft / missing / archive / job routes), dev site in the browser (curated post + archive robots), `BlogPostPage.test.tsx`, new guardrail in `seoGuardrails.test.ts`, full vitest 111/111 plus the new tests, functions `tsc`.
- **First article, both languages (2026-10-23):** `content/blog/como-trabajar-en-cine-en-republica-dominicana.md` (es) and `content/blog/how-to-work-in-film-in-the-dominican-republic.md` (en), linked to each other through the front-matter `translation:` field (stored as `translationSlug`). Edited by Francisco. Publish with `--apply` only AFTER the functions + hosting deploy below; the old code would show them as broken curated cards.
- **Bilingual originals:** prerender and client emit es/en/x-default hreflang (x-default → Spanish) only when the other version exists and is a public original. The post page renders its chrome, date and comments in the article's language, sets `<html lang>`, and shows a "Read in English / Leer en español" link. `/blog` Guides shows only the UI-language version when both exist. The blog index, headline cards, post page and comments are now translated (`blog.*` in both locale files). Curated headline-specific labels ("Read Article", "Source:") stay English.
- `publish-original-post.cjs` pins a bare `publishedAt` date to noon Santo Domingo time; before, it showed the previous day.
- **Live 2026-10-23:** index deployed via CLI, hosting via push, functions via the `Deploy Firebase Functions` workflow. Both guides published with `--apply` and verified live (Googlebot gets the full article, BlogPosting, es/en/x-default hreflang; the sitemap lists `/blog` plus the 2 guides).
- **Bot-UA bug found and fixed (pre-existing, affected ALL prerendered pages):** Firebase Hosting forwards some Googlebot requests with the UA rewritten to `Google-Firebase/2.1`. `BOT_UA` didn't match it, so about 40% of Googlebot hits got the default shell (homepage title, `index`). Diagnosed from Cloud Run request logs (`httpRequest.userAgent`). Added `google-firebase` to `BOT_UA` plus a guardrail test.
- **Next owner step:** Search Console → resubmit `sitemap-blog.xml`, and run URL Inspection on both guide URLs.
- **Deploy order (for reference):** `firebase deploy --only firestore:indexes` → `--only functions:prerender,functions:blogSitemap` → hosting. Then request recrawl of `sitemap-blog.xml` in Search Console.

## SEO noindex triage + Firebase SDK bump — 2026-07-21 (partially SHIPPED; owner action + deploy pending)

**Trigger:** Google Search Console alert "Excluded by 'noindex' tag — Some of your pages are still affected." Five URLs surfaced:

| URL | Verdict |
|---|---|
| `/directory/sound/dominican-republic` | **Working as designed.** `functions/src/prerender.ts:581` noindex when `matched.length < 3` (anti-doorway guard). Fewer than 3 published Sound crew in DR right now. Auto-indexes when 3+ published. Do NOT lower the threshold unless owner accepts the doorway-page SEO risk. |
| `/directorio/casting/republica-dominicana` | Same guard, Spanish side, Casting × DR. Same auto-recovery. |
| `/blog/2026-02-23-a79b3a881fb4` | Blog doc has `isPublic !== true`. Owner action: set `isPublic: true` in Firestore Console if it should be public; otherwise dismiss in Search Console. |
| `/blog/2026-07-20-0906874a0122` | Same as above. |
| `/login` | Correctly noindex-ed in both `firebase.json` X-Robots-Tag AND `src/utilities/routeSeo.ts` NOINDEX_ROUTE_PATTERNS. Auth pages must never be indexed. Owner should REMOVE `/login` from the "expected to be indexed" list in Search Console — it should never validate. |

**Full noindex map audited (all rules confirmed intentional and correctly guarded):**
- Static: auth flows, private app (`/crew`, `/projects`, `/settings`, `/edit-profile`, `/post-job`, `/applications`, etc.), job workflows (`/jobs/{posted,applied,saved,analytics}` + `/jobs/*/{apply,applications}`), debug/test.
- Dynamic (via `functions/src/prerender.ts`): jobs → noindex if not public status OR expired; blog → noindex if `isPublic !== true`; resume → noindex if `isPublished !== true`; directory landings → noindex if <3 matching published crew.
- Sitemaps (`sitemap-jobs.xml`, `sitemap-blog.xml`) served through Cloud Functions, so they should list only currently-indexable docs; if they list unpublished blog posts, that's the source of the Search Console mismatch — spot-check next time this alert fires.

**Firebase JS SDK bump — 11.7.0 → 11.10.0 (uncommitted, unlockfile'd):**
- Same trigger: user reports of `FIRESTORE (11.7.0) INTERNAL ASSERTION FAILED: Unexpected state (ID: b815) CONTEXT: {"ec": "TypeError: Cannot use 'in' operator to sei…`. Stack originates inside Firestore's channel/queue code (`vendor.firebase.*.js`), not user code. The `b815` family of assertions has had several fixes in the 11.8/11.9/11.10 patches.
- **Change made:** `package.json` `"firebase": "11.7.0"` → `"11.10.0"`. Minor+patch bump in the same major = semver-safe, no API changes.
- **NOT done in sandbox** (npm install would exceed sandbox timeout): `package-lock.json` and `node_modules/firebase` still show 11.7.0. Owner must run `npm install` on their Mac to regenerate the lockfile.
- **CI implication:** the GitHub Actions workflow uses `npm ci` which respects the lockfile — so a deploy from `main` without a refreshed lockfile will still ship 11.7.0. The lockfile MUST be committed.

**Owner action checklist for this section:**
1. In Firestore Console: check the two blog docs (`2026-02-23-a79b3a881fb4`, `2026-07-20-0906874a0122`) — publish (`isPublic: true`) or leave.
2. In Google Search Console: remove `/login` from the URLs submitted for indexing validation.
3. On Mac: `cd ~/Documents/websites_local/whosonset && npm install && npx tsc --noEmit && npm run test:run && npm run test:rules` — verify the SDK bump doesn't break anything.
4. If green, commit `package.json` + `package-lock.json` and push to main; GH Actions handles the deploy + release-integrity checks.
5. Verify the b815 error stops appearing in user-facing error reports over the next few days. If it doesn't, next step is to wrap Firestore listeners in a diagnostic try/catch that logs the exact query/doc when b815 fires.

## Current Product State

- Collaboration is group-centric (2026-06-11): `/collaboration` lists the user's groups (workspaces) plus a personal "My screenplays" tab and a supervisor review queue; each group has its own page at `/collaboration/:workspaceId` (`WorkspaceDetailPage`) with the group's screenplays, upload/start-writing, members, activity feed, invite (owner), supervisor self-toggle, and the grading CSV export. The old workspace-card "Open" button used to only show a fake "Successfully joined workspace" toast; it now navigates to the group page. Group uploads happen on the group page; the hub upload is personal-only. Visible nav/tab strings say "Groups"/"Grupos"; deeper strings (settings modal, invitation notifications) still say "workspace". No Firestore schema or rules changes — purely client navigation/IA.
- Shared collaboration modules: `workspaceAccess.ts` (pure role/capability helpers + normalizers, mirrors firestore.rules), `screenplayService.ts` (upload/fountain-create/delete/review-status/invitations/grading-CSV Firestore writes), `ScreenplayList.tsx` (row UI), `crewSearch.ts` (cached crewProfiles search). `CollaborationHub.tsx` and `WorkspaceDetailPage.tsx` both consume these; role semantics must be changed in `workspaceAccess.ts` only.
- Email/password signup requires verification for new accounts. New profiles get `emailVerificationRequired: true`, land on `/verify-email`, and cannot enter the app until Firebase reports `emailVerified`.
- Existing unmarked accounts and Google sign-in users can still enter normally.
- Login/Register/Verify Email pages are localized in EN/ES.
- Collaboration workspaces persist in Firestore and are discovered through `workspaceMemberships`; workspace collection listing remains blocked.
- Students can create workspaces, upload PDF screenplays, or start Fountain screenplays.
- Workspace invitations support member, supervisor, and viewer roles through the notification Accept/Decline flow.
- Teachers can self-promote to supervisor when their profile is marked `isTeacher` or `profileType: 'teacher'`.
- PDF and Fountain screenplays share review statuses: draft, submitted, changes requested, approved.
- Teachers can leave annotations, tags, replies, review-status notes, and @mentions.
- Teacher-authored annotations/tags are visually differentiated, filterable, and addressable by the screenplay manager/student.
- Students can mark individual teacher notes or all teacher notes addressed. This writes workspace activity and auto-marks matching note/mention notifications read.
- Workspace Recent activity and screenplay History show review progress.
- Supervisors and owners can export a workspace-level grading CSV with student, screenplay, review status, review note, annotation/tag details, author, supervisor flag, resolved state, and timestamp.
- Screenplay deletion is gated to the screenplay uploader or workspace owner in both UI and Firestore rules.
- Screenplay tag updates/deletes now follow the same moderation model as annotations: ordinary participants cannot close/delete someone else's tag; managers can address supervisor notes; supervisors can moderate review notes.
- Chat email notifications honor the chat email preference and are throttled to one email per recipient/conversation every 30 minutes. In-app notifications still update per message.
- Project-management collections (`tasks`, project crew/budget/timeline/document/milestone records, collaborative tasks, and breakdown elements) are now project-scoped in Firestore rules instead of readable/writable by any authenticated user. New legacy `Projects` records keep a `crewMemberIds` access list for rule checks.

## Latest Verification

- Group-membership management + nav polish (2026-06-16, SHIPPED to production): a batch of collaboration UX fixes. (1) **Add a class student to a group** — the class page's per-group "Add student" picker now also lists students already in the class (uid known) for direct add without a crew-search profile, and the roster's ticks gained a bulk "add ticked to a group" action; both call the existing `addStudentToWorkspace` callable. Fixes being unable to add "no workspace" students to a group. Commits `296eb13f` (per-group roster picker) + `11865cf8` (bulk). (2) **Remove a member from a group** (`0c79fef5`) — new `removeWorkspaceMember` Cloud Function (owner/effective-supervisor/class-teacher authz, owner protected): strips the user from the workspace member arrays, deletes the `workspaceMemberships` doc, and `arrayRemove`s them from the group's screenplays' `teamMembers` (their own uploads stay reachable via `uploadedBy`). WorkspaceDetailPage members list gets a per-member "Remove" behind a confirm. GOTCHA: a brand-new gen2 callable's public-invoker IAM binding couldn't be set by the CI deploy SA — set once manually as iam@myfilmjobs.com: `gcloud run services add-iam-policy-binding removeworkspacemember --region=us-central1 --member=allUsers --role=roles/run.invoker --project=my-film-jobs`; and the functions workflow builds `origin/main`, so PUSH before triggering it (see [[project-whosonset-deploy-workflow]]). (3) **Back navigation** (`296eb13f`) — the Collaboration tab lives in the URL (`?tab=`) so browser Back/Forward + the now history-aware back buttons return to the tab you came from instead of collapsing to Workspaces. (4) **Class card preview + custom color** (`9abf4110`) — class cards show a student count + avatar bubbles (names on hover, best-effort from loaded groups); the class color picker gained a "+" custom-color swatch (any hex; `getReadableTextColor` handles contrast). All client-only except (2)'s function. Verification: `tsc` + functions/client production builds clean; hosting + functions deploys green (functions run 27628272602; hosting runs incl. 27627317652, 27631497017). NOT visually verified by Claude (auth-gated); Francisco confirmed remove works after the manual invoker binding. PENDING (parked): soft-disable users (reversible hide, owner-only) — phase 2.

- Class tags + class color-coding + re-invite (2026-06-15, SHIPPED to production): three collaboration UX increments after the teacher-review redesign. (1) **Floating class-title tag** on Workspaces-tab cards — a card whose group is in one of the viewer's own classes shows a pill (graduation-cap icon + class title, `+N` when in several, full list on hover): `0219c0d0` (initial, top-left) → moved top-right and painted with the class color in `96db89a6`/`d96da843`. Driven by `teacherClasses.workspaceIds`; `teacherClasses` is owner-scoped, so the tag only renders for the class owner, never students. Card `overflow` switched to visible (hover accent bar rounded to compensate) so the pill can overhang. (2) **Class color-coding** — optional `color` on `teacherClasses` (no rules change: the owner-update rule doesn't whitelist fields, so it's additive). `classService` gained `CLASS_COLORS` + `getClassColor` (stored color, else a stable hash of the id) + `getReadableTextColor` (luminance contrast). Classes-tab cards got a **discreet** color control — a single dot that opens a small swatch menu on click (`d96da843`, replacing an earlier always-visible swatch row from `96db89a6` that read as clutter); the color tints the card icon and flows into the Workspaces tag. New `collaboration.workspaceClassTag.label` + `classes.setColor`/`colorError` i18n (EN/ES). (3) **Re-invite stale invitations** (`79e7b25a`) — owner-only "Pending invitations" panel on the workspace page listing not-yet-accepted invitees with Resend + Cancel. Resend = atomic delete+recreate of the `workspaceInvitations` doc (rules block updates; the on-create Cloud Function re-fires the invitee notification); Cancel = delete. Both owner-permitted by existing rules — no rules change. New `screenplayService.resendWorkspaceInvitation`/`cancelWorkspaceInvitation` + `collaboration.groupPage.pendingInvites*`/`resend`/`cancelInvite`/`inviteResent`/`inviteCancelled`/`resendFailed`/`cancelFailed` i18n; the old "already invited" dead-end now points to the panel. Verification: `tsc --noEmit` clean across touched files; local production `npm run build` clean for each; production Actions deploys all succeeded (runs 27565723882, 27571991541, 27578339859 — CI Typecheck + unit + Firestore-rules emulator tests green, integrity + healthz smoke-tested). NOT visually verified by Claude (Workspaces/Classes tabs are auth-gated); the re-invite resend→re-notify path is unexercised pending a live check. Known edge: a resend leaves the invitee's prior (now-stale) notification in place — only the new one resolves.

- Teacher review tab redesign (2026-06-15, SHIPPED to production): `renderScreenplaysTab` in `CollaborationHub.tsx` restructured into two labelled zones so a supervisor can tell student submissions from their own files at a glance. "From your students" holds (a) a **Review inbox** — accent-bordered card with an "N awaiting review" count, wrapping the existing submitted-for-review queue — and (b) a new **All student work** card listing every screenplay across supervised workspaces with status filter chips (All / Shared for feedback / Revision notes / Drafts / Complete) and a status-priority sort, so unsubmitted drafts are no longer invisible to the teacher. "Your own work" holds the personal upload + no-workspace list, de-emphasized below. Students (non-supervisors) see no zone labels — just upload + personal, unchanged from before. Pure client/UI: no Firestore reads/writes/rules/schema changes — the "all student work" list is derived from screenplays already in `userScreenplays` (the hub already subscribes to every member workspace's screenplays). New `studentWorkFilter` state; new i18n keys `collaboration.studentZone`/`personalZone`/`allStudentWork` (EN/ES); review-inbox/student-work-card/work-filter-chip styles added to `CollaborationHub.scss` using the `--collab-*` tokens. Verification: `npx tsc --noEmit` clean (no errors in touched files); webpack dev compiled successfully (full build + HMR after edits); dev server loads with no console errors; local production build (`npm run build`) compiled clean. Francisco verified the teacher tab locally and approved. Shipped as two commits — `a78ec32e` (teacher zones) + `9aa06176` (the student-side "Share for feedback" discoverability that had been deferred: a prominent ringed "Share for feedback" button in `ScreenplayList`, plus an amber "N not yet shared" nudge on the workspace page counting the viewer's still-shareable drafts, with `collaboration.groupPage.notSharedNudge`/`notSharedNudgeHint` i18n) — pushed to `main`; production deploy via Actions run 27559601636 succeeded (CI Typecheck + unit tests + Firestore rules emulator tests all green, deployed-release integrity + healthz smoke-tested). Live on myfilmjobs.com.

Local checks on 2026-06-11 (group-centric collaboration restructure):

- `npx tsc --noEmit` clean; `npx webpack --mode production` compiled successfully.
- `npx vitest run` passes: 77 tests across 8 files.
- Dev server: `/collaboration` and `/collaboration/:id` resolve and redirect to `/login` when signed out; no console errors.
- Deployed to the development hosting site (`npm run deploy:dev`, https://my-film-jobs.web.app) on 2026-06-11; Francisco click-tested the group-centric flows there against live data and approved, then pushed the change to `main` himself (commit `a8c5ce9a`). The production Actions deploy succeeded (run 27357596727) and https://myfilmjobs.com now serves the group-centric collaboration UI.
- Follow-up increment (2026-06-11, in production via `0d5386dc`): accepting a group invitation now navigates the student straight to the group page (NotificationCenter), and a wording pass moved user-visible collaboration strings from "workspace" to group/grupo (27 locale values per language + 22 hardcoded literals; i18n keys and Firestore fields unchanged). tsc clean, tests pass.
- Scene-feature review fixes (2026-06-12, deployed: tightened rules released after dry-run, dev hosting serving bundle main.79878614.js): a 7-angle review of the scene feature found and fixed: (1) parseSlugText bugs — "INTERROGATION ROOM" parsed as INT + "ERROGATION ROOM", hyphenated locations ("JEAN-PAUL'S APARTMENT", "DRIVE-IN") truncated at the hyphen; parser MOVED to src/utilities/fountain.ts (next to SCENE_PREFIXES), word-boundary prefix regex + spaced-dash split + forced-heading dot stripping, 6 unit tests added (86 total); sceneService re-exports it. (2) Scene marks now stamp supervisorAtAuthorTime (same provenance as annotations) so a student manager can't delete the teacher's marks; panel delete gating goes through canModerateScreenplayElement like annotations/tags (supervisors/owners can now moderate junk marks). (3) screenplayScenes rules tightened — create validates field types/sizes (location ≤200, synopsis ≤2000, note/selection ≤500, intExt enum, pageNumber number, position map); update additionally requires CURRENT canAccessScreenplay and affectedKeys ⊆ the 6 text fields (anchor immutable); guardrail test asserts both + no `||` — deployed 2026-06-12 after reauth (backward-compatible, current clients send all validated fields). (4) scene_removed now actually logged (viewer passes onSceneDeleted → activity feed). (5) sceneForPosition is scan-all (sorted-input contract removed); sceneCsvCell/sceneHeading shared by both CSV exports and the panel (inline duplicates deleted). (6) Selection choice-card height corrected (was clipping below the fold for bottom-of-page selections); scene-number prefill is position-aware; sceneNotes/scenesByPage memoized; scene-panel note clicks reuse navigateToElement (pulse highlight); jump queries scoped to the viewer's container; scenes subscription skipped for Fountain docs; orphaned scenes.expand/collapse locale keys removed.
- Scene feature in production (2026-06-12): Francisco approved and asked to commit+deploy; commit `ffb858f1` pushed, Actions run 27387348737 succeeded, myfilmjobs.com serves the scene navigator. Follow-up increment ON THE DEV SITE (uncommitted): scene markers now render on the PDF pages themselves (purple divider + "SC #" badge at each anchor, gated by the existing overlay toggle — Francisco's "identifiable in the pdf" requirement), and both CSV exports gained a Scene column (viewer breakdown export via sceneForPosition; the workspace grading CSV also fetches screenplayScenes per chunk). New shared sceneForPosition helper; ScenesPanel reuses it.
- Scene marks (2026-06-11, deployed to the dev site; rules released to the live project after dry-run): new `screenplayScenes` collection (anchored like annotations: pageNumber + relative position + selection text; fields sceneNumber/intExt/location/timeOfDay/note; rules mirror annotations — author-only edits keeping identity, moderation-model deletes; guardrail test added, 80 tests). The PDF selection popup now offers Scene alongside annotation/tag — the form prefills by parsing the selected slug ("INT. BAR - NIGHT" → INT/BAR/NIGHT via sceneService.parseSlugText) and suggests the next number. New ScenesPanel sidebar section (above Annotations) lists scenes in document order with jump-to-page navigation, per-scene expandable nesting of annotations/tags (assigned by page+y position; pre-first-scene notes in a "front matter" bucket), inline author edit, and delete. Fountain screenplays auto-derive their scene list from slug lines (parseFountain) with jump anchors (data-scene-line in FountainPages) — no manual marking needed there. Activity verbs scene_marked/scene_removed; EN/ES under screenplay.scenes. Reworked same day to match Francisco's reference screenshots (Final Draft Navigator + Movie Magic breakdown sheet): the panel is now a filterable TABLE (Pg | # | I/E | Location · time) with a selected-scene detail pane below (full heading, synopsis, note, the scene's notes — tags keep their category color — and author edit/delete). Scenes gained a `synopsis` field (no rules change needed; update rule already allows non-identity fields). Fountain rows reach full parity by parsing slug text into I/E + location columns.
- Roster exclusions (2026-06-11, deployed to the dev site): every roster row is now individually removable — manual entries are dropped, group-derived students get EXCLUDED via a new `teacherClasses.excludedUids` array (their group stays in the class), merged rows get both in one atomic write (`removeStudentFromRoster`). Excluded students appear in a strike-through "Excluded from this class" list with per-student restore (`restoreStudentToClass`), and the group page's "+ My classes" action restores an excluded student instead of duplicating. No rules change (owner-only doc). This completes Francisco's "add whole groups, manage students as individuals, undo mistakes" model: group add (both directions) + per-student remove + restore.
- Code-review consolidation pass (2026-06-11, deployed: rules released to the live project after dry-run, dev hosting updated after Francisco reauthed): a 7-angle review of the day's uncommitted diff found and fixed: (1) lost-update races on teacherClasses — membership writes now use atomic arrayUnion/arrayRemove + dot-path studentChecks updates via new classService ops (setWorkspaceInClass, addWorkspacesToClass, addManualStudentToClass, removeManualStudentFromClass [arrayRemove needs the exact stored object], setStudentTick); (2) uid-linked roster entries now MERGE into derived rows (unlink button via manualId) instead of being hidden un-removably; (3) per-class pending guard so a pending toggle on class A no longer swallows clicks on class B; (4) firestore.rules workspaceAssignments: description validated (string, ≤5000) on create+update, update additionally requires current canAccessWorkspace, stale "Immutable in v1" comment fixed — NEW RULES NOT YET DEPLOYED (backward-compatible with deployed clients: both always send string descriptions); (5) guardrail test hardened (update clause must stay a single conjunction — no `||`); (6) ClassDetailPage split into two effects (manual-roster edits no longer re-fetch the whole class ≈500 reads), render maps memoized, per-group counts derived from the one screenplay list, roster profile names from the cached fetchAllCrewProfiles instead of N getDocs; (7) new shared ScreenplayViewerModal replaces 3 copy-pasted viewer embeddings; shared isTurnedIn/TURNED_IN_STATUSES in workspaceAccess; student work panel now renders via shared ScreenplayList (read-only); CollaborationErrorBoundary localized via the i18n instance. tsc clean, 79 tests pass, prod build compiles. Deployed 2026-06-11 after reauth: rules released, dev hosting serving the fix batch + roster exclusions (bundle main.9621b454.js).
- Group→class send controls (2026-06-11, on the dev site, NOT yet committed/pushed): the group page (teacher-only, when classes exist) shows a "Your classes" box with a checkbox per class to put/remove THIS group in a class from where its members are visible, plus a per-member "+ My classes" action that adds that student to a chosen class roster as a uid-LINKED manualStudents entry ({id, name, uid}) — linked entries resolve live profile name/avatar, share the uid tick/work key with derived entries, dedupe automatically when the student's group later joins the class, and warn instead of duplicating (already-via-group / already-on-roster). The class page's add-groups picker now shows a member-name preview under each group (cached crewProfiles fetch). No rules changes (teacherClasses is owner-writable).
- Class roster work view + assignment editing (2026-06-11, on the dev site, NOT yet committed/pushed): roster rows on /collaboration/class/:classId show per-student works/turned-in chips and expand ("show work") into the student's screenplays across the class — group, review-status chip, assignment tag, and a View button that opens ScreenplayViewer in place. The class load now also fetches workspaceAssignments per group (chunked) for the chips. Assignments became editable: creator-only, title/description/updatedAt only (rules `update` changed from `false` to a constrained diff().affectedKeys() check — deployed to the live project after dry-run; workspaceId/createdBy immutable; guardrail test updated). Edit button appears on the group page only for the creator; cross-posted copies are separate docs, edited per group.
- Collaboration i18n completion pass (2026-06-11, on the dev site, NOT yet committed/pushed): 61 hardcoded English literals in CollaborationHub (toasts, window.confirm dialogs, card action buttons, archive/restore/delete lifecycle messages, add-member + settings modal labels, status chips, recovery notes) and 3 NotificationCenter invitation toasts now go through t() with new EN/ES keys (collaboration.auth/groupLifecycle/cardActions, additions under createWorkspaceModal/workspaceSettings/addMemberModal, notifications.invitation*). Several previously-unused keys (searching/noFriendsFound/startTyping/settings labels) are now wired. Remaining English: the CollaborationErrorBoundary crash strings (class component, rare path) and one unreachable default-case message — deliberate. tsc clean, 79 tests pass.
- ALL of the 2026-06-11 increments below are now LIVE IN PRODUCTION: Francisco pushed them himself as commit `0d5386dc` ("ongoing v1") after dev-site testing; Actions run 27364847071 deployed hosting successfully and myfilmjobs.com serves the bundle.
- Inviter-side notification deep link (2026-06-11): `respondToWorkspaceInvitation`'s notifyInviter now links accepted-invitation notifications to `/collaboration/:workspaceId` (declines keep `/collaboration`). Function compiled and deployed to production via `firebase deploy --only functions:respondToWorkspaceInvitation`. NOTE: this one-file functions change is deployed but was NOT yet committed — include `functions/src/workspaceInvitations.ts` in the next commit to keep the repo in sync with deployed code.
- Teacher classes layer (2026-06-11, in production via `0d5386dc`): private `teacherClasses` collection (owner-only rules, creation requires an admin-granted `teacherRoles` doc; rules deployed additively to the live project same day — zero removed lines, dry-run compiled first). Teachers get a "My classes" hub tab (gated on `teacherRoles`, deep-linkable via `/collaboration?tab=classes`) and a class page at `/collaboration/class/:classId` with: the class's groups (one-shot stats + refresh, open/remove), an add-groups picker over all their active groups, class-wide assignment posting (filters to groups where they may post, reports skipped), a student roster auto-derived from group members (minus the teacher) plus manual name-only entries, one tick per student with a clear-all (generic reusable tracker), and a per-class to-do checklist. Deleting a class never touches groups — it's an organizer overlay only. Students see none of it. EN/ES under collaboration.classes; guardrail test added (79 tests).
- Group assignments v1 (2026-06-11, in production via `0d5386dc`): new `workspaceAssignments` collection (title + optional instructions, no due dates). Owner or effective supervisor posts to a group; cross-posting uses a PER-GROUP PICKER of the teacher's other active postable groups (Francisco teaches multiple classes that accumulate over terms, so "post to all my groups" is deliberately NOT offered; archiving a class hides its groups from the picker). Assignments are an optional overlay on the verbal hand-in workflow: untagged uploads are first-class everywhere, the upload "for assignment" dropdown only renders when assignments exist, and students see no Assignments section in groups that have none. Group page lists assignments with works/turned-in rollups, uploads and Fountain creations can tag an assignment (`screenplays.assignmentId`, set at creation only), rows show an assignment chip, and the activity feed logs assignment_created/deleted. The ADDITIVE rules block for `workspaceAssignments` was dry-run compiled and DEPLOYED to the live project on 2026-06-11 (safe: no existing rules touched; production code doesn't reference the collection yet). securityRules.test.ts has a guardrail for the block (78 tests total). EN/ES strings under collaboration.assignments ("Tareas").

Local checks on 2026-06-01:

- `npm run test:run` passes: 72 tests across 8 files.
- `npm run build` passes. Latest build emitted `main.5bf19c76.js`, `4381.502476a9.chunk.js`, `4287.91b132f0.chunk.js`, `4649.5fc1a464.chunk.js`, `6025.aafa9326.chunk.js`, and `runtime.9403c756.js`.
- Firebase CLI and `gcloud` are both authenticated as `iam@myfilmjobs.com`; `gcloud` project is `my-film-jobs`.
- `firebase deploy --project my-film-jobs --only firestore:rules` succeeded after project-management rule hardening. The rules dry run also compiled successfully before deploy.
- Commit `56866a2b` (`Harden project management Firestore rules`) was pushed to `main`; GitHub Actions run `26768768291` completed successfully and deployed production Hosting.

Live production QA on 2026-06-01:

- Auth sanity remains verified from the latest production pass: fresh email/password signup is forced to `/verify-email`; direct `/` access redirects back while unverified; verified email/password login enters the app; Google sign-in button remains visible.
- Home, Collaboration, and Screenplay Viewer loaded with CSS intact after the production CSS extraction change.
- EN -> ES -> EN language toggle worked without blank text or client errors.
- Production grading CSV export passed after `0a461f79`: the downloaded CSV included the student, screenplay, annotation, tag, teacher author, resolved `Yes` and `No` states, `Review status`, `Review note`, `Changes requested`, and the teacher review note text.
- Mobile PDF screenplay viewer smoke passed at 390px width against production: the PDF canvas rendered, the collaboration side panel defaulted collapsed, the panel did not cover the document, there was no horizontal overflow, and no console errors were observed.
- Successful disposable CSV/PDF QA data was cleaned up after testing:
  - `codex.csv.teacher.1780323486990@example.com`
  - `codex.csv.student.1780323486990@example.com`
  - `codex.csv.teacher.1780323846411@example.com`
  - `codex.csv.student.1780323846411@example.com`
- After Firebase CLI reauth, the earlier failed CSV attempt cleanup was completed by deleting the two orphan public `crewProfiles`, the two known first-run `workspaceMemberships`, and the two exact failed-test workspace IDs:
  - `crewProfiles/RDRa6IhS76dWBXQKIHWS5TiOO7s1`
  - `crewProfiles/w3yLq0lNmCeCrYbw37RqhfFHPxk2`
  - `workspaceMemberships/codex_csv_ws_1780323197646_RDRa6IhS76dWBXQKIHWS5TiOO7s1`
  - `workspaceMemberships/codex_csv_ws_1780323197646_w3yLq0lNmCeCrYbw37RqhfFHPxk2`
  - `workspaces/codex_csv_ws_1780323197646`
  - `workspaces/codex_csv_ws_1780323332157`
- Public `crewProfiles` queries now return no matches for the `codex.csv.*.1780323197646@example.com` and `codex.csv.*.1780323332157@example.com` disposable accounts.

Last full student/teacher collaboration QA:

- Student account: `codex.qa.student.20260531-003504@example.com` / `Codex QA Student 2026-05-31`
- Teacher account: `codex.qa.teacher.20260531-003504@example.com` / `Codex QA Teacher 2026-05-31`
- Workspace: `qDc2q2bNvq6GU6Aet8gD`
- Fountain screenplay: `mZZxdF6yX5vDAD2jv7lh`
- Covered: workspace creation, invite accept, teacher self-promotion, annotation, tag, @mention, request-changes note, student address flow, delete protection, activity/history, and grading report path.
- Do not store their password in git. Reset in Firebase Auth or recreate accounts if another agent needs to reuse them.

Deployment status:

- GitHub Actions Hosting deploy for commit `56866a2b` succeeded and deployed the project-management rule hardening companion code.
- Firestore rules were deployed directly from local after project-management access hardening.
- GitHub Actions Functions deploy run `26719755692` succeeded from commit `86b576a4`.
- All 18 Gen 2 Cloud Functions were confirmed `ACTIVE` on `nodejs22`.
- GitHub workflow actions were upgraded to Node 24-compatible majors: `actions/checkout@v6`, `actions/setup-node@v6`, and `google-github-actions/auth@v3`.

Auth-deletion cleanup trigger (2026-06-02) — DEPLOYED to production (`onAuthUserDeleted(us-central1)`, Node.js 22 **1st Gen**, `✔ Successful create operation`; surgical `firebase deploy --only functions:onAuthUserDeleted` from `iam@myfilmjobs.com` after a `firebase login --reauth`):

- New module `functions/src/onAuthUserDeleted.ts`, exported from `functions/src/index.ts`. A **1st-gen** `functions.auth.user().onDelete` trigger (`firebase-functions/v1`; coexists with the Gen 2 functions). Fires on EVERY auth deletion path — Console, Admin SDK, and in-app self-delete — which is the durable fix for the "deleted-in-Auth user still shows in Crew" problem (Console deletes bypass the client cleanup; no auth trigger existed before).
- Purpose: when an Auth user is deleted, remove their web-app footprint so they stop appearing (e.g. the Crew directory backed by `crewProfiles`).
- DELIBERATELY CONSERVATIVE scope (runs automatically, no human confirming at delete-time). DELETES only unambiguously-personal data: `crewProfiles/{uid}` (the directory profile — core ask), `UserCollections/{uid}`, `users/{uid}` (+ its `notifications`/`savedJobs`/`favoriteApplicants` subcollections), `userPreferences/{uid}`, `emailTracking/{uid}`, the user's own `workspaceMemberships` docs, the user's own top-level `notifications`, and strips the uid from member arrays of workspaces they were a MEMBER of.
- PRESERVES shared/collaborative data: workspaces the deleted user OWNS (e.g. a teacher's workspace full of student screenplays) and all screenplays/annotations are LEFT IN PLACE; the trigger logs a warning with the owned workspace IDs for manual review instead of deleting them. This is intentionally more conservative than the in-app self-delete (`cleanupUserWorkspaces`, which hard-deletes owned workspaces) because that path is user-initiated with consent and this one is admin/console-initiated.
- Idempotent + best-effort (missing docs swallowed). `npm --prefix functions run build` passes; `lib/onAuthUserDeleted.js` emitted.
- DEPLOYED 2026-06-02 (see header above), but it NEVER WORKED until 2026-06-13. BUG: 1st-gen functions default to the **App Engine** service account (`my-film-jobs@appspot.gserviceaccount.com`), which on this project lacks Firestore access — every invocation died on its first `.get()` with `PERMISSION_DENIED` (Admin SDK bypasses rules, so that denial is IAM, not rules). The post-deploy verification had been left as a TODO, so it stayed hidden until the 2026-06-13 security test surfaced the error in the logs. FIX (2026-06-13): pinned the function to the **Compute Engine** SA the Gen-2 functions already use — `.runWith({ serviceAccount: "403346239424-compute@developer.gserviceaccount.com" })` in `functions/src/onAuthUserDeleted.ts`. No IAM grant; just runs as an identity that already has Firestore access. Redeployed (`firebase deploy --only functions:onAuthUserDeleted`, `✔ Successful update operation`).
- VERIFIED WORKING 2026-06-13: a throwaway script created a disposable account + `crewProfiles` doc, deleted the Auth account, and 12s later the `crewProfiles` doc read back `exists=false` — i.e. the trigger now runs as the Compute SA and deletes the profile. (Function logs lag a few minutes; the read-back is the definitive proof since only the trigger can delete that doc.)
- GENERAL RULE for any FUTURE 1st-gen function here: it MUST set `runWith({ serviceAccount: "403346239424-compute@developer.gserviceaccount.com" })` or it will hit the same Firestore `PERMISSION_DENIED`. Gen-2 functions get the Compute SA by default and are unaffected.

Teacher-escalation security audit (2026-06-13) — CLEAN. Ran `scripts/negative-test-teacher-escalation.cjs` (PASS — both the rules path and the `setWorkspaceSupervisorMode` callable deny a self-labeled student) and `scripts/audit-teacher-flags.cjs` (via refreshed ADC). Result: exactly **1** `teacherRoles` grant (Francisco, `ozfTOauw44ZAI9FvCBkcpvAr5sy2`); **no real student self-escalations**. The single flagged claimant/election is the known **Codex QA test teacher** (`SS2AATDwuPSRyt2c11IsUck7QCv2`) in the QA test workspace `qDc2q2bNvq6GU6Aet8gD` — test residue, not a live incident.

Notification Phase 2 (server-side notification creation) — FULLY LIVE 2026-06-14. Every active in-app notification flow now writes through Cloud Functions/Admin SDK, and client creation is denied for top-level `notifications`, `users/{uid}/notifications`, and `crewProfiles/{uid}/notifications`.
- Server writers cover job applications/status/messages, chat messages, workspace invitations/responses, review status, supervisor annotations/tags, @mentions, legacy + v2 follow requests/acceptance, interviews, and manual screenplay collaborator additions.
- Annotation/tag documents carry capped `mentionedUserIds`; the server filters recipients to current screenplay/workspace participants. Rules verify `supervisorAtAuthorTime` against the actual workspace supervisor state instead of trusting the client.
- Manual collaborator additions use authenticated callable `addScreenplayCollaborator`, avoiding the noisy teamMembers-diff approach that would notify once per screenplay when a workspace invitation is accepted.
- Notification sender names are resolved server-side from profiles. Chat recipients come from the authoritative conversation participant list, and interview recipients come from the parent application.
- Legacy dead client notification helpers and the unused application-message path were removed. Chat email remains server-throttled to at most one email per conversation/recipient per 30 minutes.
- Follow rules now require the target user to accept pending requests; the requester cannot manufacture an accepted notification.
- Behavioral rules coverage added with `@firebase/rules-unit-testing`: fourteen emulator tests cover notification authority, follow acceptance, mention fields and supervisor provenance, verified-teacher self-election, public/private profile reads, server-owned search indexes, conversation message ownership, screenplay access/deletion, and the supervisor/student scene-mark deletion matrix. The production Hosting workflow runs these tests before build/deploy.
- Firebase App Check monitoring rollout started 2026-06-14: the production web app is registered with a domain-restricted reCAPTCHA Enterprise score key, one-hour token TTL, and the default 0.5 risk threshold. The client initializes App Check before Auth/Firestore/Storage and CI requires the site key. Enforcement remains OFF until production metrics show legitimate traffic is overwhelmingly verified; localhost requires an explicit registered debug token.
- Profile privacy + indexed collaboration search are live as of 2026-06-14. Anonymous directory reads require `isPublished == true`; new profiles default private. Invite search now uses the authenticated `searchCrewProfiles` callable against server-maintained normalized prefixes, and class roster/group previews use `getCrewProfilesByIds` instead of downloading all profiles. All 213 existing profiles were backfilled; clients cannot write `searchPrefixes` or `searchIndexVersion`.
- Indexed project membership lookup completed 2026-06-14. `ProjectCrewService.getProjectsForCrewMember` now queries `Projects.crewMemberIds` with `array-contains` and verifies the nested membership is still active instead of downloading every project. All crew add/remove, permission/status, and invitation-acceptance writes keep the ID array synchronized. Production CI runs the idempotent `projectCrewMemberIdsV1` migration before deploying the client, so legacy projects are normalized before the query ships.
- Release order completed directly with Firebase CLI as `iam@myfilmjobs.com`: Functions first (all seven new functions created successfully), Hosting second (`main.ac74234f.js`), then Firestore rules. Rules dry-run and release both compiled successfully.

Known inert test-data leftovers (Francisco to delete later, intentionally left in place 2026-06-13; all invisible to real users):
- `workspaces/codex_sec_ws_1781387004607` ("Sec Test WS") — orphan from the negative test; owner `wV5rm8n6BcX91aHM3HtvRWMvSk42` + member `ExYI082wT4ZwH2or5PTQwO4gwn72` are both deleted accounts. (The test script's cleanup bug that created it is now fixed — it soft-deletes before hard-deleting — so future runs won't orphan.)
- QA residue: `selfElectedSupervisors` entry for `SS2AATDwuPSRyt2c11IsUck7QCv2` in workspace `qDc2q2bNvq6GU6Aet8gD`, plus the `Codex QA` teacher/student profiles (`SS2AATDwuPSRyt2c11IsUck7QCv2`, `uSBIqpjvIZTa4oEToqfBG7zoLds2`). Kept for QA reuse per the QA note above; clean up if no longer needed.
- Note (pre-existing, not from this change): the deploy surfaced a `functions.config()` / Cloud Runtime Config DEPRECATION NOTICE — those APIs shut down March 2026 and any function still relying on `functions.config()` will fail to deploy after that. Fold into the deferred `firebase-functions` upgrade work (migrate to the `params` package; `firebase functions:config:export` assists).

Teacher-privilege hardening (2026-06-10) — CODE COMPLETE, NOT YET DEPLOYED:

- Vulnerability closed: supervisor self-election was gated on `crewProfiles.isTeacher` / `profileType == 'teacher'`, which are USER-WRITABLE fields (the profile editor at `EditCrewProfile.tsx` writes them) — any student could mark themselves a teacher and self-elect supervisor (grading CSV access, teacher-styled annotations).
- New privilege source of truth: `teacherRoles/{uid}` — existence == admin-verified teacher. Rules: self-read only, `allow write: if false` (Admin SDK only). `profileIsTeacher()` replaced with `isVerifiedTeacher()` checking that collection; `crewProfiles` teacher fields are now cosmetic/display-only and must never gate privileges again.
- Client: `CollaborationHub.tsx` teacher gate now reads `teacherRoles/{uid}` existence instead of profile flags.
- Admin scripts (ADC auth, dry-run by default): `scripts/audit-teacher-flags.cjs` (read-only: lists teacher claimants vs grants, plus `selfElectedSupervisors` entries lacking a grant) and `scripts/grant-teacher-role.cjs <uid> [--revoke] --apply`.
- Guard test added to `securityRules.test.ts` (locks `isVerifiedTeacher`/`teacherRoles` shape, forbids regression to crewProfiles-field gating). `vitest run` 74/74 green; `tsc --noEmit` clean.
- DEPLOY ORDER (not yet done): (1) run audit script, (2) grant `teacherRoles` to every legitimate teacher found, (3) `firebase deploy --only firestore:rules`, (4) deploy Hosting for the CollaborationHub change, (5) re-run audit; remove any ungranted `selfElectedSupervisors` entries. Granting BEFORE the rules deploy avoids locking real teachers out of self-promotion; the brief overlap window is no worse than the status quo.
- Residual (deliberate): students can still cosmetically label themselves "Teacher" in the directory (`crewProfiles` display fields stay user-writable so the existing profile-type UI keeps working). Locking that down is a product decision — e.g. hide the teacher option behind verification — tracked separately. Full review: `ROBUSTNESS_REVIEW.md`.

Review-workflow language de-escalation (2026-06-11) — locale-only, EN/ES:

- Product decision: the teacher enters workspaces as a collaborator/supervisor; evaluation happens outside the system. "Approved" risked reading as a grade/endorsement.
- All `reviewStatus` UI strings, activity verbs, and review notifications reworded: "Teacher review" → "Feedback", "Submitted for review" → "Shared for feedback", "Approve/Approved" → "Mark feedback complete / Feedback complete" (description explicitly says it is not a grade or endorsement). i18n KEYS and Firestore status values (`draft/submitted/changes_requested/approved`) are UNCHANGED — no code, rules, or data migration involved.
- Verified: both locale JSONs parse; `vitest run` 74/74 green.
- Also confirmed during this work: invitation acceptance (functions/src/workspaceInvitations.ts) writes no review status — a screenplay showing "approved" means a supervisor pressed the (then-named) Approve button; `reviewStatusUpdatedBy` records who.

Session handoff (2026-06-11) — open items, in priority order:

1. Pulp Fiction screenplay (workspace member Anny Polanco) is stuck at status `approved` ("Feedback complete") from a supervisor click on 2026-05-29. Supervisors CANNOT undo (UI + rules both restrict draft/submitted transitions to non-read-only members). Fix: uploader or workspace owner uses "Return to draft" → "Share for feedback". Note: the activity record `Francisco Valdez approved Pulp fiction` is a `review_approved` entry — only the review-status handler writes those; invitation acceptance writes none. The owner believes he was approving group membership; treat as the UX trap it is, not a data bug.
2. PROPOSED, NOT BUILT — supervisor "Reopen feedback" undo: add to `isScreenplayReviewStatusUpdate` a supervisor-only transition `changes_requested|approved → submitted`; mirror in `ScreenplayViewer.tsx` (`reviewerAllowed`) + a reopen button + EN/ES locale keys.
3. Unverified: the vulnerability negative test — confirm a student account with self-set teacher profile labels CANNOT self-elect supervisor in production (rules deployed 2026-06-11; teacherRoles grant exists for owner uid ozfTOauw44ZAI9FvCBkcpvAr5sy2).
4. Unexplained: `scripts/audit-teacher-flags.cjs` reportedly printed no output on the owner's machine while the grant script worked with the same ADC. Re-run and capture stdout/stderr.
5. CI is structurally blind: deploy-production.yml runs no typecheck/tests and its smoke test only warns on a static file — it went GREEN during the 2026-06-10 production outage (missing chunk 717). Add typecheck + vitest gates and a post-deploy bundle-integrity check (fetch live index.html, curl every referenced script, fail on non-200/HTML). Root cause of the mixed-release outage was never pinned; until the smoke check exists, manually verify chunks after every Actions deploy.
6. Security backlog (see ROBUSTNESS_REVIEW.md for file:line detail): monitor the App Check rollout before enabling enforcement; split sensitive profile/contact data from signed-in identity lookup if stronger member-to-member privacy becomes a requirement; cosmetic teacher self-labeling in profile editor is still possible (display-only since the teacherRoles hardening, but can mislead students). Anonymous `crewProfiles` reads now require explicit publication, and notification authority, conversation message editing, and `emailSend` restrictions are hardened.
7. Engineering backlog: continue adding emulator tests when a rule boundary changes; add Sentry, a staging project, a backup restore drill, ESLint, component decomposition for ScreenplayViewer/CollaborationHub, Firestore offline persistence, and the firebase-functions package upgrade.

Robustness pass (2026-06-11, evening) — CODE COMPLETE, NOT YET DEPLOYED. All local checks green: `tsc --noEmit` (app) clean, `functions` build clean, `vitest run` 77/77 (was 74; +3 guards). Production build compiles (verified to a temp dir; the sandbox cannot overwrite the committed `dist/`, but CI builds from a clean checkout). Nothing was deployed — deploy is owner-only from `iam@myfilmjobs.com`. Deploy order is at the end of this section.

1. **CRITICAL — teacher→supervisor self-election is STILL OPEN in production (now fixed in code).** The 2026-06-10/11 hardening fixed `firestore.rules` (`isVerifiedTeacher` → `teacherRoles/{uid}`) and the `CollaborationHub` UI gate, but the client self-elects through the **`setWorkspaceSupervisorMode` callable** (`CollaborationHub.tsx:531`), which runs with the **Admin SDK and bypasses Firestore rules**. The callable (`functions/src/workspaceSupervisors.ts`) still gated on `crewProfiles.isTeacher`/`profileType` — user-writable fields. So a student could self-label as teacher and call the function directly to self-elect (grading CSV access, teacher-styled notes). Confidence this was exploitable pre-fix: high (client uses the callable; callable uses Admin SDK; gate read user-writable fields — all confirmed in code). FIX: rewrote the callable's gate to `isVerifiedTeacher()` = existence of `teacherRoles/{uid}`, matching the rules. **This is the real closure of the vulnerability the prior handoff believed was already closed. It takes effect only after a Functions deploy** (`firebase deploy --only functions:setWorkspaceSupervisorMode`). Guard test added (`securityRules.test.ts`) so it cannot silently regress.
2. **Supervisor "Reopen feedback" undo — BUILT.** Unblocks the Pulp Fiction "Feedback complete" dead-end. Rules: `isScreenplayReviewStatusUpdate` gained a supervisor-only `changes_requested|approved → submitted` branch (supervisors still cannot set `draft`). Client: `ScreenplayViewer.tsx` `handleReviewStatusChange(..., isReopen)` + a "Reopen feedback" button shown to supervisors on finished states; notifies the author (`review_reopened`); activity verb `review_reopened`. Locale keys added EN/ES (`actions.reopen`, `toasts.reopened`, `verbs.review_reopened`, `notifications.reviewReopened`). Guard test added. NOTE: Pulp Fiction can be cleared either by the uploader/owner (Return to draft → Share for feedback) OR, once this deploys, by a supervisor clicking Reopen feedback.
3. **CI hardening — DONE** (`.github/workflows/deploy-production.yml`). Added `tsc --noEmit` + `npm run test:run` gates before the build, and a **failing** post-deploy "Verify deployed release integrity" step: it confirms the live `index.html` references the just-built `main.*.js` on both hostnames (retries for CDN), then curls every `dist/*.js|*.css` against production and fails on non-200 OR an HTML content-type (Firebase's SPA rewrite serves `index.html` for missing files, so the content-type check is what actually catches the 2026-06-10 missing-chunk class of outage). `healthz` smoke now fails instead of warning.
4. **Conversation message tampering — VERIFIED + FIXED.** `conversations/{id}/messages/{id}` `allow update` previously let any participant edit `content`/`fileUrl`/`messageType`. Split into a sender-only branch (those content fields) and a non-sender branch (reactions, read receipts, delete-for-me only). Guard test added. Legitimate flows (mark-read, reactions, delete-for-me, sender delete-for-everyone) preserved.
5. **Email HTML escaping — VERIFIED + FIXED.** Only `emailSend` (`functions/src/index.ts`) was vulnerable: it built HTML with template literals, so `senderName`/`message` (from any authed caller) were injected raw. Added an `escapeHtml()` helper and applied it to the HTML part (text part unchanged). The `EmailService` Handlebars templates use double-stache `{{ }}` (auto-escaped) and are safe. RESIDUAL (not fixed, bigger change): `emailSend` is `invoker:'public'` and accepts an arbitrary `to`/`subject`/`message` from any authenticated user — an email-relay/spoofing surface. Tighten by moving sends server-side or constraining recipients; tracked in the backlog.
6. **Audit script silent-run — RESOLVED by hardening.** `scripts/audit-teacher-flags.cjs` always printed headers, so a truly silent run almost certainly meant the Firestore reads hung on missing/unauthorized ADC while firebase-admin retried quietly (not >90% certain of the exact cause). Added a startup banner before any async work + a watchdog timeout that fails loudly with an auth fix-it message, so it can never run silently again.
7. **Negative security test — script written, live run handed off.** `scripts/negative-test-teacher-escalation.cjs` creates disposable accounts, self-labels as teacher, and asserts BOTH the direct-write (rules) and callable paths are denied, then cleans up (also exercising `onAuthUserDeleted`). I could NOT run it: the agent sandbox has no network route to `*.googleapis.com`, and it must run AFTER the Functions deploy or PATH 2 will (correctly) report the vuln as open. Run it locally with ADC/web config present.

DEPLOY ORDER for this pass (owner, from `iam@myfilmjobs.com`):
1. `firebase deploy --only firestore:rules` (reopen-feedback + message-tampering rule changes; dry-run compiles first).
2. `firebase deploy --only functions:setWorkspaceSupervisorMode,functions:emailSend` (closes the callable escalation; ships email escaping). Confirm both report ACTIVE.
3. Push to `main` so the hardened Actions workflow builds + deploys Hosting (ScreenplayViewer reopen UI + locales). The new release-integrity gate will fail the run if chunks are missing.
4. Run `node scripts/negative-test-teacher-escalation.cjs` → expect "PASS — both vectors denied."
5. Run `node scripts/audit-teacher-flags.cjs` (ADC) and capture output; remove any `selfElectedSupervisors` entries lacking a `teacherRoles` grant.

## Release — 2026-06-12

PRODUCTION RELEASE:

- Francisco approved the development state and requested commit + deploy. This release commits the scene-feature review fixes (shared/tested slug parser; `supervisorAtAuthorTime` scene-mark provenance; `scene_removed` activity logging; popup height, position-aware number prefill, memoization, precise note navigation, and scoped jumps), the "Your classes" Add/✓ pill UI, and ambient stylesheet declarations that remove editor-only TS2882 noise.
- The tightened `screenplayScenes` Firestore rules were already live after a dry-run deployment; this release brings the repository back in sync with production.
- Release gates passed immediately before commit: `npx tsc --noEmit`, 86/86 Vitest tests, and `npm run build`. Pushing `main` deploys production Hosting through the hardened GitHub Actions workflow and its live bundle-integrity checks.
- Useful production spot checks: hyphenated slug prefill (`EXT. DRIVE-IN - NIGHT` stays whole), supervisor can delete student scene marks but not vice versa, and the class Add/✓ pill rows behave correctly.
- Approved follow-up (2026-06-12, production deploy via `main` push): (1) `parseSlugText` now has an explicit separator contract — ASCII `-` separates location/time only when spaced, so `DRIVE-IN` and `DAY-FOR-NIGHT` remain whole; typographic en/em dashes from PDF extraction also work without spaces. Exact `EXT. DRIVE-IN - NIGHT`, unspaced em-dash, and non-breaking-hyphen tests added. (2) Scene-mark permissions now have an explicit test matrix: supervisor can delete a student mark, a student manager cannot delete a supervisor-authored mark, and authors can delete their own. UI and Firestore rules both use the same supervisor-at-author-time moderation model. (3) Class Add/✓ pills now track pending writes with a `Set<classId>` instead of one nullable ID, so toggling two classes cannot prematurely re-enable a still-pending pill. Verified: TypeScript clean, 88/88 tests, production build compiles; deployed to https://my-film-jobs.web.app with matching entry assets and no browser console errors (first CLI attempt stalled during a Cloud Functions rewrite lookup after upload; retry released normally).
- Safari console cleanup (2026-06-12, PRODUCTION via `1f87edcc`): removed routine `AuthProvider` initialization/listener/auth-state logs and the `AppContent` render log; render-level messages ran on normal state changes and made healthy auth startup look suspicious. Error logs remain. The reported `h1-main.js` `bgMessageCallback/noListeners` and unreturned-promise messages are not in the repo or deployed assets and are injected by Safari/extension tooling, so page code cannot fix them. Verified: TypeScript clean, 88/88 tests, production build compiles (`main.e52d1144.js`), a fresh browser session produced zero app logs/warnings/errors on startup, and production Actions run `27438667763` succeeded.
- Firestore Safari transport follow-up (2026-06-12, PRODUCTION via `1f87edcc`): replaced global `experimentalForceLongPolling` with `experimentalAutoDetectLongPolling`. Firebase has enabled auto-detection by default since SDK 9.22; forcing long polling degrades performance and creates more interruptible `Listen/channel` requests, which Safari reports as "due to access control checks" when navigation/privacy controls terminate one. Realtime listeners remain enabled and long polling is still selected automatically when the network requires it. Verified: TypeScript clean, 88/88 tests, production build compiles (`main.1fbdf95b.js`), and production Actions run `27438667763` succeeded. The Safari retest showed a valid WebChannel `noop`/`targetChange` checkpoint with a resume token immediately before the warning; this confirms Firestore received listener state before Safari interrupted the request. Treat it as cosmetic while live updates continue and investigate only if the listener stops reconnecting.
- Annotation/tag rule parity (2026-06-12, PRODUCTION via `26ab8893`; Firestore rules released directly first): `screenplayAnnotations` and `screenplayTags` creates now validate required/allowed keys, screenplay/user/project identifiers, timestamps, page/position anchors, author/avatar lengths, resolved/supervisor flags, body limits (annotation 5000, tag/reply 2000), tag category enum, and color length. Annotation reply updates are append-only: one capped, well-formed reply authored by the caller may be added, but a participant can no longer replace or erase reply history. Resolve updates require a boolean and retain the existing moderation gates. Matching client `maxLength` values added; the unused reply-removal path was deleted. Rules dry-run compiled and released successfully; production Actions run `27447963605` passed typecheck, 89 tests, build, bundle-integrity verification, and health smoke.
- Final Draft-style scene categories (2026-06-12, PRODUCTION via `26ab8893`): the selected PDF scene detail now has a three-pane breakdown view — Categories (scene/all counts), Scene Tags, and All Tags across the screenplay. Selecting a category filters both tag panes; tag color, resolved styling, page, and click-to-jump behavior remain intact. Annotations stay in their own scene section. No data migration/index required: `tagType` is passed into the existing in-memory scene-note model. EN/ES strings and a focused category-filter component test added. Production Actions run `27447963605` succeeded and myfilmjobs.com serves `main.f2b6b582.js`.
- Fountain live scene synchronization (2026-06-12, PRODUCTION via `24922b3a`): `FountainViewer` now publishes both its initial source and every Firestore source snapshot to `ScreenplayViewer`, so the scene navigator tracks live edits instead of continuing to parse the screenplay source captured when the modal opened. Switching screenplays also publishes the new initial source before the subscription responds, avoiding stale scene rows during the transition. Focused subscription test added. Verified: TypeScript clean, 90/90 tests, production build compiles, development Hosting/browser smoke clean, and production Actions run `27448157390` passed bundle integrity and health checks.
- Group invitation function wording (2026-06-12, FUNCTION LIVE): `respondToWorkspaceInvitation` keeps the existing i18n keys and Firestore field names but now uses "Group" instead of "Workspace" in its English notification fallbacks and callable errors; the missing-name fallback is now "group". Functions TypeScript build passed and the isolated Node.js 22 Gen 2 function deploy completed successfully.
- Fountain persistent scenes + Movie Magic metadata (2026-06-13, FULLY LIVE via `586041b6` / Actions run `27478840515`): the Fountain editor now has a live scene navigator that recognizes `INT.`/`EXT.` headings while typing. Debounced saves reconcile headings into stable `screenplayScenes` documents; exact anchors/headings/ordinal fallback preserve IDs and metadata across inserted lines or renamed headings, removed headings are retained as hidden orphan records, and untouched automatic scene numbers renumber while edited numbers remain fixed. PDF and Fountain scenes now share Script Day, Unit, Sequence, Est. Time, Synopsis, Note, and automatically estimated page eighths; every current screenplay participant can edit metadata, while only screenplay editors may update Fountain source anchors. Fountain INT/EXT/location/time stay source-controlled. Both CSV reports include the five production fields, and scene search includes their values. EN/ES strings and focused reconciliation/permission tests added.
- `emailSend` relay restriction (2026-06-13, FULLY LIVE: function Actions run `27478646547`, client Hosting run `27478840515`): the client now sends its Firebase ID token; the HTTP function accepts only authenticated callers, registered-account recipients, allowlisted notification templates, bounded payloads, and a server-side 1-second/50-per-day caller quota. Non-system sender names are derived from the verified token.
- Firestore release note (2026-06-13): local Firebase CLI credentials expired before the rules dry-run. A production-workflow rules step was tested, but the Hosting service account lacks Firebase Rules API permission (`403` on `firebaserules.googleapis.com:test`; run `27478643915`), so it was removed rather than leaving every Hosting release blocked. The new client is backward-compatible during this gap: Fountain source saves succeed and scene reconciliation logs a non-blocking error until the new rules are released. RESOLVED 2026-06-13: a `firebase deploy --only firestore:rules` (dry-run compiled clean, then released) reported `latest version of firestore.rules already up to date, skipping upload` — i.e. the committed scene-metadata ruleset was ALREADY LIVE in production; the deploy just re-confirmed it. No rules are pending.
- Verification for the 2026-06-13 scene/email increment: app TypeScript clean, Functions TypeScript clean, all 97 tests pass, production webpack build compiles, locale JSON parses, and production serves `main.4d10327a.js`. Actions run `27478840515` passed bundle integrity + both health checks; signed-out production `/collaboration` redirects correctly to `/login`. The browser session was signed out, so authenticated Fountain interaction remains a post-rules spot check.

WORKFLOW NOTES for the next agent:

- Process rhythm established with Francisco: build → `npm run deploy:dev` (https://my-film-jobs.web.app, same live Firebase backend) → he tests → HE usually commits+pushes himself (commit messages like "moviendo"/"ongoing v1"); push to `main` deploys production. Firestore rules deploy from CLI (`--dry-run` first); his CLI auth expires often — he must run `npx firebase login --reauth` (iam@myfilmjobs.com).
- Keep THIS file updated after every meaningful step (his standing instruction). EN + ES locales for every new string ("tú" form in Spanish; classes are "clases", assignments "tareas", groups "grupos").
- Run a /code-review consolidation pass before big production pushes — the two run this session each caught real bugs (races, parser bugs, rules gaps).

BACKLOG (Francisco-aligned, in rough priority order):

1. Scene feature depth, as the class uses it: (a) Final Draft-style Categories | Scene Tags | All Tags filtering — DONE in production 2026-06-12; (b) Movie Magic fields (Script Day, Unit, Sequence, Est. Time, automatic page-eighths) — CODE COMPLETE 2026-06-13; (c) editable metadata + stable persisted IDs for Fountain-derived scenes — CODE COMPLETE 2026-06-13; (d) `ScenesPanel`, `FountainPages`, and the editor navigator still invoke the same pure pagination utility separately — could share one parsed result only if performance becomes measurable.
2. ~~Harden screenplayAnnotations/screenplayTags rules with the field-type/size validation screenplayScenes now has~~ — DONE and rules deployed 2026-06-12; reply history was additionally made append-only.
3. ~~Cloud Function invitation fallback strings said "Workspace …" in English~~ — DONE and `respondToWorkspaceInvitation` deployed 2026-06-12; i18n keys/schema remain unchanged.
4. Class pages use one-shot loads + Refresh button; could go live-updating.

## Recommended Next Steps (older list, still valid)

1. ~~Notification hardening Phase 2~~ — DONE and fully live 2026-06-14. All active flows are server-side and every client notification-create path is denied by rules.
2. ~~Replace client-side all-profile member search with an indexed search or callable search endpoint before larger classroom use.~~ — DONE and live 2026-06-14. Server-maintained prefixes power the bounded callable search; known roster IDs use a separate batched callable.
3. Add lightweight automated tests around review-status transitions, @mention matching, supervisor permission gating, and grading CSV row generation.
4. Plan a separate `firebase-functions` package upgrade; deploy logs warn the current package is outdated and may have breaking changes when upgraded.
5. ~~Lower the screenplay/project-document upload cap~~ — DONE 2026-06-01 (`b3e83fb9`). `CollaborationHub` now uses `MAX_UPLOAD_BYTES` (25MB, = the Storage `isDocumentUpload` cap) for all default `maxFileSize` values, and `uploadSingleScreenplay` rejects oversized files up front with a localized `fileTooLarge` toast instead of letting them fail opaquely at Storage. Hosting-only (no rules change). Lower both `MAX_UPLOAD_MB` and storage.rules together if a tighter cap (e.g. 10MB) is later wanted.
6. Reduce long-term maintenance risk in `ScreenplayViewer.scss` and the large collaboration components after the assignment-critical flow is stable.

## Completed Plan - Phase 2: Server-Side Notification Creation

Completed and deployed 2026-06-14. The inventory below is retained as the implementation record; the server-only rule shown here is now live for every notification collection.

Goal and end rule: make top-level notifications creatable only by Cloud Functions
using the Admin SDK, ending at this rule:

```rules
match /notifications/{notificationId} {
  allow read, update, delete: if ownsUserId(resource.data);
  allow create: if false;
}
```

This is the complete fix because clients can no longer create arbitrary
notification documents at all. Phase 1 reduced damage by blocking external links
and oversized payloads, but a signed-in client can still create spam or
impersonation-shaped notifications for any `userId`. `create: if false` closes
that vector; server triggers still work because the Admin SDK bypasses rules.

Prerequisite: normalize notification writes through one canonical doc builder
before migrating event types. Current client writes have schema drift: social uses
`relatedUserId`; job/interview writes often omit `senderId`; collaboration writes
`senderId`, `senderName`, `titleKey`, `bodyKey`, and `i18nParams`. The builder
should own the exact shape:

```ts
{
  userId,              // recipient uid
  type,
  title, body, message, // English fallback strings; message mirrors body
  titleKey, bodyKey, i18nParams,
  link, actionUrl,    // internal-relative only; actionUrl mirrors link
  relatedId,
  applicationId, relatedApplicationId,
  senderId, senderName,
  status,
  metadata,
  isRead: false,
  read: false,
  createdAt,
  timestamp
}
```

The keys+params/render-at-read design means triggers do not need server-side
i18n. Functions should write `titleKey`, `bodyKey`, `i18nParams`, plus English
fallback `title/body/message`; the recipient's client renders the final localized
text when the notification is read.

Per-event-type migration loop, repeated one notification type at a time:

1. Add or extend the Cloud Function trigger to write through the canonical
   builder. Keep the current client write in place for now.
2. Run `npm --prefix functions run build`, then deploy only the affected
   function(s).
3. Verify in production with logs plus the recipient's bell/inbox. Check the
   document shape, link, `read/isRead`, fallback text, and localized rendering.
4. Remove the client-side write for that event, run `npm run build`, push/deploy
   Hosting if frontend code changed.
5. Re-test that event for duplicates and missed notifications, then update this
   overview before moving to the next type.

Sequencing rule: deploy the trigger before removing the client write. A brief
duplicate-notification window is safer than a missed notification. Flip
`allow create` to `false` only after every event type below is migrated and
verified. Then update `src/securityRules.test.ts` from the Phase 1 link/cap guard
to an explicit `allow create: if false` guard.

Event inventory:

| Event | Client write refs | Server trigger status | Migration action |
| --- | --- | --- | --- |
| Chat message | `src/services/messagingService.ts:711` | `functions/src/index.ts:1768` `notifyNewMessage` exists for email only | Extend it to write in-app before email preference/cooldown early returns. |
| Legacy follow request | `src/services/socialService.ts:78`, helper writes at `src/services/socialService.ts:422` | `functions/src/index.ts:1718` `notifyFollowRequest` exists for email only | Extend create trigger to write in-app to `toUserId`. |
| Legacy follow accepted | `src/services/socialService.ts:186`, helper writes at `src/services/socialService.ts:422` | No accepted-update trigger | Add `followRequests/{requestId}` update trigger for `status: accepted`. |
| v2 follow request | `src/services/socialService.v2.ts:102`, helper writes at `src/services/socialService.v2.ts:429` | No `follows` create trigger | Add `follows/{followId}` create trigger for pending requests. |
| v2 follow accepted | `src/services/socialService.v2.ts:138`, helper writes at `src/services/socialService.v2.ts:429` | No `follows` accepted-update trigger | Add `follows/{followId}` update trigger for accepted requests. |
| Social collaboration request | `src/services/socialService.ts:952` | No trigger and no durable request collection confirmed | Confirm whether this path is still used. If used, migrate to a real request doc + trigger/callable; if unused, remove or disable. |
| Job application created/self-confirmation | `src/services/jobApplicationService.ts:397` | `functions/src/index.ts:1201` notifies job poster, not applicant self-confirmation | Decide whether applicant self-confirmation is still needed; if yes, add it to the create trigger. |
| Job application status | `src/services/jobApplicationService.ts:426` | `functions/src/index.ts:1240` already writes in-app for status changes | Remove stale client helper path after verifying current call sites use the trigger. |
| Job application message | `src/services/jobApplicationService.ts:447` | `functions/src/index.ts:1283` covers `jobApplications/{applicationId}/messages`, not top-level `applicationMessages` | Either add top-level `applicationMessages/{messageId}` trigger or migrate the service to the subcollection path. |
| Workspace invitation created | `src/components/Collaboration/CollaborationHub.tsx:434`, `src/components/Collaboration/CollaborationHub.tsx:450` | `functions/src/workspaceInvitations.ts:74` handles accept/decline only | Add `workspaceInvitations/{invitationId}` create trigger for invitee notification. |
| Interview scheduled | `src/components/JobSearch/InterviewScheduler.tsx:166` | No trigger | Add `interviews/{interviewId}` create trigger. |
| Supervisor annotation/tag | `src/components/Collaboration/ScreenplayViewer.tsx:961` | No trigger | Add `screenplayAnnotations/{annotationId}` and `screenplayTags/{tagId}` create triggers using `supervisorAtAuthorTime` and screenplay `uploadedBy`. |
| Annotation/tag @mentions | `src/components/Collaboration/ScreenplayViewer.tsx:1147` | No trigger | Reuse the annotation/tag create triggers to parse mentions and notify matching collaborators. |
| Collaborator added | `src/components/Collaboration/ScreenplayViewer.tsx:2115` | No trigger | Add `screenplays/{screenplayId}` update trigger comparing `teamMembers` before/after. |
| Review status changed | `src/components/Collaboration/ScreenplayViewer.tsx:2250`, `src/components/Collaboration/ScreenplayViewer.tsx:2266` | No trigger | Add `screenplays/{screenplayId}` update trigger comparing `reviewStatus`. |
| Manual social test notification | `src/components/Social/SocialTestPage.tsx:113` via `SocialService.createNotification` | No trigger | Remove this manual create path or replace it with a safe test of normal flows. |

Risks and gotchas:

- Silent gaps: if a client write is removed before the matching trigger is live,
  that notification type stops. Use logs plus recipient UI checks for every type.
- Duplicate window: trigger-before-client-removal can briefly produce duplicates.
  This is acceptable while migrating; verify and remove the client write quickly.
- Shape drift: off-shape docs can render blank or fail filters. The canonical
  builder and a test guard should lock the field list and defaults.
- Deploy coordination: Functions and Hosting deploy separately; deploy functions
  first, then frontend removal, then rules.
- `src/services/socialService.ts:428` currently writes `link: actionUrl || ''`.
  Keep the empty-string case working until that helper is removed, because Phase 1
  rules intentionally allowed empty links for this path.

## Shared with me + notification deep-link — READY 2026-08-10 (deploy pending)

Problem (teacher-reported): a screenplay shared *with* the user (they're in `teamMembers`) but
living in a group they're **not** a member of was unreachable from the hub — the hub only loads
screenplays via `uploadedBy` + workspace-scoped queries. And the share/review notifications
linked to a generic `/collaboration` with no screenplay target, so clicking them just opened the
hub, not the screenplay. Both symptoms, one root cause: no surface listed "screenplays shared
with me," and the one pointer (the notification) didn't deep-link.

**Fix (client + functions; NO firestore.rules / index change):**
- `CollaborationHub.tsx`: new separate `sharedScreenplays` state fed by
  `onSnapshot(query(screenplays, where('teamMembers','array-contains', currentUser.uid)))` —
  kept **separate** from `userScreenplays` so the teacher's review-inbox / student-work
  aggregations are untouched (zero blast radius). A "Shared with me" section renders in the
  Screenplays tab (`sharedWithMe` = shared docs I didn't upload AND that aren't already in my
  own groups/uploads — deduped so it only shows the previously-unreachable work). The viewer
  modal now opens from `userScreenplays` **or** `sharedScreenplays`; the viewer already loads its
  own annotations/tags, so a shared screenplay opens fully.
- Deep link: a new effect consumes `?screenplay=<id>` (opens the modal, then strips the param so
  closing/refresh doesn't reopen). `functions/src/index.ts`: all 5 screenplay notifications
  (`review_approved` / `review_changes_requested` / `review_reopened` / `review_submitted` +
  `collaborator_added`) now link to `/collaboration?tab=screenplays&screenplay=${screenplayId}`.
- Rule was already live (`148b9b76`, 2026-05-31); `array-contains` on one field needs no
  composite index. Guard test `src/securityRules.test.ts` rewritten: was "does not run the denied
  teamMembers query," now asserts the rule exists AND the hub query is scoped to `currentUser.uid`.
- EN/ES `collaboration.sharedWithMe.{title,subtitle}`.
- Verified: app `tsc --noEmit` clean, `functions` build clean, webpack build OK, 25/25 security
  tests pass, both locale JSONs valid.
- DEPLOY: **push client first** (Hosting auto-deploys), then the notification-link change needs a
  **manual functions deploy** (the "Deploy Firebase Functions" workflow builds from origin/main —
  push before triggering). No new callable, so no invoker/IAM step. No rules/index deploy.

## Known Gaps

- Most collaboration UI behavior is still covered by manual QA. Core notification and permission behavior now has Firestore emulator coverage.
- Member search still scans all crew profiles client-side.
- ~~The supplemental screenplay `teamMembers` collection subscription was removed because Firestore denied that broad list query.~~ RESOLVED 2026-08-10 (see "Shared with me + notification deep-link" below): the `allow list: if isScreenplayTeamMemberData(resource.data)` rule (added 2026-05-31, `148b9b76`) permits a `where('teamMembers','array-contains', uid)` query — every returned doc contains the caller's uid, so each satisfies the rule. Re-enabled as the "Shared with me" surface.
- Public `crewProfiles` reads and authenticated `users/{userId}` reads are intentional current behavior but should be reviewed before broader launch if contact info needs tighter privacy.
- A restore drill has not been performed against Firestore backups. Backups are configured, but a restore into a throwaway database would prove the process.
- Join-request / add-student approval re-elevation edge — FIXED 2026-06-15 (`70826fd5`; functions deployed via run 27590435137): `grantWorkspaceMembershipInTx` in `functions/src/workspaceJoinRequests.ts` now mirrors the trusted `respondToWorkspaceInvitation`, reconciling `supervisorIds`/`viewerIds` with role-aware arrayUnion/arrayRemove — so granting `member` clears any stale supervisor/viewer entry that would otherwise silently re-elevate the user on rejoin. (Found in the 2026-06-15 review.) ALSO FIXED 2026-06-15 from the same review: join-request notification throttle (`ddd3b8b6`, functions deployed via run 27590964083 — only the first pending request from a requester notifies the owner, so a direct-write loop can't keep pinging), and the student "Other groups in your class" panel no longer fails silently (`c2861ef3`, hosting deploy run 27590787962 — shows the `noOtherGroups` message when there's nothing to request, and a load-error message if the directory read fails).

### Teacher add-to-group — DONE 2026-06-15 (Fix #1); groupless-student catch-22 Fix #2 still open

Problem (surfaced while building Class Join Requests): a teacher builds the class roster by
bulk-adding students *via their groups* (`teacherClasses.workspaceIds` → roster derived from
group `memberIds`), so a student in NO group never appears in the class and is left adrift.
The join-request feature inherits the same gap: `classDirectory.memberIds` is the union of
*group* members only, so a groupless student is in no directory → can't see or request any
group. Catch-22: you can't request into a group until you're already visible to the class,
and you're only visible once you're in a group.

**Fix #1 — DONE 2026-06-15 (teacher adds any user directly to a group):**
- `functions/src/workspaceJoinRequests.ts`: extracted shared `grantWorkspaceMembershipInTx`
  (now used by BOTH `approveJoinRequest` and the new callable — the duplication debt is paid
  off within this file; the live `respondToWorkspaceInvitation` path stays untouched). New
  `addStudentToWorkspace` callable: owner/effective-supervisor/class-teacher authz via the
  existing `canApproveJoinRequest`, validates the target account (`admin.auth().getUser`),
  grants role `member` through the shared helper, adds screenplay access, and notifies the
  student (reuses `collaboration.notifications.addedToWorkspace`). Exported from `index.ts`.
- Client: `joinRequestService.addStudentToWorkspace`; `ClassDetailPage` group rows now have an
  "Add student" button → inline `UserAutocomplete` (`searchCrewProfiles`) that adds the picked
  user and refreshes the rollups. EN/ES `collaboration.addStudent.*`. NO firestore.rules / index
  change (Admin SDK callable; the workspace-write trigger refreshes the directory on its own).
  Verified: functions tsc, client tsc + webpack build clean.
- Class ROSTER add (2026-06-15): the roster's dead-end "add student by name" field was replaced
  with the SAME crew search — picking a crew member links the real account by `uid` via the
  existing `addManualStudentToClass` (client-only; the teacherClasses owner-update rule already
  allows it; the roster already resolves uid-linked entries to live profiles + dedupes vs.
  group-derived students). This is the "pick any registered student from the whole crew database
  → add to the class" path the teacher asked for. Verified live in the dev preview: searching
  "fra" returned real crew profiles DB-wide. Note: roster membership alone still grants no group
  access (that's the per-group add, or the still-open Fix #2).
- DEPLOY: `firebase deploy --only functions:addStudentToWorkspace`, then push client (Hosting).
- This ALSO unblocks the adrift student via the common path: the teacher just adds them to a
  group, after which they appear in the class roster + classDirectory.

**Fix #2 — STILL OPEN (optional now):** let class-roster membership (not just group membership)
grant directory visibility — make `rebuildClassDirectory`'s `memberIds` = (active group members)
∪ (class roster linked uids: `manualStudents[].uid`), and stop `onTeacherClassWritten`
early-bailing when only `manualStudents` changed. Then a teacher could add a groupless student
to the roster (no group) and they'd immediately see + request the class's groups. Lower priority
now that Fix #1 covers adding straight to a group.
