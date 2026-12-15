import { useEffect, useState } from 'react';
import { useAuthStore, useQuotaStore } from '@/stores';
import { providerBudgetsApi, type ProviderBudgetEstimate } from '@/services/api/providerBudgets';

// Read once per connection editor. A displayed estimate never becomes the
// persisted balance until the operator actually edits that field.
export function useCreditEstimates(enabled: boolean) {
  const generation = useQuotaStore((state) => state.cacheGeneration);
  const connected = useAuthStore((state) => state.connectionStatus === 'connected');
  const [snapshot, setSnapshot] = useState<{
    generation: number;
    items: ProviderBudgetEstimate[];
  }>();
  useEffect(() => {
    if (!enabled || !connected) return;
    let active = true;
    void providerBudgetsApi
      .list()
      .then((items) => {
        if (active && generation === useQuotaStore.getState().cacheGeneration) {
          setSnapshot({ generation, items });
        }
      })
      .catch(() => {
        if (active) setSnapshot(undefined);
      });
    return () => {
      active = false;
    };
  }, [enabled, connected, generation]);
  return connected && enabled && snapshot?.generation === generation ? snapshot.items : [];
}
