import { forwardRef, useState, type ComponentProps } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { cn } from '../ui/utils';
import { t } from '../../i18n/i18n.ts';

type GlassPasswordInputProps = Omit<ComponentProps<'input'>, 'type'>;

/** Glass password field (`g-input`) with a show / hide toggle. Same behaviour as ui/PasswordInput. */
export const GlassPasswordInput = forwardRef<HTMLInputElement, GlassPasswordInputProps>(
  ({ className, ...props }, ref) => {
    const [visible, setVisible] = useState(false);

    return (
      <div className="relative w-full min-w-0">
        <input
          {...props}
          ref={ref}
          type={visible ? 'text' : 'password'}
          className={cn('g-input pe-12', className)}
        />
        <button
          type="button"
          aria-label={visible ? t('Hide password') : t('Show password')}
          aria-pressed={visible}
          onClick={() => setVisible((current) => !current)}
          className="absolute end-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-g-sm text-g-muted transition-colors hover:text-g-text focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--g-accent)]"
        >
          {visible ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
        </button>
      </div>
    );
  },
);

GlassPasswordInput.displayName = 'GlassPasswordInput';
