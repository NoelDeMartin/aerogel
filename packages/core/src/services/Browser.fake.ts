import { facade } from '@noeldemartin/utils';

import { BrowserService } from './Browser';

export class FakeBrowserService extends BrowserService {
    constructor() {
        super();

        this.setState({ supportsSharing: true });
    }
}

export default facade(FakeBrowserService);
