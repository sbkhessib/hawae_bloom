// Hawae Bloom — administration dashboard: sign-in and navigation.
import { $, api, el, endSession, label, say, startSession, state } from "./core.js";
import { openForm } from "./forms.js";
import { announcements, newsletter } from "./page-communication.js";
import { contents } from "./page-contents.js";
import { garden, missions } from "./page-game.js";
import { campaigns, gifts, missionPoints } from "./page-gifts.js";
import { audit, contact, patients, team } from "./page-manage.js";
import { overview } from "./page-overview.js";

const PAGES = {
  overview: { title: "Vue d'ensemble", render: overview },
  announcements: { title: "Informations", render: announcements, admin: true, group: "Communication" },
  newsletter: { title: "Newsletter", render: newsletter, admin: true, group: "Communication" },
  contents: { title: "Fiches médicales", render: contents, group: "Contenu de l'app" },
  missions: { title: "Missions", render: missions, group: "Contenu de l'app" },
  garden: { title: "Jardin", render: garden, group: "Contenu de l'app" },
  campaigns: { title: "Campagnes du jardin", render: campaigns, admin: true, group: "Points et cadeaux" },
  points: { title: "Points des missions", render: missionPoints, admin: true, group: "Points et cadeaux" },
  gifts: { title: "Partenaires et offres", render: gifts, admin: true, group: "Points et cadeaux" },
  patients: { title: "Comptes patientes", render: patients, admin: true, group: "Gestion" },
  team: { title: "Équipe", render: team, admin: true, group: "Gestion" },
  contact: { title: "Coordonnées", render: contact, admin: true, group: "Gestion" },
  audit: { title: "Journal", render: audit, admin: true, group: "Gestion" },
};
const allowed = (page) => !page.admin || state.role === "admin";

/** Runs a step of the sign-in; the message appears under the form. */
async function attempt(form, step) {
  const send = form.querySelector('[type="submit"]');
  $("#login-error").textContent = "";
  send.disabled = true;
  try {
    await step();
  } catch (error) {
    $("#login-error").textContent = error.message;
  } finally {
    send.disabled = false;
  }
}

$("#login-form").addEventListener("submit", (event) => {
  event.preventDefault();
  void attempt(event.target, async () => {
    const form = new FormData(event.target);
    const result = await api("/v1/auth/login", {
      method: "POST",
      body: { email: form.get("email"), password: form.get("password") },
    });
    if (result.user.role === "patient") throw new Error("Ce compte n'a pas accès à l'administration.");
    startSession(result);
    state.lastActivity = Date.now();
    const { enabled } = await api("/v1/me/two-factor");
    const setup = enabled ? null : await api("/v1/me/two-factor/setup", { method: "POST" });
    event.target.reset();
    askCode(result.user, setup);
  });
});

