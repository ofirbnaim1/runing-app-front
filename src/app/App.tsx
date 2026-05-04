import { RouterProvider } from 'react-router';
import { router } from './routes';
import { SessionProvider } from './session-provider';
import { CoachSessionProvider } from './coach-session';

export default function App() {
  return (
    <SessionProvider>
      <CoachSessionProvider>
        <RouterProvider router={router} />
      </CoachSessionProvider>
    </SessionProvider>
  );
}
