import { useEffect, useMemo, useState } from 'react';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';

type UserRoleHeaderProps = {
  name: string;
  email?: string;
  profileImageUrl?: string | null;
  role: 'Coach' | 'Owner';
};

export function UserRoleHeader({ name, email = '', profileImageUrl = '', role }: UserRoleHeaderProps) {
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [profileImageUrl]);

  const initials = useMemo(() => {
    const source = name.trim() || email.trim() || 'U';
    return source
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'U';
  }, [email, name]);

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-800 bg-zinc-950/95 backdrop-blur">
      <div className="flex w-full min-w-0 items-center gap-3 px-4 pb-3 pt-3 pt-safe">
        <Avatar className="h-12 w-12 shrink-0 border border-zinc-700 bg-zinc-900">
          {profileImageUrl && !imageFailed ? (
            <AvatarImage
              src={profileImageUrl}
              alt={`${name || role} profile`}
              className="object-cover"
              onError={() => setImageFailed(true)}
            />
          ) : null}
          <AvatarFallback className="bg-zinc-800 text-sm font-semibold text-zinc-100">
            {initials}
          </AvatarFallback>
        </Avatar>

        <div className="min-w-0">
          <p className="truncate text-base font-semibold text-zinc-100">
            {name.trim() || email.trim() || role}
          </p>
          <p className="truncate text-sm text-zinc-400">{role}</p>
        </div>
      </div>
    </header>
  );
}