/** Second step: the 6-digit code, after setting up the phone the first time. */
function askCode(user, setup) {
  const code = el("input", {
    name: "code",
    required: true,
    minlength: 6,
    maxlength: 40,
    autocomplete: "one-time-code",
    inputmode: setup ? "numeric" : "text",
  });
  const form = el(
    "form",
    {
      onsubmit: (event) => {
        event.preventDefault();
        void attempt(form, async () => {
          const result = await api("/v1/me/two-factor/verify", { method: "POST", body: { code: code.value } });
          startSession(result);
          if (result.recoveryCodes) showRecovery(user, result.recoveryCodes);
          else await enter(user);
        }).then(() => code.select());
      },
    },
    setup
      ? [
          el("h2", {}, "Protégez votre accès"),
          el(
            "ol",
            {},
            el(
              "li",
              {},
              "Installez une app d'authentification sur votre téléphone : Google Authenticator, Microsoft Authenticator ou 2FAS.",
            ),
            el("li", {}, "Dans cette app, ajoutez un compte et scannez ce code."),
            el("li", {}, "Écrivez ci-dessous le code à 6 chiffres affiché."),
          ),
          el("img", {
            class: "qr",
            alt: "Code à scanner avec votre app d'authentification",
            src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(setup.qr)}`,
          }),
          el(
            "details",
            {},
            el("summary", {}, "Je ne peux pas scanner"),
            el("p", {}, "Saisissez cette clé dans l'app :"),
            el("p", { class: "key" }, setup.key.match(/.{4}/g).join(" ")),
          ),
        ]
      : [
          el("h2", {}, "Code de sécurité"),
          el(
            "p",
            { class: "muted" },
            "Ouvrez l'app d'authentification de votre téléphone. Téléphone perdu ? Écrivez un de vos codes de secours.",
          ),
        ],
    el("label", {}, "Code à 6 chiffres", code),
    el("button", { type: "submit" }, "Continuer"),
    el("button", { type: "button", class: "link", onclick: () => endSession("") }, "Revenir à la connexion"),
  );
  $("#login-form").hidden = true;
  $("#second-factor").hidden = false;
  $("#second-factor").replaceChildren(form);
  code.focus();
}

/** Shown once: the only way in if the phone is lost. */
function showRecovery(user, codes) {
  const form = el(
    "form",
    {
      onsubmit: (event) => {
        event.preventDefault();
        void attempt(form, () => enter(user));
      },
    },
    el("h2", {}, "Vos codes de secours"),
    el(
      "p",
      {},
      "Notez-les sur papier et gardez-les en lieu sûr, loin de votre téléphone. Chacun marche une seule fois, si vous perdez votre téléphone. Ils ne seront plus jamais affichés.",
    ),
    el(
      "ul",
      { class: "codes" },
      codes.map((value) => el("li", {}, value)),
    ),
    el(
      "label",
      { class: "check" },
      el("input", { type: "checkbox", required: true }),
      "J'ai noté mes codes de secours.",
    ),
    el("button", { type: "submit" }, "Entrer dans le tableau de bord"),
  );
  $("#second-factor").replaceChildren(form);
}

async function enter(user) {
  Object.assign(state, { role: user.role, userId: user.id, lastActivity: Date.now() });
  state.meta = await api("/v1/admin/meta");
  $("#who").textContent = user.firstName;
  $("#role").textContent = label("role", user.role);
  $("#second-factor").replaceChildren();
  $("#login").hidden = true;
  $("#app").hidden = false;
  buildNav();
  await open();
}

$("#logout").addEventListener("click", async () => {
  if (state.refreshToken)
    await api("/v1/auth/logout", { method: "POST", body: { refreshToken: state.refreshToken } }).catch(() => undefined);
  endSession("Session fermée.");
});

$("#password").addEventListener("click", () =>
  openForm({
    title: "Changer mon mot de passe",
    intro: "Vos autres sessions seront fermées.",
    fields: [
      { name: "current", label: "Mot de passe actuel", type: "password", required: true },
      {
        name: "next",
        label: "Nouveau mot de passe",
        type: "password",
        required: true,
        minlength: 12,
        hint: "12 caractères minimum.",
      },
      { name: "again", label: "Nouveau mot de passe, encore une fois", type: "password", required: true },
    ],
    submit: async ({ current, next, again }) => {
      if (next !== again) throw new Error("Les deux nouveaux mots de passe sont différents.");
      startSession(await api("/v1/me/password", { method: "PUT", body: { current, next } }));
      say("Mot de passe changé.");
    },
  }),
);

function buildNav() {
  const visible = Object.entries(PAGES).filter(([, page]) => allowed(page));
  const groups = Map.groupBy(visible, ([, page]) => page.group ?? "");
  $("#nav").replaceChildren(
    ...[...groups].map(([group, pages]) =>
      el(
        "div",
        { class: "nav-group" },
        group ? el("p", {}, group) : null,
        pages.map(([id, page]) => el("a", { href: `#${id}`, "data-page": id }, page.title)),
      ),
    ),
  );
}

const menu = $("#menu");
const toggleMenu = (shown) => {
  $("#app").classList.toggle("menu-open", shown);
  menu.setAttribute("aria-expanded", String(shown));
};
menu.addEventListener("click", () => toggleMenu(menu.getAttribute("aria-expanded") !== "true"));

let opening = 0;
async function open(message = "") {
  if (!state.token) return;
  const turn = ++opening;
  const id = location.hash.slice(1);
  const current = PAGES[id] && allowed(PAGES[id]) ? id : "overview";
  document.querySelectorAll("[data-page]").forEach((link) => {
    if (link.dataset.page === current) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  const page = PAGES[current];
  $("#page-title").textContent = page.title;
  document.title = `${page.title} · Hawae Bloom`;
  const root = el("div");
  try {
    await page.render(root, open);
    // Another page was opened while this one was loading.
    if (turn !== opening) return;
    $("#page").replaceChildren(root);
    say(message);
  } catch (error) {
    if (turn === opening) {
      $("#page").replaceChildren();
      say(error.message, true);
    }
  }
}

window.addEventListener("hashchange", () => {
  toggleMenu(false);
  void open().then(() => {
    window.scrollTo(0, 0);
    $("#page-title").focus();
  });
});
