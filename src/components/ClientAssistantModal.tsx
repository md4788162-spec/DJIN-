import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bot,
  ExternalLink,
  Loader2,
  Paperclip,
  RotateCcw,
  Send,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { parseJsonSafe } from '../lib/safeFetchJson';
import type { PrimaryTab } from '../types/radarMatch';

interface SupportChatAction {
  type: 'tab' | 'external';
  label: string;
  target: string;
}

interface ChatMessageItem {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timeLabel: string;
  imagePreview?: string;
  actions?: SupportChatAction[];
  isError?: boolean;
}

interface ClientAssistantModalProps {
  open: boolean;
  onClose: () => void;
  onNavigateTab: (tab: PrimaryTab) => void;
  activeTab: PrimaryTab;
  lang: string;
  authToken: string | null;
  adminToken?: string | null;
  vipToken: string | null;
  phoneToken?: string | null;
  accountPhone?: string | null;
  clientId: string;
}

const STORAGE_KEY = 'radar_support_chat_v1';

const QUICK_TOPICS: Array<{ label: string; prompt: string; badge?: string }> = [
  {
    label: 'Problèmes de connexion & PIN',
    prompt: "J'ai un problème de connexion ou de code PIN sur mon compte, comment le résoudre ?",
  },
  {
    label: 'Nos offres VIP & Top Gold',
    prompt: "Quelles sont les offres d'abonnement VIP Premium et ce que contient Top Gold ?",
  },
  {
    label: 'Paiements Wave / Moov & Activation',
    prompt: 'Comment effectuer un paiement Wave ou Moov Money et activer mon compte VIP ?',
  },
  {
    label: 'Analyser un match & Vérifier résultats',
    prompt: 'Comment lancer une analyse IA, utiliser les favoris et vérifier les matchs terminés ?',
  },
  {
    label: 'Vérifier mon coupon / Aide technique',
    prompt: 'Comment générer un coupon ou signaler un problème technique sur un match ?',
    badge: 'AIDE',
  },
];

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

function loadSavedMessages(): ChatMessageItem[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ChatMessageItem[]).slice(-30) : [];
  } catch {
    return [];
  }
}

