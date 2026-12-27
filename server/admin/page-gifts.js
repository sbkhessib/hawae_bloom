import { act, api, append, badge, button, date, el, inDays, label, plural, table } from "./core.js";
import { openForm } from "./forms.js";

const CATEGORIES = [
  ["beauty", "Maquillage et beauté"],
  ["wellbeing", "Bien-être"],
  ["fashion", "Vêtements et accessoires"],
  ["books", "Librairie"],
  ["home", "Maison"],
  ["family", "Bébé et famille"],
  ["leisure", "Loisirs et sorties"],
];
const categoryName = (value) => CATEGORIES.find(([id]) => id === value)?.[1] ?? value;
const points = (value) => plural(value, "point");
const saveConfig = (config) => api("/v1/admin/gifts/config", { method: "PUT", body: config });

/** On or off, and what is still missing before opening. */
function stateCard(data, reload) {
  const { config, mailReady, offers, totals } = data;
  const open = offers.filter((offer) => offer.status === "published" && offer.available > 0 && offer.partnerActive);
  const missing = [
    open.length ? null : "aucune offre publiée avec des codes",
    mailReady
      ? null
      : "le service d'e-mails n'est pas branché : les patientes ne pourront pas confirmer leur adresse, donc aucun cadeau ne partira",
  ].filter(Boolean);
  const toggle = () => {
    const question = config.enabled
      ? "Éteindre les points et les cadeaux ? Les patientes gardent leurs points et les codes déjà reçus."
      : `Allumer les points et les cadeaux pour toutes les patientes ?${missing.length ? ` Attention : ${missing.join(" ; ")}.` : ""}`;
    if (!confirm(question)) return;
    void act(
      () => saveConfig({ ...config, enabled: !config.enabled }),
      config.enabled ? "Points et cadeaux éteints." : "Points et cadeaux allumés.",
      reload,
    );
  };
  return el(
    "section",
    { class: "card" },
    el(
      "h2",
      {},
      "Points et cadeaux ",
      badge(config.enabled ? "published" : "archived", config.enabled ? "Allumés" : "Éteints"),
    ),
    el(
      "p",
      {},
      config.enabled
        ? `En circulation : ${points(totals.inHands)}. Gagnés en 30 jours : ${totals.earned30}. Cadeaux envoyés : ${totals.gifts}.`
        : "Rien n'est visible dans l'app et aucun point n'est donné. Vous pouvez tout préparer ici avant d'ouvrir.",
    ),
    missing.length ? el("p", { class: "notice" }, `Avant d'ouvrir : ${missing.join(" ; ")}.`) : null,
    button(config.enabled ? "Éteindre" : "Allumer", toggle, config.enabled ? "danger" : ""),
  );
}

