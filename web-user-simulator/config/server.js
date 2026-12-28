({
  host: env.HOST || '0.0.0.0',
  port: env.PORT !== undefined && env.PORT !== '' ? Number(env.PORT) : 8080,
  maxBodyBytes:
    env.MAX_BODY_BYTES !== undefined && env.MAX_BODY_BYTES !== ''
      ? Number(env.MAX_BODY_BYTES)
      : 131072,
  requestTimeoutMs: duration(env.REQUEST_TIMEOUT || '15s'),
  shutdownTimeoutMs: duration(env.SHUTDOWN_TIMEOUT || '10s'),
});
