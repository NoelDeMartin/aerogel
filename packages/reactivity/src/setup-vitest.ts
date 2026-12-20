import 'soukai-bis/setup-vitest';
import { resetReactiveState } from '@aerogel/reactivity/lib';
import { beforeEach } from 'vite-plus/test';

beforeEach(() => resetReactiveState());
