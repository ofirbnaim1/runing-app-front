import { useEffect, useState } from 'react';
import { cn } from '../ui/utils';
import { t } from '../../i18n/i18n.ts';
import { getInitials } from './glass-utils.ts';

export type GlassAvatarProps = {
  name?: string | null;
  email?: string | null;
  imageUrl?: string | null;
  /** sm 32px · md 44px (default) · lg 64px. */
  size?: 'sm' | 'md' | 'lg';
  className?: string;
};

/** Round avatar: the profile image when it loads, otherwise initials from the name (or email). */
export function GlassAvatar({ name, email, imageUrl, size = 'md', className }: GlassAvatarProps) {
  const [failed, setFailed] = useState(false);
  const src = imageUrl?.trim() || '';

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const initials = getInitials(name, email);
  const showImage = Boolean(src) && !failed;

  return (
    <span className={cn('g-avatar', size === 'sm' && 'g-avatar-sm', size === 'lg' && 'g-avatar-lg', className)} data-glass="avatar">
      {showImage ? (
        <img src={src} alt={t('{name} profile', { name: name?.trim() || email?.trim() || t('User') })} onError={() => setFailed(true)} />
      ) : (
        <span aria-hidden="true">{initials}</span>
      )}
    </span>
  );
}
