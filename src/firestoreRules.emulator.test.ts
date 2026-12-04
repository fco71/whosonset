import { readFileSync } from 'fs';
import path from 'path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestEnvironment
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch
} from 'firebase/firestore';
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from 'vitest';

const PROJECT_ID = 'demo-whosonset';
let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readFileSync(path.join(process.cwd(), 'firestore.rules'), 'utf8')
    }
  });
});

afterEach(async () => {
  await testEnv.clearFirestore();
});

afterAll(async () => {
  await testEnv.cleanup();
});

describe('Firestore notification authority', () => {
  it('rejects top-level notification creation by an authenticated client', async () => {
    const db = testEnv.authenticatedContext('sender').firestore();
    await assertFails(setDoc(doc(db, 'notifications', 'spoofed'), {
      userId: 'victim',
      type: 'system',
      title: 'Spoofed',
      body: 'Spoofed',
      createdAt: Timestamp.now()
    }));
  });

  it('rejects legacy notification subcollection creation, including the caller own inbox', async () => {
    const db = testEnv.authenticatedContext('sender').firestore();
    await assertFails(setDoc(doc(db, 'users', 'victim', 'notifications', 'spoofed'), {
      userId: 'victim'
    }));
    await assertFails(setDoc(doc(db, 'users', 'sender', 'notifications', 'self'), {
      userId: 'sender'
    }));
    await assertFails(setDoc(doc(db, 'crewProfiles', 'sender', 'notifications', 'self'), {
      userId: 'sender'
    }));
  });

  it('allows recipients to read, mark, and delete server-created notifications', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'notifications', 'server-created'), {
        userId: 'recipient',
        type: 'system',
        title: 'Server notification',
        body: 'Server notification',
        isRead: false,
        read: false,
        createdAt: Timestamp.now()
      });
    });

    const recipientDb = testEnv.authenticatedContext('recipient').firestore();
    const otherDb = testEnv.authenticatedContext('other').firestore();
    const ref = doc(recipientDb, 'notifications', 'server-created');
    await assertSucceeds(getDoc(ref));
    await assertFails(getDoc(doc(otherDb, 'notifications', 'server-created')));
    await assertSucceeds(updateDoc(ref, { isRead: true, read: true }));
    await assertSucceeds(deleteDoc(ref));
  });
});

describe('follow notification source integrity', () => {
  it('allows only the request recipient to accept a legacy follow request', async () => {
    const senderDb = testEnv.authenticatedContext('sender').firestore();
    const recipientDb = testEnv.authenticatedContext('recipient').firestore();
    const senderRef = doc(senderDb, 'followRequests', 'request-1');
    const recipientRef = doc(recipientDb, 'followRequests', 'request-1');

    await assertSucceeds(setDoc(senderRef, {
      fromUserId: 'sender',
      toUserId: 'recipient',
      status: 'pending',
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now()
    }));
    await assertFails(updateDoc(senderRef, {
      status: 'accepted',
      updatedAt: Timestamp.now()
    }));
    await assertSucceeds(updateDoc(recipientRef, {
      status: 'accepted',
      updatedAt: Timestamp.now()
    }));
  });

  it('allows only the followed user to accept a v2 follow request', async () => {
    const senderDb = testEnv.authenticatedContext('sender').firestore();
    const recipientDb = testEnv.authenticatedContext('recipient').firestore();
    const senderRef = doc(senderDb, 'follows', 'follow-1');
    const recipientRef = doc(recipientDb, 'follows', 'follow-1');

    await assertSucceeds(setDoc(senderRef, {
      followerId: 'sender',
      followingId: 'recipient',
      status: 'pending',
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now()
    }));
    await assertFails(updateDoc(senderRef, {
      status: 'accepted',
      updatedAt: Timestamp.now()
    }));
    await assertSucceeds(updateDoc(recipientRef, {
      status: 'accepted',
      updatedAt: Timestamp.now()
    }));
  });
});

describe('screenplay notification source integrity', () => {
  it('allows mention recipient IDs but rejects a forged supervisor provenance flag', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'workspaces', 'workspace-1'), {
        ownerId: 'author',
        memberIds: ['author', 'student', 'mentioned', 'supervisor'],
        members: [
          { userId: 'author' },
          { userId: 'student' },
          { userId: 'mentioned' },
          { userId: 'supervisor' }
        ],
        supervisorIds: ['supervisor'],
        selfElectedSupervisors: [],
        viewerIds: []
      });
      await setDoc(doc(context.firestore(), 'screenplays', 'script-1'), {
        uploadedBy: 'author',
        teamMembers: ['student', 'mentioned', 'supervisor'],
        name: 'Test Script',
        workspaceId: 'workspace-1'
      });
    });

    const studentDb = testEnv.authenticatedContext('student').firestore();
    const baseAnnotation = {
      screenplayId: 'script-1',
      projectId: 'project-1',
      userId: 'student',
      userName: 'Student',
      userAvatar: '',
      annotation: '@mentioned please review',
      timestamp: Timestamp.now(),
      pageNumber: 1,
      position: { x: 0.1, y: 0.1, width: 0.2, height: 0.1 },
      replies: [],
      resolved: false,
      mentionedUserIds: ['mentioned'],
      priority: 'medium'
    };

    await assertSucceeds(setDoc(doc(studentDb, 'screenplayAnnotations', 'valid'), {
      ...baseAnnotation,
      supervisorAtAuthorTime: false
    }));
    await assertFails(setDoc(doc(studentDb, 'screenplayAnnotations', 'forged'), {
      ...baseAnnotation,
      supervisorAtAuthorTime: true
    }));

    const supervisorDb = testEnv.authenticatedContext('supervisor').firestore();
    await assertSucceeds(setDoc(doc(supervisorDb, 'screenplayAnnotations', 'supervisor-note'), {
      ...baseAnnotation,
      userId: 'supervisor',
      userName: 'Supervisor',
      supervisorAtAuthorTime: true
    }));
  });
});

