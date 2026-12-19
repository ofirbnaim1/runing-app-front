import { useEffect, useRef } from 'react';
import { t } from '../../i18n/i18n.ts';
import { cn } from './utils';
import { COMPOSER_EMOJI } from './emoji.ts';

export { COMPOSER_EMOJI, insertAtCursor } from './emoji.ts';

/** A small grid of emoji beside a composer; a pick goes in at the cursor. Closes on Escape or a tap outside it
    (the toggle that opens it carries data-emoji-toggle). */
export function EmojiPicker({ onPick, onClose, placement = 'above', className }: {
  onPick: (emoji: string) => void;
  onClose: () => void;
  placement?: 'above' | 'below';
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const onDown = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node) && !(event.target as HTMLElement).closest('[data-emoji-toggle]')) onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // Escape closes the picker only, not the dialog the composer sits in.
      event.stopPropagation();
      onClose();
    };
    // On window, capture phase: ahead of the dialog's own Escape listener on the document.
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [onClose]);
  return (
    <div
      ref={ref}
      className={cn('g-menu-surface absolute start-0 z-[5] grid grid-cols-8 gap-0.5 rounded-[16px] p-2', placement === 'above' ? 'bottom-full mb-2' : 'top-full mt-2', className)}
      role="group"
      aria-label={t('Add an emoji')}
      data-testid="emoji-picker"
    >
      {COMPOSER_EMOJI.map((emoji) => (
        <button key={emoji} type="button" className="grid h-9 w-9 place-items-center rounded-[10px] border-0 bg-transparent p-0 text-[22px] leading-none hover:bg-white/[0.1]" onClick={() => onPick(emoji)}>
          {emoji}
        </button>
      ))}
    </div>
  );
}
