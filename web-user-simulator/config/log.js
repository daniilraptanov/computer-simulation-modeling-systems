({
  path: env.LOG_PATH || './log',
  keepDays:
    env.LOG_KEEP_DAYS !== undefined && env.LOG_KEEP_DAYS !== ''
      ? Number(env.LOG_KEEP_DAYS)
      : 14,
  writeInterval: duration(env.LOG_WRITE_INTERVAL || '3s'),
  writeBuffer:
    env.LOG_WRITE_BUFFER !== undefined && env.LOG_WRITE_BUFFER !== ''
      ? Number(env.LOG_WRITE_BUFFER)
      : 65536,
  toStdout:
    env.LOG_TO_STDOUT !== undefined && env.LOG_TO_STDOUT !== ''
      ? env.LOG_TO_STDOUT !== 'false'
      : true,
  toFile:
    env.LOG_TO_FILE !== undefined && env.LOG_TO_FILE !== ''
      ? env.LOG_TO_FILE !== 'false'
      : true,
  json: env.LOG_JSON === 'true',
  debug: env.LOG_DEBUG === 'true',
});
