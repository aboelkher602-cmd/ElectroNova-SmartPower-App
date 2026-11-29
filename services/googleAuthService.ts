import type * as AuthSessionTypes from 'expo-auth-session';
import type * as CryptoTypes from 'expo-crypto';
import type * as WebBrowserTypes from 'expo-web-browser';
import { Platform } from 'react-native';
import type {
  GoogleAuthErrorCode,
  GoogleAuthSession,
  GoogleAuthTokens,
  GoogleUser,
} from '../types';
import { secureVault } from './secureVault';
import { getSupabaseClient } from './supabaseClient';

type AuthSessionModule = typeof AuthSessionTypes;
type CryptoModule = typeof CryptoTypes;
type WebBrowserModule = typeof WebBrowserTypes;

function getWebBrowser(): WebBrowserModule | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-web-browser') as WebBrowserModule;
  } catch {
    return null;
  }
}

function getCrypto(): CryptoModule | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-crypto') as CryptoModule;
  } catch {
    return null;
  }
}

function getAuthSession(): AuthSessionModule | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-auth-session') as AuthSessionModule;
  } catch {
    return null;
  }
}

// Complete any pending browser authentication redirect on Web / native return
try {
  getWebBrowser()?.maybeCompleteAuthSession?.();
} catch {
  // Ignore in non-browser or unlinked test runtimes
}

export const GOOGLE_DISCOVERY: AuthSessionTypes.DiscoveryDocument = {
  authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenEndpoint: 'https://oauth2.googleapis.com/token',
  revocationEndpoint: 'https://oauth2.googleapis.com/revoke',
  userInfoEndpoint: 'https://openidconnect.googleapis.com/v1/userinfo',
};

const GOOGLE_SCOPES = [
  'openid',
  'https://www.googleapis.com/auth/userinfo.profile',
  'https://www.googleapis.com/auth/userinfo.email',
];

const SESSION_VAULT_KEY = 'electronova_google_auth_session_v1';
const TOKEN_REFRESH_LEEWAY_MS = 60_000;

export class GoogleAuthError extends Error {
  readonly code: GoogleAuthErrorCode;

  constructor(code: GoogleAuthErrorCode, message: string) {
    super(message);
    this.name = 'GoogleAuthError';
    this.code = code;
  }
}

export interface GoogleOAuthConfig {
  webClientId: string;
  androidClientId: string;
  iosClientId: string;
}

export function getGoogleOAuthConfig(): GoogleOAuthConfig {
  // Direct `process.env.EXPO_PUBLIC_*` member expressions are required so
  // `babel-preset-expo` (`expoInlineEnvVars`) injects `.env` values at bundle time.
  const webClientId =
    typeof process !== 'undefined'
      ? (process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '')
      : '';
  const androidClientId =
    typeof process !== 'undefined'
      ? (process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID ?? '')
      : '';
  const iosClientId =
    typeof process !== 'undefined'
      ? (process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? '')
      : '';

  return {
    webClientId: webClientId.trim(),
    androidClientId: androidClientId.trim(),
    iosClientId: iosClientId.trim(),
  };
}

export function resolvePlatformClientId(
  cfg: GoogleOAuthConfig = getGoogleOAuthConfig(),
  platformOS: string = Platform.OS
): string {
  if (platformOS === 'android') {
    return cfg.androidClientId;
  }
  if (platformOS === 'ios') {
    return cfg.iosClientId;
  }
  return cfg.webClientId;
}

export function hasConfiguredGoogleOAuth(
  platformOS: string = Platform.OS
): boolean {
  return resolvePlatformClientId(getGoogleOAuthConfig(), platformOS).length > 0;
}

/**
 * Builds the platform-appropriate Google OAuth redirect URI using the app's
 * custom scheme (`electronova`), Android package URI, or Google iOS reverse client ID.
 */
