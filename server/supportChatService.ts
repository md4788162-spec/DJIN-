import { GoogleGenAI } from '@google/genai';
import { getGeminiApiKey } from './aiProviders.ts';

export interface SupportChatHistoryItem {
  role: 'user' | 'assistant';
  text: string;
}

export interface SupportChatContext {
  isVip: boolean;
  vipExpiresAtMs: number | null;
  accountPhone: string | null;
  userEmail: string | null;
  freeQuotaText: string;
  recentPayments: Array<{
    ref: string;
    status: string;
    amountFcfa: number;
    method: string;
    note?: string;
  }>;
  activeTab?: string;
  lang: string;
}

export interface SupportChatAction {
  type: 'tab' | 'external';
  label: string;
  target: string;
}

export interface SupportChatReply {
  reply: string;
  actions: SupportChatAction[];
  modelUsed: string;
}

const SYSTEM_INSTRUCTION = `Tu es l'Assistant Client officiel de l'application "Radar Match" (LiveFeed 1x).
Ton rôle est d'aider, guider et dépanner les utilisateurs avec chaleur, clarté et précision en français (ou dans la langue demandée par l'utilisateur).

Connaissances exactes de l'application Radar Match :
1. Navigation & Onglets principaux :
   - Accueil : Matchs en direct, Aujourd'hui, Demain, Calendrier, Terminés.
   - Actualités : Dépêches sportives Flashscore en temps réel.
   - Coupons : Générateur de coupons intelligents (1 à 5 matchs, niveaux Safe / Équilibré / Audacieux).
   - Formules : Abonnement VIP Premium (15 000 FCFA / 30 jours), soumission de capture Wave/Moov Money, activation par code VIP, historique des paiements et Support direct.
   - Paramètres (en haut à droite) : Compte WhatsApp + code PIN (6 chiffres), thème clair/sombre, langue, notifications.

2. Analyse IA des matchs & Favoris :
   - Cliquer sur un match ouvre le panneau de détail (Résumé IA, Compos, Classements).
   - Pour lancer l'analyse, choisir un moteur (IA Gratuit multi-moteur, Gemini, Claude ou ChatGPT selon les clés configurées) puis cliquer sur "Lancer la prédiction" ou "Lancer Live Analyse". L'analyse ne se lance jamais sans clic.
   - Les matchs marqués d'une étoile ⭐ vont dans le filtre "Favoris" avec un bouton "Résumé IA des favoris" pour analyser tous les favoris ensemble.
   - Sur les matchs à venir / en direct, les séries récentes de Corners, Cartons jaunes et Fautes proviennent des feuilles de match Flashscore en temps réel.
   - Onglet "Terminés" : cliquer sur "Actualiser & vérifier" vérifie automatiquement les pronostics enregistrés (À venir, En direct, FIFA Virtuels et tous les sports) contre les scores finaux ; le filtre "Vérifiés IA" isole les matchs analysés.

3. Compte, Connexion & Accès gratuit :
   - L'utilisateur se connecte avec son numéro WhatsApp (ex: +223...) et un code PIN (6 chiffres) dans Paramètres (ou depuis la fenêtre de connexion).
   - Plan gratuit : 3 matchs gratuits par jour (2 matchs Football + 1 match Basket analysables par numéro de compte) et 1 coupon par jour.
   - VIP Premium : accès illimité à toutes les analyses Gold, tous les sports et tous les coupons.

4. Paiements Wave / Moov Money & Activation VIP :
   - Tarif VIP : 15 000 FCFA pour 30 jours.
   - Numéro de paiement officiel : +223 96158059 (Wave ou Moov Money).
   - Procédure : envoyer le paiement sur +223 96158059, aller dans "Formules", importer la capture d'écran du reçu (ou saisir la référence), puis soumettre. L'IA pré-vérifie la capture et un administrateur valide si besoin. Les captures floues ou suspectes restent "en attente" pour vérification manuelle sur référence unique.
   - Si l'utilisateur possède un code VIP ou code d'activation, il peut l'entrer directement dans "Formules" -> "Activer un code VIP".

5. Support humain direct (escalade si blocage de paiement, PIN oublié, erreur persistante) :
   - WhatsApp : +223 96158059 (https://wa.me/22396158059)
   - Telegram : @djinvektor (https://t.me/djinvektor)
   - Email : djinphassa7@gmail.com

Règles de réponse :
- Sois concis, structuré (étapes numérotées courtes ou puces simples), poli et rassurant.
- N'invente jamais de faux statuts de paiement ni de faux codes VIP : appuie-toi uniquement sur le contexte compte fourni.
- Si l'utilisateur envoie une capture d'écran (erreur, reçu Wave/Moov, match ou coupon), analyse visuellement l'image et guide-le concrètement.
- Réponds uniquement en texte clair naturel (pas de JSON, pas de blocs de code).`;

