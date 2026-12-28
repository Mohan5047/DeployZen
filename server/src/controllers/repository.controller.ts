import path from 'path';
import type { Request, Response } from 'express';
import { env } from '../config/env';
import { detectFramework } from '../services/framework.service';
import { cleanupWorkspace, cloneRepository, inspectRemoteRepository } from '../services/repository.service';
import { asyncHandler } from '../utils/asyncHandler';

export const inspect = asyncHandler(async (req: Request, res: Response) => {
  const { repositoryUrl, branch, detectFramework: shouldDetect } = req.body as {
    repositoryUrl: string;
    branch?: string;
    detectFramework?: boolean;
  };

  const repoInfo = await inspectRemoteRepository(repositoryUrl, branch);
  let detected = null;

  if (repoInfo.accessible && shouldDetect) {
    const tempWorkspace = path.join(
      env.BUILD_WORKSPACES_DIR,
      `inspect-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    );
    try {
      const cloned = await cloneRepository({
        repoUrl: repositoryUrl,
        branch: branch || repoInfo.defaultBranch,
        workspaceDir: tempWorkspace,
        timeoutMs: 25_000,
      });
      detected = await detectFramework(cloned.sourceDir);
    } catch {
      detected = null;
    } finally {
      await cleanupWorkspace(tempWorkspace);
    }
  }

  res.status(200).json({
    repository: repoInfo,
    detection: detected,
  });
});
