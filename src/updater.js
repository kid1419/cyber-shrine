const https = require('https');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const REPO_OWNER = 'kid1419';
const REPO_NAME = 'cyber-shrine';
const REPO_URL = `https://github.com/${REPO_OWNER}/${REPO_NAME}`;
const RELEASES_PAGE = `${REPO_URL}/releases`;
const RELEASES_API = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases/latest`;
const RAW_PKG_URL = `https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/main/package.json`;

function normalizeVersion(raw) {
  if (typeof raw !== 'string') return '0.0.0';
  return raw.trim().replace(/^[vV]+/, '').split('-')[0].trim() || '0.0.0';
}

function compareSemver(a, b) {
  const pa = normalizeVersion(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = normalizeVersion(b).split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(3, pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

function fetchJson(url, userAgent, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        headers: {
          'User-Agent': userAgent,
          Accept: 'application/vnd.github+json'
        },
        timeout: timeoutMs
      },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => { body += chunk; });
        res.on('end', () => {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            try {
              resolve({ status: res.statusCode, data: JSON.parse(body) });
            } catch (err) {
              reject(new Error(`解析更新数据失败: ${err.message}`));
            }
          } else {
            const e = new Error(`HTTP ${res.statusCode}`);
            e.statusCode = res.statusCode;
            reject(e);
          }
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('连接 GitHub 超时'));
    });
    req.on('error', reject);
  });
}

async function checkForUpdates(currentVersion) {
  const cur = normalizeVersion(currentVersion);
  const ua = `cyber-shrine/${cur}`;

  try {
    const res = await fetchJson(RELEASES_API, ua, 10000);
    const d = res.data || {};
    const latest = normalizeVersion(d.tag_name || d.name || cur);
    const assets = Array.isArray(d.assets) ? d.assets : [];
    const exeAsset = assets.find((a) => a && typeof a.name === 'string' && a.name.toLowerCase().endsWith('.exe'));
    return {
      ok: true,
      currentVersion: cur,
      latestVersion: latest,
      hasUpdate: compareSemver(latest, cur) > 0,
      releaseUrl: d.html_url || RELEASES_PAGE,
      downloadUrl: exeAsset ? exeAsset.browser_download_url : (d.html_url || RELEASES_PAGE),
      releaseName: d.name || `v${latest}`,
      releaseNotes: typeof d.body === 'string' ? d.body.trim().slice(0, 1200) : '',
      publishedAt: d.published_at || '',
      source: 'github-release'
    };
  } catch (apiErr) {
    // Fallback to raw package.json on GitHub rate limit / missing release (403/404)
    if (apiErr.statusCode === 403 || apiErr.statusCode === 404) {
      try {
        const rawRes = await fetchJson(`${RAW_PKG_URL}?t=${Date.now()}`, ua, 10000);
        const latest = normalizeVersion(rawRes.data && rawRes.data.version ? rawRes.data.version : cur);
        return {
          ok: true,
          currentVersion: cur,
          latestVersion: latest,
          hasUpdate: compareSemver(latest, cur) > 0,
          releaseUrl: RELEASES_PAGE,
          downloadUrl: RELEASES_PAGE,
          releaseName: `v${latest}`,
          releaseNotes: '',
          publishedAt: '',
          source: 'github-raw'
        };
      } catch (rawErr) {
        return {
          ok: false,
          currentVersion: cur,
          releaseUrl: RELEASES_PAGE,
          error: `检查更新失败：${rawErr.message}`
        };
      }
    }
    return {
      ok: false,
      currentVersion: cur,
      releaseUrl: RELEASES_PAGE,
      error: `无法连接 GitHub：${apiErr.message}`
    };
  }
}

function runCmd(cmd, args, cwd, timeoutMs = 120000) {
  return new Promise((resolve) => {
    execFile(cmd, args, { cwd, windowsHide: true, timeout: timeoutMs }, (err, stdout, stderr) => {
      resolve({
        ok: !err,
        stdout: String(stdout || '').trim(),
        stderr: String(stderr || '').trim(),
        error: err ? err.message : ''
      });
    });
  });
}

async function applyOnlineUpdate(rootDir) {
  const gitDir = path.join(rootDir, '.git');
  if (!fs.existsSync(gitDir)) {
    return {
      ok: false,
      needsManualDownload: true,
      releaseUrl: RELEASES_PAGE,
      error: '当前目录不是 Git 仓库，请前往 GitHub 发布页下载最新版。'
    };
  }

  const beforeRes = await runCmd('git', ['rev-parse', '--short', 'HEAD'], rootDir, 15000);
  const beforeHash = beforeRes.ok ? beforeRes.stdout : '';

  const fetchRes = await runCmd('git', ['fetch', 'origin', 'main', '--tags'], rootDir, 60000);
  if (!fetchRes.ok) {
    return {
      ok: false,
      releaseUrl: RELEASES_PAGE,
      error: `拉取远端版本信息失败：${fetchRes.stderr || fetchRes.error}`
    };
  }

  // Protect tracked local edits (ignore untracked backups like assets/raw_*)
  const dirtyRes = await runCmd('git', ['status', '--porcelain', '--untracked-files=no'], rootDir, 15000);
  if (!dirtyRes.ok) {
    return {
      ok: false,
      error: `无法检查本地仓库状态：${dirtyRes.stderr || dirtyRes.error}`
    };
  }
  if (dirtyRes.stdout.length > 0) {
    return {
      ok: false,
      dirty: true,
      error: '检测到本地有未提交的源码改动，已中止自动拉取以保护你的修改。'
    };
  }

  const pullRes = await runCmd('git', ['pull', '--ff-only', 'origin', 'main'], rootDir, 90000);
  if (!pullRes.ok) {
    return {
      ok: false,
      releaseUrl: RELEASES_PAGE,
      error: `更新合并失败：${pullRes.stderr || pullRes.error}`
    };
  }

  const afterRes = await runCmd('git', ['rev-parse', '--short', 'HEAD'], rootDir, 15000);
  const afterHash = afterRes.ok ? afterRes.stdout : '';
  const updated = Boolean(beforeHash && afterHash && beforeHash !== afterHash);

  if (updated) {
    const diffRes = await runCmd('git', ['diff', '--name-only', beforeHash, afterHash], rootDir, 15000);
    const changed = diffRes.ok ? diffRes.stdout.split(/\r?\n/).filter(Boolean) : [];

    if (changed.some((f) => f.startsWith('desktop-bridge/'))) {
      await runCmd('dotnet', ['build', 'desktop-bridge/DesktopBridge.csproj', '-c', 'Release'], rootDir, 120000);
    }
    if (changed.includes('package.json') || changed.includes('package-lock.json')) {
      const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
      await runCmd(npmCmd, ['install', '--no-audit', '--no-fund'], rootDir, 180000);
    }
  }

  return {
    ok: true,
    updated,
    beforeHash,
    afterHash,
    restartedRecommended: updated,
    releaseUrl: RELEASES_PAGE,
    message: updated ? `已更新至最新代码（${beforeHash} → ${afterHash}），即将自动重启…` : '当前代码已是最新版，无需重启。'
  };
}

module.exports = {
  REPO_OWNER,
  REPO_NAME,
  REPO_URL,
  RELEASES_PAGE,
  RELEASES_API,
  RAW_PKG_URL,
  normalizeVersion,
  compareSemver,
  checkForUpdates,
  applyOnlineUpdate
};
