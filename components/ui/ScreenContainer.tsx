import React from 'react';
import {
  Platform,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { useTheme } from '../../hooks/useTheme';

export interface ScreenContainerProps {
  children: React.ReactNode;
  scroll?: boolean;
  edges?: ('top' | 'bottom' | 'left' | 'right')[];
  refreshing?: boolean;
  onRefresh?: () => void;
  contentStyle?: ViewStyle;
  paddingBottom?: number;
}

export function ScreenContainer({
  children,
  scroll = true,
  edges = ['top', 'left', 'right'],
  refreshing = false,
  onRefresh,
  contentStyle,
  paddingBottom = 36,
}: ScreenContainerProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const includesTopEdge = edges.includes('top');
  const safeEdgesWithoutTop = edges.filter((e) => e !== 'top');

  // Guarantee top clearance below the Android/iOS status bar so system clock & icons are never clipped
  const topStatusBarInset = includesTopEdge
    ? Math.max(
        insets.top,
        Platform.OS === 'android' ? Math.max(StatusBar.currentHeight ?? 24, 24) : 0
      ) + 8
    : 10;

  return (
    <SafeAreaView
      edges={safeEdgesWithoutTop}
      style={[
        styles.safe,
        {
          backgroundColor: theme.colors.canvas,
          paddingTop: topStatusBarInset,
        },
      ]}
    >
      {scroll ? (
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingHorizontal: theme.layout.screenPaddingHorizontal,
              paddingBottom,
            },
            contentStyle,
          ]}
          refreshControl={
            onRefresh ? (
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={theme.colors.accent}
                colors={[theme.colors.accent]}
              />
            ) : undefined
          }
        >
          <View
            style={[
              styles.inner,
              { maxWidth: theme.layout.maxContentWidth },
            ]}
          >
            {children}
          </View>
        </ScrollView>
      ) : (
        <View
          style={[
            styles.staticBody,
            {
              paddingHorizontal: theme.layout.screenPaddingHorizontal,
              paddingBottom,
            },
            contentStyle,
          ]}
        >
          <View
            style={[
              styles.inner,
              styles.flexOne,
              { maxWidth: theme.layout.maxContentWidth },
            ]}
          >
            {children}
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingTop: 4,
  },
  staticBody: {
    flex: 1,
    paddingTop: 4,
  },
  inner: {
    width: '100%',
    alignSelf: 'center',
  },
  flexOne: {
    flex: 1,
  },
});
