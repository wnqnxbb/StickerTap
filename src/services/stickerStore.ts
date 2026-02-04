import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system';

export type StickerItem = {
  id: string;
  uri: string;
  createdAt: number;
  width: number;
  height: number;
};

const STICKERS_INDEX_KEY = 'stickers:index';

function isStickerItem(value: unknown): value is StickerItem {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === 'string' &&
    typeof v.uri === 'string' &&
    typeof v.createdAt === 'number' &&
    typeof v.width === 'number' &&
    typeof v.height === 'number'
  );
}

export async function loadStickerIndexAsync(): Promise<StickerItem[]> {
  const raw = await AsyncStorage.getItem(STICKERS_INDEX_KEY);
  if (!raw) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }

  if (!Array.isArray(parsed)) return [];

  const items = parsed.filter(isStickerItem);
  const existing: StickerItem[] = [];
  for (const item of items) {
    try {
      const info = await FileSystem.getInfoAsync(item.uri);
      if (info.exists) existing.push(item);
    } catch {
      // Ignore per-item IO errors.
    }
  }

  existing.sort((a, b) => b.createdAt - a.createdAt);

  if (existing.length !== items.length) {
    await AsyncStorage.setItem(STICKERS_INDEX_KEY, JSON.stringify(existing));
  }

  return existing;
}

export async function addStickerToIndexAsync(_item: StickerItem): Promise<void> {
  const item = _item;
  const raw = await AsyncStorage.getItem(STICKERS_INDEX_KEY);

  let parsed: unknown = [];
  if (raw) {
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = [];
    }
  }

  const items = Array.isArray(parsed) ? parsed.filter(isStickerItem) : [];
  const next: StickerItem[] = [item, ...items.filter((x) => x.id !== item.id)];
  next.sort((a, b) => b.createdAt - a.createdAt);
  await AsyncStorage.setItem(STICKERS_INDEX_KEY, JSON.stringify(next));
}
