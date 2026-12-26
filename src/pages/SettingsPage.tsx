import { useState } from 'react';
import {
  Bell,
  KeyRound,
  Palette,
  Plus,
  RotateCcw,
  Save,
  Shield,
  SlidersHorizontal,
  Trash2,
  User,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { REGIONS } from '../data/mockData';
import type { AccentPreset, ApiToken, DensityPreset, ThemePreset } from '../types';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { CopyButton } from '../components/ui/CopyButton';
import { Modal } from '../components/ui/Modal';
import { Toggle } from '../components/ui/Toggle';

type TabKey = 'profile' | 'appearance' | 'account' | 'notifications' | 'tokens';

const TABS: Array<{ key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { key: 'profile', label: 'Profile', icon: User },
  { key: 'appearance', label: 'Appearance', icon: Palette },
  { key: 'account', label: 'Account', icon: SlidersHorizontal },
  { key: 'notifications', label: 'Notifications', icon: Bell },
  { key: 'tokens', label: 'API Tokens', icon: KeyRound },
];

const ACCENT_PRESETS: Array<{ id: AccentPreset; label: string; swatch: string }> = [
  { id: 'indigo', label: 'Indigo Violet', swatch: 'from-indigo-500 to-violet-500' },
  { id: 'cyan', label: 'Cyan Indigo', swatch: 'from-cyan-500 to-indigo-500' },
  { id: 'emerald', label: 'Emerald Teal', swatch: 'from-emerald-500 to-cyan-500' },
  { id: 'rose', label: 'Rose Violet', swatch: 'from-rose-500 to-purple-500' },
];

const THEME_PRESETS: Array<{ id: ThemePreset; label: string; desc: string; bg: string }> = [
  { id: 'navy', label: 'Deep Navy', desc: 'Default DeployZen theme', bg: '#0b1120' },
  { id: 'midnight', label: 'Midnight Slate', desc: 'Slightly cooler blue tint', bg: '#0d1526' },
  { id: 'obsidian', label: 'Obsidian Dark', desc: 'High-contrast near-black', bg: '#0a0a0f' },
];

export function SettingsPage() {
  const { settings, updateSettings, apiTokens, createApiToken, revokeApiToken, resetDemoData } =
    useApp();
  const { updateProfile } = useAuth();
  const toast = useToast();
  const [activeTab, setActiveTab] = useState<TabKey>('profile');

  // Local profile draft
  const [profileDraft, setProfileDraft] = useState(settings.profile);
  const [confirmReset, setConfirmReset] = useState(false);

  // API token creation modal
  const [tokenModalOpen, setTokenModalOpen] = useState(false);
  const [tokenName, setTokenName] = useState('');
  const [tokenScope, setTokenScope] = useState<ApiToken['scope']>('Deploy Only');
  const [newlyCreatedSecret, setNewlyCreatedSecret] = useState<string | null>(null);

  const initials = profileDraft.name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const updated = await updateProfile({
        name: profileDraft.name,
        role: profileDraft.role,
        company: profileDraft.company,
        username: profileDraft.username || null,
        bio: profileDraft.bio || null,
        timezone: profileDraft.timezone,
      });
      updateSettings((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          name: updated.name,
          email: updated.email,
          role: updated.role,
          company: updated.company,
          username: updated.username || prev.profile.username,
          bio: updated.bio || '',
          timezone: updated.timezone,
        },
      }));
      toast.success('Profile updated', 'Saved to your DeployZen PostgreSQL account.');
    } catch (err) {
      toast.error('Failed to update profile', err instanceof Error ? err.message : 'Unexpected error');
    }
  };

  const handleCreateToken = () => {
    if (!tokenName.trim()) return;
    const secret = createApiToken(tokenName, tokenScope);
    setNewlyCreatedSecret(secret);
    setTokenName('');
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-white">Settings</h2>
        <p className="mt-1 text-sm text-slate-400">
          Manage your profile, workspace appearance, account preferences, notifications, and API tokens.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[230px_1fr]">
        {/* Vertical Tabs */}
        <nav className="flex gap-1.5 overflow-x-auto lg:flex-col lg:overflow-visible">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setActiveTab(t.key)}
                className={`flex shrink-0 cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-medium transition ${
                  active
                    ? 'border-indigo-500/30 bg-indigo-500/12 text-white'
                    : 'border-transparent text-slate-400 hover:bg-slate-800/50 hover:text-slate-100'
                }`}
              >
                <Icon className={`h-4 w-4 ${active ? 'text-indigo-400' : 'text-slate-500'}`} />
                {t.label}
              </button>
            );
          })}
        </nav>

        {/* Tab Content */}
        <div className="space-y-5">
          {activeTab === 'profile' && (
            <Card padding="lg">
              <form onSubmit={saveProfile} className="space-y-5">
                <div className="flex flex-col gap-4 border-b border-slate-800 pb-5 sm:flex-row sm:items-center">
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl dz-gradient-bg text-xl font-bold text-white shadow-lg">
                    {initials || 'DZ'}
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-white">{profileDraft.name}</h3>
                    <p className="text-xs text-slate-400">
                      {profileDraft.role} · {profileDraft.company}
                    </p>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-300">Full Name</label>
                    <input
                      value={profileDraft.name}
                      onChange={(e) => setProfileDraft((p) => ({ ...p, name: e.target.value }))}
                      className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] px-3.5 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-300">Username</label>
                    <input
                      value={profileDraft.username}
                      onChange={(e) => setProfileDraft((p) => ({ ...p, username: e.target.value }))}
                      className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] px-3.5 py-2 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-300">Email Address</label>
                    <input
                      type="email"
                      value={profileDraft.email}
                      onChange={(e) => setProfileDraft((p) => ({ ...p, email: e.target.value }))}
                      className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] px-3.5 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-300">Role</label>
                    <input
                      value={profileDraft.role}
                      onChange={(e) => setProfileDraft((p) => ({ ...p, role: e.target.value }))}
                      className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] px-3.5 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-300">Company / Team</label>
                    <input
                      value={profileDraft.company}
                      onChange={(e) => setProfileDraft((p) => ({ ...p, company: e.target.value }))}
                      className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] px-3.5 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-300">Timezone</label>
                    <select
                      value={profileDraft.timezone}
                      onChange={(e) => setProfileDraft((p) => ({ ...p, timezone: e.target.value }))}
                      className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] px-3.5 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
                    >
                      <option>Asia/Kolkata (UTC+5:30)</option>
                      <option>UTC (UTC+0:00)</option>
                      <option>America/New_York (UTC-5:00)</option>
                      <option>America/Los_Angeles (UTC-8:00)</option>
                      <option>Europe/Berlin (UTC+1:00)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">Bio</label>
                  <textarea
                    rows={3}
                    value={profileDraft.bio}
                    onChange={(e) => setProfileDraft((p) => ({ ...p, bio: e.target.value }))}
                    className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] px-3.5 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div className="flex justify-end">
                  <Button type="submit" variant="primary" size="sm" icon={<Save className="h-3.5 w-3.5" />}>
                    Save Profile
                  </Button>
                </div>
              </form>
            </Card>
          )}

          {activeTab === 'appearance' && (
            <Card padding="lg" className="space-y-6">
              <div>
                <h3 className="text-sm font-semibold text-white">Surface Theme</h3>
                <p className="text-xs text-slate-400">Choose your preferred dark canvas backdrop.</p>
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  {THEME_PRESETS.map((preset) => {
                    const active = settings.appearance.theme === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          updateSettings((prev) => ({
                            ...prev,
                            appearance: { ...prev.appearance, theme: preset.id },
                          }));
                          toast.info(`Theme set to ${preset.label}`);
                        }}
                        className={`cursor-pointer rounded-xl border p-3.5 text-left transition ${
                          active
                            ? 'border-indigo-500/70 bg-indigo-500/10'
                            : 'border-slate-800 bg-[#090f1d] hover:border-slate-700'
                        }`}
                      >
                        <div
                          className="mb-2.5 h-8 w-full rounded-lg border border-white/10"
                          style={{ backgroundColor: preset.bg }}
                        />
                        <p className="text-xs font-semibold text-white">{preset.label}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500">{preset.desc}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-white">Accent Gradient</h3>
                <p className="text-xs text-slate-400">Updates primary buttons, highlights, and charts live.</p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {ACCENT_PRESETS.map((accent) => {
                    const active = settings.appearance.accent === accent.id;
                    return (
                      <button
                        key={accent.id}
                        type="button"
                        onClick={() => {
                          updateSettings((prev) => ({
                            ...prev,
                            appearance: { ...prev.appearance, accent: accent.id },
                          }));
                          toast.info(`Accent updated to ${accent.label}`);
                        }}
                        className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs font-medium transition ${
                          active
                            ? 'border-indigo-400/70 bg-indigo-500/12 text-white'
                            : 'border-slate-800 bg-[#090f1d] text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <span className={`h-4 w-4 shrink-0 rounded-full bg-gradient-to-br ${accent.swatch}`} />
                        <span className="truncate">{accent.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">Layout Density</label>
                  <select
                    value={settings.appearance.density}
                    onChange={(e) =>
                      updateSettings((prev) => ({
                        ...prev,
                        appearance: { ...prev.appearance, density: e.target.value as DensityPreset },
                      }))
                    }
                    className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] px-3.5 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="comfortable">Comfortable (Default)</option>
                    <option value="compact">Compact</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">Build Log Font Size</label>
                  <select
                    value={settings.appearance.logFontSize}
                    onChange={(e) =>
                      updateSettings((prev) => ({
                        ...prev,
                        appearance: {
                          ...prev.appearance,
                          logFontSize: e.target.value as 'sm' | 'base' | 'lg',
                        },
                      }))
                    }
                    className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] px-3.5 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="sm">Small (11.5px)</option>
                    <option value="base">Medium (12.5px)</option>
                    <option value="lg">Large (13.5px)</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-slate-800 pt-4">
                <div>
                  <p className="text-xs font-medium text-white">Reduced Motion</p>
                  <p className="text-[11px] text-slate-500">Minimize animations and page transitions</p>
                </div>
                <Toggle
                  checked={settings.appearance.reducedMotion}
                  onChange={(v) =>
                    updateSettings((prev) => ({
                      ...prev,
                      appearance: { ...prev.appearance, reducedMotion: v },
                    }))
                  }
                  label="Reduced motion"
                />
              </div>
            </Card>
          )}

          {activeTab === 'account' && (
            <div className="space-y-5">
              <Card padding="lg" className="space-y-5">
                <h3 className="text-sm font-semibold text-white">Deployment Defaults</h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-300">Default Region</label>
                    <select
                      value={settings.account.defaultRegion}
                      onChange={(e) =>
                        updateSettings((prev) => ({
                          ...prev,
                          account: { ...prev.account, defaultRegion: e.target.value },
                        }))
                      }
                      className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] px-3.5 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
                    >
                      {REGIONS.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.label} ({r.id})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-300">Default Branch</label>
                    <input
                      value={settings.account.defaultBranch}
                      onChange={(e) =>
                        updateSettings((prev) => ({
                          ...prev,
                          account: { ...prev.account, defaultBranch: e.target.value },
                        }))
                      }
                      className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] px-3.5 py-2 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="divide-y divide-slate-800/80">
                  {[
                    {
                      title: 'Auto-cancel superseded builds',
                      desc: 'Stop running preview builds when a newer commit is pushed to the same branch.',
                      value: settings.account.autoCancelBuilds,
                      onChange: (v: boolean) =>
                        updateSettings((prev) => ({
                          ...prev,
                          account: { ...prev.account, autoCancelBuilds: v },
                        })),
                    },
                    {
                      title: 'Require rollback confirmation',
                      desc: 'Show a safety confirmation dialog before restoring a previous production deployment.',
                      value: settings.account.requireRollbackConfirm,
                      onChange: (v: boolean) =>
                        updateSettings((prev) => ({
                          ...prev,
                          account: { ...prev.account, requireRollbackConfirm: v },
                        })),
                    },
                    {
                      title: 'Two-Factor Authentication (2FA)',
                      desc: 'Protect production deployments and secret rotations with TOTP verification.',
                      value: settings.account.twoFactorEnabled,
                      onChange: (v: boolean) =>
                        updateSettings((prev) => ({
                          ...prev,
                          account: { ...prev.account, twoFactorEnabled: v },
                        })),
                    },
                  ].map((row) => (
                    <div key={row.title} className="flex items-center justify-between gap-4 py-4">
                      <div>
                        <p className="text-xs font-medium text-white">{row.title}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500">{row.desc}</p>
                      </div>
                      <Toggle checked={row.value} onChange={row.onChange} label={row.title} />
                    </div>
                  ))}
                </div>
              </Card>

              <Card padding="lg" className="border-rose-500/25 bg-rose-500/[0.03]">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div>
                    <h3 className="flex items-center gap-2 text-sm font-semibold text-rose-300">
                      <Shield className="h-4 w-4" />
                      Reset Demo Workspace
                    </h3>
                    <p className="mt-1 text-xs text-slate-400">
                      Clear localStorage changes and restore default DeployZen sample projects, logs, and settings.
                    </p>
                  </div>
                  <Button
                    variant="danger"
                    size="sm"
                    icon={<RotateCcw className="h-3.5 w-3.5" />}
                    onClick={() => setConfirmReset(true)}
                  >
                    Reset Demo Data
                  </Button>
                </div>
              </Card>
            </div>
          )}

          {activeTab === 'notifications' && (
            <Card padding="lg">
              <h3 className="mb-1 text-sm font-semibold text-white">Notification Preferences</h3>
              <p className="mb-4 text-xs text-slate-400">
                Choose which deployment and security events send alerts to your inbox or Slack workspace.
              </p>
              <div className="divide-y divide-slate-800/80">
                {[
                  {
                    key: 'deploySucceeded' as const,
                    title: 'Deployment succeeded',
                    desc: 'Receive a notification when production deployments go live.',
                  },
                  {
                    key: 'deployFailed' as const,
                    title: 'Deployment failed',
                    desc: 'Immediate alert with error stage summary whenever a pipeline exits non-zero.',
                  },
                  {
                    key: 'previewReady' as const,
                    title: 'Pull request previews ready',
                    desc: 'Notify when isolated PR preview URLs are built and ready to review.',
                  },
                  {
                    key: 'securityAlerts' as const,
                    title: 'Security & secret alerts',
                    desc: 'Alerts for API token creation, secret rotations, and TLS renewals.',
                  },
                  {
                    key: 'slackIntegration' as const,
                    title: 'Slack channel dispatch',
                    desc: 'Mirror critical build events to #deploy-feed in your connected Slack workspace.',
                  },
                  {
                    key: 'weeklyDigest' as const,
                    title: 'Weekly platform digest',
                    desc: 'Summary of build durations, uptime, and error trends every Monday morning.',
                  },
                ].map((item) => (
                  <div key={item.key} className="flex items-center justify-between gap-4 py-4">
                    <div>
                      <p className="text-xs font-medium text-white">{item.title}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">{item.desc}</p>
                    </div>
                    <Toggle
                      checked={settings.notifications[item.key]}
                      onChange={(v) => {
                        updateSettings((prev) => ({
                          ...prev,
                          notifications: { ...prev.notifications, [item.key]: v },
                        }));
                        toast.info('Notification preference saved');
                      }}
                      label={item.title}
                    />
                  </div>
                ))}
              </div>
            </Card>
          )}

          {activeTab === 'tokens' && (
            <Card padding="none" className="overflow-hidden">
              <div className="flex flex-col justify-between gap-3 border-b border-slate-800 px-5 py-4 sm:flex-row sm:items-center">
                <div>
                  <h3 className="text-sm font-semibold text-white">Personal API Tokens</h3>
                  <p className="text-xs text-slate-400">
                    Authenticate CI/CD pipelines, GitHub Actions, and the DeployZen CLI.
                  </p>
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  icon={<Plus className="h-3.5 w-3.5" />}
                  onClick={() => {
                    setNewlyCreatedSecret(null);
                    setTokenModalOpen(true);
                  }}
                >
                  Generate Token
                </Button>
              </div>

              <div className="divide-y divide-slate-800/70">
                {apiTokens.length === 0 ? (
                  <p className="py-10 text-center text-xs text-slate-500">No active API tokens.</p>
                ) : (
                  apiTokens.map((tok) => (
                    <div
                      key={tok.id}
                      className="flex flex-col justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center"
                    >
                      <div>
                        <p className="text-xs font-semibold text-white">{tok.name}</p>
                        <p className="mt-0.5 font-mono text-[11px] text-slate-400">{tok.prefix}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          Created {tok.createdAt} · Last used {tok.lastUsed}
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <span className="rounded-md border border-indigo-500/25 bg-indigo-500/10 px-2 py-0.5 text-[11px] font-medium text-indigo-300">
                          {tok.scope}
                        </span>
                        <Button
                          variant="danger"
                          size="xs"
                          icon={<Trash2 className="h-3 w-3" />}
                          onClick={() => revokeApiToken(tok.id)}
                        >
                          Revoke
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Card>
          )}
        </div>
      </div>

      {/* Generate Token Modal */}
      <Modal
        open={tokenModalOpen}
        onClose={() => setTokenModalOpen(false)}
        title="Generate API Token"
        description="Scoped tokens let automation pipelines trigger DeployZen deployments."
        footer={
          newlyCreatedSecret ? (
            <Button variant="primary" size="sm" onClick={() => setTokenModalOpen(false)}>
              Done
            </Button>
          ) : (
            <>
              <Button variant="ghost" size="sm" onClick={() => setTokenModalOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" size="sm" onClick={handleCreateToken}>
                Create Token
              </Button>
            </>
          )
        }
      >
        {newlyCreatedSecret ? (
          <div className="space-y-3">
            <p className="text-xs text-emerald-300">
              Token generated! Copy this value now — it won't be displayed again.
            </p>
            <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-[#050912] px-3.5 py-2.5 font-mono text-xs text-emerald-200">
              <span className="truncate">{newlyCreatedSecret}</span>
              <CopyButton value={newlyCreatedSecret} toastMessage="API token copied" />
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Token Name</label>
              <input
                value={tokenName}
                onChange={(e) => setTokenName(e.target.value)}
                placeholder="e.g. GitHub Actions Production"
                className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Scope</label>
              <select
                value={tokenScope}
                onChange={(e) => setTokenScope(e.target.value as ApiToken['scope'])}
                className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] px-3.5 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
              >
                <option value="Deploy Only">Deploy Only</option>
                <option value="Read Only">Read Only</option>
                <option value="Full Access">Full Access</option>
              </select>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        onConfirm={resetDemoData}
        title="Reset all demo data?"
        description="This clears your local workspace modifications and restores the default DeployZen sample projects, deployments, logs, and settings."
        confirmLabel="Reset Everything"
      />
    </div>
  );
}
