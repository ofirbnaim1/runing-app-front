import { LogOut, Settings, User, Shield, KeyRound } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from './ui/dialog';
import { Card } from './ui/card';
import { isGlobalOwner, useSession } from '../session-provider';
import { Button } from './ui/button';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { t } from '../i18n/i18n.ts';

export function SettingsDialog() {
  const navigate = useNavigate();
  const { athleteEmail, garmin, logout, authContext } = useSession();
  const globalOwner = isGlobalOwner(authContext);

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const fullName = authContext?.user?.fullName?.trim() || authContext?.user?.displayName?.trim() || athleteEmail || t('User');
  const initials = fullName.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || 'U';

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" aria-label={t('Settings')} className="g-icon-btn">
          <Settings aria-hidden="true" />
        </button>
      </DialogTrigger>
      <DialogContent className="bg-[#17151D] border-g-hair text-g-text max-w-sm">
        <DialogHeader>
          <DialogTitle>{t('Settings')}</DialogTitle>
          <DialogDescription className="text-g-text-2">
            {t('Manage your account and preferences')}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 mt-4">
          {/* Account Info */}
          <Card className="p-4 bg-white/[0.03] border-g-hair">
            <div className="flex items-center gap-3">
              <Avatar className="w-10 h-10">
                {authContext?.user?.profileImageUrl ? <AvatarImage src={authContext.user.profileImageUrl} alt={t('Profile')} /> : null}
                <AvatarFallback className="bg-blue-500/10 text-blue-400">{initials}</AvatarFallback>
              </Avatar>
              <div>
                <div className="text-sm font-medium">{globalOwner ? t('Global owner account') : garmin?.connected ? t('Garmin connected') : t('Garmin is not connected')}</div>
                <div className="text-xs text-g-muted">{fullName} (<bdi>{athleteEmail || authContext?.user?.email || t('No email')}</bdi>)</div>
                <div className="text-xs text-g-muted mt-1">{t('Avatar: {initials}', { initials })}</div>
              </div>
            </div>
          </Card>

          {/* Security */}
          <Card className="p-4 bg-white/[0.03] border-g-hair">
            <div className="flex items-start gap-3">
              <Shield className="w-5 h-5 text-emerald-400 flex-shrink-0" />
              <div>
                <div className="text-sm font-medium mb-1">{t('Data privacy')}</div>
                <p className="text-xs text-g-text-2">
                  {t('Your workout data is encrypted and stored securely. We never sell your information.')}
                </p>
                <p className="mt-1 flex flex-wrap gap-x-3 text-xs">
                  <Link to="/privacy" className="g-link inline-flex min-h-11 items-center">{t('Privacy Policy')}</Link>
                  <Link to="/terms" className="g-link inline-flex min-h-11 items-center">{t('Terms of Service')}</Link>
                </p>
              </div>
            </div>
          </Card>

          {!globalOwner ? (
            <Button type="button" variant="outline" className="w-full border-g-hair justify-start" onClick={() => navigate('/profile')}>
              <User className="w-4 h-4 me-2" />
              {t('Profile')}
            </Button>
          ) : null}
          <Button type="button" variant="outline" className="w-full border-g-hair justify-start" onClick={() => navigate('/change-password')}>
            <KeyRound className="w-4 h-4 me-2" />
            {t('Change Password')}
          </Button>

          <button
            onClick={handleLogout}
            className="w-full py-3 px-4 bg-white/[0.08] hover:bg-white/[0.12] border border-g-hair hover:border-g-hair rounded-lg text-g-text font-medium transition-all duration-200 flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            {t('Sign out')}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
