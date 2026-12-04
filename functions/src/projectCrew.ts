import { onCall, HttpsError } from "firebase-functions/v2/https";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import * as functionsV1 from "firebase-functions/v1";
import * as admin from "firebase-admin";
import { defineSecret } from "firebase-functions/params";
import { EmailService } from "./emailService";
import { syncProjectWorkspaces } from "./projectWorkspaces";
import {
  asLinkState,
  buildInviteEmailTemplate,
  assigneeFieldsEqual,
  assigneeFieldsFor,
  computeCredits,
  computeCrewMemberIds,
  ContactRow,
  contactStatusOf,
  headCoversPerson,
  headDepartmentsOf,
  normalizeDepartmentKeys,
  positionDepartmentKey,
  prunedDepartmentHeads,
  sortContactRows,
  inviteDocId,
  normalizeEmail,
  PersonLike,
  PositionLike,
  sameCredits,
  sameStringSet
} from "./projectCrewModel";

// Project crew and cast (Phase 1, 2026-12).
//
// Data model, all under the legacy `Projects/{projectId}` doc (owner field `owner_uid`):
//   people/{personId}     one record per person on the project. Owner-only read (holds
//                         optional email/phone). linkState: unlinked | invited | linked |
//                         declined. Server-owned: linkState transitions, linkedUid,
//                         invitedUid, matchedUid.
//   positions/{posId}     crew or cast slot (department + title/character). The owner sets
//                         assigneeId; the server denormalizes assigneeName/State/Uid so
//                         crew members can read the sheet without reading people docs.
//   projectInvites/{projectId__personId}  top-level, server-written, readable by the
//                         invitee and the owner. Lets an invitee list pending invites.
//   Projects.crewMemberIds / Projects.credits   server-maintained. crewMemberIds drives
//                         project access in firestore.rules; credits is the public list of
//                         linked people only (placeholders are never public).
//
// Admin SDK bypasses rules: every callable here enforces its own authorization.

const REGION = "us-central1";
// 1st-gen functions default to the App Engine SA, which lacks Firestore access on this
// project (see onAuthUserDeleted.ts). Pin to the Compute SA the Gen-2 functions use.
const RUNTIME_SERVICE_ACCOUNT = "403346239424-compute@developer.gserviceaccount.com";

const smtpUser = defineSecret("SMTP_USER");
const smtpPass = defineSecret("SMTP_PASS");
const emailFrom = defineSecret("EMAIL_FROM");

const db = () => admin.firestore();
const now = () => admin.firestore.FieldValue.serverTimestamp();
const del = () => admin.firestore.FieldValue.delete();

