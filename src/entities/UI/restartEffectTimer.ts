// Only call for an active effect: reset does not re-add an expired timer to its clock.
export function restartEffectTimer(timer?: Phaser.Time.TimerEvent): void {
    if (!timer) return;
    timer.reset({
        delay: timer.delay,
        repeat: timer.repeat,
        loop: timer.loop,
        callback: timer.callback,
        callbackScope: timer.callbackScope,
        args: timer.args,
        timeScale: timer.timeScale,
        paused: timer.paused,
    });
}
