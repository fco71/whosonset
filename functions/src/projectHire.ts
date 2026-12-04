import { onCall, HttpsError } from "firebase-functions/v2/https";
import * as admin from "firebase-admin";
import { defineSecret } from "firebase-functions/params";
import { canManageProject, sendProjectInvite } from "./projectCrew";
import { headDepartmentsOf, positionDepartmentKey } from "./projectCrewModel";

// "Hire" on a job post that is linked to a project role (jobPostings.projectId + positionId):
// the applicant is assigned to that role and gets the usual crew invite (they still accept,
// like everyone else), the application is marked hired and the post is closed.
// Allowed for the person who posted the job when they also manage the project (owner,
// editor, or head of the role's department).

const REGION = "us-central1";
const smtpUser = defineSecret("SMTP_USER");
const smtpPass = defineSecret("SMTP_PASS");
const emailFrom = defineSecret("EMAIL_FROM");

const db = () => admin.firestore();
const now = () => admin.firestore.FieldValue.serverTimestamp();

function str(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export const hireApplicant = onCall({ region: REGION, secrets: [smtpUser, smtpPass, emailFrom] }, async (request) => {
  const callerId = request.auth?.uid;
  if (!callerId) throw new HttpsError("unauthenticated", "Sign in to hire.");
  const applicationId = str(request.data?.applicationId);
  if (!applicationId || applicationId.includes("/")) {
    throw new HttpsError("invalid-argument", "An application is required.");
  }

  const applicationRef = db().collection("jobApplications").doc(applicationId);
  const applicationSnap = await applicationRef.get();
  if (!applicationSnap.exists) throw new HttpsError("not-found", "That application no longer exists.");
  const application = applicationSnap.data() || {};
  const applicantId = str(application.applicantId);
  const jobId = str(application.jobId);
  if (!applicantId || !jobId) throw new HttpsError("failed-precondition", "This application is incomplete.");
  if (application.status === "withdrawn") {
    throw new HttpsError("failed-precondition", "The applicant withdrew this application.");
  }

  const jobRef = db().collection("jobPostings").doc(jobId);
  const job = (await jobRef.get()).data();
  if (!job) throw new HttpsError("not-found", "That job post no longer exists.");
  if (str(job.postedById) !== callerId && str(job.createdBy) !== callerId) {
    throw new HttpsError("permission-denied", "Only the person who posted this job can hire for it.");
  }
  const projectId = str(job.projectId);
  const positionId = str(job.positionId);
  if (!projectId || !positionId || projectId.includes("/") || positionId.includes("/")) {
    throw new HttpsError("failed-precondition", "Link this job post to a project role first.");
  }

  const projectRef = db().collection("Projects").doc(projectId);
  const projectSnap = await projectRef.get();
  if (!projectSnap.exists) throw new HttpsError("not-found", "The linked project no longer exists.");
  const project = { ref: projectRef, data: projectSnap.data() || {} };
  const positionRef = projectRef.collection("positions").doc(positionId);
  const positionSnap = await positionRef.get();
  if (!positionSnap.exists) throw new HttpsError("not-found", "The linked role was removed from the project.");
  const position = positionSnap.data() || {};
  const isManager = canManageProject(project.data, callerId);
  const isHead = headDepartmentsOf(project.data, callerId).includes(positionDepartmentKey(position));
  if (!isManager && !isHead) {
    throw new HttpsError("permission-denied", "You need to manage this project (or this department) to hire for it.");
  }

  // Find the applicant on the project, or add them as a person.
  const peopleRef = projectRef.collection("people");
  let personId = "";
  for (const field of ["linkedUid", "invitedUid", "candidateUid", "matchedUid"]) {
    const found = await peopleRef.where(field, "==", applicantId).limit(1).get();
    if (!found.empty) { personId = found.docs[0].id; break; }
  }
  const currentAssignee = str(position.assigneeId);
  if (currentAssignee && currentAssignee !== personId) {
    throw new HttpsError("failed-precondition", "This role is already filled. Free it on the crew list first.");
  }
  if (!personId) {
    const [profile, account] = await Promise.all([
      db().collection("crewProfiles").doc(applicantId).get(),
      admin.auth().getUser(applicantId).catch(() => null)
    ]);
    const p = profile.data() || {};
    const name = str(p.name) || str(p.displayName) || str(account?.displayName) || "New hire";
    const created = await peopleRef.add({
      name: name.slice(0, 120),
      candidateUid: applicantId,
      linkState: "unlinked",
      createdBy: callerId,
      createdAt: now(),
      updatedAt: now()
    });
    personId = created.id;
  }
  if (!currentAssignee) {
    await positionRef.update({ assigneeId: personId, updatedAt: now() });
  }

  // The usual invite (in-app; the applicant already has an account). Already on the crew → nothing to send.
  const personData = (await peopleRef.doc(personId).get()).data() || {};
  let inviteStatus = "linked";
  if (personData.linkState !== "linked") {
    const sent = await sendProjectInvite({
      callerId, project, projectId, personId,
      wantApp: true, wantEmail: false, message: "", targetUid: applicantId
    });
    inviteStatus = sent.status;
  }

  // Mark hired and close the post.
  const batch = db().batch();
  batch.update(applicationRef, { status: "hired", lastUpdated: now(), hiredAt: now() });
  batch.update(jobRef, {
    status: "closed",
    closedAt: now(),
    hiredApplicantId: applicantId,
    hiredCount: admin.firestore.FieldValue.increment(1)
  });
  await batch.commit();

  return { status: inviteStatus, projectId, personId };
});
