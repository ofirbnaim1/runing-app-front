import { RouterProvider } from 'react-router';
import { router } from './routes';
import { SessionProvider } from './session-provider';
import { PlanningAuthProvider } from './planning-auth-provider';
import { InstallAppPrompt } from './components/InstallAppPrompt';

export default function App() {
  return (
    <SessionProvider>
      <PlanningAuthProvider>
        <RouterProvider router={router} />
        <InstallAppPrompt />
      </PlanningAuthProvider>
    </SessionProvider>
  );
}
