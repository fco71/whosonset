import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  Unsubscribe
} from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app, auth, db } from '../firebase';

// Client side of the project crew/cast model (see functions/src/projectCrew.ts).
// The owner writes people and positions directly (rules-validated); everything that
// changes who has access (invite, accept, decline, withdraw, unlink) goes through
// callables so it can't be forged from the client.

export type LinkState = 'unlinked' | 'invited' | 'linked' | 'declined';
export type PositionKind = 'crew' | 'cast';
export type DisplayState = LinkState | 'open';

export interface ProjectPerson {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  notes?: string;
  linkState: LinkState;
  linkedUid?: string;
  invitedUid?: string;
  invitedEmail?: string;
  matchedUid?: string;
  candidateUid?: string | null;
  invitedAt?: { toDate(): Date } | null;
  lastInviteEmailAt?: { toDate(): Date } | null;
  editorOnAccept?: boolean; // owner pre-marked: becomes editor when they accept (server-written)
  createdBy?: string;
  confirmed?: boolean; // producer confirmed them (booked) even if they never join the site
}

export interface ProjectPosition {
  id: string;
  kind: PositionKind;
  department?: string;
  title: string;
  order?: number;
  notes?: string;
  assigneeId?: string | null;
  assigneeName?: string | null;
  assigneeState?: LinkState | null;
  assigneeUid?: string | null;
  assigneeConfirmed?: boolean;
}

export interface ProjectCredit {
  uid: string; // empty when pending
  pending?: boolean;
  kind: PositionKind;
  department: string;
  title: string;
  order: number;
  // Confirmed by the producer, no site account: credited by name only.
  name?: string;
  confirmed?: boolean;
}

export interface ProjectInvite {
  id: string;
  projectId: string;
  personId: string;
  uid: string;
  ownerId: string;
  projectName: string;
  personName: string;
  roles?: string[];
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
}

export interface ProjectCandidate {
  id: string;
  positionId: string;
  personId: string;
  note?: string;
  order?: number;
}

export interface PersonInput {
  name: string;
  email?: string;
  phone?: string;
  notes?: string;
  candidateUid?: string | null; // a site account this placeholder is (not invited yet)
}

export interface PositionInput {
  kind: PositionKind;
  department?: string;
  title: string;
  order?: number;
  notes?: string;
  assigneeId?: string | null;
}

const functions = getFunctions(app, 'us-central1');
export interface InviteOptions {
  uid?: string;
  app: boolean;
  email: boolean;
  message?: string;
  // Email typed in the invite dialog by someone who can't edit this person's record
  // (a department head on a producer's placeholder): the server saves it.
  address?: string;
}
export interface InviteResult {
  status: string;
  email?: 'sent' | 'skipped' | 'throttled' | 'failed';
}

const inviteCallable = httpsCallable<{ projectId: string; personId: string } & InviteOptions, InviteResult>(
  functions, 'inviteProjectPerson'
);
const respondCallable = httpsCallable<{ projectId: string; personId: string; accept: boolean }, { status: string }>(
  functions, 'respondToProjectInvite'
);
const cancelCallable = httpsCallable<{ projectId: string; personId: string }, { status: string }>(
  functions, 'cancelProjectInvite'
);
const unlinkCallable = httpsCallable<{ projectId: string; personId: string }, { status: string }>(
  functions, 'unlinkProjectPerson'
);

const setEditorCallable = httpsCallable<{ projectId: string; uid?: string; personId?: string; editor: boolean }, { status: string }>(
  functions, 'setProjectEditor'
);

// --- Department heads ---
export const CAST_DEPARTMENT_KEY = '__cast';
// Same key the server and rules use: crew department lowercased, or '__cast' for cast.
export function departmentKeyOf(position: { kind?: string; department?: string }): string {
  return position.kind === 'cast' ? CAST_DEPARTMENT_KEY : (position.department || '').trim().toLowerCase();
}

