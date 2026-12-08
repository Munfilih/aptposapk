import { Capacitor, CapacitorHttp } from '@capacitor/core';
import * as db from '../../server/db';
import {
  APP_COMPONENTS,
  APP_VERSIONS,
  type AppComponentId,
  type AppVersion,
  type PosScreenLayout,
  type RegistrationDetails,
  type VersionComponentPolicies,
} from '../types/pos';

const PORTAL_BASE_URL = 'https://aptpos-admin-api.onrender.com';

async function portalRequest(
  method: 'GET' | 'POST',
  pathname: string,
  body?: Record<string, unknown>,
  timeoutMs = 20000
): Promise<{ status: number; ok: boolean; data: unknown }> {
  const url = `${PORTAL_BASE_URL}${pathname.startsWith('/') ? pathname : `/${pathname}`}`;

  if (Capacitor.isNativePlatform()) {
    const res = await CapacitorHttp.request({
      method,
      url,
      headers: { 'Content-Type': 'application/json' },
      ...(body !== undefined ? { data: body } : {}),
      connectTimeout: timeoutMs,
      readTimeout: timeoutMs,
    });
    let data: unknown = res.data;
    if (typeof data === 'string') {
      try {
        data = JSON.parse(data);
      } catch {
        // leave as string
      }
    }
    return { status: res.status, ok: res.status >= 200 && res.status < 300, data };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: controller.signal,
    });
    const data: unknown = await res.json().catch(() => null);
    return { status: res.status, ok: res.ok, data };
  } finally {
    clearTimeout(timer);
  }
}

async function postToPortal(
  pathname: string,
  body: Record<string, unknown>,
  timeoutMs = 25000
): Promise<Record<string, unknown>> {
  let res: { status: number; ok: boolean; data: unknown };
  try {
    res = await portalRequest('POST', pathname, body, timeoutMs);
  } catch (err) {
    const message =
      err instanceof Error && err.name === 'AbortError'
        ? 'The aptPOS Auth API did not respond in time. Check your internet connection and retry.'
        : 'Could not reach the aptPOS Auth API. An internet connection is required for activation.';
    throw new Error(message);
  }
  const payload = res.data;
  if (!res.ok) {
    const msg =
      typeof payload === 'object' &&
      payload !== null &&
      'error' in payload &&
      typeof (payload as Record<string, unknown>).error === 'string'
        ? String((payload as Record<string, unknown>).error)
        : `The Auth API rejected the request (HTTP ${res.status}).`;
    const error = new Error(msg);
    Object.assign(error, { status: res.status });
    throw error;
  }
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    throw new Error('The Auth API returned an invalid response.');
  }
  return payload as Record<string, unknown>;
}

async function fetchVersionControlPortal(): Promise<{
  versionComponentPolicies: VersionComponentPolicies;
  updatedAt: string | null;
}> {
  const res = await portalRequest('GET', '/api/registration/version-control', undefined, 15000);
  const payload = res.data as Record<string, unknown> | null;
  if (!res.ok || !payload || typeof payload !== 'object' || !payload.allowedModules) {
    throw new Error(`Could not sync version policies from Auth API (HTTP ${res.status}).`);
  }
  const allowedModules = payload.allowedModules as Record<string, unknown>;
  const policies: VersionComponentPolicies = {} as VersionComponentPolicies;
  for (const version of APP_VERSIONS) {
    const list = allowedModules[version];
    if (Array.isArray(list)) {
      policies[version] = list.filter(
        (m): m is AppComponentId =>
          typeof m === 'string' && APP_COMPONENTS.some((c) => c.id === m)
      );
    } else {
      policies[version] = APP_COMPONENTS.map((c) => c.id);
    }
  }
  return {
    versionComponentPolicies: policies,
    updatedAt: typeof payload.updatedAt === 'string' ? payload.updatedAt : null,
  };
}

function parsePosScreenLayout(value: unknown): PosScreenLayout | undefined {
  return value === 'pos' || value === 'rpos' ? value : undefined;
}

