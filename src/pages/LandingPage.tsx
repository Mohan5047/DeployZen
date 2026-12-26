import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Cloud,
  Container,
  Cpu,
  Database,
  GitBranch,
  Globe2,
  KeyRound,
  Layers,
  Lock,
  Menu,
  Rocket,
  ShieldCheck,
  Terminal,
  Workflow,
  X,
  Zap,
} from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Logo } from '../components/ui/Logo';

const FEATURES = [
  {
    icon: Rocket,
    title: 'Zero-Downtime Deployments',
    description:
      'Atomic blue/green rollouts with instant health checks and one-click rollbacks to any previous commit.',
    accent: 'text-indigo-400 bg-indigo-500/12 border-indigo-500/25',
  },
  {
    icon: Terminal,
    title: 'Streaming Build Logs',
    description:
      'Terminal-grade real-time logs organized by pipeline stage with regex search, severity filters, and downloads.',
    accent: 'text-violet-400 bg-violet-500/12 border-violet-500/25',
  },
  {
    icon: Workflow,
    title: 'Automated CI/CD Pipelines',
    description:
      'Connect GitHub repositories once and trigger isolated preview environments on every pull request.',
    accent: 'text-cyan-400 bg-cyan-500/12 border-cyan-500/25',
  },
  {
    icon: KeyRound,
    title: 'Encrypted Env Variables',
    description:
      'Scoped secrets across Production, Preview, and Development with masked UI previews and bulk .env imports.',
    accent: 'text-emerald-400 bg-emerald-500/12 border-emerald-500/25',
  },
  {
    icon: Activity,
    title: 'Live Analytics & Telemetry',
    description:
      'Track deployment success rates, P50/P99 build durations, cache hit ratios, and regional latency trends.',
    accent: 'text-amber-400 bg-amber-500/12 border-amber-500/25',
  },
  {
    icon: ShieldCheck,
    title: 'Enterprise-Ready Security',
    description:
      'TLS 1.3 enforced at the edge, signed container images, scoped API tokens, and immutable audit trails.',
    accent: 'text-rose-400 bg-rose-500/12 border-rose-500/25',
  },
];

const PIPELINE_STEPS = [
  {
    step: '01',
    title: 'Push to Git',
    desc: 'Push commits or open a PR. DeployZen detects framework presets automatically.',
    icon: GitBranch,
  },
  {
    step: '02',
    title: 'Build & Test',
    desc: 'Isolated runners install cached dependencies, compile assets, and run smoke checks.',
    icon: Cpu,
  },
  {
    step: '03',
    title: 'Containerize',
    desc: 'Optimized OCI images are built, scanned, signed, and pushed to the private registry.',
    icon: Container,
  },
  {
    step: '04',
    title: 'Global Rollout',
    desc: 'Traffic shifts smoothly across edge regions with automated health probes & SSL.',
    icon: Globe2,
  },
];

const TECH_STACK = [
  { name: 'React & Next.js', category: 'Frontend', icon: Layers },
  { name: 'TypeScript', category: 'Type Safety', icon: Zap },
  { name: 'Docker & OCI', category: 'Containers', icon: Container },
  { name: 'PostgreSQL', category: 'Database Ready', icon: Database },
  { name: 'GitHub Actions', category: 'CI/CD Ready', icon: Workflow },
  { name: 'AWS Cloud', category: 'Infrastructure', icon: Cloud },
  { name: 'TLS 1.3 Edge', category: 'Security', icon: Lock },
  { name: 'OpenTelemetry', category: 'Observability', icon: Activity },
];

const HERO_LOGS = [
  { tag: 'CLONE', color: 'text-indigo-400', text: 'Checked out main @ a4f92c1 (acme-cloud/apex-storefront)' },
  { tag: 'CACHE', color: 'text-cyan-400', text: 'Restored build cache next-node20-lock · 94.2% hit' },
  { tag: 'BUILD', color: 'text-violet-400', text: 'Compiled 24 static & edge routes cleanly in 11.4s' },
  { tag: 'TEST', color: 'text-emerald-400', text: 'PASS 18/18 smoke assertions in 7.3s' },
  { tag: 'DOCKER', color: 'text-sky-400', text: 'Signed & pushed image registry.deployzen.io/apex:a4f92c1' },
  { tag: 'LIVE', color: 'text-emerald-300', text: 'https://apex-storefront.deployzen.app (us-east-1 · 52s)' },
];

