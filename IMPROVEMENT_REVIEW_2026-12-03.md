# WhosOnSet / My Film Jobs — Improvement Review (2026-12-03)

Status: COMPLETE. Review ran 15:28 → ~16:01 AST, when a usage limit paused the session; it was resumed at 19:51 (after the planned 19:00 end) only to log one last finding and finalize. Review only: no code, rules, data or deploys were changed. Production was touched read-only (aggregate `count()` queries, rules/IAM/backup/log metadata, public pages).

Progress (2026-12-03, late): Week 1 fixes SHIPPED to production (commit f7e8d282, hosting + functions). A3 steps 1–2 (pending-invitations card + invite email), G1 caching and the localized footer with directory links on the dev site, uncommitted. A1 cleanup: TTL policy enabled on screenplaySessions (approved; deleting). Earlier note: Week 1 code fixes done (A1 code part, A2 + phone bell, A4, A5, B1 steps 1–3, B7b, B10, G4, plus new F82). Not done: A1 TTL cleanup + rules (⚠️ your OK), F-6 (would break the non-interactive functions deploy until the two functions are deleted by hand). Details and dev-site checks: PROJECT_OVERVIEW.md → "Week 1 fixes".

Author: Claude (review pass for Francisco). An early draft of this file was included in commit `dbfda04c` (15:30); later edits are uncommitted — commit, move to `docs/`, or delete as you prefer.

Legend: **P0** = fix soon (bug, security, data risk) · **P1** = high value · **P2** = worthwhile · **P3** = nice to have.
Effort: S (< 1 day) · M (1–3 days) · L (a week+).

## Baseline (verified this session)
- `npx tsc --noEmit`: clean.
- `npx vitest run`: 18 files, 129/129 pass.
- Reachability scan from `src/index.tsx`: **95 source files (~21,200 lines) are never imported** — about a quarter of `src/`.

## How to read this

1. **Top 16** below is the short list to pick to-dos from.
2. **Plans by theme** gives each item a step-by-step plan: files, data-safety notes (⚠️ = touches live Firestore data/rules → needs your explicit OK per the data-safety rule), how to verify, effort.
3. **Usage snapshot** shows what people actually use (it drove the priorities).
4. **Findings log** at the bottom is the raw evidence (F1…F81, in discovery order, not priority order), with file:line references.

## Top 16 (recommended order)

| # | What | Why now | Priority | Effort | Findings |
|---|---|---|---|---|---|
| 1 | Kill the `screenplaySessions` write loop and clean up 636K junk docs | Live cost/perf bug on every PDF viewer open since ~May; fake "presence" feature | P0 | S | F14 |
| 2 | Fix the mobile header (hamburger off-screen on phones) | Signed-out phone users can't open the menu | P0 | S | F24 |
| 3 | Fix group-invite funnel: "Pending invitations" on the Groups page + invite email + join link; "Move to group" for personal uploads | 50% of group invites never accepted; 43% of screenplays sit outside any group; next cohort depends on it | P0 | M | F46, F79 |
| 4 | Tagging fixes: default category bug + prefill tag text from the selection + remember last category | #1 used feature; 74 tags miscategorized; students retype every element | P1 | S | F56, F15 |
| 5 | Chat fixes: read receipts query, duplicate client emails, `/messages` 404 link | Three confirmed bugs in one flow | P1 | S | F27–F29 |
| 6 | Real 404 page + route error element with chunk-reload recovery; remove the broken "Tasks" tab in Groups | Raw "Unexpected Application Error" on bad links and after deploys; Tasks tab can't load (0 tasks ever) | P1 | S | F20, F35, F61 |
| 7 | Make account deletion server-side and safe | Can wipe a user's data and leave the account alive | P1 | M | F31 |
| 8 | Honest homepage + directory copy; empty-jobs strategy; link the directory from nav/footer | Over-claims break your editorial rule; "Browse jobs" → 0 jobs; the SEO directory has no nav/footer links | P1 | S | F18, F19, F23, F68 |
| 9 | Avatar thumbnails + immutable caching for hashed assets | 5–8 MB per directory page on mobile; every visit revalidates JS | P1 | S–M | F21, F4 |
| 10 | Self-host the pdf.js worker; drop the unused html2pdf import; fix the CV PDF (cut at 1 page, last page deleted) | Viewer depends on jsDelivr; profile pages ship 924 KB of unused PDF code; multi-page CVs lose content | P1 | S | F51, F52, F77 |
| 11 | Email digests (make the existing "daily/weekly" setting real) + Spanish emails | Biggest re-engagement lever; current setting is a broken promise | P1 | M | F58, F30, F50 |
| 12 | Breakdown power-ups: element list, breakdown sheets, teacher summary report | Turns the most-used feature into a reason to come back every term | P1 | M–L | F33, F43 |
| 12b | Real web profile (no 2-project cap) separate from the one-page CV | Public profiles show at most 2 projects; the directory's main asset undersells people | P1 | M | F78 |
| 13 | Error reporting (Sentry or similar) + billing/usage alerts | F14 ran 6 months unnoticed; you learn about bugs from students | P1 | S | F34 |
| 14 | Privacy tightening: who can list profiles / read contact & emails | Any throwaway account can scrape 218 profiles' contact data | P1 | M ⚠️ | F6, F7, F55 |
| 15 | Delete the dead code (95 files, ~21K lines) + add ESLint react-hooks | Lower risk for every future change; would have caught F14 | P2 | M | F13, F38 |

## Suggested sequencing

- **Week 1 — safety + quick wins (all client/function code, no data changes except the A1 TTL cleanup you approve):** A1 session loop, A2 mobile header, A4 chat, A5 404/route errors, B7b remove Tasks tab, B1 steps 1–3 (tag default/prefill/order), B10 pdf worker, G4 lazy html2pdf, F-6 remove test endpoints. One `/code-review` pass, then dev site → you test → push.
- **Week 2 — before the next cohort:** A3 invites (pending card + email; links if time), B7c Move to group, G2 error reporting + G3 billing alert, E1 copy + C6b nav/footer, G1 caching, C1 thumbnails (new uploads first, backfill after your OK).
- **Weeks 3–4 — make the core product sticky:** C3b real web profile + text CV, B4 breakdown sheets + B3 element list, B5 teacher summary, B6/B6b review inbox + readable feed, D2 digests + Spanish emails, D3 email provider, A6 account deletion.
- **Month 2:** B11b class setup wizard, C3 onboarding wizard, C5 confirmed credits + public project pages, D1 dashboard, F-1/F-2 privacy tightening (rules ⚠️), B9 Fountain conflict guard, H1–H3 dead code + ESLint.
- **Later / when usage justifies:** B2 auto-detect, B5 reference comparison, B12 stripboard, F-4 storage access model, C6 profile SEO, B13 Fountain features, E2 jobs relaunch.

## Plans by theme

### A. Stop the bleeding (this week)

**A1. `screenplaySessions` loop (F14) — P0, S**
- Root cause: ScreenplayViewer.tsx presence effect (`[currentUser, session?.id]` deps) calls `initializeSession()` → new doc → new id → effect re-runs. Also called from the metadata effect (L663). Sessions are per-user, so presence never worked.
- Plan:
  1. Delete the session/presence code path outright: `initializeSession`, `updateUserPresence`, `removeUserPresence`, the presence `useEffect` (L1797-1841), the `session`/`activeUsers`/`userPresence`/`previousActiveUsers` state, the session listener inside `startRealTimeSync`, and the "Active Users" UI blocks (~L2655-2700, ~L2966). Keep annotations/tags listeners.
  2. If you want presence later, build it properly (see B9) instead of reviving this.
  3. ⚠️ Cleanup of the 636,568 junk docs. Two options, both need your OK: (a) **Firestore TTL policy** on `screenplaySessions.createdAt` (`gcloud firestore fields ttls update createdAt --collection-group=screenplaySessions --enable-ttl`). Every doc's `createdAt` is in the past, so Firestore deletes them all in the background (typically within ~24 h), with no script; cost ≈ 636K deletes ≈ a few cents. (b) A batched delete script with dry-run. TTL is simpler and safer. No user content lives there (only screenplayId, uid, display name, timestamps). Caveat: a TTL policy is permanent for that collection group, so do it only once the client no longer writes there (step 1 first).
- Urgency: the loop only runs while someone has a PDF open, so it's quiet during the current lull (64 docs in December) — fix it before the next cohort, when it ran at ~350K docs/month.
  4. Rules: after the client no longer writes, change `screenplaySessions` to `allow read, write: if false` (additive tightening; dry-run first).
- Verify: open a PDF in the dev site, then run the read-only count script: `screenplaySessions` count must stay flat. Also watch Firestore "writes per day" drop in the console.
- Bonus: check the Firebase billing page for May–Sep to see what the loop cost (~2M+ writes plus rule `get()` reads).

**A2. Mobile header overflow (F24) — P0, S**
- Navigation.tsx right-hand cluster (L~370-540) is always rendered. Plan: below `sm`, render only logo + compact EN/ES toggle + hamburger; move "Blog", "Sign in" and "Sign up" into the mobile panel (keep one primary "Sign up" button in the panel header). Add `min-w-0`/`shrink-0` where needed so the hamburger can never be pushed off-screen.
- Verify at 320, 360, 375, 390, 414 px in EN and ES, signed out and signed in (bell + avatar). Script it: assert `menuBtn.getBoundingClientRect().right <= innerWidth`.

**A3. Group-invite funnel (F46) — P0 for the next cohort, M**
- Step 1 (S, client only): "Pending invitations" card at the top of `/collaboration` (query `workspaceInvitations` where `inviteeId == uid` and `status == 'pending'`; the read rule already allows the invitee). Accept/Decline call the existing `respondToWorkspaceInvitation` callable. Also show a small global banner ("You have 2 group invitations") in the nav for signed-in users.
- Step 2 (S, functions): `notifyWorkspaceInvitationCreated` also sends an email (bilingual, see D2) with a deep link `/collaboration?invite=<id>`; respect a per-recipient cooldown.
- Step 3 (M, functions + rules ⚠️ additive): invite links. New `workspaceInviteLinks/{token}` {workspaceId, role:'member', createdBy, expiresAt, maxUses, uses}; owner/supervisor creates from the group page; `/join/:token` route → if signed out, register then return; callable `joinWorkspaceByLink(token)` validates and reuses `grantWorkspaceMembershipInTx` (workspaceJoinRequests.ts). Teacher variant: class link → adds the student to the class roster (`manualStudents` with uid), which also closes "Fix #2" (groupless students).
- Verify with the existing QA accounts on the dev site; add emulator rules tests for the link collection (owner-only create, server-only `uses`).

