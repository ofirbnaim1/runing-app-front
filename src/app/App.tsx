import { RouterProvider } from 'react-router';
import { router } from './routes';
import { SessionProvider } from './session-provider';
import { CoachSessionProvider } from './coach-session';
import { PlanningAuthProvider } from './planning-auth-provider';
import { InstallAppPrompt } from './components/InstallAppPrompt';

export default function App() {
  return (
    <SessionProvider>
      <CoachSessionProvider>
        <PlanningAuthProvider>
          <RouterProvider router={router} />
          <InstallAppPrompt />
        </PlanningAuthProvider>
      </CoachSessionProvider>
    </SessionProvider>
  );
}