const setDepartmentHeadCallable = httpsCallable<{ projectId: string; uid: string; departments: string[] }, { departments: string[] }>(
  functions, 'setDepartmentHead'
);
export async function setDepartmentHead(projectId: string, uid: string, departments: string[]): Promise<string[]> {
  return (await setDepartmentHeadCallable({ projectId, uid, departments })).data.departments;
}

// --- Contact sheet ---
export interface ContactRow {
  kind: 'crew' | 'cast';
  department: string;
  title: string;
  name: string;
  email: string;
  phone: string;
  status: 'on_crew' | 'confirmed' | 'invited' | 'not_invited' | 'open';
  order: number;
}
const contactSheetCallable = httpsCallable<{ projectId: string }, { projectName: string; rows: ContactRow[] }>(
  functions, 'getProjectContactSheet'
);
export async function getContactSheet(projectId: string): Promise<{ projectName: string; rows: ContactRow[] }> {
  return (await contactSheetCallable({ projectId })).data;
}

// --- Hire from a job post linked to a project role ---
const hireCallable = httpsCallable<{ applicationId: string }, { status: string; projectId: string; personId: string }>(
  functions, 'hireApplicant'
);
export async function hireApplicant(applicationId: string): Promise<{ status: string; projectId: string }> {
  return (await hireCallable({ applicationId })).data;
}

export async function setProjectEditor(projectId: string, uid: string, editor: boolean): Promise<void> {
  await setEditorCallable({ projectId, uid, editor });
}

// For someone who hasn't accepted yet: they become an editor when they accept.
export async function setEditorOnAccept(projectId: string, personId: string, editor: boolean): Promise<void> {
  await setEditorCallable({ projectId, personId, editor });
}

const candidatesCol = (projectId: string) => collection(db, 'Projects', projectId, 'candidates');
const peopleCol = (projectId: string) => collection(db, 'Projects', projectId, 'people');
const positionsCol = (projectId: string) => collection(db, 'Projects', projectId, 'positions');

function clean(value: string | undefined | null): string {
  return (value || '').trim();
}

// Build a rules-compatible person payload (emailLower must mirror email exactly).
export function personPayload(input: PersonInput): Record<string, string | null> {
  const email = clean(input.email);
  const payload: Record<string, string | null> = {
    name: clean(input.name),
    email,
    emailLower: email.toLowerCase(),
    phone: clean(input.phone),
    notes: clean(input.notes)
  };
  if (input.candidateUid !== undefined) payload.candidateUid = input.candidateUid || null;
  return payload;
}

export function displayStateOf(position: ProjectPosition): DisplayState {
  if (!position.assigneeId) return 'open';
  return position.assigneeState || 'unlinked';
}

