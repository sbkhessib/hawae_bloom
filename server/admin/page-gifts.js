import { act, api, append, badge, button, date, el, inDays, label, plural, table } from "./core.js";
import { openForm, openView } from "./forms.js";

const CATEGORIES = [
  ["beauty", "Maquillage et beauté"],
  ["wellbeing", "Bien-être"],
  ["fashion", "Vêtements et accessoires"],
  ["books", "Librairie"],
  ["home", "Maison"],
  ["family", "Bébé et famille"],
  ["leisure", "Loisirs et sorties"],
];
const KINDS = [
  ["gift", "Cadeau"],
  ["coupon", "Réduction"],
  ["experience", "Expérience bien-être"],
  ["service", "Service"],
];
const BADGES = [
  ["star", "Petite étoile dorée"],
  ["gift", "Petit cadeau"],
  ["halo", "Halo au sol"],
];
const categoryName = (value) => CATEGORIES.find(([id]) => id === value)?.[1] ?? value;
const points = (value) => plural(value, "point");
const saveConfig = (config) => api("/v1/admin/gifts/config", { method: "PUT", body: config });

/** On or off, and what is still missing before opening. */
function stateCard(data, reload) {
  const { config, mailReady, totals } = data;
  const running = data.campaigns.filter(({ status, endsOn }) => status === "published" && endsOn >= inDays(0));
  const missing = [
    running.length ? null : "aucune campagne active : les objets du jardin ne porteront aucun avantage",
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
      disabled: mission.locked,
      title: mission.locked ? "Mission liée à une étape de vie ou à un sujet sensible : points de son type" : null,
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
      "Case vide : la mission suit le réglage de son type, écrit en gris. Zéro : elle ne rapporte aucun point. Les missions liées à une étape de vie ou à un sujet sensible gardent toujours les points de leur type : la partie commerciale ne doit rien savoir de la santé.",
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
        { name: "kind", label: "Nature", type: "select", required: true, options: KINDS },
        {
          name: "cost",
          label: "Prix en points",
          type: "number",
          required: true,
          min: 0,
          max: 100000,
          hint: `Zéro : avoir débloqué l'objet suffit. Au mieux, une patiente gagne ${points(config.dailyMax)} par jour.`,
        },
        {
          name: "mode",
          label: "Codes",
          type: "select",
          required: true,
          options: [
            ["unique", "Un code différent par patiente (conseillé)"],
            ["shared", "Le même code pour toutes, en quantité limitée"],
          ],
        },
        {
          name: "sharedCode",
          label: "Code partagé",
          required: true,
          maxlength: 40,
          hint: "Lettres, chiffres et tirets. Le partenaire doit compter lui-même les utilisations.",
          showIf: (values) => values.mode === "shared",
        },
        {
          name: "quota",
          label: "Quantité",
          type: "number",
          required: true,
          min: 1,
          max: 100000,
          showIf: (values) => values.mode === "shared",
        },
        { name: "showQr", label: "Afficher aussi un QR code, que le partenaire scanne à sa caisse", type: "checkbox" },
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
            mode: offer.sharedCode ? "shared" : "unique",
          }
        : {
            kind: "gift",
            mode: "unique",
            showQr: true,
            startsOn: inDays(0),
            endsOn: inDays(30),
            validUntil: inDays(60),
            cost: 100,
          },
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
            kind: values.kind,
            cost: values.cost,
            sharedCode: values.mode === "shared" ? values.sharedCode : null,
            quota: values.mode === "shared" ? values.quota : null,
            showQr: values.showQr,
            startsOn: values.startsOn,
            endsOn: values.endsOn,
            validUntil: values.validUntil,
          },
        });
        await reload(
          offer
            ? "Offre enregistrée."
            : "Brouillon enregistré. Ajoutez des codes si besoin, publiez, puis liez l'offre à un objet dans « Campagnes du jardin ».",
        );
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
      const states = { free: "libre", given: "donné à une patiente", used: "utilisé", refunded: "annulé, à refuser" };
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

  const confirmUse = (offer) =>
    openForm({
      title: "Valider un code utilisé",
      intro: "Pour un partenaire sans internet : saisissez le code qu'il a accepté. La patiente garde son objet.",
      submitLabel: "Valider l'utilisation",
      fields: [{ name: "code", label: "Code", required: true, minlength: 3, maxlength: 40 }],
      submit: async ({ code }) => {
        await api(`/v1/admin/offers/${offer.id}/redeem`, { method: "POST", body: { code } });
        await reload("Code marqué comme utilisé.");
      },
    });
  const tillKey = (partner) => {
    if (partner.hasTill && !confirm("L'ancienne clé de ce partenaire ne marchera plus. Continuer ?")) return;
    void act(
      async () => {
        const { key } = await api(`/v1/admin/partners/${partner.id}/till-key`, { method: "POST" });
        openView(
          `Clé de caisse : ${partner.name}`,
          el("p", {}, "Notez-la maintenant : elle ne sera plus affichée. Donnez-la au partenaire par un moyen privé."),
          el("p", { class: "key" }, key),
          el("p", {}, "Page à ouvrir à la caisse :"),
          el("p", { class: "break" }, `${location.origin}/caisse/`),
          el(
            "p",
            { class: "muted" },
            "Elle sert seulement à vérifier et valider les codes. Aucune information sur la patiente n'y apparaît.",
          ),
        );
      },
      partner.hasTill ? "Nouvelle clé créée." : "Clé créée.",
    );
  };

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
    if (!offer.campaigns) return ["approved", "Sans objet lié"];
    return ["published", config.enabled ? "Dans le jardin" : "Prête"];
  };

  append(root, [
    el(
      "p",
      { class: "lead" },
      "Une offre n'apparaît dans l'app que liée à un objet du jardin, dans « Campagnes du jardin ».",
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
          offer.sharedCode ? null : button("Ajouter des codes", () => addCodes(offer), "ghost"),
          offer.codes && !offer.sharedCode ? button("Liste pour le partenaire", () => download(offer), "ghost") : null,
          button("Modifier", () => editOffer(offer), "ghost"),
          offer.codes > offer.available && !offer.sharedCode
            ? [
                button("Valider un code", () => confirmUse(offer), "ghost"),
                button("Annuler un cadeau", () => refund(offer), "ghost"),
              ]
            : null,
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
          button(partner.hasTill ? "Nouvelle clé de caisse" : "Clé de caisse", () => tillKey(partner), "ghost"),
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

// ---------------------------------------------------------------- Campaigns: an object and its advantage
const few = (value) => (value === null ? "moins de 5" : String(value));

export async function campaigns(root, reload) {
  const data = await api("/v1/admin/gifts");
  const { objects, offers, config } = data;
  const objectOf = (slug) => objects.find((object) => object.slug === slug);
  const offerOf = (id) => offers.find((offer) => offer.id === id);
  const objectOptions = objects
    .map((object) => [object.slug, `${object.name} (${label("rarity", object.rarity).toLowerCase()})`])
    .sort((a, b) => a[1].localeCompare(b[1], "fr"));

  /** What the patient sees when she touches the object, before and after the goal. */
  const preview = (campaign) => {
    const object = objectOf(campaign.objectSlug);
    const offer = offerOf(campaign.offerId);
    const card = (unlocked) =>
      el(
        "div",
        { class: "phone-card" },
        el("p", { class: "rarity" }, object ? label("rarity", object.rarity) : ""),
        el("h3", {}, object?.name ?? campaign.objectSlug),
        el("p", {}, object?.description ?? ""),
        campaign.points
          ? el(
              "p",
              { class: "gold" },
              `★ ${unlocked ? `${points(campaign.points)} reçus avec cet objet` : `Donne ${points(campaign.points)}`}`,
            )
          : null,
        unlocked ? null : el("p", { class: "muted" }, `Missions terminées : 0 sur ${campaign.goal}`),
        offer
          ? [
              el("p", { class: "partner" }, "Avantage partenaire"),
              el("p", { class: "muted" }, `Contenu sponsorisé par ${offer.partner}`),
              el("strong", {}, offer.texts.fr.title),
              el("p", {}, offer.texts.fr.description),
              offer.texts.fr.conditions
                ? el("p", { class: "muted" }, `Conditions : ${offer.texts.fr.conditions}`)
                : null,
              el("p", { class: "muted" }, offer.cost ? `Coûte ${points(offer.cost)}` : "Compris avec l'objet"),
              unlocked ? el("p", { class: "fake-button" }, "Récupérer l'avantage") : null,
            ]
          : null,
        el("p", { class: "muted" }, "C'est facultatif : l'objet reste à elle dans tous les cas."),
      );
    openView(
      `Aperçu : ${campaign.name}`,
      el(
        "p",
        { class: "muted" },
        "La fiche s'ouvre quand la patiente touche l'objet dans son jardin. L'offre est repliée au départ : elle choisit de la lire.",
      ),
      el(
        "div",
        { class: "phone-pair" },
        el("div", {}, el("p", { class: "muted" }, "Avant l'objectif"), card(false)),
        el("div", {}, el("p", { class: "muted" }, "Objet débloqué, offre ouverte"), card(true)),
      ),
    );
  };

  const edit = (campaign) =>
    openForm({
      title: campaign ? "Modifier la campagne" : "Nouvelle campagne",
      intro:
        "Elle donne un avantage à un objet du jardin. Pendant la campagne, cet objet ne se gagne plus au hasard : toutes les patientes l'obtiennent après le même nombre de missions.",
      fields: [
        {
          name: "name",
          label: "Nom de la campagne",
          required: true,
          minlength: 3,
          maxlength: 80,
          hint: "Pour l'équipe seulement.",
        },
        { name: "objectSlug", label: "Objet du jardin", type: "select", required: true, options: objectOptions },
        {
          name: "offerId",
          label: "Offre du partenaire",
          type: "select",
          options: [
            ["", "Aucune, seulement des points"],
            ...offers
              .filter((offer) => offer.status !== "archived" || offer.id === campaign?.offerId)
              .map((offer) => [offer.id, `${offer.texts.fr.title}, ${offer.partner}`]),
          ],
        },
        {
          name: "points",
          label: "Points donnés avec l'objet",
          type: "number",
          required: true,
          min: 0,
          max: 1000,
          hint: "Donnés une seule fois, au moment où l'objet est débloqué.",
        },
        {
          name: "goal",
          label: "Missions à terminer pendant la campagne",
          type: "number",
          required: true,
          min: 1,
          max: 60,
          hint: "Une patiente peut faire une mission par jour, et trois de plus par semaine.",
        },
        { name: "badge", label: "Marque discrète dans le jardin", type: "select", required: true, options: BADGES },
        { name: "startsOn", label: "Du", type: "date", required: true },
        { name: "endsOn", label: "Au", type: "date", required: true },
      ],
      values: campaign
        ? { ...campaign, offerId: campaign.offerId ?? "" }
        : { points: 0, goal: 5, badge: "star", startsOn: inDays(0), endsOn: inDays(30) },
      submit: async (values) => {
        await api(`/v1/admin/campaigns${campaign ? `/${campaign.id}` : ""}`, {
          method: campaign ? "PUT" : "POST",
          body: { ...values, offerId: values.offerId || null },
        });
        await reload(
          campaign ? "Campagne enregistrée." : "Campagne enregistrée en brouillon. Regardez l'aperçu, puis activez-la.",
        );
      },
    });

  const setStatus = (campaign, status, done) =>
    act(() => api(`/v1/admin/campaigns/${campaign.id}/status`, { method: "POST", body: { status } }), done, reload);
  const stateOf = (campaign) => {
    if (campaign.status === "draft") return ["draft", "Brouillon"];
    if (campaign.status === "paused") return ["archived", "En pause"];
    if (campaign.endsOn < inDays(0)) return ["archived", "Terminée"];
    if (campaign.startsOn > inDays(0)) return ["approved", "Programmée"];
    const offer = offerOf(campaign.offerId);
    if (offer && (!offer.available || offer.status !== "published" || !offer.partnerActive))
      return ["alert", offer.available ? "Offre arrêtée" : "Plus de codes"];
    return ["published", config.enabled ? "Active" : "Prête"];
  };

  append(root, [
    el(
      "p",
      { class: "lead" },
      "Une campagne relie un objet du Jardin secret à des points, à l'offre d'un partenaire, ou aux deux. Quand elle se termine, les patientes gardent l'objet.",
    ),
    stateCard(data, reload),
    el("div", { class: "toolbar" }, el("button", { type: "button", onclick: () => edit() }, "Créer une campagne")),
    table(
      ["Campagne", "Avantage", "Objectif", "Résultats", "État", "Actions"],
      data.campaigns.map((campaign) => {
        const offer = offerOf(campaign.offerId);
        return [
          [
            el("strong", {}, objectOf(campaign.objectSlug)?.name ?? campaign.objectSlug),
            el("div", { class: "muted" }, campaign.name),
            el("div", { class: "muted" }, `${date(campaign.startsOn)} au ${date(campaign.endsOn)}`),
          ],
          [
            campaign.points ? el("div", {}, points(campaign.points)) : null,
            offer ? el("div", {}, `${offer.texts.fr.title}, ${offer.partner}`) : null,
          ],
          plural(campaign.goal, "mission"),
          [
            el("div", {}, `Débloqué : ${few(campaign.unlocked)}`),
            offer
              ? [
                  el("div", {}, `Offre lue : ${few(campaign.viewed)}`),
                  el("div", {}, `Récupérée : ${few(campaign.claimed)}`),
                  el("div", {}, `Utilisée : ${few(campaign.used)}`),
                ]
              : null,
          ],
          badge(...stateOf(campaign)),
          [
            campaign.status === "published"
              ? button(
                  "Mettre en pause",
                  () => setStatus(campaign, "paused", "Campagne en pause. Les objets restent dans les jardins."),
                  "ghost",
                )
              : button("Activer", () => setStatus(campaign, "published", "Campagne activée.")),
            button("Aperçu", () => preview(campaign), "ghost"),
            button("Modifier", () => edit(campaign), "ghost"),
          ],
        ];
      }),
      "Aucune campagne pour l'instant.",
    ),
    el(
      "p",
      { class: "muted" },
      "Les résultats sont des totaux : personne n'est identifié, et un nombre entre 1 et 4 s'affiche « moins de 5 ». « Utilisée » compte les codes validés par le partenaire à sa caisse, ou par l'équipe.",
    ),
  ]);
}
