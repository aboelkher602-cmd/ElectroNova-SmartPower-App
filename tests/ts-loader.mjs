import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, resolve as pathResolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'react-native') {
      return {
        shortCircuit: true,
        url: 'data:text/javascript,export const Platform = { OS: "web", select: (obj) => obj.web ?? obj.default ?? obj.ios }; export const StyleSheet = { create: (s) => s }; export const I18nManager = { isRTL: true, allowRTL: () => {}, forceRTL: (v) => { I18nManager.isRTL = Boolean(v); }, swapLeftAndRightInRTL: () => {} }; export const AccessibilityInfo = { isReduceMotionEnabled: async () => false, addEventListener: () => ({ remove: () => {} }) }; export const AppState = { currentState: "active", addEventListener: () => ({ remove: () => {} }) }; export const NativeModules = {}; export const DeviceEventEmitter = { addListener: () => ({ remove: () => {} }) }; export const Linking = { openSettings: async () => {}, sendIntent: async () => {}, openURL: async () => {} };',
      };
    }

    if (specifier === 'react-native-url-polyfill/auto') {
      return {
        shortCircuit: true,
        url: 'data:text/javascript,export default {};',
      };
    }

    if (specifier === 'expo-secure-store') {
      return {
        shortCircuit: true,
        url: 'data:text/javascript,export const AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY = 1; export async function getItemAsync() { return null; } export async function setItemAsync() {} export async function deleteItemAsync() {}',
      };
    }

    if (specifier === 'expo-web-browser') {
      return {
        shortCircuit: true,
        url: 'data:text/javascript,export function maybeCompleteAuthSession() { return { type: "failed" }; }',
      };
    }

    if (specifier === 'expo-crypto') {
      return {
        shortCircuit: true,
        url: 'data:text/javascript,export async function getRandomBytesAsync(n) { return new Uint8Array(n); }',
      };
    }

    if (specifier === 'expo-auth-session') {
      return {
        shortCircuit: true,
        url: 'data:text/javascript,export const ResponseType = { Code: "code", Token: "token", IdToken: "id_token" }; export function makeRedirectUri() { return "electronova://oauthredirect"; } export class AuthRequest { constructor(cfg) { this.cfg = cfg; this.codeVerifier = "verifier"; } async promptAsync() { return { type: "cancel" }; } } export async function exchangeCodeAsync() { throw new Error("Not mocked"); }',
      };
    }

    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      context.parentURL &&
      context.parentURL.startsWith('file:')
    ) {
      const parentDir = dirname(fileURLToPath(context.parentURL));
      const base = pathResolve(parentDir, specifier);
      for (const candidate of [
        base,
        `${base}.ts`,
        `${base}.tsx`,
        `${base}.json`,
        pathResolve(base, 'index.ts'),
        pathResolve(base, 'index.tsx'),
      ]) {
        if (existsSync(candidate) && ! candidate.endsWith('locales') ) {
          try {
            const stat = readFileSync(candidate);
            if (stat) {
              return {
                shortCircuit: true,
                url: pathToFileURL(candidate).href,
              };
            }
          } catch {
            // directory, continue
          }
        }
      }
    }

    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith('.json') && url.startsWith('file:')) {
      const raw = readFileSync(fileURLToPath(url), 'utf8');
      return {
        format: 'module',
        shortCircuit: true,
        source: `export default ${raw};`,
      };
    }
    return nextLoad(url, context);
  },
});