export function buildGoogleRedirectUri(
  clientId: string,
  platformOS: string = Platform.OS
): string {
  const AuthSession = getAuthSession();
  if (!AuthSession) {
    return platformOS === 'android'
      ? 'com.smartpower.stripmobile:/oauthredirect'
      : 'com.smartpower.stripmobile://oauthredirect';
  }
  if (platformOS === 'android') {
    const uri = AuthSession.makeRedirectUri({
      native: 'com.smartpower.stripmobile:/oauthredirect',
    });
    return uri.startsWith('com.smartpower.stripmobile:')
      ? uri
      : 'com.smartpower.stripmobile:/oauthredirect';
  }
  if (platformOS === 'ios') {
    const reversedPrefix = clientId.replace(/\.apps\.googleusercontent\.com$/i, '');
    const iosNative =
      reversedPrefix && reversedPrefix !== clientId
        ? `com.googleusercontent.apps.${reversedPrefix}:/oauthredirect`
        : 'com.smartpower.stripmobile:/oauthredirect';
    return AuthSession.makeRedirectUri({
      native: iosNative,
    });
  }
  return AuthSession.makeRedirectUri({
    scheme: 'com.smartpower.stripmobile',
  });
}

const B64_CHARS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function decodeBase64ToBytes(b64: string): Uint8Array {
  if (typeof globalThis.atob === 'function') {
    const binary = globalThis.atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }
  const clean = b64.replace(/=+$/, '');
  const out: number[] = [];
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = B64_CHARS.indexOf(clean[i]);
    const c1 = B64_CHARS.indexOf(clean[i + 1]);
    const c2 = i + 2 < clean.length ? B64_CHARS.indexOf(clean[i + 2]) : -1;
    const c3 = i + 3 < clean.length ? B64_CHARS.indexOf(clean[i + 3]) : -1;
    if (c0 < 0 || c1 < 0) break;
    out.push((c0 << 2) | (c1 >> 4));
    if (c2 >= 0) out.push(((c1 & 15) << 4) | (c2 >> 2));
    if (c3 >= 0) out.push(((c2 & 3) << 6) | c3);
  }
  return new Uint8Array(out);
}

function decodeBase64UrlToUtf8(segment: string): string {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const mod = padded.length % 4;
  const full = mod === 0 ? padded : padded + '='.repeat(4 - mod);
  const bytes = decodeBase64ToBytes(full);
  return new TextDecoder().decode(bytes);
}

