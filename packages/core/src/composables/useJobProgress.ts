import type { Falsifiable } from '@aerogel/core/utils';
import type { Job, JobCount, JobProgressSnapshot, JobStalled } from 'soukai-bis';
import { readonly, ref, shallowReadonly, shallowRef, toValue, watch } from 'vue';
import type { MaybeRefOrGetter, Ref } from 'vue';

export interface JobProgress {
    progress: Readonly<Ref<number>>;
    count: Readonly<Ref<JobCount | null>>;
    stalled: Readonly<Ref<JobStalled | null>>;
}

export function useJobProgress(job: MaybeRefOrGetter<Falsifiable<Job>>): JobProgress {
    const progress = ref(0);
    const count = ref<JobCount | null>(null);
    const stalled = shallowRef<JobStalled | null>(null);

    const update = (snapshot: Falsifiable<JobProgressSnapshot>) => {
        progress.value = snapshot ? snapshot.progress : 0;
        count.value = snapshot ? snapshot.count : null;
        stalled.value = snapshot ? snapshot.stalled : null;
    };

    watch(
        () => toValue(job),
        (activeJob, _, onCleanup) => {
            update(activeJob);

            if (!activeJob) {
                return;
            }

            onCleanup(activeJob.listeners.add({ onUpdated: update }));
        },
        { immediate: true },
    );

    return { progress: readonly(progress), count: readonly(count), stalled: shallowReadonly(stalled) };
}