function str(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

// Owner, or a crew member the owner made an editor (Projects.editorIds, server-written).
export function canManageProject(project: admin.firestore.DocumentData, uid: string): boolean {
  if (!uid) return false;
  if (project.owner_uid === uid) return true;
  const editors = Array.isArray(project.editorIds) ? project.editorIds : [];
  return editors.includes(uid);
}

// Owner/editor, or a department head acting on someone who holds a position in their
// department (Projects.departmentHeads, server-written by setDepartmentHead).
async function canManagePerson(
  project: { ref: admin.firestore.DocumentReference; data: admin.firestore.DocumentData },
  uid: string,
  personId: string
): Promise<boolean> {
  if (canManageProject(project.data, uid)) return true;
  const departments = headDepartmentsOf(project.data, uid);
  if (departments.length === 0) return false;
  const positions = await project.ref.collection("positions").where("assigneeId", "==", personId).get();
  return headCoversPerson(departments, personId, positions.docs.map((d) => ({ id: d.id, ...d.data() })));
}

function requireUid(request: { auth?: { uid: string } }): string {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in to manage project crew.");
  return uid;
}

function requireIds(data: unknown): { projectId: string; personId: string } {
  const d = (data || {}) as Record<string, unknown>;
  const projectId = str(d.projectId);
  const personId = str(d.personId);
  if (!projectId || !personId || projectId.includes("/") || personId.includes("/")) {
    throw new HttpsError("invalid-argument", "A project and a person are required.");
  }
  return { projectId, personId };
}

async function loadProject(projectId: string) {
  const ref = db().collection("Projects").doc(projectId);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpsError("not-found", "This project no longer exists.");
  return { ref, data: snap.data() || {} };
}

async function displayNameFor(uid: string, fallback: string): Promise<string> {
  const [crew, user] = await Promise.all([
    db().collection("crewProfiles").doc(uid).get(),
    db().collection("users").doc(uid).get()
  ]);
  const c = crew.data() || {};
  const u = user.data() || {};
  const found = [c.name, c.displayName, u.name, u.displayName, fallback]
    .find((v) => typeof v === "string" && v.trim());
  return typeof found === "string" ? found.trim() : "A collaborator";
}

async function notify(input: {
  userId: string;
  type: string;
  title: string;
  body: string;
  titleKey: string;
  bodyKey: string;
  i18nParams: Record<string, unknown>;
  projectId: string;
  senderId?: string;
  senderName?: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  if (!input.userId) return;
  const link = `/projects/${input.projectId}`;
  const payload: Record<string, unknown> = {
    userId: input.userId,
    type: input.type,
    title: input.title,
    body: input.body,
    message: input.body,
    titleKey: input.titleKey,
    bodyKey: input.bodyKey,
    i18nParams: input.i18nParams,
    link,
    actionUrl: link,
    relatedId: input.projectId,
    isRead: false,
    read: false,
    createdAt: now(),
    timestamp: now()
  };
  if (input.senderId) payload.senderId = input.senderId;
  if (input.senderName) payload.senderName = input.senderName;
  if (input.metadata) payload.metadata = input.metadata;
  await db().collection("notifications").add(payload);
}

// Recompute the server-owned access list and public credits for a project. Idempotent:
// writes only when something changed (the project doc has no trigger, so no loops).
export async function syncProjectCrew(projectId: string): Promise<void> {
  const projectRef = db().collection("Projects").doc(projectId);
  const [projectSnap, peopleSnap, positionsSnap] = await Promise.all([
    projectRef.get(),
    projectRef.collection("people").get(),
    projectRef.collection("positions").get()
  ]);
  if (!projectSnap.exists) return;
  const project = projectSnap.data() || {};
  const people: PersonLike[] = peopleSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const positions: PositionLike[] = positionsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

  // Legacy crewMembers[] still grants access until scripts/migrate-project-crew.cjs has
  // copied it into people/positions and stamped crewMembersMigratedAt.
  const legacyCrew = project.crewMembersMigratedAt ? [] : project.crewMembers;
  const crewMemberIds = computeCrewMemberIds(people, legacyCrew);
  const credits = computeCredits(positions);
  const update: Record<string, unknown> = {};
  // Editors must be on the crew: drop anyone who left or was removed.
  const editors = Array.isArray(project.editorIds) ? project.editorIds.filter((id: unknown) => typeof id === "string") : [];
  const keptEditors = editors.filter((id: string) => crewMemberIds.includes(id) && id !== project.owner_uid);
  if (keptEditors.length !== editors.length) update.editorIds = keptEditors;
  // Department heads must be on the crew too.
  if (project.departmentHeads && typeof project.departmentHeads === "object") {
    const keptHeads = prunedDepartmentHeads(project.departmentHeads, crewMemberIds, str(project.owner_uid));
    if (JSON.stringify(keptHeads) !== JSON.stringify(project.departmentHeads)) update.departmentHeads = keptHeads;
  }
  if (!sameStringSet(project.crewMemberIds, crewMemberIds)) update.crewMemberIds = crewMemberIds;
  if (!sameCredits(project.credits, credits)) update.credits = credits;
  if (Object.keys(update).length) {
    update.lastUpdated = now();
    await projectRef.update(update);
    // Crew or linked positions changed: bring project-linked workspaces in line.
    if (update.crewMemberIds || update.credits) await syncProjectWorkspaces(projectId);
  }
}

// --- Callables ---------------------------------------------------------------------------

// Owner invites a person record. Channels:
//   app   — in-app invite + notification to a site account (uid, candidateUid or matchedUid)
//   email — email to the account's address, or to the person's email when they have no account
// Email-only invites to people without an account park as linkState 'invited' with
// invitedEmail; when that email signs up, onAuthUserCreatedMatchProjectPeople turns it
// into an in-app invite they can accept. Inviting yourself links immediately.
const INVITE_EMAILS_PER_DAY = 40;
const RESEND_GAP_MS = 12 * 60 * 60 * 1000;
const SITE_URL = "https://myfilmjobs.com";

async function takeEmailQuota(ownerId: string): Promise<boolean> {
  const day = new Date().toISOString().slice(0, 10);
  const ref = db().collection("projectInviteEmailQuota").doc(`${ownerId}_${day}`);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const count = (snap.data()?.count as number) || 0;
    if (count >= INVITE_EMAILS_PER_DAY) return false;
    tx.set(ref, { ownerId, day, count: count + 1, updatedAt: now() }, { merge: true });
    return true;
  });
}

const oneLine = (value: string) => value.replace(/\s+/g, " ").trim().slice(0, 120);

async function refundEmailQuota(ownerId: string): Promise<void> {
  const day = new Date().toISOString().slice(0, 10);
  await db().collection("projectInviteEmailQuota").doc(`${ownerId}_${day}`)
    .set({ count: admin.firestore.FieldValue.increment(-1), updatedAt: now() }, { merge: true });
}

