import type { RunEvent } from '@/lib/types';

export function createEventStream(execute: (sink: (event: RunEvent) => void) => Promise<unknown>) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const send = (event: unknown) => {
        if (closed) return;
        try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`)); }
        catch { closed = true; }
      };
      const heartbeat = setInterval(() => send({ type: 'stream.ping' }), 15_000);
      void execute((event) => send(event))
        .then(() => send({ type: 'stream.done' }))
        .catch((error) => send({ type: 'stream.error', message: error instanceof Error && error.message.toLowerCase().includes('not configured') ? error.message : 'The Agent run failed. Check run activity and deployment logs.' }))
        .finally(() => {
          clearInterval(heartbeat);
          if (!closed) {
            closed = true;
            try { controller.close(); } catch { /* Client disconnected. */ }
          }
        });
    },
  });
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
