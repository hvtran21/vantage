export type MotionPreference = 'snappy' | 'default' | 'off';

export const MOTION_SCALE: Record<MotionPreference, number> = {
    snappy: 0.5,
    default: 1,
    off: 0,
};

export function scaleMs(scale: number, base: number): number {
    return Math.round(base * scale);
}

export function withMotion<T>(scale: number, build: () => T): T | undefined {
    return scale === 0 ? undefined : build();
}

type SpringConfig = { damping: number; stiffness: number; mass?: number };

export function scaleSpring(scale: number, config: SpringConfig): SpringConfig {
    return {
        ...config,
        stiffness: config.stiffness / (scale * scale),
        damping: config.damping / scale,
    };
}
