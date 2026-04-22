import { RouterProvider } from 'react-router';
import { router } from './routes';
import { SessionProvider } from './session-provider';

export default function App() {
  return (
    <SessionProvider>
      <RouterProvider router={router} />
    </SessionProvider>
  );
}
