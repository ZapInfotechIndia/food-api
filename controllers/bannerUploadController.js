import sharp from 'sharp';
import path from 'path';
import fs from 'fs/promises';
import {randomUUID} from 'crypto';

export const uploadBannerImage = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'Banner image is required',
      });
    }

    const uploadDir = path.join(
      process.cwd(),
      'uploads',
      'banners',
    );

    await fs.mkdir(uploadDir, {
      recursive: true,
    });

    const filename = `${randomUUID()}.webp`;

    const outputPath = path.join(
      uploadDir,
      filename,
    );

    const image = sharp(req.file.buffer, {
      limitInputPixels: 25000000,
    });

    try {
      await image.metadata();
    } catch {
      return res.status(400).json({
        success: false,
        message: 'Invalid or corrupted image',
      });
    }

    const result = await image
      .rotate()
      .resize(1200, 600, {
        fit: 'cover',
        position: 'centre',
      })
      .webp({
        quality: 82,
        effort: 4,
      })
      .toFile(outputPath);

    const imagePath = `/uploads/banners/${filename}`;

    return res.status(201).json({
      success: true,
      message: 'Banner image uploaded successfully',
      data: {
        image: imagePath,
        filename,
        width: result.width,
        height: result.height,
        size: result.size,
      },
    });
  } catch (error) {
    console.error('Banner upload error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to process banner image',
    });
  }
};