import SolidFake from '@aerogel/plugin-solid/services/Solid.fake';
import { ModalStory, modalStoryParameters } from '@aerogel/storybook';
import type { Meta, StoryObj } from '@storybook/vue3-vite';

import ProfileEditModal from './ProfileEditModal.vue';

type Story = StoryObj<typeof meta>;

type StoryArgs = {
    variant: 'default' | 'withAvatar' | 'missingName' | 'longName';
};

const avatarDataUrl =
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" fill="#f05252"/><circle cx="60" cy="46" r="22" fill="#fff7f7"/><path d="M24 108c4-22 20-34 36-34s32 12 36 34" fill="#fff7f7"/></svg>',
    );

const profiles = {
    default: SolidFake.fakeProfile('Alice Cooper'),
    withAvatar: SolidFake.fakeProfile('Alice Cooper', { avatarUrl: avatarDataUrl }),
    missingName: SolidFake.fakeProfile('', {
        webId: 'https://unnamed-user.example/profile/card#me',
    }),
    longName: SolidFake.fakeProfile('Alexandria Montgomery-Fitzgerald III', {
        avatarUrl: avatarDataUrl,
        webId: 'https://alexandria-montgomery-fitzgerald-very-long-pod-domain.example/profile/card#me',
    }),
};

const meta: Meta<StoryArgs> = {
    title: 'Solid/ProfileEditModal',
    component: ProfileEditModal,
    tags: ['!autodocs'],
    parameters: modalStoryParameters,
    args: {
        variant: 'default',
    },
    argTypes: {
        variant: {
            control: 'select',
            options: ['default', 'withAvatar', 'missingName', 'longName'],
        },
    },
    beforeEach: ({ args }) => {
        const profile = profiles[args.variant];

        SolidFake.fakeState({ status: 'connected', user: profile, session: SolidFake.fakeSession(profile) });
    },
    render: (args) => <ModalStory component={ProfileEditModal} props={{ user: profiles[args.variant] }} />,
};

export const Default: Story = {};

export const WithAvatar: Story = {
    args: { variant: 'withAvatar' },
};

export const MissingName: Story = {
    args: { variant: 'missingName' },
};

export const LongName: Story = {
    args: { variant: 'longName' },
};

export default meta;
