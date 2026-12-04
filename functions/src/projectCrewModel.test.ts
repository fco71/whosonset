import { describe, expect, it } from 'vitest';
import {
  assigneeFieldsEqual,
  assigneeFieldsFor,
  computeCredits,
  computeCrewMemberIds,
  buildInviteEmailTemplate,
  planWorkspaceSync,
  projectWorkspaceTargets,
  CAST_DEPARTMENT,
  normalizeEmail,
  sameStringSet,
  positionDepartmentKey,
  headDepartmentsOf,
  normalizeDepartmentKeys,
  headCoversPerson,
  prunedDepartmentHeads,
  contactStatusOf,
  sortContactRows,
  ContactRow
} from './projectCrewModel';

describe('projectCrewModel', () => {
  it('normalizes emails for matching', () => {
    expect(normalizeEmail('  Ana.Perez@Example.COM ')).toBe('ana.perez@example.com');
    expect(normalizeEmail(undefined)).toBe('');
  });

  it('only exposes a uid for linked people', () => {
    expect(assigneeFieldsFor({ id: 'p', name: 'Ana', linkState: 'invited', invitedUid: 'u1' }))
      .toEqual({ assigneeName: 'Ana', assigneeState: 'invited', assigneeUid: null, assigneeConfirmed: false });
    expect(assigneeFieldsFor({ id: 'p', name: 'Ana', linkState: 'linked', linkedUid: 'u1' }))
      .toEqual({ assigneeName: 'Ana', assigneeState: 'linked', assigneeUid: 'u1', assigneeConfirmed: false });
    expect(assigneeFieldsFor(null)).toEqual({ assigneeName: null, assigneeState: null, assigneeUid: null, assigneeConfirmed: false });
  });

  it('detects when denormalized assignee fields are already current', () => {
    const fields = assigneeFieldsFor({ id: 'p', name: 'Ana', linkState: 'unlinked' });
    expect(assigneeFieldsEqual({ id: 'x', assigneeName: 'Ana', assigneeState: 'unlinked', assigneeUid: null }, fields)).toBe(true);
    expect(assigneeFieldsEqual({ id: 'x', assigneeName: 'Old', assigneeState: 'unlinked' }, fields)).toBe(false);
  });

  it('derives crewMemberIds from linked people plus active legacy entries only', () => {
    const ids = computeCrewMemberIds(
      [
        { id: 'a', linkState: 'linked', linkedUid: 'u1' },
        { id: 'b', linkState: 'invited', invitedUid: 'u2' },
        { id: 'c', linkState: 'unlinked' }
      ],
      [{ userId: 'u3', status: 'active' }, { userId: 'u4', status: 'inactive' }]
    );
    expect(ids).toEqual(['u1', 'u3']);
    expect(computeCrewMemberIds([], [])).toEqual([]);
  });

  it('lists unconfirmed people publicly only as pending, with no name or uid', () => {
    const credits = computeCredits([
      { id: '1', kind: 'cast', title: 'Rosa', order: 1, assigneeId: 'a', assigneeState: 'linked', assigneeUid: 'u1', assigneeName: 'Ana' },
      { id: '2', kind: 'crew', department: 'Camera', title: 'DP', order: 2, assigneeId: 'b', assigneeState: 'unlinked', assigneeUid: null, assigneeName: 'Secret Name' },
      { id: '3', kind: 'crew', department: 'Direction', title: 'Director', order: 0, assigneeId: 'c', assigneeState: 'linked', assigneeUid: 'u2' },
      { id: '4', kind: 'crew', title: '1st AD', assigneeId: 'd', assigneeState: 'invited' },
      { id: '5', kind: 'crew', title: 'Gaffer', assigneeId: null },
      { id: '6', kind: 'crew', title: 'Grip', assigneeId: 'e', assigneeState: 'declined' }
    ]);
    expect(credits).toEqual([
      { uid: 'u2', kind: 'crew', department: 'Direction', title: 'Director', order: 0 },
      { uid: '', kind: 'crew', department: '', title: '1st AD', order: 0, pending: true },
      { uid: '', kind: 'crew', department: 'Camera', title: 'DP', order: 2, pending: true },
      { uid: 'u1', kind: 'cast', department: '', title: 'Rosa', order: 1 }
    ]);
    expect(JSON.stringify(credits)).not.toContain('Secret Name');
  });

  it('builds an invite email whose join link depends on having an account', () => {
    const member = buildInviteEmailTemplate(true);
    const newcomer = buildInviteEmailTemplate(false);
    expect(member.html).toContain('{{projectUrl}}');
    expect(newcomer.html).toContain('{{registerUrl}}');
    expect(newcomer.html).toContain('{{email}}');
    expect(member.subject).toBe('{{{owner}}} invited you to the crew of {{{project}}}');
    // HTML uses escaped {{ }} for user values, never raw {{{ }}}.
    expect(member.html).not.toContain('{{{');
  });

  it('compares string sets regardless of order', () => {
    expect(sameStringSet(['b', 'a'], ['a', 'b'])).toBe(true);
    expect(sameStringSet(undefined, [])).toBe(true);
    expect(sameStringSet(['a'], ['a', 'b'])).toBe(false);
  });

  it('targets the whole crew, or only linked people in chosen departments', () => {
    const project = { owner_uid: 'owner', crewMemberIds: ['a', 'b', 'c'] };
    const positions = [
      { id: '1', kind: 'crew', department: 'Camera', assigneeState: 'linked', assigneeUid: 'a' },
      { id: '2', kind: 'crew', department: 'Sound', assigneeState: 'linked', assigneeUid: 'b' },
      { id: '3', kind: 'crew', department: 'Camera', assigneeState: 'invited', assigneeUid: null },
      { id: '4', kind: 'cast', department: '', title: 'Rosa', assigneeState: 'linked', assigneeUid: 'c' }
    ];
    expect(projectWorkspaceTargets({ mode: 'crew', departments: [] }, project, positions)).toEqual(['a', 'b', 'c', 'owner']);
    expect(projectWorkspaceTargets({ mode: 'departments', departments: ['camera'] }, project, positions)).toEqual(['a']);
    expect(projectWorkspaceTargets({ mode: 'departments', departments: ['Camera', CAST_DEPARTMENT] }, project, positions)).toEqual(['a', 'c']);
    expect(projectWorkspaceTargets({ mode: 'manual', departments: [] }, project, positions)).toEqual([]);
  });

  it('adds missing targets and removes only people the sync itself added', () => {
    const plan = planWorkspaceSync({
      target: ['a', 'b', 'owner'],
      memberIds: ['owner', 'a', 'manual1', 'old'],
      syncedIds: ['a', 'old'],
      ownerId: 'owner',
      manual: false
    });
    expect(plan).toEqual({ add: ['b'], remove: ['old'], synced: ['a', 'b'] });
    // A manually added member who later leaves the crew is never removed by the sync.
    expect(planWorkspaceSync({ target: [], memberIds: ['owner', 'manual1'], syncedIds: [], ownerId: 'owner', manual: false }).remove).toEqual([]);
    // Switching to manual stops syncing and keeps everyone.
    expect(planWorkspaceSync({ target: ['x'], memberIds: ['owner', 'a'], syncedIds: ['a'], ownerId: 'owner', manual: true }))
      .toEqual({ add: [], remove: [], synced: [] });
  });

  it('keys departments the way the rules do', () => {
    expect(positionDepartmentKey({ kind: 'crew', department: ' Cámara ' })).toBe('cámara');
    expect(positionDepartmentKey({ kind: 'cast', department: 'Lead' })).toBe(CAST_DEPARTMENT);
    expect(normalizeDepartmentKeys(['Camera', 'camera ', '__cast', '', 5])).toEqual(['__cast', 'camera']);
    expect(headDepartmentsOf({ departmentHeads: { u1: ['camera'] } }, 'u1')).toEqual(['camera']);
    expect(headDepartmentsOf({ departmentHeads: { u1: ['camera'] } }, 'u2')).toEqual([]);
  });

  it('lets a head act only on people in their departments', () => {
    const positions = [
      { id: 'a', kind: 'crew', department: 'Camera', assigneeId: 'p1' },
      { id: 'b', kind: 'crew', department: 'Sound', assigneeId: 'p2' },
      { id: 'c', kind: 'cast', title: 'Papolo', assigneeId: 'p3' }
    ];
    expect(headCoversPerson(['camera'], 'p1', positions)).toBe(true);
    expect(headCoversPerson(['camera'], 'p2', positions)).toBe(false);
    expect(headCoversPerson([CAST_DEPARTMENT], 'p3', positions)).toBe(true);
    expect(headCoversPerson([], 'p1', positions)).toBe(false);
  });

  it('drops department heads who left the crew', () => {
    expect(prunedDepartmentHeads({ u1: ['camera'], u2: ['sound'], owner: ['art'], u3: [] }, ['u1', 'u3', 'owner'], 'owner'))
      .toEqual({ u1: ['camera'] });
  });

  it('orders the contact sheet crew first, then cast', () => {
    const row = (kind: 'crew' | 'cast', order: number, title: string): ContactRow =>
      ({ kind, order, title, department: '', name: '', email: '', phone: '', status: 'open' });
    expect(sortContactRows([row('cast', 1, 'A'), row('crew', 200, 'B'), row('crew', 100, 'C')]).map(r => r.title))
      .toEqual(['C', 'B', 'A']);
    expect(contactStatusOf({ id: 'x', assigneeId: 'p', assigneeState: 'linked' })).toBe('on_crew');
    expect(contactStatusOf({ id: 'x' })).toBe('open');
  });

  it('credits producer-confirmed people by name without a profile link', () => {
    const credits = computeCredits([
      { id: 'a', kind: 'cast', title: 'Papolo', order: 1, assigneeId: 'p1', assigneeState: 'unlinked', assigneeName: 'Juan Pérez', assigneeConfirmed: true },
      { id: 'b', kind: 'cast', title: 'Andrés', order: 2, assigneeId: 'p2', assigneeState: 'unlinked', assigneeName: 'Hidden Name' },
      { id: 'c', kind: 'cast', title: 'Rosa', order: 3, assigneeId: 'p3', assigneeState: 'declined', assigneeName: 'Declined', assigneeConfirmed: true }
    ]);
    expect(credits).toEqual([
      { uid: '', kind: 'cast', department: '', title: 'Papolo', order: 1, name: 'Juan Pérez', confirmed: true },
      { uid: '', kind: 'cast', department: '', title: 'Andrés', order: 2, pending: true }
    ]);
    expect(assigneeFieldsFor({ id: 'p1', name: 'Juan', linkState: 'unlinked', confirmed: true }).assigneeConfirmed).toBe(true);
    expect(contactStatusOf({ id: 'a', assigneeId: 'p1', assigneeState: 'unlinked', assigneeConfirmed: true })).toBe('confirmed');
  });
});
