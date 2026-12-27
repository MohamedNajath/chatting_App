const express = require('express');
const { requireAuth } = require('../auth');
const { upload, detectCategory } = require('../uploads');

function createUploadRouter() {
  const router = express.Router();

  router.post('/', requireAuth, (req, res) => {
    upload.single('file')(req, res, (err) => {
      if (err) {
        return res.status(400).json({ error: err.message || 'Upload failed' });
      }
      if (!req.file) {
        return res.status(400).json({ error: 'No file provided' });
      }

      const category = detectCategory(req.file.mimetype, req.file.originalname);
      const durationMs = req.body?.durationMs ? Number(req.body.durationMs) : null;
      const width = req.body?.width ? Number(req.body.width) : null;
      const height = req.body?.height ? Number(req.body.height) : null;

      return res.status(201).json({
        attachment: {
          url: `/uploads/${req.file.filename}`,
          fileName: req.file.filename,
          originalName: req.file.originalname || req.file.filename,
          mimeType: req.file.mimetype || 'application/octet-stream',
          size: req.file.size,
          category,
          durationMs,
          width,
          height,
        },
      });
    });
  });

  return router;
}

module.exports = { createUploadRouter };
