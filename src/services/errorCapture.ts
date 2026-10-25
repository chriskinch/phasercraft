// Debug aid: captures uncaught errors into a small in-memory ring buffer from
// app start, so the on-screen error overlay (ErrorOverlay) can show them once
// enabled in Settings, even when the error happened earlier. Listeners observe
// only; the browser still logs the error to the console as usual.

export const MAX_CAPTURED_ERRORS = 5;

export interface CapturedError {
    id: number;
    message: string;
    stack: string;
    time: number;
}

let errors: CapturedError[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

const notify = () => listeners.forEach((listener) => listener());

function describe(value: unknown): { message: string; stack: string } {
    if (value instanceof Error) {
        return { message: `${value.name}: ${value.message}`, stack: value.stack ?? "" };
    }
    if (typeof value === "string") return { message: value, stack: "" };
    try {
        return { message: JSON.stringify(value) ?? String(value), stack: "" };
    } catch {
        return { message: String(value), stack: "" };
    }
}

function push(message: string, stack: string): void {
    errors = [{ id: nextId++, message: message || "Unknown error", stack, time: Date.now() }, ...errors].slice(
        0,
        MAX_CAPTURED_ERRORS
    );
    notify();
}

export function recordError(value: unknown): void {
    const { message, stack } = describe(value);
    push(message, stack);
}

// Newest first. A stable reference between changes (for useSyncExternalStore).
export function getCapturedErrors(): readonly CapturedError[] {
    return errors;
}

export function clearCapturedErrors(): void {
    if (errors.length === 0) return;
    errors = [];
    notify();
}

export function subscribeErrors(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

const onError = (event: ErrorEvent) => {
    if (event.error) recordError(event.error);
    else push(event.message, event.filename ? `at ${event.filename}:${event.lineno}:${event.colno}` : "");
};
const onRejection = (event: PromiseRejectionEvent) => {
    const { message, stack } = describe(event.reason);
    push(`Unhandled rejection: ${message}`, stack);
};

let uninstall: (() => void) | null = null;

// Idempotent. Returns a function that removes the window listeners. Phaser
// errors thrown from its game loop or promises surface through these same
// window events, so no engine-specific hook is needed.
export function installErrorCapture(): () => void {
    if (uninstall) return uninstall;
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    const remove = () => {
        window.removeEventListener("error", onError);
        window.removeEventListener("unhandledrejection", onRejection);
        uninstall = null;
    };
    uninstall = remove;
    return remove;
}

// Test helper: drop captured errors and the id counter.
export function resetCapturedErrorsForTest(): void {
    errors = [];
    nextId = 1;
    notify();
}
