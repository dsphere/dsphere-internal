import React from 'react';
import { Sparkles, ArrowRight } from 'lucide-react';
import UiButton from '../uicontrols/UiButton';

export interface TrialWorkspaceFooterBannerProps {
  endsAt: string | null | undefined;
  language: string;
  t: (key: string) => string;
  onUpgrade: () => void;
  /** When false (no Settings access), toolbar shows fallback hint instead of primary upgrade label. */
  canOpenSettingsUpgrade: boolean;
}

const TrialWorkspaceFooterBanner: React.FC<TrialWorkspaceFooterBannerProps> = ({
  endsAt,
  language,
  t,
  onUpgrade,
  canOpenSettingsUpgrade,
}) => {
  const locale = language === 'zh' ? 'zh-CN' : 'en-US';
  let dateLabel = '';
  if (endsAt) {
    const parsed = new Date(endsAt);
    if (!Number.isNaN(parsed.getTime())) {
      dateLabel = parsed.toLocaleDateString(locale, { year: 'numeric', month: 'short', day: 'numeric' });
    }
  }

  const badge = t('trial.footer.badge');
  const message = t('trial.footer.message');
  const endsCopy = t('trial.footer.ends');
  const upgrade = t('trial.footer.upgrade');
  const upgradeHint = t('trial.footer.upgradeHint');

  return (
    <footer
      role="region"
      aria-label={message}
      className="shrink-0 border-t border-amber-200 bg-gradient-to-r from-amber-50 via-amber-50/95 to-amber-100/80 px-4 py-3 shadow-[0_-4px_12px_rgba(0,0,0,0.04)]"
    >
      <div className="mx-auto flex max-w-[1600px] flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-4">
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
            <Sparkles size={14} className="shrink-0 text-amber-700" aria-hidden />
            {badge}
          </span>
          <div className="min-w-0 text-sm text-amber-950">
            <p className="font-medium leading-snug">{message}</p>
            {dateLabel ? (
              <p className="mt-0.5 text-xs text-amber-800/90">
                {endsCopy}: <time dateTime={endsAt || undefined}>{dateLabel}</time>
              </p>
            ) : null}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2 sm:justify-end">
          <UiButton
            type="button"
            onClick={onUpgrade}
            className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-amber-700 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:ring-offset-2"
            title={canOpenSettingsUpgrade ? upgrade : upgradeHint}
          >
            {upgrade}
            <ArrowRight size={16} className="shrink-0" aria-hidden />
          </UiButton>
        </div>
      </div>
    </footer>
  );
};

export default TrialWorkspaceFooterBanner;
