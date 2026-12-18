import multer from 'multer';

const upload = multer({
  storage: multer.memoryStorage(),

  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1,
  },

  fileFilter: (req, file, callback) => {
    const allowedTypes = [
      'image/jpeg',
      'image/png',
      'image/webp',
    ];

    if (!allowedTypes.includes(file.mimetype)) {
      return callback(
        new Error('Invalid image format'),
      );
    }

    callback(null, true);
  },
});

export const addonUpload = (req, res, next) => {
  upload.single('image')(req, res, error => {
    if (error) {
      return res.status(400).json({
        success: false,
        message:
          error.code === 'LIMIT_FILE_SIZE'
            ? 'Image size must be less than 5 MB'
            : error.message,
      });
    }

    next();
  });
};