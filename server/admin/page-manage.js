import { act, api, button, date, el, label, options, plural, state, table } from "./core.js";
import { openForm } from "./forms.js";

// ---------------------------------------------------------------- Patient accounts
export async function patients(root) {
  const result = el("div", { "aria-live": "polite" });
  const show = (patient) => {
    if (!patient)
      return result.replaceChildren(el("p", { class: "empty" }, "Aucun compte patiente avec cette adresse exacte."));
    result.replaceChildren(
      el(
        "section",
        { class: "card" },
        el("h2", {}, patient.firstName),
        el("p", {}, patient.email),
        el(
          "p",
          { class: "muted" },
          `Inscrite le ${date(patient.createdAt)}. ${plural(patient.sessions, "appareil connecté", "appareils connectés")}. Newsletter : ${patient.newsletter ? "oui" : "non"}.`,
        ),
        button(
          "Déconnecter ses appareils",
          () =>
            act(
              () => api(`/v1/admin/patients/${patient.id}/sign-out`, { method: "POST" }),
              "Appareils déconnectés, au plus tard dans 15 minutes.",
            ),
          "ghost",
        ),
        button(
          "Supprimer le compte",
          () =>
            openForm({
              title: "Supprimer ce compte",
              intro:
                "Le compte, le jardin, les missions et les récompenses seront effacés définitivement du serveur. Ses données de santé sont sur son téléphone : elle doit les effacer elle-même.",
              submitLabel: "Supprimer définitivement",
              danger: true,
              fields: [{ name: "email", label: `Pour confirmer, écrivez ${patient.email}`, required: true }],
              submit: async (values) => {
                await api(`/v1/admin/patients/${patient.id}`, { method: "DELETE", body: values });
                result.replaceChildren(el("p", { class: "empty" }, "Compte supprimé."));
              },
            }),
          "danger",
        ),
      ),
    );
  };
  root.append(
    el(
      "p",
      { class: "lead" },
      "Pour répondre à une patiente qui vous écrit : recherchez son adresse exacte. Il n'y a pas de liste à parcourir, et ses étapes de vie ne sont pas affichées. Chaque recherche est notée dans le journal.",
    ),
    el(
      "form",
      {
        class: "toolbar",
        onsubmit: (event) => {
          event.preventDefault();
          const email = new FormData(event.target).get("email");
          act(
            async () => show((await api("/v1/admin/patients/search", { method: "POST", body: { email } })).patient),
            "",
          );
        },
      },
      el(
        "label",
        {},
        "Adresse e-mail",
        el("input", { name: "email", type: "email", required: true, autocomplete: "off" }),
      ),
      el("button", {}, "Rechercher"),
    ),
    result,
  );
}

// ---------------------------------------------------------------- Team
const passwordField = {
  name: "password",
  label: "Mot de passe provisoire",
  type: "password",
  required: true,
  minlength: 12,
  hint: "12 caractères minimum. Transmettez-le de vive voix ; la personne pourra le changer.",
};