describe('verified teacher authority', () => {
  it('rejects cosmetic teacher self-election and allows only an admin-verified teacher to toggle self', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const adminDb = context.firestore();
      await setDoc(doc(adminDb, 'crewProfiles', 'candidate'), {
        uid: 'candidate',
        isTeacher: true,
        profileType: 'teacher'
      });
      await setDoc(doc(adminDb, 'workspaces', 'workspace-teacher'), {
        ownerId: 'owner',
        memberIds: ['owner', 'candidate'],
        members: [{ userId: 'owner' }, { userId: 'candidate' }],
        supervisorIds: [],
        selfElectedSupervisors: [],
        viewerIds: [],
        updatedAt: Timestamp.now()
      });
    });

    const candidateDb = testEnv.authenticatedContext('candidate').firestore();
    const workspaceRef = doc(candidateDb, 'workspaces', 'workspace-teacher');
    const roleRef = doc(candidateDb, 'teacherRoles', 'candidate');

    await assertFails(updateDoc(workspaceRef, {
      selfElectedSupervisors: ['candidate'],
      updatedAt: Timestamp.now()
    }));
    await assertFails(setDoc(roleRef, { grantedAt: Timestamp.now() }));

    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'teacherRoles', 'candidate'), {
        grantedAt: Timestamp.now()
      });
    });

    await assertSucceeds(updateDoc(workspaceRef, {
      selfElectedSupervisors: ['candidate'],
      updatedAt: Timestamp.now()
    }));
    await assertSucceeds(updateDoc(workspaceRef, {
      selfElectedSupervisors: [],
      updatedAt: Timestamp.now()
    }));
  });
});

describe('crew profile publication privacy', () => {
  it('exposes only explicitly published profiles to anonymous clients', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const adminDb = context.firestore();
      await setDoc(doc(adminDb, 'crewProfiles', 'published'), {
        name: 'Published Profile',
        isPublished: true
      });
      await setDoc(doc(adminDb, 'crewProfiles', 'private'), {
        name: 'Private Profile',
        email: 'private@example.com',
        isPublished: false
      });
      await setDoc(doc(adminDb, 'crewProfiles', 'legacy-unset'), {
        name: 'Legacy Unset Profile'
      });
    });

    const anonymousDb = testEnv.unauthenticatedContext().firestore();
    await assertSucceeds(getDoc(doc(anonymousDb, 'crewProfiles', 'published')));
    await assertFails(getDoc(doc(anonymousDb, 'crewProfiles', 'private')));
    await assertFails(getDoc(doc(anonymousDb, 'crewProfiles', 'legacy-unset')));

    const publishedQuery = query(
      collection(anonymousDb, 'crewProfiles'),
      where('isPublished', '==', true)
    );
    const snapshot = await assertSucceeds(getDocs(publishedQuery));
    if (snapshot.docs.map(profile => profile.id).join(',') !== 'published') {
      throw new Error('Anonymous published-profile query returned unexpected documents.');
    }
  });

  it('preserves signed-in identity reads and owner publication updates', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'crewProfiles', 'private-member'), {
        name: 'Private Member',
        email: 'private@example.com',
        isPublished: false
      });
    });

    const signedInDb = testEnv.authenticatedContext('collaborator').firestore();
    const ownerDb = testEnv.authenticatedContext('private-member').firestore();
    await assertSucceeds(getDoc(doc(signedInDb, 'crewProfiles', 'private-member')));
    await assertSucceeds(updateDoc(doc(ownerDb, 'crewProfiles', 'private-member'), {
      isPublished: true
    }));
    await assertSucceeds(getDoc(doc(
      testEnv.unauthenticatedContext().firestore(),
      'crewProfiles',
      'private-member'
    )));
  });

  it('keeps crew search index fields server-owned', async () => {
    const ownerDb = testEnv.authenticatedContext('profile-owner').firestore();
    const profileRef = doc(ownerDb, 'crewProfiles', 'profile-owner');

    await assertFails(setDoc(profileRef, {
      name: 'Profile Owner',
      searchPrefixes: ['pr', 'pro'],
      searchIndexVersion: 1
    }));
    await assertSucceeds(setDoc(profileRef, {
      name: 'Profile Owner',
      isPublished: false
    }));

    await testEnv.withSecurityRulesDisabled(async (context) => {
      await updateDoc(doc(context.firestore(), 'crewProfiles', 'profile-owner'), {
        searchPrefixes: ['pr', 'pro'],
        searchIndexVersion: 1
      });
    });

    await assertSucceeds(updateDoc(profileRef, { company: 'Film Company' }));
    await assertFails(updateDoc(profileRef, { searchPrefixes: ['attacker'] }));
    await assertFails(updateDoc(profileRef, { searchIndexVersion: 2 }));
  });
});

