import type { ReactNode } from 'react';
import { BottomSheet } from '../ui/bottom-sheet';
import { GlassCard } from '../glass';
import { t } from '../../i18n/i18n.ts';
import { WORKOUT_TYPE_LABELS } from './library-folders';
import {
  GUIDE_GRAMMAR,
  GUIDE_INTENSITIES,
  GUIDE_NAMING_EXAMPLE,
  GUIDE_NAMING_RULES,
  GUIDE_SECTION_TITLES,
  GUIDE_TYPE_DESCRIPTIONS,
  GUIDE_TYPE_ORDER,
  guideTypeCode,
} from './library-guide-data';

type LibraryGuideProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/** A notation fragment (code, example) is Latin text inside a Hebrew sentence: keep it left-to-right and unbroken. */
function Notation({ children }: { children: string }) {
  return <bdi dir="ltr" className="g-num whitespace-nowrap font-mono text-g-text">{children}</bdi>;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-2.5">
      <h3 className="g-label m-0">{title}</h3>
      {children}
    </section>
  );
}

/** The Library guide: workout types and their codes, how names are built, the notation and the intensity legend. */
export function LibraryGuide({ open, onOpenChange }: LibraryGuideProps) {
  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={t('Library guide')}
      description={t('Codes, names and notation of the Library workouts.')}
      size="xl"
      data-testid="library-guide"
    >
      <div className="flex min-w-0 flex-col gap-6">
        <Section title={t(GUIDE_SECTION_TITLES.types)}>
          <ul className="m-0 flex min-w-0 list-none flex-col gap-2 p-0">
            {GUIDE_TYPE_ORDER.map((type) => (
              <li key={type}>
                <GlassCard variant="tile" padding="sm" className="flex min-w-0 items-start gap-3" data-testid="library-guide-type">
                  <span className="g-badge g-badge-plain shrink-0"><Notation>{guideTypeCode(type)}</Notation></span>
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="min-w-0 break-words font-semibold text-g-text">{t(WORKOUT_TYPE_LABELS[type])}</span>
                    <span className="g-small g-muted min-w-0 break-words">{t(GUIDE_TYPE_DESCRIPTIONS[type])}</span>
                  </span>
                </GlassCard>
              </li>
            ))}
          </ul>
        </Section>

        <Section title={t(GUIDE_SECTION_TITLES.naming)}>
          <p className="m-0"><Notation>{GUIDE_NAMING_EXAMPLE}</Notation></p>
          <ul className="m-0 flex min-w-0 list-disc flex-col gap-1.5 ps-5">
            {GUIDE_NAMING_RULES.map((rule) => (
              <li key={rule} className="g-small min-w-0 break-words text-g-text-2">{t(rule)}</li>
            ))}
          </ul>
        </Section>

        <Section title={t(GUIDE_SECTION_TITLES.grammar)}>
          <div className="min-w-0 overflow-x-auto">
            <table className="w-full min-w-[20rem] border-collapse text-start" data-testid="library-guide-grammar">
              <thead>
                <tr className="g-small g-muted">
                  <th scope="col" className="px-2 py-1.5 text-start font-medium">{t('Symbol')}</th>
                  <th scope="col" className="px-2 py-1.5 text-start font-medium">{t('Meaning')}</th>
                  <th scope="col" className="px-2 py-1.5 text-start font-medium">{t('Example')}</th>
                </tr>
              </thead>
              <tbody>
                {GUIDE_GRAMMAR.map((row) => (
                  <tr key={row.symbol} className="border-t border-g-hair">
                    <td className="px-2 py-2 text-start align-top"><Notation>{row.symbol}</Notation></td>
                    <td className="g-small px-2 py-2 text-start align-top text-g-text-2">{t(row.meaning)}</td>
                    <td className="px-2 py-2 text-start align-top"><Notation>{row.example}</Notation></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>

        <Section title={t(GUIDE_SECTION_TITLES.intensity)}>
          <ul className="m-0 flex min-w-0 list-none flex-col gap-2 p-0">
            {GUIDE_INTENSITIES.map((row) => (
              <li key={row.target}>
                <GlassCard variant="tile" padding="sm" className="flex min-w-0 items-start gap-3" data-testid="library-guide-intensity">
                  <span className="g-badge g-badge-plain shrink-0"><Notation>{row.code}</Notation></span>
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="min-w-0 break-words font-semibold text-g-text">{t(row.label)} · <Notation>{`Z${row.zone}`}</Notation></span>
                    <span className="g-small g-muted min-w-0 break-words">{t(row.hint)}</span>
                  </span>
                </GlassCard>
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </BottomSheet>
  );
}
