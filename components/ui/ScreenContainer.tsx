import React, { useEffect, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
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
  scrollViewRef?: React.RefObject<React.ComponentRef<typeof ScrollView> | null>;
  onScrollOffsetChange?: (offsetY: number) => void;
  keyboardVerticalOffset?: number;
}

export function ScreenContainer({
  children,
  scroll = true,
  edges = ['top', 'left', 'right'],
  refreshing = false,
  onRefresh,
  contentStyle,
  paddingBottom = 36,
  scrollViewRef,
  onScrollOffsetChange,
  keyboardVerticalOffset,
}: ScreenContainerProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);

  useEffect(() => {
    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, () => {
      setIsKeyboardVisible(true);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setIsKeyboardVisible(false);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const includesTopEdge = edges.includes('top');
  const safeEdgesWithoutTop = edges.filter((e) => e !== 'top');

  // Guarantee top clearance below the Android/iOS status bar so system clock & icons are never clipped
  const topStatusBarInset = includesTopEdge
    ? Math.max(
        insets.top,
        Platform.OS === 'android' ? Math.max(StatusBar.currentHeight ?? 24, 24) : 0
      ) + 8
    : 10;

  const effectiveBottomPadding = isKeyboardVisible
    ? Math.max(paddingBottom, 160)
    : paddingBottom;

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
      <KeyboardAvoidingView
        style={styles.flexOne}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        enabled={Platform.OS === 'ios' || isKeyboardVisible}
        keyboardVerticalOffset={
          keyboardVerticalOffset ?? (Platform.OS === 'ios' ? 0 : 24)
        }
      >
        {scroll ? (
          <ScrollView
            ref={scrollViewRef}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
            scrollEventThrottle={16}
            onScroll={
              onScrollOffsetChange
                ? (ev) => onScrollOffsetChange(ev.nativeEvent.contentOffset.y)
                : undefined
            }
            contentContainerStyle={[
              styles.scrollContent,
              {
                paddingHorizontal: theme.layout.screenPaddingHorizontal,
                paddingBottom: effectiveBottomPadding,
              },
              contentStyle,
            ]}
            refreshControl={
              onRefresh ? (
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={onRefresh}
                  progressBackgroundColor={
                    theme.isDark ? '#161D29' : theme.colors.surface
                  }
                  colors={theme.isDark ? ['#F59E0B'] : [theme.colors.accent]}
                  tintColor={theme.isDark ? '#F59E0B' : theme.colors.accent}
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
      </KeyboardAvoidingView>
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
