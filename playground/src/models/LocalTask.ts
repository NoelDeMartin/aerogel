import Model from './LocalTask.schema';
import type ITask from './Task';

export default class LocalTask extends Model implements ITask {
    public static override sync = { path: '/tasks/' };

    public async comment(text: string): Promise<void> {
        await this.relatedComments.create({ text });
    }
}