async function sendInviteEmail(input: {
  to: string;
  ownerName: string;
  projectName: string;
  projectId: string;
  roles: string[];
  message: string;
  hasAccount: boolean;
}): Promise<boolean> {
  process.env.SMTP_USER = smtpUser.value();
  process.env.SMTP_PASS = smtpPass.value();
  process.env.EMAIL_FROM = emailFrom.value();
  const template = buildInviteEmailTemplate(input.hasAccount);
  return EmailService.sendEmail({
    to: input.to,
    template,
    // Handlebars escapes every value interpolated with {{ }}.
    data: {
      owner: oneLine(input.ownerName),
      project: oneLine(input.projectName),
      roles: input.roles.join(", "),
      hasRoles: input.roles.length > 0,
      message: input.message,
      hasMessage: !!input.message,
      email: input.to,
      projectUrl: `${SITE_URL}/projects/${encodeURIComponent(input.projectId)}?invite=accept`,
      registerUrl: `${SITE_URL}/register?invite=${encodeURIComponent(input.projectId)}`
    }
  });
}

export const inviteProjectPerson = onCall({ region: REGION, secrets: [smtpUser, smtpPass, emailFrom] }, async (request) => {
  const callerId = requireUid(request);
  const { projectId, personId } = requireIds(request.data);
  const project = await loadProject(projectId);
  if (!await canManagePerson(project, callerId, personId)) {
    throw new HttpsError("permission-denied", "Only the project owner, an editor or this department's head can invite them.");
  }
  // An email typed in the invite dialog by someone who can't edit the person record.
  const address = normalizeEmail(request.data?.address);
  if (address) {
    if (address.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      throw new HttpsError("invalid-argument", "That email address doesn't look right.");
    }
    const personRef = project.ref.collection("people").doc(personId);
    const current = (await personRef.get()).data() || {};
    if (current.linkState !== "linked" && normalizeEmail(current.email) !== address) {
      await personRef.update({ email: address, emailLower: address, updatedAt: now() });
    }
  }
  return sendProjectInvite({
    callerId, project, projectId, personId,
    wantApp: request.data?.app !== false,
    wantEmail: request.data?.email === true,
    message: str(request.data?.message).slice(0, 500),
    targetUid: str(request.data?.uid)
  });
});

// The invite itself (authorization is the caller's job). Also used by hireApplicant.
export async function sendProjectInvite(input: {
  callerId: string;
  project: { ref: admin.firestore.DocumentReference; data: admin.firestore.DocumentData };
  projectId: string;
  personId: string;
  wantApp: boolean;
  wantEmail: boolean;
  message: string;
  targetUid?: string;
}): Promise<{ status: string; email?: string }> {
  const { callerId, project, projectId, personId, wantApp, wantEmail, message } = input;
  if (!wantApp && !wantEmail) throw new HttpsError("invalid-argument", "Choose how to send the invite.");
  const peopleRef = project.ref.collection("people");
  const personRef = peopleRef.doc(personId);
  const personSnap = await personRef.get();
  if (!personSnap.exists) throw new HttpsError("not-found", "That person was removed.");
  const personData = personSnap.data() || {};
  if (personData.linkState === "linked") {
    throw new HttpsError("failed-precondition", "This person is already on the crew.");
  }

  // Which account (if any) this invite goes to.
  const targetUid = str(input.targetUid) || str(personData.candidateUid) || str(personData.matchedUid);
  let accountEmail = "";
  if (targetUid) {
    try {
      accountEmail = (await admin.auth().getUser(targetUid)).email || "";
    } catch {
      throw new HttpsError("not-found", "That account no longer exists.");
    }
    const [linkedElsewhere, invitedElsewhere] = await Promise.all([
      peopleRef.where("linkedUid", "==", targetUid).limit(2).get(),
      peopleRef.where("invitedUid", "==", targetUid).limit(2).get()
    ]);
    if ([...linkedElsewhere.docs, ...invitedElsewhere.docs].some((d) => d.id !== personId)) {
      throw new HttpsError("already-exists", "That account is already on another person in this project.");
    }
  }

  // Inviting yourself: link now, nothing to send.
  if (targetUid === callerId) {
    await personRef.update({
      linkState: "linked", linkedUid: callerId, linkedAt: now(),
      invitedUid: del(), invitedEmail: del(), matchedUid: del(), candidateUid: del(), updatedAt: now()
    });
    await syncProjectCrew(projectId);
    return { status: "linked" };
  }

  const toEmail = targetUid ? accountEmail : normalizeEmail(personData.email);
  if (!targetUid && !toEmail) {
    throw new HttpsError("failed-precondition", "Add their email, or pick their account, to send an invite.");
  }
  if (!targetUid && !wantEmail) {
    throw new HttpsError("failed-precondition", "They aren't on the site yet, so the invite has to go by email.");
  }

  const ownerName = await displayNameFor(callerId, "A producer");
  const projectName = str(project.data.projectName) || "a project";
  const rolesSnap = await project.ref.collection("positions").where("assigneeId", "==", personId).get();
  const roles = rolesSnap.docs.map((d) => {
    const p = d.data();
    return p.kind === "cast" ? `${str(p.title)} (cast)` : str(p.title);
  }).filter(Boolean);

  let emailStatus: "sent" | "skipped" | "throttled" | "failed" = "skipped";
  if (wantEmail && toEmail) {
    const last = personData.lastInviteEmailAt?.toMillis?.() || 0;
    if (Date.now() - last < RESEND_GAP_MS) {
      emailStatus = "throttled";
    } else if (!await takeEmailQuota(callerId)) {
      emailStatus = "throttled";
    } else {
      const ok = await sendInviteEmail({
        to: toEmail, ownerName, projectName, projectId, roles, message, hasAccount: !!targetUid
      });
      emailStatus = ok ? "sent" : "failed";
      if (!ok) await refundEmailQuota(callerId);
    }
  }


  // Someone without an account can only be invited by email: if it didn't go out, leave
  // them as they were instead of showing "Invited by email".
  if (!targetUid && emailStatus !== "sent") {
    return { status: personData.linkState === "invited" ? "invited" : "not_sent", email: emailStatus };
  }

  // Record the invite.
  const inviteRef = db().collection("projectInvites").doc(inviteDocId(projectId, personId));
  const personUpdate: admin.firestore.UpdateData<admin.firestore.DocumentData> = { linkState: "invited", invitedAt: now(), updatedAt: now() };
  if (emailStatus === "sent") personUpdate.lastInviteEmailAt = now();
  if (targetUid) {
    personUpdate.invitedUid = targetUid;
    personUpdate.invitedEmail = del();
  } else {
    personUpdate.invitedEmail = toEmail;
    personUpdate.invitedUid = del();
  }
  const batch = db().batch();
  batch.update(personRef, personUpdate);
  if (targetUid) {
    batch.set(inviteRef, {
      projectId, personId, uid: targetUid, ownerId: callerId, projectName,
      personName: str(personData.name), roles, message, status: "pending", createdAt: now(), respondedAt: null
    });
  }
  await batch.commit();

  if (targetUid && wantApp) {
    await notify({
      userId: targetUid,
      type: "project_crew_invite",
      title: "You're invited to join a crew",
      body: `${ownerName} invited you to join ${projectName}.`,
      titleKey: "projectCrew.notifications.invite.title",
      bodyKey: "projectCrew.notifications.invite.body",
      i18nParams: { owner: ownerName, project: projectName },
      projectId,
      senderId: callerId,
      senderName: ownerName,
      metadata: { projectId, personId }
    });
  }

  await syncProjectCrew(projectId);
  return { status: "invited", email: emailStatus };
}

