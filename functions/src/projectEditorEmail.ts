// Email sent when someone is made an editor of a film project (owner's "Make editor", or
// "Editor when they join" applied on accept). Spanish first, then English, like the
// group-invite email. Values are escaped by Handlebars in EmailService ({{ }} in HTML).

export const SITE_URL_FOR_EDITOR_EMAIL = "https://myfilmjobs.com";

export function buildProjectEditorEmailTemplate(): { subject: string; html: string; text: string } {
  const button = (label: string) =>
    `<p><a href="{{projectUrl}}" style="display:inline-block;padding:10px 18px;background:#2563eb;color:#fff;text-decoration:none;border-radius:6px">${label}</a></p>`;
  return {
    subject: "Ahora eres editor de {{{project}}} · You're now an editor of {{{project}}}",
    html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#1f2937">
  <h2 style="font-weight:600">Ahora eres editor de {{project}}</h2>
  <p><strong>{{owner}}</strong> te hizo editor de <strong>{{project}}</strong> en My Film Jobs. Puedes gestionar el equipo técnico y el elenco, invitar personas y editar los detalles del proyecto.</p>
  ${button("Abrir el proyecto")}
  <hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0">
  <h2 style="font-weight:600">You're now an editor of {{project}}</h2>
  <p><strong>{{owner}}</strong> made you an editor of <strong>{{project}}</strong> on My Film Jobs. You can manage the crew and cast, invite people and edit the project details.</p>
  ${button("Open the project")}
  <p style="font-size:12px;color:#6b7280">Recibiste este correo porque {{owner}} te dio acceso de editor. · You got this email because {{owner}} gave you editor access.</p>
</div>`,
    text: `{{{owner}}} te hizo editor de {{{project}}} en My Film Jobs. Puedes gestionar el equipo y el elenco, invitar personas y editar los detalles del proyecto.

{{{owner}}} made you an editor of {{{project}}} on My Film Jobs. You can manage the crew and cast, invite people and edit the project details.

{{{projectUrl}}}`
  };
}