describe('conversation message ownership', () => {
  it('prevents recipients from rewriting message content while preserving receipts and sender edits', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const adminDb = context.firestore();
      await setDoc(doc(adminDb, 'conversations', 'conversation-1'), {
        participants: ['sender', 'recipient'],
        createdAt: Timestamp.now()
      });
      await setDoc(doc(adminDb, 'conversations', 'conversation-1', 'messages', 'message-1'), {
        senderId: 'sender',
        content: 'Original message',
        messageType: 'text',
        timestamp: Timestamp.now(),
        isRead: false,
        reactions: [],
        status: 'sent'
      });
    });

    const recipientRef = doc(
      testEnv.authenticatedContext('recipient').firestore(),
      'conversations',
      'conversation-1',
      'messages',
      'message-1'
    );
    const senderRef = doc(
      testEnv.authenticatedContext('sender').firestore(),
      'conversations',
      'conversation-1',
      'messages',
      'message-1'
    );
    const outsiderRef = doc(
      testEnv.authenticatedContext('outsider').firestore(),
      'conversations',
      'conversation-1',
      'messages',
      'message-1'
    );

    await assertFails(updateDoc(recipientRef, { content: 'Rewritten by recipient' }));
    await assertSucceeds(updateDoc(recipientRef, {
      isRead: true,
      readAt: Timestamp.now()
    }));
    await assertSucceeds(updateDoc(senderRef, { content: 'Edited by sender' }));
    await assertFails(getDoc(outsiderRef));
    await assertFails(updateDoc(outsiderRef, { isRead: true }));
  });
});

describe('screenplay ownership and collaborator authority', () => {
  it('limits access-list changes to the screenplay uploader or workspace owner', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const adminDb = context.firestore();
      await setDoc(doc(adminDb, 'workspaces', 'workspace-access'), {
        ownerId: 'workspace-owner',
        memberIds: ['workspace-owner', 'uploader', 'member'],
        members: [
          { userId: 'workspace-owner' },
          { userId: 'uploader' },
          { userId: 'member' }
        ],
        supervisorIds: [],
        selfElectedSupervisors: [],
        viewerIds: []
      });
      await setDoc(doc(adminDb, 'screenplays', 'script-access'), {
        uploadedBy: 'uploader',
        teamMembers: ['member'],
        workspaceId: 'workspace-access',
        name: 'Access Test'
      });
    });

    const memberRef = doc(
      testEnv.authenticatedContext('member').firestore(),
      'screenplays',
      'script-access'
    );
    const uploaderRef = doc(
      testEnv.authenticatedContext('uploader').firestore(),
      'screenplays',
      'script-access'
    );
    const ownerRef = doc(
      testEnv.authenticatedContext('workspace-owner').firestore(),
      'screenplays',
      'script-access'
    );

    await assertFails(updateDoc(memberRef, {
      teamMembers: ['member', 'outsider'],
      lastModified: Timestamp.now()
    }));
    await assertSucceeds(updateDoc(uploaderRef, {
      teamMembers: ['member', 'collaborator-1'],
      lastModified: Timestamp.now()
    }));
    await assertSucceeds(updateDoc(ownerRef, {
      teamMembers: ['member', 'collaborator-1', 'collaborator-2'],
      lastModified: Timestamp.now()
    }));
  });

  it('allows only the uploader or workspace owner to delete a screenplay', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const adminDb = context.firestore();
      await setDoc(doc(adminDb, 'workspaces', 'workspace-delete'), {
        ownerId: 'workspace-owner',
        memberIds: ['workspace-owner', 'uploader', 'member', 'supervisor'],
        members: [
          { userId: 'workspace-owner' },
          { userId: 'uploader' },
          { userId: 'member' },
          { userId: 'supervisor' }
        ],
        supervisorIds: ['supervisor'],
        selfElectedSupervisors: [],
        viewerIds: []
      });
      for (const screenplayId of ['member-attempt', 'supervisor-attempt', 'owner-delete', 'uploader-delete']) {
        await setDoc(doc(adminDb, 'screenplays', screenplayId), {
          uploadedBy: 'uploader',
          teamMembers: ['member', 'supervisor'],
          workspaceId: 'workspace-delete',
          name: screenplayId
        });
      }
    });

    await assertFails(deleteDoc(doc(
      testEnv.authenticatedContext('member').firestore(),
      'screenplays',
      'member-attempt'
    )));
    await assertFails(deleteDoc(doc(
      testEnv.authenticatedContext('supervisor').firestore(),
      'screenplays',
      'supervisor-attempt'
    )));
    await assertSucceeds(deleteDoc(doc(
      testEnv.authenticatedContext('workspace-owner').firestore(),
      'screenplays',
      'owner-delete'
    )));
    await assertSucceeds(deleteDoc(doc(
      testEnv.authenticatedContext('uploader').firestore(),
      'screenplays',
      'uploader-delete'
    )));
  });
});

