/** The partner's till: check a code, then confirm that the advantage was given. */
const STORE = "bloom-till-key";
const $ = (id) => document.getElementById(id);
const date = (value) => new Date(value).toLocaleDateString("fr-FR", { dateStyle: "long" });

const MESSAGES = {
  unknown: "Code inconnu. Vérifiez-le avec la cliente.",
  refunded: "Ce code a été annulé. Ne donnez pas l'avantage.",
  shared: "Code commun à toutes les clientes : il ne se valide pas ici, comptez-le dans votre caisse.",
};

async function ask(path, body) {
  const response = await fetch(`/v1/partner${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      authorization: `Till ${localStorage.getItem(STORE) ?? ""}`,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }).catch(() => null);
  if (!response) throw new Error("Pas de connexion. Rien n'a été validé : réessayez.");
  if (response.status === 401) {
    localStorage.removeItem(STORE);
    show(null);
    throw new Error("Clé de caisse incorrecte.");
  }
  if (response.status === 429) throw new Error("Trop d'essais. Attendez une minute.");
  if (!response.ok) throw new Error("La vérification n'a pas abouti. Réessayez.");
  return response.json();
}

function show(partner) {
  $("key-form").hidden = Boolean(partner);
  $("till").hidden = !partner;
  $("title").textContent = partner ? `Caisse · ${partner}` : "Caisse partenaire";
}

/** Text only: nothing received is ever read as HTML. */
function line(tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

function render(code, answer) {
  const parts = [];
  if (answer.title) parts.push(line("h2", answer.title));
  if (answer.confirmed) parts.push(line("p", "Validé. Vous pouvez donner l'avantage.", "badge published"));
  else if (answer.state === "used")
    parts.push(
      line("p", `Déjà utilisé${answer.usedAt ? ` le ${date(answer.usedAt)}` : ""}. Ne donnez pas l'avantage.`, "error"),
    );
  else if (answer.state === "expired") parts.push(line("p", `Terminé depuis le ${date(answer.validUntil)}.`, "error"));
  else if (answer.state !== "valid") parts.push(line("p", MESSAGES[answer.state], "error"));
  else {
    parts.push(line("p", `Code valable jusqu'au ${date(answer.validUntil)}.`));
    if (answer.conditions) parts.push(line("p", `Conditions : ${answer.conditions}`, "muted"));
    const confirm = line("button", "Valider l'utilisation");
    confirm.type = "button";
    confirm.addEventListener("click", () => {
      confirm.disabled = true;
      run(async () => render(code, await ask("/redeem", { code })));
    });
    parts.push(
      line("p", "Validez au moment où vous donnez l'avantage : un code ne sert qu'une fois.", "muted"),
      confirm,
    );
  }
  $("result").replaceChildren(...parts);
  $("result").className = "phone-card";
}

async function run(action) {
  $("error").textContent = "";
  try {
    await action();
  } catch (error) {
    $("result").replaceChildren();
    $("result").className = "";
    $("error").textContent = error.message;
  }
}

$("key-form").addEventListener("submit", (event) => {
  event.preventDefault();
  localStorage.setItem(STORE, event.target.elements.key.value.trim());
  void run(async () => show((await ask("")).name));
});
$("code-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const code = event.target.elements.code.value.trim();
  void run(async () => render(code, await ask("/check", { code })));
});
$("leave").addEventListener("click", () => {
  localStorage.removeItem(STORE);
  $("result").replaceChildren();
  show(null);
});
if (localStorage.getItem(STORE)) void run(async () => show((await ask("")).name));
