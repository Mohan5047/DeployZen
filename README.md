# DeployZen — Cloud Deployment Platform (Phase 1: Frontend)

A modern, responsive cloud deployment & CI/CD management platform frontend built with **React**, **TypeScript**, **Vite**, **Tailwind CSS**, **Framer Motion**, **Recharts**, **Lucide Icons**, and **React Router DOM**.

## Features Implemented

- **Landing Page (`/`)**: DeployZen branding, animated hero with live deployment terminal preview, platform stats, capabilities grid, CI/CD workflow steps, tech stack highlights, CTA, and footer.
- **Dashboard (`/dashboard`)**: KPI cards with sparklines (total projects, successful/failed deployments, success rate), interactive deployment velocity area chart & build duration bar chart, recent deployments table, system overview with region load bars, recent activity feed, and top services strip.
- **Projects (`/projects` & `/projects/:projectId`)**: Grid and list views, search and status/framework filters, Create Project modal with framework presets & validation, dedicated project detail view, live auto-deploy toggle, delete confirmation dialog.
- **Deployments (`/deployments` & `/deployments/:deploymentId`)**: History table and visual timeline toggle, search & status/environment filters, Trigger Manual Deployment modal, quick-inspect slide-over drawer, full-page deployment detail with horizontal stage timeline, embedded logs, cancel, redeploy, and rollback.
- **Build Logs (`/logs`)**: Terminal-inspired log viewer with deployment selector, build stage chips, log level filter, search with highlights, auto-scroll toggle, copy & download `.log`, and **Simulate Live Build** button that streams new pipeline events in real time.
- **Analytics (`/analytics`)**: 7d / 14d / 30d selector, edge request volume chart, P50/P90/P99 build duration percentile lines, regional traffic horizontal bar chart, and failure root-cause donut chart.
- **Environment Variables (`/env`)**: Project & environment filtering (Production / Preview / Development), masked sensitive values with reveal toggle & copy button, Add/Edit/Delete dialogs, and bulk `.env` import modal.
- **Settings (`/settings`)**: Profile editor, live Appearance switcher (Deep Navy / Midnight Slate / Obsidian theme, 4 accent gradients, density, log font size, reduced motion), Account defaults, Notification toggles, API Token generator/revoker, and Reset Demo Data control.
- **Global UX**: Collapsible desktop sidebar, mobile slide-over drawer, `⌘K` / `Ctrl+K` Command Palette, notification popover, loading skeletons, empty states, toast notifications, and `localStorage` persistence.

## Installation & Run Instructions

```bash
# Install dependencies
npm install

# Start the development server
npm run dev

# Type-check TypeScript
npm run typecheck

# Build for production
npm run build

# Preview production build
npm run preview
```

## Note on Existing Placeholder Files

The initial repository contained 0-byte placeholder files (`frontend`, `backend`, `Dockerfile`, `docker-compose.yml`, `.github/workflows`) which were left untouched. Phase 1 lives directly at the repository root so `npm install` and `npm run dev` run out of the box.
