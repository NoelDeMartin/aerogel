import ServiceBootError from '@aerogel/core/errors/ServiceBootError';
import { translateWithDefault } from '@aerogel/core/lang/utils';
import App from '@aerogel/core/services/App';
import Events from '@aerogel/core/services/Events';
import UI from '@aerogel/core/ui/UI';
import { JSError, facade, isDevelopment, isObject, isTesting, objectWithoutEmpty, toString } from '@noeldemartin/utils';
import type Eruda from 'eruda';
import type ErudaIndexedDB from 'eruda-indexeddb';
import { watchEffect } from 'vue';

import Service from './Errors.state';
import type { ErrorReport, ErrorReportLog, ErrorSource } from './Errors.state';
import { consumeStartupErrors } from './internal';

export class ErrorsService extends Service {
    public forceReporting: boolean = false;
    private enabled: boolean = true;
    private eruda: typeof Eruda | null = null;
    private erudaPlugins: [typeof ErudaIndexedDB] | null = null;

    public enable(): void {
        this.enabled = true;
    }

    public disable(): void {
        this.enabled = false;
    }

    // oxlint-disable-next-line typescript/no-redundant-type-constituents
    public async inspect(error: ErrorSource | ErrorReport, reports?: ErrorReport[]): Promise<void>;
    public async inspect(reports: ErrorReport[]): Promise<void>;
    // oxlint-disable-next-line typescript/no-redundant-type-constituents
    public async inspect(errorOrReports: ErrorSource | ErrorReport[], _reports?: ErrorReport[]): Promise<void> {
        if (Array.isArray(errorOrReports) && errorOrReports.length === 0) {
            UI.alert(translateWithDefault('errors.inspectEmpty', 'Nothing to inspect!'));

            return;
        }

        if (Array.isArray(errorOrReports)) {
            this.showErrorReports(errorOrReports as ErrorReport[]);

            return;
        }

        if (this.isErrorReport(errorOrReports)) {
            this.showErrorReports(_reports ?? [errorOrReports], errorOrReports);

            return;
        }

        if (_reports) {
            this.showErrorReports(_reports, await this.createErrorReport(errorOrReports));

            return;
        }

        this.showErrorReports(await this.createErrorReports(errorOrReports));
    }

    public async report(error: ErrorSource, message?: string): Promise<void> {
        await Events.emit('error', { error, message });

        if (isTesting('unit')) {
            throw error;
        }

        if (isDevelopment()) {
            this.logError(error);
        }

        if (!this.enabled) {
            throw error;
        }

        if (!App.isMounted()) {
            const startupError = await this.createStartupErrorReport(error);

            if (startupError) {
                this.setState({ startupErrors: this.startupErrors.concat(startupError) });
            }

            return;
        }

        const report = await this.createErrorReport(error);
        const log: ErrorReportLog = {
            report,
            seen: false,
            date: new Date(),
        };

        UI.toast(
            message ??
                translateWithDefault('errors.notice', "Something went wrong, but it's not your fault. Try again!"),
            {
                variant: 'danger',
                actions: [
                    {
                        label: translateWithDefault('errors.viewDetails', 'View details'),
                        dismiss: true,
                        click: async () => this.showErrorReports(await this.createErrorReports(error, report)),
                    },
                ],
            },
        );

        this.setState({ logs: [log].concat(this.logs) });
    }

    public reportDevelopmentError(error: ErrorSource, message?: string): void {
        if (!isDevelopment()) {
            return;
        }

        if (message) {
            // oxlint-disable-next-line no-console
            console.warn(message);
        }

        this.logError(error);
    }

    public see(report: ErrorReport): void {
        this.setState({
            logs: this.logs.map((log) => {
                if (log.report !== report) {
                    return log;
                }

                return {
                    ...log,
                    seen: true,
                };
            }),
        });
    }

    protected override async boot(): Promise<void> {
        watchEffect(async () => {
            if (!this.debug) {
                this.eruda?.destroy();

                return;
            }

            this.eruda ??= (await import('eruda')).default;
            this.erudaPlugins ??= [(await import('eruda-indexeddb')).default];

            this.eruda.init();
            this.erudaPlugins.forEach((plugin) => this.eruda?.add(plugin));
        });

        const startupErrors = consumeStartupErrors();

        if (startupErrors.length > 0) {
            this.setState({
                startupErrors: await Promise.all(startupErrors.map((error) => this.createErrorReport(error))),
            });
        }
    }

    private logError(error: unknown): void {
        // oxlint-disable-next-line no-console
        console.error(error);

        if (error instanceof AggregateError) {
            (error.errors as unknown[]).forEach((aggregatedError) => this.logError(aggregatedError));
        }

        if (isObject(error) && error.cause) {
            this.logError(error.cause);
        }
    }

    private showErrorReports(reports: ErrorReport[], report: ErrorReport = reports[0] as ErrorReport): void {
        void UI.modal(UI.requireComponent('error-report-modal'), { report, reports });
    }

    private async createErrorReports(error: ErrorSource, report?: ErrorReport): Promise<ErrorReport[]> {
        if (error instanceof AggregateError && error.errors.length > 0) {
            const reports = await Promise.all(
                (error.errors as ErrorSource[]).map((aggregatedError) => this.createErrorReport(aggregatedError)),
            );

            return error.cause ? [report ?? (await this.createErrorReport(error)), ...reports] : reports;
        }

        return [report ?? (await this.createErrorReport(error))];
    }

    private isErrorReport(error: unknown): error is ErrorReport {
        return isObject(error) && 'title' in error;
    }

    private async createErrorReport(error: ErrorSource): Promise<ErrorReport> {
        if (typeof error === 'string') {
            return { title: error };
        }

        if (error instanceof Error || error instanceof JSError) {
            return this.createErrorReportFromError(error);
        }

        if (isObject(error)) {
            return objectWithoutEmpty({
                title: toString(
                    error['name'] ?? error['title'] ?? translateWithDefault('errors.unknown', 'Unknown Error'),
                ),
                description: toString(
                    error['message'] ??
                        error['description'] ??
                        translateWithDefault('errors.unknownDescription', 'Unknown error object'),
                ),
                error,
            });
        }

        return {
            title: translateWithDefault('errors.unknown', 'Unknown Error'),
            error,
        };
    }

    private async createStartupErrorReport(error: ErrorSource): Promise<ErrorReport | null> {
        if (error instanceof ServiceBootError) {
            // Ignore second-order boot errors in order to have a cleaner startup crash screen.
            return error.cause instanceof ServiceBootError ? null : this.createErrorReport(error.cause);
        }

        return this.createErrorReport(error);
    }

    private createErrorReportFromError(error: Error | JSError, defaults: Partial<ErrorReport> = {}): ErrorReport {
        return {
            title: error.name,
            description: error.message,
            details: error.stack,
            error,
            ...defaults,
        };
    }
}

export default facade(ErrorsService);

declare module '@aerogel/core/services/Events' {
    export interface EventsPayload {
        error: { error: ErrorSource; message?: string };
    }
}
