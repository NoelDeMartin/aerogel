import { Button } from '@aerogel/core';
import SolidFake from '@aerogel/plugin-solid/services/Solid.fake';
import type { Meta, StoryObj } from '@storybook/vue3-vite';
import IconPencil from '~icons/mdi/pencil';

import ProfileCard from './ProfileCard.vue';

type Story = StoryObj<typeof meta>;

type StoryArgs = {
    variant: 'default' | 'withAvatar' | 'longName' | 'missingName';
    withAction: boolean;
    linkWebId: boolean;
};

const avatarDataUrl =
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" fill="#f05252"/><circle cx="60" cy="46" r="22" fill="#fff7f7"/><path d="M24 108c4-22 20-34 36-34s32 12 36 34" fill="#fff7f7"/></svg>',
    );

const profiles = {
    default: SolidFake.fakeProfile('Alice Cooper'),
    withAvatar: SolidFake.fakeProfile('Alice Cooper', { avatarUrl: avatarDataUrl }),
    longName: SolidFake.fakeProfile('Alexandria Montgomery-Fitzgerald III', {
        webId: 'https://alexandria-montgomery-fitzgerald-very-long-pod-domain.example/profile/card#me',
    }),
    missingName: SolidFake.fakeProfile('', {
        webId: 'https://unnamed-user.example/profile/card#me',
    }),
};

const meta: Meta<StoryArgs> = {
    title: 'Solid/ProfileCard',
    component: ProfileCard,
    args: {
        variant: 'default',
        withAction: false,
        linkWebId: false,
    },
    argTypes: {
        variant: {
            control: 'select',
            options: ['default', 'withAvatar', 'longName', 'missingName'],
        },
    },
    render: (args) => (
        <div class="max-w-lg">
            {args.withAction ? (
                <ProfileCard user={profiles[args.variant]} linkWebId={args.linkWebId}>
                    {{
                        action: () => (
                            <Button variant="ghost" class="py-2 hover:bg-gray-200 dark:hover:bg-white/10">
                                <IconPencil class="size-5" />
                                <span class="sr-only">Edit profile</span>
                            </Button>
                        ),
                    }}
                </ProfileCard>
            ) : (
                <ProfileCard user={profiles[args.variant]} linkWebId={args.linkWebId} />
            )}
        </div>
    ),
};

export const Default: Story = {};

export const WithAvatar: Story = {
    args: { variant: 'withAvatar' },
};

export const WithAction: Story = {
    args: { withAction: true },
};

export const LongName: Story = {
    args: { variant: 'longName', withAction: true },
};

export const MissingName: Story = {
    args: { variant: 'missingName', withAction: true },
};

export default meta;
