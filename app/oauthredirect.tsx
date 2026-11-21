import { Redirect } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import React, { useEffect } from 'react';

try {
  WebBrowser.maybeCompleteAuthSession();
} catch {
  // Ignore if auth session helper is unavailable in runtime
}

/**
 * Handles native/web OAuth redirect URLs (`com.smartpower.stripmobile:/oauthredirect`
 * or `electronova:///oauthredirect`) so Expo Router completes the AuthSession
 * handoff and routes directly back to Settings without showing Unmatched Route.
 */
export default function OAuthRedirectScreen() {
  useEffect(() => {
    try {
      WebBrowser.maybeCompleteAuthSession();
    } catch {
      // Ignore if auth session helper is unavailable
    }
  }, []);

  return <Redirect href="/(tabs)/settings" />;
}
