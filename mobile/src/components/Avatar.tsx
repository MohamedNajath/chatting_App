import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { getInitials } from '../utils/format';
import { resolveMediaUrl } from '../config';

interface AvatarProps {
  name?: string | null;
  color?: string;
  imageUrl?: string | null;
  baseUrl?: string;
  size?: number;
  online?: boolean;
  isGroup?: boolean;
}

export function Avatar({
  name,
  color = '#2563EB',
  imageUrl,
  baseUrl = '',
  size = 46,
  online = false,
  isGroup = false,
}: AvatarProps) {
  const { theme } = useTheme();
  const fullUrl = imageUrl ? resolveMediaUrl(baseUrl, imageUrl) : '';
  const fontSize = Math.round(size * 0.37);
  const dotSize = Math.max(10, Math.round(size * 0.26));

  return (
    <View style={{ width: size, height: size }}>
      {fullUrl ? (
        <Image
          source={{ uri: fullUrl }}
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: theme.colors.surfaceMuted,
          }}
        />
      ) : (
        <View
          style={[
            styles.circle,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: color,
            },
          ]}
        >
          {isGroup ? (
            <Ionicons name="people" size={Math.round(size * 0.48)} color="#FFFFFF" />
          ) : (
            <Text style={[styles.initials, { fontSize }]}>{getInitials(name)}</Text>
          )}
        </View>
      )}

      {online && !isGroup && (
        <View
          style={[
            styles.dot,
            {
              width: dotSize,
              height: dotSize,
              borderRadius: dotSize / 2,
              backgroundColor: theme.colors.online,
              borderColor: theme.colors.surface,
              borderWidth: 2,
            },
          ]}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: {
    color: '#FFFFFF',
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  dot: {
    position: 'absolute',
    right: -1,
    bottom: -1,
  },
});
