import { Link } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';
import { Button } from '../components/ui/Button';

export function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#060a14] px-6 text-center text-slate-100">
      <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-indigo-500/30 bg-indigo-500/12 text-indigo-400">
        <Compass className="h-7 w-7" />
      </div>
      <p className="font-mono text-xs font-semibold uppercase tracking-[0.2em] text-indigo-400">
        404 · Not Found
      </p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight text-white">
        This route doesn't exist in DeployZen
      </h1>
      <p className="mt-2 max-w-md text-sm text-slate-400">
        The page you requested may have moved or been removed. Head back to the dashboard or landing page.
      </p>
      <div className="mt-7 flex items-center gap-3">
        <Link to="/dashboard">
          <Button variant="primary" size="md" icon={<ArrowLeft className="h-4 w-4" />}>
            Go to Dashboard
          </Button>
        </Link>
        <Link to="/">
          <Button variant="secondary" size="md">
            Landing Page
          </Button>
        </Link>
      </div>
    </div>
  );
}
