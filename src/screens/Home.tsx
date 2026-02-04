import React, { useCallback, useMemo } from 'react';
import {
  Alert,
  FlatList,
  Image,
  Platform,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { CaptureButton } from '../components/CaptureButton';
import { GridBackground } from '../components/GridBackground';
import type { StickerItem } from '../services/stickerStore';

type Props = {
  stickers: StickerItem[];
  onOpenCamera: () => void;
};

type ListRow =
  | {
      type: 'header';
      id: string;
      title: string;
      subtitle: string;
    }
  | {
      type: 'row';
      id: string;
      left: StickerItem;
      right?: StickerItem;
    };

function pad2(value: number) {
  return String(value).padStart(2, '0');
}

function startOfLocalDayMs(ms: number) {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function formatSectionTitle(date: Date) {
  const now = new Date();
  const isSameYear = date.getFullYear() === now.getFullYear();

  const month = date.getMonth() + 1;
  const day = date.getDate();

  if (isSameYear) {
    return `${month}月${pad2(day)}`;
  }
  return `${month}月 ${day}, ${date.getFullYear()}`;
}

function stableHash(input: string) {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    // eslint-disable-next-line no-bitwise
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

export function Home({ stickers, onOpenCamera }: Props) {
  const { width } = useWindowDimensions();

  const handleOpenCamera = useCallback(() => {
    if (Platform.OS !== 'ios') {
      Alert.alert('仅支持 iOS', '该功能需要 iOS 17+ 的 Vision 能力。');
      return;
    }
    onOpenCamera();
  }, [onOpenCamera]);

  const itemWidth = useMemo(() => {
    const max = 196;
    const computed = Math.floor((width - 86) / 2);
    return Math.max(130, Math.min(max, computed));
  }, [width]);

  const rows = useMemo<ListRow[]>(() => {
    if (!stickers.length) return [];

    const grouped = new Map<number, StickerItem[]>();
    for (const item of stickers) {
      const key = startOfLocalDayMs(item.createdAt);
      const list = grouped.get(key);
      if (list) list.push(item);
      else grouped.set(key, [item]);
    }

    const sectionKeys = Array.from(grouped.keys()).sort((a, b) => b - a);

    const out: ListRow[] = [];
    for (const key of sectionKeys) {
      const sectionItems = (grouped.get(key) ?? []).slice().sort((a, b) => b.createdAt - a.createdAt);
      const date = new Date(key);

      out.push({
        type: 'header',
        id: `h:${key}`,
        title: formatSectionTitle(date),
        subtitle: `${sectionItems.length}个贴纸`,
      });

      for (let i = 0; i < sectionItems.length; i += 2) {
        out.push({
          type: 'row',
          id: `r:${key}:${i}`,
          left: sectionItems[i],
          right: sectionItems[i + 1],
        });
      }
    }

    return out;
  }, [stickers]);

  const emptyHeader = useMemo(() => {
    const key = startOfLocalDayMs(Date.now());
    const date = new Date(key);
    return {
      title: formatSectionTitle(date),
      subtitle: '0个贴纸',
    };
  }, []);

  return (
    <GridBackground>
      <FlatList
        data={rows}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => {
          if (item.type === 'header') {
            return (
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>{item.title}</Text>
                <Text style={styles.sectionSubtitle}>{item.subtitle}</Text>
              </View>
            );
          }

          const hasRight = Boolean(item.right);
          const rowJustify = hasRight ? 'space-between' : 'center';

          const renderSticker = (sticker: StickerItem, side: 'left' | 'right') => {
            const h = stableHash(sticker.id);
            const rot = (h % 11) - 5; // -5..5 deg
            const lift = ((h >> 3) % 13) - 6; // -6..6 px
            const sway = ((h >> 7) % 11) - 5; // -5..5 px
            const sideLift = side === 'left' ? -12 : 12;
            const sideSway = side === 'left' ? -8 : 8;

            const ratio = sticker.height / Math.max(1, sticker.width);
            const minH = Math.round(itemWidth * 0.82);
            const maxH = Math.round(itemWidth * 1.75);
            const height = Math.max(minH, Math.min(maxH, Math.round(itemWidth * ratio)));

            return (
              <View style={[styles.stickerWrap, { width: itemWidth, height }]}>
                <View
                  style={[
                    styles.stickerShadow,
                    {
                      transform: [
                        { translateX: sway + sideSway },
                        { translateY: lift + sideLift },
                        { rotateZ: `${rot}deg` },
                      ],
                    },
                  ]}
                >
                  <Image source={{ uri: sticker.uri }} style={styles.stickerImage} resizeMode="contain" />
                </View>
              </View>
            );
          };

          return (
            <View style={[styles.row, { justifyContent: rowJustify }]}>
              {renderSticker(item.left, 'left')}
              {item.right ? renderSticker(item.right, 'right') : null}
            </View>
          );
        }}
        contentContainerStyle={styles.listContent}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <View style={styles.eyes}>
              <View style={styles.eye}>
                <View style={styles.pupil} />
              </View>
              <View style={styles.eye}>
                <View style={styles.pupil} />
              </View>
            </View>
            <Text style={styles.emptyTitle}>还没有拍摄任何贴纸呢～</Text>
            <Text style={styles.emptySubtitle}>快看看身边有什么好玩的东西？</Text>
          </View>
        }
        ListHeaderComponent={
          rows.length === 0 ? (
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>{emptyHeader.title}</Text>
              <Text style={styles.sectionSubtitle}>{emptyHeader.subtitle}</Text>
            </View>
          ) : null
        }
      />

      <View pointerEvents="none" style={styles.bottomFade}>
        <Svg width="100%" height="100%" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor="#F6F6F4" stopOpacity={0} />
              <Stop offset="35%" stopColor="#F6F6F4" stopOpacity={0.6} />
              <Stop offset="100%" stopColor="#F6F6F4" stopOpacity={1} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#fade)" />
        </Svg>
      </View>

      <View pointerEvents="box-none" style={styles.bottomBar}>
        <View style={styles.captureWrapper}>
          <CaptureButton onPress={handleOpenCamera} />
        </View>
      </View>
    </GridBackground>
  );
}

const styles = StyleSheet.create({
  listContent: {
    paddingTop: 18,
    paddingHorizontal: 18,
    paddingBottom: 220,
    flexGrow: 1,
  },
  separator: {
    height: 10,
  },
  sectionHeader: {
    marginTop: 18,
    paddingTop: 6,
    paddingBottom: 10,
  },
  sectionTitle: {
    fontSize: 46,
    fontWeight: '700',
    fontFamily: Platform.select({ ios: 'Georgia', default: undefined }),
    color: '#121212',
    letterSpacing: -0.9,
  },
  sectionSubtitle: {
    marginTop: 6,
    fontSize: 16,
    fontWeight: '600',
    color: 'rgba(18,18,18,0.55)',
  },
  row: {
    flexDirection: 'row',
    paddingVertical: 22,
    alignItems: 'flex-start',
  },
  stickerWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  stickerShadow: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 10 },
    elevation: 6,
  },
  stickerImage: {
    width: '100%',
    height: '100%',
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingHorizontal: 24,
    paddingBottom: 86,
  },
  eyes: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 18,
  },
  eye: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderWidth: 1,
    borderColor: 'rgba(17,24,39,0.06)',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  pupil: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#26323B',
  },
  emptyTitle: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 0.2,
    color: '#2B3A45',
    textAlign: 'center',
  },
  emptySubtitle: {
    marginTop: 10,
    fontSize: 18,
    fontWeight: '700',
    color: 'rgba(43,58,69,0.86)',
    textAlign: 'center',
  },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 28,
    alignItems: 'center',
  },
  captureWrapper: {
    alignItems: 'center',
  },
  bottomFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 260,
  },
});
