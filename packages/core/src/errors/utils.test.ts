import { describe, expect, it } from 'vite-plus/test';

import { getErrorReportDetails } from './utils';

describe('Errors utils', () => {
    it('includes aggregated errors and their causes in report details', () => {
        // Arrange
        const networkError = new Error('Network request failed', { cause: new Error('Forbidden') });
        const parsingError = new Error('Malformed document');
        const aggregateError = new AggregateError([networkError, parsingError], 'Multiple errors');
        const error = new Error('Sync failed', { cause: aggregateError });

        // Act
        const details = getErrorReportDetails({ title: 'Error', details: 'Error stack', error });

        // Assert
        const sections = details.split('\n\n').map((section) => section.split('\n')[0]);

        expect(sections).toEqual([
            'Error stack',
            'Caused by: AggregateError: Multiple errors',
            'Error 1 of 2: Error: Network request failed',
            'Caused by: Error: Forbidden',
            'Error 2 of 2: Error: Malformed document',
        ]);
    });

    it('includes aggregated errors in report details of aggregate errors', () => {
        // Arrange
        const error = new AggregateError([new Error('First'), 'Second'], 'Multiple errors');

        // Act
        const details = getErrorReportDetails({ title: 'AggregateError', error });

        // Assert
        const sections = details.split('\n\n').map((section) => section.split('\n')[0]);

        expect(sections).toEqual(['Error 1 of 2: Error: First', 'Error 2 of 2: Second']);
    });
});
