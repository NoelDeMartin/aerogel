import sharp from 'sharp';
import { describe, expect, it } from 'vite-plus/test';

import { rasterizeImage } from './icons';

describe('Icons', () => {
    it('Respects image orientation', async () => {
        // Arrange
        const blueSquare = await sharp({ create: { width: 50, height: 50, channels: 3, background: 'blue' } })
            .png()
            .toBuffer();
        const source = await sharp({ create: { width: 100, height: 50, channels: 3, background: 'red' } })
            .composite([{ input: blueSquare, left: 50, top: 0 }])
            .withMetadata({ orientation: 6 })
            .jpeg()
            .toBuffer();

        // Act
        const image = await rasterizeImage(source, 50, 100);

        // Assert
        const { data, info } = await sharp(image).removeAlpha().raw().toBuffer({ resolveWithObject: true });
        const getPixel = (x: number, y: number) => {
            const offset = (y * info.width + x) * info.channels;

            return [...data.subarray(offset, offset + 3)].map((value) => Math.round(value / 255));
        };

        expect(getPixel(25, 10)).toEqual([1, 0, 0]);
        expect(getPixel(25, 90)).toEqual([0, 0, 1]);
    });
});
