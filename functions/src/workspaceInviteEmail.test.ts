import { describe, expect, it } from 'vitest';
import { buildWorkspaceInviteEmailTemplate, WORKSPACE_INVITE_URL, workspaceInviteRoleLabels } from './workspaceInviteEmail';

// Minimal stand-in for Handlebars (CI's root install doesn't include functions/
// dependencies): {{{x}}} inserts raw, {{x}} HTML-escapes like Handlebars does.
const escapeHtml = (value: string) => value
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
const fill = (source: string, data: Record<string, string>) => source
  .replace(/\{\{\{(\w+)\}\}\}/g, (_m, key) => data[key] ?? '')
  .replace(/\{\{(\w+)\}\}/g, (_m, key) => escapeHtml(data[key] ?? ''));
const render = (data: Record<string, string>) => {
  const template = buildWorkspaceInviteEmailTemplate();
  return {
    subject: fill(template.subject, data),
    html: fill(template.html, data),
    text: fill(template.text, data),
  };
};

it('uses only plain {{x}} / {{{x}}} placeholders (what the stand-in renders)', () => {
  const template = buildWorkspaceInviteEmailTemplate();
  const all = template.subject + template.html + template.text;
  expect(all.match(/\{\{[#/^>!]/)).toBeNull();
});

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
