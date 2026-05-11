import fsPromises from 'fs/promises';
import path from 'path';
import { spawn } from 'child_process';
import { config } from '../../config.js';

const sanitize = (value) => String(value || '').trim();
const APP_CATALOG_CACHE_MAX_AGE_MS = 1000 * 60 * 60 * 6;

const ensureDir = async (targetPath) => {
    await fsPromises.mkdir(targetPath, { recursive: true });
};

const getAppCatalogCachePath = (platform = process.platform) => path.join(
    config.workspaceDir,
    'computer-cache',
    `installed-apps-${sanitize(platform).toLowerCase()}.json`
);

const getLegacyAppCatalogCachePath = (platform = process.platform) => path.join(
    config.workspaceDir,
    '.runner-workspace',
    'computer-cache',
    `installed-apps-${sanitize(platform).toLowerCase()}.json`
);

const parseExeFromDisplayIcon = (value) => {
    const raw = sanitize(value);
    if (!raw) return '';
    const first = raw.split(',')[0] || '';
    return sanitize(first.replace(/^"|"$/g, ''));
};

const psLiteral = (value) => String(value || '').replace(/'/g, "''");

const runPowerShell = async ({ script, timeoutMs = 20_000 }) => new Promise((resolve) => {
    const child = spawn('powershell', [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-Command',
        script
    ], {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
        try { child.kill('SIGKILL'); } catch { /* ignore */ }
    }, Math.max(1000, Number(timeoutMs) || 20_000));
    child.stdout?.on('data', (chunk) => { stdout += String(chunk || ''); });
    child.stderr?.on('data', (chunk) => { stderr += String(chunk || ''); });
    child.once('exit', (code, signal) => {
        clearTimeout(timer);
        resolve({
            ok: Number(code) === 0,
            code: Number.isFinite(Number(code)) ? Number(code) : 1,
            signal: signal || null,
            stdout: stdout.trim(),
            stderr: stderr.trim()
        });
    });
    child.once('error', (error) => {
        clearTimeout(timer);
        resolve({
            ok: false,
            code: 1,
            signal: null,
            stdout: stdout.trim(),
            stderr: sanitize(error?.message || error)
        });
    });
});

const parseJsonFromText = (value) => {
    const text = sanitize(value);
    if (!text) return null;
    try {
        const parsed = JSON.parse(text);
        return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
        return null;
    }
};

const normalizeCatalogAppRow = (row = {}) => {
    const name = sanitize(row?.name);
    const pathValue = sanitize(row?.path);
    const appIdValue = sanitize(row?.appId);
    const launchType = pathValue ? 'path' : appIdValue ? 'startapp' : '';
    const launchCommand = pathValue || appIdValue;
    return {
        name,
        path: pathValue,
        appId: appIdValue,
        launchType,
        launchCommand: sanitize(launchCommand),
        source: sanitize(row?.source || 'scan')
    };
};

const scanInstalledApplicationsWindows = async () => {
    const script = `
$ErrorActionPreference = 'SilentlyContinue'
$script:apps = @()
$script:seen = New-Object 'System.Collections.Generic.HashSet[string]'
function Add-App([string]$name, [string]$path, [string]$appId, [string]$source) {
  if ([string]::IsNullOrWhiteSpace($name)) { return }
  $safeName = $name.Trim()
  $safePath = if ($path) { $path.Trim() } else { '' }
  $safeAppId = if ($appId) { $appId.Trim() } else { '' }
  $key = ($safeName.ToLower() + '|' + $safePath.ToLower() + '|' + $safeAppId.ToLower())
  if ($script:seen.Contains($key)) { return }
  [void]$script:seen.Add($key)
  $script:apps += [pscustomobject]@{
    name = $safeName
    path = $safePath
    appId = $safeAppId
    source = $source
  }
}

Get-StartApps | ForEach-Object {
  Add-App -name $_.Name -path '' -appId $_.AppID -source 'startapp'
}

try {
  $lnkRoots = @(
    (Join-Path $env:ProgramData 'Microsoft\\Windows\\Start Menu\\Programs'),
    (Join-Path $env:APPDATA 'Microsoft\\Windows\\Start Menu\\Programs')
  )
  $shell = New-Object -ComObject WScript.Shell
  foreach ($root in $lnkRoots) {
    if (-not (Test-Path $root)) { continue }
    Get-ChildItem -Path $root -Filter *.lnk -File -Recurse -ErrorAction SilentlyContinue | ForEach-Object {
      $shortcut = $null
      try { $shortcut = $shell.CreateShortcut($_.FullName) } catch { $shortcut = $null }
      if (-not $shortcut) { return }
      $target = ''
      try { $target = ($shortcut.TargetPath | Out-String).Trim() } catch { $target = '' }
      if ([string]::IsNullOrWhiteSpace($target)) { return }
      if (-not (Test-Path $target)) { return }
      $displayName = ''
      try { $displayName = [System.IO.Path]::GetFileNameWithoutExtension($_.Name) } catch { $displayName = '' }
      if ([string]::IsNullOrWhiteSpace($displayName)) { $displayName = $_.BaseName }
      Add-App -name $displayName -path $target -appId '' -source 'startmenu_lnk'
    }
  }
} catch {}

$roots = @(
  'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
)
foreach ($root in $roots) {
  Get-ItemProperty $root -ErrorAction SilentlyContinue | ForEach-Object {
    $n = $_.DisplayName
    if ([string]::IsNullOrWhiteSpace($n)) { return }
    $p = ''
    if ($_.DisplayIcon) {
      $icon = ($_.DisplayIcon -split ',')[0]
      if ($icon) { $p = $icon.Trim('"') }
    }
    if ([string]::IsNullOrWhiteSpace($p) -and $_.UninstallString) {
      $u = ($_.UninstallString | Out-String).Trim()
      $m = [regex]::Match($u, '"?([A-Za-z]:\\\\[^"]+?\\.exe)"?')
      if ($m.Success) { $p = $m.Groups[1].Value }
    }
    if ([string]::IsNullOrWhiteSpace($p) -and $_.InstallLocation) {
      $loc = $_.InstallLocation.Trim('"')
      if (Test-Path $loc) {
        $exe = Get-ChildItem -Path $loc -Filter *.exe -File -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($exe) { $p = $exe.FullName }
      }
    }
    Add-App -name $n -path $p -appId '' -source 'registry'
  }
}

[pscustomobject]@{
  ok = $true
  apps = $script:apps
} | ConvertTo-Json -Compress -Depth 5
`;
    const executed = await runPowerShell({ script, timeoutMs: 60_000 });
    if (!executed.ok) return { ok: false, error: sanitize(executed.stderr || executed.stdout || 'scan_failed'), apps: [] };
    const parsed = parseJsonFromText(executed.stdout);
    if (!parsed?.ok || !Array.isArray(parsed.apps)) return { ok: false, error: 'invalid_scan_output', apps: [] };
    return {
        ok: true,
        apps: parsed.apps
            .map((row) => normalizeCatalogAppRow(row))
            .filter((row) => Boolean(sanitize(row?.launchCommand)))
    };
};

export const loadInstalledApplicationsCatalog = async ({ onProgress, force = false }) => {
    const platform = sanitize(process.platform).toLowerCase();
    if (platform !== 'win32') return { ok: true, apps: [], source: 'unsupported_platform', scannedAt: new Date().toISOString() };
    const cachePath = getAppCatalogCachePath(platform);
    const legacyCachePath = getLegacyAppCatalogCachePath(platform);
    const now = Date.now();
    if (!force) {
        try {
            const raw = await fsPromises.readFile(cachePath, 'utf8');
            const parsed = JSON.parse(raw);
            const scannedAtMs = Number(parsed?.scannedAtMs || 0);
            const ageMs = now - scannedAtMs;
            if (Array.isArray(parsed?.apps) && ageMs >= 0 && ageMs <= APP_CATALOG_CACHE_MAX_AGE_MS) {
                const normalizedApps = parsed.apps
                    .map((row) => normalizeCatalogAppRow(row))
                    .filter((row) => Boolean(sanitize(row?.launchCommand)));
                onProgress?.({ type: 'phase', message: `Using cached installed app catalog (${normalizedApps.length} entries).` });
                return { ok: true, apps: normalizedApps, source: 'cache', scannedAt: sanitize(parsed?.scannedAt || ''), cachePath };
            }
        } catch {
            try {
                await fsPromises.access(cachePath);
            } catch {
                try {
                    await fsPromises.access(legacyCachePath);
                    await ensureDir(path.dirname(cachePath));
                    const legacyRaw = await fsPromises.readFile(legacyCachePath, 'utf8');
                    await fsPromises.writeFile(cachePath, legacyRaw, 'utf8');
                    onProgress?.({ type: 'phase', message: 'Migrated legacy installed app catalog cache path.' });
                } catch { /* ignore */ }
            }
        }
    }
    onProgress?.({ type: 'phase', message: 'Scanning installed applications for app catalog...' });
    const scanned = await scanInstalledApplicationsWindows();
    if (!scanned.ok) return { ok: false, apps: [], source: 'scan_failed', error: sanitize(scanned.error), cachePath };
    const payload = { scannedAt: new Date().toISOString(), scannedAtMs: now, platform, apps: scanned.apps };
    try {
        await ensureDir(path.dirname(cachePath));
        await fsPromises.writeFile(cachePath, JSON.stringify(payload, null, 2), 'utf8');
    } catch { /* ignore */ }
    onProgress?.({ type: 'phase', message: `Installed app catalog refreshed (${scanned.apps.length} entries).` });
    return { ok: true, apps: scanned.apps, source: 'scan', scannedAt: payload.scannedAt, cachePath };
};

export const refreshInstalledApplicationsCatalog = async ({ onProgress, force = true } = {}) => (
    loadInstalledApplicationsCatalog({ onProgress, force })
);

export const getInstalledApplicationsCatalogStatus = async () => {
    const platform = sanitize(process.platform).toLowerCase();
    const cachePath = getAppCatalogCachePath(platform);
    const legacyCachePath = getLegacyAppCatalogCachePath(platform);
    const now = Date.now();
    if (platform !== 'win32') {
        return { ok: true, platform, supported: false, exists: false, appCount: 0, scannedAt: '', ageMs: null, maxAgeMs: APP_CATALOG_CACHE_MAX_AGE_MS, stale: true, cachePath };
    }
    try {
        let resolvedCachePath = cachePath;
        let raw = '';
        try {
            raw = await fsPromises.readFile(cachePath, 'utf8');
        } catch {
            raw = await fsPromises.readFile(legacyCachePath, 'utf8');
            resolvedCachePath = legacyCachePath;
        }
        const parsed = JSON.parse(raw);
        const scannedAtMs = Number(parsed?.scannedAtMs || 0);
        const ageMs = scannedAtMs > 0 ? Math.max(0, now - scannedAtMs) : null;
        const appCount = Array.isArray(parsed?.apps) ? parsed.apps.length : 0;
        const stale = !Number.isFinite(ageMs) || ageMs == null || ageMs > APP_CATALOG_CACHE_MAX_AGE_MS;
        return { ok: true, platform, supported: true, exists: true, appCount, scannedAt: sanitize(parsed?.scannedAt || ''), ageMs, maxAgeMs: APP_CATALOG_CACHE_MAX_AGE_MS, stale, cachePath: resolvedCachePath };
    } catch {
        return { ok: true, platform, supported: true, exists: false, appCount: 0, scannedAt: '', ageMs: null, maxAgeMs: APP_CATALOG_CACHE_MAX_AGE_MS, stale: true, cachePath };
    }
};

export const normalizeAppToken = (value) => sanitize(value).toLowerCase().replace(/\.exe$/i, '').trim();

export const resolveApplicationTarget = async ({ appName, possiblePaths = [], keywords = [], catalog = [] }) => {
    const normalizedGoalName = normalizeAppToken(appName);
    const pathHints = possiblePaths.map((item) => sanitize(item)).filter(Boolean);
    const tokenSet = new Set([
        normalizedGoalName,
        ...keywords.map((item) => normalizeAppToken(item)),
        ...pathHints.map((item) => normalizeAppToken(path.basename(item)))
    ].filter(Boolean));
    if (pathHints.length > 0) {
        for (const maybePath of pathHints) {
            try {
                await fsPromises.access(maybePath);
                return { ok: true, resolvedName: sanitize(path.basename(maybePath)), launchCommand: sanitize(maybePath), launchType: 'path', source: 'ai_path_hint', confidence: 100 };
            } catch { /* continue */ }
        }
    }
    const rows = Array.isArray(catalog) ? catalog : [];
    let best = null;
    for (const row of rows) {
        const name = sanitize(row?.name);
        const appId = sanitize(row?.appId);
        const appPath = sanitize(row?.path || parseExeFromDisplayIcon(row?.displayIcon || ''));
        const launchCommand = sanitize(row?.launchCommand || appPath || appId);
        const launchType = sanitize(row?.launchType || (appPath ? 'path' : appId ? 'startapp' : ''));
        const source = sanitize(row?.source || 'catalog');
        const haystack = `${normalizeAppToken(name)} ${normalizeAppToken(appId)} ${normalizeAppToken(path.basename(appPath || ''))}`.trim();
        if (!haystack) continue;
        let score = 0;
        if (normalizedGoalName && normalizeAppToken(name) === normalizedGoalName) score += 140;
        if (normalizedGoalName && normalizeAppToken(path.basename(appPath || '')) === normalizedGoalName) score += 130;
        for (const token of tokenSet) {
            if (!token) continue;
            if (haystack.includes(token)) score += 30;
            if (normalizeAppToken(name).startsWith(token)) score += 10;
        }
        if (score <= 0) continue;
        if (!best || score > best.score) best = { score, name, appId, path: appPath, launchType, launchCommand, source };
    }
    if (!best) return { ok: false, error: 'application_resolve_failed' };
    const resolvedLaunchType = sanitize(best.launchType || (best.path ? 'path' : best.appId ? 'startapp' : ''));
    const resolvedLaunchCommand = sanitize(best.launchCommand || best.path || best.appId);
    if (!resolvedLaunchType || !resolvedLaunchCommand) return { ok: false, error: 'application_resolve_missing_launch_target' };
    return { ok: true, resolvedName: sanitize(best.name || appName), launchCommand: resolvedLaunchCommand, launchType: resolvedLaunchType, source: sanitize(best.source || 'catalog'), confidence: Number(best.score || 0) };
};

export const launchResolvedApplication = async (resolved = {}) => {
    const launchType = sanitize(resolved?.launchType).toLowerCase();
    const launchCommand = sanitize(resolved?.launchCommand);
    if (!launchCommand) return { ok: false, error: 'missing_launch_command' };
    const script = launchType === 'startapp'
        ? `Start-Process -FilePath "shell:AppsFolder\\${psLiteral(launchCommand)}" | Out-Null; [pscustomobject]@{ ok = $true } | ConvertTo-Json -Compress`
        : `Start-Process -FilePath '${psLiteral(launchCommand)}' | Out-Null; [pscustomobject]@{ ok = $true } | ConvertTo-Json -Compress`;
    const executed = await runPowerShell({ script, timeoutMs: 20_000 });
    if (!executed.ok) return { ok: false, error: sanitize(executed.stderr || executed.stdout || 'launch_failed') };
    return { ok: true };
};