// ---------------------------------------------------------------- Points of the missions
export async function missionPoints(root, reload) {
  const data = await api("/v1/admin/gifts");
  const { config } = data;
  const missions = data.missions.filter((mission) => mission.status !== "archived");
  const inputs = new Map();
  const changed = () => {
    const values = {};
    for (const mission of missions) {
      const raw = inputs.get(mission.slug).value.trim();
      const value = raw === "" ? null : Number(raw);
      if (value !== mission.points) values[mission.slug] = value;
    }
    return values;
  };
  const save = el(
    "button",
    {
      type: "button",
      disabled: true,
      onclick: () => {
        if ([...inputs.values()].some((input) => !input.reportValidity())) return;
        const values = changed();
        void act(
          () => api("/v1/admin/gifts/missions", { method: "PUT", body: { points: values } }),
          `${plural(Object.keys(values).length, "mission modifiée", "missions modifiées")}.`,
          reload,
        );
      },
    },
    "Enregistrer les points",
  );
  const refresh = () => {
    const count = Object.keys(changed()).length;
    save.disabled = !count;
    save.textContent = count ? `Enregistrer ${plural(count, "changement")}` : "Enregistrer les points";
  };
  const input = (mission) => {
    const node = el("input", {
      type: "number",
      min: 0,
      max: 1000,
      step: 1,
      class: "points",
      placeholder: config.defaults[mission.type],
      "aria-label": `Points pour ${mission.title}`,
      oninput: refresh,
    });
    node.value = mission.points ?? "";
    inputs.set(mission.slug, node);
    return node;
  };
  const editDefaults = () =>
    openForm({
      title: "Réglages des points",
      fields: [
        { name: "read", label: "Mission de lecture", type: "number", required: true, min: 0, max: 1000 },
        { name: "quiz", label: "Mission avec quiz", type: "number", required: true, min: 0, max: 1000 },
        {
          name: "self_report",
          label: "Mission à déclarer (« je l'ai fait »)",
          type: "number",
          required: true,
          min: 0,
          max: 1000,
          hint: "Gardez-la basse : personne ne peut vérifier.",
        },
        {
          name: "dailyMax",
          label: "Maximum de points par jour et par patiente",
          type: "number",
          required: true,
          min: 1,
          max: 5000,
        },
        {
          name: "minAccountDays",
          label: "Âge du compte avant le premier cadeau, en jours",
          type: "number",
          required: true,
          min: 0,
          max: 365,
          hint: "Contre les comptes créés seulement pour les cadeaux.",
        },
      ],
      values: { ...config.defaults, dailyMax: config.dailyMax, minAccountDays: config.minAccountDays },
      submit: async ({ read, quiz, self_report, dailyMax, minAccountDays }) => {
        await saveConfig({ ...config, defaults: { read, quiz, self_report }, dailyMax, minAccountDays });
        await reload("Réglages enregistrés.");
      },
    });

  append(root, [
    el(
      "p",
      { class: "lead" },
      "Combien de points rapporte chaque mission. Le nombre est fixe et connu d'avance : il ne dépend ni de l'objet gagné, tiré au sort, ni d'une réponse sur la santé.",
    ),
    stateCard(data, reload),
    el(
      "section",
      { class: "card" },
      el("h2", {}, "Réglages généraux"),
      el(
        "p",
        {},
        `Lecture : ${points(config.defaults.read)}. Quiz : ${points(config.defaults.quiz)}. À déclarer : ${points(config.defaults.self_report)}. Maximum par jour : ${points(config.dailyMax)}. Premier cadeau après ${plural(config.minAccountDays, "jour")}.`,
      ),
      button("Modifier", editDefaults, "ghost"),
    ),
    el(
      "p",
      { class: "muted" },
      "Case vide : la mission suit le réglage de son type, écrit en gris. Zéro : elle ne rapporte aucun point.",
    ),
    el("div", { class: "toolbar sticky" }, save),
    table(
      ["Mission", "Catégorie", "Type", "Points"],
      missions.map((mission) => [
        [
          el("strong", {}, mission.title),
          mission.status === "published" ? null : el("div", { class: "muted" }, label("mission", mission.status)),
        ],
        label("category", mission.category),
        label("completion", mission.type),
        input(mission),
      ]),
      "Aucune mission.",
    ),
  ]);
}

