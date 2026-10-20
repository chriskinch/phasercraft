import { describe, it, expect, vi } from "vitest";
import Shield from "./Shield";

function makeShield(value: number) {
    const bar = () => ({ setVisible: vi.fn() });
    const fake = Object.assign(Object.create(Shield.prototype), {
        stats: { value },
        bars: { current: bar(), background: bar() },
        setVisible: vi.fn(),
        emit: vi.fn(),
    });
    return fake as Shield & {
        bars: {
            current: { setVisible: ReturnType<typeof vi.fn> };
            background: { setVisible: ReturnType<typeof vi.fn> };
        };
        setVisible: ReturnType<typeof vi.fn>;
        emit: ReturnType<typeof vi.fn>;
    };
}

describe("Shield.hasShield", () => {
    it("is true only while the shield value is above zero", () => {
        expect(makeShield(1).hasShield()).toBe(true);
        expect(makeShield(0).hasShield()).toBe(false);
        expect(makeShield(-5).hasShield()).toBe(false);
    });
});

describe("Shield.toggleVisible", () => {
    it.each([true, false])("sets the resource and both bars visible=%s", (toggle) => {
        const shield = makeShield(0);

        shield.toggleVisible(toggle);

        expect(shield.setVisible).toHaveBeenCalledWith(toggle);
        expect(shield.bars.current.setVisible).toHaveBeenCalledWith(toggle);
        expect(shield.bars.background.setVisible).toHaveBeenCalledWith(toggle);
    });
});

describe("Shield.onChangeHandler", () => {
    it("shows the bars and stays silent while a shield remains", () => {
        const shield = makeShield(10);

        shield.onChangeHandler();

        expect(shield.setVisible).toHaveBeenCalledWith(true);
        expect(shield.emit).not.toHaveBeenCalled();
    });

    it("hides the bars and emits shield:depleted once the shield is gone", () => {
        const shield = makeShield(0);

        shield.onChangeHandler();

        expect(shield.setVisible).toHaveBeenCalledWith(false);
        expect(shield.emit).toHaveBeenCalledWith("shield:depleted");
    });
});
