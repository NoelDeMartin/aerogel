import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { ref } from 'vue';

import type { SortedColumn } from './DataTable';
import DataTable from './DataTable.vue';
import DataTableColumn from './DataTableColumn.vue';

interface Person {
    id: string;
    name: string;
    role: string;
    country: string;
}

const PEOPLE: Person[] = [
    { id: '1', name: 'Ada Lovelace', role: 'Mathematician', country: 'United Kingdom' },
    { id: '2', name: 'Grace Hopper', role: 'Computer Scientist', country: 'United States' },
    { id: '3', name: 'Alan Turing', role: 'Mathematician', country: 'United Kingdom' },
    { id: '4', name: 'Margaret Hamilton', role: 'Software Engineer', country: 'United States' },
    { id: '5', name: 'Tim Berners-Lee', role: 'Computer Scientist', country: 'United Kingdom' },
    { id: '6', name: 'Barbara Liskov', role: 'Computer Scientist', country: 'United States' },
    { id: '7', name: 'Donald Knuth', role: 'Computer Scientist', country: 'United States' },
    { id: '8', name: 'Linus Torvalds', role: 'Software Engineer', country: 'Finland' },
    { id: '9', name: 'Katherine Johnson', role: 'Mathematician', country: 'United States' },
    { id: '10', name: 'Edsger Dijkstra', role: 'Computer Scientist', country: 'Netherlands' },
    { id: '11', name: 'Frances Allen', role: 'Computer Scientist', country: 'United States' },
    { id: '12', name: 'Ken Thompson', role: 'Computer Scientist', country: 'United States' },
];

type Story = StoryObj<typeof meta>;

type StoryArgs = {
    selectable: boolean;
    loading: boolean;
    empty: boolean;
    itemsPerPage: number;
    initialSelected: string[];
};

const meta: Meta<StoryArgs> = {
    title: 'Core/DataTable',
    args: {
        selectable: false,
        loading: false,
        empty: false,
        itemsPerPage: 5,
        initialSelected: [],
    },
    render: (args) => ({
        setup() {
            const page = ref(1);
            const sortBy = ref<SortedColumn<Person>[]>([]);
            const selected = ref<string[]>([...args.initialSelected]);

            return () => (
                <DataTable
                    items={args.empty ? [] : PEOPLE}
                    itemKey="id"
                    itemsLabel="people"
                    itemsPerPage={args.itemsPerPage}
                    loading={args.loading}
                    selectable={args.selectable}
                    page={page.value}
                    sortBy={sortBy.value}
                    selected={selected.value}
                    onUpdate:page={(value: number) => (page.value = value)}
                    onUpdate:sortBy={(value: SortedColumn<Person>[]) => (sortBy.value = value)}
                    onUpdate:selected={(value: string[]) => (selected.value = value)}
                >
                    {{
                        default: () => [
                            <DataTableColumn header="Name" field="name" sortable />,
                            <DataTableColumn header="Role" field="role" sortable />,
                            <DataTableColumn header="Country" field="country" sortable />,
                        ],
                        empty: () => <p class="py-8 text-center text-gray-600 dark:text-gray-400">No results</p>,
                    }}
                </DataTable>
            );
        },
    }),
};

export const Default: Story = {};

export const Selectable: Story = {
    args: {
        selectable: true,
        initialSelected: ['2', '4'],
    },
};

export const Loading: Story = {
    args: { loading: true },
};

export const Empty: Story = {
    args: { empty: true },
};

export default meta;
