import type { RunEvent } from '@/lib/types';

export function createEventStream(execute: (sink: (event: RunEvent) => void) => Promise<unknown>) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      let failureMessage: string | undefined;
      const send = (event: unknown) => {
        if (closed) return;
        try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`)); }
        catch { closed = true; }
      };
      const heartbeat = setInterval(() => send({ type: 'stream.ping' }), 15_000);
      void execute((event) => {
        if (event.event_type === 'run.failed') failureMessage = event.message ?? undefined;
        send(event);
      })
        .then(() => send({ type: 'stream.done' }))
        .catch((error) => {
          const message = failureMessage || (error instanceof Error && error.message.toLowerCase().includes('not configured')
            ? error.message
            : 'The Agent run failed. Check run activity and deployment logs.');
          send({ type: 'stream.error', message });
        })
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