function parsePreparedCredentials(
  prepared: Record<string, unknown>
): { username: string; password: string } | undefined {
  if (prepared.credentials === undefined) return undefined;
  const creds = prepared.credentials as Record<string, unknown> | null;
  if (!creds || typeof creds !== 'object') {
    throw new Error('The Auth API returned invalid registration credentials.');
  }
  const username = creds.username;
  const password = creds.password;
  if (typeof username !== 'string' || typeof password !== 'string') {
    throw new Error('The Auth API returned invalid registration credentials.');
  }
  if (prepared.username !== username) {
    throw new Error('The Auth API returned mismatched registration credentials.');
  }
  const lower = username.trim().toLowerCase();
  if (lower === 'aptadmin' || lower === 'demo') {
    throw new Error('The registered account cannot use the reserved username "aptadmin" or "demo".');
  }
  return { username, password };
}

function parseRegistrationDetails(value: unknown): RegistrationDetails | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const v = value as Record<string, unknown>;
  if (
    typeof v.businessName !== 'string' ||
    !v.businessName.trim() ||
    typeof v.address !== 'string' ||
    typeof v.mobileNumber !== 'string' ||
    typeof v.systemCode !== 'string' ||
    typeof v.username !== 'string'
  ) {
    return undefined;
  }
  const appVersion = APP_VERSIONS.find((ver) => ver === v.appVersion);
  if (!appVersion) return undefined;
  return {
    businessName: v.businessName,
    address: v.address,
    mobileNumber: v.mobileNumber,
    ...(typeof v.licenseNumber === 'string' ? { licenseNumber: v.licenseNumber } : {}),
    systemCode: v.systemCode,
    username: v.username,
    appVersion,
    ...(v.amcStartDate !== undefined ? { amcStartDate: v.amcStartDate as string | null } : {}),
    ...(v.amcEndDate !== undefined ? { amcEndDate: v.amcEndDate as string | null } : {}),
    ...(typeof v.amcNotes === 'string' ? { amcNotes: v.amcNotes } : {}),
  };
}

function getDemoPermissions(allowedModules: AppComponentId[]): string[] {
  const perms = new Set<string>(['dashboard', 'pos']);
  for (const mod of allowedModules) {
    perms.add(mod);
  }
  return Array.from(perms);
}