export function ClientAssistantModal({
  open,
  onClose,
  onNavigateTab,
  activeTab,
  lang,
  authToken,
  adminToken,
  vipToken,
  phoneToken,
  accountPhone,
  clientId,
}: ClientAssistantModalProps) {
  const [messages, setMessages] = useState<ChatMessageItem[]>(() => loadSavedMessages());
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [attachedImage, setAttachedImage] = useState<{ dataUrl: string; name: string } | null>(null);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [lastFailedPayload, setLastFailedPayload] = useState<{
    text: string;
    imageDataUrl?: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scrollBottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(
          messages.slice(-30).map((m) => ({
            ...m,
            // Do not store heavy base64 thumbnails in localStorage
            imagePreview: undefined,
          }))
        )
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [messages]);

  useEffect(() => {
    if (!open) return;
    scrollBottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [open, messages, sending]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, [open]);

  if (!open) return null;

  const speakText = (text: string) => {
    if (!voiceEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text.replace(/[*#`_]/g, ' '));
      utter.lang = 'fr-FR';
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore speech errors
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setAttachError(null);
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
      setAttachError('Format supporté : PNG, JPG ou WEBP uniquement.');
      return;
    }
    if (file.size > 3.5 * 1024 * 1024) {
      setAttachError('Image trop volumineuse (max 3,5 Mo).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAttachedImage({ dataUrl: reader.result, name: file.name });
      }
    };
    reader.readAsDataURL(file);
  };

  const sendMessage = async (overrideText?: string, retryImageDataUrl?: string) => {
    const cleanText = (overrideText ?? inputText).trim();
    const imgDataUrl = retryImageDataUrl ?? attachedImage?.dataUrl;
    if ((!cleanText && !imgDataUrl) || sending) return;

    const userMsg: ChatMessageItem = {
      id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      text: cleanText || "Capture d'écran envoyée pour assistance",
      timeLabel: nowTimeLabel(),
      imagePreview: imgDataUrl,
    };

    const historySnapshot = messages
      .filter((m) => !m.isError)
      .slice(-10)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    if (!overrideText) setInputText('');
    if (!retryImageDataUrl) setAttachedImage(null);
    setAttachError(null);
    setLastFailedPayload(null);
    setSending(true);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-client-id': clientId,
      };
      if (authToken) headers['x-auth-token'] = authToken;
      if (adminToken) headers['x-admin-token'] = adminToken;
      if (vipToken) headers['x-vip-token'] = vipToken;
      if (phoneToken) headers['x-phone-token'] = phoneToken;
      if (accountPhone) headers['x-phone-account'] = accountPhone;

      const res = await fetch('/api/support/chat', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          message: cleanText,
          history: historySnapshot,
          imageDataUrl: imgDataUrl,
          activeTab,
          lang,
        }),
      });

      const json = await parseJsonSafe<{
        reply?: string;
        actions?: SupportChatAction[];
        error?: string;
      }>(res);

      if (!res.ok || !json?.reply) {
        throw new Error(json?.error || `Erreur serveur (HTTP ${res.status})`);
      }

      const botMsg: ChatMessageItem = {
        id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'assistant',
        text: json.reply,
        timeLabel: nowTimeLabel(),
        actions: Array.isArray(json.actions) ? json.actions : [],
      };
      setMessages((prev) => [...prev, botMsg]);
      speakText(json.reply);
    } catch (err) {
      const errMsgText = err instanceof Error ? err.message : "Impossible de contacter l'assistant.";
      setLastFailedPayload({ text: cleanText, imageDataUrl: imgDataUrl });
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          text: errMsgText,
          timeLabel: nowTimeLabel(),
          isError: true,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleActionClick = (action: SupportChatAction) => {
    if (action.type === 'tab') {
      const allowedTabs = new Set<PrimaryTab>([
        'home',
        'news',
        'vip',
        'coupons',
        'plans',
        'settings',
      ]);
      if (allowedTabs.has(action.target as PrimaryTab)) {
        onNavigateTab(action.target as PrimaryTab);
        onClose();
      }
      return;
    }
    if (action.type === 'external' && /^https?:\/\//i.test(action.target)) {
      const a = document.createElement('a');
      a.href = action.target;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.click();
    }
  };

  const handleResetChat = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setMessages([]);
    setLastFailedPayload(null);
    setAttachError(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/70 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Assistance client Radar Match"
    >
      <div
        className="w-full max-w-md h-full bg-[#EEF2F7] dark:bg-[#060E1E] border-l border-blue-100 dark:border-blue-500/20 flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header bar modeled on clean Assistance client screen */}
        <header className="px-3.5 py-3 bg-white dark:bg-[#0B172E] border-b border-slate-200/80 dark:border-blue-500/20 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer l'assistance client"
            className="w-9 h-9 inline-flex items-center justify-center rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <div className="text-center min-w-0">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white truncate">
              Assistance client
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              Guide Radar Match · Aide &amp; Support
            </p>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                const next = !voiceEnabled;
                setVoiceEnabled(next);
                if (!next && typeof window !== 'undefined' && 'speechSynthesis' in window) {
                  window.speechSynthesis.cancel();
                }
              }}
              aria-label={voiceEnabled ? 'Couper la lecture vocale' : 'Activer la lecture vocale'}
              title={voiceEnabled ? 'Voix activée' : 'Activer lecture vocale'}
              className={`w-9 h-9 inline-flex items-center justify-center rounded-xl transition-colors ${
                voiceEnabled
                  ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10'
              }`}
            >
              {voiceEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleResetChat}
                aria-label="Nouvelle discussion"
                title="Réinitialiser la discussion"
                className="w-9 h-9 inline-flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}
          </div>
        </header>

        {/* Scrollable Chat Viewport */}
        <div className="flex-1 overflow-y-auto px-3.5 py-4 space-y-4">
          <div className="flex justify-center">
            <span className="px-3 py-1 rounded-full bg-slate-200/90 dark:bg-[#0F203D] text-[11px] font-medium text-slate-600 dark:text-slate-300">
              Aujourd&apos;hui
            </span>
          </div>

          {/* Bot Welcome Card with Quick Topics (modeled after screenshot) */}
          <div className="flex items-end gap-2">
            <div
              className="w-8 h-8 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shrink-0 shadow-xs"
              aria-hidden="true"
            >
              <Bot className="w-4 h-4" />
            </div>

            <div className="flex-1 rounded-2xl rounded-bl-sm bg-white dark:bg-[#0B172E] border border-slate-200/80 dark:border-blue-500/20 p-4 shadow-xs space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-amber-600 dark:text-amber-400">
                  Assistant
                </span>
                <span className="px-2 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[10px] font-extrabold tracking-wide">
                  BOT
                </span>
              </div>

              <p className="text-sm text-slate-800 dark:text-slate-100 leading-relaxed">
                Bonjour ! Je suis votre assistant virtuel Radar Match, et je suis ravi de pouvoir vous guider et résoudre vos questions.
              </p>

              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Choisissez le sujet sur lequel vous souhaitez en savoir plus :
              </p>

              <div className="space-y-2">
                {QUICK_TOPICS.map((topic, tIdx) => (
                  <button
                    key={`${topic.label}-${tIdx}`}
                    type="button"
                    disabled={sending}
                    onClick={() => void sendMessage(topic.prompt)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#FBF4DE] hover:bg-[#F7EAC2] dark:bg-[#112240] dark:hover:bg-[#162C52] border border-amber-300/60 dark:border-amber-400/30 text-amber-800 dark:text-amber-300 text-xs sm:text-[13px] font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 text-center"
                  >
                    <span>{topic.label}</span>
                    {topic.badge && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-400/90 text-slate-950 text-[9px] font-extrabold">
                        {topic.badge}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Conversation Messages */}
          {messages.map((msg, mIdx) => {
            if (msg.role === 'user') {
              return (
                <div key={`${msg.id}-${mIdx}`} className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-blue-600 dark:bg-blue-500 text-white px-3.5 py-2.5 shadow-xs space-y-2">
                    {msg.imagePreview && (
                      <img
                        src={msg.imagePreview}
                        alt="Capture jointe"
                        className="max-h-40 rounded-lg object-cover border border-white/20"
                      />
                    )}
                    <p className="text-xs sm:text-sm whitespace-pre-wrap leading-relaxed">
                      {msg.text}
                    </p>
                    <div className="text-[10px] text-blue-100 text-right font-mono tabular-nums">
                      {msg.timeLabel}
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <div key={`${msg.id}-${mIdx}`} className="flex items-end gap-2">
                <div
                  className="w-8 h-8 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shrink-0 shadow-xs"
                  aria-hidden="true"
                >
                  <Bot className="w-4 h-4" />
                </div>
                <div
                  className={`max-w-[86%] rounded-2xl rounded-bl-sm px-3.5 py-3 shadow-xs space-y-2.5 border ${
                    msg.isError
                      ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-300'
                      : 'bg-white dark:bg-[#0B172E] border-slate-200/80 dark:border-blue-500/20 text-slate-800 dark:text-slate-100'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400">
                      Assistant
                    </span>
                    <span className="text-[10px] font-mono tabular-nums text-slate-400">
                      {msg.timeLabel}
                    </span>
                  </div>

                  <p className="text-xs sm:text-[13px] whitespace-pre-wrap leading-relaxed">
                    {msg.text}
                  </p>

                  {msg.isError && lastFailedPayload && mIdx === messages.length - 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        void sendMessage(lastFailedPayload.text, lastFailedPayload.imageDataUrl)
                      }
                      className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-500"
                    >
                      Réessayer
                    </button>
                  )}

                  {Array.isArray(msg.actions) && msg.actions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {msg.actions.map((act, aIdx) => (
                        <button
                          key={`${act.target}-${aIdx}`}
                          type="button"
                          onClick={() => handleActionClick(act)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#EFF5FF] hover:bg-blue-100 dark:bg-[#112240] dark:hover:bg-[#162C52] border border-blue-200 dark:border-blue-500/30 text-[11px] font-semibold text-blue-700 dark:text-sky-300 transition-colors"
                        >
                          <span>{act.label}</span>
                          {act.type === 'external' && (
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {sending && (
            <div className="flex items-end gap-2">
              <div
                className="w-8 h-8 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shrink-0"
                aria-hidden="true"
              >
                <Bot className="w-4 h-4" />
              </div>
              <div className="rounded-2xl rounded-bl-sm bg-white dark:bg-[#0B172E] border border-slate-200/80 dark:border-blue-500/20 px-4 py-3 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <Loader2 className="w-4 h-4 animate-spin text-amber-500" aria-hidden="true" />
                <span>L&apos;assistant rédige une réponse…</span>
              </div>
            </div>
          )}

          <div ref={scrollBottomRef} />
        </div>

        {/* Bottom Message Composer */}
        <div className="bg-white dark:bg-[#0B172E] border-t border-slate-200 dark:border-blue-500/20 px-3 py-2.5 space-y-2 shrink-0">
          {attachError && (
            <p className="text-[11px] text-red-600 dark:text-red-400 px-1">{attachError}</p>
          )}

          {attachedImage && (
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-blue-50 dark:bg-[#0F203D] border border-blue-200 dark:border-blue-500/30">
              <div className="flex items-center gap-2 min-w-0">
                <img
                  src={attachedImage.dataUrl}
                  alt={attachedImage.name}
                  className="w-8 h-8 rounded object-cover shrink-0"
                />
                <span className="text-xs text-slate-700 dark:text-slate-200 truncate">
                  {attachedImage.name}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setAttachedImage(null)}
                aria-label="Retirer l'image"
                className="p-1 rounded-lg text-slate-500 hover:text-slate-800 dark:text-slate-300"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="flex items-center gap-2"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Joindre une capture d'écran"
              title="Joindre une capture (paiement, erreur, match)"
              className="w-10 h-10 rounded-full inline-flex items-center justify-center text-slate-500 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors shrink-0"
            >
              <Paperclip className="w-5 h-5" />
            </button>

            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Message"
              disabled={sending}
              className="flex-1 min-w-0 rounded-full bg-slate-100 dark:bg-[#071124] border border-slate-200/80 dark:border-blue-500/20 px-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            />

            <button
              type="submit"
              disabled={sending || (!inputText.trim() && !attachedImage)}
              aria-label="Envoyer le message"
              className="w-10 h-10 rounded-full bg-amber-400 hover:bg-amber-300 text-slate-950 inline-flex items-center justify-center disabled:opacity-45 transition-colors shrink-0 shadow-xs"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