// Invitee accepts or declines. Requires a verified email so an unverified account created
// with someone else's address can't claim their spot.
export const respondToProjectInvite = onCall({ region: REGION }, async (request) => {
  const callerId = requireUid(request);
  const { projectId, personId } = requireIds(request.data);
  const accept = request.data?.accept === true;
  if (accept && request.auth?.token?.email_verified !== true) {
    throw new HttpsError("failed-precondition", "Verify your email before joining a crew.");
  }

  const project = await loadProject(projectId);
  const personRef = project.ref.collection("people").doc(personId);
  const inviteRef = db().collection("projectInvites").doc(inviteDocId(projectId, personId));

  let promoteToEditor = false;
  await db().runTransaction(async (tx) => {
    const [inviteSnap, personSnap] = await Promise.all([tx.get(inviteRef), tx.get(personRef)]);
    const invite = inviteSnap.data() || {};
    const person = personSnap.data() || {};
    if (!inviteSnap.exists || invite.status !== "pending" || invite.uid !== callerId) {
      throw new HttpsError("failed-precondition", "This invite is no longer open.");
    }
    if (!personSnap.exists || person.linkState !== "invited" || person.invitedUid !== callerId) {
      throw new HttpsError("failed-precondition", "This invite was withdrawn.");
    }
    promoteToEditor = accept && person.editorOnAccept === true;
    if (accept) {
      tx.update(personRef, {
        linkState: "linked",
        linkedUid: callerId,
        linkedAt: now(),
        invitedUid: del(),
        editorOnAccept: del(),
        updatedAt: now()
      });
    } else {
      tx.update(personRef, {
        linkState: "declined",
        declinedUid: callerId,
        declinedAt: now(),
        invitedUid: del(),
        updatedAt: now()
      });
    }
    tx.update(inviteRef, { status: accept ? "accepted" : "declined", respondedAt: now() });
  });

  // The owner pre-marked this person as an editor: grant it now that they've accepted.
  if (promoteToEditor) {
    await project.ref.update({ editorIds: admin.firestore.FieldValue.arrayUnion(callerId), lastUpdated: now() });
  }

  const ownerId = str(project.data.owner_uid);
  const name = await displayNameFor(callerId, "A crew member");
  const projectName = str(project.data.projectName) || "your project";
  if (promoteToEditor) {
    // Tell the new editor too (also emails them: emailProjectEditorGranted in index.ts).
    const ownerName = await displayNameFor(ownerId, "The producer");
    await notify({
      userId: callerId,
      type: "project_editor_granted",
      title: "You can now edit a project",
      body: `${ownerName} made you an editor of ${projectName}: you can manage its crew and cast and edit its details.`,
      titleKey: "projectCrew.notifications.editor.title",
      bodyKey: "projectCrew.notifications.editor.body",
      i18nParams: { owner: ownerName, project: projectName },
      projectId,
      senderId: ownerId,
      senderName: ownerName
    });
  }
  await notify({
    userId: ownerId,
    type: accept ? "project_crew_invite_accepted" : "project_crew_invite_declined",
    title: accept ? "Crew invite accepted" : "Crew invite declined",
    body: accept ? `${name} joined ${projectName}.` : `${name} declined the invite to ${projectName}.`,
    titleKey: accept
      ? "projectCrew.notifications.accepted.title"
      : "projectCrew.notifications.declined.title",
    bodyKey: accept
      ? "projectCrew.notifications.accepted.body"
      : "projectCrew.notifications.declined.body",
    i18nParams: { name, project: projectName },
    projectId,
    senderId: callerId,
    senderName: name,
    metadata: { projectId, personId }
  });
  await syncProjectCrew(projectId);
  return { status: accept ? "accepted" : "declined" };
});

