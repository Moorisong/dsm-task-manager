// PM2 configuration template for dsm-task-manager.
// Run from DSM_APP with DSM_LOGS_DIR pointing to DSM_LOGS.
// Do not hardcode server absolute paths or secret values in this file.
// Never run `pm2 restart all`; use:
//   pm2 startOrReload ecosystem.config.cjs --only dsm-task-manager --update-env

const logsDir = process.env.DSM_LOGS_DIR?.trim().replace(/\/+$/, '') || './logs';

module.exports = {
  apps: [
    {
      name: 'dsm-task-manager',
      exec_mode: 'fork',
      instances: 1,
      script: 'node_modules/next/dist/bin/next',
      args: 'start -H 127.0.0.1 -p 3002',
      watch: false,
      autorestart: true,
      max_restarts: 10,
      env: {
        NODE_ENV: 'production',
        PORT: '3002',
        HOSTNAME: '127.0.0.1',
      },
      out_file: `${logsDir}/dsm-task-manager-out.log`,
      error_file: `${logsDir}/dsm-task-manager-error.log`,
      merge_logs: true,
      time: true,
    },
  ],
};
