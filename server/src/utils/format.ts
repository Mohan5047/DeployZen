export function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  return base || `project-${Math.random().toString(36).slice(2, 6)}`;
}

export function randomCommitHash(): string {
  return Math.random().toString(16).slice(2, 9).padEnd(7, '0');
}

export function toPublicUser<T extends object>(user: T): Omit<T, 'passwordHash'> {
  const clone = { ...user } as T & { passwordHash?: string };
  delete clone.passwordHash;
  return clone;
}