export async function getCurrentStandaloneDemoAccess(eventType: 'login' | 'check' = 'check'): Promise<{
  status:
    | 'never'
    | 'pending'
    | 'awaiting-activation'
    | 'deactivated'
    | 'previous-request'
    | 'active'
    | 'expired'
    | 'registered'
    | 'blocked';
  expiresAt: string | null;
  appVersion?: AppVersion;
  screenType?: PosScreenLayout;
  businessName?: string;
  permissions?: string[];
}> {
  const systemCode = await db.getRegistrationSystemCode();
  const localSettings = await db.getSettings();

  try {
    const defaultAdminCredentialsInUse = await db.hasDefaultAdminCredentials();
    const response = await postToPortal(
      '/api/registration/demo-status-check',
      {
        systemCode,
        eventType,
        defaultAdminCredentialsInUse,
        systemInfo: {
          hostname: 'Android-VanSales',
          platform: 'android',
          arch: 'arm64',
          appVersion: '1.0.71',
        },
      },
      10000
    );

    if (response.blocked === true) {
      if (!localSettings.systemCodeBlocked) {
        await db.updateSettings({ systemCodeBlocked: true });
      }
      return { status: 'blocked', expiresAt: null };
    }
    if (localSettings.systemCodeBlocked) {
      await db.updateSettings({ systemCodeBlocked: false });
    }

    if (response.registered === true && response.active === true) {
      const appVersion: AppVersion =
        APP_VERSIONS.find((v) => v === response.appVersion) || localSettings.appVersion || 'Standard';
      const screenType = parsePosScreenLayout(response.screenType);
      const allowedModules = Array.isArray(response.allowedModules)
        ? response.allowedModules.filter(
            (m): m is AppComponentId =>
              typeof m === 'string' && APP_COMPONENTS.some((c) => c.id === m)
          )
        : APP_COMPONENTS.map((c) => c.id);
      const disabledAppComponents = APP_COMPONENTS.map((c) => c.id).filter(
        (id) => !allowedModules.includes(id)
      );
      const registrationDetails = parseRegistrationDetails(response.registrationDetails);

      await db.updateSettings({
        registeredSystem: true,
        appVersion,
        disabledAppComponents,
        ...(screenType ? { posScreenLayout: screenType } : {}),
        ...(registrationDetails ? { registrationDetails } : {}),
      });

      return {
        status: 'registered',
        expiresAt: typeof response.expiresAt === 'string' ? response.expiresAt : null,
        appVersion,
        ...(screenType ? { screenType } : {}),
        ...(registrationDetails?.businessName ? { businessName: registrationDetails.businessName } : {}),
      };
    }

    if (response.active === true && typeof response.expiresAt === 'string') {
      await db.saveDemoAccess(response.expiresAt);
      const appVersion = APP_VERSIONS.find((v) => v === response.appVersion);
      const screenType = parsePosScreenLayout(response.screenType);
      return {
        status: 'active',
        expiresAt: response.expiresAt,
        ...(appVersion ? { appVersion } : {}),
        ...(screenType ? { screenType } : {}),
      };
    }

    if (response.pendingActivation === true) {
      return { status: 'awaiting-activation', expiresAt: null };
    }
    if (response.pendingRequest === true) {
      return { status: 'pending', expiresAt: null };
    }
    if (response.revoked === true) {
      return { status: 'deactivated', expiresAt: null };
    }
    if (response.previousRequest === true) {
      return { status: 'previous-request', expiresAt: null };
    }
    if (response.expiresAt && typeof response.expiresAt === 'string') {
      return { status: 'expired', expiresAt: response.expiresAt };
    }
    return { status: 'never', expiresAt: null };
  } catch {
    // Offline in the van: trust cached local SQLite registration/demo state
    if (localSettings.systemCodeBlocked) {
      return { status: 'blocked', expiresAt: null };
    }
    if (localSettings.registeredSystem) {
      return {
        status: 'registered',
        expiresAt: null,
        appVersion: localSettings.appVersion,
        screenType: localSettings.posScreenLayout,
        ...(localSettings.registrationDetails?.businessName
          ? { businessName: localSettings.registrationDetails.businessName }
          : {}),
      };
    }
    const localDemo = await db.getDemoAccess();
    return {
      status: localDemo.status,
      expiresAt: localDemo.expiresAt,
      appVersion: localSettings.appVersion,
      screenType: localSettings.posScreenLayout,
    };
  }
}

export async function activateStandaloneRegistration(registrationKey: string): Promise<{
  status: number;
  body: unknown;
}> {
  const key = registrationKey.trim();
  if ((!/^\d{16}$/.test(key) && key.length < 24) || key.length > 128) {
    return { status: 400, body: { error: 'Enter the registration key provided by aptadmin.' } };
  }

  try {
    const systemCode = await db.getRegistrationSystemCode();
    const prepared = await postToPortal('/api/registration/key/prepare', {
      systemCode,
      registrationKey: key,
    });
    const appVersion = APP_VERSIONS.find((v) => v === prepared.appVersion);
    if (!appVersion) {
      throw new Error('The Auth API returned an invalid registered version.');
    }
    const registrationDetails = parseRegistrationDetails(prepared.registrationDetails);
    if (
      registrationDetails &&
      (registrationDetails.systemCode !== systemCode || registrationDetails.appVersion !== appVersion)
    ) {
      throw new Error('The Auth API returned inconsistent business registration details.');
    }

    if (prepared.active === true) {
      const credentials = parsePreparedCredentials(prepared);
      const access = await getCurrentStandaloneDemoAccess();
      if (access.status !== 'registered') {
        throw new Error(
          'The registration is active, but this device could not sync its access. Retry after checking the connection.'
        );
      }
      if (credentials) await db.replaceUsersWithRegisteredAdmin(credentials);
      if (registrationDetails) await db.updateSettings({ registrationDetails });
      return {
        status: 200,
        body: {
          registered: true,
          username: typeof prepared.username === 'string' ? prepared.username : '',
          appVersion,
          ...(registrationDetails ? { businessName: registrationDetails.businessName } : {}),
          settings: await db.getSettings(),
        },
      };
    }

    const credentials = parsePreparedCredentials(prepared);
    if (!credentials) {
      throw new Error('The Auth API did not provide the registered login credentials.');
    }

    const activated = await postToPortal('/api/registration/key/activate', {
      systemCode,
      registrationKey: key,
    });
    if (activated.registered !== true || activated.appVersion !== appVersion) {
      throw new Error('The Auth API did not confirm the requested system registration.');
    }

    const access = await getCurrentStandaloneDemoAccess();
    if (access.status !== 'registered' || access.appVersion !== appVersion) {
      throw new Error(
        'The system was activated but its registered access could not be synchronized. Retry registration.'
      );
    }
    await db.replaceUsersWithRegisteredAdmin(credentials);
    if (registrationDetails) await db.updateSettings({ registrationDetails });

    return {
      status: 200,
      body: {
        registered: true,
        username: credentials.username,
        appVersion,
        ...(registrationDetails ? { businessName: registrationDetails.businessName } : {}),
        settings: await db.getSettings(),
      },
    };
  } catch (error) {
    const status =
      typeof error === 'object' &&
      error !== null &&
      'status' in error &&
      typeof (error as { status?: unknown }).status === 'number' &&
      (error as { status: number }).status >= 400 &&
      (error as { status: number }).status < 500
        ? (error as { status: number }).status
        : 502;
    return {
      status,
      body: {
        error: error instanceof Error ? error.message : 'Could not activate this registration.',
      },
    };
  }
}

