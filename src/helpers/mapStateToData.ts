import store from "@store";
import isEqual from "lodash/isEqual";
import get from "lodash/get";
import { Observable } from "rxjs";
import { map, skip, distinctUntilChanged, startWith } from "rxjs/operators";

type RootState = ReturnType<typeof store.getState>;

const state$ = new Observable<RootState>((subscriber) => {
    const unsubscribe = store.subscribe(() => {
        subscriber.next(store.getState());
    });
    return unsubscribe;
});

interface MapStateOptions {
    init?: boolean;
    // Store slice `path` is read from; defaults to the persisted game slice.
    slice?: "game" | "runtime";
}

export default function mapStateToData(
    path: string,
    fn: (data: unknown) => void,
    { init = true, slice = "game" }: MapStateOptions = {}
): () => void {
    const select = (state: RootState) => get(state[slice], path);
    const subscription = state$
        .pipe(
            map(select),
            startWith(select(store.getState())),
            distinctUntilChanged(isEqual),
            skip(init ? 0 : 1)
        )
        .subscribe((d) => fn(d));

    return () => subscription.unsubscribe();
}
