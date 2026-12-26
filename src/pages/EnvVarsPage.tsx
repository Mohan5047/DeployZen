import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Eye,
  EyeOff,
  FileUp,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { EnvironmentType, EnvVariable } from '../types';
import { EnvBadge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { CopyButton } from '../components/ui/CopyButton';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { Toggle } from '../components/ui/Toggle';
import { maskSecret } from '../utils/format';

const ALL_ENVS: EnvironmentType[] = ['production', 'preview', 'development'];

export function EnvVarsPage() {
  const { projects, envVars, addEnvVar, updateEnvVar, deleteEnvVar, revealEnvVar, bulkImportEnvVars } = useApp();
  const [searchParams] = useSearchParams();

  const [projectFilter, setProjectFilter] = useState<string>(
    searchParams.get('project') || 'all-view'
  );
  const [envFilter, setEnvFilter] = useState<EnvironmentType | 'all'>('all');
  const [search, setSearch] = useState('');
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [revealedValues, setRevealedValues] = useState<Record<string, string>>({});

  // Add / Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<EnvVariable | null>(null);
  const [formKey, setFormKey] = useState('');
  const [formValue, setFormValue] = useState('');
  const [formProjectId, setFormProjectId] = useState('all');
  const [formEnvs, setFormEnvs] = useState<EnvironmentType[]>(['production', 'preview']);
  const [formSensitive, setFormSensitive] = useState(true);
  const [formNote, setFormNote] = useState('');
  const [formError, setFormError] = useState('');

  // Bulk import modal
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importProjectId, setImportProjectId] = useState(projects[0]?.id || 'all');
  const [importEnvs, setImportEnvs] = useState<EnvironmentType[]>(['production']);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<EnvVariable | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return envVars.filter((v) => {
      const matchProj =
        projectFilter === 'all-view' ||
        v.projectId === projectFilter ||
        (projectFilter !== 'all' && v.projectId === 'all');
      const matchEnv = envFilter === 'all' || v.environments.includes(envFilter);
      const matchQ =
        !q ||
        v.key.toLowerCase().includes(q) ||
        (v.note || '').toLowerCase().includes(q);
      return matchProj && matchEnv && matchQ;
    });
  }, [envVars, projectFilter, envFilter, search]);

  const toggleReveal = async (item: EnvVariable) => {
    const next = !revealedIds[item.id];
    if (next && item.isSensitive && !revealedValues[item.id]) {
      const decrypted = await revealEnvVar(item.projectId, item.id);
      if (decrypted !== null) {
        setRevealedValues((prev) => ({ ...prev, [item.id]: decrypted }));
      } else {
        return;
      }
    }
    setRevealedIds((prev) => ({ ...prev, [item.id]: next }));
  };

  const openAddModal = () => {
    setEditing(null);
    setFormKey('');
    setFormValue('');
    setFormProjectId(projectFilter !== 'all-view' ? projectFilter : 'all');
    setFormEnvs(['production', 'preview']);
    setFormSensitive(true);
    setFormNote('');
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (item: EnvVariable) => {
    setEditing(item);
    setFormKey(item.key);
    setFormValue(item.value);
    setFormProjectId(item.projectId);
    setFormEnvs([...item.environments]);
    setFormSensitive(item.isSensitive);
    setFormNote(item.note || '');
    setFormError('');
    setModalOpen(true);
  };

  const toggleFormEnv = (env: EnvironmentType) => {
    setFormEnvs((prev) =>
      prev.includes(env) ? prev.filter((e) => e !== env) : [...prev, env]
    );
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedKey = formKey.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
    if (!cleanedKey) {
      setFormError('Variable key is required.');
      return;
    }
    if (!formValue.trim()) {
      setFormError('Variable value is required.');
      return;
    }
    if (formEnvs.length === 0) {
      setFormError('Select at least one environment.');
      return;
    }

    if (editing) {
      updateEnvVar(editing.id, {
        key: cleanedKey,
        value: formValue,
        projectId: formProjectId,
        environments: formEnvs,
        isSensitive: formSensitive,
        note: formNote.trim() || undefined,
      });
    } else {
      addEnvVar({
        key: cleanedKey,
        value: formValue,
        projectId: formProjectId,
        environments: formEnvs,
        isSensitive: formSensitive,
        note: formNote.trim() || undefined,
      });
    }
    setModalOpen(false);
  };

  const handleBulkImport = () => {
    const count = bulkImportEnvVars(importProjectId, importEnvs, importText);
    if (count > 0) {
      setImportText('');
      setImportOpen(false);
    }
  };

  const getProjectLabel = (id: string) => {
    if (id === 'all') return 'Shared (All Projects)';
    return projects.find((p) => p.id === id)?.name || id;
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">Environment Variables</h2>
          <p className="mt-1 text-sm text-slate-400">
            Securely manage encrypted secrets and runtime configuration per project and environment.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon={<FileUp className="h-3.5 w-3.5" />}
            onClick={() => setImportOpen(true)}
          >
            Import .env
          </Button>
          <Button
            variant="primary"
            size="sm"
            icon={<Plus className="h-3.5 w-3.5" />}
            onClick={openAddModal}
          >
            Add Variable
          </Button>
        </div>
      </div>

      {/* Filters + Env Tabs */}
      <div className="dz-surface space-y-3 rounded-2xl p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search variable keys or notes..."
              className="w-full rounded-xl border border-slate-800 bg-[#080e1d] py-2 pl-10 pr-4 font-mono text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <select
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="rounded-xl border border-slate-800 bg-[#080e1d] px-3 py-2 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
          >
            <option value="all-view">All Projects + Shared</option>
            <option value="all">Shared Only</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-slate-800/70 pt-3">
          {(['all', ...ALL_ENVS] as const).map((env) => (
            <button
              key={env}
              type="button"
              onClick={() => setEnvFilter(env)}
              className={`cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-medium capitalize transition ${
                envFilter === env
                  ? 'border-indigo-500/50 bg-indigo-500/15 text-indigo-200'
                  : 'border-slate-800 bg-[#080e1d] text-slate-400 hover:text-white'
              }`}
            >
              {env === 'all' ? `All (${envVars.length})` : env}
            </button>
          ))}
        </div>
      </div>

      {/* Security Notice */}
      <div className="flex items-start gap-3 rounded-2xl border border-indigo-500/20 bg-indigo-500/[0.06] px-4 py-3 text-xs text-indigo-200/90">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-indigo-400" />
        <p>
          Sensitive values are masked by default. In Phase 1 mock mode, variables are stored locally
          in your browser — in production they will be encrypted at rest with AES-256-GCM / AWS KMS.
        </p>
      </div>

      {/* Variables Table */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<KeyRound className="h-6 w-6" />}
          title="No environment variables found"
          description="Add a new secret or adjust your project and environment filters."
          action={
            <Button variant="primary" size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={openAddModal}>
              Add Variable
            </Button>
          }
        />
      ) : (
        <div className="dz-surface overflow-hidden rounded-2xl">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="border-b border-slate-800 bg-[#0a1020] text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Key</th>
                  <th className="px-4 py-3 font-medium">Value</th>
                  <th className="px-4 py-3 font-medium">Scope</th>
                  <th className="px-4 py-3 font-medium">Environments</th>
                  <th className="px-4 py-3 font-medium">Updated</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filtered.map((item) => {
                  const isRevealed = Boolean(revealedIds[item.id]);
                  const showPlain = !item.isSensitive || isRevealed;
                  const displayValue = showPlain
                    ? (revealedValues[item.id] ?? item.value)
                    : maskSecret(item.value);

                  return (
                    <tr key={item.id} className="transition hover:bg-slate-800/30">
                      <td className="px-5 py-3.5 align-top">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-white">{item.key}</span>
                          {item.isSensitive && (
                            <Lock className="h-3 w-3 text-amber-400" aria-label="Sensitive value" />
                          )}
                        </div>
                        {item.note && (
                          <p className="mt-0.5 max-w-[220px] truncate text-[11px] text-slate-500">
                            {item.note}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <div className="flex items-center gap-1.5">
                          <code className="max-w-[240px] truncate rounded-md border border-slate-800 bg-[#070d1b] px-2.5 py-1 font-mono text-[11px] text-slate-300">
                            {displayValue}
                          </code>
                          {item.isSensitive && (
                            <button
                              type="button"
                              onClick={() => void toggleReveal(item)}
                              className="cursor-pointer rounded-md p-1 text-slate-400 transition hover:bg-slate-800 hover:text-white"
                              title={isRevealed ? 'Hide value' : 'Reveal value'}
                            >
                              {isRevealed ? (
                                <EyeOff className="h-3.5 w-3.5" />
                              ) : (
                                <Eye className="h-3.5 w-3.5" />
                              )}
                            </button>
                          )}
                          <CopyButton value={revealedValues[item.id] ?? item.value} toastMessage={`Copied ${item.key}`} />
                        </div>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <span
                          className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                            item.projectId === 'all'
                              ? 'border-indigo-500/25 bg-indigo-500/10 text-indigo-300'
                              : 'border-slate-800 bg-[#090f1d] text-slate-300'
                          }`}
                        >
                          {getProjectLabel(item.projectId)}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <div className="flex flex-wrap gap-1.5">
                          {item.environments.map((env) => (
                            <EnvBadge key={env} env={env} />
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 align-top text-slate-400">
                        <p>{item.updatedAt}</p>
                        <p className="text-[10px] text-slate-500">{item.updatedBy}</p>
                      </td>
                      <td className="px-5 py-3.5 align-top text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
                            title="Edit variable"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-500/15 hover:text-rose-400"
                            title="Delete variable"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Variable Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.key}` : 'Add Environment Variable'}
        description="Changes take effect on the next deployment for the selected environments."
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" onClick={handleSave}>
              {editing ? 'Save Changes' : 'Add Variable'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Key Name</label>
            <input
              value={formKey}
              onChange={(e) => {
                setFormKey(e.target.value.toUpperCase());
                setFormError('');
              }}
              placeholder="e.g. DATABASE_URL"
              className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] px-3.5 py-2 font-mono text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Value</label>
            <textarea
              rows={3}
              value={formValue}
              onChange={(e) => {
                setFormValue(e.target.value);
                setFormError('');
              }}
              placeholder="Enter secret or config value..."
              className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] px-3.5 py-2 font-mono text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Project Scope</label>
            <select
              value={formProjectId}
              onChange={(e) => setFormProjectId(e.target.value)}
              className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] px-3.5 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
            >
              <option value="all">Shared (All Projects)</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Environments</label>
            <div className="flex flex-wrap gap-2">
              {ALL_ENVS.map((env) => {
                const active = formEnvs.includes(env);
                return (
                  <button
                    key={env}
                    type="button"
                    onClick={() => toggleFormEnv(env)}
                    className={`cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-medium capitalize transition ${
                      active
                        ? 'border-indigo-500/60 bg-indigo-500/15 text-indigo-200'
                        : 'border-slate-800 bg-[#090f1d] text-slate-400 hover:text-white'
                    }`}
                  >
                    {env}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Note (optional)</label>
            <input
              value={formNote}
              onChange={(e) => setFormNote(e.target.value)}
              placeholder="e.g. Rotated quarterly via IAM policy"
              className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#090f1d] px-4 py-3">
            <div>
              <p className="text-xs font-medium text-white">Sensitive Secret</p>
              <p className="text-[11px] text-slate-500">Mask value in UI tables and logs by default</p>
            </div>
            <Toggle checked={formSensitive} onChange={setFormSensitive} label="Sensitive secret" />
          </div>

          {formError && <p className="text-xs text-rose-400">{formError}</p>}
        </form>
      </Modal>

      {/* Bulk .env Import Modal */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Bulk Import .env File"
        description="Paste KEY=VALUE pairs below. Keys containing SECRET, KEY, TOKEN, or PASSWORD are automatically marked sensitive."
        size="lg"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setImportOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" icon={<FileUp className="h-3.5 w-3.5" />} onClick={handleBulkImport}>
              Import Variables
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Target Project</label>
              <select
                value={importProjectId}
                onChange={(e) => setImportProjectId(e.target.value)}
                className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
              >
                <option value="all">Shared (All Projects)</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Environments</label>
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {ALL_ENVS.map((env) => {
                  const active = importEnvs.includes(env);
                  return (
                    <button
                      key={env}
                      type="button"
                      onClick={() =>
                        setImportEnvs((prev) =>
                          prev.includes(env)
                            ? prev.length > 1
                              ? prev.filter((e) => e !== env)
                              : prev
                            : [...prev, env]
                        )
                      }
                      className={`cursor-pointer rounded-lg border px-2.5 py-1.5 text-[11px] font-medium capitalize transition ${
                        active
                          ? 'border-indigo-500/60 bg-indigo-500/15 text-indigo-200'
                          : 'border-slate-800 bg-[#090f1d] text-slate-400'
                      }`}
                    >
                      {env}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <textarea
            rows={8}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder={`# Paste your .env contents\nAPI_BASE_URL=https://api.example.com\nJWT_SECRET=super_secret_value\nFEATURE_NEW_DASHBOARD=true`}
            className="w-full rounded-xl border border-slate-700/80 bg-[#050912] p-3.5 font-mono text-xs text-slate-200 placeholder-slate-600 focus:border-indigo-500 focus:outline-none"
          />
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteEnvVar(deleteTarget.id);
        }}
        title={`Delete ${deleteTarget?.key}?`}
        description="Running services may fail on the next redeploy if they rely on this environment variable."
        confirmLabel="Delete Variable"
      />
    </div>
  );
}
