import { useTranslation } from 'react-i18next';
import { readCreditBudgetDraft, type CreditBudgetDraft } from '../../creditBudget';
import styles from './sharedForm.module.scss';
import creditStyles from './CreditBudgetEditor.module.scss';

export function CreditBudgetEditor({
  value,
  estimatedBalance,
  disabled,
  onChange,
}: {
  value?: CreditBudgetDraft;
  estimatedBalance?: number;
  disabled: boolean;
  onChange: (value: CreditBudgetDraft) => void;
}) {
  const { t } = useTranslation();
  const draft = value ?? readCreditBudgetDraft();
  const showEstimate = estimatedBalance !== undefined && !draft.balanceEdited;
  const patch = (change: Partial<CreditBudgetDraft>) => onChange({ ...draft, ...change });
  return (
    <fieldset className={creditStyles.block} disabled={disabled}>
      <legend>{t('apiCredits.optionalBudget')}</legend>
      <label className={creditStyles.toggle}>
        <input
          type="checkbox"
          checked={draft.enabled}
          onChange={(e) => patch({ enabled: e.target.checked })}
        />
        {t('apiCredits.track')}
      </label>
      {draft.enabled && (
        <>
          <p className={creditStyles.hint}>{t('apiCredits.baselineHint')}</p>
          <div className={creditStyles.fields}>
            <label>
              {t('apiCredits.budget')}
              <input
                className={styles.input}
                type="number"
                min="0"
                step="any"
                value={draft.budget}
                onChange={(e) => patch({ budget: e.target.value })}
              />
            </label>
            <label>
              <span>
                {t('apiCredits.balance')}
                {showEstimate && <small> · {t('apiCredits.estimated')}</small>}
              </span>
              <input
                className={styles.input}
                type="number"
                min="0"
                step="any"
                value={showEstimate ? Number(estimatedBalance.toFixed(6)) : draft.balance}
                onChange={(e) => patch({ balance: e.target.value, balanceEdited: true })}
              />
            </label>
            <label>
              {t('apiCredits.renewal')}
              <input
                className={styles.input}
                type="date"
                data-credit-date={draft.id}
                value={draft.resetDate}
                onChange={(e) =>
                  patch({
                    resetDate: e.target.value,
                    ...(!e.target.value ? { resetTime: '', resetZone: '' } : {}),
                  })
                }
              />
            </label>
            <label>
              {t('apiCredits.resetTime')}
              <input
                className={styles.input}
                type="time"
                step="60"
                disabled={!draft.resetDate}
                value={draft.resetTime ?? ''}
                onChange={(e) =>
                  patch({
                    resetTime: e.target.value,
                    resetZone: e.target.value
                      ? draft.resetZone || Intl.DateTimeFormat().resolvedOptions().timeZone
                      : '',
                  })
                }
              />
            </label>
          </div>
          {draft.resetTime && draft.resetZone && (
            <p className={creditStyles.hint}>{draft.resetZone}</p>
          )}
          <p className={creditStyles.hint}>{t('apiCredits.renewalHint')}</p>
          <label className={creditStyles.toggle}>
            <input
              type="checkbox"
              checked={draft.sharedPool === true}
              onChange={(e) => patch({ sharedPool: e.target.checked })}
            />
            {t('apiCredits.share')}
          </label>
          {draft.sharedPool && <p className={creditStyles.hint}>{t('apiCredits.shareHint')}</p>}
          <details>
            <summary>{t('apiCredits.advancedPrices')}</summary>
            <label>
              {t('apiCredits.pricesHint')}
              <textarea
                className={styles.input}
                rows={5}
                value={draft.prices}
                spellCheck={false}
                placeholder={
                  '{"model-id":{"input":3,"output":15,"cache-read":0.3,"cache-write":3.75}}'
                }
                onChange={(e) => patch({ prices: e.target.value })}
              />
            </label>
          </details>
        </>
      )}
    </fieldset>
  );
}
