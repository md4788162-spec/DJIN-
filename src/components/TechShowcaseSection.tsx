import {
  Activity,
  ArrowRight,
  Brain,
  CheckCircle2,
  Cpu,
  Database,
  History,
  Layers,
  Newspaper,
  Radar,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';

interface TechShowcaseSectionProps {
  onOpenNews: () => void;
  onOpenPlans: () => void;
  onLaunchTopPrediction?: () => void;
}

const COMPARISON_ROWS = [
  {
    feature: 'Précision des prédictions',
    traditional: '65-70%',
    previscore: '98%',
    advantage: 'IA avancée',
  },
  {
    feature: "Vitesse d'analyse",
    traditional: '2-5 minutes',
    previscore: '< 30 secondes',
    advantage: 'Traitement optimisé',
  },
  {
    feature: 'Sources de données',
    traditional: '3-5 sources',
    previscore: '50+ sources',
    advantage: 'Big Data',
  },
  {
    feature: 'Analyses disponibles',
    traditional: 'Limitées',
    previscore: 'Illimitées',
    advantage: 'Cloud scaling',
  },
];

const TECH_PILLARS = [
  {
    title: 'Rapports hebdomadaires sur l’IA',
    subtitle: 'Scores prédits avant le jour du match',
    icon: Activity,
    items: [
      { label: 'Prédiction Gold 15 modules', desc: 'Buteurs, passeurs & score mi-temps' },
      { label: 'Sigma Radar 6 axes', desc: 'Comparaison tactique & Notes IA' },
      { label: 'Courbe de momentum', desc: 'Point de bascule minute par minute' },
      { label: 'Zones d’action', desc: 'Danger ailes vs axe par équipe' },
    ],
  },
  {
    title: 'Alertes urgentes',
    subtitle: 'Signaux haute fiabilité en temps réel',
    icon: Database,
    items: [
      { label: 'Notifications instantanées', desc: 'Détection des opportunités Value' },
      { label: '10 derniers matchs H2H', desc: 'Forme récente & tendances buts' },
      { label: '5 Face à Face directs', desc: 'Historique confrontations & scores' },
      { label: 'Angle parieur & confiance', desc: 'Edge calculé vs cotes réelles' },
    ],
  },
  {
    title: 'Analyse avancée & Météo IA',
    subtitle: 'Forme, absences, style & conditions terrain',
    icon: Brain,
    items: [
      { label: 'Analyse IA météo', desc: 'Impact vent, pluie et pelouse' },
      { label: 'Impact des absences', desc: 'Effet blessés & suspendus' },
      { label: 'Style & tempo', desc: 'Pressing, rythme & jeu direct' },
      { label: 'But tête & coup franc', desc: 'Probabilités aériennes & CPA' },
    ],
  },
];

export function TechShowcaseSection({
  onOpenNews,
  onOpenPlans,
  onLaunchTopPrediction,
}: TechShowcaseSectionProps) {
  return (
    <section className="space-y-6 pt-4 border-t border-blue-100 dark:border-blue-500/15">
      {/* Core AI Methodology Banner */}
      <div className="rounded-2xl border border-amber-400/40 dark:border-amber-500/25 bg-white dark:bg-[#0B172E] p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-mono font-bold text-amber-600 dark:text-amber-300">
              <Radar className="w-4 h-4" aria-hidden="true" />
              <span>PRÉDICTION GOLD · PRÉDIRE CE MATCH</span>
            </div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
              La prédiction foot par IA, match par match : buteurs, dynamique &amp; Sigma Radar
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 max-w-2xl">
              Probabilités cohérentes, scénarios tactiques, score à la mi-temps, impact des absences et analyse IA météo basés sur les vraies données en quelques secondes.
            </p>
            {onLaunchTopPrediction && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={onLaunchTopPrediction}
                  className="px-4 py-2 text-xs font-bold rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Lancer la prédiction</span>
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2.5 shrink-0">
            <div className="px-3.5 py-2.5 rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-100 dark:border-blue-500/20 text-center">
              <div className="font-mono text-lg font-bold tabular-nums text-blue-700 dark:text-sky-400">
                15
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-300 font-medium">
                Modules Gold
              </div>
            </div>
            <div className="px-3.5 py-2.5 rounded-xl bg-[#F4F8FF] dark:bg-[#071124] border border-blue-100 dark:border-blue-500/20 text-center">
              <div className="font-mono text-lg font-bold tabular-nums text-blue-700 dark:text-sky-400">
                10 + 5
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-300 font-medium">
                Forme &amp; H2H
              </div>
            </div>
            <div className="px-3.5 py-2.5 rounded-xl bg-amber-50/70 dark:bg-[#171207] border border-amber-400/40 dark:border-amber-500/30 text-center">
              <div className="font-mono text-lg font-bold tabular-nums text-amber-600 dark:text-amber-300">
                98%
              </div>
              <div className="text-[11px] text-amber-800 dark:text-amber-200 font-medium">
                Précision Gold
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Comparison Table: Méthodes Traditionnelles vs Previscore */}
      <div className="rounded-2xl border border-blue-100 dark:border-blue-500/15 bg-white dark:bg-[#0B172E] overflow-hidden">
        <div className="px-5 py-4 border-b border-blue-100 dark:border-blue-500/15 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Layers className="w-4 h-4 text-blue-600 dark:text-sky-400" aria-hidden="true" />
              <span>Comparatif Technologique · Previscore</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Performances mesurées face aux méthodes d&apos;analyse traditionnelles
            </p>
          </div>
          <span className="text-[11px] font-mono font-semibold text-blue-700 dark:text-sky-400">
            Temps réel · 50+ sources
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-blue-100 dark:border-white/10 bg-[#F4F8FF] dark:bg-[#071124] text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4 sm:px-5 font-semibold">Fonctionnalité</th>
                <th className="py-3 px-4 font-semibold">Méthodes Traditionnelles</th>
                <th className="py-3 px-4 font-semibold text-blue-700 dark:text-sky-400">
                  Previscore
                </th>
                <th className="py-3 px-4 sm:px-5 font-semibold text-amber-700 dark:text-amber-300">
                  Notre Avantage
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-blue-100/80 dark:divide-white/10 text-xs sm:text-sm">
              {COMPARISON_ROWS.map((row) => (
                <tr
                  key={row.feature}
                  className="hover:bg-blue-50/50 dark:hover:bg-blue-500/5 transition-colors"
                >
                  <td className="py-3.5 px-4 sm:px-5 font-semibold text-slate-900 dark:text-slate-100">
                    {row.feature}
                  </td>
                  <td className="py-3.5 px-4 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {row.traditional}
                  </td>
                  <td className="py-3.5 px-4 font-mono tabular-nums font-bold text-blue-700 dark:text-sky-400">
                    {row.previscore}
                  </td>
                  <td className="py-3.5 px-4 sm:px-5 font-medium text-amber-700 dark:text-amber-300">
                    <span className="inline-flex items-center gap-1.5">
                      <CheckCircle2
                        className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{row.advantage}</span>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Technologies Intégrées */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Cpu className="w-4 h-4 text-blue-600 dark:text-sky-400" aria-hidden="true" />
              <span>Technologies Intégrées · Prédiction Gold</span>
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Un écosystème complet : rapports hebdomadaires, alertes urgentes et analyse IA météo
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
            <History className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" aria-hidden="true" />
            <span>Algorithmes avancés de machine learning</span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {TECH_PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div
                key={pillar.title}
                className="rounded-2xl border border-blue-100 dark:border-blue-500/15 bg-white dark:bg-[#0B172E] p-5 space-y-4"
              >
                <div className="flex items-start gap-3">
                  <div className="p-2.5 rounded-xl bg-blue-600/10 border border-blue-500/20 text-blue-600 dark:text-sky-400 shrink-0">
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h4 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                      {pillar.title}
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {pillar.subtitle}
                    </p>
                  </div>
                </div>

                <ul className="divide-y divide-blue-100/70 dark:divide-white/10">
                  {pillar.items.map((item) => (
                    <li key={item.label} className="py-2.5 first:pt-0 last:pb-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center justify-between gap-2">
                        <span>{item.label}</span>
                        <Zap
                          className="w-3 h-3 text-blue-600 dark:text-sky-400 shrink-0"
                          aria-hidden="true"
                        />
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {item.desc}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </div>

      {/* CTA Banner */}
      <div className="rounded-2xl border border-amber-400/50 dark:border-amber-500/35 bg-amber-50/70 dark:bg-gradient-to-br dark:from-[#211A0A] dark:via-[#0F203D] dark:to-[#071124] p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-amber-700 dark:text-amber-300">
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            <span>INTELLIGENCE ARTIFICIELLE · PREVISCORE ENGINE</span>
          </div>
          <h3 className="font-display text-lg sm:text-2xl font-bold text-slate-950 dark:text-white">
            Prêt à Découvrir l&apos;Avenir de l&apos;Analyse Sportive ?
          </h3>
          <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            Accédez à la Prédiction Gold complète : buteurs, passeurs, Sigma Radar, zones d&apos;action et analyse IA météo sur tous les matchs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenNews}
            className="px-4 py-2.5 text-xs font-bold rounded-xl bg-blue-600 dark:bg-blue-500 text-white hover:bg-blue-500 dark:hover:bg-blue-400 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Newspaper className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Actualités Flashscore</span>
          </button>
          <button
            type="button"
            onClick={onOpenPlans}
            className="px-4 py-2.5 text-xs font-bold rounded-xl bg-amber-400 hover:bg-amber-300 text-[#120E04] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <span>Activer VIP Premium</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}