export function decodeJwtClaimsUnsafe(
  jwt: string
): Record<string, unknown> | null {
  const parts = jwt.split('.');
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const json = decodeBase64UrlToUtf8(parts[1]);
    const parsed = JSON.parse(json) as unknown;
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function isTokenExpired(tokens: GoogleAuthTokens, leewayMs = 0): boolean {
  return Date.now() + leewayMs >= tokens.expiresAt;
}

async function generateNonceHex(): Promise<string> {
  try {
    const Crypto = getCrypto();
    if (!Crypto) {
      throw new Error('Crypto unavailable');
    }
    const bytes = await Crypto.getRandomBytesAsync(16);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return `${Date.now().toString(16)}_${Math.random().toString(16).slice(2)}`;
  }
}

export interface GoogleAuthTransport {
  executeOAuth(options?: { selectAccount?: boolean }): Promise<GoogleAuthTokens>;
  fetchUserInfo(accessToken: string): Promise<GoogleUser>;
  refreshTokens(
    refreshToken: string,
    clientId: string
  ): Promise<GoogleAuthTokens>;
  revokeToken(token: string): Promise<void>;
}

const defaultGoogleAuthTransport: GoogleAuthTransport = {
  async executeOAuth(options) {
    const cfg = getGoogleOAuthConfig();
    const clientId = resolvePlatformClientId(cfg);
    if (!clientId) {
      throw new GoogleAuthError(
        'MISSING_CONFIG',
        'Google OAuth Client ID is not configured for this platform.'
      );
    }

    const AuthSession = getAuthSession();
    if (!AuthSession) {
      throw new GoogleAuthError(
        'MISSING_CONFIG',
        'Expo AuthSession native module is unavailable. Rebuild the native dev client.'
      );
    }

    const redirectUri = buildGoogleRedirectUri(clientId);
    const isWeb = Platform.OS === 'web';
    const nonce = await generateNonceHex();

    const extraParams: Record<string, string> = {};
    if (options?.selectAccount !== false) {
      extraParams.prompt = 'select_account';
    }

    if (isWeb) {
      extraParams.nonce = nonce;
      // On Web SPA without a client secret, request OpenID Connect `id_token token`
      // so both backend-verifiable id_token and access_token are returned cleanly.
      const request = new AuthSession.AuthRequest({
        clientId,
        redirectUri,
        scopes: GOOGLE_SCOPES,
        responseType: 'id_token token',
        usePKCE: false,
        extraParams,
      });

      const result = await request.promptAsync(GOOGLE_DISCOVERY);
      if (result.type === 'cancel' || result.type === 'dismiss') {
        throw new GoogleAuthError('CANCELLED', 'Google sign-in was cancelled.');
      }
      if (result.type === 'error') {
        throw new GoogleAuthError(
          'OAUTH_ERROR',
          result.error?.message ||
            result.params?.error_description ||
            result.params?.error ||
            'OAuth authorization failed.'
        );
      }
      if (result.type !== 'success') {
        throw new GoogleAuthError(
          'OAUTH_ERROR',
          'OAuth authorization did not complete.'
        );
      }

      const accessToken =
        result.authentication?.accessToken || result.params?.access_token || '';
      const idToken =
        result.authentication?.idToken || result.params?.id_token || null;
      const expiresInSec = Number(
        result.authentication?.expiresIn ?? result.params?.expires_in ?? 3600
      );

      if (!accessToken && !idToken) {
        throw new GoogleAuthError(
          'INVALID_TOKEN',
          'Google returned an empty authentication response.'
        );
      }

      if (idToken) {
        const claims = decodeJwtClaimsUnsafe(idToken);
        if (claims?.nonce && claims.nonce !== nonce) {
          throw new GoogleAuthError(
            'INVALID_TOKEN',
            'Google ID token nonce mismatch.'
          );
        }
      }

      const now = Date.now();
      return {
        accessToken,
        idToken,
        refreshToken: null,
        issuedAt: now,
        expiresAt: now + Math.max(60, expiresInSec) * 1000,
        tokenType: result.params?.token_type || 'Bearer',
        scope: result.params?.scope,
      };
    }

    // Native Android / iOS: Authorization Code Flow with mandatory PKCE
    const request = new AuthSession.AuthRequest({
      clientId,
      redirectUri,
      scopes: GOOGLE_SCOPES,
      responseType: AuthSession.ResponseType.Code,
      usePKCE: true,
      extraParams,
    });

    const result = await request.promptAsync(GOOGLE_DISCOVERY);
    if (result.type === 'cancel' || result.type === 'dismiss') {
      throw new GoogleAuthError('CANCELLED', 'Google sign-in was cancelled.');
    }
    if (result.type === 'error') {
      throw new GoogleAuthError(
        'OAUTH_ERROR',
        result.error?.message ||
          result.params?.error_description ||
          result.params?.error ||
          'Google OAuth redirect returned an error.'
      );
    }
    if (result.type !== 'success' || !result.params?.code) {
      throw new GoogleAuthError(
        'OAUTH_ERROR',
        'Missing authorization code from Google OAuth response.'
      );
    }

    let tokenResponse: AuthSessionTypes.TokenResponse;
    try {
      tokenResponse = await AuthSession.exchangeCodeAsync(
        {
          clientId,
          code: result.params.code,
          redirectUri,
          extraParams: {
            code_verifier: request.codeVerifier || '',
          },
        },
        GOOGLE_DISCOVERY
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Token exchange failed.';
      throw new GoogleAuthError(
        /network|fetch|timeout/i.test(msg) ? 'NETWORK_ERROR' : 'OAUTH_ERROR',
        msg
      );
    }

    const now = Date.now();
    const expiresInSec = Number(tokenResponse.expiresIn ?? 3600);
    return {
      accessToken: tokenResponse.accessToken,
      idToken: tokenResponse.idToken ?? null,
      refreshToken: tokenResponse.refreshToken ?? null,
      issuedAt: now,
      expiresAt: now + Math.max(60, expiresInSec) * 1000,
      tokenType: tokenResponse.tokenType,
      scope: tokenResponse.scope,
    };
  },

  async fetchUserInfo(accessToken: string): Promise<GoogleUser> {
    if (!accessToken) {
      throw new GoogleAuthError(
        'INVALID_TOKEN',
        'Access token is required to fetch Google profile.'
      );
    }

    let response: Response;
    try {
      response = await fetch(GOOGLE_DISCOVERY.userInfoEndpoint!, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });
    } catch {
      throw new GoogleAuthError(
        'NETWORK_ERROR',
        'Network request failed while loading Google profile.'
      );
    }

    if (response.status === 401 || response.status === 403) {
      throw new GoogleAuthError(
        'INVALID_TOKEN',
        'Google rejected the access token.'
      );
    }
    if (!response.ok) {
      throw new GoogleAuthError(
        'OAUTH_ERROR',
        `Google userinfo request failed with status ${response.status}.`
      );
    }

    const payload = (await response.json()) as {
      sub?: unknown;
      email?: unknown;
      name?: unknown;
      picture?: unknown;
    };

    const sub = typeof payload.sub === 'string' ? payload.sub.trim() : '';
    const email =
      typeof payload.email === 'string' ? payload.email.trim() : '';
    const name =
      typeof payload.name === 'string' && payload.name.trim()
        ? payload.name.trim()
        : email.split('@')[0] || 'Electronova User';
    const avatarUrl =
      typeof payload.picture === 'string' && payload.picture.trim()
        ? payload.picture.trim()
        : null;

    if (!sub || !email) {
      throw new GoogleAuthError(
        'INVALID_TOKEN',
        'Google profile response did not contain a valid sub and email.'
      );
    }

    return {
      id: sub,
      email,
      name,
      avatarUrl,
    };
  },

  async refreshTokens(
    refreshToken: string,
    clientId: string
  ): Promise<GoogleAuthTokens> {
    if (!refreshToken || !clientId) {
      throw new GoogleAuthError(
        'EXPIRED_TOKEN',
        'Session expired and no refresh token is available.'
      );
    }

    let response: Response;
    try {
      const body = new URLSearchParams({
        client_id: clientId,
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
      });
      response = await fetch(GOOGLE_DISCOVERY.tokenEndpoint!, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
      });
    } catch {
      throw new GoogleAuthError(
        'NETWORK_ERROR',
        'Network error while refreshing Google session.'
      );
    }

    if (response.status === 400 || response.status === 401) {
      throw new GoogleAuthError(
        'SESSION_REVOKED',
        'Google refresh token was expired or revoked.'
      );
    }
    if (!response.ok) {
      throw new GoogleAuthError(
        'OAUTH_ERROR',
        `Failed to refresh Google token (${response.status}).`
      );
    }

    const data = (await response.json()) as {
      access_token?: string;
      id_token?: string;
      expires_in?: number;
      scope?: string;
      token_type?: string;
    };
    if (!data.access_token) {
      throw new GoogleAuthError(
        'INVALID_TOKEN',
        'Token refresh response did not include an access token.'
      );
    }

    const now = Date.now();
    return {
      accessToken: data.access_token,
      idToken: data.id_token ?? null,
      refreshToken,
      issuedAt: now,
      expiresAt: now + Math.max(60, Number(data.expires_in ?? 3600)) * 1000,
      tokenType: data.token_type ?? 'Bearer',
      scope: data.scope,
    };
  },

  async revokeToken(token: string): Promise<void> {
    if (!token) return;
    try {
      const body = new URLSearchParams({ token });
      await fetch(GOOGLE_DISCOVERY.revocationEndpoint!, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
      });
    } catch {
      // Best-effort revocation; local session still clears unconditionally
    }
  },
};

