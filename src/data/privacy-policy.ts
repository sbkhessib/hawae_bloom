/**
 * Privacy policy shown in the app and accepted at sign-up.
 *
 * ⚠️ DRAFT to be reviewed by a lawyer before publication (Tunisian organic law
 * n° 2004-63 on personal data protection and INPDP requirements; GDPR for users
 * in the European Union). Fields between [brackets] must be completed.
 * Changing the content in a way that matters to patients requires a new
 * PRIVACY_POLICY_VERSION: patients are then asked to accept it again.
 */
export const PRIVACY_POLICY_VERSION = "2026-12-30";

export type PolicySection = { title: string; paragraphs: string[] };

export const PRIVACY_POLICY: PolicySection[] = [
  {
    title: "Qui est responsable de vos données ?",
    paragraphs: [
      "L’application Hawae Bloom est éditée par [raison sociale, forme juridique, adresse, numéro d’immatriculation]. Contact pour vos données : [adresse e-mail dédiée].",
    ],
  },
  {
    title: "Quelles données ?",
    paragraphs: [
      "Votre prénom, votre adresse e-mail et un mot de passe (enregistré sous forme chiffrée, jamais en clair).",
      "Des données de santé que vous saisissez : dates de règles, contraception, grossesse, parcours de PMA, symptômes, mesures (poids, tension, glycémie, dosages hormonaux), journaux de grossesse, de post-partum et de ménopause, rappels de médicaments et d’examens, rendez-vous, dossier (groupe sanguin, allergies, antécédents, traitements), notes et documents joints.",
      "Pour le jardin Bloom : votre jardin, vos missions et vos récompenses, et, seulement si vous l’activez, les étapes de vie que vous choisissez (par exemple « grossesse ») pour adapter les missions.",
      "Si les cadeaux sont ouverts dans l’application : vos points et les cadeaux que vous avez choisis, enregistrés sur le serveur du jardin. Le partenaire voit seulement le code que vous lui montrez : nous ne lui donnons ni votre nom, ni votre adresse, ni aucune information de santé. Vos points ne dépendent jamais de vos réponses de santé. Nous comptons combien de fois une offre est ouverte, sans savoir par qui.",
      "Si vous utilisez le carnet bébé ou les outils grossesse : la date de naissance de votre enfant, ses tétées, ses couches et ses vaccins, les mouvements ressentis et les contractions. Comme vos autres données de santé, elles restent uniquement sur ce téléphone.",
      "Si vous utilisez les outils de santé intime : les sujets qui vous préoccupent, vos questions et vos notes pour la consultation, vos articles favoris, et vos notes dans « Le chemin du jasmin ». Ces données restent uniquement sur ce téléphone. Les situations urgentes que vous cochez ne sont jamais enregistrées.",
      "Si vous reliez une montre ou une bague connectée : votre sommeil, votre température de nuit, votre cœur au repos, vos pas et vos dates de règles, lus dans Apple Santé ou Santé Connect avec votre autorisation, donnée par donnée. L’application les affiche sans en garder de copie et sans les envoyer à un serveur, et n’écrit rien dans Apple Santé ou Santé Connect. Si vous créez un résumé PDF pour votre médecin, vous choisissez vous-même le destinataire et l’application d’envoi. Une date de règles n’est ajoutée à votre calendrier que si vous l’acceptez. Vous pouvez arrêter à tout moment dans l’application ou dans les réglages du téléphone.",
    ],
  },
  {
    title: "Pourquoi ?",
    paragraphs: [
      "Uniquement pour vous permettre de suivre votre santé : calendrier, repères, signes d’alerte, rappels et export de votre suivi. Vos données ne sont jamais vendues ni utilisées à des fins publicitaires.",
      "Si vous activez la newsletter dans les réglages, votre adresse e-mail et la langue de l’application servent aussi à vous l’envoyer, par l’intermédiaire d’un prestataire d’envoi d’e-mails. Aucune donnée de santé n’est utilisée. Vous pouvez arrêter à tout moment, dans les réglages ou par le lien présent dans chaque e-mail.",
      "Les données de santé sont des données sensibles : elles ne sont traitées qu’avec votre consentement explicite, que vous pouvez retirer à tout moment en supprimant votre compte.",
      "Si vous oubliez votre mot de passe, votre adresse e-mail sert à vous envoyer un code, par l’intermédiaire d’un prestataire d’envoi d’e-mails.",
    ],
  },
  {
    title: "Où sont-elles conservées ?",
    paragraphs: [
      "Vos données de santé (cycle, grossesse, symptômes, mesures, journaux, rappels, documents) restent uniquement sur ce téléphone, dans une base de données chiffrée dont la clé est protégée par le système (trousseau iOS ou Keystore Android). Elles ne sont envoyées à aucun serveur, ni à HawaeMD, ni à votre équipe de soins.",
      "Le jardin Bloom est enregistré sur un serveur HawaeMD pour ne pas être perdu : votre compte (prénom, adresse e-mail, mot de passe chiffré), votre jardin, vos missions et vos récompenses, et les étapes de vie que vous avez choisi de partager. Aucune date, aucun symptôme ni aucune mesure n’y est envoyé. Les statistiques d’usage sont agrégées et anonymisées, sans service d’analyse tiers.",
      "Les notifications de rappel n’affichent aucun détail de santé sur l’écran verrouillé, sauf si vous l’activez dans les réglages.",
      "Les sauvegardes de votre téléphone (iCloud, Google) peuvent contenir ces données sous forme chiffrée. Ne comptez pas dessus : si vous perdez ce téléphone ou en changez, vos données de santé peuvent être perdues définitivement.",
    ],
  },
  {
    title: "Partage avec votre équipe de soins",
    paragraphs: [
      "Le partage avec une équipe de soins n’est pas encore disponible. Lorsqu’il le sera, il ne se fera qu’avec votre accord, donnée par donnée, et cette politique sera mise à jour avant toute transmission.",
      "Vous pouvez envoyer vous-même un message à votre partenaire : vous choisissez son contenu, l’application d’envoi et la personne. Une fois le message envoyé, il ne dépend plus de Hawae Bloom.",
    ],
  },
  {
    title: "Combien de temps ?",
    paragraphs: [
      "Tant que vous utilisez l’application. Vous pouvez tout supprimer à tout moment depuis Profil › Supprimer mon compte et mes données : la suppression est immédiate et définitive, sur ce téléphone et sur le serveur du jardin Bloom.",
    ],
  },
  {
    title: "Vos droits",
    paragraphs: [
      "Vous pouvez consulter, corriger, exporter (Réglages › Exporter mon suivi en PDF) et supprimer vos données directement dans l’application, et retirer votre consentement en supprimant votre compte.",
      "Pour toute question : [adresse e-mail dédiée]. Vous pouvez aussi saisir l’Instance nationale de protection des données personnelles (INPDP, Tunisie) ou, si vous résidez dans l’Union européenne, l’autorité de protection des données de votre pays.",
    ],
  },
  {
    title: "Information médicale",
    paragraphs: [
      "L’application donne des repères généraux et ne remplace pas un avis médical, une contraception ou une prise en charge d’urgence.",
    ],
  },
];
