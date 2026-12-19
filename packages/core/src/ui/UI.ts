import type { AlertModalExpose, AlertModalProps } from '@aerogel/core/components/contracts/AlertModal';
import type { ButtonVariant } from '@aerogel/core/components/contracts/Button';
import type {
    ConfirmModalCheckboxes,
    ConfirmModalEmits,
    ConfirmModalExpose,
    ConfirmModalProps,
} from '@aerogel/core/components/contracts/ConfirmModal';
import type {
    ErrorReportModalExpose,
    ErrorReportModalProps,
} from '@aerogel/core/components/contracts/ErrorReportModal';
import type {
    JobProgressModalExpose,
    JobProgressModalProps,
} from '@aerogel/core/components/contracts/JobProgressModal';
import type { LoadingModalExpose, LoadingModalProps } from '@aerogel/core/components/contracts/LoadingModal';
import type {
    PromptModalEmits,
    PromptModalExpose,
    PromptModalProps,
} from '@aerogel/core/components/contracts/PromptModal';
import type { ToastAction, ToastExpose, ToastProps, ToastVariant } from '@aerogel/core/components/contracts/Toast';
import App from '@aerogel/core/services/App';
import Events from '@aerogel/core/services/Events';
import { closeModal, createModal, modals, showModal } from '@aerogel/core/ui/modals';
import type { GetModalProps, GetModalResponse } from '@aerogel/core/ui/modals';
import type { AcceptRefs } from '@aerogel/core/utils';
import { after, facade, fail, isDevelopment, uuid } from '@noeldemartin/utils';
import type { Constructor } from '@noeldemartin/utils';
import type { Job } from 'soukai-bis';
import Aerogel from 'virtual:aerogel';
import { isRef, markRaw, unref } from 'vue';
import type { Component, ComputedOptions, MaybeRef, MethodOptions } from 'vue';

import Service from './UI.state';
import type { UIToast } from './UI.state';
import { MOBILE_BREAKPOINT, getBackgroundColor, getCurrentLayout, getSystemColorScheme, setThemeColor } from './utils';

export type UIComponent<Props = {}, Exposed = {}, Emits = {}> = Constructor<{ $emit?: Emits } & Exposed> &
    Component<Props, {}, {}, ComputedOptions, MethodOptions, {}, {}>;

export interface UIComponents {
    'alert-modal': UIComponent<AlertModalProps, AlertModalExpose>;
    'confirm-modal': UIComponent<ConfirmModalProps, ConfirmModalExpose, ConfirmModalEmits>;
    'error-report-modal': UIComponent<ErrorReportModalProps, ErrorReportModalExpose>;
    'job-progress-modal': UIComponent<JobProgressModalProps, JobProgressModalExpose>;
    'loading-modal': UIComponent<LoadingModalProps, LoadingModalExpose>;
    'prompt-modal': UIComponent<PromptModalProps, PromptModalExpose, PromptModalEmits>;
    'router-link': UIComponent;
    'startup-crash': UIComponent;
    'startup-crash-footer': UIComponent;
    'sync-setup': UIComponent;
    toast: UIComponent<ToastProps, ToastExpose>;
}

export type ConfirmOptions = AcceptRefs<{
    acceptText?: string;
    acceptVariant?: ButtonVariant;
    cancelText?: string;
    cancelVariant?: ButtonVariant;
    actions?: Record<string, () => unknown>;
    required?: boolean;
    dismissable?: boolean;
}>;

export type LoadingOptions = AcceptRefs<{
    title?: string;
    message?: string;
    progress?: number;
    delay?: number;
}>;

export interface ConfirmOptionsWithCheckboxes<
    T extends ConfirmModalCheckboxes = ConfirmModalCheckboxes,
> extends ConfirmOptions {
    checkboxes?: T;
}

export type PromptOptions = AcceptRefs<{
    label?: string;
    defaultValue?: string;
    placeholder?: string;
    acceptText?: string;
    acceptVariant?: ButtonVariant;
    cancelText?: string;
    cancelVariant?: ButtonVariant;
    trim?: boolean;
}>;

export interface ToastOptions {
    component?: Component;
    variant?: ToastVariant;
    actions?: ToastAction[];
}

export class UIService extends Service {
    private components: Partial<UIComponents> = {};

    public registerComponent<T extends keyof UIComponents>(name: T, component: UIComponents[T]): void {
        this.components[name] = component;
    }

    public hasComponent<T extends keyof UIComponents>(name: T): boolean {
        return Boolean(this.components[name]);
    }

    public resolveComponent<T extends keyof UIComponents>(name: T): UIComponents[T] | null {
        return this.components[name] ?? null;
    }

    public requireComponent<T extends keyof UIComponents>(name: T): UIComponents[T] {
        return this.resolveComponent(name) ?? fail(`UI Component '${name}' is not defined!`);
    }

