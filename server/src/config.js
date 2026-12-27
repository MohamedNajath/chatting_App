const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');

module.exports = {
  PORT: Number(process.env.PORT) || 3001,
  HOST: process.env.HOST || '0.0.0.0',
  JWT_SECRET: process.env.JWT_SECRET || 'pulsechat-dev-secret-change-in-production-2026',
  JWT_EXPIRES_IN: '30d',
  DATA_DIR: path.join(ROOT_DIR, 'data'),
  DB_FILE: path.join(ROOT_DIR, 'data', 'db.json'),
  UPLOAD_DIR: path.join(ROOT_DIR, 'uploads'),
  MAX_UPLOAD_SIZE_BYTES: 25 * 1024 * 1024, // 25 MB
  AVATAR_COLORS: [
    '#2563EB',
    '#7C3AED',
    '#0D9488',
    '#DB2777',
    '#EA580C',
    '#059669',
    '#4F46E5',
    '#0284C7',
  ],
};
