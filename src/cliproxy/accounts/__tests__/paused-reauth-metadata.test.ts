import { describe, expect, it } from 'bun:test';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { runWithScopedCcsHome } from '../../../utils/config-manager';

const TOKEN_FILE = 'claude-a1b2c3d4-dev@example.com.json';
const EMAIL = 'dev@example.com';

async function withIsolatedHome<T>(fn: (dirs: { authDir: string; pausedDir: string }) => T) {
  const homeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ccs-paused-reauth-'));
  const cliproxyDir = path.join(homeDir, '.ccs', 'cliproxy');
  const dirs = {
    authDir: path.join(cliproxyDir, 'auth'),
    pausedDir: path.join(cliproxyDir, 'auth-paused'),
  };
  fs.mkdirSync(dirs.authDir, { recursive: true });
  try {
    return await runWithScopedCcsHome(homeDir, () => fn(dirs));
  } finally {
    fs.rmSync(homeDir, { recursive: true, force: true });
  }
}

async function loadRegistryModule() {
  return import(`../registry?paused-reauth=${Date.now()}`);
}

async function loadTokenFileOps() {
  return import(`../token-file-ops?paused-reauth=${Date.now()}`);
}

function writeToken(dir: string, content: Record<string, unknown>, file = TOKEN_FILE): void {
  fs.writeFileSync(path.join(dir, file), JSON.stringify(content), 'utf8');
}

function readToken(dir: string, file = TOKEN_FILE): Record<string, unknown> {
  return JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
}

// What CLIProxyAPI writes on re-login when it cannot see the paused file: grant fields only.
const FRESH_TOKEN = {
  type: 'claude',
  email: EMAIL,
  access_token: 'new-access',
  refresh_token: 'new-refresh',
  last_refresh: '2026-12-10T10:57:45Z',
};

describe('re-authenticating a paused account', () => {
  it('keeps it paused with its prefix and priority, and the new credentials', async () => {
    await withIsolatedHome(async ({ authDir, pausedDir }) => {
      writeToken(authDir, {
        type: 'claude',
        email: EMAIL,
        access_token: 'old-access',
        prefix: 'team',
        priority: 6,
      });
      const { discoverExistingAccounts, pauseAccount, registerAccount, loadAccountsRegistry } =
        await loadRegistryModule();
      discoverExistingAccounts();
      expect(pauseAccount('claude', EMAIL)).toBe(true);
      const pausedAt = loadAccountsRegistry().providers.claude.accounts[EMAIL].pausedAt;

      writeToken(authDir, FRESH_TOKEN);
      registerAccount('claude', TOKEN_FILE, EMAIL);

      expect(fs.existsSync(path.join(authDir, TOKEN_FILE))).toBe(false);
      expect(readToken(pausedDir)).toEqual({ ...FRESH_TOKEN, prefix: 'team', priority: 6 });
      const meta = loadAccountsRegistry().providers.claude.accounts[EMAIL];
      expect(meta.paused).toBe(true);
      expect(meta.pausedAt).toBe(pausedAt);
      expect(fs.readdirSync(pausedDir).filter((f) => f.endsWith('.tmp'))).toEqual([]);
    });
  });

  it('lets the new token win on keys it defines', async () => {
    await withIsolatedHome(async ({ authDir, pausedDir }) => {
      writeToken(authDir, { type: 'claude', email: EMAIL, prefix: 'team', rate_limit_tier: 'old' });
      const { discoverExistingAccounts, pauseAccount, registerAccount } =
        await loadRegistryModule();
      discoverExistingAccounts();
      pauseAccount('claude', EMAIL);

      writeToken(authDir, { ...FRESH_TOKEN, rate_limit_tier: 'new' });
      registerAccount('claude', TOKEN_FILE, EMAIL);

      expect(readToken(pausedDir)).toMatchObject({
        prefix: 'team',
        rate_limit_tier: 'new',
        access_token: 'new-access',
      });
    });
  });

  it('leaves an active account active and untouched', async () => {
    await withIsolatedHome(async ({ authDir, pausedDir }) => {
      writeToken(authDir, { type: 'claude', email: EMAIL, prefix: 'team' });
      const { discoverExistingAccounts, registerAccount, loadAccountsRegistry } =
        await loadRegistryModule();
      discoverExistingAccounts();

      writeToken(authDir, { ...FRESH_TOKEN, prefix: 'team' });
      registerAccount('claude', TOKEN_FILE, EMAIL);

      expect(readToken(authDir)).toEqual({ ...FRESH_TOKEN, prefix: 'team' });
      expect(fs.existsSync(pausedDir)).toBe(false);
      expect(loadAccountsRegistry().providers.claude.accounts[EMAIL].paused).toBeFalsy();
    });
  });
});

describe('readAccountTokenPrefix', () => {
  it('reads the prefix from the active or paused token file', async () => {
    await withIsolatedHome(async ({ authDir, pausedDir }) => {
      fs.mkdirSync(pausedDir, { recursive: true });
      writeToken(authDir, { type: 'claude', prefix: ' team ' });
      writeToken(pausedDir, { type: 'claude', prefix: 'other' }, 'claude-paused.json');
      writeToken(authDir, { type: 'claude' }, 'claude-bare.json');
      const { readAccountTokenPrefix } = await loadTokenFileOps();

      expect(readAccountTokenPrefix({ tokenFile: TOKEN_FILE })).toBe('team');
      expect(readAccountTokenPrefix({ tokenFile: 'claude-paused.json', paused: true })).toBe(
        'other'
      );
      expect(readAccountTokenPrefix({ tokenFile: 'claude-bare.json' })).toBeNull();
      expect(readAccountTokenPrefix({ tokenFile: 'missing.json' })).toBeNull();
    });
  });
});
