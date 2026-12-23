import {
  Calendar,
  ChevronDown,
  Crown,
  Gem,
  Home,
  Newspaper,
  Settings,
  Ticket,
} from 'lucide-react';
import type { TranslationBundle } from '../i18n/translations';
import { FINISHED_DAY_OPTIONS } from '../types/liveFeed';
import type { PrimaryTab } from '../types/radarMatch';

interface NavigationBarProps {
  activeTab: PrimaryTab;
  onTabChange: (tab: PrimaryTab) => void;
  selectedPastDayOffset?: number | null;
  onSelectPastDay?: (dayOffset: number) => void;
  t: TranslationBundle;
}

const VEKTOR_LOGO_PATH = '/assets/aistudio/IMG_20261202_041656_415_02936184.jpg';

export function NavigationBar({
  activeTab,
  onTabChange,
  selectedPastDayOffset = null,
  onSelectPastDay,
  t,
}: NavigationBarProps) {
  const navItems: Array<{
    id: PrimaryTab;
    label: string;
    icon: typeof Home;
  }> = [
    { id: 'home', label: t.navHome, icon: Home },
    { id: 'news', label: t.navNews, icon: Newspaper },
    { id: 'vip', label: t.navVipGold, icon: Gem },
    { id: 'coupons', label: t.navCoupons, icon: Ticket },
    { id: 'plans', label: t.navPlans, icon: Crown },
  ];

  const isSettingsActive = activeTab === 'settings';
  const isPastDayActive =
    selectedPastDayOffset !== null &&
    Number.isInteger(selectedPastDayOffset) &&
    selectedPastDayOffset >= 0 &&
    selectedPastDayOffset <= 7;

  return (
    <>
      <header className="sticky top-0 z-30 h-12 md:h-14 bg-white/95 dark:bg-[#060E1E]/95 backdrop-blur-md border-b border-blue-100 dark:border-blue-500/20">
        <div className="max-w-[1440px] h-full mx-auto px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-6">
          <button
            type="button"
            onClick={() => onTabChange('home')}
            className="flex items-center gap-2 sm:gap-2.5 text-left whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 rounded-md"
          >
            <img
              src={VEKTOR_LOGO_PATH}
              alt="Radar Match Logo"
              referrerPolicy="no-referrer"
              className="w-7 h-7 rounded-lg object-cover border border-blue-500/35 shrink-0"
            />
            <span className="font-display text-base md:text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
              {t.appName}
            </span>
          </button>

          <nav
            aria-label="Navigation principale"
            className="hidden md:flex items-center gap-6"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onTabChange(item.id)}
                  className={`py-1.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors border-b-2 inline-flex items-center gap-1.5 ${
                    active
                      ? item.id === 'vip'
                        ? 'text-amber-600 dark:text-amber-400 border-amber-500 dark:border-amber-400 font-semibold'
                        : 'text-blue-600 dark:text-sky-400 border-blue-600 dark:border-sky-400 font-semibold'
                      : 'text-slate-600 dark:text-slate-300 border-transparent hover:text-blue-700 dark:hover:text-sky-300'
                  }`}
                >
                  {(item.id === 'news' || item.id === 'vip') && (
                    <Icon
                      className={`w-3.5 h-3.5 ${item.id === 'vip' ? 'text-amber-500 dark:text-amber-400' : ''}`}
                      aria-hidden="true"
                    />
                  )}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {onSelectPastDay && (
              <div className="relative flex items-center shrink-0">
                <Calendar
                  className={`w-3.5 h-3.5 pointer-events-none absolute left-2.5 ${
                    isPastDayActive
                      ? 'text-white'
                      : 'text-blue-600 dark:text-sky-400'
                  }`}
                  aria-hidden="true"
                />
                <select
                  aria-label="Sélecteur rapide des 7 derniers jours"
                  title="Matchs des 7 derniers jours"
                  value={isPastDayActive ? String(selectedPastDayOffset) : ''}
                  onChange={(e) => {
                    const parsed = Number.parseInt(e.target.value, 10);
                    if (Number.isFinite(parsed)) {
                      onSelectPastDay(parsed);
                    }
                  }}
                  className={`appearance-none pl-7 pr-6 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap max-w-[138px] sm:max-w-[168px] truncate focus-visible:outline-2 focus-visible:outline-blue-600 ${
                    isPastDayActive
                      ? 'bg-blue-600 dark:bg-blue-500 text-white border-blue-600 dark:border-blue-500 shadow-sm'
                      : 'bg-[#EFF5FF] dark:bg-[#0F203D] text-blue-700 dark:text-sky-300 border-blue-200 dark:border-blue-500/30 hover:bg-blue-100 dark:hover:bg-blue-500/20'
                  }`}
                >
                  <option
                    value=""
                    disabled
                    className="bg-white dark:bg-[#0B172E] text-slate-900 dark:text-slate-100"
                  >
                    7 derniers jours
                  </option>
                  {FINISHED_DAY_OPTIONS.map((d) => (
                    <option
                      key={d.offset}
                      value={String(d.offset)}
                      className="bg-white dark:bg-[#0B172E] text-slate-900 dark:text-slate-100"
                    >
                      {d.label}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className={`w-3.5 h-3.5 pointer-events-none absolute right-2 ${
                    isPastDayActive
                      ? 'text-white/90'
                      : 'text-blue-600/80 dark:text-sky-300/80'
                  }`}
                  aria-hidden="true"
                />
              </div>
            )}

            <button
              type="button"
              onClick={() => onTabChange('settings')}
              aria-label={t.navSettings}
              title={t.navSettings}
              className={`px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 border ${
                isSettingsActive
                  ? 'bg-blue-600 dark:bg-blue-500 text-white border-blue-600 dark:border-blue-500 shadow-sm'
                  : 'bg-[#EFF5FF] dark:bg-[#0F203D] text-blue-700 dark:text-sky-300 border-blue-200 dark:border-blue-500/30 hover:bg-blue-100 dark:hover:bg-blue-500/20'
              }`}
            >
              <Settings className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">{t.navSettings}</span>
            </button>
          </div>
        </div>
      </header>

      <nav
        aria-label="Navigation mobile"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 dark:bg-[#081226]/95 backdrop-blur-md border-t border-blue-100 dark:border-blue-500/20 grid grid-cols-5 items-center"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          const isVipTab = item.id === 'vip';
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onTabChange(item.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                active
                  ? isVipTab
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-blue-600 dark:text-sky-400'
                  : isVipTab
                    ? 'text-amber-600/80 dark:text-amber-400/80 hover:text-amber-500 dark:hover:text-amber-300'
                    : 'text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-sky-300'
              }`}
            >
              <Icon
                className="w-5 h-5"
                aria-hidden="true"
              />
              <span className="text-[10px] font-medium tracking-tight truncate max-w-[72px]">
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