**A4. Chat fixes (F27–F29) — P1, S**
1. `markMessageAsRead(messageId)` → `markMessagesAsRead(conversationId, ids[])` using a `writeBatch` (no conversations scan). ChatInterface already knows the conversation.
2. Remove the client `EmailNotificationService.sendChatNotification` call (ChatInterface.tsx:545) and `getUserEmail`; the server trigger already emails with throttle + preference.
3. Fix the server link to `https://myfilmjobs.com/chat?user=<senderId>` (functions/src/index.ts ~L2134), matching the in-app link.
- Verify: two QA accounts on the dev site; one message → one email; read state flips; email button opens the conversation.

**A5. 404 + route errors (F20, F35) — P1, S**
- Add `{ path: '*', element: <NotFoundPage/> }` (localized, with nav, search box, links to Directory/Groups) and an `errorElement` on the root route. In the error element: if the error message matches `ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module`, do one `location.reload()` guarded by a `sessionStorage` flag.
- Optional SEO: in `prerender` (or a tiny function), return HTTP 404 for unknown top-level paths so Google stops seeing soft-404s.

**A6. Safe account deletion (F31) — P1, M ⚠️**
- New callable `deleteMyAccount`: requires a fresh ID token (`auth_time` within 5 min → client re-authenticates FIRST via `reauthenticateWithPopup(GoogleAuthProvider)` or password). The server, with the Admin SDK, deletes personal docs (same list as `onAuthUserDeleted`), anonymizes rather than deletes shared data (conversations stay for the other person with "Deleted user"; owned groups/projects → transfer prompt or soft-delete with 30-day recovery), deletes Storage under `profileImages/{uid}`, `chat-*/{uid}`, `users/{uid}`, then deletes the Auth user LAST.
- Client `cleanupUserData` (~500 lines in AuthContext) goes away.
- Extend `onAuthUserDeleted` with the Storage cleanup too.
- Verify with a disposable account on the dev site (pattern from `scripts/negative-test-teacher-escalation.cjs`).

### B. Script breakdown & class collaboration (the core product)

