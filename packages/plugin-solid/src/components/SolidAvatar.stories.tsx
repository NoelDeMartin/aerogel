import SolidFake from '@aerogel/plugin-solid/services/Solid.fake';
import type { Meta, StoryObj } from '@storybook/vue3-vite';

import SolidAvatar from './SolidAvatar.vue';

type Story = StoryObj<typeof meta>;

type StoryArgs = {
    variant: 'default' | 'initials' | 'anonymous' | 'brokenAvatar' | 'brokenAvatarAnonymous';
};

const avatarDataUrl =
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" fill="#f05252"/><circle cx="60" cy="46" r="22" fill="#fff7f7"/><path d="M24 108c4-22 20-34 36-34s32 12 36 34" fill="#fff7f7"/></svg>',
    );

const brokenImageUrl = 'data:image/png;base64,invalid';

const profiles = {
    default: SolidFake.fakeProfile('Alice Cooper', { avatarUrl: avatarDataUrl }),
    initials: SolidFake.fakeProfile('Alice Cooper'),
    anonymous: SolidFake.fakeProfile('', {
        webId: 'https://unnamed-user.example/profile/card#me',
    }),
    brokenAvatar: SolidFake.fakeProfile('Alice Cooper', { avatarUrl: brokenImageUrl }),
    brokenAvatarAnonymous: SolidFake.fakeProfile('', {
        webId: 'https://unnamed-user.example/profile/card#me',
        avatarUrl: brokenImageUrl,
    }),
};

const meta: Meta<StoryArgs> = {
    title: 'Solid/SolidAvatar',
    component: SolidAvatar,
    args: {
        variant: 'default',
    },
    argTypes: {
        variant: {
            control: 'select',
            options: ['default', 'initials', 'anonymous', 'brokenAvatar', 'brokenAvatarAnonymous'],
        },
    },
    render: (args) => <SolidAvatar user={profiles[args.variant]} class="size-16" />,
};

export const Default: Story = {};

export const Initials: Story = {
    args: { variant: 'initials' },
};

export const Anonymous: Story = {
    args: { variant: 'anonymous' },
};

export const BrokenAvatar: Story = {
    args: { variant: 'brokenAvatar' },
};

export const BrokenAvatarAnonymous: Story = {
    args: { variant: 'brokenAvatarAnonymous' },
};

export default meta;