describe('scene-mark moderation authority', () => {
  it('allows authors and supervisors to delete student marks but protects supervisor marks from students', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const adminDb = context.firestore();
      await setDoc(doc(adminDb, 'workspaces', 'workspace-scenes'), {
        ownerId: 'owner',
        memberIds: ['owner', 'student', 'supervisor'],
        members: [
          { userId: 'owner' },
          { userId: 'student' },
          { userId: 'supervisor' }
        ],
        supervisorIds: ['supervisor'],
        selfElectedSupervisors: [],
        viewerIds: []
      });
      await setDoc(doc(adminDb, 'screenplays', 'script-scenes'), {
        uploadedBy: 'owner',
        teamMembers: ['student', 'supervisor'],
        workspaceId: 'workspace-scenes',
        name: 'Scene Test'
      });
      await setDoc(doc(adminDb, 'screenplayScenes', 'student-own'), {
        screenplayId: 'script-scenes',
        userId: 'student',
        supervisorAtAuthorTime: false
      });
      await setDoc(doc(adminDb, 'screenplayScenes', 'student-moderated'), {
        screenplayId: 'script-scenes',
        userId: 'student',
        supervisorAtAuthorTime: false
      });
      await setDoc(doc(adminDb, 'screenplayScenes', 'supervisor-protected'), {
        screenplayId: 'script-scenes',
        userId: 'supervisor',
        supervisorAtAuthorTime: true
      });
    });

    const studentDb = testEnv.authenticatedContext('student').firestore();
    const supervisorDb = testEnv.authenticatedContext('supervisor').firestore();

    await assertSucceeds(deleteDoc(doc(studentDb, 'screenplayScenes', 'student-own')));
    await assertSucceeds(deleteDoc(doc(supervisorDb, 'screenplayScenes', 'student-moderated')));
    await assertFails(deleteDoc(doc(studentDb, 'screenplayScenes', 'supervisor-protected')));
    await assertSucceeds(deleteDoc(doc(supervisorDb, 'screenplayScenes', 'supervisor-protected')));
  });
});

// Student-initiated "request to join a group". `alice` and `owner1` are in ws-1; `owner2`
// owns ws-2 with supervisor `sup2`; both groups belong to `teacher`'s class-1. The
// classDirectory doc is the server-written, student-readable oracle that gates discovery
// and the class-scoping of a request. `carol` belongs to a different class; `outsider` to none.
async function seedClassDirectoryFixture(adminDb: any) {
  await setDoc(doc(adminDb, 'teacherRoles', 'teacher'), { grantedAt: Timestamp.now() });
  await setDoc(doc(adminDb, 'teacherClasses', 'class-1'), {
    ownerId: 'teacher',
    name: 'Film 101',
    workspaceIds: ['ws-1', 'ws-2']
  });
  await setDoc(doc(adminDb, 'workspaces', 'ws-1'), {
    ownerId: 'owner1',
    memberIds: ['owner1', 'alice'],
    members: [{ userId: 'owner1' }, { userId: 'alice' }],
    supervisorIds: [],
    selfElectedSupervisors: [],
    viewerIds: []
  });
  await setDoc(doc(adminDb, 'workspaces', 'ws-2'), {
    ownerId: 'owner2',
    memberIds: ['owner2', 'sup2'],
    members: [{ userId: 'owner2' }, { userId: 'sup2' }],
    supervisorIds: ['sup2'],
    selfElectedSupervisors: [],
    viewerIds: []
  });
  await setDoc(doc(adminDb, 'classDirectory', 'class-1'), {
    classId: 'class-1',
    className: 'Film 101',
    groupWorkspaceIds: ['ws-1', 'ws-2'],
    memberIds: ['owner1', 'alice', 'owner2', 'sup2'],
    groups: [
      { workspaceId: 'ws-1', name: 'Group 1', ownerId: 'owner1', ownerName: 'Owner 1', memberCount: 2, memberNames: ['Owner 1', 'Alice'], memberIds: ['owner1', 'alice'] },
      { workspaceId: 'ws-2', name: 'Group 2', ownerId: 'owner2', ownerName: 'Owner 2', memberCount: 2, memberNames: ['Owner 2', 'Sup 2'], memberIds: ['owner2', 'sup2'] }
    ]
  });
  // A different class alice/owner1 are NOT part of (cross-class read denial).
  await setDoc(doc(adminDb, 'classDirectory', 'class-2'), {
    classId: 'class-2',
    className: 'Other class',
    groupWorkspaceIds: ['ws-9'],
    memberIds: ['carol'],
    groups: []
  });
}

const joinRequestPayload = (overrides: Record<string, unknown> = {}) => ({
  workspaceId: 'ws-2',
  workspaceName: 'Group 2',
  classId: 'class-1',
  requesterId: 'alice',
  requesterName: 'Alice',
  requesterEmail: 'alice@example.com',
  status: 'pending',
  createdAt: Timestamp.now(),
  ...overrides
});

describe('class directory visibility', () => {
  it('lets a class member read their class directory but blocks other classes and outsiders', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => seedClassDirectoryFixture(context.firestore()));

    await assertSucceeds(getDoc(doc(testEnv.authenticatedContext('alice').firestore(), 'classDirectory', 'class-1')));
    await assertFails(getDoc(doc(testEnv.authenticatedContext('outsider').firestore(), 'classDirectory', 'class-1')));
    await assertFails(getDoc(doc(testEnv.authenticatedContext('carol').firestore(), 'classDirectory', 'class-1')));
  });

  it('keeps the class directory server-owned (no client writes)', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => seedClassDirectoryFixture(context.firestore()));

    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    await assertFails(updateDoc(doc(aliceDb, 'classDirectory', 'class-1'), { className: 'Hacked' }));
    await assertFails(setDoc(doc(aliceDb, 'classDirectory', 'class-new'), {
      classId: 'class-new', memberIds: ['alice'], groupWorkspaceIds: [], groups: []
    }));
  });
});