// Owner withdraws a pending invite; the person goes back to a placeholder.
export const cancelProjectInvite = onCall({ region: REGION }, async (request) => {
  const callerId = requireUid(request);
  const { projectId, personId } = requireIds(request.data);
  const project = await loadProject(projectId);
  if (!await canManagePerson(project, callerId, personId)) {
    throw new HttpsError("permission-denied", "Only the project owner or an editor can withdraw invites.");
  }
  const personRef = project.ref.collection("people").doc(personId);
  const inviteRef = db().collection("projectInvites").doc(inviteDocId(projectId, personId));
  await db().runTransaction(async (tx) => {
    const [personSnap, inviteSnap] = await Promise.all([tx.get(personRef), tx.get(inviteRef)]);
    if (personSnap.exists && personSnap.data()?.linkState === "invited") {
      tx.update(personRef, { linkState: "unlinked", invitedUid: del(), invitedEmail: del(), updatedAt: now() });
    }
    if (inviteSnap.exists && inviteSnap.data()?.status === "pending") {
      tx.update(inviteRef, { status: "cancelled", respondedAt: now() });
    }
  });
  await syncProjectCrew(projectId);
  return { status: "cancelled" };
});

// Unlink a person from their account: the owner removing someone from the crew, or the
// linked person leaving. The person record stays as a placeholder (owner can delete it).
export const unlinkProjectPerson = onCall({ region: REGION }, async (request) => {
  const callerId = requireUid(request);
  const { projectId, personId } = requireIds(request.data);
  const project = await loadProject(projectId);
  const personRef = project.ref.collection("people").doc(personId);
  const ownerId = str(project.data.owner_uid);

  const linkedUid = await db().runTransaction(async (tx) => {
    const snap = await tx.get(personRef);
    if (!snap.exists) throw new HttpsError("not-found", "That person was removed.");
    const person = snap.data() || {};
    const uid = str(person.linkedUid);
    if (person.linkState !== "linked" || !uid) return "";
    if (!canManageProject(project.data, callerId) && callerId !== uid) {
      throw new HttpsError("permission-denied", "Only the owner, an editor or that crew member can do this.");
    }
    // Editors manage crew, but the owner can only be removed by the owner.
    if (uid === ownerId && callerId !== ownerId) {
      throw new HttpsError("permission-denied", "Only the owner can remove the owner from the crew.");
    }
    tx.update(personRef, {
      linkState: "unlinked",
      confirmed: false,
      linkedUid: del(),
      unlinkedAt: now(),
      updatedAt: now()
    });
    return uid;
  });

  if (linkedUid && linkedUid !== ownerId) {
    const projectName = str(project.data.projectName) || "a project";
    const leaving = callerId === linkedUid;
    const name = await displayNameFor(linkedUid, "A crew member");
    await notify({
      userId: leaving ? ownerId : linkedUid,
      type: leaving ? "project_crew_left" : "project_crew_removed",
      title: leaving ? "A crew member left" : "Removed from a crew",
      body: leaving ? `${name} left ${projectName}.` : `You're no longer on the crew of ${projectName}.`,
      titleKey: leaving ? "projectCrew.notifications.left.title" : "projectCrew.notifications.removed.title",
      bodyKey: leaving ? "projectCrew.notifications.left.body" : "projectCrew.notifications.removed.body",
      i18nParams: { name, project: projectName },
      projectId,
      senderId: callerId,
      metadata: { projectId, personId }
    });
  }
  await syncProjectCrew(projectId);
  return { status: linkedUid ? "unlinked" : "not_linked" };
});

