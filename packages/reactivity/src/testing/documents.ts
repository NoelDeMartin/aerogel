import type Task from '@aerogel/reactivity/testing/stubs/models/Task';
import type User from '@aerogel/reactivity/testing/stubs/models/User';
import { requireEngine } from 'soukai-bis';
import type { Engine } from 'soukai-bis';

type SolidDocument = Awaited<ReturnType<Engine['readDocument']>>;

export async function replaceDocument(
    documentUrl: string,
    quads: ReturnType<SolidDocument['getQuads']>,
): Promise<void> {
    const engine = requireEngine();

    await engine.deleteDocument(documentUrl);
    await engine.createDocument(documentUrl, quads);
}

export async function removeNameFromDocument(model: Task | User): Promise<SolidDocument> {
    const documentUrl = model.requireDocumentUrl();
    const document = await requireEngine().readDocument(documentUrl);

    await replaceDocument(
        documentUrl,
        document.getQuads().filter((quad) => quad.object.value !== model.name),
    );

    return document;
}