describe('workspace join requests', () => {
  it('lets an in-class student request a group they are not in, but blocks out-of-scope requests', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => seedClassDirectoryFixture(context.firestore()));
    const aliceDb = testEnv.authenticatedContext('alice').firestore();

    // Valid: a class member requests ws-2, a class group she is not yet in.
    await assertSucceeds(setDoc(doc(aliceDb, 'workspaceJoinRequests', 'r-valid'), joinRequestPayload()));
    // Already a member of ws-1 → blocked.
    await assertFails(setDoc(doc(aliceDb, 'workspaceJoinRequests', 'r-member'), joinRequestPayload({ workspaceId: 'ws-1', workspaceName: 'Group 1' })));
    // Target group not in this class's directory → blocked.
    await assertFails(setDoc(doc(aliceDb, 'workspaceJoinRequests', 'r-foreign'), joinRequestPayload({ workspaceId: 'ws-404' })));
    // Spoofed requesterId → blocked.
    await assertFails(setDoc(doc(aliceDb, 'workspaceJoinRequests', 'r-spoof'), joinRequestPayload({ requesterId: 'owner2' })));
    // Pre-approved status → blocked (must start pending).
    await assertFails(setDoc(doc(aliceDb, 'workspaceJoinRequests', 'r-approved'), joinRequestPayload({ status: 'approved' })));
    // A non-class member cannot request a class group.
    await assertFails(setDoc(doc(testEnv.authenticatedContext('outsider').firestore(), 'workspaceJoinRequests', 'r-outsider'),
      joinRequestPayload({ requesterId: 'outsider', requesterName: 'Outsider' })));
  });

  it('blocks direct status updates — approval must go through the callable', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await seedClassDirectoryFixture(context.firestore());
      await setDoc(doc(context.firestore(), 'workspaceJoinRequests', 'r-1'), joinRequestPayload());
    });
    const tryApprove = (uid: string) => updateDoc(
      doc(testEnv.authenticatedContext(uid).firestore(), 'workspaceJoinRequests', 'r-1'),
      { status: 'approved', respondedAt: Timestamp.now() }
    );
    await assertFails(tryApprove('alice'));    // requester
    await assertFails(tryApprove('owner2'));   // group owner
    await assertFails(tryApprove('teacher'));  // class teacher
  });

  it('limits reads to the requester, group owner, group supervisor, and class teacher', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await seedClassDirectoryFixture(context.firestore());
      await setDoc(doc(context.firestore(), 'workspaceJoinRequests', 'r-1'), joinRequestPayload());
    });
    const read = (uid: string) => getDoc(doc(testEnv.authenticatedContext(uid).firestore(), 'workspaceJoinRequests', 'r-1'));

    await assertSucceeds(read('alice'));    // requester
    await assertSucceeds(read('owner2'));   // owner of the target group ws-2
    await assertSucceeds(read('sup2'));     // effective supervisor of ws-2
    await assertSucceeds(read('teacher'));  // owns class-1, which contains ws-2
    await assertFails(read('owner1'));      // owns a DIFFERENT group, not this request's
    await assertFails(read('outsider'));
  });

  it('lets the requester or class teacher delete a request, but not an unrelated user', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await seedClassDirectoryFixture(context.firestore());
      await setDoc(doc(context.firestore(), 'workspaceJoinRequests', 'r-del-1'), joinRequestPayload());
      await setDoc(doc(context.firestore(), 'workspaceJoinRequests', 'r-del-2'), joinRequestPayload());
    });
    await assertFails(deleteDoc(doc(testEnv.authenticatedContext('outsider').firestore(), 'workspaceJoinRequests', 'r-del-1')));
    await assertSucceeds(deleteDoc(doc(testEnv.authenticatedContext('alice').firestore(), 'workspaceJoinRequests', 'r-del-1')));
    await assertSucceeds(deleteDoc(doc(testEnv.authenticatedContext('teacher').firestore(), 'workspaceJoinRequests', 'r-del-2')));
  });
});

