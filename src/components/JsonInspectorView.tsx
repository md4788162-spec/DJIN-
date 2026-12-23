import { Check, Copy, Download } from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  FinishedFeedData,
  LiveFeedRawResponse,
} from '../types/liveFeed';

export type JsonFeedSource = 'live' | 'upcoming' | 'finished';

interface JsonInspectorViewProps {
  source: JsonFeedSource;
  onSourceChange: (source: JsonFeedSource) => void;
  liveData: LiveFeedRawResponse | null;
  upcomingData: LiveFeedRawResponse | null;
  finishedData: FinishedFeedData | null;
  fetchedAt: string | null;
  onExportJson: (source: JsonFeedSource) => void;
}

export function JsonInspectorView({
  source,
  onSourceChange,
  liveData,
  upcomingData,
  finishedData,
  fetchedAt,
  onExportJson,
}: JsonInspectorViewProps) {
  const [copied, setCopied] = useState(false);

  const activePayload = useMemo(() => {
    if (source === 'live') return liveData;
    if (source === 'upcoming') return upcomingData;
    return finishedData;
  }, [source, liveData, upcomingData, finishedData]);

  const filename =
    source === 'live'
      ? 'live_1xbet.json'
      : source === 'upcoming'
        ? 'upcoming_1xbet.json'
        : 'finished_1xbet.json';

  const entryCount = useMemo(() => {
    if (!activePayload) return 0;
    if ('Value' in activePayload && Array.isArray(activePayload.Value)) {
      return activePayload.Value.length;
    }
    if ('items' in activePayload && Array.isArray(activePayload.items)) {
      return activePayload.items.length;
    }
    return 0;
  }, [activePayload]);

  const jsonString = useMemo(() => {
    if (!activePayload) return '';
    return JSON.stringify(activePayload, null, 2);
  }, [activePayload]);

  const sizeKb = useMemo(() => {
    if (!jsonString) return '0.0';
    return (new Blob([jsonString]).size / 1024).toFixed(1);
  }, [jsonString]);

  const handleCopy = async () => {
    if (!jsonString) return;
    try {
      await navigator.clipboard.writeText(jsonString);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  return (
    <div className="bg-white border border-blue-100 rounded-xl overflow-hidden">
      <div className="px-4 py-3 border-b border-blue-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#F4F8FF]">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
          <span className="font-mono font-semibold text-slate-900">
            {filename}
          </span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span className="font-mono tabular-nums">{entryCount} entrées</span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span className="font-mono tabular-nums">{sizeKb} Ko</span>
          {fetchedAt && (
            <>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span className="font-mono tabular-nums">
                {new Date(fetchedAt).toLocaleTimeString('fr-FR')}
              </span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-0.5 bg-blue-100/70 rounded-lg">
            {(
              [
                { id: 'live', label: 'En direct' },
                { id: 'upcoming', label: 'À venir' },
                { id: 'finished', label: 'Terminés' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onSourceChange(opt.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  source === opt.id
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleCopy}
            disabled={!activePayload}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-blue-200 rounded-lg hover:bg-blue-50 disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-blue-600" />
                Copié
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copier
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => onExportJson(source)}
            disabled={!activePayload}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Télécharger
          </button>
        </div>
      </div>

      {!activePayload ? (
        <div className="p-10 text-center">
          <p className="text-sm font-semibold text-slate-900">
            Aucune donnée chargée pour ce flux
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Ouvrez l&apos;onglet correspondant ou cliquez sur Actualiser.
          </p>
        </div>
      ) : (
        <pre className="p-4 text-xs font-mono leading-relaxed text-slate-900 bg-[#F4F8FF]/50 max-h-[680px] overflow-auto">
          {jsonString}
        </pre>
      )}
    </div>
  );
}