// ---------------------------------------------------------------- Partners and offers
export async function gifts(root, reload) {
  const data = await api("/v1/admin/gifts");
  const { partners, offers, config } = data;

  const editPartner = (partner) =>
    openForm({
      title: partner ? partner.name : "Nouveau partenaire",
      intro:
        "Ne sont pas acceptés : médicaments, laboratoires, compléments alimentaires, cliniques et cabinets. Le partenaire ne reçoit jamais le nom ni les données d'une patiente.",
      fields: [
        { name: "name", label: "Nom, affiché aux patientes", required: true, minlength: 2, maxlength: 80 },
        { name: "category", label: "Activité", type: "select", required: true, options: CATEGORIES },
        { name: "website", label: "Site", maxlength: 300, hint: "Commence par https://" },
        {
          name: "contact",
          label: "Votre contact chez ce partenaire",
          type: "textarea",
          rows: 2,
          maxlength: 300,
          hint: "Pour l'équipe seulement : nom, téléphone. Jamais affiché dans l'app.",
        },
        {
          name: "attest",
          label: "Ce partenaire ne vend ni médicament, ni complément, ni soin médical.",
          type: "checkbox",
          required: true,
        },
      ],
      values: partner ? { ...partner, attest: true } : {},
      submit: async (values) => {
        await api(`/v1/admin/partners${partner ? `/${partner.id}` : ""}`, {
          method: partner ? "PUT" : "POST",
          body: values,
        });
        await reload("Partenaire enregistré.");
      },
    });

  const editOffer = (offer) => {
    const choices = partners.filter((partner) => partner.active || partner.id === offer?.partnerId);
    openForm({
      title: offer ? "Modifier l'offre" : "Nouvelle offre",
      intro:
        offer?.status === "published" ? "Déjà publiée : vos changements seront visibles tout de suite." : undefined,
      fields: [
        {
          name: "partnerId",
          label: "Partenaire",
          type: "select",
          required: true,
          options: choices.map((partner) => [partner.id, partner.name]),
        },
        { name: "title", label: "Titre", required: true, maxlength: 100, hint: "Exemple : Un rouge à lèvres offert" },
        { name: "description", label: "Description", type: "textarea", rows: 3, required: true, maxlength: 600 },
        {
          name: "conditions",
          label: "Conditions",
          type: "textarea",
          rows: 2,
          maxlength: 600,
          hint: "Exemple : dans la boutique de Tunis, un cadeau par personne, selon les teintes disponibles.",
        },
        {
          name: "tnTitle",
          label: "Titre en tunisien",
          maxlength: 100,
          hint: "Sans traduction, le français est affiché.",
        },
        { name: "tnDescription", label: "Description en tunisien", type: "textarea", rows: 3, maxlength: 600 },
        { name: "tnConditions", label: "Conditions en tunisien", type: "textarea", rows: 2, maxlength: 600 },
        {
          name: "cost",
          label: "Prix en points",
          type: "number",
          required: true,
          min: 1,
          max: 100000,
          hint: `Au mieux, une patiente gagne ${points(config.dailyMax)} par jour.`,
        },
        { name: "perUser", label: "Nombre maximal par patiente", type: "number", required: true, min: 1, max: 20 },
        { name: "startsOn", label: "Visible à partir du", type: "date", required: true },
        { name: "endsOn", label: "Jusqu'au", type: "date", required: true },
        {
          name: "validUntil",
          label: "Dernier jour pour utiliser le code",
          type: "date",
          required: true,
          hint: "Laissez au moins deux semaines après la fin de l'offre.",
        },
      ],
      values: offer
        ? {
            ...offer,
            ...offer.texts.fr,
            tnTitle: offer.texts.aeb?.title,
            tnDescription: offer.texts.aeb?.description,
            tnConditions: offer.texts.aeb?.conditions,
          }
        : { perUser: 1, startsOn: inDays(0), endsOn: inDays(30), validUntil: inDays(60), cost: 100 },
      submit: async (values) => {
        if (Boolean(values.tnTitle) !== Boolean(values.tnDescription))
          throw new Error("En tunisien, écrivez le titre et la description, ou aucun des deux.");
        // Languages added elsewhere are kept.
        const { aeb: _aeb, ...others } = offer?.texts ?? {};
        await api(`/v1/admin/offers${offer ? `/${offer.id}` : ""}`, {
          method: offer ? "PUT" : "POST",
          body: {
            partnerId: values.partnerId,
            texts: {
              ...others,
              fr: { title: values.title, description: values.description, conditions: values.conditions },
              ...(values.tnTitle
                ? {
                    aeb: {
                      title: values.tnTitle,
                      description: values.tnDescription,
                      conditions: values.tnConditions,
                    },
                  }
                : {}),
            },
            cost: values.cost,
            perUser: values.perUser,
            startsOn: values.startsOn,
            endsOn: values.endsOn,
            validUntil: values.validUntil,
          },
        });
        await reload(offer ? "Offre enregistrée." : "Brouillon enregistré. Ajoutez des codes, puis publiez.");
      },
    });
  };

  const addCodes = (offer) =>
    openForm({
      title: `Codes pour « ${offer.texts.fr.title} »`,
      intro: "Un code sert à une seule patiente.",
      submitLabel: "Ajouter",
      fields: [
        {
          name: "mode",
          label: "D'où viennent les codes",
          type: "select",
          required: true,
          options: [
            ["generate", "Bloom les crée, j'envoie la liste au partenaire"],
            ["paste", "Le partenaire m'a donné ses codes"],
          ],
        },
        {
          name: "generate",
          label: "Nombre de codes",
          type: "number",
          required: true,
          min: 1,
          max: 1000,
          showIf: (values) => values.mode === "generate",
        },
        {
          name: "codes",
          label: "Codes, un par ligne",
          type: "lines",
          rows: 8,
          required: true,
          hint: "Lettres, chiffres et tirets, 1000 au maximum à la fois.",
          showIf: (values) => values.mode === "paste",
        },
      ],
      values: { mode: "generate", generate: 50 },
      submit: async (values) => {
        const { added, ignored } = await api(`/v1/admin/offers/${offer.id}/codes`, {
          method: "POST",
          body: values.mode === "generate" ? { generate: values.generate } : { codes: values.codes },
        });
        await reload(
          `${plural(added, "code ajouté", "codes ajoutés")}${ignored ? `, ${plural(ignored, "déjà présent", "déjà présents")}` : ""}.`,
        );
      },
    });

  const download = (offer) =>
    act(async () => {
      const { codes } = await api(`/v1/admin/offers/${offer.id}/codes`);
      const states = { free: "libre", given: "donné à une patiente", refunded: "annulé, à refuser" };
      const lines = [
        "Code;État;Utilisable jusqu'au",
        ...codes.map(({ code, state }) => `${code};${states[state]};${offer.validUntil}`),
      ];
      // The mark at the start lets Excel read the accents.
      const url = URL.createObjectURL(new Blob([`\uFEFF${lines.join("\r\n")}`], { type: "text/csv;charset=utf-8" }));
      const link = el("a", {
        href: url,
        download: `codes-${offer.partner.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`,
      });
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }, "Liste téléchargée. Envoyez-la au partenaire par un moyen privé.");

  const refund = (offer) =>
    openForm({
      title: "Annuler un cadeau",
      intro: "Si le partenaire a refusé un code : la patiente retrouve ses points, et ce code ne servira plus.",
      submitLabel: "Annuler le cadeau et rendre les points",
      danger: true,
      fields: [{ name: "code", label: "Code de la patiente", required: true, minlength: 3, maxlength: 40 }],
      submit: async ({ code }) => {
        await api(`/v1/admin/offers/${offer.id}/refund`, { method: "POST", body: { code } });
        await reload("Points rendus à la patiente.");
      },
    });

  const setStatus = (offer, status, done) =>
    act(() => api(`/v1/admin/offers/${offer.id}/status`, { method: "POST", body: { status } }), done, reload);
  const stateOf = (offer) => {
    if (offer.status === "archived") return ["archived", "Retirée"];
    if (offer.status === "draft") return ["draft", "Brouillon"];
    if (!offer.partnerActive) return ["alert", "Partenaire désactivé"];
    if (offer.endsOn < inDays(0)) return ["archived", "Terminée"];
    if (offer.startsOn > inDays(0)) return ["approved", "Programmée"];
    if (!offer.available) return ["alert", "Plus de codes"];
    return ["published", config.enabled ? "Visible" : "Prête"];
  };

  append(root, [
    el(
      "p",
      { class: "lead" },
      "Ce que les patientes peuvent recevoir avec leurs points. Elles gardent toujours les objets de leur jardin.",
    ),
    stateCard(data, reload),
    el("h2", {}, "Offres"),
    el(
      "div",
      { class: "toolbar" },
      el(
        "button",
        { type: "button", disabled: !partners.some((partner) => partner.active), onclick: () => editOffer() },
        "Créer une offre",
      ),
      partners.length ? null : el("span", { class: "muted" }, "Ajoutez d'abord un partenaire."),
    ),
    table(
      ["Offre", "Prix", "Codes", "Période", "État", "Actions"],
      offers.map((offer) => [
        [el("strong", {}, offer.texts.fr.title), el("div", { class: "muted" }, offer.partner)],
        points(offer.cost),
        `${offer.available} libres sur ${offer.codes}`,
        [
          `${date(offer.startsOn)} au ${date(offer.endsOn)}`,
          el("div", { class: "muted" }, `code valable jusqu'au ${date(offer.validUntil)}`),
        ],
        badge(...stateOf(offer)),
        [
          offer.status === "published"
            ? button(
                "Retirer",
                () => setStatus(offer, "archived", "Offre retirée. Les codes déjà donnés restent valables."),
                "ghost",
              )
            : button("Publier", () => setStatus(offer, "published", "Offre publiée.")),
          button("Ajouter des codes", () => addCodes(offer), "ghost"),
          offer.codes ? button("Liste pour le partenaire", () => download(offer), "ghost") : null,
          button("Modifier", () => editOffer(offer), "ghost"),
          offer.codes > offer.available ? button("Annuler un cadeau", () => refund(offer), "ghost") : null,
        ],
      ]),
      "Aucune offre pour l'instant.",
    ),
    el("h2", {}, "Partenaires"),
    el(
      "div",
      { class: "toolbar" },
      el("button", { type: "button", onclick: () => editPartner() }, "Ajouter un partenaire"),
    ),
    table(
      ["Partenaire", "Activité", "Contact", "État", "Actions"],
      partners.map((partner) => [
        [el("strong", {}, partner.name), partner.website ? el("div", { class: "muted break" }, partner.website) : null],
        categoryName(partner.category),
        partner.contact || "—",
        partner.active ? badge("published", "Actif") : badge("archived", "Désactivé"),
        [
          button("Modifier", () => editPartner(partner), "ghost"),
          button(
            partner.active ? "Désactiver" : "Activer",
            () =>
              act(
                () =>
                  api(`/v1/admin/partners/${partner.id}/active`, { method: "POST", body: { active: !partner.active } }),
                partner.active ? "Partenaire désactivé : ses offres ne sont plus visibles." : "Partenaire activé.",
                reload,
              ),
            "ghost",
          ),
        ],
      ]),
      "Aucun partenaire pour l'instant.",
    ),
  ]);
}
