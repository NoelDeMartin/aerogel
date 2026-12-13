<script setup lang="ts" generic="T extends object">
import type { DeepKeyOf } from '@noeldemartin/utils';
import type { HTMLAttributes } from 'vue';

defineProps<{
    header?: string;
    field?: DeepKeyOf<T>;
    sortable?: boolean;
    class?: HTMLAttributes['class'];
    headerClass?: HTMLAttributes['class'];
}>();

defineSlots<{ default?(props: { item: T }): unknown }>();
</script>
