import Item from '@aerogel/reactivity/testing/stubs/models/Item';
import Shelf from '@aerogel/reactivity/testing/stubs/models/Shelf';

export async function createShelf(name: string, items: string[] = []): Promise<Shelf> {
    const shelf = await Shelf.create({ name });

    for (const item of items) {
        await Item.create({ name: item, shelfUrl: shelf.url });
    }

    return shelf;
}
