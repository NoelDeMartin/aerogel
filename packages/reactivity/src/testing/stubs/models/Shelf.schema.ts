import { InvalidationStrategies, defineSchema, hasMany, loaded } from 'soukai-bis';
import { z } from 'zod';

export default defineSchema({
    rdfContext: 'https://schema.org/',
    rdfClass: 'Collection',
    fields: {
        name: z.string(),
    },
    relations: {
        items: hasMany('Item', 'shelfUrl'),
    },
    computed: {
        itemCount: {
            invalidationStrategy: InvalidationStrategies.Document,
            compute: (shelf) => loaded(shelf, 'items').length,
        },
        itemNames: {
            invalidationStrategy: InvalidationStrategies.Container,
            compute: (shelf) => loaded(shelf, 'items').map((item) => item.name),
        },
    },
});
