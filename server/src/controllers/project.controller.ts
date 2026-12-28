import type { Request, Response } from 'express';
import * as deploymentService from '../services/deployment.service';
import * as projectService from '../services/project.service';
import { asyncHandler } from '../utils/asyncHandler';

export const list = asyncHandler(async (req: Request, res: Response) => {
  const projects = await projectService.listProjects(req.user!.id, {
    search: req.query.search as string | undefined,
    framework: req.query.framework as string | undefined,
    region: req.query.region as string | undefined,
    sort: (req.query.sort as 'newest' | 'oldest' | 'name') || 'newest',
  });
  res.status(200).json({ projects, total: projects.length });
});

export const getById = asyncHandler(async (req: Request, res: Response) => {
  const project = await projectService.getProjectById(req.user!.id, String(req.params.id));
  res.status(200).json({ project });
});

export const listImages = asyncHandler(async (req: Request, res: Response) => {
  const images = await deploymentService.listProjectImages(req.user!.id, String(req.params.id));
  res.status(200).json({ images, total: images.length });
});

export const create = asyncHandler(async (req: Request, res: Response) => {
  const project = await projectService.createProject(req.user!.id, req.body);
  res.status(201).json({ project });
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  const project = await projectService.updateProject(req.user!.id, String(req.params.id), req.body);
  res.status(200).json({ project });
});

export const remove = asyncHandler(async (req: Request, res: Response) => {
  const result = await projectService.deleteProject(req.user!.id, String(req.params.id));
  res.status(200).json(result);
});
