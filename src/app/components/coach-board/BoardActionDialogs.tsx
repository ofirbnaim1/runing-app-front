import { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { DayPicker } from '../planning/DayPicker';
import { formatDayLabel } from '../planning/schedule-weeks';
import { t } from '../../i18n/i18n.ts';

// S7-06: the two small dialogs behind the board menu: pick a day for the copy, confirm a removal.

export function DuplicateWorkoutDialog({
  open,
  name,
  fromDate,
  today,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  name: string;
  fromDate: string;
  today: string;
  busy: boolean;
  error: string;
  onCancel: () => void;
  onConfirm: (date: string) => void;
}) {
  const [date, setDate] = useState('');
  useEffect(() => {
    if (open) setDate('');
  }, [open, fromDate]);
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !busy) onCancel(); }}>
      <DialogContent dir="rtl" className="border-g-hair text-g-text sm:max-w-md" data-testid="duplicate-dialog">
        <DialogHeader>
          <DialogTitle className="break-words">{t('Copy {name}', { name })}</DialogTitle>
          <DialogDescription className="text-g-muted">{t('Pick the day for the copy. It goes to the same athlete.')}</DialogDescription>
        </DialogHeader>
        <DayPicker
          label={t('Copy to')}
          value={date}
          onChange={setDate}
          today={today}
          initialWeekStart={fromDate}
          isDisabled={(day) => day === fromDate}
          hint={t('Now on {day}', { day: formatDayLabel(fromDate) })}
        />
        {error ? <p className="m-0 text-missed" role="alert">{error}</p> : null}
        <DialogFooter className="gap-2">
          <button type="button" className="g-btn" onClick={onCancel} disabled={busy}>{t('Cancel')}</button>
          <button type="button" className="g-btn g-btn-accent" disabled={!date || busy} onClick={() => onConfirm(date)}>
            {busy ? t('Copying...') : date ? t('Copy to {day}', { day: formatDayLabel(date) }) : t('Pick a day')}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function RemoveWorkoutDialog({
  open,
  name,
  athlete,
  date,
  busy,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  name: string;
  athlete: string;
  date: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !busy) onCancel(); }}>
      <DialogContent dir="rtl" className="border-g-hair text-g-text sm:max-w-md" data-testid="remove-dialog">
        <DialogHeader>
          <DialogTitle className="break-words">{t('Remove {name}?', { name })}</DialogTitle>
          <DialogDescription className="text-g-muted">
            {t('It is removed from {athlete} on {day}.', { athlete, day: formatDayLabel(date) })}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <button type="button" className="g-btn" onClick={onCancel} disabled={busy}>{t('Keep it')}</button>
          <button type="button" className="g-btn border-missed/45 text-missed" onClick={onConfirm} disabled={busy} data-testid="remove-confirm">
            {busy ? t('Removing...') : t('Remove')}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