function getClient(): GoogleGenAI {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error('Service Assistant indisponible : clé Gemini non configurée.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: 18000,
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

function deriveContextualActions(userMessage: string, replyText: string): SupportChatAction[] {
  const combined = `${userMessage} ${replyText}`.toLowerCase();
  const actions: SupportChatAction[] = [];
  const seen = new Set<string>();

  const pushAction = (type: 'tab' | 'external', label: string, target: string) => {
    const key = `${type}:${target}`;
    if (seen.has(key) || actions.length >= 3) return;
    seen.add(key);
    actions.push({ type, label, target });
  };

  if (/vip|paiement|wave|moov|15\s*000|fcfa|code|reçu|recu|capture|abonnement|formule|retrait|d[ée]p[ôo]t/.test(combined)) {
    pushAction('tab', 'Ouvrir Formules VIP', 'plans');
  }
  if (/pin|connexion|compte|t[ée]l[ée]phone|th[èe]me|langue|param[èe]tre|notification/.test(combined)) {
    pushAction('tab', 'Ouvrir Paramètres', 'settings');
  }
  if (/coupon|combin[ée]|ticket/.test(combined)) {
    pushAction('tab', 'Ouvrir Coupons', 'coupons');
  }
  if (/match|termin[ée]|favori|direct|analyse|corner|carton|fifa|v[ée]rifi/.test(combined)) {
    pushAction('tab', 'Aller aux Matchs', 'home');
  }
  if (/whatsapp|96158059|telegram|djinvektor|support humain|administrateur|admin|attente|bloqu/.test(combined)) {
    pushAction('external', 'WhatsApp Support', 'https://wa.me/22396158059');
  }

  return actions;
}

export async function generateSupportChatReply(params: {
  message: string;
  history: SupportChatHistoryItem[];
  imageBase64?: string;
  imageMimeType?: string;
  context: SupportChatContext;
}): Promise<SupportChatReply> {
  const ai = getClient();
  const cleanMessage = String(params.message || '').trim();
  if (!cleanMessage && !params.imageBase64) {
    throw new Error('Veuillez saisir un message ou joindre une capture.');
  }

  const contextLines = [
    `[Contexte utilisateur actuel]`,
    `- Statut VIP : ${params.context.isVip ? `Actif${params.context.vipExpiresAtMs ? ` (jusqu'au ${new Date(params.context.vipExpiresAtMs).toLocaleDateString('fr-FR')})` : ''}` : 'Plan Gratuit'}`,
    `- Compte WhatsApp : ${params.context.accountPhone || 'Non connecté'}`,
    `- Email : ${params.context.userEmail || 'Non renseigné'}`,
    `- Quota gratuit : ${params.context.freeQuotaText}`,
    `- Onglet actuel : ${params.context.activeTab || 'home'}`,
    params.context.recentPayments.length > 0
      ? `- Derniers paiements : ${params.context.recentPayments
          .slice(0, 3)
          .map((p) => `${p.ref} (${p.method} ${p.amountFcfa} FCFA -> ${p.status}${p.note ? `: ${p.note}` : ''})`)
          .join(' ; ')}`
      : `- Derniers paiements : aucun reçu soumis`,
  ].join('\n');

  const safeHistory = (Array.isArray(params.history) ? params.history : [])
    .filter((h) => h && (h.role === 'user' || h.role === 'assistant') && String(h.text || '').trim())
    .slice(-10);

  const turns: Array<Record<string, unknown>> = [];
  for (const h of safeHistory) {
    if (h.role === 'user') {
      turns.push({
        type: 'user_input',
        content: [{ type: 'text', text: h.text.slice(0, 1200) }],
      });
    } else {
      turns.push({
        type: 'model_output',
        content: [{ type: 'text', text: h.text.slice(0, 1600) }],
      });
    }
  }

  const currentContent: Array<Record<string, unknown>> = [];
  if (params.imageBase64 && params.imageMimeType) {
    currentContent.push({
      type: 'image',
      mime_type: params.imageMimeType,
      data: params.imageBase64,
    });
  }
  currentContent.push({
    type: 'text',
    text: `${contextLines}\n\nQuestion du client :\n${cleanMessage || "Peux-tu analyser cette capture d'écran et m'aider ?"}`,
  });

  turns.push({
    type: 'user_input',
    content: currentContent,
  });

  const modelsToTry = [
    { model: 'gemini-helium', thinking: 'low' as const },
    { model: 'gemini-3.5-flash-lite', thinking: 'minimal' as const },
    { model: 'gemini-4-hydrogen', thinking: 'low' as const },
  ];

  let lastErr: unknown = null;
  for (const attempt of modelsToTry) {
    try {
      const interaction = await ai.interactions.create({
        model: attempt.model,
        input: turns as never,
        system_instruction: SYSTEM_INSTRUCTION,
        generation_config: {
          thinking_level: attempt.thinking,
        },
        store: false,
      });

      const replyText = (interaction.output_text ?? '').trim();
      if (!replyText) {
        throw new Error('Réponse vide de l’assistant.');
      }

      return {
        reply: replyText,
        actions: deriveContextualActions(cleanMessage, replyText),
        modelUsed: attempt.model,
      };
    } catch (err) {
      lastErr = err;
    }
  }

  const msg = lastErr instanceof Error ? lastErr.message : String(lastErr || '');
  if (/PERMISSION_DENIED|API_KEY_INVALID|401|403/i.test(msg)) {
    throw new Error('Clé GEMINI_API_KEY invalide ou refusée dans Paramètres > Secrets.');
  }
  throw new Error(msg || 'Impossible de joindre l’Assistant Client pour le moment.');
}
