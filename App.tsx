import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, StatusBar, StyleSheet, View } from 'react-native';

import { CameraModal } from './src/screens/CameraModal';
import { Home } from './src/screens/Home';
import type { StickerItem } from './src/services/stickerStore';
import { addStickerToIndexAsync, loadStickerIndexAsync } from './src/services/stickerStore';

export default function App() {
  const [stickers, setStickers] = useState<StickerItem[]>([]);
  const [isCameraOpen, setIsCameraOpen] = useState(false);

  useEffect(() => {
    let isMounted = true;
    loadStickerIndexAsync()
      .then((items) => {
        if (isMounted) setStickers(items);
      })
      .catch(() => {
        // Ignore index read errors for now.
      });
    return () => {
      isMounted = false;
    };
  }, []);

  const openCamera = useCallback(() => {
    if (Platform.OS !== 'ios') return;
    setIsCameraOpen(true);
  }, []);

  const closeCamera = useCallback(() => {
    setIsCameraOpen(false);
  }, []);

  const onStickerSaved = useCallback((item: StickerItem) => {
    setStickers((prev) => [item, ...prev]);
    addStickerToIndexAsync(item).catch(() => {});
  }, []);

  const statusBarStyle = useMemo(() => {
    return Platform.OS === 'ios' ? 'dark-content' : 'default';
  }, []);

  return (
    <View style={styles.root}>
      <StatusBar barStyle={isCameraOpen ? 'light-content' : statusBarStyle} />
      <Home stickers={stickers} onOpenCamera={openCamera} />
      <CameraModal visible={isCameraOpen} onClose={closeCamera} onStickerSaved={onStickerSaved} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
});
