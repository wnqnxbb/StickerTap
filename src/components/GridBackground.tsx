import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Pattern, Rect } from 'react-native-svg';

type Props = {
  children?: React.ReactNode;
  spacing?: number;
  dotRadius?: number;
};

export function GridBackground({ children, spacing = 24, dotRadius = 1.25 }: Props) {
  return (
    <View style={styles.container}>
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
        <Defs>
          <Pattern id="dots" width={spacing} height={spacing} patternUnits="userSpaceOnUse">
            <Circle
              cx={spacing / 2}
              cy={spacing / 2}
              r={dotRadius}
              fill="#CED3D8"
              opacity={0.3}
            />
          </Pattern>
        </Defs>
        <Rect x={0} y={0} width="100%" height="100%" fill="#F6F6F4" />
        <Rect x={0} y={0} width="100%" height="100%" fill="url(#dots)" />
      </Svg>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F6F6F4',
  },
});
