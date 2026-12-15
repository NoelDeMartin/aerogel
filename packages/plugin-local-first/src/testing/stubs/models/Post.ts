import type { SyncModelDeclaration } from 'soukai-bis';

import Model from './Post.schema';

export default class Post extends Model {
    public static override sync: SyncModelDeclaration = true;
}
