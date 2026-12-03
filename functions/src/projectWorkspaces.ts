import { onDocumentWritten } from "firebase-functions/v2/firestore";
import * as admin from "firebase-admin";
import {
  addNotification,
  addUserToWorkspaceScreenplays,
  getUserDisplayName,
  grantWorkspaceMembershipInTx,
  removeUserFromWorkspaceScreenplays
} from "./workspaceJoinRequests";
import { ProjectAccess, projectWorkspaceTargets, planWorkspaceSync } from "./projectCrewModel";

// Collaboration workspaces linked to a film project (workspaces.projectId → Projects/{id}).
// projectAccess.mode:
//   crew        — everyone on the project's crew (crewMemberIds) is a member
//   departments — only crew holding a linked position in the chosen departments ("Cast" = cast)
//   manual      — no sync; members come from the normal invite flow
// The sync adds/removes members with the same steps as addStudentToWorkspace /
// removeWorkspaceMember, and records who it added in projectSyncedIds so people added by
// hand are never removed by it. Runs when a workspace's link/access changes and whenever
// the project's crew changes (syncProjectCrew → syncProjectWorkspaces).

const REGION = "us-central1";
const db = () => admin.firestore();

function str(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function accessOf(workspace: admin.firestore.DocumentData): ProjectAccess | null {
  const raw = workspace.projectAccess;
  if (!raw || typeof raw !== "object") return null;
  const mode = raw.mode === "crew" || raw.mode === "departments" || raw.mode === "manual" ? raw.mode : null;
  if (!mode) return null;
  const departments = Array.isArray(raw.departments)
    ? raw.departments.filter((d: unknown) => typeof d === "string").slice(0, 50) : [];
  return { mode, departments };
}

async function syncWorkspace(workspaceRef: admin.firestore.DocumentReference): Promise<void> {
  const snap = await workspaceRef.get();
  if (!snap.exists) return;
  const workspace = snap.data() || {};
  const projectId = str(workspace.projectId);
  const access = accessOf(workspace);
  if (!projectId || !access || workspace.status === "deleted") return;

  const projectRef = db().collection("Projects").doc(projectId);
  const [projectSnap, positionsSnap] = await Promise.all([projectRef.get(), projectRef.collection("positions").get()]);
  if (!projectSnap.exists) return;
  const project = projectSnap.data() || {};
  const positions = positionsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

  const target = projectWorkspaceTargets(access, project, positions);
  const plan = planWorkspaceSync({
    target,
    memberIds: Array.isArray(workspace.memberIds) ? workspace.memberIds : [],
    syncedIds: Array.isArray(workspace.projectSyncedIds) ? workspace.projectSyncedIds : [],
    ownerId: str(workspace.ownerId),
    manual: access.mode === "manual"
  });

  const workspaceName = str(workspace.name) || "a workspace";
  const ownerName = plan.add.length ? await getUserDisplayName(db(), str(workspace.ownerId), "The producer") : "";

  for (const uid of plan.add) {
    let email = "";
    try {
      email = (await admin.auth().getUser(uid)).email || "";
    } catch {
      continue; // account gone; skip
    }
    const already = await db().runTransaction(async (tx) => {
      const fresh = await tx.get(workspaceRef);
      if (!fresh.exists) return true;
      return grantWorkspaceMembershipInTx(tx, db(), {
        workspaceRef, workspace: fresh.data() || {}, uid, email, role: "member"
      });
    });
    if (!already) {
      await addUserToWorkspaceScreenplays(db(), workspaceRef.id, uid);
      await addNotification(db(), {
        userId: uid,
        type: "collaborator_added",
        title: "Added to a workspace",
        body: `${ownerName} added you to ${workspaceName}.`,
        titleKey: "collaboration.notifications.addedToWorkspace.title",
        bodyKey: "collaboration.notifications.addedToWorkspace.body",
        i18nParams: { inviter: ownerName, workspace: workspaceName, role: "member" },
        link: `/collaboration/${workspaceRef.id}`,
        relatedId: workspaceRef.id,
        senderId: str(workspace.ownerId),
        senderName: ownerName,
        metadata: { workspaceId: workspaceRef.id, projectId }
      });
    }
  }

  for (const uid of plan.remove) {
    await db().runTransaction(async (tx) => {
      const fresh = await tx.get(workspaceRef);
      if (!fresh.exists) return;
      const data = fresh.data() || {};
      const members = Array.isArray(data.members) ? data.members : [];
      tx.update(workspaceRef, {
        members: members.filter((m: { userId?: string }) => m?.userId !== uid),
        memberIds: admin.firestore.FieldValue.arrayRemove(uid),
        supervisorIds: admin.firestore.FieldValue.arrayRemove(uid),
        viewerIds: admin.firestore.FieldValue.arrayRemove(uid),
        selfElectedSupervisors: admin.firestore.FieldValue.arrayRemove(uid),
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      });
      tx.delete(db().collection("workspaceMemberships").doc(`${workspaceRef.id}_${uid}`));
    });
    await removeUserFromWorkspaceScreenplays(db(), workspaceRef.id, uid);
  }

  const current = Array.isArray(workspace.projectSyncedIds) ? workspace.projectSyncedIds : [];
  if (JSON.stringify([...current].sort()) !== JSON.stringify(plan.synced)) {
    await workspaceRef.update({ projectSyncedIds: plan.synced });
  }
}

// Called by syncProjectCrew when a project's crew or positions change.
export async function syncProjectWorkspaces(projectId: string): Promise<void> {
  const linked = await db().collection("workspaces").where("projectId", "==", projectId).get();
  for (const doc of linked.docs) {
    try {
      await syncWorkspace(doc.ref);
    } catch (error) {
      console.error("[syncProjectWorkspaces]", projectId, doc.id, error);
    }
  }
}

// Sync a workspace when it is linked to a project or its access setting changes.
export const onWorkspaceProjectAccessWritten = onDocumentWritten({
  document: "workspaces/{workspaceId}",
  region: REGION
}, async (event) => {
  const after = event.data?.after;
  if (!after?.exists) return;
  const before = event.data?.before?.data() || {};
  const data = after.data() || {};
  if (!str(data.projectId)) return;
  const changed = !event.data?.before?.exists ||
    str(before.projectId) !== str(data.projectId) ||
    JSON.stringify(before.projectAccess || null) !== JSON.stringify(data.projectAccess || null) ||
    before.status !== data.status;
  if (!changed) return;
  await syncWorkspace(after.ref);
});
