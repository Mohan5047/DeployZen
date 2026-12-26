import { useEffect, useState } from 'react';
import { GitBranch, Rocket } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import { REGIONS } from '../../data/mockData';
import type { Framework } from '../../types';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { Toggle } from '../ui/Toggle';

const FRAMEWORKS: Framework[] = ['Next.js', 'React', 'Vite', 'Node.js', 'FastAPI', 'Go', 'Docker', 'Astro'];

const FRAMEWORK_DEFAULTS: Record<Framework, { build: string; out: string }> = {
  'Next.js': { build: 'npm run build', out: '.next' },
  React: { build: 'npm run build', out: 'dist' },
  Vite: { build: 'vite build', out: 'dist' },
  'Node.js': { build: 'pnpm build', out: 'dist' },
  FastAPI: { build: 'docker build -t app .', out: '/app' },
  Go: { build: 'go build -o server .', out: 'bin' },
  Docker: { build: 'docker compose build', out: 'image:latest' },
  Astro: { build: 'npm run build', out: 'dist' },
};

interface CreateProjectModalProps {
  open: boolean;
  onClose: () => void;
}

export function CreateProjectModal({ open, onClose }: CreateProjectModalProps) {
  const { createProjectAsync, settings } = useApp();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [repo, setRepo] = useState('');
  const [branch, setBranch] = useState(settings.account.defaultBranch);
  const [framework, setFramework] = useState<Framework>('Next.js');
  const [region, setRegion] = useState(settings.account.defaultRegion);
  const [buildCommand, setBuildCommand] = useState(FRAMEWORK_DEFAULTS['Next.js'].build);
  const [outputDir, setOutputDir] = useState(FRAMEWORK_DEFAULTS['Next.js'].out);
  const [autoDeploy, setAutoDeploy] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setError('');
    }
  }, [open]);

  const handleFrameworkChange = (fw: Framework) => {
    setFramework(fw);
    setBuildCommand(FRAMEWORK_DEFAULTS[fw].build);
    setOutputDir(FRAMEWORK_DEFAULTS[fw].out);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Project name is required.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const created = await createProjectAsync({
        name,
        description,
        repo,
        branch,
        framework,
        region,
        buildCommand,
        outputDir,
        autoDeploy,
      });
      setName('');
      setDescription('');
      setRepo('');
      onClose();
      navigate(`/projects/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create project.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create New Project"
      description="Import a Git repository and launch your first zero-downtime deployment."
      size="lg"
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            loading={submitting}
            icon={<Rocket className="h-3.5 w-3.5" />}
            onClick={handleSubmit}
          >
            Create & Deploy
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Project Name <span className="text-rose-400">*</span>
            </label>
            <input
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError('');
              }}
              placeholder="e.g. Stellar Billing UI"
              className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
            />
            {error && <p className="mt-1 text-[11px] text-rose-400">{error}</p>}
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Git Repository</label>
            <div className="relative">
              <GitBranch className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                value={repo}
                onChange={(e) => setRepo(e.target.value)}
                placeholder="acme-cloud/stellar-billing"
                className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] py-2 pl-9 pr-3.5 font-mono text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
              />
            </div>
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-300">Description</label>
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Short summary of what this service does..."
            className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-300">Framework Preset</label>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {FRAMEWORKS.map((fw) => (
              <button
                key={fw}
                type="button"
                onClick={() => handleFrameworkChange(fw)}
                className={`cursor-pointer rounded-xl border px-3 py-2 text-xs font-medium transition ${
                  framework === fw
                    ? 'border-indigo-500/70 bg-indigo-500/15 text-indigo-200'
                    : 'border-slate-800 bg-[#090f1d] text-slate-400 hover:border-slate-700 hover:text-slate-200'
                }`}
              >
                {fw}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Production Branch</label>
            <input
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] px-3.5 py-2 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Deployment Region</label>
            <select
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] px-3.5 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
            >
              {REGIONS.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label} ({r.id})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Build Command</label>
            <input
              value={buildCommand}
              onChange={(e) => setBuildCommand(e.target.value)}
              className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] px-3.5 py-2 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Output Directory</label>
            <input
              value={outputDir}
              onChange={(e) => setOutputDir(e.target.value)}
              className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] px-3.5 py-2 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#090f1d] px-4 py-3">
          <div>
            <p className="text-xs font-medium text-white">Automatic CI/CD Deployments</p>
            <p className="text-[11px] text-slate-500">
              Automatically build and deploy on every push to <span className="font-mono text-slate-300">{branch || 'main'}</span>
            </p>
          </div>
          <Toggle checked={autoDeploy} onChange={setAutoDeploy} label="Automatic CI/CD deployments" />
        </div>
      </form>
    </Modal>
  );
}
