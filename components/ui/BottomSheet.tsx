import { X } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import {
  Dimensions,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import { Typography } from './Typography';

export interface BottomSheetProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  scrollViewRef?: React.RefObject<React.ComponentRef<typeof ScrollView> | null>;
  onScrollOffsetChange?: (offsetY: number) => void;
  children: React.ReactNode;
}

export function BottomSheet({
  visible,
  onClose,
  title,
  subtitle,
  scrollViewRef,
  onScrollOffsetChange,
  children,
}: BottomSheetProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { t, rowDirection } = useTranslation();

  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    if (!visible) {
      return;
    }

    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (evt) => {
      const nextHeight = Math.max(0, evt?.endCoordinates?.height ?? 0);
      setKeyboardHeight(nextHeight);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
      setKeyboardHeight(0);
    };
  }, [visible]);

  const effectiveKeyboardHeight = visible ? keyboardHeight : 0;
  const isKeyboardOpen = effectiveKeyboardHeight > 0;
  // Inside <Modal statusBarTranslucent> on Android, Dialog windows do not auto-resize
  // with MainActivity's adjustResize; applying bottom clearance lifts the sheet cleanly
  // above the software keyboard on both Android and iOS without double-offsetting.
  const androidModalKeyboardLift =
    Platform.OS === 'android' && isKeyboardOpen
      ? Math.min(
          effectiveKeyboardHeight,
          Dimensions.get('window').height * 0.55
        )
      : 0;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20}
        style={[
          styles.root,
          androidModalKeyboardLift > 0
            ? { paddingBottom: androidModalKeyboardLift }
            : null,
        ]}
      >
        <Pressable
          style={[
            styles.backdrop,
            { backgroundColor: theme.colors.overlayBackdrop },
          ]}
          onPress={() => {
            if (isKeyboardOpen) {
              Keyboard.dismiss();
            } else {
              onClose();
            }
          }}
          accessibilityLabel={t('common:actions.dismiss')}
        />

        <View
          style={[
            styles.sheet,
            isKeyboardOpen ? styles.sheetKeyboardOpen : null,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.borderDefault,
              paddingBottom: isKeyboardOpen
                ? 8
                : Math.max(insets.bottom, 20) + 8,
            },
            theme.shadows.sheet,
          ]}
        >
          <View style={styles.handleRow}>
            <View
              style={[
                styles.handle,
                { backgroundColor: theme.colors.borderStrong },
              ]}
            />
          </View>

          <View
            style={[
              styles.header,
              {
                flexDirection: rowDirection,
                borderBottomColor: theme.colors.borderSubtle,
              },
            ]}
          >
            <View style={styles.headerText}>
              <Typography variant="headline">{title}</Typography>
              {subtitle ? (
                <Typography
                  variant="caption"
                  tone="secondary"
                  style={styles.subtitle}
                >
                  {subtitle}
                </Typography>
              ) : null}
            </View>

            <Pressable
              onPress={onClose}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={t('common:actions.dismiss')}
              style={[
                styles.closeBtn,
                {
                  backgroundColor: theme.colors.surfaceRecessed,
                  borderColor: theme.colors.borderSubtle,
                },
              ]}
            >
              <X size={16} color={theme.colors.textSecondary} />
            </Pressable>
          </View>

          <View style={styles.scrollViewport} collapsable={false}>
            <ScrollView
              ref={scrollViewRef}
              bounces={false}
              keyboardShouldPersistTaps="handled"
              automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
              showsVerticalScrollIndicator={false}
              scrollEventThrottle={16}
              onScroll={
                onScrollOffsetChange
                  ? (ev) => onScrollOffsetChange(ev.nativeEvent.contentOffset.y)
                  : undefined
              }
              contentContainerStyle={[
                styles.body,
                isKeyboardOpen ? styles.bodyKeyboardOpen : null,
              ]}
            >
              {children}
            </ScrollView>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    maxHeight: '86%',
    flexShrink: 1,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  sheetKeyboardOpen: {
    maxHeight: '92%',
  },
  scrollViewport: {
    flexShrink: 1,
  },
  handleRow: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 4,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
  },
  header: {
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 14,
    borderBottomWidth: 1,
    gap: 12,
  },
  headerText: {
    flex: 1,
  },
  subtitle: {
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 16,
  },
  bodyKeyboardOpen: {
    paddingBottom: 110,
  },
});
