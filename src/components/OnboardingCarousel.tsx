import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft } from 'lucide-react';

interface OnboardingSlide {
  id: string;
  image: string;
  alt: string;
  aspectClass: string;
  hasBakedPasser: boolean;
  ctaLabel: string;
}

const ONBOARDING_SLIDES: OnboardingSlide[] = [
  {
    id: 'welcome',
    image: '/assets/aistudio/file_0000000028bc81f49d4dc9fbd0521c81_dcd6eb17.png',
    alt: 'Bienvenue sur Match Radar — Les pronostics du jour, préparés à partir de données réelles et d’intelligence artificielle.',
    aspectClass: 'aspect-[3/4]',
    hasBakedPasser: false,
    ctaLabel: 'Suivant',
  },
  {
    id: 'sports',
    image: '/assets/aistudio/file_0000000044fc81f483f57ef33156e0f7_41924251.png',
    alt: 'Football, basket, tennis, hockey — Les vrais championnats, sans matchs virtuels.',
    aspectClass: 'aspect-[1086/1387]',
    hasBakedPasser: true,
    ctaLabel: 'Suivant',
  },
  {
    id: 'results',
    image: '/assets/aistudio/file_00000000985c81f48123907480a12c0c_b49ec3d0.png',
    alt: 'Suivez vos résultats — Vos pronostics sont validés automatiquement à la fin du match.',
    aspectClass: 'aspect-[3/4]',
    hasBakedPasser: true,
    ctaLabel: 'Commencer',
  },
];

interface OnboardingCarouselProps {
  onFinish: () => void;
}

export function OnboardingCarousel({ onFinish }: OnboardingCarouselProps) {
  const [index, setIndex] = useState(0);
  const touchStartX = useRef<number | null>(null);

  const slide = ONBOARDING_SLIDES[index] ?? ONBOARDING_SLIDES[0];
  const isLast = index >= ONBOARDING_SLIDES.length - 1;

  const handleNext = useCallback(() => {
    if (isLast) {
      onFinish();
    } else {
      setIndex((prev) => Math.min(ONBOARDING_SLIDES.length - 1, prev + 1));
    }
  }, [isLast, onFinish]);

  const handlePrev = useCallback(() => {
    setIndex((prev) => Math.max(0, prev - 1));
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onFinish();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleNext, handlePrev, onFinish]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Présentation Match Radar"
      onTouchStart={(e) => {
        touchStartX.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        if (touchStartX.current === null) return;
        const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
        const delta = endX - touchStartX.current;
        touchStartX.current = null;
        if (delta < -40) handleNext();
        else if (delta > 40) handlePrev();
      }}
      className="fixed inset-0 z-50 bg-[#030A18] flex flex-col items-center justify-center p-0 sm:p-4 overflow-hidden"
    >
      <div
        className={`relative w-full max-w-[430px] max-h-[100dvh] ${slide.aspectClass} overflow-hidden sm:rounded-3xl sm:border sm:border-sky-400/25 sm:shadow-[0_24px_80px_rgba(0,112,255,0.28)] bg-[#030A18]`}
      >
        <img
          src={slide.image}
          alt={slide.alt}
          draggable={false}
          className="w-full h-full object-contain select-none block"
        />

        {index > 0 && (
          <button
            type="button"
            onClick={handlePrev}
            aria-label="Écran précédent"
            className="absolute top-[2.5%] left-[3.5%] w-9 h-9 rounded-full bg-slate-950/60 hover:bg-slate-950/80 text-white border border-white/25 backdrop-blur-sm flex items-center justify-center transition-colors"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
        )}

        <button
          type="button"
          onClick={onFinish}
          aria-label="Passer la présentation"
          className={
            slide.hasBakedPasser
              ? 'absolute top-[2%] right-[3%] w-[24%] h-[7%] rounded-full cursor-pointer bg-transparent'
              : 'absolute top-[2.8%] right-[3.5%] px-4 py-1.5 rounded-full bg-white/90 hover:bg-white text-slate-950 text-xs font-bold shadow-md transition-colors'
          }
        >
          {slide.hasBakedPasser ? null : 'Passer'}
        </button>

        {/* Interactive dot navigation over baked indicators */}
        <div className="absolute bottom-[12%] inset-x-0 flex items-center justify-center gap-3">
          {ONBOARDING_SLIDES.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setIndex(idx)}
              aria-label={`Afficher l'écran ${idx + 1}`}
              className="w-6 h-6 rounded-full bg-transparent cursor-pointer"
            />
          ))}
        </div>

        {/* Interactive hit target aligned over the baked-in green Suivant / Commencer button */}
        <button
          type="button"
          onClick={handleNext}
          aria-label={slide.ctaLabel}
          className="absolute bottom-[2.2%] left-[5%] right-[5%] h-[11%] rounded-full cursor-pointer bg-transparent"
        />
      </div>
    </div>
  );
}