// Owner grants or removes editor rights (manage crew/cast and edit project details) for
// someone already on the crew.
export const setProjectEditor = onCall({ region: REGION }, async (request) => {
  const callerId = requireUid(request);
  const projectId = str(request.data?.projectId);
  const targetUid = str(request.data?.uid);
  const makeEditor = request.data?.editor === true;
  const personId = str(request.data?.personId);
  if (!projectId || (!targetUid && !personId) || projectId.includes("/") || personId.includes("/")) {
    throw new HttpsError("invalid-argument", "A project and a crew member are required.");
  }
  const project = await loadProject(projectId);
  if (project.data.owner_uid !== callerId) {
    throw new HttpsError("permission-denied", "Only the project owner can choose editors.");
  }
  // Not accepted yet: remember the choice on the person; applied when they accept.
  if (!targetUid) {
    const personRef = project.ref.collection("people").doc(personId);
    const personSnap = await personRef.get();
    if (!personSnap.exists) throw new HttpsError("not-found", "That person was removed.");
    if (personSnap.data()?.linkState === "linked") {
      throw new HttpsError("failed-precondition", "They already accepted; use Make editor on their row.");
    }
    await personRef.update({ editorOnAccept: makeEditor ? true : del(), updatedAt: now() });
    return { status: makeEditor ? "editor_on_accept" : "removed" };
  }
  if (targetUid === callerId) return { status: "owner" };
  const crew = Array.isArray(project.data.crewMemberIds) ? project.data.crewMemberIds : [];
  if (makeEditor && !crew.includes(targetUid)) {
    throw new HttpsError("failed-precondition", "Only people who accepted their invite can be editors.");
  }
  const editors = Array.isArray(project.data.editorIds) ? project.data.editorIds : [];
  if (makeEditor === editors.includes(targetUid)) return { status: "unchanged" };
  await project.ref.update({
    editorIds: makeEditor
      ? admin.firestore.FieldValue.arrayUnion(targetUid)
      : admin.firestore.FieldValue.arrayRemove(targetUid),
    lastUpdated: now()
  });
  if (makeEditor) {
    const ownerName = await displayNameFor(callerId, "The producer");
    const projectName = str(project.data.projectName) || "a project";
    await notify({
      userId: targetUid,
      type: "project_editor_granted",
      title: "You can now edit a project",
      body: `${ownerName} made you an editor of ${projectName}: you can manage its crew and cast and edit its details.`,
      titleKey: "projectCrew.notifications.editor.title",
      bodyKey: "projectCrew.notifications.editor.body",
      i18nParams: { owner: ownerName, project: projectName },
      projectId,
      senderId: callerId,
      senderName: ownerName
    });
  }
  return { status: makeEditor ? "editor" : "removed" };
});

// Owner or editor makes an accepted crew member head of one or more departments
// (crew departments as named on positions, or "__cast"). Empty list removes the role.
export const setDepartmentHead = onCall({ region: REGION }, async (request) => {
  const callerId = requireUid(request);
  const projectId = str(request.data?.projectId);
  const targetUid = str(request.data?.uid);
  if (!projectId || projectId.includes("/") || !targetUid) {
    throw new HttpsError("invalid-argument", "A project and a crew member are required.");
  }
  const departments = normalizeDepartmentKeys(request.data?.departments);
  const project = await loadProject(projectId);
  if (!canManageProject(project.data, callerId)) {
    throw new HttpsError("permission-denied", "Only the project owner or an editor can choose department heads.");
  }
  if (targetUid === project.data.owner_uid) {
    throw new HttpsError("failed-precondition", "The owner already manages every department.");
  }
  const crew = Array.isArray(project.data.crewMemberIds) ? project.data.crewMemberIds : [];
  if (departments.length && !crew.includes(targetUid)) {
    throw new HttpsError("failed-precondition", "Only people who accepted their invite can be department heads.");
  }
  const before = headDepartmentsOf(project.data, targetUid);
  await project.ref.update({
    [`departmentHeads.${targetUid}`]: departments.length ? departments : del(),
    lastUpdated: now()
  });
  const added = departments.filter((d) => !before.includes(d));
  if (added.length) {
    const ownerName = await displayNameFor(callerId, "The producer");
    const projectName = str(project.data.projectName) || "a project";
    await notify({
      userId: targetUid,
      type: "project_department_head",
      title: "You're a department head",
      body: `${ownerName} made you a department head on ${projectName}: you can add roles and invite people in your department.`,
      titleKey: "projectCrew.notifications.departmentHead.title",
      bodyKey: "projectCrew.notifications.departmentHead.body",
      i18nParams: { owner: ownerName, project: projectName },
      projectId,
      senderId: callerId,
      senderName: ownerName
    });
  }
  return { departments };
});