export async function team(root, reload) {
  const { team: members } = await api("/v1/admin/team");
  const roles = {
    name: "role",
    label: "Accès",
    type: "select",
    required: true,
    options: options("role", state.meta.roles),
  };
  const add = () =>
    openForm({
      title: "Ajouter une personne",
      submitLabel: "Créer le compte",
      fields: [
        { name: "firstName", label: "Prénom", required: true, maxlength: 40 },
        { name: "email", label: "Adresse e-mail", type: "email", required: true },
        roles,
        passwordField,
      ],
      values: { role: "medical_reviewer" },
      submit: async (values) => {
        await api("/v1/admin/team", { method: "POST", body: values });
        await reload("Compte créé.");
      },
    });
  const changeRole = (member) =>
    openForm({
      title: `Accès de ${member.firstName}`,
      fields: [{ ...roles, options: [...roles.options, ["patient", "Retirer l'accès à l'administration"]] }],
      values: member,
      submit: async (values) => {
        await api(`/v1/admin/team/${member.id}/role`, { method: "PUT", body: values });
        await reload("Accès modifié.");
      },
    });
  const reset = (member) =>
    openForm({
      title: `Nouveau mot de passe pour ${member.firstName}`,
      fields: [passwordField],
      submit: async (values) => {
        await api(`/v1/admin/team/${member.id}/password`, { method: "PUT", body: values });
        await reload("Mot de passe remplacé, ses sessions sont fermées.");
      },
    });
  root.append(
    el(
      "p",
      { class: "lead" },
      "L'accès complet permet tout. La relecture médicale valide et publie les fiches. Le rôle jeu gère les missions et le jardin. Le rôle statistiques consulte seulement.",
    ),
    el("div", { class: "toolbar" }, el("button", { type: "button", onclick: add }, "Ajouter une personne")),
    table(
      ["Personne", "Accès", "Depuis", "Actions"],
      members.map((member) => [
        [el("strong", {}, member.firstName), el("div", { class: "muted" }, member.email)],
        [
          label("role", member.role),
          el(
            "div",
            { class: member.protected ? "muted" : "error" },
            member.protected ? "Code à 6 chiffres actif" : "Pas encore protégé par un code",
          ),
        ],
        date(member.createdAt),
        member.id === state.userId
          ? "Vous"
          : [
              button("Changer l'accès", () => changeRole(member), "ghost"),
              button("Nouveau mot de passe", () => reset(member), "ghost"),
              member.protected
                ? button(
                    "Téléphone perdu",
                    () =>
                      confirm(
                        `Réinitialiser le code à 6 chiffres de ${member.firstName} ? Vérifiez d'abord de vive voix que la demande vient bien de cette personne.`,
                      ) &&
                      act(
                        () => api(`/v1/admin/team/${member.id}/reset-two-factor`, { method: "POST" }),
                        "Un nouveau code sera configuré à la prochaine connexion.",
                        reload,
                      ),
                    "ghost",
                  )
                : null,
            ],
      ]),
      "Personne pour l'instant.",
    ),
  );
}

// ---------------------------------------------------------------- Contact details
export async function contact(root, reload) {
  const settings = await api("/v1/admin/settings");
  const fields = [
    { name: "contactName", label: "Nom du cabinet ou du médecin", maxlength: 120 },
    { name: "contactPhone", label: "Téléphone", maxlength: 30 },
    { name: "contactEmail", label: "Adresse e-mail", type: "email" },
    { name: "contactAddress", label: "Adresse", type: "textarea", rows: 2, maxlength: 300 },
    { name: "openingHours", label: "Horaires", type: "textarea", rows: 3, maxlength: 300 },
    { name: "website", label: "Site internet", type: "url", hint: "Commence par https://" },
  ];
  root.append(
    el("p", { class: "lead" }, "Affichées dans les réglages de l'app. Ce que vous laissez vide n'apparaît pas."),
    el(
      "section",
      { class: "card" },
      el(
        "dl",
        {},
        fields.map((field) => [
          el("dt", {}, field.label),
          el("dd", { class: "pre" }, settings[field.name] || "Non renseigné"),
        ]),
      ),
      button("Modifier", () =>
        openForm({
          title: "Coordonnées",
          fields,
          values: settings,
          submit: async (body) => {
            await api("/v1/admin/settings", { method: "PUT", body });
            await reload("Coordonnées enregistrées.");
          },
        }),
      ),
    ),
  );
}

