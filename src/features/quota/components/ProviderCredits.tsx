import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BrandLogo } from '@/features/providers/components/BrandLogo';
import { useTranslation } from 'react-i18next';
import { useAuthStore, useConfigStore, useQuotaStore } from '@/stores';
import { providerBudgetsApi, type ProviderBudgetEstimate } from '@/services/api/providerBudgets';
import {
  configuredCredits,
  pendingCreditKeys,
  creditPercent,
  matchCreditEstimate,
  type ConfiguredCredit,
} from '../providerCredits';
import styles from './ProviderCredits.module.scss';

export function ProviderCreditCard({
  credit,
  estimate,
}: {
  credit: ConfiguredCredit;
  estimate?: ProviderBudgetEstimate;
}) {
  const { t, i18n } = useTranslation();
  const balance = estimate?.balanceUsd ?? credit.balanceUsd;
  const budget = estimate?.budgetUsd ?? credit.budgetUsd;
  const percent = creditPercent(balance, budget);
  const money = (value: number) =>
    new Intl.NumberFormat(i18n.language, {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
  return (
    <article className={styles.card}>
      <div className={styles.cardHeader}>
        <strong>
          <BrandLogo brand={credit.provider} size={22} />
          {credit.name || (credit.provider === 'claude' ? 'Claude' : 'Codex')}
        </strong>
        <span>{t(estimate ? 'apiCredits.estimated' : 'apiCredits.manual')}</span>
      </div>
      <p>{t('apiCredits.connectionKey', { connection: credit.connection, key: credit.key })}</p>
      <div className={styles.amount}>
        <strong>{money(balance)}</strong>
        <span>/ {money(budget)}</span>
      </div>
      <div
        className={styles.bar}
        role="progressbar"
        aria-label={t('apiCredits.remaining')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Number(percent.toFixed(2))}
        aria-valuetext={`${money(balance)} / ${money(budget)}`}
      >
        <span style={{ width: `${percent}%` }} />
      </div>
      <div className={styles.meta}>
        <span>{t('apiCredits.percent', { percent: Number(percent.toFixed(2)) })}</span>
        {estimate && <span>{t('apiCredits.spent', { amount: money(estimate.spentUsd) })}</span>}
      </div>
      {!estimate?.nextResetAt && (
        <p>
          {credit.resetDate
            ? t('apiCredits.renewalDate', { date: credit.resetDate })
            : t('apiCredits.noReset')}
        </p>
      )}
      {estimate?.nextResetAt && (
        <p>
          {t('apiCredits.nextReset', {
            date: new Date(estimate.nextResetAt).toLocaleString(i18n.language),
          })}
        </p>
      )}
      {!estimate && credit.asOf && <p>{t('apiCredits.asOf', { date: credit.asOf })}</p>}
      {!!estimate?.unpricedRequests && (
        <p className={styles.warning} role="status">
          {t('apiCredits.unpriced', { count: estimate.unpricedRequests })}
        </p>
      )}
      <Link
        className={styles.edit}
        to={`/ai-providers?credit-budget=${encodeURIComponent(credit.id)}`}
      >
        {t('apiCredits.edit')}
        <span className="visually-hidden">
          {' '}
          · {credit.provider} ·{' '}
          {t('apiCredits.connectionKey', {
            connection: credit.connection,
            key: credit.key,
          })}
        </span>
      </Link>
    </article>
  );
}

export function ProviderCredits() {
  const { t } = useTranslation();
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
  const refresh = useCallback(async () => {
    const id = ++request.current;
    if (!connected) return;
    const current = () =>
      request.current === id &&
      useQuotaStore.getState().cacheGeneration === generation &&
      useAuthStore.getState().connectionStatus === 'connected';
    setLoading(true);
    const [configResult, budgetResult] = await Promise.allSettled([
      useConfigStore.getState().fetchConfig(),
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
  }, [connected, generation]);
  useEffect(() => {
    void refresh();
    return () => {
      request.current += 1;
    };
  }, [refresh]);
  const credits = connected && configGeneration === generation ? configuredCredits(config) : [];
  const pending = connected && configGeneration === generation ? pendingCreditKeys(config) : [];
  const state = connected && snapshot?.generation === generation ? snapshot : null;
  return (
    <section className={styles.section} aria-label={t('apiCredits.title')}>
      <div className={styles.header}>
        <div>
          <h2>
            {t('apiCredits.title')}{' '}
            <span className={styles.count}>{credits.length + pending.length}</span>
          </h2>
          <p>{t('apiCredits.disclaimer')}</p>
        </div>
        <button type="button" disabled={!connected || loading} onClick={() => void refresh()}>
          {t('apiCredits.refresh')}
        </button>
      </div>
      {state?.status !== 'ready' && (
        <p role="status">
          {t(
            state?.status === 'unsupported'
              ? 'apiCredits.unsupported'
              : state?.status === 'error'
                ? 'apiCredits.loadError'
                : 'apiCredits.loading'
          )}
        </p>
      )}
      <div className={styles.grid}>
        {credits.map((credit) => (
          <ProviderCreditCard
            key={`${credit.provider}:${credit.connection}:${credit.key}`}
            credit={credit}
            estimate={matchCreditEstimate(credit, state?.items ?? [])}
          />
        ))}
        {pending.map((key) => {
          const target = `${key.provider}-${key.connection}-${key.key}`;
          return (
            <article className={`${styles.card} ${styles.pending}`} key={target}>
              <div className={styles.cardHeader}>
                <strong>
                  <BrandLogo brand={key.provider} size={22} />
                  {key.name || (key.provider === 'claude' ? 'Claude' : 'Codex')}
                </strong>
              </div>
              <p>{t('apiCredits.connectionKey', { connection: key.connection, key: key.key })}</p>
              <Link to={`/ai-providers?credit-setup=${target}`} className={styles.edit}>
                {t('apiCredits.track')}
              </Link>
            </article>
          );
        })}
      </div>
      {connected &&
        state?.status !== 'error' &&
        !loading &&
        credits.length === 0 &&
        pending.length === 0 && (
          <p>
            {t('apiCredits.empty')} · <Link to="/ai-providers">{t('apiCredits.configure')}</Link>
          </p>
        )}
    </section>
  );
}
