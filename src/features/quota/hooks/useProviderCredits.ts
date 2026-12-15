import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuthStore, useConfigStore, useQuotaStore } from '@/stores';
import { providerBudgetsApi, type ProviderBudgetEstimate } from '@/services/api/providerBudgets';

export function useProviderCredits() {
  const connected = useAuthStore((s) => s.connectionStatus === 'connected');
  const generation = useQuotaStore((s) => s.cacheGeneration);
  const config = useConfigStore((s) => s.config);
  const [snapshot, setSnapshot] = useState<{
    generation: number;
    items: ProviderBudgetEstimate[];
    status: 'ready' | 'unsupported' | 'error';
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [configGeneration, setConfigGeneration] = useState<number | null>(null);
  const request = useRef(0);
  const refresh = useCallback(
    async (force = false) => {
      const id = ++request.current;
      if (!connected) {
        setLoading(false);
        return;
      }
      const current = () =>
        request.current === id &&
        useQuotaStore.getState().cacheGeneration === generation &&
        useAuthStore.getState().connectionStatus === 'connected';
      setLoading(true);
      const [configResult, budgetResult] = await Promise.allSettled([
        useConfigStore.getState().fetchConfig(force),
        providerBudgetsApi.list(),
      ]);
      if (!current()) return;
      setConfigGeneration(configResult.status === 'fulfilled' ? generation : null);
      if (configResult.status === 'rejected') {
        setSnapshot({ generation, items: [], status: 'error' });
      } else if (budgetResult.status === 'fulfilled') {
        setSnapshot({ generation, items: budgetResult.value, status: 'ready' });
      } else {
        const status = (budgetResult.reason as { status?: number })?.status;
        setSnapshot({
          generation,
          items: [],
          status: status === 404 || status === 405 ? 'unsupported' : 'error',
        });
      }
      setLoading(false);
    },
    [connected, generation]
  );
  useEffect(() => {
    void refresh();
    return () => {
      request.current += 1;
    };
  }, [refresh]);
  const state = connected && snapshot?.generation === generation ? snapshot : null;
  return {
    config: connected && configGeneration === generation ? config : null,
    estimates: state?.items,
    status: state?.status,
    loading,
    refresh,
  };
}
