import { RouterProvider } from 'react-router';
import { router } from './routes';
import { SessionProvider } from './session-provider';
import { PlanningAuthProvider } from './planning-auth-provider';
import { InstallAppPrompt } from './components/InstallAppPrompt';
import { I18nProvider } from './i18n/I18nProvider';
import { BrandSplash } from './components/brand/BrandSplash';
import { TopLoadingBar } from './components/brand/TopLoadingBar';
import { AppNameSync } from './components/brand/AppNameSync';
import { AppMovedReporter } from './components/AppMovedReporter';
import { AppTooltip } from './components/ui/app-tooltip';

export default function App() {
  return (
    <I18nProvider>
      <SessionProvider>
        <PlanningAuthProvider>
          <RouterProvider router={router} />
          <InstallAppPrompt />
          <TopLoadingBar />
          <AppNameSync />
          <AppMovedReporter />
          <AppTooltip />
          <BrandSplash />
        </PlanningAuthProvider>
      </SessionProvider>
    </I18nProvider>
  );
}
