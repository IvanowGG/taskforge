import type { ServerResponse } from 'node:http';

/** Server-Sent Events hub: "something changed" notifications. Clients re-fetch from the API, so they never drift. */
export function createEventHub({ heartbeatMs = 15_000, maxClients = 200 } = {}) {
  const clients = new Map<ServerResponse, { isValid: () => boolean }>();
  let seq = 0;
  const timer = setInterval(() => {
    for (const [res, c] of clients) {
      let ok: boolean;
      try { ok = c.isValid(); } catch { ok = false; } // fail closed: a session we cannot check ends its stream
      if (!ok) { clients.delete(res); res.end(); } else res.write(': ping\n\n');
    }
  }, heartbeatMs);
  timer.unref();
  return {
    attach(res: ServerResponse, isValid: () => boolean): boolean {
      if (clients.size >= maxClients) return false;
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.write('retry: 2000\n\n');
      clients.set(res, { isValid });
      res.on('close', () => clients.delete(res));
      return true;
    },
    publish(event: string, data: unknown) {
      seq += 1;
      const msg = `id: ${seq}\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
      for (const res of clients.keys()) res.write(msg);
    },
    size: () => clients.size,
    closeAll() {
      clearInterval(timer);
      for (const res of clients.keys()) res.end();
      clients.clear();
    },
  };
}
export type EventHub = ReturnType<typeof createEventHub>;