export function subscribePeople(
  projectId: string,
  onData: (people: ProjectPerson[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  return onSnapshot(peopleCol(projectId), snapshot => {
    onData(snapshot.docs.map(d => ({ id: d.id, ...(d.data() as Omit<ProjectPerson, 'id'>) }))
      .sort((a, b) => a.name.localeCompare(b.name)));
  }, onError);
}

export function subscribePositions(
  projectId: string,
  onData: (positions: ProjectPosition[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  return onSnapshot(positionsCol(projectId), snapshot => {
    onData(snapshot.docs.map(d => ({ id: d.id, ...(d.data() as Omit<ProjectPosition, 'id'>) }))
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.title.localeCompare(b.title)));
  }, onError);
}

export function subscribeMyInvites(
  uid: string,
  onData: (invites: ProjectInvite[]) => void,
  onError: (error: Error) => void,
  projectId?: string
): Unsubscribe {
  const filters = [where('uid', '==', uid), where('status', '==', 'pending')];
  if (projectId) filters.push(where('projectId', '==', projectId));
  return onSnapshot(query(collection(db, 'projectInvites'), ...filters), snapshot => {
    onData(snapshot.docs.map(d => ({ id: d.id, ...(d.data() as Omit<ProjectInvite, 'id'>) })));
  }, onError);
}

export async function addPerson(projectId: string, ownerUid: string, input: PersonInput): Promise<string> {
  const ref = await addDoc(peopleCol(projectId), {
    ...personPayload(input),
    linkState: 'unlinked',
    createdBy: ownerUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  return ref.id;
}

// Producer marks someone confirmed (booked) whether or not they ever use the site.
export async function setPersonConfirmed(projectId: string, personId: string, confirmed: boolean): Promise<void> {
  await updateDoc(doc(peopleCol(projectId), personId), { confirmed, updatedAt: serverTimestamp() });
}

export async function updatePerson(projectId: string, personId: string, input: PersonInput): Promise<void> {
  await updateDoc(doc(peopleCol(projectId), personId), {
    ...personPayload(input),
    updatedAt: serverTimestamp()
  });
}

export async function deletePerson(projectId: string, personId: string): Promise<void> {
  await deleteDoc(doc(peopleCol(projectId), personId));
}

export async function addPosition(projectId: string, ownerUid: string, input: PositionInput): Promise<string> {
  const ref = await addDoc(positionsCol(projectId), {
    kind: input.kind,
    department: clean(input.department),
    title: clean(input.title),
    order: input.order ?? Date.now(),
    notes: clean(input.notes),
    assigneeId: input.assigneeId || null,
    createdBy: ownerUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  return ref.id;
}

export async function updatePosition(
  projectId: string,
  positionId: string,
  input: Partial<PositionInput>
): Promise<void> {
  const update: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (input.kind) update.kind = input.kind;
  if (input.department !== undefined) update.department = clean(input.department);
  if (input.title !== undefined) update.title = clean(input.title);
  if (input.order !== undefined) update.order = input.order;
  if (input.notes !== undefined) update.notes = clean(input.notes);
  if (input.assigneeId !== undefined) update.assigneeId = input.assigneeId || null;
  await updateDoc(doc(positionsCol(projectId), positionId), update);
}

export async function deletePosition(projectId: string, positionId: string): Promise<void> {
  await deleteDoc(doc(positionsCol(projectId), positionId));
}

export async function invitePerson(projectId: string, personId: string, options: InviteOptions): Promise<InviteResult> {
  return (await inviteCallable({ projectId, personId, ...options })).data;
}

export async function respondToInvite(projectId: string, personId: string, accept: boolean): Promise<string> {
  // Accepting needs a verified email in the ID token; right after verifying, the cached
  // token still says unverified, so refresh it first.
  if (accept && auth.currentUser) await auth.currentUser.getIdToken(true);
  return (await respondCallable({ projectId, personId, accept })).data.status;
}

export async function cancelInvite(projectId: string, personId: string): Promise<void> {
  await cancelCallable({ projectId, personId });
}

export async function unlinkPerson(projectId: string, personId: string): Promise<void> {
  await unlinkCallable({ projectId, personId });
}

// Firebase callable errors carry a server-written message; surface it, else a fallback.
export function errorMessage(error: unknown, fallback: string): string {
  const message = (error as { message?: unknown })?.message;
  return typeof message === 'string' && message && !message.startsWith('internal') ? message : fallback;
}

// --- Shortlist ("boneyard"): options for a position before deciding --------------------

export function subscribeCandidates(
  projectId: string,
  onData: (candidates: ProjectCandidate[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  return onSnapshot(candidatesCol(projectId), snapshot => {
    onData(snapshot.docs.map(d => ({ id: d.id, ...(d.data() as Omit<ProjectCandidate, 'id'>) }))
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0)));
  }, onError);
}

export async function addCandidate(projectId: string, ownerUid: string, positionId: string, personId: string, note = ''): Promise<string> {
  const ref = await addDoc(candidatesCol(projectId), {
    positionId, personId, note: clean(note), order: Date.now(),
    createdBy: ownerUid, createdAt: serverTimestamp(), updatedAt: serverTimestamp()
  });
  return ref.id;
}

export async function updateCandidateNote(projectId: string, candidateId: string, note: string): Promise<void> {
  await updateDoc(doc(candidatesCol(projectId), candidateId), { note: clean(note), updatedAt: serverTimestamp() });
}

export async function removeCandidate(projectId: string, candidateId: string): Promise<void> {
  await deleteDoc(doc(candidatesCol(projectId), candidateId));
}

