import { vi } from "vitest";
import { Events } from "phaser";
import Enemy from "@entities/Enemy/Enemy";
import Banes from "@entities/UI/Banes";
import Effects from "@entities/Effects/Effects";
import Health from "@entities/Resources/Health";

// Test-only fixtures for the support abilities (#629): constructor-free
// Enemies on the real prototype with real Banes and Health, a real emitter for
// their own events, real Effects, a shared group and a scene clock whose
// timers are fired by hand (effect expiries on their own clock).

export interface FakeTimer {
    delay: number;
    callback: () => void;
    remove: ReturnType<typeof vi.fn>;
}

export interface FakeImage {
    destroy: ReturnType<typeof vi.fn>;
    setTint(): FakeImage;
    setAlpha(): FakeImage;
}

export function makeWorld() {
    const timers: FakeTimer[] = [];
    // Effect expiry timers, kept apart so tick() only fires ability timers.
    const effectTimers: FakeTimer[] = [];
    const effectClock = {
        addEvent: vi.fn((config: { delay: number; callback: () => void }) => {
            const timer: FakeTimer = { ...config, remove: vi.fn() };
            effectTimers.push(timer);
            return timer;
        }),
    };
    const images: FakeImage[] = [];
    const children = new Set<Enemy>();
    const scene = {
        time: {
            addEvent: vi.fn((config: { delay: number; callback: () => void }) => {
                const timer: FakeTimer = { ...config, remove: vi.fn() };
                timers.push(timer);
                return timer;
            }),
        },
        add: {
            image: vi.fn(() => {
                const image: FakeImage = {
                    destroy: vi.fn(),
                    setTint: () => image,
                    setAlpha: () => image,
                };
                images.push(image);
                return image;
            }),
        },
    };
    const group = { children };

    function makeEnemy(x = 0, y = 0): Enemy {
        const enemy = Object.create(Enemy.prototype) as Enemy;
        const emitter = new Events.EventEmitter();
        const banes = Object.create(Banes.prototype) as Banes;
        banes.entity = enemy;
        banes.getChildren = () => [];
        const health = Object.create(Health.prototype) as Health;
        Object.assign(health, { scene });
        health.stats = { max: 100, value: 100, regen_rate: 0, regen_value: 0 };
        health.absorb = null;
        health.setValue = (value: number) => {
            health.stats.value = Math.max(0, value);
        };
        const effects = new Effects(effectClock as never, () =>
            banes.calculate(banes.getChildren() as never)
        );
        Object.assign(enemy, {
            effects,
            scene,
            x,
            y,
            alive: true,
            active_group: group,
            banes,
            health,
            circling_radius: 100,
            kite: null,
            base_stats: { speed: 100, attack_speed: 2 },
            stats: { speed: 100, attack_speed: 2 },
            add: vi.fn(),
            isStunned: () => false,
            on: emitter.on.bind(emitter),
            once: emitter.once.bind(emitter),
            off: emitter.off.bind(emitter),
            emit: emitter.emit.bind(emitter),
            listenerCount: emitter.listenerCount.bind(emitter),
        });
        children.add(enemy);
        return enemy;
    }

    const tick = (): void => timers.forEach((timer) => timer.callback());
    /** Fires every pending effect expiry not yet removed (a lapse). */
    const expireEffects = (): void => {
        const pending = effectTimers.filter((timer) => timer.remove.mock.calls.length === 0);
        pending.forEach((timer) => {
            (timer.remove as () => void)();
            timer.callback();
        });
    };

    return { scene, timers, images, children, makeEnemy, tick, expireEffects };
}