describe('project crew and cast (people / positions / invites)', () => {
  const seedProject = async (extra: Record<string, unknown> = {}) => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const fs = context.firestore();
      await setDoc(doc(fs, 'Projects', 'film'), {
        projectName: 'Film', owner_uid: 'owner', crewMemberIds: ['crew1'], ...extra
      });
      await setDoc(doc(fs, 'Projects', 'film', 'people', 'p-linked'), {
        name: 'Crew One', email: 'crew1@example.com', emailLower: 'crew1@example.com',
        linkState: 'linked', linkedUid: 'crew1'
      });
      await setDoc(doc(fs, 'Projects', 'film', 'people', 'p-placeholder'), {
        name: 'Ana Pérez', email: '', emailLower: '', linkState: 'unlinked'
      });
      await setDoc(doc(fs, 'Projects', 'film', 'positions', 'pos-1'), {
        kind: 'crew', department: 'Camera', title: 'DP', order: 1, assigneeId: 'p-placeholder',
        assigneeName: 'Ana Pérez', assigneeState: 'unlinked', assigneeUid: null
      });
      await setDoc(doc(fs, 'projectInvites', 'film__p-placeholder'), {
        projectId: 'film', personId: 'p-placeholder', uid: 'invitee', ownerId: 'owner', status: 'pending'
      });
    });
  };
  const fsFor = (uid: string) => testEnv.authenticatedContext(uid).firestore();

  it('keeps people records (with contact details) owner-only', async () => {
    await seedProject();
    await assertSucceeds(getDoc(doc(fsFor('owner'), 'Projects', 'film', 'people', 'p-placeholder')));
    await assertFails(getDoc(doc(fsFor('crew1'), 'Projects', 'film', 'people', 'p-placeholder')));
    await assertFails(getDoc(doc(fsFor('stranger'), 'Projects', 'film', 'people', 'p-placeholder')));
    await assertFails(getDoc(doc(testEnv.unauthenticatedContext().firestore(), 'Projects', 'film', 'people', 'p-linked')));
  });

  it('lets the owner add placeholders but not self-assign link state', async () => {
    await seedProject();
    const owner = fsFor('owner');
    await assertSucceeds(setDoc(doc(owner, 'Projects', 'film', 'people', 'new'), {
      name: 'Carla', email: 'Carla@Example.com', emailLower: 'carla@example.com', linkState: 'unlinked'
    }));
    await assertFails(setDoc(doc(owner, 'Projects', 'film', 'people', 'forged'), {
      name: 'Victim', linkState: 'linked', linkedUid: 'victim'
    }));
    await assertFails(setDoc(doc(owner, 'Projects', 'film', 'people', 'bad-email'), {
      name: 'Carla', email: 'carla@example.com', emailLower: 'someone-else@example.com', linkState: 'unlinked'
    }));
    await assertFails(updateDoc(doc(owner, 'Projects', 'film', 'people', 'p-placeholder'), { linkedUid: 'victim' }));
    await assertFails(updateDoc(doc(owner, 'Projects', 'film', 'people', 'p-placeholder'), { matchedUid: 'x' }));
    await assertSucceeds(updateDoc(doc(owner, 'Projects', 'film', 'people', 'p-placeholder'), { name: 'Ana P.' }));
    // The owner may note which account a placeholder is, without linking or inviting.
    await assertSucceeds(updateDoc(doc(owner, 'Projects', 'film', 'people', 'p-placeholder'), { candidateUid: 'member-9' }));
    await assertFails(updateDoc(doc(owner, 'Projects', 'film', 'people', 'p-placeholder'), { invitedEmail: 'x@example.com' }));
    // Editor-on-accept is set only by the setProjectEditor callable.
    await assertFails(updateDoc(doc(owner, 'Projects', 'film', 'people', 'p-placeholder'), { editorOnAccept: true }));
    await assertFails(setDoc(doc(fsFor('stranger'), 'Projects', 'film', 'people', 'x'), { name: 'X', linkState: 'unlinked' }));
  });

  it('blocks deleting a linked person until they are unlinked', async () => {
    await seedProject();
    await assertFails(deleteDoc(doc(fsFor('owner'), 'Projects', 'film', 'people', 'p-linked')));
    await assertSucceeds(deleteDoc(doc(fsFor('owner'), 'Projects', 'film', 'people', 'p-placeholder')));
  });

  it('shows positions to owner and crew only, and keeps assignee fields server-owned', async () => {
    await seedProject();
    await assertSucceeds(getDoc(doc(fsFor('crew1'), 'Projects', 'film', 'positions', 'pos-1')));
    await assertFails(getDoc(doc(fsFor('stranger'), 'Projects', 'film', 'positions', 'pos-1')));
    const owner = fsFor('owner');
    await assertSucceeds(setDoc(doc(owner, 'Projects', 'film', 'positions', 'pos-2'), {
      kind: 'cast', department: 'Lead', title: 'Rosa', order: 2, assigneeId: null
    }));
    await assertFails(setDoc(doc(owner, 'Projects', 'film', 'positions', 'pos-3'), {
      kind: 'crew', title: 'Gaffer', assigneeId: 'does-not-exist'
    }));
    await assertFails(updateDoc(doc(owner, 'Projects', 'film', 'positions', 'pos-1'), { assigneeUid: 'victim' }));
    await assertSucceeds(updateDoc(doc(owner, 'Projects', 'film', 'positions', 'pos-1'), { assigneeId: 'p-linked' }));
    await assertFails(setDoc(doc(fsFor('crew1'), 'Projects', 'film', 'positions', 'pos-4'), { kind: 'crew', title: 'X' }));
  });

  it('accepts a starter-set batch of 30 open positions from the owner', async () => {
    await seedProject();
    const owner = fsFor('owner');
    const batch = writeBatch(owner);
    for (let i = 0; i < 30; i++) {
      batch.set(doc(collection(owner, 'Projects', 'film', 'positions')), {
        kind: 'crew', department: 'Camera', title: `Role ${i}`, order: i, notes: '', assigneeId: null
      });
    }
    await assertSucceeds(batch.commit());
  });

  it('keeps crewMemberIds and credits server-owned on the project doc', async () => {
    await seedProject();
    const owner = fsFor('owner');
    await assertFails(updateDoc(doc(owner, 'Projects', 'film'), { crewMemberIds: ['crew1', 'victim'] }));
    await assertFails(updateDoc(doc(owner, 'Projects', 'film'), { credits: [] }));
    await assertSucceeds(updateDoc(doc(owner, 'Projects', 'film'), { logline: 'New logline' }));
    await assertSucceeds(setDoc(doc(owner, 'Projects', 'fresh'), { projectName: 'Fresh', owner_uid: 'owner', crewMemberIds: [] }));
    await assertFails(setDoc(doc(owner, 'Projects', 'forged'), { projectName: 'F', owner_uid: 'owner', crewMemberIds: ['victim'] }));
  });

  it('lets an editor manage people/positions and project details, but not editors, crew access or deletion', async () => {
    await seedProject({ editorIds: ['editor1'], crewMemberIds: ['crew1', 'editor1'] });
    const editor = fsFor('editor1');
    await assertSucceeds(getDoc(doc(editor, 'Projects', 'film', 'people', 'p-placeholder')));
    await assertSucceeds(setDoc(doc(editor, 'Projects', 'film', 'people', 'new'), { name: 'Carla', linkState: 'unlinked' }));
    await assertSucceeds(setDoc(doc(editor, 'Projects', 'film', 'positions', 'pos-e'), { kind: 'crew', title: 'Gaffer', assigneeId: null }));
    await assertSucceeds(updateDoc(doc(editor, 'Projects', 'film'), { logline: 'Edited by the producer' }));
    await assertFails(updateDoc(doc(editor, 'Projects', 'film'), { editorIds: ['editor1', 'crew1'] }));
    await assertFails(updateDoc(doc(editor, 'Projects', 'film'), { crewMemberIds: ['crew1', 'editor1', 'x'] }));
    await assertFails(updateDoc(doc(editor, 'Projects', 'film'), { owner_uid: 'editor1' }));
    await assertFails(deleteDoc(doc(editor, 'Projects', 'film')));
    // Plain crew still can't manage.
    await assertFails(getDoc(doc(fsFor('crew1'), 'Projects', 'film', 'people', 'p-placeholder')));
    await assertFails(updateDoc(doc(fsFor('crew1'), 'Projects', 'film'), { logline: 'x' }));
    // Owner can't hand out editor rights by writing the field directly.
    await assertFails(updateDoc(doc(fsFor('owner'), 'Projects', 'film'), { editorIds: ['crew1'] }));
  });

  it('keeps the shortlist private to the owner and editors', async () => {
    await seedProject({ editorIds: ['editor1'], crewMemberIds: ['crew1', 'editor1'] });
    const cand = { positionId: 'pos-1', personId: 'p-placeholder', note: 'Great audition', order: 1 };
    await assertSucceeds(setDoc(doc(fsFor('owner'), 'Projects', 'film', 'candidates', 'c1'), cand));
    await assertSucceeds(getDoc(doc(fsFor('editor1'), 'Projects', 'film', 'candidates', 'c1')));
    await assertFails(getDoc(doc(fsFor('crew1'), 'Projects', 'film', 'candidates', 'c1')));
    await assertFails(getDoc(doc(testEnv.unauthenticatedContext().firestore(), 'Projects', 'film', 'candidates', 'c1')));
    await assertFails(setDoc(doc(fsFor('crew1'), 'Projects', 'film', 'candidates', 'c2'), cand));
    await assertFails(setDoc(doc(fsFor('owner'), 'Projects', 'film', 'candidates', 'c3'), { ...cand, personId: 'nobody' }));
    await assertSucceeds(updateDoc(doc(fsFor('editor1'), 'Projects', 'film', 'candidates', 'c1'), { note: 'Callback Friday' }));
    await assertFails(updateDoc(doc(fsFor('owner'), 'Projects', 'film', 'candidates', 'c1'), { personId: 'p-linked' }));
    await assertSucceeds(deleteDoc(doc(fsFor('editor1'), 'Projects', 'film', 'candidates', 'c1')));
  });

  it('lets a department head manage roles in their department only', async () => {
    await seedProject({ crewMemberIds: ['crew1', 'head1'], departmentHeads: { head1: ['camera'] } });
    const head = fsFor('head1');
    const cam = { kind: 'crew', department: 'Camera', title: '1st AC', order: 2 };
    await assertSucceeds(setDoc(doc(head, 'Projects', 'film', 'positions', 'pos-cam'), cam));
    await assertFails(setDoc(doc(head, 'Projects', 'film', 'positions', 'pos-sound'), { ...cam, department: 'Sound' }));
    await assertFails(setDoc(doc(head, 'Projects', 'film', 'positions', 'pos-cast'), { kind: 'cast', title: 'Papolo', order: 3 }));
    // Can't move a Camera role into another department.
    await assertFails(updateDoc(doc(head, 'Projects', 'film', 'positions', 'pos-1'), { department: 'Sound' }));
    await assertSucceeds(updateDoc(doc(head, 'Projects', 'film', 'positions', 'pos-1'), { title: 'Director of Photography' }));
    // People: read the list, add people as themselves, edit only their own.
    await assertSucceeds(getDoc(doc(head, 'Projects', 'film', 'people', 'p-placeholder')));
    await assertSucceeds(setDoc(doc(head, 'Projects', 'film', 'people', 'p-new'), {
      name: 'New Grip', linkState: 'unlinked', createdBy: 'head1'
    }));
    await assertFails(setDoc(doc(head, 'Projects', 'film', 'people', 'p-new2'), {
      name: 'Spoofed', linkState: 'unlinked', createdBy: 'owner'
    }));
    await assertSucceeds(updateDoc(doc(head, 'Projects', 'film', 'people', 'p-new'), { name: 'New Key Grip' }));
    await assertFails(updateDoc(doc(head, 'Projects', 'film', 'people', 'p-placeholder'), { name: 'Changed' }));
    // Shortlist only on their department's roles.
    await assertSucceeds(setDoc(doc(head, 'Projects', 'film', 'candidates', 'c-cam'), { positionId: 'pos-1', personId: 'p-new', order: 1 }));
    await assertSucceeds(deleteDoc(doc(head, 'Projects', 'film', 'positions', 'pos-cam')));
    // Plain crew still can't do any of this, and nobody can write departmentHeads.
    await assertFails(setDoc(doc(fsFor('crew1'), 'Projects', 'film', 'positions', 'pos-x'), cam));
    await assertFails(getDoc(doc(fsFor('crew1'), 'Projects', 'film', 'people', 'p-placeholder')));
    await assertFails(updateDoc(doc(fsFor('owner'), 'Projects', 'film'), { departmentHeads: { crew1: ['sound'] } }));
    await assertFails(updateDoc(doc(head, 'Projects', 'film'), { projectName: 'Mine now' }));
  });

  it('lets managers mark a person confirmed (boolean only), not crew', async () => {
    await seedProject({ editorIds: ['editor1'], crewMemberIds: ['crew1', 'editor1'] });
    await assertSucceeds(updateDoc(doc(fsFor('owner'), 'Projects', 'film', 'people', 'p-placeholder'), { confirmed: true }));
    await assertSucceeds(updateDoc(doc(fsFor('editor1'), 'Projects', 'film', 'people', 'p-placeholder'), { confirmed: false }));
    await assertFails(updateDoc(doc(fsFor('owner'), 'Projects', 'film', 'people', 'p-placeholder'), { confirmed: 'yes' }));
    await assertFails(updateDoc(doc(fsFor('crew1'), 'Projects', 'film', 'people', 'p-placeholder'), { confirmed: true }));
  });

  it('lets a cast head manage cast but not crew', async () => {
    await seedProject({ crewMemberIds: ['crew1', 'head2'], departmentHeads: { head2: ['__cast'] } });
    const head = fsFor('head2');
    await assertSucceeds(setDoc(doc(head, 'Projects', 'film', 'positions', 'pos-cast'), { kind: 'cast', title: 'Papolo', department: 'Lead', order: 3 }));
    await assertFails(updateDoc(doc(head, 'Projects', 'film', 'positions', 'pos-1'), { title: 'Gaffer' }));
  });

  it('lets only the invitee and owner read an invite, and nobody write one', async () => {
    await seedProject();
    await assertSucceeds(getDoc(doc(fsFor('invitee'), 'projectInvites', 'film__p-placeholder')));
    await assertSucceeds(getDoc(doc(fsFor('owner'), 'projectInvites', 'film__p-placeholder')));
    await assertFails(getDoc(doc(fsFor('stranger'), 'projectInvites', 'film__p-placeholder')));
    await assertFails(updateDoc(doc(fsFor('invitee'), 'projectInvites', 'film__p-placeholder'), { status: 'accepted' }));
    await assertSucceeds(getDocs(query(collection(fsFor('invitee'), 'projectInvites'),
      where('uid', '==', 'invitee'), where('status', '==', 'pending'), where('projectId', '==', 'film'))));
  });
});

