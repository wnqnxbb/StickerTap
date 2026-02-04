import { Platform } from 'react-native';
import { requireNativeModule } from 'expo-modules-core';

export type SubjectBBoxPx = { x: number; y: number; width: number; height: number };

export type SubjectMaskResult = {
  maskUri: string;
  imageWidth: number;
  imageHeight: number;
  subjectBBoxPx: SubjectBBoxPx;
};

export type RenderStickerParams = {
  imageUri: string;
  maskUri: string;
  subjectBBoxPx: SubjectBBoxPx;
  borderPx: number;
  paddingPx: number;
  maxOutputDimension: number;
};

export type RenderStickerResult = {
  stickerUri: string;
  width: number;
  height: number;
};

type StickerVisionModule = {
  generateSubjectMaskAsync(imageUri: string): Promise<SubjectMaskResult>;
  renderStickerAsync(params: RenderStickerParams): Promise<RenderStickerResult>;
};

function getModule(): StickerVisionModule {
  if (Platform.OS !== 'ios') {
    throw new Error('StickerVision is only available on iOS.');
  }
  try {
    return requireNativeModule<StickerVisionModule>('StickerVision');
  } catch {
    throw new Error('未找到 StickerVision 原生模块，请使用 Dev Client（非 Expo Go）运行。');
  }
}

export async function generateSubjectMaskAsync(imageUri: string): Promise<SubjectMaskResult> {
  return await getModule().generateSubjectMaskAsync(imageUri);
}

export async function renderStickerAsync(params: RenderStickerParams): Promise<RenderStickerResult> {
  return await getModule().renderStickerAsync(params);
}
