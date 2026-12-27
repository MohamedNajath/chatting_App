import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useTheme } from '../context/ThemeContext';

export function TypingDots({ color }: { color?: string }) {
  const { theme } = useTheme();
  const dotColor = color || theme.colors.primary;
  const a1 = useRef(new Animated.Value(0.35)).current;
  const a2 = useRef(new Animated.Value(0.35)).current;
  const a3 = useRef(new Animated.Value(0.35)).current;

  useEffect(() => {
    const createPulse = (val: Animated.Value, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(val, { toValue: 1, duration: 300, useNativeDriver: true }),
          Animated.timing(val, { toValue: 0.35, duration: 300, useNativeDriver: true }),
          Animated.delay(Math.max(0, 600 - delay)),
        ])
      );

    const anims = [createPulse(a1, 0), createPulse(a2, 160), createPulse(a3, 320)];
    anims.forEach((a) => a.start());
    return () => anims.forEach((a) => a.stop());
  }, [a1, a2, a3]);

  return (
    <View style={styles.row}>
      {[a1, a2, a3].map((anim, idx) => (
        <Animated.View
          key={idx}
          style={[
            styles.dot,
            {
              backgroundColor: dotColor,
              opacity: anim,
              transform: [
                {
                  translateY: anim.interpolate({
                    inputRange: [0.35, 1],
                    outputRange: [0, -3],
                  }),
                },
              ],
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 2,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
});
