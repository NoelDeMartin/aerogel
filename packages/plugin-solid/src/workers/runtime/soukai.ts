import 'soukai-bis/patch-zod';
import { setupSoukai } from '@aerogel/plugin-solid/utils/soukai';
import { IndexedDBEngine } from 'soukai-bis';

export async function bootWorkerSoukai(namespace: string): Promise<IndexedDBEngine> {
    const { default: models } = await import('virtual:aerogel-models');
    const engine = new IndexedDBEngine();

    setupSoukai({ namespace, models, engine });

    return engine;
}
