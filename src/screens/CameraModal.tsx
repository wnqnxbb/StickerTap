import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Platform, Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';

import { CaptureButton } from '../components/CaptureButton';
import { StickerCompositePreview } from '../components/StickerCompositePreview';
import type { StickerItem } from '../services/stickerStore';
import { generateSubjectMaskAsync, renderStickerAsync, type SubjectBBoxPx } from '../native/StickerVision';

type Props = {
  visible: boolean;
  onClose: () => void;
  onStickerSaved: (item: StickerItem) => void;
};

type MaskState = {
  maskUri: string;
  imageWidth: number;
  imageHeight: number;
  subjectBBoxPx: SubjectBBoxPx;
};

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function CameraModal({ visible, onClose, onStickerSaved }: Props) {
  const cameraRef = useRef<React.ElementRef<typeof CameraView> | null>(null);
  const taskIdRef = useRef(0);
  const [permission, requestPermission] = useCameraPermissions();

  const [capturedUri, setCapturedUri] = useState<string | null>(null);
  const [maskState, setMaskState] = useState<MaskState | null>(null);
  const [isTakingPhoto, setIsTakingPhoto] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!visible) {
      taskIdRef.current += 1;
      setCapturedUri(null);
      setMaskState(null);
      setIsTakingPhoto(false);
      setIsProcessing(false);
      setIsSaving(false);
    }
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    if (Platform.OS !== 'ios') return;
    if (permission?.granted) return;
    requestPermission().catch(() => {});
  }, [permission?.granted, requestPermission, visible]);

  const canSave = Boolean(maskState?.maskUri) && !isSaving && !isProcessing;

  const computeBorderAndPadding = useCallback((bbox: SubjectBBoxPx) => {
    const shortEdge = Math.max(1, Math.min(bbox.width, bbox.height));
    const borderPx = clamp(Math.round(shortEdge * 0.06), 12, 72);
    const paddingPx = clamp(Math.round(shortEdge * 0.08), 24, 96);
    return { borderPx, paddingPx };
  }, []);

  const onPressCapture = useCallback(async () => {
    if (isTakingPhoto || isProcessing || isSaving) return;

    if (capturedUri) {
      taskIdRef.current += 1;
      setCapturedUri(null);
      setMaskState(null);
      return;
    }

    const taskId = taskIdRef.current + 1;
    taskIdRef.current = taskId;

    try {
      setIsTakingPhoto(true);
      const photo = await cameraRef.current?.takePictureAsync({
        quality: 1,
        exif: true,
      });
      if (!photo?.uri) throw new Error('拍照失败，请重试');
      if (taskId !== taskIdRef.current) return;

      setCapturedUri(photo.uri);
      setMaskState(null);
      setIsProcessing(true);

      await delay(300);
      if (taskId !== taskIdRef.current) return;
      const result = await generateSubjectMaskAsync(photo.uri);
      if (taskId !== taskIdRef.current) return;
      setMaskState(result);
    } catch (e) {
      if (taskId !== taskIdRef.current) return;
      const message = e instanceof Error ? e.message : '拍照或识别失败';
      Alert.alert('出错了', message);
      setCapturedUri(null);
      setMaskState(null);
    } finally {
      if (taskId === taskIdRef.current) {
        setIsTakingPhoto(false);
        setIsProcessing(false);
      }
    }
  }, [capturedUri, isProcessing, isSaving, isTakingPhoto]);

  const onPressSave = useCallback(async () => {
    if (!maskState || !capturedUri) return;
    if (!canSave) return;

    try {
      setIsSaving(true);

      const { borderPx, paddingPx } = computeBorderAndPadding(maskState.subjectBBoxPx);
      const rendered = await renderStickerAsync({
        imageUri: capturedUri,
        maskUri: maskState.maskUri,
        subjectBBoxPx: maskState.subjectBBoxPx,
        borderPx,
        paddingPx,
        maxOutputDimension: 1024,
      });

      const id = rendered.stickerUri.split('/').pop()?.replace('.png', '') ?? String(Date.now());
      const item: StickerItem = {
        id,
        uri: rendered.stickerUri,
        width: rendered.width,
        height: rendered.height,
        createdAt: Date.now(),
      };

      onStickerSaved(item);
      onClose();
    } catch (e) {
      const message = e instanceof Error ? e.message : '保存失败';
      Alert.alert('保存失败', message);
    } finally {
      setIsSaving(false);
    }
  }, [canSave, capturedUri, computeBorderAndPadding, maskState, onClose, onStickerSaved]);

  const cameraContent = useMemo(() => {
    if (Platform.OS !== 'ios') {
      return (
        <View style={styles.center}>
          <Text style={styles.centerTitle}>仅支持 iOS 17+</Text>
        </View>
      );
    }

    if (!permission) {
      return (
        <View style={styles.center}>
          <ActivityIndicator />
        </View>
      );
    }

    if (!permission.granted) {
      return (
        <View style={styles.center}>
          <Text style={styles.centerTitle}>需要相机权限</Text>
          <Pressable
            onPress={() => requestPermission().catch(() => {})}
            style={({ pressed }) => [styles.permissionButton, pressed && styles.permissionButtonPressed]}
          >
            <Text style={styles.permissionButtonText}>允许相机</Text>
          </Pressable>
        </View>
      );
    }

    if (capturedUri) {
      const bbox = maskState?.subjectBBoxPx;
      const shortEdge = bbox ? Math.max(1, Math.min(bbox.width, bbox.height)) : null;
      const borderPx = shortEdge ? clamp(Math.round(shortEdge * 0.06), 12, 72) : null;

      return (
        <StickerCompositePreview
          imageUri={capturedUri}
          maskUri={maskState?.maskUri ?? null}
          imageWidth={maskState?.imageWidth ?? null}
          imageHeight={maskState?.imageHeight ?? null}
          borderPx={borderPx}
        />
      );
    }

    return (
      <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="back" />
    );
  }, [capturedUri, maskState?.maskUri, permission, requestPermission]);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <View style={styles.container}>
        {cameraContent}

        <View style={styles.topBar}>
          <SafeAreaView style={styles.topSafe} pointerEvents="box-none">
            <Pressable
              onPress={onClose}
              style={({ pressed }) => [styles.closeButton, pressed && styles.closeButtonPressed]}
            >
              <Text style={styles.closeText}>×</Text>
            </Pressable>
          </SafeAreaView>
        </View>

        <View pointerEvents="box-none" style={styles.bottomBar}>
          <View style={styles.bottomControls}>
            {capturedUri ? (
              <Pressable
                onPress={onPressSave}
                disabled={!canSave}
                style={({ pressed }) => [
                  styles.saveButton,
                  !canSave && styles.saveButtonDisabled,
                  pressed && canSave && styles.saveButtonPressed,
                ]}
              >
                <Text style={[styles.saveButtonText, !canSave && styles.saveButtonTextDisabled]}>保存贴纸</Text>
              </Pressable>
            ) : null}
            <CaptureButton onPress={onPressCapture} disabled={Boolean(!permission?.granted)} />
          </View>

          {(isProcessing || isSaving) && (
            <View style={styles.processingPill}>
              <ActivityIndicator color="#111827" />
              <Text style={styles.processingText}>{isSaving ? '生成中…' : '识别主体…'}</Text>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  topBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    flexDirection: 'row',
    justifyContent: 'flex-start',
  },
  topSafe: {
    paddingTop: 8,
    paddingHorizontal: 14,
  },
  closeButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.35)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeButtonPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.98 }],
  },
  closeText: {
    color: '#fff',
    fontSize: 28,
    lineHeight: 28,
    marginTop: -2,
  },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 24,
    alignItems: 'center',
  },
  bottomControls: {
    flexDirection: 'column',
    alignItems: 'center',
    gap: 12,
  },
  saveButton: {
    height: 44,
    paddingHorizontal: 22,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.92)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  saveButtonPressed: {
    transform: [{ scale: 0.99 }],
  },
  saveButtonDisabled: {
    backgroundColor: 'rgba(255,255,255,0.42)',
  },
  saveButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#111827',
  },
  saveButtonTextDisabled: {
    color: 'rgba(17,24,39,0.6)',
  },
  processingPill: {
    marginTop: 12,
    height: 34,
    borderRadius: 17,
    paddingHorizontal: 12,
    backgroundColor: 'rgba(255,255,255,0.85)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  processingText: {
    fontSize: 13,
    color: '#111827',
    fontWeight: '600',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
    backgroundColor: '#000',
  },
  centerTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 12,
  },
  permissionButton: {
    height: 44,
    paddingHorizontal: 16,
    borderRadius: 22,
    backgroundColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
  },
  permissionButtonPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.99 }],
  },
  permissionButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111827',
  },
});
