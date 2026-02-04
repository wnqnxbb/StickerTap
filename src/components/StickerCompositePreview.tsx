import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import MaskedView from '@react-native-masked-view/masked-view';

type Props = {
  imageUri: string;
  maskUri?: string | null;
  blurRadius?: number;
  imageWidth?: number | null;
  imageHeight?: number | null;
  borderPx?: number | null;
  borderScale?: number;
  subjectScale?: number;
  maskBlurRadius?: number;
  style?: StyleProp<ViewStyle>;
};

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

export function StickerCompositePreview({
  imageUri,
  maskUri,
  blurRadius = 56,
  imageWidth,
  imageHeight,
  borderPx,
  borderScale = 1.02,
  subjectScale = 0.995,
  maskBlurRadius,
  style,
}: Props) {
  const blurOpacity = useRef(new Animated.Value(0)).current;
  const blurScale = useRef(new Animated.Value(1.04)).current;
  const borderOpacity = useRef(new Animated.Value(0)).current;

  const hasDims = Boolean(imageWidth && imageHeight && borderPx);
  const expandPx = hasDims ? Math.max(1, Math.round((borderPx ?? 0) * 1.0)) : 0;
  const insetPx = hasDims ? clamp(Math.round((borderPx ?? 0) * 0.55), 3, 30) : 0;

  const borderScaleX = hasDims
    ? clamp((Number(imageWidth) + expandPx * 2) / Number(imageWidth), 1, 1.18)
    : borderScale;
  const borderScaleY = hasDims
    ? clamp((Number(imageHeight) + expandPx * 2) / Number(imageHeight), 1, 1.18)
    : borderScale;
  const subjectScaleX = hasDims
    ? clamp((Number(imageWidth) - insetPx * 2) / Number(imageWidth), 0.86, 1)
    : subjectScale;
  const subjectScaleY = hasDims
    ? clamp((Number(imageHeight) - insetPx * 2) / Number(imageHeight), 0.86, 1)
    : subjectScale;

  const borderMaskBlur = useRef<number>(0);
  const subjectMaskBlur = useRef<number>(0);
  if (maskBlurRadius != null) {
    borderMaskBlur.current = maskBlurRadius;
    subjectMaskBlur.current = Math.max(0, maskBlurRadius - 1);
  } else if (hasDims) {
    borderMaskBlur.current = clamp((borderPx ?? 0) / 5, 4, 12);
    subjectMaskBlur.current = clamp((borderPx ?? 0) / 9, 3, 9);
  } else {
    borderMaskBlur.current = 4;
    subjectMaskBlur.current = 3;
  }

  useEffect(() => {
    if (!maskUri) {
      blurOpacity.setValue(0);
      blurScale.setValue(1.04);
      borderOpacity.setValue(0);
      return;
    }

    blurOpacity.setValue(0);
    blurScale.setValue(1.09);
    borderOpacity.setValue(0);

    Animated.parallel([
      Animated.timing(blurOpacity, {
        toValue: 1,
        duration: 720,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(blurScale, {
        toValue: 1,
        duration: 720,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.delay(120),
        Animated.timing(borderOpacity, {
          toValue: 1,
          duration: 260,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
    ]).start();
  }, [borderOpacity, blurOpacity, blurScale, maskUri]);

  return (
    <View style={[styles.container, style]}>
      <Animated.Image source={{ uri: imageUri }} style={StyleSheet.absoluteFill} resizeMode="cover" />

      <Animated.Image
        source={{ uri: imageUri }}
        style={[StyleSheet.absoluteFill, { opacity: blurOpacity, transform: [{ scale: blurScale }] }]}
        resizeMode="cover"
        blurRadius={blurRadius}
      />

      {maskUri ? (
        <>
          <MaskedView
            style={StyleSheet.absoluteFill}
            maskElement={
              <View style={StyleSheet.absoluteFill}>
                <Animated.Image
                  source={{ uri: maskUri }}
                  style={[
                    StyleSheet.absoluteFill,
                    {
                      transform: [
                        { scaleX: borderScaleX },
                        { scaleY: borderScaleY },
                      ],
                    },
                  ]}
                  resizeMode="cover"
                  blurRadius={borderMaskBlur.current}
                />
              </View>
            }
          >
            <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'white', opacity: borderOpacity }]} />
          </MaskedView>

          <MaskedView
            style={StyleSheet.absoluteFill}
            maskElement={
              <Animated.Image
                source={{ uri: maskUri }}
                style={[
                  StyleSheet.absoluteFill,
                  {
                    transform: [
                      { scaleX: subjectScaleX },
                      { scaleY: subjectScaleY },
                    ],
                  },
                ]}
                resizeMode="cover"
                blurRadius={subjectMaskBlur.current}
              />
            }
          >
            <Animated.Image source={{ uri: imageUri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
          </MaskedView>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
});
