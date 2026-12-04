// Email for a new group (workspace) invitation. Before this, an invitation only made a
// bell notification, so a student who didn't come back never saw it: half of all
// group invitations were never answered. The function doesn't know the recipient's
// language, so the email is bilingual (Spanish first: most users are in the DR).
// Handlebars escapes every value interpolated with {{ }}; subjects/text use {{{ }}}
// with whitespace-collapsed values.

export const WORKSPACE_INVITE_URL = "https://myfilmjobs.com/collaboration";

const ROLE_LABELS: Record<string, { es: string; en: string }> = {
  member: { es: "miembro", en: "member" },
  supervisor: { es: "supervisor", en: "supervisor" },
  viewer: { es: "espectador", en: "viewer" },
};

export function workspaceInviteRoleLabels(role: string): { es: string; en: string } {
  return ROLE_LABELS[role] || ROLE_LABELS.member;
}

export function buildWorkspaceInviteEmailTemplate(): { subject: string; html: string; text: string } {
  return {
    subject: "{{{inviter}}} te invitó a {{{workspaceEs}}} · You're invited to {{{workspaceEn}}}",
    html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#1f2937">
  <h2 style="font-weight:600">Te invitaron a un grupo</h2>
  <p><strong>{{inviter}}</strong> te invitó a <strong>{{workspaceEs}}</strong> como {{roleEs}} en My Film Jobs.</p>
  <p>Inicia sesión y acepta la invitación en la página de Grupos para ver los guiones del grupo.</p>
  <p><a href="{{inviteUrl}}" style="display:inline-block;padding:10px 18px;background:#2563eb;color:#fff;text-decoration:none;border-radius:6px">Ver la invitación</a></p>
  <hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0">
  <h2 style="font-weight:600">You're invited to a group</h2>
  <p><strong>{{inviter}}</strong> invited you to <strong>{{workspaceEn}}</strong> as a {{roleEn}} on My Film Jobs.</p>
  <p>Sign in and accept the invitation on the Groups page to see the group's scripts.</p>
  <p><a href="{{inviteUrl}}" style="display:inline-block;padding:10px 18px;background:#2563eb;color:#fff;text-decoration:none;border-radius:6px">View the invitation</a></p>
  <p style="font-size:12px;color:#6b7280">Recibiste este correo porque {{inviter}} te invitó a un grupo. Si no lo esperabas, puedes ignorarlo. · You got this email because {{inviter}} invited you to a group. If you weren't expecting it, you can ignore it.</p>
</div>`,
    text: `{{{inviter}}} te invitó a {{{workspaceEs}}} como {{{roleEs}}} en My Film Jobs.
Inicia sesión y acepta la invitación en la página de Grupos: {{{inviteUrl}}}

{{{inviter}}} invited you to {{{workspaceEn}}} as a {{{roleEn}}} on My Film Jobs.
Sign in and accept the invitation on the Groups page: {{{inviteUrl}}}

Si no esperabas este correo, puedes ignorarlo. / If you weren't expecting this email, you can ignore it.`
  };
}
