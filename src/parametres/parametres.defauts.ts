// Built-in defaults: identical to the seed of SQL 39 (erp-back/SQL/SAAS_RESTRUCTURE/39_SR39_console_parametres_Subscription.sql).
// Used only while the table does not exist yet. Keep both in step.
export type TypeValeur = "texte" | "entier" | "booleen" | "url" | "email" | "duree_s" | "liste" | "json" | "env";

export interface ParametreDefaut {
  cle: string;
  groupe: string;
  libelle: string;
  description: string | null;
  typeValeur: TypeValeur;
  valeur: string;
  valeurDefaut: string;
  estSecret: boolean;
  modifiable: boolean;
  redemarrageRequis: boolean;
  ordre: number;
}

export const PARAMETRES_DEFAUT: readonly ParametreDefaut[] = [
  {
    "cle": "console.url_publique",
    "groupe": "Console",
    "libelle": "URL publique de la console",
    "description": "Adresse à laquelle les utilisateurs ouvrent la console (liens des e-mails).",
    "typeValeur": "url",
    "valeur": "http://localhost:8020",
    "valeurDefaut": "http://localhost:8020",
    "estSecret": false,
    "modifiable": true,
    "redemarrageRequis": false,
    "ordre": 10
  },
  {
    "cle": "console.origines_cors",
    "groupe": "Console",
    "libelle": "Origines autorisées (CORS)",
    "description": "Liste séparée par des virgules des origines qui peuvent appeler l'API de la console.",
    "typeValeur": "liste",
    "valeur": "http://localhost:8020",
    "valeurDefaut": "http://localhost:8020",
    "estSecret": false,
    "modifiable": true,
    "redemarrageRequis": true,
    "ordre": 20
  },
  {
    "cle": "console.fuseau_horaire",
    "groupe": "Console",
    "libelle": "Fuseau horaire",
    "description": "Fuseau utilisé pour l'affichage des dates.",
    "typeValeur": "texte",
    "valeur": "Africa/Tunis",
    "valeurDefaut": "Africa/Tunis",
    "estSecret": false,
    "modifiable": true,
    "redemarrageRequis": false,
    "ordre": 30
  },
  {
    "cle": "auth.jwt_emetteur",
    "groupe": "Authentification",
    "libelle": "Émetteur des jetons",
    "description": "Valeur « iss » des jetons de la console. Distincte de l'émetteur d'AxiaERP.",
    "typeValeur": "texte",
    "valeur": "axia-saas-console",
    "valeurDefaut": "axia-saas-console",
    "estSecret": false,
    "modifiable": true,
    "redemarrageRequis": true,
    "ordre": 10
  },
  {
    "cle": "auth.jwt_audience",
    "groupe": "Authentification",
    "libelle": "Audience des jetons",
    "description": "Valeur « aud » des jetons de la console.",
    "typeValeur": "texte",
    "valeur": "axia-saas-console",
    "valeurDefaut": "axia-saas-console",
    "estSecret": false,
    "modifiable": true,
    "redemarrageRequis": true,
    "ordre": 20
  },
  {
    "cle": "auth.duree_jeton_acces_s",
    "groupe": "Authentification",
    "libelle": "Durée du jeton d'accès",
    "description": "En secondes.",
    "typeValeur": "duree_s",
    "valeur": "900",
    "valeurDefaut": "900",
    "estSecret": false,
    "modifiable": true,
    "redemarrageRequis": false,
    "ordre": 30
  },
  {
    "cle": "auth.duree_jeton_renouvellement_s",
    "groupe": "Authentification",
    "libelle": "Durée du jeton de renouvellement",
    "description": "En secondes.",
    "typeValeur": "duree_s",
    "valeur": "604800",
    "valeurDefaut": "604800",
    "estSecret": false,
    "modifiable": true,
    "redemarrageRequis": false,
    "ordre": 40
  },
  {
    "cle": "auth.cle_signature_env",
    "groupe": "Authentification",
    "libelle": "Variable de la clé de signature",
    "description": "Nom de la variable d'environnement qui contient la clé de signature des jetons.",
    "typeValeur": "env",
    "valeur": "CONSOLE_JWT_SECRET",
    "valeurDefaut": "CONSOLE_JWT_SECRET",
    "estSecret": true,
    "modifiable": false,
    "redemarrageRequis": true,
    "ordre": 50
  },
  {
    "cle": "auth.tentatives_max",
    "groupe": "Authentification",
    "libelle": "Tentatives de connexion avant blocage",
    "description": "Nombre d'échecs avant blocage temporaire.",
    "typeValeur": "entier",
    "valeur": "5",
    "valeurDefaut": "5",
    "estSecret": false,
    "modifiable": true,
    "redemarrageRequis": false,
    "ordre": 60
  },
  {
    "cle": "auth.duree_blocage_s",
    "groupe": "Authentification",
    "libelle": "Durée du blocage",
    "description": "En secondes.",
    "typeValeur": "duree_s",
    "valeur": "900",
    "valeurDefaut": "900",
    "estSecret": false,
    "modifiable": true,
    "redemarrageRequis": false,
    "ordre": 70
  },
  {
    "cle": "axiaerp.url_front",
    "groupe": "AxiaERP",
    "libelle": "URL du front AxiaERP",
    "description": "Adresse d'AxiaERP donnée aux sociétés provisionnées.",
    "typeValeur": "url",
    "valeur": "http://localhost:3000",
    "valeurDefaut": "http://localhost:3000",
    "estSecret": false,
    "modifiable": true,
    "redemarrageRequis": false,
    "ordre": 10
  },
  {
    "cle": "axiaerp.url_api_authentification",
    "groupe": "AxiaERP",
    "libelle": "URL de l'API Authentification",
    "description": "Utilisée par la synchronisation des droits.",
    "typeValeur": "url",
    "valeur": "http://localhost:5001",
    "valeurDefaut": "http://localhost:5001",
    "estSecret": false,
    "modifiable": true,
    "redemarrageRequis": false,
    "ordre": 20
  },
  {
    "cle": "axiaerp.url_api_structure",
    "groupe": "AxiaERP",
    "libelle": "URL de l'API Structure",
    "description": "Utilisée par la synchronisation des référentiels.",
    "typeValeur": "url",
    "valeur": "http://localhost:5002",
    "valeurDefaut": "http://localhost:5002",
    "estSecret": false,
    "modifiable": true,
    "redemarrageRequis": false,
    "ordre": 30
  },
  {
    "cle": "axiaerp.delai_appel_s",
    "groupe": "AxiaERP",
    "libelle": "Délai d'appel des API",
    "description": "En secondes, avant abandon d'un appel.",
    "typeValeur": "duree_s",
    "valeur": "30",
    "valeurDefaut": "30",
    "estSecret": false,
    "modifiable": true,
    "redemarrageRequis": false,
    "ordre": 40
  },
  {
    "cle": "smtp.hote",
    "groupe": "Messagerie",
    "libelle": "Serveur SMTP",
    "description": null,
    "typeValeur": "texte",
    "valeur": "",
    "valeurDefaut": "",
    "estSecret": false,
    "modifiable": true,
    "redemarrageRequis": false,
    "ordre": 10
  },
  {
    "cle": "smtp.port",
    "groupe": "Messagerie",
    "libelle": "Port SMTP",
    "description": null,
    "typeValeur": "entier",
    "valeur": "587",
    "valeurDefaut": "587",
    "estSecret": false,
    "modifiable": true,
    "redemarrageRequis": false,
    "ordre": 20
  },
  {
    "cle": "smtp.securite",
    "groupe": "Messagerie",
    "libelle": "Sécurité SMTP",
    "description": "aucune, starttls ou ssl.",
    "typeValeur": "texte",
    "valeur": "starttls",
    "valeurDefaut": "starttls",
    "estSecret": false,
    "modifiable": true,
    "redemarrageRequis": false,
    "ordre": 30
  },
  {
    "cle": "smtp.utilisateur",
    "groupe": "Messagerie",
    "libelle": "Utilisateur SMTP",
    "description": null,
    "typeValeur": "texte",
    "valeur": "",
    "valeurDefaut": "",
    "estSecret": false,
    "modifiable": true,
    "redemarrageRequis": false,
    "ordre": 40
  },
  {
    "cle": "smtp.mot_de_passe_env",
    "groupe": "Messagerie",
    "libelle": "Variable du mot de passe SMTP",
    "description": "Nom de la variable d'environnement qui contient le mot de passe SMTP.",
    "typeValeur": "env",
    "valeur": "CONSOLE_SMTP_PASSWORD",
    "valeurDefaut": "CONSOLE_SMTP_PASSWORD",
    "estSecret": true,
    "modifiable": false,
    "redemarrageRequis": false,
    "ordre": 50
  },
  {
    "cle": "smtp.expediteur",
    "groupe": "Messagerie",
    "libelle": "Adresse d'expédition",
    "description": null,
    "typeValeur": "email",
    "valeur": "",
    "valeurDefaut": "",
    "estSecret": false,
    "modifiable": true,
    "redemarrageRequis": false,
    "ordre": 60
  },
  {
    "cle": "smtp.nom_expediteur",
    "groupe": "Messagerie",
    "libelle": "Nom d'expédition",
    "description": null,
    "typeValeur": "texte",
    "valeur": "Axia ERP",
    "valeurDefaut": "Axia ERP",
    "estSecret": false,
    "modifiable": true,
    "redemarrageRequis": false,
    "ordre": 70
  },
  {
    "cle": "provisionnement.verrou_consultatif",
    "groupe": "Provisionnement",
    "libelle": "Clé du verrou consultatif",
    "description": "Partagée avec SubscriptionAPI (.NET) tant que les deux coexistent. Ne pas changer sans changer .NET.",
    "typeValeur": "entier",
    "valeur": "842115",
    "valeurDefaut": "842115",
    "estSecret": false,
    "modifiable": false,
    "redemarrageRequis": true,
    "ordre": 10
  },
  {
    "cle": "provisionnement.tentatives_max",
    "groupe": "Provisionnement",
    "libelle": "Tentatives par étape",
    "description": "Nombre d'essais d'une étape avant échec.",
    "typeValeur": "entier",
    "valeur": "3",
    "valeurDefaut": "3",
    "estSecret": false,
    "modifiable": true,
    "redemarrageRequis": false,
    "ordre": 20
  },
  {
    "cle": "provisionnement.intervalle_s",
    "groupe": "Provisionnement",
    "libelle": "Intervalle entre tentatives",
    "description": "En secondes.",
    "typeValeur": "duree_s",
    "valeur": "30",
    "valeurDefaut": "30",
    "estSecret": false,
    "modifiable": true,
    "redemarrageRequis": false,
    "ordre": 30
  },
  {
    "cle": "provisionnement.travaux_paralleles",
    "groupe": "Provisionnement",
    "libelle": "Travaux en parallèle",
    "description": "Nombre de provisionnements traités en même temps.",
    "typeValeur": "entier",
    "valeur": "1",
    "valeurDefaut": "1",
    "estSecret": false,
    "modifiable": true,
    "redemarrageRequis": true,
    "ordre": 40
  },
  {
    "cle": "cache.duree_catalogue_s",
    "groupe": "Cache",
    "libelle": "Durée du cache du catalogue",
    "description": "En secondes.",
    "typeValeur": "duree_s",
    "valeur": "300",
    "valeurDefaut": "300",
    "estSecret": false,
    "modifiable": true,
    "redemarrageRequis": false,
    "ordre": 10
  },
  {
    "cle": "cache.duree_parametres_s",
    "groupe": "Cache",
    "libelle": "Durée du cache des paramètres",
    "description": "En secondes. Une modification depuis la console vide le cache aussitôt.",
    "typeValeur": "duree_s",
    "valeur": "60",
    "valeurDefaut": "60",
    "estSecret": false,
    "modifiable": true,
    "redemarrageRequis": false,
    "ordre": 20
  }
];
