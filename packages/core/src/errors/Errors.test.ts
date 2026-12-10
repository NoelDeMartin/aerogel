import UI from '@aerogel/core/ui/UI';
import { describe, expect, it, vi } from 'vite-plus/test';

import Errors from './Errors';

describe('Errors', () => {
    it('inspects aggregate errors as multiple reports', async () => {
        // Arrange
        const firstError = new Error('First');
        const secondError = new Error('Second');
        const modal = vi.spyOn(UI.requireInstance(), 'modal').mockResolvedValue(undefined as never);

        vi.spyOn(UI.requireInstance(), 'requireComponent').mockReturnValue({} as never);

        // Act
        await Errors.inspect(new AggregateError([firstError, secondError], 'Multiple errors'));

        // Assert
        expect(modal).toHaveBeenCalledWith(expect.anything(), {
            report: expect.objectContaining({ title: 'Error', description: 'First', error: firstError }),
            reports: [
                expect.objectContaining({ title: 'Error', description: 'First', error: firstError }),
                expect.objectContaining({ title: 'Error', description: 'Second', error: secondError }),
            ],
        });
    });

    it('inspects aggregate errors with a cause including their own report', async () => {
        // Arrange
        const firstError = new Error('First');
        const error = new AggregateError([firstError], 'Multiple errors', { cause: new Error('Cause') });
        const modal = vi.spyOn(UI.requireInstance(), 'modal').mockResolvedValue(undefined as never);

        vi.spyOn(UI.requireInstance(), 'requireComponent').mockReturnValue({} as never);

        // Act
        await Errors.inspect(error);

        // Assert
        const ownReport = expect.objectContaining({ description: 'Multiple errors', error });

        expect(modal).toHaveBeenLastCalledWith(expect.anything(), {
            report: ownReport,
            reports: [ownReport, expect.objectContaining({ description: 'First', error: firstError })],
        });
    });
});
