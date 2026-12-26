import Svg, { Path } from 'react-native-svg';

const PATHS = {
    today: 'M3.5 4h17v7h-17zM3.5 14h17v2h-17zM3.5 19h11v1.6h-11z',
    browse: 'M17 10.5a6.5 6.5 0 1 1-13 0a6.5 6.5 0 0 1 13 0zM15.3 15.300L21 21',
    saved: 'M6 3.500h12v17l-6-4.6-6 4.600z',
    settings:
        'M4 7h9.400M18.6 7H20M4 17h1.400M10.6 17H20M18.6 7a2.6 2.6 0 1 1-5.2 0a2.6 2.6 0 0 1 5.2 0zM10.6 17a2.6 2.6 0 1 1-5.2 0a2.6 2.6 0 0 1 5.2 0z',
    share: 'M12 15V3.500M7.5 7.500L12 3l4.5 4.500M5 12v8.500h14V12',
    more: 'M5 12h.01M12 12h.01M19 12h.01',
    back: 'M14.5 5l-7 7 7 7',
    next: 'M9.5 5.500l6.5 6.5-6.5 6.5',
    down: 'M5.5 9.500l6.5 6.500 6.5-6.5',
    plus: 'M12 5.500v13M5.5 12h13',
    check: 'M5 12.500l4.5 4.500L19 7.5',
    close: 'M6.5 6.500l11 11M17.5 6.500l-11 11',
} as const;

export type IconName = keyof typeof PATHS;

type IconProps = {
    name: IconName;
    color: string;
    size?: number;
    weight?: number;
    filled?: boolean;
};

export function Icon({ name, color, size = 24, weight = 1.8, filled = false }: IconProps) {
    return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
            <Path
                d={PATHS[name]}
                stroke={color}
                strokeWidth={name === 'more' ? weight + 1.4 : weight}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill={filled ? color : 'none'}
            />
        </Svg>
    );
}

export default Icon;