// Contact sheet: every assigned role with name, email and phone. Owner/editors get the
// whole project; a department head gets their departments. For people who accepted,
// contacts come from their own profile (private contact), then what producers typed,
// then their account email.
export const getProjectContactSheet = onCall({ region: REGION }, async (request) => {
  const callerId = requireUid(request);
  const projectId = str(request.data?.projectId);
  if (!projectId || projectId.includes("/")) throw new HttpsError("invalid-argument", "A project is required.");
  const project = await loadProject(projectId);
  const full = canManageProject(project.data, callerId);
  const departments = full ? [] : headDepartmentsOf(project.data, callerId);
  if (!full && departments.length === 0) {
    throw new HttpsError("permission-denied", "Only the project owner, editors and department heads can see contacts.");
  }
  const [positionsSnap, peopleSnap] = await Promise.all([
    project.ref.collection("positions").get(),
    project.ref.collection("people").get()
  ]);
  const people = new Map(peopleSnap.docs.map((d) => [d.id, d.data() || {}]));
  const positions = positionsSnap.docs
    .map((d) => ({ id: d.id, ...d.data() } as PositionLike & { order?: unknown }))
    .filter((p) => full || departments.includes(positionDepartmentKey(p)));

  const linkedUids = Array.from(new Set(positions.map((p) => str(p.assigneeUid)).filter(Boolean)));
  const contactByUid = new Map<string, { name: string; email: string; phone: string }>();
  await Promise.all(linkedUids.map(async (uid) => {
    const [profile, privateContact, account] = await Promise.all([
      db().collection("crewProfiles").doc(uid).get(),
      db().collection("crewProfiles").doc(uid).collection("private").doc("contact").get(),
      admin.auth().getUser(uid).catch(() => null)
    ]);
    const prof = profile.data() || {};
    const priv = privateContact.data() || {};
    contactByUid.set(uid, {
      name: str(prof.name) || str(prof.displayName),
      email: str(priv.email) || str(account?.email),
      phone: str(priv.phone)
    });
  }));

  const rows: ContactRow[] = positions.map((p) => {
    const person = p.assigneeId ? people.get(str(p.assigneeId)) || {} : {};
    const uid = str(p.assigneeUid);
    const account = uid ? contactByUid.get(uid) : undefined;
    return {
      kind: p.kind === "cast" ? "cast" : "crew",
      department: str(p.department),
      title: str(p.title),
      name: account?.name || str(person.name) || str(p.assigneeName),
      email: account?.email || str(person.email),
      phone: account?.phone || str(person.phone),
      status: contactStatusOf(p),
      order: typeof p.order === "number" ? p.order : 0
    };
  });
  return { projectName: str(project.data.projectName), rows: sortContactRows(rows) };
});

