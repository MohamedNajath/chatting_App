const path = require('path');
const crypto = require('crypto');
const fs = require('fs');
const multer = require('multer');
const { UPLOAD_DIR, MAX_UPLOAD_SIZE_BYTES } = require('./config');

if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase().replace(/[^a-z0-9.]/g, '') || '';
    const unique = `${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`;
    cb(null, unique);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_UPLOAD_SIZE_BYTES,
  },
});

function detectCategory(mimeType = '', fileName = '') {
  const mime = mimeType.toLowerCase();
  const ext = path.extname(fileName).toLowerCase();
  if (mime.startsWith('image/') || ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.heic'].includes(ext)) {
    return 'image';
  }
  if (
    mime.startsWith('audio/') ||
    ['.m4a', '.mp3', '.wav', '.ogg', '.aac', '.webm', '.3gp'].includes(ext)
  ) {
    return 'audio';
  }
  return 'file';
}

module.exports = { upload, detectCategory };
