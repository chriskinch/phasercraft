// Resource.setValue rounds each adjustment upward. Carry fractional restoration
// between ticks so faster/smaller ticks cannot inflate the advertised budget.
export const resourceRestorationTick = (amount: () => number, restore: (value: number) => void) => {
    let accrued = 0;
    let delivered = 0;
    return () => {
        accrued += amount();
        const whole = Math.floor(accrued + 1e-9);
        const value = whole - delivered;
        delivered = whole;
        if (value > 0) restore(value);
    };
};
