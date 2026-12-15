import type { SyncModelDeclaration } from 'soukai-bis';

import Model from './PostsCollection.schema';

export default class PostsCollection extends Model {
    public static override sync: SyncModelDeclaration = false;
}
