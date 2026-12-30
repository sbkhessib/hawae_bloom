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

/** Read on the device itself: no picture is kept nor sent. */
let stream = null;
let reader = null;
let session = 0;

const loadReader = () =>
  (reader ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "/caisse/jsqr.js";
    script.onload = () => resolve(window.jsQR);
    script.onerror = () => {
      reader = null;
      reject(new Error("Le lecteur ne s'est pas chargé. Réessayez, ou tapez le code."));
    };
    document.head.append(script);
  }));

function stopCamera() {
  session += 1;
  stream?.getTracks().forEach((track) => track.stop());
  stream = null;
  $("video").srcObject = null;
  $("camera").hidden = true;
  $("scan").hidden = false;
}

async function startCamera() {
  stopCamera();
  const current = session;
  $("result").replaceChildren();
  $("result").className = "";
  if (!navigator.mediaDevices?.getUserMedia)
    throw new Error("Cet appareil ne permet pas de scanner ici. Tapez le code.");
  $("scan").hidden = true;
  let opened = null;
  let decode;
  try {
    decode = await loadReader();
    opened = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
  } catch (error) {
    $("scan").hidden = false;
    if (error.name === "NotAllowedError")
      throw new Error("L'appareil photo est refusé. Autorisez-le dans le navigateur, ou tapez le code.");
    if (error.name === "NotFoundError") throw new Error("Aucun appareil photo trouvé. Tapez le code.");
    throw error.name === "Error" ? error : new Error("L'appareil photo ne répond pas. Tapez le code.");
  }
  // Stopped while the browser was asking for the permission.
  if (current !== session) return opened.getTracks().forEach((track) => track.stop());
  stream = opened;
  const video = $("video");
  $("camera").hidden = false;
  video.srcObject = stream;
  await video.play();
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  let small = false;
  const look = () => {
    if (current !== session) return;
    if (video.videoWidth) {
      // Two sizes in turn: a small one is quick and hides the grain of a poor camera, a larger one reads from further away.
      small = !small;
      const scale = Math.min(1, (small ? 400 : 720) / Math.max(video.videoWidth, video.videoHeight));
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const image = context.getImageData(0, 0, canvas.width, canvas.height);
      const code = decode(image.data, image.width, image.height)?.data.trim() ?? "";
      if (/^[A-Za-z0-9-]{3,40}$/.test(code)) {
        stopCamera();
        $("code-form").elements.code.value = code;
        // Scanning only checks: giving the advantage is still confirmed by hand.
        void run(async () => render(code, await ask("/check", { code })));
        return;
      }
    }
    setTimeout(look, 150);
  };
  look();
}

$("scan").addEventListener("click", () => void run(startCamera));
$("stop").addEventListener("click", stopCamera);
document.addEventListener("visibilitychange", () => document.hidden && stopCamera());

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
  stopCamera();
  localStorage.removeItem(STORE);
  $("result").replaceChildren();
  show(null);
});
if (localStorage.getItem(STORE)) void run(async () => show((await ask("")).name));