export async function submitStandaloneDemoRequest(input: Record<string, unknown>): Promise<{
  status: number;
  body: unknown;
}> {
  if (input.requestType !== 'demo' && input.requestType !== 'extension') {
    return { status: 400, body: { error: 'Choose demo activation or demo extension.' } };
  }
  const systemCode = await db.getRegistrationSystemCode();
  if (typeof input.systemCode !== 'string' || input.systemCode.trim().toUpperCase() !== systemCode) {
    return { status: 400, body: { error: 'The system code does not match this aptPOS installation.' } };
  }
  const requestedBy = typeof input.requestedBy === 'string' ? input.requestedBy.trim() : '';
  if (!/^[A-Za-z0-9._-]+$/.test(requestedBy) || requestedBy.toLowerCase() === 'aptadmin') {
    return {
      status: 400,
      body: { error: 'Enter a valid demo username. The username "aptadmin" is reserved.' },
    };
  }
  try {
    const result = await postToPortal('/api/registration/demo-requests', {
      requestType: input.requestType,
      systemCode,
      requestedBy,
    });
    return { status: 201, body: result };
  } catch (err) {
    const status =
      typeof err === 'object' &&
      err !== null &&
      'status' in err &&
      typeof (err as { status?: unknown }).status === 'number' &&
      (err as { status: number }).status >= 400 &&
      (err as { status: number }).status < 500
        ? (err as { status: number }).status
        : 502;
    return {
      status,
      body: { error: err instanceof Error ? err.message : 'Could not submit the demo request.' },
    };
  }
}

