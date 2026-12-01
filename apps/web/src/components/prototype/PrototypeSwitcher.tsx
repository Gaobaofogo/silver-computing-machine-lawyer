// PrototypeSwitcher - barra flutuante inferior para trocar de variante.
// Escondido em builds de producao (NODE_ENV !== 'production').
import React, { useCallback, useEffect } from 'react';

interface PrototypeSwitcherProps {
  variants: readonly string[];
  current: string;
  onChange: (variant: string) => void;
}

const LABELS: Record<string, string> = {
  A: 'Lateral fixa + dropdown',
  B: 'Rail de icones',
  C: 'Bottom nav',
};

export const PrototypeSwitcher: React.FC<PrototypeSwitcherProps> = ({ variants, current, onChange }) => {
  const idx = Math.max(0, variants.indexOf(current));

  const go = useCallback(
    (dir: 1 | -1) => {
      const next = variants[(idx + dir + variants.length) % variants.length];
      onChange(next);
    },
    [idx, variants, onChange]
  );

  useEffect(() => {
    if (process.env.NODE_ENV === 'production') return;
    const handler = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const editable =
        tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement)?.isContentEditable;
      if (editable) return;
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [go]);

  if (process.env.NODE_ENV === 'production') return null;

  return (
    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-4 px-4 py-2 rounded-full bg-primary text-white shadow-lg">
      <button
        onClick={() => go(-1)}
        aria-label="Variante anterior"
        className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-white/10"
      >
        &#8592;
      </button>

      <div className="text-sm font-medium min-w-[120px] text-center">
        {current} ({LABELS[current] ?? current})
      </div>

      <button
        onClick={() => go(1)}
        aria-label="Proxima variante"
        className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-white/10"
      >
        &#8594;
      </button>
    </div>
  );
};

export default PrototypeSwitcher;