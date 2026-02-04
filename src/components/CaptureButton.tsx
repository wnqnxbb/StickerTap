import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from 'react-native-svg';

type Props = {
  onPress: () => void;
  disabled?: boolean;
};

const RING_SIZE = 88;
const APERTURE_SIZE = 74;
const CENTER_HOLE_SIZE = 30;
const GLOW_SIZE = 220;

const SEGMENT_COUNT = 6;
const SEGMENT_GAP_DEG = 6;
const SEGMENT_COLORS = ['#FDE047', '#A3E635', '#34D399', '#60A5FA', '#A78BFA', '#F472B6'];

type Point = { x: number; y: number };

function polarToCartesian(cx: number, cy: number, radius: number, angleDeg: number): Point {
  const angleRad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(angleRad),
    y: cy + radius * Math.sin(angleRad),
  };
}

function donutSegmentPath(
  cx: number,
  cy: number,
  outerRadius: number,
  innerRadius: number,
  startAngle: number,
  endAngle: number
) {
  const startOuter = polarToCartesian(cx, cy, outerRadius, startAngle);
  const endOuter = polarToCartesian(cx, cy, outerRadius, endAngle);
  const startInner = polarToCartesian(cx, cy, innerRadius, endAngle);
  const endInner = polarToCartesian(cx, cy, innerRadius, startAngle);

  const largeArcFlag = endAngle - startAngle <= 180 ? 0 : 1;

  return [
    `M ${startOuter.x.toFixed(3)} ${startOuter.y.toFixed(3)}`,
    `A ${outerRadius.toFixed(3)} ${outerRadius.toFixed(3)} 0 ${largeArcFlag} 1 ${endOuter.x.toFixed(3)} ${endOuter.y.toFixed(3)}`,
    `L ${startInner.x.toFixed(3)} ${startInner.y.toFixed(3)}`,
    `A ${innerRadius.toFixed(3)} ${innerRadius.toFixed(3)} 0 ${largeArcFlag} 0 ${endInner.x.toFixed(3)} ${endInner.y.toFixed(3)}`,
    'Z',
  ].join(' ');
}

export function CaptureButton({ onPress, disabled }: Props) {
  const rotate = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const anim = Animated.loop(
      Animated.timing(rotate, {
        toValue: 1,
        duration: 1600,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    anim.start();
    return () => {
      anim.stop();
    };
  }, [rotate]);

  const rotateStyle = useMemo(() => {
    return {
      transform: [
        {
          rotate: rotate.interpolate({
            inputRange: [0, 1],
            outputRange: ['0deg', '360deg'],
          }),
        },
      ],
    } as const;
  }, [rotate]);

  const segments = useMemo(() => {
    const size = APERTURE_SIZE;
    const cx = size / 2;
    const cy = size / 2;
    const outerRadius = size / 2 - 1;
    const innerRadius = size * 0.26;
    const step = 360 / SEGMENT_COUNT;

    return Array.from({ length: SEGMENT_COUNT }).map((_, i) => {
      const start = i * step + SEGMENT_GAP_DEG / 2;
      const end = (i + 1) * step - SEGMENT_GAP_DEG / 2;
      return {
        color: SEGMENT_COLORS[i % SEGMENT_COLORS.length],
        d: donutSegmentPath(cx, cy, outerRadius, innerRadius, start, end),
      };
    });
  }, []);

  return (
    <View style={styles.container} pointerEvents="box-none">
      <View style={styles.glow} pointerEvents="none">
        <Svg width={GLOW_SIZE} height={GLOW_SIZE} viewBox={`0 0 ${GLOW_SIZE} ${GLOW_SIZE}`}>
          <Defs>
            <RadialGradient id="btnGlow" cx="50%" cy="50%" rx="52%" ry="52%">
              <Stop offset="0%" stopColor="#000000" stopOpacity={0.18} />
              <Stop offset="55%" stopColor="#000000" stopOpacity={0.08} />
              <Stop offset="100%" stopColor="#000000" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={GLOW_SIZE / 2} cy={GLOW_SIZE / 2} r={GLOW_SIZE / 2} fill="url(#btnGlow)" />
        </Svg>
      </View>

      <Pressable
        onPress={onPress}
        disabled={disabled}
        hitSlop={12}
        style={({ pressed }) => [
          styles.button,
          disabled && styles.buttonDisabled,
          pressed && !disabled && styles.buttonPressed,
        ]}
        accessibilityRole="button"
      >
        <Animated.View style={[styles.aperture, rotateStyle]} pointerEvents="none">
          <Svg width={APERTURE_SIZE} height={APERTURE_SIZE} viewBox={`0 0 ${APERTURE_SIZE} ${APERTURE_SIZE}`}>
            <Defs>
              <RadialGradient id="shine" cx="35%" cy="30%" rx="70%" ry="70%">
                <Stop offset="0%" stopColor="#FFFFFF" stopOpacity={0.9} />
                <Stop offset="55%" stopColor="#FFFFFF" stopOpacity={0.15} />
                <Stop offset="100%" stopColor="#FFFFFF" stopOpacity={0} />
              </RadialGradient>
            </Defs>

            {segments.map((seg, idx) => (
              <Path key={idx} d={seg.d} fill={seg.color} />
            ))}

            <Circle
              cx={APERTURE_SIZE / 2}
              cy={APERTURE_SIZE / 2}
              r={APERTURE_SIZE / 2 - 1}
              stroke="rgba(255,255,255,0.75)"
              strokeWidth={2}
              fill="none"
            />
            <Circle
              cx={APERTURE_SIZE / 2}
              cy={APERTURE_SIZE / 2}
              r={APERTURE_SIZE / 2 - 2}
              fill="url(#shine)"
              opacity={0.9}
            />
          </Svg>
        </Animated.View>

        <View style={styles.centerHole} pointerEvents="none" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: RING_SIZE,
    height: RING_SIZE,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'visible',
  },
  button: {
    width: RING_SIZE,
    height: RING_SIZE,
    borderRadius: RING_SIZE / 2,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(17,24,39,0.06)',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.10,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
  buttonPressed: {
    transform: [{ scale: 0.98 }],
    opacity: 0.92,
  },
  buttonDisabled: {
    opacity: 0.4,
  },
  aperture: {
    width: APERTURE_SIZE,
    height: APERTURE_SIZE,
    justifyContent: 'center',
    alignItems: 'center',
  },
  centerHole: {
    position: 'absolute',
    width: CENTER_HOLE_SIZE,
    height: CENTER_HOLE_SIZE,
    borderRadius: CENTER_HOLE_SIZE / 2,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(17,24,39,0.06)',
  },
  glow: {
    position: 'absolute',
    width: GLOW_SIZE,
    height: GLOW_SIZE,
    left: (RING_SIZE - GLOW_SIZE) / 2,
    top: (RING_SIZE - GLOW_SIZE) / 2 + 18,
    opacity: 0.38,
  },
});