export async function activateStandaloneDemo(input: Record<string, unknown>): Promise<{
  status: number;
  body: unknown;
}> {
  const systemCode = await db.getRegistrationSystemCode();
  const suppliedCode = typeof input.systemCode === 'string' ? input.systemCode.trim().toUpperCase() : '';
  const activationKey = typeof input.activationKey === 'string' ? input.activationKey.trim() : '';
  const username = typeof input.username === 'string' ? input.username.trim() : '';
  const password = typeof input.password === 'string' ? input.password : '';

  if (suppliedCode !== systemCode) {
    return { status: 400, body: { error: 'The system code does not match this installation.' } };
  }
  if (!activationKey || activationKey.length < 10 || activationKey.length > 256) {
    return { status: 400, body: { error: 'Enter a valid demo key.' } };
  }
  if (!/^[A-Za-z0-9._-]+$/.test(username) || username.toLowerCase() === 'aptadmin') {
    return {
      status: 400,
      body: { error: 'Enter a valid demo username. The username "aptadmin" is reserved.' },
    };
  }
  if (!password) {
    return { status: 400, body: { error: 'Enter a demo account password.' } };
  }

  try {
    const result = await postToPortal('/api/registration/demo-activation', {
      systemCode,
      activationKey,
    });
    if (typeof result.expiresAt !== 'string') {
      throw new Error('The demo activation service returned an invalid expiration date.');
    }
    const appVersion = APP_VERSIONS.find((v) => v === result.appVersion);
    const screenType = parsePosScreenLayout(result.screenType);
    if (!appVersion || !screenType) {
      throw new Error('The demo activation service returned an invalid version or screen type.');
    }

    await db.clearRegisteredSystemSettings();
    await db.saveDemoAccess(result.expiresAt);
    const versionControl = await fetchVersionControlPortal();
    const activePolicy = versionControl.versionComponentPolicies[appVersion] || APP_COMPONENTS.map((c) => c.id);
    const disabledAppComponents = APP_COMPONENTS.map((c) => c.id).filter(
      (id) => !activePolicy.includes(id)
    );
    const permissions = getDemoPermissions(activePolicy);

    await db.updateSettings({
      appVersion,
      posScreenLayout: screenType,
      disabledAppComponents,
      versionComponentPolicies: versionControl.versionComponentPolicies,
      demoUsername: username,
    });

    const users = await db.listUsers();
    const existing = users.find((u) => u.username.toLowerCase() === username.toLowerCase());
    if (existing) {
      await db.updateUser(existing.id, {
        username,
        password,
        role: 'custom',
        displayName: username,
        permissions,
      });
    } else {
      await db.createUser({
        username,
        password,
        role: 'custom',
        displayName: username,
        permissions,
      });
    }

    return {
      status: 200,
      body: {
        expiresAt: result.expiresAt,
        username,
        appVersion,
        screenType,
        permissions,
      },
    };
  } catch (err) {
    const status =
      typeof err === 'object' &&
      err !== null &&
      'status' in err &&
      typeof (err as { status?: unknown }).status === 'number' &&
      (err as { status: number }).status >= 400 &&
      (err as { status: number }).status < 500
        ? (err as { status: number }).status
        : 502;
    return {
      status,
      body: { error: err instanceof Error ? err.message : 'Could not activate this demo.' },
    };
  }
}

async function safeHttpGetJson(url: string, timeoutMs = 8000): Promise<unknown> {
  if (Capacitor.isNativePlatform()) {
    const res = await CapacitorHttp.get({
      url,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36',
      },
      connectTimeout: timeoutMs,
      readTimeout: timeoutMs,
    });
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`HTTP ${res.status}`);
    }
    if (typeof res.data === 'string') {
      const trimmed = res.data.trim();
      if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) {
        throw new Error('Non-JSON response');
      }
      return JSON.parse(trimmed);
    }
    return res.data;
  }
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.json();
}

export async function translateTextToArabicNative(text: string): Promise<string> {
  const cleaned = text.trim();
  if (!cleaned) return '';

  // Primary: Google Translate
  try {
    const googleUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=ar&dt=t&q=${encodeURIComponent(cleaned)}`;
    const parsed = await safeHttpGetJson(googleUrl, 8000);
    if (Array.isArray(parsed) && Array.isArray(parsed[0])) {
      const translated = parsed[0]
        .map((part: unknown) => (Array.isArray(part) ? String(part[0] || '') : ''))
        .join('')
        .trim();
      if (translated) return translated;
    }
  } catch {
    // Fall back to MyMemory below
  }

  // Backup: MyMemory API
  try {
    const backupUrl = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(cleaned)}&langpair=en|ar`;
    const parsed = (await safeHttpGetJson(backupUrl, 8000)) as {
      responseData?: { translatedText?: unknown };
    };
    const translated =
      typeof parsed?.responseData?.translatedText === 'string'
        ? parsed.responseData.translatedText.trim()
        : '';
    if (translated) return translated;
  } catch {
    // Both providers unavailable (e.g. offline)
  }

  throw new Error('Arabic translation is unavailable offline. You can type the Arabic name manually or retry when online.');
}
