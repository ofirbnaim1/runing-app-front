import { BarChart3, ChevronRight, ClipboardCheck, TrendingUp } from 'lucide-react';
import { Link } from 'react-router';
import { AuthBrand, AuthHeadline } from '../components/auth/AuthBrand';
import { APP_NAME } from '../brand';

const FEATURES = [
  { title: 'Compare Workouts', body: 'Side by side, by distance, time or lap.', icon: BarChart3, color: 'var(--g-actual)' },
  { title: 'Planned vs Actual', body: 'See how each run matched the plan, step by step.', icon: ClipboardCheck, color: 'var(--g-planned)' },
  { title: 'Track Progress', body: 'Weekly volume, heart-rate zones and compliance.', icon: TrendingUp, color: 'var(--g-partial)' },
] as const;

export function Welcome() {
  return (
    <div className="app-screen flex flex-col text-g-text">
      <div className="mx-auto flex w-full max-w-[1250px] flex-1 flex-col gap-8 px-4 pb-8 pt-8 sm:px-6 lg:justify-center lg:gap-10 lg:px-12 lg:py-16">
        <AuthBrand />

        <div className="flex min-w-0 flex-col gap-5">
          <h1 className="sr-only">Welcome to {APP_NAME}</h1>
          <AuthHeadline className="text-[38px] sm:text-[48px] lg:text-[72px]" />
          <p className="g-sub m-0 max-w-[560px] text-base leading-relaxed lg:text-[17px]">
            Track, compare and improve your running against your training plan. Coaches build and assign structured
            workouts, Garmin syncs the result, and {APP_NAME} shows planned against actual.
          </p>
        </div>

        <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-3 lg:max-w-[760px] lg:gap-4">
          {FEATURES.map(({ title, body, icon: Icon, color }) => (
            <li key={title} className="g-glass g-card g-pad-md flex min-w-0 items-start gap-3 sm:flex-col sm:gap-2.5">
              <Icon className="mt-0.5 h-4 w-4 shrink-0 sm:mt-0" style={{ color }} aria-hidden="true" />
              <span className="flex min-w-0 flex-col gap-1">
                <span className="g-h3">{title}</span>
                <span className="g-small g-muted">{body}</span>
              </span>
            </li>
          ))}
        </ul>

        <div className="mt-auto flex flex-col gap-4 sm:max-w-[360px] lg:mt-0">
          <Link to="/login" className="g-btn g-btn-accent g-btn-block h-[52px] text-[15px]">
            Sign in
            <ChevronRight aria-hidden="true" />
          </Link>
          <p className="g-small g-muted m-0 text-center sm:text-left">Secure authentication · Your data stays private</p>
        </div>
      </div>

      {/* Dev Tools access: local development only, compiled out of production builds */}
      {import.meta.env.DEV ? (
        <Link to="/dev" className="fixed bottom-4 right-4 opacity-0 hover:opacity-100 focus-visible:opacity-100 transition-opacity">
          <span className="g-btn g-btn-sm">
            Dev Tools
          </span>
        </Link>
      ) : null}
    </div>
  );
}
