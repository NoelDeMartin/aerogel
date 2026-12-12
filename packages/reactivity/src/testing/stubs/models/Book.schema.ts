import { belongsToOne, defineSchema, hasMany } from 'soukai-bis';
import { z } from 'zod';

export default defineSchema({
    rdfContext: 'https://schema.org/',
    rdfClass: 'Book',
    fields: {
        title: z.string(),
        featuredChapterUrl: z.url().optional(),
    },
    relations: {
        chapters: hasMany('Chapter', 'bookUrl'),
        featuredChapter: belongsToOne('Chapter', 'featuredChapterUrl'),
    },
});
