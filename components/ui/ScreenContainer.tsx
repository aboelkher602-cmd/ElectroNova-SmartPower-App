import React from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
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
  paddingBottom = 40,
}: ScreenContainerProps) {
  const theme = useTheme();

  return (
    <SafeAreaView
      edges={edges}
      style={[styles.safe, { backgroundColor: theme.colors.canvas }]}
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
    paddingTop: 18,
  },
  staticBody: {
    flex: 1,
    paddingTop: 18,
  },
  inner: {
    width: '100%',
    alignSelf: 'center',
  },
  flexOne: {
    flex: 1,
  },
});
