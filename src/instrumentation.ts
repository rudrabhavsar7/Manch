export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { logEvent } = await import('@/lib/observability/logger');
    logEvent('info', 'app.started');
  }
}
