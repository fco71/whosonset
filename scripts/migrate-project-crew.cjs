/**
 * Copy legacy Projects.crewMembers[] into the people/positions crew model
 * (functions/src/projectCrew.ts). COPY-ONLY: never deletes or rewrites crewMembers.
 *
 *   node scripts/migrate-project-crew.cjs            # dry run (default): prints the plan
 *   node scripts/migrate-project-crew.cjs --apply    # writes people + positions + marker
 *
 * Deploy the new rules and functions BEFORE --apply. Each migrated project gets
 * `crewMembersMigratedAt`, after which the server derives crewMemberIds only from
 * linked people (so removing someone through the new UI really removes access).
 * Idempotent: deterministic doc ids (legacy_<uid>), existing docs are skipped.
 * Inactive legacy entries are reported and not copied.
 */

const admin = require('firebase-admin');

const APPLY = process.argv.includes('--apply');
const PROJECT_ID = process.env.GOOGLE_CLOUD_PROJECT || process.env.FIREBASE_PROJECT_ID || 'my-film-jobs';

admin.initializeApp({ credential: admin.credential.applicationDefault(), projectId: PROJECT_ID });
const db = admin.firestore();
const now = admin.firestore.FieldValue.serverTimestamp();

const str = value => (typeof value === 'string' ? value.trim() : '');

async function main() {
  console.log(`[migrate-project-crew] ${APPLY ? 'APPLY' : 'DRY RUN'} on ${PROJECT_ID}`);
  const projects = await db.collection('Projects').get();
  let projectCount = 0;
  let peopleCreated = 0;
  let positionsCreated = 0;

  for (const projectDoc of projects.docs) {
    const project = projectDoc.data() || {};
    const crew = Array.isArray(project.crewMembers) ? project.crewMembers : [];
    if (crew.length === 0) continue;
    if (project.crewMembersMigratedAt) {
      console.log(`- ${projectDoc.id}: already migrated, skipping`);
      continue;
    }
    projectCount++;
    console.log(`- ${projectDoc.id} (${str(project.projectName)}): ${crew.length} legacy entries`);

    const batch = db.batch();
    let order = 0;
    for (const member of crew) {
      const uid = str(member && member.userId);
      if (!uid || member.status !== 'active') {
        console.log(`    skip non-active/invalid entry: ${uid || '(no uid)'} status=${member && member.status}`);
        continue;
      }
      const personId = `legacy_${uid}`;
      const personRef = projectDoc.ref.collection('people').doc(personId);
      const positionRef = projectDoc.ref.collection('positions').doc(personId);
      const [personSnap, positionSnap] = await Promise.all([personRef.get(), positionRef.get()]);
      const name = str(member.displayName) || 'Crew member';
      const email = str(member.userEmail);
      const title = str(member.role) || 'Crew member';

      if (personSnap.exists) {
        console.log(`    person ${personId} exists, skipping`);
      } else {
        console.log(`    + person ${personId}: ${name} <${email || 'no email'}> linked to ${uid}`);
        batch.set(personRef, {
          name, email, emailLower: email.toLowerCase(), phone: '', notes: '',
          linkState: 'linked', linkedUid: uid, linkedAt: member.joinedAt || now,
          createdBy: str(project.owner_uid), createdAt: now, updatedAt: now,
          migratedFrom: 'crewMembers'
        });
        peopleCreated++;
      }
      if (positionSnap.exists) {
        console.log(`    position ${personId} exists, skipping`);
      } else {
        console.log(`    + position ${personId}: ${str(member.department) || '(no department)'} / ${title}`);
        batch.set(positionRef, {
          kind: 'crew', department: str(member.department), title, order: order++, notes: '',
          assigneeId: personId, assigneeName: name, assigneeState: 'linked', assigneeUid: uid,
          createdBy: str(project.owner_uid), createdAt: now, updatedAt: now,
          migratedFrom: 'crewMembers'
        });
        positionsCreated++;
      }
    }
    batch.update(projectDoc.ref, { crewMembersMigratedAt: now });
    if (APPLY) await batch.commit();
  }

  console.log(`[migrate-project-crew] projects=${projectCount} people=${peopleCreated} positions=${positionsCreated}` +
    (APPLY ? ' (written)' : ' (dry run, nothing written)'));
}

main().catch(error => {
  console.error('[migrate-project-crew] failed:', error);
  process.exit(1);
});
