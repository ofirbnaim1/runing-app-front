import { RouterProvider } from 'react-router';
import { router } from './routes';
import { SessionProvider } from './session-provider';
import { CoachSessionProvider } from './coach-session';
import { PlanningAuthProvider } from './planning-auth-provider';

export default function App() {
  return (
    <SessionProvider>
      <CoachSessionProvider>
        <PlanningAuthProvider>
          <RouterProvider router={router} />
        </PlanningAuthProvider>
      </CoachSessionProvider>
    </SessionProvider>
  );
}