export class GoogleAuthService {
  private transport: GoogleAuthTransport = defaultGoogleAuthTransport;
  private cachedSession: GoogleAuthSession | null = null;
  private signInPromise: Promise<GoogleAuthSession> | null = null;

  setTransport(transport: GoogleAuthTransport | null): void {
    this.transport = transport ?? defaultGoogleAuthTransport;
  }

  private async persistSession(session: GoogleAuthSession): Promise<void> {
    this.cachedSession = session;
    await secureVault.setItem(SESSION_VAULT_KEY, JSON.stringify(session));
  }

  private async clearPersistedSession(): Promise<void> {
    this.cachedSession = null;
    await secureVault.deleteItem(SESSION_VAULT_KEY);
  }

  /**
   * Bridges a Google OAuth `idToken` into Supabase Auth (`supabase.auth.signInWithIdToken`)
   * whenever Supabase is configured so Row Level Security (`auth.uid()`) policies can
   * authenticate queries against `public.user_profiles` and `public.devices`.
   */
  private async bridgeTokenToSupabaseAuth(
    tokens: GoogleAuthTokens,
    options?: { onlyIfMissing?: boolean }
  ): Promise<void> {
    const idToken = tokens.idToken?.trim();
    if (!idToken) {
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase?.auth?.signInWithIdToken) {
      return;
    }

    try {
      if (options?.onlyIfMissing && supabase.auth.getSession) {
        const currentSessionRes = await supabase.auth.getSession();
        if (currentSessionRes?.data?.session?.user?.id) {
          return;
        }
      }

      const { error } = await supabase.auth.signInWithIdToken({
        provider: 'google',
        token: idToken,
      });

      if (error && typeof __DEV__ !== 'undefined' && __DEV__) {
        console.info(
          '[GoogleAuthService] Supabase signInWithIdToken error:',
          error.message
        );
      }
    } catch (err) {
      if (typeof __DEV__ !== 'undefined' && __DEV__) {
        console.info(
          '[GoogleAuthService] Supabase signInWithIdToken failed:',
          err
        );
      }
    }
  }

