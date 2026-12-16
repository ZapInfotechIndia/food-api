import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import sharp from 'sharp';

export const uploadMenuImage = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'Image is required',
      });
    }

    const directory = path.join(
      process.cwd(),
      'uploads',
      'menu',
    );

    await fs.mkdir(directory, {recursive: true});

    const filename = `${randomUUID()}.webp`;

    const outputPath = path.join(directory, filename);

    let buffer;

    try {
      buffer = await sharp(req.file.buffer, {
        limitInputPixels: 25000000,
      })
        .rotate()
        .resize({
          width: 1000,
          height: 1000,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .webp({quality: 82})
        .toBuffer();
    } catch {
      return res.status(400).json({
        success: false,
        message: 'Invalid or unsupported image',
      });
    }

    await fs.writeFile(outputPath, buffer);

    return res.status(201).json({
      success: true,
      message: 'Image uploaded successfully',
      data: {
        image: `/uploads/menu/${filename}`,
        filename,
      },
    });
  } catch (error) {
    console.error('Image upload error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to upload image',
    });
  }
};