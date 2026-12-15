import { useState, type ReactNode, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { IconChevronDown } from '@/components/ui/icons';
import { ProviderArtwork } from '@/components/common/ProviderArtwork';
import type { ResolvedTheme } from '@/types';
import {
  getAuthFileIcon,
  getThemeSurfaceIconBackground,
  getTypeLabel,
  isThemeSurfaceIconProvider,
} from '@/features/authFiles/constants';
import styles from './QuotaCard.module.scss';

export type QuotaCardFrameProps = {
  providerType: string;
  displayName: string;
  resolvedTheme: ResolvedTheme;
  entranceDelayMs?: number | null;
  glance?: boolean;
  onToggleGlance?: () => void;
  children: ReactNode;
};

// Subscription and API-key cards share the same header, layout and motion.
export function QuotaCardFrame({
  providerType,
  displayName,
  resolvedTheme,
  entranceDelayMs,
  glance,
  onToggleGlance,
  children,
}: QuotaCardFrameProps) {
  const { t } = useTranslation();
  const iconSrc = getAuthFileIcon(providerType, resolvedTheme);
  const typeLabel = getTypeLabel(t, providerType);
  // Capture the entrance delay only at mount, without a render-time ref read.
  const [mountEntranceDelayMs] = useState<number | null>(entranceDelayMs ?? null);
  const entranceStyle =
    mountEntranceDelayMs === null
      ? undefined
      : ({ '--card-delay': `${mountEntranceDelayMs}ms` } as CSSProperties);
  return (
    <article
      className={`${styles.card} ${mountEntranceDelayMs === null ? '' : styles.cardEnter} ${
        glance ? styles.cardGlance : ''
      }`}
      style={entranceStyle}
      data-quota-glance={glance ? '' : undefined}
    >
      <header className={styles.head}>
        <span
          className={styles.iconWrap}
          title={typeLabel}
          style={
            isThemeSurfaceIconProvider(providerType)
              ? { background: getThemeSurfaceIconBackground(resolvedTheme) }
              : undefined
          }
        >
          <ProviderArtwork provider={providerType} src={iconSrc} className={styles.icon}>
            <span className={styles.iconFallback}>{typeLabel.slice(0, 1).toUpperCase()}</span>
          </ProviderArtwork>
        </span>
        <span className={styles.fileName} title={displayName}>
          {displayName}
        </span>
        {glance !== undefined && (
          <button
            type="button"
            className={styles.glanceToggle}
            onClick={onToggleGlance}
            aria-expanded={!glance}
            aria-label={`${t(glance ? 'card_layout.show_details' : 'card_layout.hide_details')}: ${displayName}`}
            title={t(glance ? 'card_layout.show_details' : 'card_layout.hide_details')}
          >
            <IconChevronDown size={14} />
          </button>
        )}
      </header>
      {children}
    </article>
  );
}