// ---------------------------------------------------------------- Log
const ACTIONS = {
  "admin.sign_in": "s'est connecté au tableau de bord",
  "admin.two_factor.enabled": "a activé le code à 6 chiffres",
  "admin.two_factor.recovery_used": "est entré avec un code de secours",
  "admin.two_factor.reset": "a réinitialisé le code à 6 chiffres d'un compte",
  "admin.announcement.save": "a enregistré une information",
  "admin.announcement.published": "a publié une information",
  "admin.announcement.archived": "a retiré une information",
  "admin.announcement.draft": "a remis une information en brouillon",
  "admin.newsletter.save": "a enregistré une newsletter",
  "admin.newsletter.delete": "a supprimé un brouillon de newsletter",
  "admin.newsletter.send": "a lancé l'envoi d'une newsletter",
  "admin.newsletter.resume": "a repris l'envoi d'une newsletter",
  "newsletter.sent": "envoi de la newsletter terminé",
  "admin.settings.update": "a modifié les coordonnées",
  "admin.team.create": "a ajouté une personne à l'équipe",
  "admin.team.role": "a changé un accès",
  "admin.team.password": "a remplacé un mot de passe",
  "admin.user.created": "compte créé depuis le serveur",
  "admin.patient.search": "a recherché un compte patiente",
  "admin.patient.sign_out": "a déconnecté les appareils d'une patiente",
  "admin.patient.delete": "a supprimé un compte patiente",
  "admin.content.draft": "a écrit une version de fiche",
  "admin.content.submitted": "a envoyé une fiche en relecture",
  "medical.content.approved": "a validé une fiche",
  "medical.content.published": "a publié une fiche",
  "medical.content.returned": "a renvoyé une fiche en brouillon",
  "medical.content.archived": "a archivé une fiche",
  "medical.content.review_imported": "validation importée",
  "admin.mission.save": "a enregistré une mission",
  "admin.mission.published": "a publié une mission",
  "admin.mission.archived": "a archivé une mission",
  "admin.mission.draft": "a remis une mission en brouillon",
  "admin.object.update": "a modifié un objet du jardin",
  "admin.points.enabled": "a allumé les points et les cadeaux",
  "admin.points.disabled": "a éteint les points et les cadeaux",
  "admin.points.config": "a modifié les réglages des points",
  "admin.points.missions": "a modifié les points des missions",
  "admin.campaign.save": "a enregistré une campagne du jardin",
  "admin.campaign.published": "a activé une campagne du jardin",
  "admin.campaign.paused": "a mis en pause une campagne du jardin",
  "admin.partner.key": "a créé une clé de caisse",
  "admin.offer.redeem": "a validé un code utilisé",
  "admin.partner.save": "a enregistré un partenaire",
  "admin.partner.active": "a activé un partenaire",
  "admin.partner.inactive": "a désactivé un partenaire",
  "admin.offer.save": "a enregistré une offre",
  "admin.offer.published": "a publié une offre",
  "admin.offer.archived": "a retiré une offre",
  "admin.offer.draft": "a remis une offre en brouillon",
  "admin.offer.codes": "a ajouté des codes à une offre",
  "admin.offer.export": "a téléchargé les codes d'une offre",
  "admin.offer.refund": "a annulé un cadeau et rendu les points",
  "admin.reward_config.update": "a modifié les chances de gagner",
};

export async function audit(root) {
  const body = el("div");
  const rows = [];
  const more = button("Afficher les précédentes", () => act(load, ""), "ghost");
  async function load() {
    const { entries } = await api(`/v1/admin/audit${rows.length ? `?before=${rows.at(-1).id}` : ""}`);
    rows.push(...entries);
    more.hidden = entries.length < 50;
    body.replaceChildren(
      table(
        ["Quand", "Action", "Sur"],
        rows.map((row) => [
          date(row.createdAt, true),
          `${row.actor ? `${row.actor} ` : ""}${ACTIONS[row.action] ?? row.action}`,
          [
            el("span", { class: "muted break" }, row.target ?? "—"),
            row.details?.comment ? el("div", {}, row.details.comment) : null,
          ],
        ]),
        "Aucune action enregistrée.",
      ),
    );
  }
  root.append(
    el("p", { class: "lead" }, "Ce que l'équipe a fait. Le journal ne peut pas être modifié depuis cette page."),
    body,
    more,
  );
  await load();
}
