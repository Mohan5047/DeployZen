import type { Request, Response } from 'express';
import { env } from '../config/env';
import * as githubService from '../services/github.service';
import { asyncHandler } from '../utils/asyncHandler';

export const status = asyncHandler(async (req: Request, res: Response) => {
  const result = await githubService.getGitHubStatus(req.user!.id);
  res.status(200).json(result);
});

export const oauthUrl = asyncHandler(async (req: Request, res: Response) => {
  const result = githubService.getGitHubAuthorizationUrl(req.user!.id);
  res.status(200).json(result);
});

export const oauthCallback = asyncHandler(async (req: Request, res: Response) => {
  const code = String(req.query.code);
  const state = String(req.query.state);
  await githubService.completeGitHubOAuth(code, state);

  const redirectTarget = `${env.FRONTEND_URL.replace(/\/$/, '')}/github?connected=true`;
  res.redirect(302, redirectTarget);
});

export const oauthExchange = asyncHandler(async (req: Request, res: Response) => {
  const { code, state } = req.body as { code: string; state: string };
  const connection = await githubService.completeGitHubOAuth(code, state);
  res.status(200).json({ connection });
});

export const disconnect = asyncHandler(async (req: Request, res: Response) => {
  const result = await githubService.disconnectGitHub(req.user!.id);
  res.status(200).json(result);
});

export const listRemoteRepos = asyncHandler(async (req: Request, res: Response) => {
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;
  const repositories = await githubService.listRemoteGitHubRepositories(req.user!.id, search);
  res.status(200).json({ repositories, total: repositories.length });
});

export const listConnectedRepos = asyncHandler(async (req: Request, res: Response) => {
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;
  const repositories = await githubService.listConnectedRepositories(req.user!.id, search);
  res.status(200).json({ repositories, total: repositories.length });
});

export const getRepoMetadata = asyncHandler(async (req: Request, res: Response) => {
  const branch = typeof req.query.branch === 'string' ? req.query.branch : undefined;
  const data = await githubService.getRepositoryMetadata(
    req.user!.id,
    String(req.params.id),
    branch
  );
  res.status(200).json(data);
});

export const importRepo = asyncHandler(async (req: Request, res: Response) => {
  const result = await githubService.importAndConnectRepository(req.user!.id, req.body);
  res.status(201).json(result);
});
