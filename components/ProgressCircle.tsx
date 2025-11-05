import React from 'react';
import { View, StyleSheet } from 'react-native';
import { colors } from '@/constants/theme';
import Svg, { Circle, Path } from 'react-native-svg';

interface ProgressCircleProps {
  progress: number; // 0 to 1
  size: number;
  strokeWidth: number;
  children?: React.ReactNode;
  color?: string;
  backgroundColor?: string;
}

export const ProgressCircle: React.FC<ProgressCircleProps> = ({
  progress,
  size,
  strokeWidth,
  children,
  color = colors.primary,
  backgroundColor = colors.inactive,
}) => {
  const radius = Math.max((size - strokeWidth) / 2, 1);
  const cx = size / 2;
  const cy = size / 2;

  const TWO_PI = Math.PI * 2;
  const clamped = Math.min(Math.max(progress, 0), 1);
  const remainingRatio = 1 - clamped; // 残量の割合（0..1）
  const remainingAngle = remainingRatio * TWO_PI; // 残量角度（時計回り）

  const startAngle = -Math.PI / 2; // 12時開始
  const endAngle = startAngle - remainingAngle;

  const startX = cx + radius * Math.cos(startAngle);
  const startY = cy + radius * Math.sin(startAngle);
  const endX = cx + radius * Math.cos(endAngle);
  const endY = cy + radius * Math.sin(endAngle);

  const largeArcFlag = remainingAngle > Math.PI ? 1 : 0;
  const sweepFlag = 0; // 反時計回り

  const hasNoColor = remainingRatio <= 0.000001; // 完全に消える
  const isFullColor = remainingRatio >= 0.999999; // 完全に着色

  const arcPath = `M ${startX} ${startY} A ${radius} ${radius} 0 ${largeArcFlag} ${sweepFlag} ${endX} ${endY}`;

  return (
    <View style={[styles.container, { width: size, height: size }]}> 
      <Svg width={size} height={size}>
        {/* 背景リング（常にフル） */}
        <Circle
          cx={cx}
          cy={cy}
          r={radius}
          stroke={backgroundColor}
          strokeWidth={strokeWidth}
          fill="transparent"
        />

        {/* 残量表示 */}
        {isFullColor && (
          // 全面着色（進行0%）
          <Circle
            cx={cx}
            cy={cy}
            r={radius}
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            fill="transparent"
          />
        )}
        {!isFullColor && !hasNoColor && (
          // 部分アーク（12時から時計回りに残量を描画）
          <Path
            d={arcPath}
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            fill="none"
          />
        )}
      </Svg>
      <View style={styles.content}>{children}</View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  content: {
    position: 'absolute',
    justifyContent: 'center',
    alignItems: 'center',
  },
});