import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';

// Recarrega a tela ao abrir, a cada poucos segundos e quando o app volta para a frente,
// para uma mudança feita em outra conta aparecer sozinha. `load` precisa vir de useCallback.
export function useLive(load: () => unknown, ms = 8000) {
  useFocusEffect(useCallback(() => {
    const web = typeof document !== 'undefined';
    const run = () => { if (!web || document.visibilityState === 'visible') load(); };
    load();
    const timer = setInterval(run, ms);
    if (web) document.addEventListener('visibilitychange', run);
    return () => { clearInterval(timer); if (web) document.removeEventListener('visibilitychange', run); };
  }, [load, ms]));
}