    public alert(message: string): void;
    public alert(title: string, message: string): void;
    public alert(messageOrTitle: string, message?: string): void {
        const getProperties = (): AlertModalProps => {
            if (typeof message !== 'string') {
                return { message: messageOrTitle };
            }

            return {
                title: messageOrTitle,
                message,
            };
        };

        void this.modal(this.requireComponent('alert-modal'), getProperties());
    }

    public async confirm(message: MaybeRef<string>, options?: ConfirmOptions): Promise<boolean>;
    public async confirm(
        title: MaybeRef<string>,
        message: MaybeRef<string>,
        options?: ConfirmOptions,
    ): Promise<boolean>;
    public async confirm<T extends ConfirmModalCheckboxes>(message: MaybeRef<string>, options?: ConfirmOptionsWithCheckboxes<T>): Promise<[boolean, Record<keyof T, boolean>]>; // prettier-ignore
    public async confirm<T extends ConfirmModalCheckboxes>(title: MaybeRef<string>, message: MaybeRef<string>, options?: ConfirmOptionsWithCheckboxes<T>): Promise<[boolean, Record<keyof T, boolean>]>; // prettier-ignore

    public async confirm(
        messageOrTitle: MaybeRef<string>,
        messageOrOptions?: MaybeRef<string> | ConfirmOptions | ConfirmOptionsWithCheckboxes,
        options?: ConfirmOptions | ConfirmOptionsWithCheckboxes,
    ): Promise<boolean | [boolean, Record<string, boolean>]> {
        const getProperties = (): AcceptRefs<ConfirmModalProps> => {
            if (typeof messageOrOptions !== 'string' && !isRef(messageOrOptions)) {
                return {
                    ...messageOrOptions,
                    message: messageOrTitle,
                    required: !!messageOrOptions?.required,
                    dismissable: !!messageOrOptions?.dismissable,
                };
            }

            return {
                ...options,
                title: messageOrTitle,
                message: messageOrOptions,
                required: !!options?.required,
                dismissable: !!options?.dismissable,
            };
        };

        const properties = getProperties();
        const { response } = await this.modal(this.requireComponent('confirm-modal'), properties);
        const confirmed = typeof response === 'object' ? response[0] : (response ?? false);
        const checkboxes =
            typeof response === 'object'
                ? response[1]
                : Object.entries(properties.checkboxes ?? {}).reduce(
                      (values, [checkbox, { default: defaultValue }]) => ({
                          [checkbox]: defaultValue ?? false,
                          ...values,
                      }),
                      {} as Record<string, boolean>,
                  );

        for (const [name, checkbox] of Object.entries(properties.checkboxes ?? {})) {
            if (!checkbox.required || checkboxes[name]) {
                continue;
            }

            if (confirmed && isDevelopment()) {
                // oxlint-disable-next-line no-console
                console.warn(`Confirmed confirm modal was suppressed because required '${name}' checkbox was missing`);
            }

            return [false, checkboxes];
        }

        return 'checkboxes' in properties ? [confirmed, checkboxes] : confirmed;
    }

    public async prompt(message: string, options?: PromptOptions): Promise<string | null>;
    public async prompt(title: string, message: string, options?: PromptOptions): Promise<string | null>;
    public async prompt(
        messageOrTitle: string,
        messageOrOptions?: string | PromptOptions,
        options?: PromptOptions,
    ): Promise<string | null> {
        const trim = options?.trim ?? true;
        const getProperties = (): PromptModalProps => {
            if (typeof messageOrOptions !== 'string') {
                return {
                    message: messageOrTitle,
                    ...messageOrOptions,
                } as PromptModalProps;
            }

            return {
                title: messageOrTitle,
                message: messageOrOptions,
                ...options,
            } as PromptModalProps;
        };

        const { response } = await this.modal(this.requireComponent('prompt-modal'), getProperties());
        const result = trim && typeof response === 'string' ? response?.trim() : response;

        return result ?? null;
    }