describe('project-linked collaboration workspaces', () => {
  const base = (ownerId: string, extra: Record<string, unknown> = {}) => ({
    ownerId, name: 'Camera team', memberIds: [ownerId], members: [{ userId: ownerId, role: 'owner' }],
    status: 'active', ...extra
  });

  beforeEach(async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'Projects', 'film'), {
        projectName: 'Film', owner_uid: 'owner', editorIds: ['editor1'], crewMemberIds: ['editor1', 'crew1']
      });
    });
  });

  it('lets the project owner or an editor link a workspace, but not plain crew or strangers', async () => {
    const access = { mode: 'crew', departments: [] };
    await assertSucceeds(setDoc(doc(testEnv.authenticatedContext('owner').firestore(), 'workspaces', 'w1'),
      base('owner', { projectId: 'film', projectName: 'Film', projectAccess: access })));
    await assertSucceeds(setDoc(doc(testEnv.authenticatedContext('editor1').firestore(), 'workspaces', 'w2'),
      base('editor1', { projectId: 'film', projectAccess: access })));
    await assertFails(setDoc(doc(testEnv.authenticatedContext('crew1').firestore(), 'workspaces', 'w3'),
      base('crew1', { projectId: 'film', projectAccess: access })));
    await assertFails(setDoc(doc(testEnv.authenticatedContext('stranger').firestore(), 'workspaces', 'w4'),
      base('stranger', { projectId: 'film' })));
    // Unlinked workspaces work as before.
    await assertSucceeds(setDoc(doc(testEnv.authenticatedContext('stranger').firestore(), 'workspaces', 'w5'),
      base('stranger', { projectId: null })));
  });

  it('keeps projectSyncedIds server-owned and re-checks the link when access changes', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'workspaces', 'w1'),
        base('crew1', { projectId: 'film', projectAccess: { mode: 'manual', departments: [] } }));
    });
    const crewDb = testEnv.authenticatedContext('crew1').firestore();
    await assertFails(setDoc(doc(testEnv.authenticatedContext('owner').firestore(), 'workspaces', 'w9'),
      base('owner', { projectId: 'film', projectSyncedIds: ['x'] })));
    await assertFails(updateDoc(doc(crewDb, 'workspaces', 'w1'), { projectSyncedIds: ['crew1', 'x'] }));
    // crew1 owns the workspace but no longer manages the project: can't change its access.
    await assertFails(updateDoc(doc(crewDb, 'workspaces', 'w1'), { projectAccess: { mode: 'crew', departments: [] } }));
    await assertSucceeds(updateDoc(doc(crewDb, 'workspaces', 'w1'), { description: 'Still editable' }));
  });
});

