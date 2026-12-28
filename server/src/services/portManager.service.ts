import net from 'net';
import { prisma } from '../config/database';
import { env } from '../config/env';

function isTcpPortAvailable(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.unref();
    server.on('error', () => resolve(false));
    server.listen({ host: '127.0.0.1', port }, () => {
      server.close(() => resolve(true));
    });
  });
}

export async function allocateHostPort(): Promise<number> {
  const existingContainers = await prisma.container.findMany({
    select: { hostPort: true },
  });
  const usedPorts = new Set(existingContainers.map((c) => c.hostPort));

  for (let port = env.PORT_RANGE_START; port <= env.PORT_RANGE_END; port++) {
    if (usedPorts.has(port)) continue;
    const freeOnHost = await isTcpPortAvailable(port);
    if (freeOnHost) {
      return port;
    }
  }

  throw new Error(
    `No available internal ports in configured range ${env.PORT_RANGE_START}-${env.PORT_RANGE_END}`
  );
}
