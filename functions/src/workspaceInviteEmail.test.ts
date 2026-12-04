import { describe, expect, it } from 'vitest';
import * as handlebars from 'handlebars';
import { buildWorkspaceInviteEmailTemplate, WORKSPACE_INVITE_URL, workspaceInviteRoleLabels } from './workspaceInviteEmail';

const render = (data: Record<string, string>) => {
  const template = buildWorkspaceInviteEmailTemplate();
  return {
    subject: handlebars.compile(template.subject)(data),
    html: handlebars.compile(template.html)(data),
    text: handlebars.compile(template.text)(data),
  };
};

describe('workspace invite email', () => {
  const data = {
    inviter: 'Prof. Valdez',
    workspaceEs: 'Grupo <A>',
    workspaceEn: 'Grupo <A>',
    roleEs: workspaceInviteRoleLabels('member').es,
    roleEn: workspaceInviteRoleLabels('member').en,
    inviteUrl: WORKSPACE_INVITE_URL,
  };

  it('is bilingual and links to the Groups page', () => {
    const email = render(data);
    expect(email.html).toContain('te invitó a');
    expect(email.html).toContain('invited you to');
    expect(email.html).toContain('href="https://myfilmjobs.com/collaboration"');
    expect(email.text).toContain('https://myfilmjobs.com/collaboration');
    expect(email.subject).toBe("Prof. Valdez te invitó a Grupo <A> · You're invited to Grupo <A>");
  });

  it('escapes names in the HTML body', () => {
    const email = render(data);
    expect(email.html).toContain('Grupo &lt;A&gt;');
    expect(email.html).not.toContain('Grupo <A>');
  });

  it('falls back to member for unknown roles', () => {
    expect(workspaceInviteRoleLabels('supervisor')).toEqual({ es: 'supervisor', en: 'supervisor' });
    expect(workspaceInviteRoleLabels('owner')).toEqual({ es: 'miembro', en: 'member' });
  });

  it('uses language-specific fallbacks for unnamed groups', () => {
    const email = render({ ...data, workspaceEs: 'un grupo', workspaceEn: 'a group' });
    expect(email.text).toContain('te invitó a un grupo');
    expect(email.text).toContain('invited you to a group');
  });
});
