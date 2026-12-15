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
  // Re-read the proxy clock at the next renewal. Never manufacture a new
  // balance in the browser, even when a sleeping tab wakes after the reset.
  useEffect(() => {
    if (!state || state.status !== 'ready' || loading) return;
    const next = Math.min(
      ...state.items.map((item) => (item.nextResetAt ? Date.parse(item.nextResetAt) : Infinity))
    );
    if (!Number.isFinite(next)) return;
    const remaining = next - Date.now();
    const delay = remaining <= 0 ? 60000 : Math.min(2147483647, remaining + 500);
    const timer = window.setTimeout(() => void refresh(true), delay);
    return () => window.clearTimeout(timer);
  }, [state, loading, refresh]);
  return {
    config: connected && configGeneration === generation ? config : null,
    estimates: state?.items,
    status: state?.status,
    loading,
    refresh,
  };
}