async function deleteCandidates(
  projectRef: admin.firestore.DocumentReference, field: "personId" | "positionId", value: string
): Promise<void> {
  const snap = await projectRef.collection("candidates").where(field, "==", value).get();
  for (let i = 0; i < snap.docs.length; i += 400) {
    const batch = db().batch();
    snap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
}

// --- Triggers ----------------------------------------------------------------------------

// Keep positions' denormalized assignee fields and the project's access list in step with
// person changes; detect an existing account for a newly entered email.
export const onProjectPersonWritten = onDocumentWritten({
  document: "Projects/{projectId}/people/{personId}",
  region: REGION
}, async (event) => {
  const { projectId, personId } = event.params;
  const projectRef = db().collection("Projects").doc(projectId);
  const after = event.data?.after;
  const before = event.data?.before;
  const person = after?.exists ? { id: personId, ...(after.data() || {}) } as PersonLike & Record<string, unknown> : null;

  const positions = await projectRef.collection("positions").where("assigneeId", "==", personId).get();
  const fields = assigneeFieldsFor(person);
  const batch = db().batch();
  let writes = 0;
  positions.docs.forEach((d) => {
    if (!person) {
      batch.update(d.ref, { assigneeId: null, assigneeName: null, assigneeState: null, assigneeUid: null, assigneeConfirmed: false });
      writes++;
    } else if (!assigneeFieldsEqual({ id: d.id, ...d.data() }, fields)) {
      batch.update(d.ref, { ...fields });
      writes++;
    }
  });
  if (writes) await batch.commit();

  if (person) {
    const emailLower = normalizeEmail(person.emailLower);
    const beforeEmail = normalizeEmail(before?.data()?.emailLower);
    const state = asLinkState(person.linkState);
    if (emailLower !== beforeEmail && (state === "unlinked" || state === "declined")) {
      let matchedUid = "";
      if (emailLower) {
        try {
          matchedUid = (await admin.auth().getUserByEmail(emailLower)).uid;
        } catch {
          matchedUid = "";
        }
      }
      if (matchedUid) await after!.ref.update({ matchedUid, matchedAt: now() });
      else if (person.matchedUid) await after!.ref.update({ matchedUid: del() });
    }
  }

  // A deleted person drops off every shortlist.
  if (!person) await deleteCandidates(projectRef, "personId", personId);

  // A deleted person with an open invite: close it so the invitee's list stays accurate.
  if (!person && before?.data()?.linkState === "invited") {
    await db().collection("projectInvites").doc(inviteDocId(projectId, personId))
      .set({ status: "cancelled", respondedAt: now() }, { merge: true });
  }

  await syncProjectCrew(projectId);
});

// Fill a position's assignee fields from the person it points at, and refresh credits.
export const onProjectPositionWritten = onDocumentWritten({
  document: "Projects/{projectId}/positions/{positionId}",
  region: REGION
}, async (event) => {
  const { projectId, positionId } = event.params;
  const after = event.data?.after;
  // A deleted position takes its shortlist with it.
  if (!after?.exists) {
    await deleteCandidates(db().collection("Projects").doc(projectId), "positionId", positionId);
  }
  if (after?.exists) {
    const position = { id: positionId, ...(after.data() || {}) } as PositionLike;
    const assigneeId = str(position.assigneeId);
    let person: PersonLike | null = null;
    if (assigneeId) {
      const snap = await db().collection("Projects").doc(projectId).collection("people").doc(assigneeId).get();
      person = snap.exists ? { id: snap.id, ...(snap.data() || {}) } : null;
    }
    const fields = assigneeFieldsFor(person);
    if (!assigneeFieldsEqual(position, fields)) {
      await after.ref.update(person ? { ...fields } : { ...fields, assigneeId: null });
      return; // this write re-triggers us; credits are refreshed on that pass
    }
  }
  await syncProjectCrew(projectId);
});

// When someone signs up, flag placeholder people across projects that use their email and
// tell those project owners ("X just joined — send the invite?"). Never links on its own.
export const onAuthUserCreatedMatchProjectPeople = functionsV1
  .runWith({ serviceAccount: RUNTIME_SERVICE_ACCOUNT })
  .region(REGION)
  .auth.user()
  .onCreate(async (user) => {
    const emailLower = normalizeEmail(user.email);
    if (!emailLower) return;
    const matches = await db().collectionGroup("people").where("emailLower", "==", emailLower).limit(50).get();
    for (const personDoc of matches.docs) {
      const projectRef = personDoc.ref.parent.parent;
      if (!projectRef || projectRef.parent.id !== "Projects") continue;
      const person = personDoc.data() || {};
      const state = asLinkState(person.linkState);
      const projectSnap = await projectRef.get();
      const project = projectSnap.data() || {};
      const ownerId = str(project.owner_uid);
      if (!ownerId || ownerId === user.uid) continue;
      const personName = str(person.name) || "Someone on your crew list";
      const projectName = str(project.projectName) || "your project";

      if (state === "invited" && !str(person.invitedUid) && normalizeEmail(person.invitedEmail) === emailLower) {
        // They were invited by email before having an account: the invite now waits in the
        // app for them to accept (the owner already chose to invite).
        const ownerName = await displayNameFor(ownerId, "A producer");
        const rolesSnap = await projectRef.collection("positions").where("assigneeId", "==", personDoc.id).get();
        const roles = rolesSnap.docs.map((d) => str(d.data().title)).filter(Boolean);
        const batch = db().batch();
        batch.update(personDoc.ref, { invitedUid: user.uid, matchedUid: user.uid, matchedAt: now(), updatedAt: now() });
        batch.set(db().collection("projectInvites").doc(inviteDocId(projectRef.id, personDoc.id)), {
          projectId: projectRef.id, personId: personDoc.id, uid: user.uid, ownerId, projectName,
          personName, roles, message: "", status: "pending", createdAt: now(), respondedAt: null
        });
        await batch.commit();
        await notify({
          userId: user.uid,
          type: "project_crew_invite",
          title: "You're invited to join a crew",
          body: `${ownerName} invited you to join ${projectName}.`,
          titleKey: "projectCrew.notifications.invite.title",
          bodyKey: "projectCrew.notifications.invite.body",
          i18nParams: { owner: ownerName, project: projectName },
          projectId: projectRef.id,
          senderId: ownerId,
          senderName: ownerName,
          metadata: { projectId: projectRef.id, personId: personDoc.id }
        });
        await notify({
          userId: ownerId,
          type: "project_crew_person_joined",
          title: `${personName} signed up`,
          body: `${personName} created an account. Your invite to ${projectName} is waiting for them to accept.`,
          titleKey: "projectCrew.notifications.joinedInvited.title",
          bodyKey: "projectCrew.notifications.joinedInvited.body",
          i18nParams: { name: personName, project: projectName },
          projectId: projectRef.id,
          metadata: { projectId: projectRef.id, personId: personDoc.id }
        });
        continue;
      }

      if (state !== "unlinked" && state !== "declined") continue;
      await personDoc.ref.update({ matchedUid: user.uid, matchedAt: now() });
      await notify({
        userId: ownerId,
        type: "project_crew_person_joined",
        title: `${personName} signed up`,
        body: `${personName} created an account. Send them the invite to ${projectName}?`,
        titleKey: "projectCrew.notifications.joined.title",
        bodyKey: "projectCrew.notifications.joined.body",
        i18nParams: { name: personName, project: projectName },
        projectId: projectRef.id,
        metadata: { projectId: projectRef.id, personId: personDoc.id }
      });
    }
  });