    public async loading<T>(operation: Promise<T> | (() => T)): Promise<T>;
    public async loading<T>(message: string, operation: Promise<T> | (() => T)): Promise<T>;
    public async loading<T>(options: LoadingOptions, operation: Promise<T> | (() => T)): Promise<T>;
    public async loading<T>(
        operationOrMessageOrOptions: string | LoadingOptions | Promise<T> | (() => T),
        operation?: Promise<T> | (() => T),
    ): Promise<T> {
        const processOperation = (o: Promise<T> | (() => T)) => (typeof o === 'function' ? Promise.resolve(o()) : o);
        const processArgs = (): {
            operationPromise: Promise<T>;
            props?: AcceptRefs<LoadingModalProps>;
            delay?: number;
        } => {
            if (typeof operationOrMessageOrOptions === 'string') {
                return {
                    props: { message: operationOrMessageOrOptions },
                    operationPromise: processOperation(operation as Promise<T> | (() => T)),
                };
            }

            if (typeof operationOrMessageOrOptions === 'function' || operationOrMessageOrOptions instanceof Promise) {
                return { operationPromise: processOperation(operationOrMessageOrOptions) };
            }

            const { delay, ...props } = operationOrMessageOrOptions;

            return {
                props,
                delay: unref(delay),
                operationPromise: processOperation(operation as Promise<T> | (() => T)),
            };
        };

        let delayed = false;
        const { operationPromise, props, delay } = processArgs();

        delay && (await Promise.race([after({ ms: delay }).then(() => (delayed = true)), operationPromise]));

        if (delay && !delayed) {
            return operationPromise;
        }

        const modal = createModal(this.requireComponent('loading-modal'), props);

        void showModal(modal);

        try {
            const result = await operationPromise;

            await after({ ms: 500 });

            return result;
        } finally {
            await this.closeModal(modal.id);
        }
    }

    public toast(message: string, options: ToastOptions = {}): void {
        const { component, ...otherOptions } = options;
        const toast: UIToast = {
            id: uuid(),
            properties: { message, ...otherOptions },
            component: markRaw(component ?? this.requireComponent('toast')),
        };

        this.setState('toasts', this.toasts.concat(toast));
    }

    public modal<T extends Component>(
        component: T & object extends GetModalProps<T> ? T : never,
        props?: AcceptRefs<GetModalProps<T>>,
    ): Promise<GetModalResponse<T>>;

    public modal<T extends Component>(
        component: T & object extends GetModalProps<T> ? never : T,
        props: AcceptRefs<GetModalProps<T>>,
    ): Promise<GetModalResponse<T>>;

    public modal<T extends Component>(
        component: T,
        componentProps?: AcceptRefs<GetModalProps<T>>,
    ): Promise<GetModalResponse<T>> {
        // oxlint-disable-next-line typescript/no-explicit-any
        return showModal(component as any, componentProps ?? {}) as Promise<GetModalResponse<T>>;
    }

    public async closeAllModals(): Promise<void> {
        await Promise.all(modals.value.map(({ id }) => this.closeModal(id)));
    }

    public async runJob<T extends Job>(job: T, options: { message?: string } = {}): Promise<ReturnType<T['process']>> {
        const modal = createModal(this.requireComponent('job-progress-modal'), {
            job,
            message: options.message,
        });

        job.listeners.add({
            onFinished: () => this.closeModal(modal.id),
            onCancelled: () => this.closeModal(modal.id),
            onFailed: (error) => (this.closeModal(modal.id), App.service('$errors')?.report(error)),
        });

        void showModal(modal);

        return job.process();
    }

    protected override async boot(): Promise<void> {
        this.watchMountedEvent();
        this.watchViewportBreakpoints();
        this.watchColorScheme();
    }

    private watchMountedEvent(): void {
        Events.once('application-mounted', async () => {
            if (!globalThis.document || !globalThis.getComputedStyle) {
                return;
            }

            const splash = globalThis.document.getElementById('splash');

            if (!splash) {
                return;
            }

            if (globalThis.getComputedStyle(splash).opacity !== '0') {
                splash.style.opacity = '0';

                await after({ ms: 600 });
            }

            splash.remove();
        });
    }

    private watchViewportBreakpoints(): void {
        if (!globalThis.matchMedia) {
            return;
        }

        const media = globalThis.matchMedia(`(min-width: ${MOBILE_BREAKPOINT}px)`);

        media.addEventListener('change', () => this.setState({ layout: getCurrentLayout() }));
    }

    private watchColorScheme(): void {
        if (!globalThis.document || globalThis.__aerogelStorybook__) {
            return;
        }

        let dark: boolean | undefined;

        this.requireStore().$subscribe(
            () => {
                if (dark === this.dark) {
                    return;
                }

                dark = this.dark;

                document.documentElement.classList.toggle('dark', dark);
                this.updateThemeColor();
            },
            { immediate: true },
        );

        if (!globalThis.matchMedia) {
            return;
        }

        const media = globalThis.matchMedia('(prefers-color-scheme: dark)');

        media.addEventListener('change', () => this.setState({ systemColorScheme: getSystemColorScheme() }));
    }

    private updateThemeColor(): void {
        const color = Aerogel.themeColor?.[this.dark ? 'dark' : 'light'] ?? getBackgroundColor();

        if (!color) {
            return;
        }

        setThemeColor(color);
    }

    private async closeModal(id: string): Promise<void> {
        await closeModal(id, { removeAfter: 1000 });
    }
}

export default facade(UIService);
