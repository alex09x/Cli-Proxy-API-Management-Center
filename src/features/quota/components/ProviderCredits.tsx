import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { IconRefreshCw } from '@/components/ui/icons';
import type { ProviderBudgetEstimate } from '@/services/api/providerBudgets';
import { creditPercent, type ConfiguredCredit } from '../providerCredits';
import type { QuotaClassMap } from '../types';
import type { KeyRow } from '../unifiedQuota';
import { QuotaCardFrame, type QuotaCardFrameProps } from './QuotaCardFrame';
import { QuotaMeter } from './QuotaMeter';
import styles from './QuotaCard.module.scss';

type Controls = Partial<
  Pick<QuotaCardFrameProps, 'resolvedTheme' | 'glance' | 'onToggleGlance' | 'entranceDelayMs'>
> & {
  classes: QuotaClassMap;
  onRefresh?: () => void;
  refreshing?: boolean;
};

export function KeyQuotaCard({ row, classes, ...controls }: Controls & { row: KeyRow }) {
  const { t } = useTranslation();
  const key = row.credit;
  if ('id' in key)
    return (
      <ProviderCreditCard credit={key} estimate={row.estimate} classes={classes} {...controls} />
    );
  const target = `${key.provider}-${key.connection}-${key.key}`;
  return (
    <QuotaCardFrame
      {...controls}
      resolvedTheme={controls.resolvedTheme ?? 'dark'}
      providerType={key.provider}
      displayName={
        key.name || t('apiCredits.connectionKey', { connection: key.connection, key: key.key })
      }
    >
      <div className={styles.body}>
        <Link className={styles.idleBody} to={`/ai-providers?credit-setup=${target}`}>
          <span className={styles.idleHint}>API · {t('apiCredits.track')}</span>
        </Link>
      </div>
    </QuotaCardFrame>
  );
}

export function ProviderCreditCard({
  credit,
  estimate,
  onRefresh,
  refreshing,
  classes,
  ...frame
}: Controls & {
  credit: ConfiguredCredit;
  estimate?: ProviderBudgetEstimate;
}) {
  const { t, i18n } = useTranslation();
  const balance = estimate?.balanceUsd ?? credit.balanceUsd;
  const budget = estimate?.budgetUsd ?? credit.budgetUsd;
  const percent = Number(creditPercent(balance, budget).toFixed(2));
  const money = new Intl.NumberFormat(i18n.language, { style: 'currency', currency: 'USD' });
  const amount = money.format(balance) + ' / ' + money.format(budget);
  const keyLabel = t('apiCredits.connectionKey', {
    connection: credit.connection,
    key: credit.key,
  });
  const reset = estimate?.nextResetAt;
  const formattedReset =
    reset &&
    (credit.resetTime
      ? new Date(reset).toLocaleString(i18n.language, { timeZoneName: 'short' })
      : new Date(reset).toLocaleDateString(i18n.language));
  const badge = t(estimate ? 'apiCredits.estimated' : 'apiCredits.manual');
  return (
    <QuotaCardFrame
      {...frame}
      resolvedTheme={frame.resolvedTheme ?? 'dark'}
      providerType={credit.provider}
      displayName={credit.name || keyLabel}
    >
      <div className={styles.body} aria-busy={refreshing}>
        <div className={classes.quotaRowHeader}>
          <span
            className={classes.quotaModel}
            title={credit.sharedPool ? t('apiCredits.shareHint') : t('apiCredits.disclaimer')}
          >
            API · {badge}
            {credit.sharedPool && <span aria-label={t('apiCredits.pooled')}> ⇄</span>}
          </span>
          <Link
            className={`${classes.quotaMeta} ${styles.editReset}`}
            to={`/ai-providers?credit-budget=${encodeURIComponent(credit.id)}&focus-reset=1`}
            title={t('apiCredits.renewal')}
            aria-label={`${t('apiCredits.renewal')} · ${credit.name || keyLabel}`}
          >
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <rect x="3" y="5" width="18" height="16" rx="3" />
              <path d="M7 3v4m10-4v4M3 10h18" />
            </svg>
            {reset ? (
              <time
                className={classes.quotaReset}
                dateTime={reset}
                title={formattedReset || undefined}
              >
                {new Date(reset).toLocaleDateString(i18n.language, {
                  month: 'short',
                  day: 'numeric',
                  ...(credit.resetTime
                    ? {
                        hour: '2-digit' as const,
                        minute: '2-digit' as const,
                        hourCycle: 'h23' as const,
                      }
                    : {}),
                })}
              </time>
            ) : (
              <span className={classes.quotaReset}>
                {credit.resetDate
                  ? [credit.resetDate, credit.resetTime].filter(Boolean).join(' ')
                  : t('apiCredits.noReset')}
              </span>
            )}
          </Link>
        </div>
        <div className={classes.quotaRow}>
          <div className={classes.quotaRowHeader}>
            <span className={classes.quotaModel} title={amount}>
              {amount}
            </span>
            <span className={classes.quotaMeta}>
              <span className={classes.quotaPercent}>{percent}%</span>
            </span>
          </div>
          <div
            role="progressbar"
            aria-label={t('apiCredits.remaining')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            aria-valuetext={amount}
          >
            <QuotaMeter classes={classes} percent={percent} index={0} />
          </div>
        </div>
        {!frame.glance && (
          <>
            {credit.sharedPool && (
              <div className={classes.quotaMessage}>
                {badge} · {t('apiCredits.share')}
              </div>
            )}
            <div className={classes.quotaMessage}>
              {keyLabel}
              {estimate && (
                <> · {t('apiCredits.spent', { amount: money.format(estimate.spentUsd) })}</>
              )}
            </div>
            {reset && (
              <div className={classes.quotaMessage}>
                {t('apiCredits.nextReset', { date: formattedReset })}
              </div>
            )}
            {!estimate && credit.asOf && (
              <div className={classes.quotaMessage}>
                {t('apiCredits.asOf', { date: credit.asOf })}
              </div>
            )}
          </>
        )}
        {!!estimate?.unpricedRequests && (
          <div className={styles.errorStrip} role="status">
            {t('apiCredits.unpriced', { count: estimate.unpricedRequests })}
          </div>
        )}
      </div>
      {!frame.glance && (
        <footer className={styles.actionRow}>
          <Link
            className={styles.actionPill}
            to={`/ai-providers?credit-budget=${encodeURIComponent(credit.id)}`}
          >
            {t('apiCredits.edit')}
            <span className={styles.srOnly}>
              {' '}
              · {credit.provider} · {keyLabel}
            </span>
          </Link>
          {onRefresh && (
            <button
              type="button"
              className={styles.actionPill}
              disabled={refreshing}
              onClick={onRefresh}
            >
              <IconRefreshCw size={13} className={refreshing ? styles.spinning : undefined} />
              {t('auth_files.quota_refresh_single')}
            </button>
          )}
        </footer>
      )}
    </QuotaCardFrame>
  );
}
