import type { Falsifiable } from '@aerogel/core/utils/types';
import type { DropdownMenuContentProps } from 'reka-ui';
import type { Component } from 'vue';

export type DropdownMenuOptionData = {
    label: string;
    icon?: Component;
    href?: string;
    route?: string;
    routeParams?: object;
    routeQuery?: object;
    click?: () => unknown;
    disabled?: boolean;
    class?: string;
};

export interface DropdownMenuProps {
    align?: DropdownMenuContentProps['align'];
    side?: DropdownMenuContentProps['side'];
    options?: readonly Falsifiable<DropdownMenuOptionData>[];
}

export interface DropdownMenuExpose {
    align?: DropdownMenuContentProps['align'];
    side?: DropdownMenuContentProps['side'];
    options?: readonly DropdownMenuOptionData[];
}
