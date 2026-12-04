// Pure helpers for the project crew/cast model (no Firebase imports, so they can be unit
// tested from the root vitest run). See projectCrew.ts for the data model.

export type LinkState = "unlinked" | "invited" | "linked" | "declined";
export type PositionKind = "crew" | "cast";

export interface PersonLike {
  id: string;
  name?: unknown;
  linkState?: unknown;
  linkedUid?: unknown;
  invitedUid?: unknown;
  confirmed?: unknown; // producer confirmed them (booked) even without a site account
}

export interface PositionLike {
  id: string;
  kind?: unknown;
  department?: unknown;
  title?: unknown;
  order?: unknown;
  assigneeId?: unknown;
  assigneeState?: unknown;
  assigneeUid?: unknown;
  assigneeName?: unknown;
  assigneeConfirmed?: unknown;
}

export interface Credit {
  uid: string;
  kind: PositionKind;
  department: string;
  title: string;
  order: number;
  pending?: boolean;
  // Confirmed by the producer but not on the site: credited by name, no profile link.
  name?: string;
  confirmed?: boolean;
}

export interface AssigneeFields {
  assigneeName: string | null;
  assigneeState: LinkState | null;
  assigneeUid: string | null;
  assigneeConfirmed: boolean;
}

const LINK_STATES: LinkState[] = ["unlinked", "invited", "linked", "declined"];

