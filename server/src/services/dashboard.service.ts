import { prisma } from '../config/database';

function formatDayLabel(date: Date): string {
  return date.toLocaleDateString('en-US', { month: 'short', day: '2-digit' });
}

export async function getDashboardStats(userId: string, days = 14) {
  const [projects, deployments, recentActivity] = await Promise.all([
    prisma.project.findMany({
      where: { userId },
      select: { id: true, name: true, framework: true, region: true },
    }),
    prisma.deployment.findMany({
      where: { project: { userId } },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        projectId: true,
        status: true,
        environment: true,
        buildDuration: true,
        createdAt: true,
        errorSummary: true,
        project: {
          select: { id: true, name: true, region: true, framework: true },
        },
      },
    }),
    prisma.activity.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 15,
      include: { project: { select: { id: true, name: true } } },
    }),
  ]);

  const totalProjects = projects.length;
  const totalDeployments = deployments.length;
  const successfulDeployments = deployments.filter((d) => d.status === 'Success').length;
  const failedDeployments = deployments.filter((d) => d.status === 'Failed').length;
  const activeStatuses = new Set([
    'Queued',
    'SourceRetrieval',
    'Configuration',
    'DockerBuild',
    'ImageValidation',
    'ContainerStartup',
    'HealthCheck',
    'Building',
    'Deploying',
  ]);
  const activeDeployments = deployments.filter((d) => activeStatuses.has(d.status)).length;
  const finishedCount = successfulDeployments + failedDeployments;
  const successRate =
    finishedCount > 0 ? Number(((successfulDeployments / finishedCount) * 100).toFixed(1)) : 100;

  const durations = deployments.filter((d) => d.buildDuration > 0).map((d) => d.buildDuration);
  const avgBuildDuration =
    durations.length > 0 ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : 0;

  // Build daily trend series
  const clampedDays = Math.min(Math.max(days, 7), 30);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const buckets = new Map<
    string,
    { date: string; successful: number; failed: number; durationSum: number; durationCount: number }
  >();

  for (let i = clampedDays - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    buckets.set(key, {
      date: formatDayLabel(d),
      successful: 0,
      failed: 0,
      durationSum: 0,
      durationCount: 0,
    });
  }

  for (const dep of deployments) {
    const key = new Date(dep.createdAt).toISOString().slice(0, 10);
    const bucket = buckets.get(key);
    if (!bucket) continue;
    if (dep.status === 'Success') bucket.successful += 1;
    if (dep.status === 'Failed') bucket.failed += 1;
    if (dep.buildDuration > 0) {
      bucket.durationSum += dep.buildDuration;
      bucket.durationCount += 1;
    }
  }

  const trend = Array.from(buckets.values()).map((b) => ({
    date: b.date,
    successful: b.successful,
    failed: b.failed,
    avgSec: b.durationCount > 0 ? Math.round(b.durationSum / b.durationCount) : 0,
  }));

  // Region breakdown
  const regionMap = new Map<string, number>();
  for (const p of projects) {
    regionMap.set(p.region, (regionMap.get(p.region) ?? 0) + 1);
  }
  const regionDistribution = Array.from(regionMap.entries()).map(([region, count]) => ({
    region,
    projects: count,
    share: totalProjects > 0 ? Math.round((count / totalProjects) * 100) : 0,
  }));

  // Status breakdown
  const statusBreakdown = {
    Queued: deployments.filter((d) => d.status === 'Queued').length,
    Building: deployments.filter(
      (d) =>
        d.status === 'Building' ||
        d.status === 'SourceRetrieval' ||
        d.status === 'Configuration' ||
        d.status === 'DockerBuild' ||
        d.status === 'ImageValidation'
    ).length,
    Deploying: deployments.filter(
      (d) =>
        d.status === 'Deploying' ||
        d.status === 'ContainerStartup' ||
        d.status === 'HealthCheck'
    ).length,
    Success: successfulDeployments,
    Failed: failedDeployments,
  };

  return {
    totalProjects,
    totalDeployments,
    successfulDeployments,
    failedDeployments,
    activeDeployments,
    successRate,
    avgBuildDuration,
    statusBreakdown,
    trend,
    regionDistribution,
    recentActivity,
  };
}
