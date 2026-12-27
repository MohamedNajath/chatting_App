import { useWindowDimensions } from 'react-native';

export function useResponsive() {
  const { width, height } = useWindowDimensions();
  const isTablet = width >= 720;
  const isCompactPhone = width < 360;
  const isLandscape = width > height;

  // Cap bubble width cleanly on wide phones, foldables, and tablets
  const maxBubbleWidth = isTablet ? Math.min(width * 0.56, 460) : Math.min(width * 0.79, 340);
  const maxImageWidth = isTablet ? 300 : Math.min(width * 0.66, 260);
  const horizontalPadding = isCompactPhone ? 12 : isTablet ? 22 : 16;

  return {
    width,
    height,
    isTablet,
    isCompactPhone,
    isLandscape,
    maxBubbleWidth,
    maxImageWidth,
    horizontalPadding,
  };
}
