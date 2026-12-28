({
  defaultUserAgent:
    env.SIM_USER_AGENT ||
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  acceptLanguage:
    env.SIM_ACCEPT_LANGUAGE || 'uk-UA,uk;q=0.9,en-US;q=0.8,en;q=0.7',
  defaultTimeoutMs: duration(env.SIM_TIMEOUT || '10s'),
  maxRoutes:
    env.SIM_MAX_ROUTES !== undefined && env.SIM_MAX_ROUTES !== ''
      ? Number(env.SIM_MAX_ROUTES)
      : 50,
  maxLoops:
    env.SIM_MAX_LOOPS !== undefined && env.SIM_MAX_LOOPS !== ''
      ? Number(env.SIM_MAX_LOOPS)
      : 20,
  maxDwellSec:
    env.SIM_MAX_DWELL_SEC !== undefined && env.SIM_MAX_DWELL_SEC !== ''
      ? Number(env.SIM_MAX_DWELL_SEC)
      : 300,
  maxHistoryEntries:
    env.SIM_MAX_HISTORY !== undefined && env.SIM_MAX_HISTORY !== ''
      ? Number(env.SIM_MAX_HISTORY)
      : 500,
});
