import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import sharp from 'sharp';

export const uploadAddonImage = async (req, res) => {
  try {
    if (!req.file?.buffer) {
      return res.status(400).json({
        success: false,
        message: 'Please select an image',
      });
    }

    const allowedFormats = [
      'jpeg',
      'png',
      'webp',
    ];

    const metadata = await sharp(
      req.file.buffer,
      {
        limitInputPixels: 25000000,
      },
    ).metadata();

    if (
      !allowedFormats.includes(metadata.format)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Only JPG, PNG and WebP images are allowed',
      });
    }

    const uploadDirectory = path.resolve(
      'uploads',
      'addons',
    );

    await fs.mkdir(uploadDirectory, {
      recursive: true,
    });

    const filename =
      `addon-${Date.now()}-${crypto.randomUUID()}.webp`;

    const outputPath = path.join(
      uploadDirectory,
      filename,
    );

    await sharp(req.file.buffer, {
      limitInputPixels: 25000000,
    })
      .rotate()
      .resize(600, 600, {
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({
        quality: 82,
      })
      .toFile(outputPath);

    return res.status(201).json({
      success: true,
      message: 'Addon image uploaded successfully',
      data: {
        image: `/uploads/addons/${filename}`,
      },
    });
  } catch (error) {
    console.error(
      'Addon image upload error:',
      error,
    );

    return res.status(500).json({
      success: false,
      message: 'Unable to process addon image',
    });
  }
};