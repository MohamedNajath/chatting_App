import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { EMOJI_CATEGORIES } from '../theme';
import { useTheme } from '../context/ThemeContext';

interface EmojiPickerPanelProps {
  onSelect: (emoji: string) => void;
  onBackspace: () => void;
  onClose: () => void;
}

export function EmojiPickerPanel({ onSelect, onBackspace, onClose }: EmojiPickerPanelProps) {
  const { theme } = useTheme();
  const [activeId, setActiveId] = useState(EMOJI_CATEGORIES[0].id);
  const category = EMOJI_CATEGORIES.find((c) => c.id === activeId) || EMOJI_CATEGORIES[0];

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: theme.colors.surface,
          borderTopColor: theme.colors.border,
        },
      ]}
    >
      <View style={[styles.tabRow, { borderBottomColor: theme.colors.border }]}>
        <View style={styles.tabs}>
          {EMOJI_CATEGORIES.map((cat) => {
            const active = cat.id === activeId;
            return (
              <Pressable
                key={cat.id}
                onPress={() => setActiveId(cat.id)}
                style={[
                  styles.tab,
                  active && { backgroundColor: theme.colors.primarySoft },
                ]}
              >
                <Text style={styles.tabEmoji}>{cat.label}</Text>
              </Pressable>
            );
          })}
        </View>
        <View style={styles.actions}>
          <Pressable onPress={onBackspace} hitSlop={8} style={styles.iconBtn}>
            <Ionicons name="backspace-outline" size={20} color={theme.colors.textSecondary} />
          </Pressable>
          <Pressable onPress={onClose} hitSlop={8} style={styles.iconBtn}>
            <Ionicons name="chevron-down" size={20} color={theme.colors.textSecondary} />
          </Pressable>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.grid} showsVerticalScrollIndicator={false}>
        {category.emojis.map((emoji, idx) => (
          <Pressable
            key={`${emoji}-${idx}`}
            onPress={() => onSelect(emoji)}
            style={({ pressed }) => [
              styles.emojiCell,
              pressed && { backgroundColor: theme.colors.surfaceMuted },
            ]}
          >
            <Text style={styles.emoji}>{emoji}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    height: 235,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  tabRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tabs: {
    flexDirection: 'row',
    gap: 6,
  },
  tab: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  tabEmoji: {
    fontSize: 18,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  iconBtn: {
    padding: 6,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  emojiCell: {
    width: '12.5%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
  emoji: {
    fontSize: 25,
  },
});