export function LandingPage() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[#060a14] text-slate-100">
      {/* Navigation */}
      <header className="sticky top-0 z-40 border-b border-slate-800/70 bg-[#060a14]/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/">
            <Logo size="md" />
          </Link>

          <nav className="hidden items-center gap-8 text-sm font-medium text-slate-400 md:flex">
            <a href="#features" className="transition hover:text-white">
              Features
            </a>
            <a href="#workflow" className="transition hover:text-white">
              Workflow
            </a>
            <a href="#stack" className="transition hover:text-white">
              Tech Stack
            </a>
            <Link to="/analytics" className="transition hover:text-white">
              Analytics
            </Link>
          </nav>

          <div className="hidden items-center gap-3 md:flex">
            <Link to="/login">
              <Button variant="ghost" size="sm">
                Sign In
              </Button>
            </Link>
            <Link to="/dashboard">
              <Button variant="secondary" size="sm">
                View Dashboard
              </Button>
            </Link>
            <Link to="/register">
              <Button variant="primary" size="sm" iconRight={<ArrowRight className="h-3.5 w-3.5" />}>
                Get Started
              </Button>
            </Link>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-800 bg-slate-900/70 text-slate-300 md:hidden"
            aria-label="Toggle menu"
          >
            {mobileMenuOpen ? <X className="h-4.5 w-4.5" /> : <Menu className="h-4.5 w-4.5" />}
          </button>
        </div>

        {mobileMenuOpen && (
          <div className="border-t border-slate-800/80 bg-[#080e1d] px-4 py-4 md:hidden space-y-3">
            <a
              href="#features"
              onClick={() => setMobileMenuOpen(false)}
              className="block rounded-lg px-3 py-2 text-sm text-slate-300 hover:bg-slate-800"
            >
              Features
            </a>
            <a
              href="#workflow"
              onClick={() => setMobileMenuOpen(false)}
              className="block rounded-lg px-3 py-2 text-sm text-slate-300 hover:bg-slate-800"
            >
              Workflow
            </a>
            <a
              href="#stack"
              onClick={() => setMobileMenuOpen(false)}
              className="block rounded-lg px-3 py-2 text-sm text-slate-300 hover:bg-slate-800"
            >
              Tech Stack
            </a>
            <div className="flex flex-col gap-2 pt-2">
              <Link to="/dashboard" onClick={() => setMobileMenuOpen(false)}>
                <Button variant="secondary" className="w-full">
                  View Dashboard
                </Button>
              </Link>
              <Link to="/projects" onClick={() => setMobileMenuOpen(false)}>
                <Button variant="primary" className="w-full">
                  Get Started
                </Button>
              </Link>
            </div>
          </div>
        )}
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-800/60">
        <div className="pointer-events-none absolute inset-0 dz-grid-bg opacity-60" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[560px] dz-radial-glow" />

        <div className="relative mx-auto max-w-7xl px-4 pb-20 pt-16 sm:px-6 sm:pt-24 lg:px-8 lg:pb-28">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
            className="mx-auto max-w-3xl text-center"
          >
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3.5 py-1.5 text-xs font-medium text-indigo-300">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-indigo-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-indigo-400" />
              </span>
              <span>DeployZen Cloud Platform · v1.0 Preview</span>
            </div>

            <h1 className="text-4xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-[62px] lg:leading-[1.08]">
              Ship modern cloud apps with{' '}
              <span className="dz-gradient-text">zero friction.</span>
            </h1>

            <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-slate-400 sm:text-lg">
              DeployZen unifies project management, automated CI/CD pipelines, real-time build logs,
              encrypted environment secrets, and deployment analytics in one calm, developer-first
              workspace.
            </p>

            <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link to="/projects" className="w-full sm:w-auto">
                <Button
                  variant="primary"
                  size="lg"
                  icon={<Rocket className="h-4 w-4" />}
                  className="w-full sm:w-auto"
                >
                  Get Started Free
                </Button>
              </Link>
              <Link to="/dashboard" className="w-full sm:w-auto">
                <Button
                  variant="outline"
                  size="lg"
                  iconRight={<ArrowRight className="h-4 w-4" />}
                  className="w-full sm:w-auto"
                >
                  View Live Dashboard
                </Button>
              </Link>
            </div>

            <div className="mt-10 flex flex-wrap items-center justify-center gap-x-8 gap-y-3 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                99.98% platform uptime
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                41s median build time
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                5 global deployment regions
              </span>
            </div>
          </motion.div>

          {/* Interactive Hero Preview Window */}
          <motion.div
            initial={{ opacity: 0, y: 28, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.65, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
            className="mx-auto mt-14 max-w-5xl"
          >
            <div className="relative rounded-2xl border border-slate-700/70 bg-[#0b1222]/90 p-1.5 shadow-2xl shadow-indigo-950/50">
              <div className="overflow-hidden rounded-xl border border-slate-800/90 bg-[#080e1d]">
                {/* Window Chrome */}
                <div className="flex items-center justify-between border-b border-slate-800/90 bg-[#0a1120] px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-rose-500/70" />
                    <span className="h-2.5 w-2.5 rounded-full bg-amber-500/70" />
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-500/70" />
                    <span className="ml-3 hidden rounded-md bg-slate-900 px-2.5 py-0.5 font-mono text-[11px] text-slate-400 sm:inline">
                      console.deployzen.app / deployments / dep-9481
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    Production Ready
                  </span>
                </div>

                {/* Preview Body */}
                <div className="grid gap-0 lg:grid-cols-5">
                  {/* Left mini metrics */}
                  <div className="space-y-4 border-b border-slate-800/80 p-5 lg:col-span-2 lg:border-b-0 lg:border-r">
                    <div>
                      <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                        Active Service
                      </p>
                      <p className="mt-1 text-base font-semibold text-white">Apex Storefront</p>
                      <p className="mt-0.5 font-mono text-[11px] text-indigo-300">
                        acme-cloud/apex-storefront · main
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-xl border border-slate-800 bg-[#0d1527] p-3">
                        <p className="text-[10px] text-slate-500">Success Rate</p>
                        <p className="mt-1 text-lg font-bold text-emerald-400 tabular-nums">98.4%</p>
                      </div>
                      <div className="rounded-xl border border-slate-800 bg-[#0d1527] p-3">
                        <p className="text-[10px] text-slate-500">Build Time</p>
                        <p className="mt-1 text-lg font-bold text-white tabular-nums">52s</p>
                      </div>
                    </div>

                    <div className="space-y-2">
                      {['Clone', 'Install', 'Build', 'Test', 'Containerize', 'Deploy'].map((stage) => (
                        <div key={stage} className="flex items-center justify-between text-xs">
                          <span className="inline-flex items-center gap-2 text-slate-300">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                            {stage}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500">done</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Right terminal output */}
                  <div className="bg-[#050912] p-5 font-mono text-xs lg:col-span-3">
                    <div className="mb-3 flex items-center justify-between text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1.5">
                        <Terminal className="h-3.5 w-3.5 text-indigo-400" />
                        build-stream.log
                      </span>
                      <span>us-east-1 · arm64</span>
                    </div>
                    <div className="space-y-2.5 leading-relaxed">
                      {HERO_LOGS.map((line, idx) => (
                        <motion.div
                          key={line.tag}
                          initial={{ opacity: 0, x: -6 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: 0.35 + idx * 0.08 }}
                          className="flex gap-3"
                        >
                          <span className={`w-14 shrink-0 font-semibold ${line.color}`}>[{line.tag}]</span>
                          <span className="text-slate-300 break-words">{line.text}</span>
                        </motion.div>
                      ))}
                    </div>
                    <div className="mt-5 flex items-center justify-between rounded-xl border border-emerald-500/20 bg-emerald-500/8 px-3.5 py-2.5 text-[11px] text-emerald-300">
                      <span>Zero-downtime cutover complete · 3/3 healthy replicas</span>
                      <Link
                        to="/logs?deployment=dep-9481"
                        className="font-sans font-medium text-emerald-200 underline underline-offset-2 hover:text-white"
                      >
                        Inspect logs →
                      </Link>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Platform Introduction & Stats Strip */}
      <section className="border-b border-slate-800/60 bg-[#080d1b]/60">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 gap-6 lg:grid-cols-4">
            {[
              { value: '142K+', label: 'Deployments orchestrated' },
              { value: '98.6%', label: 'Average pipeline success rate' },
              { value: '41 sec', label: 'Median end-to-end build time' },
              { value: '< 25 ms', label: 'Edge routing overhead' },
            ].map((stat) => (
              <div key={stat.label} className="text-center lg:text-left">
                <p className="text-3xl font-bold tracking-tight text-white tabular-nums sm:text-4xl">
                  {stat.value}
                </p>
                <p className="mt-1 text-xs text-slate-400 sm:text-sm">{stat.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section id="features" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8 lg:py-24">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-indigo-400">
            Platform Capabilities
          </p>
          <h2 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Everything your team needs to ship reliably
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-400 sm:text-base">
            Built for speed, observability, and calm operations — without stitching together six
            separate cloud consoles.
          </p>
        </div>

        <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feat, i) => {
            const Icon = feat.icon;
            return (
              <motion.div
                key={feat.title}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.35, delay: i * 0.05 }}
                className="dz-surface group rounded-2xl p-6 transition-all duration-200 hover:border-indigo-500/40 hover:bg-[#111c33]"
              >
                <div
                  className={`mb-4 flex h-11 w-11 items-center justify-center rounded-xl border ${feat.accent}`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="text-base font-semibold text-white">{feat.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-400">{feat.description}</p>
              </motion.div>
            );
          })}
        </div>
      </section>

      {/* CI/CD Workflow Section */}
      <section id="workflow" className="border-y border-slate-800/60 bg-[#080e1d]/70">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8 lg:py-24">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-violet-400">
              How It Works
            </p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">
              From git push to global edge in seconds
            </h2>
          </div>

          <div className="mt-14 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
            {PIPELINE_STEPS.map((s) => {
              const Icon = s.icon;
              return (
                <div
                  key={s.step}
                  className="relative rounded-2xl border border-slate-800 bg-[#0c1427] p-6"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-indigo-400">
                      STEP {s.step}
                    </span>
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700/70 bg-slate-800/70 text-slate-200">
                      <Icon className="h-4 w-4" />
                    </div>
                  </div>
                  <h3 className="mt-5 text-base font-semibold text-white">{s.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-400">{s.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Tech Stack Highlights */}
      <section id="stack" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8 lg:py-24">
        <div className="flex flex-col items-start justify-between gap-6 lg:flex-row lg:items-end">
          <div className="max-w-xl">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-cyan-400">
              Modern Ecosystem
            </p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Designed for your production stack
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-400 sm:text-base">
              Phase 1 delivers the full responsive control plane frontend. Architected cleanly to
              wire straight into PostgreSQL, Docker, GitHub Actions, and AWS.
            </p>
          </div>
          <Link to="/env">
            <Button variant="outline" size="sm" iconRight={<ArrowRight className="h-3.5 w-3.5" />}>
              Explore Integrations & Secrets
            </Button>
          </Link>
        </div>

        <div className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {TECH_STACK.map((t) => {
            const Icon = t.icon;
            return (
              <div
                key={t.name}
                className="dz-surface flex items-center gap-3 rounded-2xl p-4 transition hover:border-slate-600/70"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-indigo-500/20 bg-indigo-500/10 text-indigo-300">
                  <Icon className="h-4.5 w-4.5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-white">{t.name}</p>
                  <p className="truncate text-[11px] text-slate-500">{t.category}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Final CTA */}
      <section className="mx-auto max-w-7xl px-4 pb-20 sm:px-6 lg:px-8 lg:pb-24">
        <div className="relative overflow-hidden rounded-3xl border border-indigo-500/30 bg-gradient-to-br from-[#121a36] via-[#0e152b] to-[#1a1235] px-6 py-14 text-center sm:px-12 sm:py-16">
          <div className="pointer-events-none absolute -top-24 left-1/2 h-64 w-64 -translate-x-1/2 rounded-full bg-indigo-500/25 blur-3xl" />
          <div className="relative mx-auto max-w-2xl">
            <h2 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Ready to streamline your deployments?
            </h2>
            <p className="mt-3 text-sm text-slate-300 sm:text-base">
              Launch the interactive DeployZen console, trigger live simulated builds, inspect
              terminal logs, and manage environment secrets right in your browser.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link to="/dashboard" className="w-full sm:w-auto">
                <Button
                  variant="primary"
                  size="lg"
                  icon={<Rocket className="h-4 w-4" />}
                  className="w-full sm:w-auto"
                >
                  Open DeployZen Console
                </Button>
              </Link>
              <Link to="/logs" className="w-full sm:w-auto">
                <Button
                  variant="secondary"
                  size="lg"
                  icon={<Terminal className="h-4 w-4" />}
                  className="w-full sm:w-auto"
                >
                  Inspect Build Logs
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-800/80 bg-[#050912]">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-6 px-4 py-10 sm:flex-row sm:px-6 lg:px-8">
          <div className="flex flex-col items-center gap-2 sm:items-start">
            <Logo size="sm" />
            <p className="text-xs text-slate-500">
              Modern Cloud Deployment & CI/CD Management Platform
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-6 text-xs text-slate-400">
            <Link to="/dashboard" className="transition hover:text-white">
              Dashboard
            </Link>
            <Link to="/projects" className="transition hover:text-white">
              Projects
            </Link>
            <Link to="/deployments" className="transition hover:text-white">
              Deployments
            </Link>
            <Link to="/logs" className="transition hover:text-white">
              Build Logs
            </Link>
            <Link to="/env" className="transition hover:text-white">
              Env Variables
            </Link>
            <Link to="/settings" className="transition hover:text-white">
              Settings
            </Link>
          </div>

          <p className="text-xs text-slate-600">© 2026 DeployZen</p>
        </div>
      </footer>
    </div>
  );
}