  /**
   * Best-effort Supabase Auth sign-out; never throws or blocks local sign-out.
   */
  private async signOutFromSupabaseAuth(): Promise<void> {
    const supabase = getSupabaseClient();
    if (!supabase?.auth?.signOut) {
      return;
    }
    try {
      await supabase.auth.signOut();
    } catch {
      // Best-effort; never block local sign-out
    }
  }

  private resolveUserFromTokensAndInfo(
    tokens: GoogleAuthTokens,
    infoUser: GoogleUser
  ): GoogleUser {
    if (tokens.idToken) {
      const claims = decodeJwtClaimsUnsafe(tokens.idToken);
      const tokenSub =
        typeof claims?.sub === 'string' ? claims.sub.trim() : '';
      if (tokenSub && tokenSub !== infoUser.id) {
        throw new GoogleAuthError(
          'INVALID_TOKEN',
          'Google ID token subject mismatch.'
        );
      }
    }
    if (!infoUser.id) {
      throw new GoogleAuthError(
        'INVALID_TOKEN',
        'Verified Google account sub identifier missing.'
      );
    }
    return infoUser;
  }

  async signInWithGoogle(options?: {
    selectAccount?: boolean;
  }): Promise<GoogleAuthSession> {
    if (this.signInPromise) {
      return this.signInPromise;
    }

    this.signInPromise = (async () => {
      const tokens = await this.transport.executeOAuth({
        selectAccount: options?.selectAccount ?? true,
      });

      if (isTokenExpired(tokens)) {
        throw new GoogleAuthError(
          'EXPIRED_TOKEN',
          'Received an already expired Google authentication token.'
        );
      }

      let user: GoogleUser;
      if (tokens.accessToken) {
        const fetchedUser = await this.transport.fetchUserInfo(
          tokens.accessToken
        );
        user = this.resolveUserFromTokensAndInfo(tokens, fetchedUser);
      } else if (tokens.idToken) {
        const claims = decodeJwtClaimsUnsafe(tokens.idToken);
        const sub = typeof claims?.sub === 'string' ? claims.sub.trim() : '';
        const email =
          typeof claims?.email === 'string' ? claims.email.trim() : '';
        if (!sub || !email) {
          throw new GoogleAuthError(
            'INVALID_TOKEN',
            'Google ID token did not contain valid sub and email claims.'
          );
        }
        user = {
          id: sub,
          email,
          name:
            typeof claims?.name === 'string' && claims.name.trim()
              ? claims.name.trim()
              : email.split('@')[0],
          avatarUrl:
            typeof claims?.picture === 'string' ? claims.picture : null,
        };
      } else {
        throw new GoogleAuthError(
          'INVALID_TOKEN',
          'Missing both accessToken and idToken.'
        );
      }

      const session: GoogleAuthSession = { user, tokens };
      await this.persistSession(session);
      await this.bridgeTokenToSupabaseAuth(tokens);
      return session;
    })();

    try {
      return await this.signInPromise;
    } finally {
      this.signInPromise = null;
    }
  }