**B1. Faster, cleaner tagging (F15, F56) — P1, S**
1. Default `selectedTagType` to `'cast_member'` (or last used, stored in `localStorage`), and treat legacy `character` as cast in every report/filter (alias map `{character: 'cast_member', costume: 'wardrobe', makeup: 'makeup_hair'}`) — no data migration needed. (Optional ⚠️ later: retag the 74 `character` docs.)
2. Prefill the tag text with the trimmed selection (`setNewTag(selectedText.trim())` when opening the tag popup); Enter saves.
3. Reorder the picker by real usage: Cast, Props, Set Dressing, Sound, Wardrobe, Art Dept, Location, Makeup/Hair, Extras, VFX, SFX, then "More…" for the rest. Show the category color swatch.
4. Keyboard: after selecting text, `1-9` picks the top categories, `T` tag, `S` scene, `N` note (show a hint row).
5. "Find in script" + "Tag every occurrence": the viewer has no in-PDF text search today. Build one small helper over pdf.js `page.getTextContent()` (shared with B2) → a search box with next/previous hits; after tagging "MARÍA" as Cast, offer "Tag 23 more occurrences" (creates one tag per hit, anchored to each hit's rect; preview before saving).

**B2. Auto-detect scenes and characters in PDFs (F43) — P2, M**
- Use pdf.js `page.getTextContent()` across pages; lines starting with `INT.|EXT.|INT/EXT|I/E` (reuse `SCENE_PREFIXES` + `parseSlugText` from utilities/fountain.ts) become proposed scenes; centered ALL-CAPS lines followed by dialogue become proposed characters.
- UI: "Detect scenes" button in ScenesPanel → review list with checkboxes → create `screenplayScenes` in a batch (rules already validate scene docs). Never auto-create without review: it's a class exercise.

**B3. Element manager — P2, M**
- Derived view (no new collection): group tags by (category alias, normalized content: lowercase, trim, strip accents). For each element: count, scenes, pages, who tagged it. Actions: rename (batch-update `content`, author/manager-only, same moderation as today) and merge duplicates ("pistola" + "Pistola" + "la pistola").

**B4. Breakdown sheets & reports — P1, M**
- New print route `/collaboration/sheets/:screenplayId`: one page per scene (scene #, INT/EXT, set, D/N, page count in eighths, synopsis; boxes per category in the industry color convention). Use print CSS + `window.print()` (no html2pdf).
- Reports: Elements by category (with scene numbers), Cast list numbered by first appearance, Locations list. CSV + print.

**B5. Teacher tools for breakdown exercises (F33) — P1, M**
- "Summary" sheet alongside the raw grading CSV: per screenplay/student: tags per category, scenes marked vs. detected (B2), categories never used, % of scenes with ≥1 tag, tags per group member (from `userName`/`userId`), last activity.
- **Reference comparison** (M–L, standout feature): the teacher marks one screenplay (their own breakdown of the same PDF) as the reference for an assignment; a compare view matches each student tag to reference tags on the same page by category + text similarity → per-category found / missed / extra, plus a class-wide "most missed elements" list. Free tools for teachers don't offer this (StudioBinder/Filmustage education plans focus on notes/assessments or AI breakdown).
- "Compare groups" view when several groups break down the same script (match by file hash or name).

**B6. Close the review loop (26 stuck "submitted") — P2, S**
- The review inbox should key on "new activity since the supervisor last opened it", not on status. Store `lastReviewedAt[uid]` on open; show "3 new tags since you looked". Add "Mark seen" and bulk "Mark all seen"; auto-hide items untouched for 30 days. Keep statuses as-is (no data change).

**B6b. Readable activity feed (F75) — P2, S, client only**
- In WorkspaceDetailPage's feed render (and the screenplay History panel), collapse consecutive `tag_added`/`scene_marked` events by the same actor on the same screenplay within 60 min into one row: "Ana added 23 tags and 4 scenes to Pulp Fiction · 2 h". Add a filter chip "Hide breakdown activity". No data change; optionally stop writing per-tag activity later.

**B7. Hub performance as terms accumulate (F17) — P2, M ⚠️ (functions writing counters)**
- Triggers on `screenplayAnnotations`/`screenplayTags` write keep `openNoteCount` / `openSupervisorNoteCount` / `tagCount` on the screenplay doc. The hub stops listening to every tag. One-time backfill script (dry-run default).
- Only subscribe to active groups; archived groups load on demand ("Show archived").

**B7b. Remove the broken "Tasks" tab (F61) — P1, S**
- Drop `'tasks'` from `TAB_TYPES` and `renderTasksTab`; map old `?tab=tasks` links to `workspaces`. If you want group to-dos later, add them to the group page scoped by `workspaceId` (the class page's checklist is the pattern).

**B7c. "Move to group…" for screenplays (F79) — P1, S–M ⚠️ rules**
- UI: on a personal screenplay row, "Move to group…" → picker of the uploader's active groups. On group upload from the hub's Screenplays tab, ask "Upload to: My files / <group>" defaulting to the student's only group.
- Rules (additive branch in `screenplays` update): uploader may change `workspaceId` from `null` to a workspace where `isWorkspaceMemberByGet(newWs, uid)` and not read-only; `affectedKeys().hasOnly(['workspaceId','lastModified'])`. Tags/scenes/annotations reference `screenplayId`, so they move along automatically. Log `screenplay_moved` activity. Moving OUT of a group or between groups: owner-only, later.
- Emulator tests: uploader can move own personal file into own group; can't move someone else's; can't move into a group they're not in.

**B8. Uploads the viewer can't annotate (F37) — P2, S**
- Accept only PDF for group uploads, with a hint: "Export from Word / Final Draft / Fade In as PDF". Localize the fallback texts and drop the "Storage CORS" wording.

**B9. Safe co-writing in Fountain (F1, F2) — P1, M**
1. `beforeunload` warning while `saveStatus === 'saving'` (S).
2. Conflict guard: add `fountainRevision` (number). Save in a transaction: if the server revision ≠ the one this editor loaded → don't overwrite; show "Ana changed this script 2 min ago — Load theirs / Keep mine (theirs goes to Version history)". Use `writeRevision` for the losing copy, so nothing is ever lost.
3. Live updates when idle: `onSnapshot` on the screenplay; if no local edits pending, apply remote changes.
4. Presence done right: `screenplayPresence/{screenplayId}_{uid}` {lastSeen, mode: viewing|editing}, heartbeat every 30 s only while the tab is visible, `expireAt` + TTL policy; banner "Ana is editing". ~2 writes/min per open editor (vs. the current loop).
- Real-time co-editing (Yjs/CRDT) is a later, larger project; the guard above prevents silent loss now.

**B10. Pdf.js worker + class networks (F51) — P1, S**
- `pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()` in both places (react-pdf's recommended webpack 5 setup). Verify the worker is served from myfilmjobs.com with a JS content-type in the release-integrity CI step.

**B11. One teacher model (F12) — P2, M**
- `MyStudentsPage` (33 students picked a teacher via `selectedTeacherIds`) and `teacherClasses` are parallel. Plan: on the class page, offer "Students who selected you as teacher (33)" as a one-click import into the class roster (uid-linked `manualStudents`); gate the nav "My students" link on `teacherRoles/{uid}` (not the self-set flag); later fold MyStudentsPage into the Classes tab.

**B11b. New-term class setup wizard — P1, M (builds on A3 step 3)**
- Today a cohort starts with students creating groups and inviting each other and the teacher one by one (and half the invites stall). Wizard on the Classes tab: (1) name the class; (2) share one class join link/QR in WhatsApp; (3) students who join land on the class roster (also import the "selected you as teacher" students, B11); (4) the teacher builds groups by dragging roster names into columns (or "auto-split into groups of N"), picks a student lead per group as owner (or keeps ownership), and the teacher is auto-added as supervisor; (5) one click creates all groups via a callable that reuses `grantWorkspaceMembershipInTx` and writes `classDirectory`. Students get one email "You're in Group 3 — open it".
- End-of-term: "Archive this class" archives all its groups in one step (keeps pickers short, per the class-groups model).

**B12. Stripboard / shooting schedule (later, L)**
- Natural next step after breakdown in a production class: drag scenes into shoot days, strip colors by INT/EXT × DAY/NIGHT, DOOD report, export CSV/PDF. Do it after B1–B5 prove out with the next cohort.

### C. Crew directory & profiles (the biggest asset: 218 profiles)

**C1. Image thumbnails + caching (F21) — P1, S–M ⚠️ for backfill**
- New uploads: resize client-side in the existing crop flow (`getCroppedImg`) to 512 px and 128 px WebP/JPEG; upload both with `cacheControl: 'public, max-age=31536000'`; store `profileThumbUrl`.
- Existing 204 photos: script (dry-run default) that downloads each original, writes `…_thumb.webp`, sets `profileThumbUrl` (additive field; originals untouched). Or install the "Resize Images" Firebase extension and backfill.
- Directory/landing/list components use `profileThumbUrl ?? profileImageUrl`.

**C2. Better first impression on /crew-public (F22) — P1, S**
- Server-computed `profileScore` (photo, role, location, bio, projects, reel) via the existing `syncCrewProfileSearchIndex` trigger; client `query(where isPublished, orderBy profileScore desc, limit 12)`. Hide "0 specialties" and "Unknown, Unknown". Needs one composite index (`isPublished ASC, profileScore DESC`) and a ⚠️ rules line making `profileScore` server-only, mirroring how `searchPrefixes` is protected today (firestore.rules:597-603). Google-account avatars (`lh3.googleusercontent.com`) are already small; only Storage uploads need C1 thumbnails.

**C3. Onboarding + completeness meter (F41) — P1, M**
- After verify-email: 3-step wizard (role & department → city → photo; skip allowed), then a completeness card on the dashboard/profile ("Add a reel to appear higher in the directory"). Availability becomes "Available from <date>" with auto-expiry after 60 days (asks to reconfirm by email/digest).

**C3b. A real web profile, separate from the CV (F78, F77) — P1, M**
- New responsive `ProfilePage` for `/resume/:uid`: header (photo, name, roles, city, availability, Message/Contact), reel (C4), ALL credits (self-entered + confirmed from C5) with "show more", languages, education, other info. No A4 box, no caps.
- Keep `ResumeView` only as the printable one-page CV: owner picks which credits/sections to include ("CV builder"), print stylesheet + `window.print()` → text PDF (fixes F77). Show "3 sections hidden to fit one page" in the editor instead of hiding silently.
- Prerender stays the same (meta from the profile doc); add body HTML later (C6).

**C4. Reels and portfolio (F25) — P2, S**
- `reelUrl` (Vimeo/YouTube), `portfolioUrl`, `imdbUrl`; embed the reel on the public resume (lazy iframe facade), add to JSON-LD `sameAs`.

**C5. Confirmed credits (F45) + public project pages (F48) — P1, M**
- Read `Projects/*/positions` where the assignee is linked and accepted (or the server-maintained `credits`) to show a "Confirmed credits" section on profiles, badge "Confirmed by <producer>". Needs a collection-group index or a server-maintained `confirmedCredits` array on the profile (trigger in projectCrew.ts — preferred, keeps reads cheap).
- Make `/projects/:id` viewable signed-out for projects marked public (owner toggle), prerendered (title, logline, poster, confirmed crew), with `Movie`/`CreativeWork` JSON-LD. Placeholders stay private (already the rule).

**C6. Profile SEO (F44) — P2, S–M**
- `sitemap-profiles.xml` function (published + profileScore ≥ threshold); prerender body HTML for directory landings (real `<a href="/resume/…">` cards) and profiles (name, role, city, bio excerpt); optional vanity slugs `/crew/<slug>` with redirect from `/resume/:uid`.

**C6b. Navigation / information architecture (F68) — P1, S**
- Nav "Crew" → `/directorio` (ES) or `/directory` (EN) for everyone; merge `/crew-public` into it (301 via a client redirect + keep the route for old links). Signed-in users get ProducerView's filters on the same page or via "Advanced search".
- Footer: About, Directorio por departamento (top 6 departments), Blog guides, Contact, Privacy, Terms. Account menu: My projects (pending invites), Saved crew.

**C7. Directory copy fixes (F23) — P2, S**
- Don't repeat the region when region = country; translate role names on ES pages (the job-title catalog has ES labels in `positionCatalog.ts`/taxonomy); show the role that matched the landing department; remove "verificado".

### D. Engagement, notifications, email

**D1. Signed-in dashboard (F40) — P1, M**
- `/` for signed-in users: "Continue" (last opened screenplay/group), "New on your work" (tags/notes since last visit), pending invitations/join requests, unread messages, profile completeness, "New crew in your department". All data already exists; reuse hub listeners.

**D2. Digests + localized email (F58, F30, F50) — P1, M**
- Store `users/{uid}.language` on language switch (and `auth.languageCode` before verification/reset emails).
- Scheduled function `sendNotificationDigests` (daily 8:00 America/Santo_Domingo; weekly Mondays): users whose preference is daily/weekly get one email grouping unread notifications since `lastDigestAt`. "Immediate" keeps today's behavior. Templates in ES/EN.
- Fix the follow-request email: cooldown per recipient + preference check (F53); deterministic follow-request doc id `${from}_${to}` enforced in rules ⚠️ to stop duplicates.

**D3. Deliverability (F54) — P1, S (+ small cost)**
- Move transactional mail to a provider with DKIM on myfilmjobs.com (Resend, Postmark, SES, Brevo); set SPF/DKIM/DMARC. `EmailService.sendEmail` is the only place to change. Keep Gmail SMTP as a fallback.

**D4. Notification hygiene (F32) — P2, S**
- `orderBy('createdAt','desc'), limit(50)` + "Load older" (the composite index `notifications (userId, createdAt desc)` already exists); TTL `expireAt` 180 days on new notifications ⚠️ (affects only new docs unless backfilled).

**D5. Social model (F47) — P2, M ⚠️**
- Decide: one-way follow (no approval) for published profiles, keeping requests only for private ones. Clean up the 113 pending requests by auto-accepting or expiring after you decide. Delete `socialService.v2.ts`.

### E. Honest positioning & content

**E1. Copy rewrite (F18) — P1, S**
- Homepage: lead with what's real and different ("Directorio de crew de cine en RD", "Herramienta de desglose de guion para clases", "Crew & cast para tu proyecto", "Herramienta de coproducción"), real numbers only when they're good (e.g. "200+ profiles"), screenshots of the breakdown tool. Remove "premier", "thousands", "largest", "verified". Same pass on /crew-public, register page, directory landing templates (both languages).
- About page (currently "Connecting film industry professionals… worldwide", "Join thousands"): tell the real story — built in the Dominican Republic by a working DP and film teacher, used by film classes for script breakdown, focused on DR/LatAm crew. That's more credible to the target audience than generic claims. Add a short "Who's behind this" with your photo and a link to your profile.

**E2. Jobs section (F19) — decision needed**
- Option 1 (recommended now): demote Jobs from the hero/nav until there are real posts; keep the route; empty state = "Post a crew call for free — it goes to 200+ crew in RD" + "Get notified when jobs in your department are posted" (save a search; reuses `savedSearches`). Option 2: seed real DR crew calls by hand (with permission) for a month.

**E3. Small content bugs — P3, S**
- "Connect FilmProfessionals" text node; localized dates in blog headline cards (use `Intl.DateTimeFormat(i18n.language)`); "Skip to main content" translation; register page `<h1>` + labeled icon buttons (F42); Coproduction tool 0/0 = 100% covered (F49).

### F. Security & privacy (⚠️ = rules/data; dry-run + emulator tests first)

**F-1. Profile visibility (F6) ⚠️ — P1, S–M**
- Decide the meaning of "unpublished": hidden from the public directory only, or hidden from members too. If the latter: `allow list: if resource.data.isPublished == true || request.auth.uid == resource.id` and keep `get` for signed-in users (groups/classes/chat resolve by id), so nobody can bulk-list private profiles. Update the directory query paths (they already filter `isPublished`). Emulator tests for list vs get.

**F-2. Contact data and emails (F7, F55) ⚠️ — P1, M**
- Remove client reads of other users' emails (ChatInterface, emailNotificationService) — the server already resolves recipients (`resolveRegisteredRecipientEmail`). Then `users/{uid}`: `allow read: if request.auth.uid == userId`.
- Contact reveal: callable `getContact(uid)` (signed-in, per-caller daily cap e.g. 30, logs `contactViews`), and a profile setting "Show my email/phone to: signed-in members / nobody (message only)". Rule on `private/*` becomes owner-only (server reads via Admin SDK). Fix the contactService comment.

**F-3. Jobs rules (F8, F9) ⚠️ — P2, S**
- `jobPostings` create: `postedById == auth.uid`, `createdBy == auth.uid`, status in ['draft','published'], size limits on text fields, `keys().hasOnly([...])`. `jobApplications` update: applicant may only change `status` to 'withdrawn' (+ notes). Add a "Report job" button and a first-post moderation flag before jobs get traction.

**F-4. Screenplay file access (F10) ⚠️ — P2, M**
- New uploads at `screenplays/{screenplayId}/{file}`; storage rule uses `firestore.get(/databases/(default)/documents/screenplays/$(screenplayId))` to check team/workspace access; the viewer loads via `getBlob()` (respects rules) instead of a token URL. Old files keep working; optionally migrate later.

**F-5. App Check enforcement — P2, S**
- Six months in monitoring mode since 2026-06-14. Check the verified-request ratio in the console; enforce on Firestore + Storage, then callables.

**F-6. Remove test endpoints (F5) — P3, S**
- Delete `testUserData`, `testFollowRequestNotification` exports and `testUserDoc.ts`/`checkCrewProfile.ts`; `firebase functions:delete testUserData testFollowRequestNotification`.

### G. Reliability, performance, operations

- **G1 Cache headers (F4) — P1, S:** emit hashed build assets under `/static/` and add a Hosting header rule `@(static|copro/assets)/**` → `public, max-age=31536000, immutable` (details + caveats in the sketches section: a few files like `firebase-error-suppressor.js` and `/og-image.jpg` aren't hashed). Keep `no-cache` for HTML/SPA paths. Verify precedence with `curl -I` on the dev site before production.
- **G2 Error reporting (F34) — P1, S:** Sentry (free tier) or a tiny `logClientError` callable writing to `clientErrors` with TTL; hook `AppErrorBoundary`, the route `errorElement`, `unhandledrejection`, and Firestore listener error callbacks. Upload source maps in CI.
- **G3 Cost guardrails (lesson from F14) — P1, S:** GCP billing budget with email alerts (e.g. 50%/90% of a monthly cap); a weekly read-only "collection counts" script (like the ones used here) in CI, alerting when any collection grows >X%/week.
- **G4 html2pdf lazy (F52, F77) — P1, S:** delete the unused `require('html2pdf.js')` in ResumeView.tsx (public profiles drop ~924 KB immediately). Replace the CV export in EditCrewProfile with a print stylesheet + `window.print()` (text PDF, multi-page; fixes the cut-off/deleted-page bugs); if html2pdf stays anywhere, load it with `await import('html2pdf.js')` inside the handler. The Fountain export already uses jsPDF directly (utilities/exportFountainPdf.ts, a vector PDF, good); it can lazy-load the same way.
- **G5 Strip console in production (F59) — P3, S:** Terser `pure_funcs: ['console.log','console.debug']`; remove PII logs and the ProjectsPage debug effect.
- **G6 Same-site auth domain + in-app-browser sign-in (F66) — P2, S:** live bundle has `authDomain:"my-film-jobs.firebaseapp.com"`. Switch `REACT_APP_FIREBASE_AUTH_DOMAIN` to `myfilmjobs.com`, add `https://myfilmjobs.com/__/auth/handler` to the Google OAuth client's redirect URIs, test Google sign-in on iPhone Safari on the dev site first (dev site would need its own value or keep firebaseapp.com there). Then add a fallback: on `auth/popup-blocked` / `auth/popup-closed-by-user` in an in-app browser (detect `FBAN|FBAV|Instagram|WhatsApp` in the UA), use `signInWithRedirect` and handle `getRedirectResult` on load; also show "Open in Safari/Chrome" guidance.
- **G7 CI data-write guard (F36) — P3, S:** run the backfill in dry-run on every deploy; `--apply` only when the script changed or the dry-run reports work to do.
- **G9 File backups + restore drill (F76) — P2, S:** raise the bucket's soft-delete retention to 30–90 days (`gcloud storage buckets update gs://my-film-jobs.firebasestorage.app --soft-delete-duration=90d`; at this size the cost is cents) and/or a weekly Storage Transfer job to a backup bucket in another region. Then do the long-pending restore drill: restore the latest Firestore backup into a NEW database id (`gcloud firestore databases restore --source-backup=… --destination-database=restore-drill`), spot-check a few groups/screenplays with the read-only scripts, time it, write the steps into PROJECT_OVERVIEW, delete the drill database.
- **G8 Source maps (F70) — P3, S:** `devtool: 'hidden-source-map'`, upload maps to the error tracker, add `"**/*.map"` to both Hosting `ignore` lists.

### H. Code health

- **H1 Dead code (F13) — P2, M:** delete the 95 unreachable files in 3–4 commits (VideoConference, Networking, Analytics, TaskManager, CollaborativeTasks/EnhancedTasksHub, Whiteboard/RealTimeCollaboration/CollaborativeDocumentEditor, old Login/Register/Auth/PrivateRoute, AI job recs, BulkApplicationManager, unused Social components, cacheManager/performance utilities). The full list is reproducible with the reachability script described in the findings (F13). After B7b and H2 land, `CollaborativeTasksHub` and the ProjectManagement pages become unreachable too. Keep `tsc`, vitest, build green after each. Then remove deps that only dead code uses (checked against the reachable import graph): `recharts` (+`@types/recharts`), `react-day-picker` (+types), `@radix-ui/react-tooltip`, `@radix-ui/react-checkbox`, `@radix-ui/react-label`; and deps nothing imports at all: `react-easy-crop`, `react-loading-skeleton`, `uuid`, `@tailwindcss/line-clamp` (built into Tailwind ≥3.3). Keep `framer-motion`, `@dnd-kit/core`, `react-select`, `react-modal` (still used by live code). Move build-only `html-webpack-plugin`, `dotenv`, `ts-node` to devDependencies.
- **H2 Parallel systems (F16, F12, F47):** decide fate of the project "manage" suite (0 docs: budget/timeline/documents/milestones/tasks/breakdownElements/projectCrew) — recommend remove now, rebuild on top of Projects + screenplay tags if needed. Remove old `ProjectCrewManagement` components.
- **H3 ESLint (F38) — P2, S:** `eslint` + `typescript-eslint` + `eslint-plugin-react-hooks` (errors for rules-of-hooks, warnings for exhaustive-deps), CI step on changed files only at first.
- **H4 Decompose ScreenplayViewer (3,890 lines) — P2, L, incremental:** after A1 removes presence: extract `useScreenplayNotes` (annotations/tags listeners + CRUD), `SelectionPopup`, `TagPicker`, `exportTagReport` → `breakdownExport.ts` (testable), review-status block.
- **H5 Docs:** mark Fountain undo/redo as done in PROJECT_OVERVIEW (F3); refresh `contactService` comment (F55); add a short "Product usage (Dec 2026)" note there pointing to this review.
- **H6 Group purge (F65) — P3, M:** server `purgeWorkspace` callable used by "Delete permanently": per uploader, move their screenplays to personal (`workspaceId: null`) or delete with confirmation; delete activity/assignments/invitations; log what it did. ⚠️ deletes data, so it needs a dry-run mode and your OK.

### I. Growth & admin (ideas that follow from the data)

- **I1 Teacher access without scripts — P2, M:** today a teacher role is granted only by running `scripts/grant-teacher-role.cjs` with ADC. Add "I teach a film class → request teacher access" (profile/settings) → `teacherRoleRequests` doc → an admin page where you approve (callable checks an `admin` custom claim and writes `teacherRoles/{uid}`). This is how a second school's teacher gets onboarded without you at a terminal.
- **I2 Admin dashboard — P2, S–M:** the read-only numbers in this review (active users per month, signups, groups, screenplays, tags, invites pending, unread notifications, collection sizes) as an admin-only page backed by a callable that runs `count()` aggregations (cheap: 1 read per 1,000 docs counted). Add a weekly email to you with the same numbers — it would have flagged F14 in May.
- **I3 Loops that bring people back — P2:** after a project crew is set up, "Share the crew list" page; when someone is confirmed on a project, email them a "Your credit on <film> is live — share your profile" card; when a class ends, invite students to publish their profile ("Your classmates are on the directory").
- **I4 Group WhatsApp link — P3, S:** optional `whatsappUrl` field on a group, shown as a button on the group page. Students already coordinate there; the app doesn't need its own chat to be useful.

### Where the later findings go (so nothing is orphaned)

| Finding | Plan home |
|---|---|
| F62 English-only settings modal, legal & contact pages, toasts | E3 (i18n pass; NotificationSettings first — it's in the account menu) |
| F63 "Last updated: today" legal pages | E4: fixed effective date, ES versions, cover GA4/reCAPTCHA/email/public directory/Ley 172-13 |
| F64 generic `og:`/title for /blog, /about, /crew-public, /jobs | C6 (add those paths to the prerender or a static meta map) |
| F65 orphans after permanent group delete (4 screenplays point at deleted groups today) | H6: `purgeWorkspace` callable that offers "keep uploader's files as personal" |
| F67 jobs privacy/dup applications/US-centric form/moderation | F-3 + E2 (do before seeding jobs) |
| F69 "Pro" label for the coproduction tool | E3 |
| F71 CSV formula injection | F-7: shared `toCsvCell()` with `'` prefix for `= + - @` and a unit test |
| F72 Fountain gaps (title page, notes, import) | B13 (only if more students write in-app) |
| F73 page-eighths measured with margins | B4 (fix with the breakdown sheets) |
| F74 `mfjEmail` claim without `email_verified` | F-8: set the claim only for verified emails |
| F61 broken Tasks tab | B7b |
| F66 popup-only Google sign-in, cross-site authDomain | G6 |
| F68 directory not linked from nav/footer | C6b |
| F70 public source maps | G8 |
| F75 activity feed 72% tag noise | B6b |
| F76 Storage files only 7-day soft delete; no restore drill | G9 |
| F77 CV PDF truncated/rasterized; unused html2pdf import | G4 + C3b |
| F78 public profile capped at 2 projects | C3b |
| F79 no "Move to group" | B7c |
| F80 spoofable activity names | F-9: display names by `actorUid` lookup; ⚠️ rule: `verb in [...]`, `keys().hasOnly([...])`, size limits |
| F81 no block/report in chat, social or blog comments | F-10: `blocks/{uid}_{blockedUid}` (owner-only) checked by the conversation-create and follow-request rules ⚠️ + hidden in UI; "Report" on profiles/messages/job posts → `reports` collection + email to you |

## Implementation sketches for the quick wins (not applied — for whoever picks them up)

**A1 — remove fake presence (ScreenplayViewer.tsx)**
- Delete state: `session` (L163), `activeUsers` (L164), `showUserCursors` (L191), `userPresence` (L228), `previousActiveUsers` (L229).
- Delete `initializeSession()` call at L663 and the functions `initializeSession` / `updateUserPresence` / `removeUserPresence` (L726-805).
- In `startRealTimeSync`, delete the `if (session) { … sessionUnsubscribe … }` block (L851-881) so it always returns the two-listener cleanup.
- Delete the presence effect (L1797-1841) and the join/leave toast effect (L1843-1866).
- Delete the UI that reads them (cursor overlay L2655, avatar stack L2672-2695, "👥 Active Users" panel ~L2966-3002) and the `ScreenplaySession` type if unused.
- Check: `grep -n "session\|activeUsers\|userPresence" ScreenplayViewer.tsx` returns only unrelated hits; `tsc`; open a PDF on the dev site and confirm no `screenplaySessions` writes in the Network tab.

**A2 — header on phones (Navigation.tsx "Right side actions", ~L366)**
- Wrap the language switcher and the signed-out Sign in / Sign up group in `hidden sm:flex`; add a compact `EN|ES` text toggle that is visible below `sm`; give the container `min-w-0` and the hamburger wrapper `shrink-0`. Move Sign in / Sign up to the top of the mobile panel.

**A3 step 1 — pending invitations card (CollaborationHub)**
```ts
// new effect, next to the class-directory effect
onSnapshot(query(collection(db, 'workspaceInvitations'),
  where('inviteeId', '==', currentUser.uid), where('status', '==', 'pending')), …)
// Accept/Decline → httpsCallable(functions, 'respondToWorkspaceInvitation')({ invitationId, response })
// then navigate(`/collaboration/${workspaceId}`) on accept (same as NotificationCenter).
```
Two equality filters need no composite index. The read rule already allows `inviteeId == auth.uid`.

**A4 — chat**
```ts
// messagingService.ts
static async markMessagesAsRead(conversationId: string, messageIds: string[]) {
  const batch = writeBatch(db);
  messageIds.forEach(id => batch.update(doc(db, 'conversations', conversationId, 'messages', id),
    { isRead: true, status: 'read', readAt: serverTimestamp() }));
  await batch.commit();
}
```
ChatInterface: call it once per change with the unread ids; delete the `EmailNotificationService.sendChatNotification` block (L545-563) and `getUserEmail`. functions/src/index.ts: `messageUrl: https://myfilmjobs.com/chat?user=${encodeURIComponent(senderId)}`.

**A5 — router**
```tsx
{ path: '/', element: <App />, errorElement: <RouteError />, children: [ …, { path: '*', element: <NotFoundPage /> } ] }
// RouteError: const err = useRouteError(); if (/ChunkLoadError|Loading chunk|dynamically imported module/i.test(String(err?.message ?? err)) && !sessionStorage.getItem('reloaded')) { sessionStorage.setItem('reloaded','1'); location.reload(); }
```

**B1 — tagging**
- `useState<Tag['tagType']>(() => (localStorage.getItem('lastTagType') as Tag['tagType']) || 'cast_member')`; write it in `addTag`.
- Tag button: `setPopupType('tag'); setNewTag(selectedText.trim().slice(0, 200));`
- Report/filter alias: `const canonicalTagType = (t) => ({ character: 'cast_member', costume: 'wardrobe', makeup: 'makeup_hair' } as const)[t] ?? t;` used by ScenesPanel categories, `exportTagReport`, and the grading CSV.

**B10 — pdf.js worker**
```ts
pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
```
(ScreenplayViewer.tsx:37 and ProjectDocuments.tsx:16; webpack 5 emits it as an asset.)

**G1 — firebase.json headers (both hosting targets)**
```json
{ "source": "@(static|copro/assets)/**",
  "headers": [{ "key": "Cache-Control", "value": "public, max-age=31536000, immutable" }] }
```
Keep the existing `**` no-cache rule for HTML. Verify on the dev site with `curl -sI …/main.<hash>.js | grep -i cache-control` (Hosting merges matching rules, so confirm which value wins before shipping). Checked: all webpack JS/CSS and fonts are content-hashed, and `/copro/assets/*` are Vite-hashed, but `firebase-error-suppressor.js`, `/copro/icon-*.png`, `/og-image.jpg`, `/my-icon.png` are NOT. So scope the rule to hashed names, e.g. `"source": "**/*.@([0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f]).@(js|css)"` isn't expressible cleanly in Hosting globs → simplest: emit assets under `/static/` in webpack (`output.filename: 'static/[name].[contenthash:8].js'`, same for chunks, CSS and fonts) and cache `static/**` + `copro/assets/**` as immutable. Update the CI "Verify deployed release integrity" step, which curls `dist/*.js|*.css`, to look in `dist/static/`.

**G4 — lazy html2pdf**
```ts
const handleDownload = async () => { const { default: html2pdf } = await import('html2pdf.js'); html2pdf().from(el).set(opts).save(); };
```

## Open questions for you

1. OK to delete the 636K `screenplaySessions` docs via a TTL policy (A1)?
2. Jobs: hide/demote until seeded (E2 option 1) or seed by hand?
3. Should signed-in members be able to list/see unpublished profiles and contact details (F-1/F-2)?
4. Follow: switch to one-way follow for public profiles (D5)?
5. When does the next class cohort start? A3 (invites), B1 (tagging) and B5 (teacher summary) should land before it.
6. OK to add a paid email provider (~US$0–20/month at this volume) for deliverability (D3)?

## Real usage snapshot (read-only aggregate counts from production, 2026-12-03)

No document contents were read; only `count()` aggregations via firebase-admin + ADC.

| Area | Count | What it tells us |
|---|---|---|
| crewProfiles | 218 (204 published) | Directory is the biggest asset. 98 signups Jul–Aug 2025, 56 Sep–Dec 2025, 45 in May 2026 (class), **only 4 since July 2026**. |
| users with `lastActiveDate` (tracked since 2026-06-17) | 43 | Last activity: 26 users in Aug 2026, then 3 / 3 / 2 per month Sep–Nov. The site is in a lull between cohorts. |
| workspaces (groups) | 21 (18 active, 0 archived, 0 project-linked) | Collaboration is used by classes; archive and project-linking are not used yet. |
| screenplays | 54 (7 Fountain, 47 PDF, 0 other formats) | Uploads cluster May–Aug 2026 (51 of 54). PDF review is the core; the Fountain editor is lightly used. **23 of 54 (43%) are personal (no group)** and 4 point at deleted groups — consistent with students not getting into groups (see invites). |
| screenplayTags | **872** (71 resolved, **1** from a supervisor) | Students use tags for **script breakdown**, not as teacher feedback. This is the #1 used feature. |
| screenplayScenes | 182 | Scene marking is used alongside breakdown. |
| screenplayAnnotations | 7 | Notes/comments barely used. |
| reviewStatus | 26 "submitted", 2 "changes requested", 1 "approved" | The feedback loop is rarely closed in the app; the review inbox stays full. |
| workspaceAssignments | **0** | Assignments feature unused. |
| workspaceJoinRequests | **0** | Join-request feature unused. |
| jobPostings / jobApplications | **0 / 0** | The whole jobs marketplace (≈25 routes/components) has no content. |
| Projects | 9 (1 with crew) | Crew & cast tool is brand new. |
| conversations / messages | 35 / ~80 | Chat lightly used. |
| followRequests / follows | 210 / 167 | Social graph used a bit. |
| notifications | 533 (183 unread) | Many notifications never get read: no digest / re-engagement. |
| crewProfiles with `selectedTeacherIds` | 33 | The legacy "pick your teacher" field IS used (feeds MyStudentsPage). |
| blogPosts | 908 (2 original) | |

**Implication for priorities:** the product people actually use is (1) the crew directory/profiles and (2) PDF script breakdown in class groups (tags + scenes). Jobs, assignments, join requests, annotations, and project-linked workspaces are built but unused. The next class cohort is the main growth moment, so onboarding a class fast and making breakdown output useful should come first.

**Verified healthy (read-only):** Firestore backups — weekly schedule (retention 98 days), 14 backups `READY`, latest 2026-11-29; PITR enabled (7-day window); database delete protection enabled. Storage buckets have the default 7-day soft delete but no versioning, no lifecycle and no copy elsewhere (see F76). Group membership index is consistent — 70 member slots vs 69 `workspaceMemberships`; the only drift (2 missing docs) is the known QA orphan `codex_sec_ws_…`; no membership doc points at a deleted group. Deployed functions list matches the source exports (+2 leftover test endpoints, both private/403). Server error logs, last 30 days (log retention): only 11 ERROR entries, all from today's crew-callable deploy (5 callables × 2 "Invalid request" probes + 1 transient build failure) — the backend is quiet. Client-side errors are invisible (F34).

## Findings log (raw, filled as the review proceeds)

- F1 (P0, collab) FountainEditor loads the script once (`getDoc`, FountainEditor.tsx:95) and autosaves the WHOLE `fountainSource` (L135). No listener, no version check → two group members editing the same script silently overwrite each other. No presence indicator.
- F2 (P1, collab) No `beforeunload` guard anywhere in `src/`. The unmount flush (L195) doesn't run on tab close/refresh, so the last ≤2.5 s of typing is lost when a student closes the tab right after typing.
- F3 (P3, docs) PROJECT_OVERVIEW says editor Undo/Redo is PENDING, but it is implemented (FountainEditor.tsx:244-300, toolbar + Cmd/Ctrl-Z/Y). Doc is stale.
- F4 (P1, perf) Hosting sends `Cache-Control: no-cache` for `**`, including content-hashed JS/CSS (verified live: main.0b522ecf.js etc.). Every visit revalidates ~8 assets. Hashed assets can be `max-age=31536000, immutable`.
- F5 (P3, ops) Deployed test endpoints `testUserData` + `testFollowRequestNotification` (functions/src/index.ts:1625,1661) are still live. Verified `testUserData` returns 403 to anonymous calls (not public), so no leak — but they hard-code personal emails/uids and should be deleted. Also `functions/src/testUserDoc.ts`, `checkCrewProfile.ts`.
- F6 (P1, privacy) `crewProfiles` read rule = `signedIn() || isPublished` → any signed-in user can LIST every profile, including unpublished ("private") ones. "New profiles default private" only hides them from anonymous visitors.
- F7 (P1, privacy) `crewProfiles/{uid}/private/*` (email/phone) readable by ANY signed-in user; `users/{uid}` readable by any signed-in user. Signup is open (Google one-click), so one throwaway account can scrape all contact details.
- F8 (P2, security) `jobPostings` create = any signed-in user, no field checks: can set `postedById`/`createdBy` to someone else (impersonated job post) and any `status` (straight to published). No size limits.
- F9 (P2, security) `jobApplications` update lets the APPLICANT change `status` (e.g. to hired/accepted). Applicant should only be able to withdraw.
- F10 (P2, privacy) Screenplay PDFs live at `screenplays/{uploaderUid}/…` (owner-only in storage.rules) but are opened by everyone via a tokenized `getDownloadURL` stored in Firestore (screenplayService.ts:56). Anyone holding the URL keeps access forever, incl. members removed from the group. Can't revoke without re-upload.
- F11 (P2, robustness) No catch-all route / errorElement in `src/router.tsx` → unknown URLs show React Router's default "Unexpected Application Error / 404" dev screen, and Hosting returns HTTP 200 for them (soft 404).
- F12 (P2, product) Two parallel "teacher" systems: legacy `MyStudentsPage` (crewProfiles.selectedTeacherIds + user-writable `isTeacher` flag, linked from nav) vs. the real `teacherClasses` + `teacherRoles`. The nav link uses the self-set flag, so any user who labels themselves "teacher" gets a "My Students" page.
- **F14 (P0, cost/perf — CONFIRMED IN PRODUCTION DATA) Runaway `screenplaySessions` loop.** `screenplaySessions` holds **636,568 docs** for 54 screenplays (354,150 created in Aug 2026 alone; 64 so far in Dec). Cause, ScreenplayViewer.tsx:1797-1841: the presence effect depends on `[currentUser, session?.id]` and calls `initializeSession()`, which `addDoc`s a NEW session and `setSession`s its new id → the effect re-runs → another doc, forever, while any viewer is open (also does 2 `updateDoc`s per loop, each costing rule `get()` reads). `initializeSession()` is ALSO called a second time from the metadata effect (L663). Each user gets a private session, so the "active users"/presence UI can never show anyone else: the feature is non-functional and only burns writes, battery and bandwidth on students' laptops — and is a plausible contributor to the Firestore `INTERNAL ASSERTION FAILED (b815)` reports. The `async` effect also returns its cleanup through a Promise, so the 30-s `setInterval` and `visibilitychange` listener can outlive the viewer.
- F15 (P1, collab UX) Tag popup opens EMPTY (`setNewTag('')`, ScreenplayViewer.tsx:3718) even though the student just highlighted the element's text (`selectedText`). With 872 tags, students retyped almost every element. Category resets to the default each time; 31-option unsorted `<select>`; no keyboard shortcuts.
- F16 (P2, product) Two unconnected breakdown systems: viewer tags (`screenplayTags`, 872 docs) vs. project "manage" breakdown (`breakdownElements` via `/projects/:id/manage` → ProjectDocuments → ScreenplayBreakdown/BreakdownReports, **0 docs**). Whole project-management suite (budget, timeline, documents, milestones, tasks, projectCrew) has 0 docs and `/projects/:id/manage` is only linked from an unreachable component.
- F17 (P1, collab) Hub cost grows with history: for a teacher, `CollaborationHub` listens to every screenplay of every non-deleted group (archived included) and to EVERY annotation and tag of all those screenplays just to compute unresolved counts (CollaborationHub.tsx:631-700). Today that is ~880 docs per hub open; it grows every term. Server-maintained counters on the screenplay doc would make it O(screenplays).
- F18 (P1, credibility/copy) Live homepage claims "The Film Industry's Premier Networking Platform", "Join thousands", "the largest film industry network", "Job Board — find and post jobs"; /crew-public says "Access our full directory of thousands"; directory landings say "crew verificado". Reality: 218 profiles, 0 jobs, no verification. This breaks your own editorial rule (no overstatement, no claims about features that don't exist) on the highest-traffic pages, and the homepage never mentions what actually works (DR/LatAm crew directory, script-breakdown tool for classes, crew & cast, coproduction tool). Also "Connect FilmProfessionals" is one text node (missing space in page text; renders on two lines visually).
- F19 (P1, UX) Homepage secondary CTA "Browse Jobs" lands on an empty board with four big "0 Active Jobs / 0 Companies / 0 Locations / 0 Remote Jobs" counters. Empty-state should sell the next action (post the first job free, get alerts, browse crew) and hide zero stats.
- F20 (P1, UX) Unknown URLs render React Router's raw "Unexpected Application Error! 404 Not Found" with no nav/footer (verified live at /this-page-does-not-exist).
- F21 (P1, perf) Directory avatars render at 48px but load the ORIGINAL uploads: measured 164 KB, 496 KB, 768 KB for three avatars, served `cache-control: private, max-age=0`. A 16-profile landing page ≈ 5–8 MB on mobile data. Need thumbnails + long cache metadata.
- F22 (P1, growth) /crew-public (the "Crew" link for signed-out visitors) downloads ALL 204 published profiles (full docs) to show 12, sorted by most-recently-updated → shows the emptiest new profiles first ("0 specialties", "📍 Unknown, Unknown", generic avatar). First impression for producers is the weakest content.
- F23 (P2, SEO/copy) Directory landing copy bug: "…en República Dominicana, República Dominicana" (region repeated when region = country). Role names stay English on the Spanish page ("Director of Photography (DP) / Cinematographer"). Camera landing lists Directors/Screenwriters/Gaffer: matching uses any secondary role but the card shows the primary role, so it looks wrong — show the matching role.
- **F24 (P0, mobile UX — verified live)** Signed-out header overflows on phones: the hamburger (`aria-label="Toggle mobile menu"`) sits at x=398–438 on a 375px screen (EN) and x=467–507 on a 414px screen (ES); "Registrarse" is cut in half. The right-hand cluster (Blog + EN/ES + Sign in + Sign up + menu) has no responsive collapse (Navigation.tsx ~L370-540). Mobile visitors — most of the DR audience — can't open the main menu at all. (Signed-in header not verified live; by the markup it's logo + bell + EN/ES + account button + hamburger ≈ 380 px of fixed-width items, so it's at or over the edge on 360–375 px phones too.) Small extras in the same header: the account menu shows a hard-coded English "Film Professional" subtitle for everyone (students/teachers included), and the avatar is the email's first letter rather than the user's profile photo.
- F25 (P2, profiles) No demo reel / Vimeo / YouTube / IMDb fields on crew profiles (grep finds none). For DPs, editors, directors and actors the reel is the main hiring signal. Public resume also repeats name + photo twice (summary card + resume body).
- F26 (P3, perf) Nav "Sign up" uses `window.location.href = '/register'` (full reload) instead of router navigation.
- **F27 (P1, chat bug)** Read receipts can't work: `MessagingService.markMessageAsRead` (messagingService.ts:376) runs an UNFILTERED `getDocs(collection('conversations'))`. The conversations rule only allows participant reads, so Firestore rejects the list query and the catch logs it. ChatInterface.tsx:205 calls it once per unread message on every messages change. Messages likely never flip to read (consistent with 183 unread notifications). Fix: pass the known `conversationId` and batch the updates.
- **F28 (P1, email)** Chat emails are sent twice by design: ChatInterface.tsx:545 calls the client `emailSend` for EVERY message, while the server trigger `notifyNewMessage` sends its own throttled email (one per 30 min per conversation, respecting the chat email preference). The client path bypasses both the throttle and (apparently) the preference; it also requires the client to read the recipient's email address.
- **F29 (P1, email bug)** The server chat email button links to `https://myfilmjobs.com/messages?conversation=…` (functions/src/index.ts:~2134). There is no `/messages` route (chat lives at `/chat`), so every "View Message" click lands on the raw 404 error screen (F20).
- F30 (P2, i18n) All transactional emails (message, follow request, invites) are English-only ("New Message from…", "Best regards, The My Film Jobs Team"); the audience is mostly Spanish. Use the recipient's stored language (`userPreferences`/profile) to choose templates. Blog headline dates also show US order (12/3/2026) in the Spanish UI while guides show 23/10/2026.
- **F31 (P1, data-loss risk) Self-service account deletion is client-side and in the wrong order.** `AuthContext.deleteAccount` (L349) "checks" for re-auth with `currentUser.reload()`, which never throws `auth/requires-recent-login`; then `cleanupUserData` deletes ~30 collections (profile, owned `Projects` without their people/positions/candidates subcollections, conversations shared with other people, …) and only THEN calls `deleteUser()`. For anyone signed in > ~5 min, `deleteUser` throws requires-recent-login → the account survives with its data already wiped. Google sign-in users have no password to re-authenticate with. Some steps also hit rules that deny them (e.g. conversations have no delete rule), so the cleanup can abort half-way. Storage files (public profile photos, screenplay PDFs, chat uploads) are never deleted — neither here nor in `onAuthUserDeleted`.
- F32 (P2, scale) `useNotifications` subscribes to ALL of a user's notifications with no `limit`/`orderBy`, sorts client-side, and notifications are never pruned (533 docs, 183 unread). Fine today; unbounded per-user growth.
- F33 (P2, teaching) Grading CSV is a raw one-row-per-note dump (screenplayService.ts:297). For breakdown exercises the teacher needs a summary per student/screenplay: tags per category, scenes marked vs. scenes in script, categories never used, tag author per group member (group credit), last activity.
- F34 (P1, observability) Still no production error reporting (no Sentry/Crashlytics/GA error events); `AppErrorBoundary` and the global handlers only `console.*`. You learn about bugs from students. (Was ROBUSTNESS_REVIEW #9 in June.)
- F35 (P2, robustness) No `errorElement`/ChunkLoadError recovery: a user with the app open during a Hosting deploy who then opens a lazy route requests a chunk hash that no longer exists → raw "Unexpected Application Error". Standard fix: route `errorElement` that detects chunk-load failures and does one `location.reload()`.
- F36 (P3, CI) Production Hosting CI runs a data-writing script (`backfill-project-crew-member-ids.cjs --apply`) against live Firestore on every deploy. It's designed to be a no-op, but writes in the deploy path deserve a guard (dry-run diff + only when the script file changed).
- F37 (P3 — data shows 0 non-PDF uploads so far, collab UX) Group uploads accept `.doc/.docx/.txt` (screenplayService.ts:38) but the viewer can only annotate PDFs: those files hit a dead-end "Preview unavailable — This file type cannot be previewed" (hard-coded English, ScreenplayViewer.tsx:2329), so students can't tag them. The PDF fallback text tells users "Open it directly while Storage CORS is being applied" (developer wording).
- F38 (P2, code health) Rules-of-Hooks violation: ScreenplayViewer returns early (`if (!screenplay || !screenplay.id) return null;`, L260) BEFORE ~120 hooks. Works only because callers never pass null; an ESLint `react-hooks` pass would flag this and the async-effect cleanup bug in F14.
- F39 (P3, perf) `normalizeScreenplay` keeps `fountainSource` (full script text) on every list item; every hub/group list listener downloads full scripts. Move the source to `screenplays/{id}/content/source` when Fountain use grows.
- F40 (P1, retention) Signed-in users get the same marketing homepage; its main CTA sends them to `/jobs` (empty). There's no personal dashboard: "continue your breakdown", new notes on your work, pending invites/join requests, unread messages, profile-completeness nudge, new crew in your department.
- F41 (P1, profiles) Profile quality is low and nothing nudges it: only 54/218 profiles have a bio; `availability` is "available" on 197/204 published profiles (a default nobody updates, so it carries no signal); `profileType` is unset on ~175. No completeness meter, no onboarding steps after verify-email (it just drops users into the 2,341-line `EditCrewProfile`).
- F42 (P3, a11y) /register has no `<h1>` and 2 icon buttons without accessible names (password visibility toggles); also repeats "Únete a miles de profesionales del cine". "Skip to main content" link text isn't translated.
- F43 (P2, collab) PDF scenes are marked by hand (182 so far) and there's no auto-detection: pdf.js `getTextContent()` + the existing `parseSlugText` could propose every INT./EXT. heading and every character cue in one click.
- F44 (P2, SEO/growth) Public profiles are good SEO entry points (people google their own name; profiles prerender with a title, description and `ProfilePage`/`Person` JSON-LD), but: no sitemap lists them (sitemap index = static/jobs/blog/directory; 0 `/resume/` URLs); prerendered directory landings expose profiles only inside JSON-LD `ItemList` (just 1 `/resume/` anchor in the HTML); profile prerender has no body HTML; URLs are opaque uids (`/resume/3Cu36…`) instead of shareable slugs (`/crew/mayker-michelen`).
- F45 (P1, strategy) Credits confirmed through the new Crew & Cast tool (`Projects/{id}/positions` + accepted invites → public `credits`) are not shown on the person's profile. Profiles only list self-typed "Selected projects". Producer-confirmed credits flowing into profiles is the feature that makes a regional directory trustworthy ("film database + directory", as Crew United does) and gives producers a reason to create projects.
- **F46 (P0 for the next cohort, collab funnel)** **34 of 68 group invitations (50%) were never accepted**, and 113 of 210 follow requests (54%) are still pending. `notifyWorkspaceInvitationCreated` writes an in-app notification only (link `/collaboration`) — no email — so a student who doesn't come back never sees it, and the group can't share work with them. There's no invite link / class code and no "you have N pending invitations" banner outside the bell. **Verified in code: nothing in the app queries `workspaceInvitations` by `inviteeId`** (only WorkspaceDetailPage's owner view, L287); the ONLY place an invitee can accept is the bell notification's Accept button. Missed, deleted or stale notifications (e.g. after a resend) = an invite the student can never act on. (Teacher direct-add via `addStudentToWorkspace` exists but students can't self-join.)
- F47 (P2, social) Follow requires approval (v1 `followRequests` → `follows`) and half the requests rot. For a public professional directory a one-way "follow"/"save" plus optional "connect" is lighter. `socialService.v2.ts` (463 lines) is wired to nothing but tests.
- F48 (P2, growth) Project pages are behind `ProtectedRoute` (`projects/:projectId`) and not prerendered, so the new public `credits` are only visible to signed-in users. A producer can't share a project page (poster, logline, confirmed crew) with people who aren't members, and Google can't index it.
- F49 (P3, copro) Coproduction tool with an empty budget shows "COVERED 100.0% / STILL TO RAISE 0.0%" for RD$0 (0/0 treated as fully covered).
- F50 (P2, i18n) Firebase Auth emails (verification, password reset) are sent without `auth.languageCode` (no `languageCode`/`useDeviceLanguage` anywhere in `src/`), so Spanish users get the project's default-language template. Store the user's language (`users/{uid}.language`) on change and use it for every server email too (F30).
- F51 (P1, reliability) The pdf.js worker is loaded from a third-party CDN: `pdfjs.GlobalWorkerOptions.workerSrc = https://cdn.jsdelivr.net/npm/pdfjs-dist@…` (ScreenplayViewer.tsx:37, ProjectDocuments.tsx:16). School/campus networks and some ISPs block or throttle jsDelivr. When it fails, the viewer — the core class tool — waits 12 s and falls back to "PDF preview unavailable" with no tagging. Self-host the worker from our own origin (webpack asset) — also removes a supply-chain dependency.
- F52 (P2, perf — measured live) Public profile pages (`/resume/:uid`, the pages people share) load 2,085 KB of JS (503 KB transferred); 924 KB of it is html2pdf/html2canvas/jsPDF (chunks 2636 + 354), pulled in by a top-level `require('html2pdf.js')` in ResumeView.tsx:13 (and EditCrewProfile.tsx:37), though it's only needed when someone clicks "Download CV". Dynamic `import()` on click roughly halves the page's JS.
- F53 (P1, abuse) `notifyFollowRequest` (functions/src/index.ts:1890) emails the recipient on EVERY `followRequests` create — no cooldown, no `emailCategoryEnabled` check (chat has both). The create rule doesn't dedupe (random doc ids), so one account can loop requests at a person and fire unlimited emails.
- F54 (P1, deliverability) All mail goes through Gmail SMTP as iam@myfilmjobs.com. Google caps Gmail/Workspace sending per day, so F53-style abuse (or a big class invite day) can exhaust the quota and silently stop every transactional email (project invites, chat) until the next day. No SPF/DKIM/DMARC check is recorded for the domain (PROJECT_OVERVIEW crew TO-DO #2).
- F55 (P3, docs) `contactService.ts` header says the private contact doc is "OWNER-ONLY", but the rule deliberately lets any signed-in user read it (firestore.rules:625). The comment misleads the next person who edits privacy.
- **F56 (P1, breakdown data bug — confirmed in data)** The tag category `<select>` starts at `useState('character')` (ScreenplayViewer.tsx:154), but `character` is NOT one of its `<option>`s (list starts at `cast_member`, L3575). The browser therefore shows "Cast Member" while the state is still `character`; a student who accepts the shown default saves a `character` ("Personaje") tag. Production: **74 `character` vs 107 `cast_member` tags** — cast is split across two categories in the Categories filter, CSV and grading exports (same color #FF6B6B, so it's invisible on the PDF). Tag usage overall: props 192, set dressing 114, cast 107(+74), sound 85, wardrobe 75, art dept 65, location 40, makeup/hair 27, extras 21, VFX 18, set 15, SFX 10 — the other ~20 categories are almost never used.
- F57 (verified OK) Rules emulator suite: 31/31 pass locally.
- **F58 (P1, broken promise + biggest re-engagement lever)** NotificationSettings.tsx lets users pick email frequency per category (immediate / daily / weekly / monthly; default **daily**), but no digest exists: the only scheduled function is the blog curator, and the server's `emailCategoryEnabled` (functions/src/index.ts:257) reads only the on/off flag. "Daily" users get immediate emails, and nobody gets the digest that would bring them back (183 unread notifications, 2–3 active users/month since September).
- F59 (P3, hygiene/privacy) Production bundles keep `console.log` (88 calls in main.js alone; no Terser `drop_console`/`pure_funcs`). Some log personal data, e.g. ProjectsPage.tsx:47 logs `userEmail`, ChatInterface logs recipient emails; ProjectsPage runs a "Testing bookmark functionality…" debug effect on every render. AuthContext still has 82 `console.log`s.
- F60 (P3, scale) `/projects` fetches every `Projects` doc (`query(collection(db,'Projects'))`, ProjectsPage.tsx:68) with no limit or ordering. Fine at 9 projects.
- **F61 (P1, broken UI in the core area)** `/collaboration` has a "Tasks" tab (CollaborationHub.tsx:2239) rendering `CollaborativeTasksHub projectId={projectId || 'default-project'}`. Its listener queries `collaborativeTasks where projectId == 'default-project'`; the rule (`canAccessProjectScopedData`, firestore.rules:191) can't be satisfied for that list query, so the list fails, and even a successful create would be a global, non-group task. `collaborativeTasks` has **0 docs**. It also downloads all published crew profiles to fill its assignee picker. Recommend removing the tab now; if group to-dos are wanted, rebuild them scoped by `workspaceId` (the class page already has a per-class checklist).
- F62 (P2, i18n) Fully English, user-facing: the NotificationSettings modal opened from the account menu (~26 hard-coded strings, no `useTranslation`), Terms of Service, Privacy Policy and Contact pages, and toasts in SocialPage/JobDetailPage/JobApplicantsPage. Key coverage itself is fine (2,096 EN vs 2,065 ES keys; the 33 missing ES keys are only used by dead code).
- F63 (P2, legal hygiene) Privacy Policy and Terms render `Last updated: {new Date().toLocaleDateString()}` (PrivacyPolicyPage.tsx:19, TermsOfServicePage.tsx:19), i.e. always "today". Use a fixed effective date, keep a short changelog, publish ES versions, and make sure the policy covers what the site really does (GA4, reCAPTCHA Enterprise/App Check, email via Google, public directory, account deletion; DR Ley 172-13 on personal data).
- F64 (P3, sharing/SEO) Link previews: profiles and directory landings get proper per-page `og:` tags (verified with WhatsApp/Facebook UAs — profile previews even show the person's photo). But `/blog` (exact path; the rewrite is `blog/**`), `/about`, `/crew-public`, `/jobs` serve the generic homepage title/description to crawlers and chat apps.
- F65 (P3, lifecycle) Permanently deleting a group (CollaborationHub.tsx:1367) deletes only the workspace doc and membership docs. Its screenplays, tags, scenes, annotations, activity, assignments, invitations and Storage files stay behind with a dangling `workspaceId` (uploaders still see their own files; teammates lose access to work they co-tagged). Safe from a data-loss angle, but it accumulates orphans and is confusing. A server `purgeWorkspace` callable could offer "keep each uploader's files as personal" and clean the rest.
- F66 (P2, auth reliability) Google sign-in uses `signInWithPopup` only (AuthContext.tsx:94) with no `auth/popup-blocked` / in-app-browser fallback. Links shared on WhatsApp/Instagram open in those apps' in-app browsers, which often block popups, so "Continuar con Google" can silently fail there; the redirect fallback in turn needs a same-site authDomain. Live pages load the Firebase Auth helper iframe from `my-film-jobs.firebaseapp.com`, i.e. `authDomain` is the default firebaseapp.com domain rather than myfilmjobs.com. Safari/iOS (and Chrome's third-party-storage changes) break or degrade Google sign-in when authDomain is cross-site with the app. Firebase's documented fix: set `authDomain` to `myfilmjobs.com` (Hosting already serves `/__/auth/handler`), add the redirect URI to the Google OAuth client, and keep firebaseapp.com in authorized domains. Measured mobile homepage (warm cache, fast network): 24 requests, ~426 KB transferred, load ≈0.7 s, CLS 0; third parties = reCAPTCHA (App Check), GA4, Google APIs, the auth iframe.
- F67 (P2, jobs — fix before seeding jobs) (a) Job docs store `contactEmail`/`contactPhone` even when the poster unticks "show contact email" (`showContactEmail` is a UI flag only); published jobs are world-readable, so the email is public anyway. Keep contact in a server-only/private subdoc and reveal through the app. (b) No duplicate-application guard (random application ids; nothing checks an existing application for the same job). (c) The post form is US-centric and long (union, visa sponsorship, relocation…). A DR crew call needs role, dates, city, day rate in RD$/US$, and contact by in-app message/WhatsApp. (d) Posts go live immediately with no moderation/report path, a known scam vector for casting calls aimed at students.
- **F68 (P1, IA/SEO)** Route reachability (scan of live code for inbound links): the **directory hub `/directorio` / `/directory` — the indexable SEO asset with 24 department/city landings — is not linked from the nav, footer or homepage** (only from its own landing pages and the sitemap). The nav "Crew" link goes to `/crew` (signed in) or `/crew-public` (a 12-profile "demo"), so the directory and the crew list compete. `/about` has no links at all. `/my-projects` (which lists pending project invites) and `/collections` are only reachable from the dead `UserMenu.tsx`. Recommend: one "Crew / Directorio" entry → the language-appropriate directory hub (signed-in users get the extra filters of ProducerView there), footer links to About, Directory by department, and a "My projects" item in the account menu.
- F69 (P3, naming) The orange nav pill for the Coproduction tool is labelled "Pro" (Navigation.tsx:316, `t('nav.pro','Pro')`), which reads as a paid tier. "Coproducción" / "Copro" says what it is.
- F70 (P3, hygiene) Production serves full source maps WITH source code (`/main.6fa293da.js.map` → 200, `sourcesContent` included, ~282 KB; every chunk has one). Anyone can read the original TypeScript, including internal comments about security decisions. Not a secret leak (Firebase config/rules aren't secrets), but unnecessary: build with `hidden-source-map`, upload maps to the error tracker (G2), and exclude `*.map` from Hosting (`"ignore": ["**/*.map"]`). Also `dist/firebase-error-suppressor.js` is an unhashed file in the build — check it's still needed.
- F71 (P3, security hygiene) CSV formula injection: both exports (`escapeCsvCell` in ScreenplayViewer.tsx:1308 and `escapeCsv` in screenplayService.ts:347) only quote cells. Student-typed tag/note text that starts with `=`, `+`, `-`, `@` (e.g. `=HYPERLINK(...)`) is still evaluated by Excel/Sheets when the teacher opens the grading CSV. Standard fix: prefix such cells with `'`. Put one shared `toCsvCell()` in `src/utilities/csv.ts` with a unit test (two copies exist today; ClassDetailPage/sceneService have more CSV code).
- F72 (P3, Fountain editor depth — only 7 scripts use it) The parser (utilities/fountain.ts) covers scene headings, action, character, parenthetical, dialogue, transitions and forced markers, but not: title page (`Title:`/`Credit:`/`Author:` → cover page in the PDF export, which students need for submissions), notes `[[…]]`, boneyard `/* … */`, centered `>text<`, dual dialogue `^`, page breaks `===`, sections/synopses (`#`, `=`), emphasis (`*`, `**`, `_`). Also no import of `.fountain`/`.fdx`/`.txt` into the editor. Prioritize title page + notes + import if more students write in-app.
- F73 (P3, breakdown accuracy) PDF scene length (`estimateScenePageEighths`, sceneService.ts:239) measures `y` across the whole page height, margins included, and always rounds up. A scene filling the text area of one page (y≈0.09→0.91 on Letter with 1" margins) comes out as 7/8, not 8/8. Measure against the text block (or the detected first/last text line from pdf.js) and round to the nearest eighth (min 1/8), which is how breakdown sheets count.
- F74 (P3, verify) `mintCoproductionToken` (coproductionAuthBridge.ts) copies the caller's `email` into an `mfjEmail` custom claim without checking `email_verified`. Email/password accounts can exist unverified (verification is enforced in the MFJ client only). If the coproduction tool's rules or sharing ever trust `mfjEmail` (the copro client bundle doesn't reference it; its rules aren't in this repo), someone could claim another person's email. Cheap hardening: only set the claim when `request.auth.token.email_verified === true`.
- F75 (P2, collab UX) The group activity feed is mostly noise: `workspaceActivity` by verb = **474 tag_added (72%)**, 62 scene_marked, 31 uploads, 29 review_submitted, 20 member_added, 9 returned to draft, 9 deleted, 8 created, 6 self-promoted, 5 scenes removed, 4 notes, 2 changes requested, 1 approved. Uploads and submissions get buried under "X added a tag" lines.
- F76 (P2, data safety) Firestore is well protected (weekly backups, PITR, delete protection, verified above), but **uploaded files are not**: the screenplay PDFs and profile photos in `my-film-jobs.firebasestorage.app` have only the default 7-day soft delete. A bad delete path (e.g. A6's future Storage cleanup, or a user deleting a group's files) noticed after a week is unrecoverable, and Firestore backups restore docs whose file URLs may point at nothing. A restore drill has still never been done (PROJECT_OVERVIEW "Known Gaps").
- **F77 (P1, CV export bugs)** The "Download CV" PDF (EditCrewProfile.tsx:205-248, owner only) is an html2canvas JPEG screenshot: (a) the capture is fixed at `height: 1123` px (one A4 page), so anything below the first page is cut; (b) the "remove a blank last page" check `if (totalPages > 1 && getCurrentPageInfo().pageNumber === totalPages) deletePage(totalPages)` is always true after generation (the current page is always the last one), so any second page is deleted whether it's blank or not. Net effect: every CV is truncated to one page; (c) the text is an image (not selectable/searchable, larger files). Fix: print stylesheet + `window.print()` (browser "Save as PDF" = real text, multi-page), or a jsPDF text layout like `exportFountainPdf.ts`. Also: `ResumeView.tsx:13` `require('html2pdf.js')` is never used there, so F52's 924 KB on public profiles can be removed by deleting one line.
- **F78 (P1, directory value)** The PUBLIC profile page (`/resume/:uid` → PublicResumePage → `ResumeView`) is the one-page A4 CV layout: fixed 210×297 mm box, and the render hard-caps content — `languages.slice(0, 2)`, `residences.slice(0, 2)`, job titles `.slice(0, 4)`, projects `.slice(0, 2)`, education `.slice(0, 2)` (ResumeView.tsx:461-563), plus a "fit to one page" routine that drops whole sections (languages, residences, other info) when a profile is rich. An experienced crew member's public profile shows only 2 projects, and nothing tells them the rest is hidden. A one-page constraint is right for a downloadable CV, wrong for the web profile that producers browse.
- **F79 (P1, collab)** A screenplay's `workspaceId` is fixed at upload: there is no "Move to group" action, and the update rules only let the uploader/owner change `teamMembers` (`isScreenplayAccessUpdate`, firestore.rules:244). With 23 of 54 screenplays personal, a student who uploaded in the wrong place (or before joining a group) must re-upload, and the copy loses all tags/scenes made on the original.
- F80 (P3, trust) Group activity/history rows show the client-supplied `actorName` (WorkspaceDetailPage.tsx:1337). The `workspaceActivity` create rule checks only `actorUid == auth.uid` and membership — not `verb`, `actorName` or `detail` — so any member can write a row like "Prof. Valdez approved Pulp Fiction". Given the earlier real confusion over an "approved" history entry, render the name from the actor's profile (by `actorUid`) and restrict `verb` to the known list in the rule (or write review/membership events only from functions).
- F81 (P2, safety) Nothing in live code lets a user block or report someone (searched for block/report handlers): any signed-in account can open a conversation with anyone (`conversations` create only requires the caller in `participants`), send unlimited follow requests (each one emails the target, F53), and post blog comments. With students in the user base, a block + report path should exist before growth pushes.
- F13 (P2, maintainability) 95 unreachable files (~21K lines): VideoConference, Networking, Analytics dashboards, TaskManager, Whiteboard, RealTimeCollaboration, AI job recs, BulkApplicationManager, old Login/Register, etc. They still get type-checked and inflate the mental model.
- F82 (P1, honesty — found while fixing) The `/contact` form never sent anything: `handleSubmit` waited 1 s and showed "Your message has been sent successfully", so every message was lost. The page also promised "respond within 24 hours" and "Monday–Friday 9AM–6PM" support. Fixed in code: the form opens the visitor's email app addressed to iam@myfilmjobs.com, the page is localized, the unverifiable claims are gone. A real contact backend (callable + Firestore inbox + email to you) can come with D3.
- F83 (P1, found while fixing A2) The notification bell only existed in the `xl`-only desktop nav, so on phones and tablets (< 1280 px) signed-in users had no way to open notifications, which is the only place to accept a group invite (F46). Fixed in code with a second bell below `xl`.
