import { Router } from 'express';
import multer from 'multer';
import { MAX_UPLOAD_BYTES, MAX_VIDEO_BYTES, uploadSignatureSchema } from '@kaned/shared';
import { idempotentWrites } from '../../middleware/idempotency.js';
import { requireAuth } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { storage } from '../../lib/storage.js';
import { videoStore } from '../../lib/videoStore.js';
import { ApiError } from '../../lib/errors.js';
import { env } from '../../env.js';

export const uploadsRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
});

uploadsRouter.use(requireAuth, idempotentWrites());

/**
 * Preferred path: the browser asks for a signature and sends the file straight
 * to Cloudinary, so a 50 MB upload never passes through the API.
 */
uploadsRouter.post('/signature', validateBody(uploadSignatureSchema), async (req, res) => {
  const isVideo = /\.(mp4|webm|mov)$/i.test(req.body.filename);
  if (req.body.bytes > (isVideo ? MAX_VIDEO_BYTES : MAX_UPLOAD_BYTES)) {
    throw ApiError.tooLarge(isVideo ? 'Video lớn hơn giới hạn 100 MB.' : 'That file is larger than the 50 MB limit.');
  }
  if (isVideo && videoStore.enabled) await videoStore.ensureCors();
  res.json(storage.signUpload(req.user!.id, req.body.filename));
});

/** Fallback for environments without Cloudinary keys, and for small files. */
uploadsRouter.post('/direct', upload.single('file'), async (req, res) => {
  if (!req.file) throw ApiError.badRequest('Chưa có tệp nào được chọn.');
  if (!storage.enabled) {
    throw ApiError.badRequest(
      'File storage is not configured. Add CLOUDINARY_* keys to apps/api/.env and restart the API.',
    );
  }

  const result = await storage.uploadBuffer(req.file.buffer, {
    folder: `${env.CLOUDINARY_FOLDER}/${req.user!.id}`,
    publicId: `${Date.now()}`,
    filename: req.file.originalname,
  });

  res.status(201).json({
    url: result.url,
    publicId: result.publicId,
    bytes: result.bytes,
    pages: result.pages ?? null,
    thumbnailUrl: storage.thumbnailFor(result.publicId),
  });
});