  async restoreSession(): Promise<GoogleAuthSession | null> {
    if (this.cachedSession) {
      if (!isTokenExpired(this.cachedSession.tokens, TOKEN_REFRESH_LEEWAY_MS)) {
        await this.bridgeTokenToSupabaseAuth(this.cachedSession.tokens, {
          onlyIfMissing: true,
        });
        return this.cachedSession;
      }
    }

    const raw = await secureVault.getItem(SESSION_VAULT_KEY);
    if (!raw) {
      this.cachedSession = null;
      return null;
    }

    let parsed: GoogleAuthSession | null = null;
    try {
      parsed = JSON.parse(raw) as GoogleAuthSession;
    } catch {
      await this.clearPersistedSession();
      return null;
    }

    if (!parsed?.user?.id || !parsed?.tokens?.accessToken) {
      await this.clearPersistedSession();
      return null;
    }

    this.cachedSession = parsed;

    if (isTokenExpired(parsed.tokens, TOKEN_REFRESH_LEEWAY_MS)) {
      if (parsed.tokens.refreshToken) {
        try {
          return await this.refreshSession();
        } catch (err) {
          if (
            err instanceof GoogleAuthError &&
            (err.code === 'SESSION_REVOKED' || err.code === 'INVALID_TOKEN')
          ) {
            await this.clearPersistedSession();
            return null;
          }
          // Network failure while offline: preserve cached verified session so
          // user settings remain cached and functional offline.
          return parsed;
        }
      }

      // Expired access/ID token without refresh token (e.g. Web implicit flow)
      await this.clearPersistedSession();
      return null;
    }

    await this.bridgeTokenToSupabaseAuth(parsed.tokens, {
      onlyIfMissing: true,
    });
    return parsed;
  }

  async refreshSession(): Promise<GoogleAuthSession> {
    const current = this.cachedSession ?? (await this.loadRawSession());
    if (!current) {
      throw new GoogleAuthError('EXPIRED_TOKEN', 'No active session to refresh.');
    }
    if (!current.tokens.refreshToken) {
      throw new GoogleAuthError(
        'EXPIRED_TOKEN',
        'Session expired and requires re-authentication.'
      );
    }

    const clientId = resolvePlatformClientId(getGoogleOAuthConfig());
    const nextTokens = await this.transport.refreshTokens(
      current.tokens.refreshToken,
      clientId
    );
    const updatedUser = await this.transport
      .fetchUserInfo(nextTokens.accessToken)
      .then((info) => this.resolveUserFromTokensAndInfo(nextTokens, info))
      .catch(() => current.user);

    const nextSession: GoogleAuthSession = {
      user: updatedUser,
      tokens: nextTokens,
    };
    await this.persistSession(nextSession);
    await this.bridgeTokenToSupabaseAuth(nextTokens);
    return nextSession;
  }

  private async loadRawSession(): Promise<GoogleAuthSession | null> {
    const raw = await secureVault.getItem(SESSION_VAULT_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as GoogleAuthSession;
    } catch {
      return null;
    }
  }

  /**
   * Returns the current backend-verifiable bearer token (`idToken` preferred for
   * backend cryptographic verification, falling back to `accessToken` when needed).
   */
  async getValidBearerToken(): Promise<string | null> {
    const session = await this.restoreSession();
    if (!session) return null;
    return session.tokens.idToken || session.tokens.accessToken || null;
  }

  getCachedSession(): GoogleAuthSession | null {
    return this.cachedSession;
  }

  async signOut(): Promise<void> {
    const current = this.cachedSession ?? (await this.loadRawSession());
    await this.clearPersistedSession();
    await this.signOutFromSupabaseAuth();
    if (current?.tokens.refreshToken) {
      await this.transport.revokeToken(current.tokens.refreshToken);
    } else if (current?.tokens.accessToken) {
      await this.transport.revokeToken(current.tokens.accessToken);
    }
  }
}

export const googleAuthService = new GoogleAuthService();