function str(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function normalizeEmail(value: unknown): string {
  return str(value).toLowerCase();
}

export function asLinkState(value: unknown): LinkState {
  return LINK_STATES.includes(value as LinkState) ? (value as LinkState) : "unlinked";
}

// The denormalized assignee fields a position carries so crew members (who cannot read
// people docs) can render the crew sheet. Only linked people expose their uid.
export function assigneeFieldsFor(person: PersonLike | null): AssigneeFields {
  if (!person) return { assigneeName: null, assigneeState: null, assigneeUid: null, assigneeConfirmed: false };
  const state = asLinkState(person.linkState);
  const linkedUid = str(person.linkedUid);
  return {
    assigneeName: str(person.name) || null,
    assigneeState: state,
    assigneeUid: state === "linked" && linkedUid ? linkedUid : null,
    assigneeConfirmed: person.confirmed === true
  };
}

export function assigneeFieldsEqual(position: PositionLike, fields: AssigneeFields): boolean {
  return (position.assigneeState ?? null) === fields.assigneeState &&
    (position.assigneeUid ?? null) === fields.assigneeUid &&
    (position.assigneeName ?? null) === fields.assigneeName &&
    (position.assigneeConfirmed === true) === fields.assigneeConfirmed;
}

// crewMemberIds = everyone linked through the new model, plus still-active legacy
// `crewMembers[]` entries (kept until the legacy array is retired after migration).
export function computeCrewMemberIds(
  people: PersonLike[],
  legacyCrew: unknown
): string[] {
  const ids = new Set<string>();
  people.forEach((person) => {
    const uid = str(person.linkedUid);
    if (asLinkState(person.linkState) === "linked" && uid) ids.add(uid);
  });
  if (Array.isArray(legacyCrew)) {
    legacyCrew.forEach((member) => {
      if (member && typeof member === "object") {
        const m = member as Record<string, unknown>;
        const uid = str(m.userId);
        if (uid && m.status === "active") ids.add(uid);
      }
    });
  }
  return Array.from(ids).sort();
}

// Public credits: linked (accepted) people with their uid; people the producer marked
// Confirmed (booked, no site account) by name only; everyone else assigned as "pending"
// WITHOUT any name or uid. Other placeholder names never go public.
export function computeCredits(positions: PositionLike[]): Credit[] {
  return positions
    // Declined people are not "pending": their position drops off the public list.
    .filter((position) => (str(position.assigneeId) && position.assigneeState !== "declined") || position.assigneeState === "linked")
    .map((position) => {
      const linked = position.assigneeState === "linked" && !!str(position.assigneeUid);
      const credit: Credit = {
        uid: linked ? str(position.assigneeUid) : "",
        kind: (position.kind === "cast" ? "cast" : "crew") as PositionKind,
        department: str(position.department),
        title: str(position.title),
        order: typeof position.order === "number" && Number.isFinite(position.order) ? position.order : 0
      };
      const confirmedName = !linked && position.assigneeConfirmed === true ? str(position.assigneeName) : "";
      if (confirmedName) {
        credit.name = confirmedName;
        credit.confirmed = true;
      } else if (!linked) {
        credit.pending = true;
      }
      return credit;
    })
    .sort((a, b) => (a.kind === b.kind ? a.order - b.order : a.kind === "crew" ? -1 : 1));
}

// Invite email. Placeholders are filled (and HTML-escaped) by Handlebars in EmailService.
export function buildInviteEmailTemplate(hasAccount: boolean): { subject: string; html: string; text: string } {
  const action = hasAccount
    ? { href: "{{projectUrl}}", label: "Open the invite", line: "Open the invite and sign in to My Film Jobs to join the crew." }
    : {
      href: "{{registerUrl}}",
      label: "Join the crew of {{project}}",
      line: "Create your free My Film Jobs account with this email address ({{email}}). As soon as your email is verified, you'll join the crew."
    };
  return {
    // Subjects are plain text: raw values (names are whitespace-collapsed before sending).
    subject: "{{{owner}}} invited you to the crew of {{{project}}}",
    html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#1f2937">
  <h2 style="font-weight:600">You're invited to join a crew</h2>
  <p><strong>{{owner}}</strong> invited you to work on <strong>{{project}}</strong>{{#if hasRoles}} as {{roles}}{{/if}}.</p>
  {{#if hasMessage}}<blockquote style="margin:16px 0;padding:8px 12px;border-left:3px solid #d1d5db;color:#4b5563">{{message}}</blockquote>{{/if}}
  <p>${action.line}</p>
  <p><a href="${action.href}" style="display:inline-block;padding:10px 18px;background:#2563eb;color:#fff;text-decoration:none;border-radius:6px">${action.label}</a></p>
  <p style="font-size:12px;color:#6b7280">You got this email because {{owner}} added you to a project on My Film Jobs. If you weren't expecting it, you can ignore it.</p>
</div>`,
    text: `{{{owner}}} invited you to work on {{{project}}}{{#if hasRoles}} as {{{roles}}}{{/if}}.
{{#if hasMessage}}
"{{{message}}}"
{{/if}}
${action.line.replace(/<[^>]+>/g, "")}
${action.href}

You got this email because {{{owner}}} added you to a project on My Film Jobs. If you weren't expecting it, you can ignore it.`
  };
}

export function sameStringSet(a: unknown, b: string[]): boolean {
  if (!Array.isArray(a)) return b.length === 0;
  const left = Array.from(new Set(a.filter((v) => typeof v === "string"))).sort();
  return left.length === b.length && left.every((value, i) => value === b[i]);
}

export function sameCredits(a: unknown, b: Credit[]): boolean {
  return JSON.stringify(Array.isArray(a) ? a : []) === JSON.stringify(b);
}

export function inviteDocId(projectId: string, personId: string): string {
  return `${projectId}__${personId}`;
}

// --- Project-linked collaboration workspaces ---------------------------------------------

export const CAST_DEPARTMENT = "__cast";

export interface ProjectAccess {
  mode: "crew" | "departments" | "manual";
  departments: string[]; // crew department names as stored on positions; CAST_DEPARTMENT = cast
}

// Who should be in a project workspace under its access setting.
export function projectWorkspaceTargets(
  access: ProjectAccess,
  project: { owner_uid?: unknown; crewMemberIds?: unknown },
  positions: PositionLike[]
): string[] {
  const out = new Set<string>();
  if (access.mode === "crew") {
    if (Array.isArray(project.crewMemberIds)) {
      project.crewMemberIds.forEach((id) => { if (typeof id === "string" && id) out.add(id); });
    }
    const owner = str(project.owner_uid);
    if (owner) out.add(owner);
  } else if (access.mode === "departments") {
    const wanted = new Set(access.departments.map((d) => str(d).toLowerCase()).filter(Boolean));
    positions.forEach((p) => {
      const uid = str(p.assigneeUid);
      if (p.assigneeState !== "linked" || !uid) return;
      const key = p.kind === "cast" ? CAST_DEPARTMENT : str(p.department).toLowerCase();
      if (wanted.has(key)) out.add(uid);
    });
  }
  return Array.from(out).sort();
}

// Diff the target against current members. Only people the sync itself added
// (syncedIds) are ever removed; the workspace owner is never touched.
export function planWorkspaceSync(input: {
  target: string[];
  memberIds: unknown[];
  syncedIds: unknown[];
  ownerId: string;
  manual: boolean;
}): { add: string[]; remove: string[]; synced: string[] } {
  if (input.manual) return { add: [], remove: [], synced: [] };
  const members = new Set(input.memberIds.filter((v): v is string => typeof v === "string"));
  const synced = new Set(input.syncedIds.filter((v): v is string => typeof v === "string"));
  const target = new Set(input.target.filter((uid) => uid !== input.ownerId));
  const add = [...target].filter((uid) => !members.has(uid)).sort();
  const remove = [...synced].filter((uid) => !target.has(uid) && uid !== input.ownerId && members.has(uid)).sort();
  const nextSynced = new Set([...synced].filter((uid) => target.has(uid)));
  add.forEach((uid) => nextSynced.add(uid));
  return { add, remove, synced: [...nextSynced].sort() };
}

// --- Department heads (Projects.departmentHeads: { uid: departmentKey[] }) ---
// A department key is the crew department lowercased, or CAST_DEPARTMENT for cast.
// firestore.rules compares the same way (department.lower()).
export function positionDepartmentKey(position: { kind?: unknown; department?: unknown }): string {
  return position.kind === "cast" ? CAST_DEPARTMENT : str(position.department).toLowerCase();
}

export function headDepartmentsOf(project: { departmentHeads?: unknown }, uid: string): string[] {
  const heads = project.departmentHeads;
  if (!uid || !heads || typeof heads !== "object") return [];
  const list = (heads as Record<string, unknown>)[uid];
  return Array.isArray(list) ? list.filter((d): d is string => typeof d === "string" && d.length > 0) : [];
}

// Clean a department list from a client: unique keys, cast marker kept, at most 20.
export function normalizeDepartmentKeys(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const out = new Set<string>();
  for (const value of input) {
    if (typeof value !== "string") continue;
    const key = value === CAST_DEPARTMENT ? CAST_DEPARTMENT : value.trim().toLowerCase().slice(0, 80);
    if (key) out.add(key);
    if (out.size >= 20) break;
  }
  return Array.from(out).sort();
}

// A department head may act on a person only if that person holds a position in one of
// the head's departments.
export function headCoversPerson(headDepartments: string[], personId: string, positions: PositionLike[]): boolean {
  if (headDepartments.length === 0 || !personId) return false;
  return positions.some((p) => p.assigneeId === personId && headDepartments.includes(positionDepartmentKey(p)));
}

// Department heads must be on the crew; drop anyone who left (and empty entries).
export function prunedDepartmentHeads(heads: unknown, crewMemberIds: string[], ownerUid: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  if (!heads || typeof heads !== "object") return out;
  for (const [uid, list] of Object.entries(heads as Record<string, unknown>)) {
    if (uid === ownerUid || !crewMemberIds.includes(uid)) continue;
    const depts = normalizeDepartmentKeys(list);
    if (depts.length) out[uid] = depts;
  }
  return out;
}

// --- Contact sheet ---
export interface ContactRow {
  kind: "crew" | "cast";
  department: string;
  title: string;
  name: string;
  email: string;
  phone: string;
  status: "on_crew" | "confirmed" | "invited" | "not_invited" | "open";
  order: number;
}

export function contactStatusOf(position: PositionLike): ContactRow["status"] {
  if (!position.assigneeId) return "open";
  const state = str(position.assigneeState);
  if (state === "linked") return "on_crew";
  if (position.assigneeConfirmed === true && state !== "declined") return "confirmed";
  if (state === "invited") return "invited";
  return "not_invited";
}

// Crew first (department order), then cast, each by the sheet's own order.
export function sortContactRows(rows: ContactRow[]): ContactRow[] {
  return [...rows].sort((a, b) =>
    (a.kind === b.kind ? 0 : a.kind === "crew" ? -1 : 1) ||
    a.order - b.order ||
    a.title.localeCompare(b.title));
}
