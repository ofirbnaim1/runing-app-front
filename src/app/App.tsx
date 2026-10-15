import { RouterProvider } from 'react-router';
import { router } from './routes';
import { SessionProvider } from './session-provider';
import { PlanningAuthProvider } from './planning-auth-provider';
import { InstallAppPrompt } from './components/InstallAppPrompt';
import { I18nProvider } from './i18n/I18nProvider';

export default function App() {
  return (
    <I18nProvider>
      <SessionProvider>
        <PlanningAuthProvider>
          <RouterProvider router={router} />
          <InstallAppPrompt />
        </PlanningAuthProvider>
      </SessionProvider>
    </I18nProvider>
  );
}
