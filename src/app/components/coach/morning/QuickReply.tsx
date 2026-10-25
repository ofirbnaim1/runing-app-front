import { useEffect, useState, type FormEvent } from 'react';
import { Send } from 'lucide-react';
import { fetchWorkoutThread, postWorkoutComment } from '../../../api/workout-threads';
import { toApiError } from '../../../api/client';
import { t } from '../../../i18n/i18n.ts';
import { parseThreadKey } from '../../../utils/needsAttention';

type QuickReplyProps = {
  threadKey: string;
  athleteEmail: string;
  name: string;
  /** The reply went out: the card can leave the inbox. */
  onSent: () => void;
};

/**
 * A new message, answered from the inbox card: the athlete's last message as a bubble and one
 * line to reply. Reading the thread does not mark it read; only the athlete page does.
 */
export function QuickReply({ threadKey, athleteEmail, name, onSent }: QuickReplyProps) {
  const thread = parseThreadKey(threadKey);
  const [quote, setQuote] = useState('');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!thread) return undefined;
    let cancelled = false;
    fetchWorkoutThread(thread.kind, thread.id, athleteEmail)
      .then((result) => {
        const last = [...(result.comments ?? [])].reverse().find((comment) => !comment.isMine);
        if (!cancelled) setQuote(last?.text?.trim() ?? '');
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // The thread is identified by its key; `thread` is a new object every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threadKey, athleteEmail]);

  if (!thread) return null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const value = text.trim();
    if (!value || sending) return;
    setSending(true);
    setError('');
    try {
      await postWorkoutComment(thread.kind, thread.id, athleteEmail, value);
      setText('');
      onSent();
    } catch (failure) {
      const message = toApiError(failure).message || t('Check your connection and try again.');
      setError(t("Couldn't send the reply. {message}", { message }));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {quote ? <p className="g-cm-quote" dir="auto" title={t('Last message')}>{quote}</p> : null}
      <form className="g-cm-reply" onSubmit={(event) => void submit(event)}>
        <input
          type="text"
          dir="auto"
          value={text}
          maxLength={1000}
          placeholder={t('Quick reply…')}
          aria-label={t('Reply to {name}', { name })}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => event.stopPropagation()}
        />
        <button type="submit" className="g-icon-btn shrink-0" disabled={sending || !text.trim()} aria-label={t('Send')} title={t('Send')}>
          <Send className="rtl:-scale-x-100" aria-hidden="true" />
        </button>
      </form>
      {error ? <p className="g-small m-0 break-words text-missed" role="alert">{error}</p> : null}
    </div>
  );
}
