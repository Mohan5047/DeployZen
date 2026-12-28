import { useEffect, useState } from 'react';
import { GitBranch, Rocket, Sparkles } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import { useToast } from '../../context/ToastContext';
import { REGIONS } from '../../data/mockData';
import { repoApi } from '../../services/api';
import type { Framework } from '../../types';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { Toggle } from '../ui/Toggle';

const FRAMEWORKS: Framework[] = [
  'Next.js',
  'React',
  'Vite',
  'Express',
  'Node.js',
  'Static',
  'FastAPI',
  'Go',
  'Docker',
  'Astro',
];

const FRAMEWORK_DEFAULTS: Record<Framework, { build: string; start: string; out: string }> = {
  'Next.js': { build: 'npm run build', start: 'npm run start', out: '.next' },
  React: { build: 'npm run build', start: 'nginx -g "daemon off;"', out: 'dist' },
  Vite: { build: 'npm run build', start: 'nginx -g "daemon off;"', out: 'dist' },
  Express: { build: 'none', start: 'npm start', out: 'dist' },
  'Node.js': { build: 'npm run build', start: 'npm start', out: 'dist' },
  Static: { build: 'none', start: 'nginx -g "daemon off;"', out: '.' },
  FastAPI: { build: 'docker build -t app .', start: 'uvicorn main:app', out: '/app' },
  Go: { build: 'go build -o server .', start: './server', out: 'bin' },
  Docker: { build: 'docker build .', start: 'Dockerfile CMD', out: '/' },
  Astro: { build: 'npm run build', start: 'nginx -g "daemon off;"', out: 'dist' },
};

interface CreateProjectModalProps {
  open: boolean;
  onClose: () => void;
}

export function CreateProjectModal({ open, onClose }: CreateProjectModalProps) {
  const { createProjectAsync, settings } = useApp();
  const toast = useToast();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [repo, setRepo] = useState('');
  const [branch, setBranch] = useState(settings.account.defaultBranch);
  const [availableBranches, setAvailableBranches] = useState<string[]>([]);
  const [framework, setFramework] = useState<Framework>('Vite');
  const [region, setRegion] = useState(settings.account.defaultRegion);
  const [buildCommand, setBuildCommand] = useState(FRAMEWORK_DEFAULTS.Vite.build);
  const [startCommand, setStartCommand] = useState(FRAMEWORK_DEFAULTS.Vite.start);
  const [outputDir, setOutputDir] = useState(FRAMEWORK_DEFAULTS.Vite.out);
  const [healthCheckPath, setHealthCheckPath] = useState('/');
  const [autoDeploy, setAutoDeploy] = useState(true);
  const [inspecting, setInspecting] = useState(false);
  const [detectInfo, setDetectInfo] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setError('');
      setDetectInfo(null);
    }
  }, [open]);

  const handleFrameworkChange = (fw: Framework) => {
    setFramework(fw);
    setBuildCommand(FRAMEWORK_DEFAULTS[fw].build);
    setStartCommand(FRAMEWORK_DEFAULTS[fw].start);
    setOutputDir(FRAMEWORK_DEFAULTS[fw].out);
  };

  const handleInspectRepo = async () => {
    if (!repo.trim()) {
      setError('Enter a repository URL or owner/repo first.');
      return;
    }
    setInspecting(true);
    setError('');
    setDetectInfo(null);
    try {
      const res = await repoApi.inspect({
        repositoryUrl: repo.trim(),
        branch: branch.trim() || undefined,
        detectFramework: true,
      });

      if (!res.repository.accessible) {
        setError(res.repository.error || 'Repository could not be reached.');
        return;
      }

      if (res.repository.branches.length > 0) {
        setAvailableBranches(res.repository.branches);
        setBranch(res.repository.defaultBranch);
      }

      if (res.detection) {
        const detFw = FRAMEWORKS.includes(res.detection.framework as Framework)
          ? (res.detection.framework as Framework)
          : 'Node.js';
        setFramework(detFw);
        setBuildCommand(res.detection.buildCommand);
        setStartCommand(res.detection.startCommand);
        setOutputDir(res.detection.outputDir);
        setHealthCheckPath(res.detection.healthCheckPath);
        setDetectInfo(
          `Detected ${res.detection.framework} (${res.detection.runtime}) · port ${res.detection.internalPort}`
        );
        toast.success('Repository inspected', `Detected ${res.detection.framework} configuration.`);
      } else {
        setDetectInfo(`Connected to ${res.repository.defaultBranch} (${res.repository.branches.length} branches)`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to inspect repository.');
    } finally {
      setInspecting(false);
    }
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
        startCommand,
        outputDir,
        healthCheckPath,
        autoDeploy,
      });
      setName('');
      setDescription('');
      setRepo('');
      setAvailableBranches([]);
      setDetectInfo(null);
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
      description="Connect a Git repository, auto-detect its framework, and launch a containerized deployment."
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
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Git Repository</label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <GitBranch className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                <input
                  value={repo}
                  onChange={(e) => setRepo(e.target.value)}
                  placeholder="https://github.com/org/repo"
                  className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] py-2 pl-9 pr-3 font-mono text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                />
              </div>
              <Button
                variant="secondary"
                size="sm"
                loading={inspecting}
                icon={<Sparkles className="h-3.5 w-3.5 text-indigo-400" />}
                onClick={() => void handleInspectRepo()}
                title="Inspect Git repository & auto-detect framework"
              >
                Detect
              </Button>
            </div>
          </div>
        </div>

        {error && <p className="text-[11px] text-rose-400">{error}</p>}
        {detectInfo && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-200">
            {detectInfo}
          </div>
        )}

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
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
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
            {availableBranches.length > 0 ? (
              <select
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] px-3.5 py-2 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
              >
                {availableBranches.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            ) : (
              <input
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] px-3.5 py-2 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
              />
            )}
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
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Start Command</label>
            <input
              value={startCommand}
              onChange={(e) => setStartCommand(e.target.value)}
              className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] px-3.5 py-2 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Output Directory</label>
            <input
              value={outputDir}
              onChange={(e) => setOutputDir(e.target.value)}
              className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] px-3.5 py-2 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Health Check Path</label>
            <input
              value={healthCheckPath}
              onChange={(e) => setHealthCheckPath(e.target.value)}
              placeholder="/"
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
