import Service from '@aerogel/core/services/Service';
import { facade, objectEntries, type Nullable } from '@noeldemartin/utils';

export type AutoLinkingHandler = (context: { anchor: HTMLAnchorElement }) => unknown;
export type AutoLinkingResolver = (url: string) => Nullable<AutoLinkingHandler>;

export class AutoLinkingService extends Service {
    private resolvers: Record<string, AutoLinkingResolver> = {};

    public registerResolver(name: string, resolver: AutoLinkingResolver): void {
        this.resolvers[name] = resolver;
    }

    public captureLink(url: string, resolvers?: string | string[] | null): AutoLinkingHandler | null {
        const resolverNames = typeof resolvers === 'string' ? [resolvers] : resolvers;
        const matchingResolvers = objectEntries(this.resolvers)
            .filter(([name]) => !resolverNames || resolverNames.includes(String(name)))
            .sort(([a], [b]) => Number(a === 'default') - Number(b === 'default'))
            .map(([, resolver]) => resolver);

        for (const resolver of matchingResolvers) {
            const handler = resolver(url);

            if (!handler) {
                continue;
            }

            return handler;
        }

        return null;
    }

    protected override destroy(): void {
        this.resolvers = {};
    }
}

export default facade(AutoLinkingService);
