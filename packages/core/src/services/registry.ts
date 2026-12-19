import { invade } from '@noeldemartin/utils';

import type Service from './Service';

// oxlint-disable-next-line typescript/no-explicit-any
const services = new Set<Service<any, any, any>>();

// oxlint-disable-next-line typescript/no-explicit-any
export function registerService(service: Service<any, any, any>): void {
    services.add(service);
}

export async function destroyServices(): Promise<void> {
    for (const service of services) {
        const invaded = invade(service, ['frameworkDestroy', 'destroy']);

        invaded.destroy();

        await invaded.frameworkDestroy();
    }

    services.clear();
}
