/**
 * 检查 sources.json 里的上游点播配置，生成「单仓」在线配置：
 *   docs/config.json  —— FongMi / 影视TV「设置 → 点播」直接可填的单仓配置
 *   docs/status.json  —— 每个源本次检查的状态（给面板和排查用）
 *   docs/index.html   —— 一页可读的状态面板
 *
 * 规则：按 sources.json 的顺序，选第一个能取到合法单仓配置的上游，
 * 把它的配置内容原样发布为 docs/config.json（不做多仓索引）。
 * 上游配置里以 ./ 或 ../ 开头的相对路径会先按「原配置地址」解析成绝对地址，
 * 否则搬到本仓库后会指向错误的位置。
 * 本次一个可用的都没有时，保留上一次的 docs/config.json。
 *
 * 只用 Node 内置能力（Node 20+），不引入依赖。
 * 用法：node scripts/update.mjs
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = path.join(ROOT, 'docs');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

/**
 * 内置直播只保留自建的「央视+卫视 蓝光」列表（docs/live.m3u）。
 * 该列表由下面的 buildLiveM3u() 每次从两个维护中的上游自动生成：
 *   - best-fan/iptv-sources 的 cn_all_status.m3u8：只取带 [1080] 标注的央视/卫视线路
 *   - Inliang/tvbox 的 live-fast.m3u：补齐 best-fan 缺失的卫视和 4K 版本
 * 其他频道全部不要；这份 m3u 只有「央视频道」「卫视频道」两个分组。
 */
const CURATED_LIVES = [
  {
    name: '蓝光·央视+卫视',
    url: 'https://e-lites.github.io/my-fongmi/live.m3u',
    ua: 'okhttp/3.8.1',
    timeout: 20,
    epg: 'https://epg.112114.xyz/?ch={name}&date={date}',
  },
];

const LIVE_SOURCES = {
  bestfan: 'https://cdn.jsdelivr.net/gh/best-fan/iptv-sources@main/cn_all_status.m3u8',
  inliang: 'https://cdn.jsdelivr.net/gh/Inliang/tvbox@main/lib/live-fast.m3u',
};

// best-fan 里广东卫视没有 1080 标注，这两条是 2026-12-22 实测能用的高码率线路。
const LIVE_ADDONS = {
  '广东卫视': [
    'http://120.238.94.82:9901/tsfile/live/1009_1.m3u8',
    'http://hmfs.f3322.net:3388/hls/11/index.m3u8',
  ],
};

const CCTV_ORDER = ['CCTV1', 'CCTV2', 'CCTV3', 'CCTV4', 'CCTV5', 'CCTV6', 'CCTV7', 'CCTV8', 'CCTV9',
  'CCTV10', 'CCTV11', 'CCTV12', 'CCTV13', 'CCTV14', 'CCTV15', 'CCTV16', 'CCTV17', 'CCTV5+', 'CCTV4K', 'CCTV8K'];
const SATELLITE_ORDER = ['北京卫视', '湖南卫视', '浙江卫视', '江苏卫视', '东方卫视', '广东卫视', '深圳卫视',
  '安徽卫视', '山东卫视', '天津卫视', '四川卫视', '湖北卫视', '河北卫视', '河南卫视', '江西卫视', '东南卫视',
  '黑龙江卫视', '辽宁卫视', '吉林卫视', '云南卫视', '贵州卫视', '重庆卫视', '陕西卫视', '甘肃卫视',
  '宁夏卫视', '青海卫视', '新疆卫视', '西藏卫视', '广西卫视', '山西卫视', '海南卫视', '内蒙古卫视',
  '三沙卫视', '兵团卫视', '延边卫视', '厦门卫视', '海峡卫视', '大湾区卫视', '农林卫视', '安多卫视',
  '康巴卫视', '星空卫视', '少儿卫视', '珠江卫视', '南方卫视', '上海卫视', '福建海峡卫视', '内蒙古蒙语卫视'];

// 轻量版点播配置默认没有豆瓣；把它补回来。脚本和依赖（dual.js / catvod.js）
// 都放在本仓库 docs/douban 下，由 GitHub Pages 托管，不依赖第三方 CDN。
const DOUBAN_SITE = {
  key: 'drpy_js_豆瓣',
  name: '搜索 • 豆瓣',
  type: 3,
  api: 'https://e-lites.github.io/my-fongmi/douban/js/douban.js',
  searchable: 1,
  quickSearch: 0,
  changeable: 0,
};

function parseM3uEntries(text) {
  const out = [];
  let meta = '';
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#EXTINF')) { meta = line; continue; }
    if (line.startsWith('#')) continue;
    if (meta && /^https?:\/\//i.test(line)) { out.push({ meta, url: line }); meta = ''; }
  }
  return out;
}

function attrOf(extinf, key) {
  const m = extinf.match(new RegExp('(?:^|\\s)' + key + '="([^"]*)"'));
  return m ? m[1] : '';
}

function normalizeLiveName(raw) {
  let n = String(raw || '').replace(/\s+/g, '').trim();
  if (!n || n.includes('\uFFFD')) return '';
  if (/^CCTV/i.test(n)) {
    let m = n.match(/^CCTV-?(\d+\+?)$/i);
    if (m) return 'CCTV' + m[1];
    m = n.match(/^CCTV-?(4K|8K)$/i);
    if (m) return 'CCTV' + m[1].toUpperCase();
    return '';
  }
  return n;
}

function isSatelliteName(n) {
  return /^[\u4e00-\u9fff]{2,8}卫视$/.test(n) || n === '海峡卫视';
}

/**
 * 生成只含央视 + 卫视（优先 1080p 标注线路）的 M3U。
 */
function buildLiveM3u(bestfanText, inliangText) {
  const channels = new Map();
  const add = (group, name, url) => {
    if (!group || !name || !url) return;
    const key = group + '|' + name;
    let ch = channels.get(key);
    if (!ch) { ch = { group, name, urls: [] }; channels.set(key, ch); }
    if (!ch.urls.includes(url)) ch.urls.push(url);
  };

  // 1) best-fan：只要 [1080]（含少数 [2160]）标注的央视/卫视线路。
  for (const e of parseM3uEntries(bestfanText)) {
    const group = attrOf(e.meta, 'group-title');
    if (group !== '央视频道' && group !== '卫视频道') continue;
    if (!/\[(?:1080|2160|4K|8K)\]/i.test(attrOf(e.meta, 'tvg-name'))) continue;
    const name = normalizeLiveName(e.meta.substring(e.meta.lastIndexOf(',') + 1));
    if (!name) continue;
    if (group === '央视频道' && !CCTV_ORDER.includes(name)) continue;
    if (group === '卫视频道' && !isSatelliteName(name)) continue;
    add(group, name, e.url);
  }

  // 2) Inliang 流畅优选：补齐 best-fan 没覆盖到的卫视（北京卫视、三沙卫视和扩展卫视等）。
  for (const e of parseM3uEntries(inliangText)) {
    const group = attrOf(e.meta, 'group-title');
    const raw = e.meta.substring(e.meta.lastIndexOf(',') + 1).trim();
    if (group === '卫视频道') {
      const name = normalizeLiveName(raw);
      if (!name || !isSatelliteName(name)) continue;
      // 这两个台在 Inliang 列表里只有一条已经超时的线路，先不要放进“全套”里凑数。
      if (name === '海峡卫视' || name === '星空卫视') continue;
      if (LIVE_ADDONS[name]) continue; // 用下面实测指定的线路
      if (channels.has('卫视频道|' + name)) continue; // 已有 best-fan 的 1080 线路就不再混入
      add('卫视频道', name, e.url);
    } else if (group === '4K超清') {
      let name = '';
      let target = '卫视频道';
      if (/^CCTV44K$/i.test(raw)) { name = 'CCTV4K'; target = '央视频道'; }
      else if (/^CCTV88K$/i.test(raw)) { name = 'CCTV8K'; target = '央视频道'; }
      else if (/^(?:东方|北京|江苏|浙江|湖南)卫视4K$/.test(raw)) {
        if (raw === '湖南卫视4K') continue; // 2026-12-22 实测这个 302 没有 Location，暂不放
        name = raw.replace(/4K$/, '');
      }
      if (!name) continue;
      add(target, name, e.url);
    }
  }

  // 3) 个别台的补位线路（实测可用、码率较高）。
  for (const [name, urls] of Object.entries(LIVE_ADDONS)) for (const url of urls) add('卫视频道', name, url);

  const cctv = [];
  const sat = [];
  for (const ch of channels.values()) (ch.group === '央视频道' ? cctv : sat).push(ch);
  cctv.sort((a, b) => CCTV_ORDER.indexOf(a.name) - CCTV_ORDER.indexOf(b.name));
  sat.sort((a, b) => {
    const ia = SATELLITE_ORDER.indexOf(a.name); const ib = SATELLITE_ORDER.indexOf(b.name);
    if (ia !== ib) return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
    return a.name.localeCompare(b.name);
  });
  const ordered = cctv.concat(sat);
  const lines = ['#EXTM3U'];
  let urlCount = 0;
  for (const ch of ordered) {
    for (const url of ch.urls) {
      lines.push(`#EXTINF:-1 tvg-name="${ch.name}" group-title="${ch.group}",${ch.name}`);
      lines.push(url);
      urlCount++;
    }
  }
  return { text: lines.join('\n') + '\n', channels: ordered.length, urls: urlCount, cctv: cctv.length, sat: sat.length };
}

async function fetchText(url, ms = 20000) {
  const t0 = Date.now();
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      headers: { 'User-Agent': UA, Accept: '*/*' },
      signal: AbortSignal.timeout(ms),
    });
    const buf = Buffer.from(await res.arrayBuffer());
    return { ok: res.ok, status: res.status, ms: Date.now() - t0, bytes: buf.length, text: buf.toString('utf8') };
  } catch (e) {
    return { ok: false, status: 0, ms: Date.now() - t0, error: String((e && e.cause && e.cause.code) || (e && e.message) || e) };
  }
}

function parseConfig(text) {
  try {
    const j = JSON.parse(String(text).replace(/^\uFEFF/, '').trim());
    return j && typeof j === 'object' && !Array.isArray(j) ? j : null;
  } catch (_) {
    return null;
  }
}

function countSites(j) {
  if (!j) return null;
  return {
    sites: Array.isArray(j.sites) ? j.sites.length : undefined,
    lives: Array.isArray(j.lives) ? j.lives.length : undefined,
    hasSpider: typeof j.spider === 'string' && j.spider.length > 0,
  };
}

/**
 * 把配置里以 ./ 或 ../ 开头的相对地址按源配置地址补全。
 * FongMi 自己会对「配置地址」做这一步；我们把内容搬到自己的 Pages 上后，
 * 必须在这里先按原始地址补全，否则 ./jar/spider.jar 之类会 404。
 */
function resolveValue(node, baseUrl, counter) {
  if (typeof node === 'string') {
    if (node.startsWith('./') || node.startsWith('../')) {
      try {
        const out = new URL(node, baseUrl).href;
        if (counter) counter.n++;
        return out;
      } catch (_) {
        return node;
      }
    }
    return node;
  }
  if (Array.isArray(node)) return node.map((x) => resolveValue(x, baseUrl, counter));
  if (node && typeof node === 'object') {
    const out = {};
    for (const k of Object.keys(node)) out[k] = resolveValue(node[k], baseUrl, counter);
    return out;
  }
  return node;
}

async function repoInfo(repo) {
  if (!repo) return null;
  const r = await fetchText('https://api.github.com/repos/' + repo, 12000);
  if (!r.ok) return null;
  try {
    const j = JSON.parse(r.text);
    return { pushedAt: j.pushed_at || '', stars: j.stargazers_count || 0, archived: !!j.archived };
  } catch (_) {
    return null;
  }
}

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildHtml(status) {
  const sel = status.selected;
  const rows = status.sources.map((s) => {
    const state = s.selected ? '⭐ 当前发布' : (s.ok ? '✅ 可用（备用）' : '❌ 获取失败');
    const detail = s.ok
      ? `${s.sites != null ? s.sites + ' 个站点' : (s.kind || '已获取')}${s.lives ? ' · ' + s.lives + ' 组直播' : ''} · ${s.bytes} B · ${s.ms} ms`
      : (s.error || ('HTTP ' + s.status));
    const pushed = s.upstreamPushedAt ? String(s.upstreamPushedAt).slice(0, 10) : '—';
    const name = s.repo ? `<a href="https://github.com/${esc(s.repo)}">${esc(s.name)}</a>` : esc(s.name);
    return `<tr><td>${state}</td><td>${name}<div class="sub">${esc(s.note || '')}</div></td><td>${esc(detail)}</td><td>${esc(pushed)}</td></tr>`;
  }).join('\n');

  const current = sel
    ? `<b>当前发布的单仓配置来自：</b>${esc(sel.name)} · ${sel.sites} 个站点${sel.lives ? ' · ' + sel.lives + ' 组直播' : ''}<br><span class="muted">原始配置地址：<code>${esc(sel.url)}</code></span>`
    : '<b>本次没有取到可用的上游，暂时保留上一次发布的 config.json。</b>';

  return `<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>FongMi 在线配置状态</title>
<style>
  body{font-family:system-ui,"Microsoft YaHei",sans-serif;max-width:980px;margin:32px auto;padding:0 16px;line-height:1.6;color:#222}
  h1{font-size:22px} code{background:#f2f3f5;padding:2px 6px;border-radius:4px}
  table{border-collapse:collapse;width:100%;font-size:14px}
  th,td{border-bottom:1px solid #e3e5e8;padding:10px 8px;text-align:left;vertical-align:top}
  .sub{color:#777;font-size:12px;margin-top:2px}
  .muted{color:#777;font-size:13px}
  .box{background:#f8f9fa;border:1px solid #e3e5e8;border-radius:8px;padding:12px 16px;margin:16px 0}
</style>
<h1>📺 我的 FongMi 在线配置（单仓）</h1>
<p class="muted">生成于 ${esc(status.generatedAt)}（UTC） · ${status.okCount}/${status.total} 个上游本次可访问</p>
<div class="box">
  <b>FongMi 里填的地址（设置 → 点播）：</b><br>
  <code>https://&lt;你的用户名&gt;.github.io/&lt;仓库名&gt;/config.json</code><br>
  <span class="muted">本页同目录的 <a href="./config.json">config.json</a> 就是普通的单仓配置（带 <code>sites</code>），不是多仓索引。</span>
</div>
<div class="box">${current}</div>
<table>
<thead><tr><th>状态</th><th>上游（点名字去 GitHub）</th><th>本次检查</th><th>上游最后提交</th></tr></thead>
<tbody>
${rows}
</tbody>
</table>
<p class="muted">规则：按 sources.json 的顺序取第一个可访问的上游，把它的单仓配置发布为 config.json；它挂了会自动切到下一个可用的，全都取不到时保留上一版。
这里只检测“配置能不能取到、是不是合法 JSON”，不代表其中的影片一定能播放；失效的站点由上游维护者处理。
本仓库每 6 小时自动巡检一次。</p>
</html>`;
}

async function main() {
  const cfg = JSON.parse(await fs.readFile(path.join(ROOT, 'sources.json'), 'utf8'));
  await fs.mkdir(DOCS, { recursive: true });

  const sources = [];
  let chosen = null;

  for (const s of cfg.sources) {
    const attempts = [];
    let best = null;
    for (const u of [s.url, ...(s.alt || [])]) {
      const r = await fetchText(u);
      attempts.push({ url: u, ok: r.ok, status: r.status, ms: r.ms, bytes: r.bytes || 0, ...(r.error ? { error: r.error } : {}) });
      if (r.ok && r.text && r.text.length > 200 && !/^\s*</.test(r.text)) {
        best = { ...r, url: u };
        break;
      }
    }

    const parsed = best ? parseConfig(best.text) : null;
    const isSingle = !!(parsed && Array.isArray(parsed.sites) && parsed.sites.length > 0);
    const info = await repoInfo(s.repo);
    const count = isSingle ? countSites(parsed) : {};

    const entry = {
      id: s.id,
      name: s.name,
      url: s.url,
      alt: s.alt || [],
      repo: s.repo || '',
      note: s.note || '',
      ok: !!best,
      single: isSingle,
      selected: false,
      checkedAt: new Date().toISOString(),
      status: best ? best.status : (attempts[0] && attempts[0].status) || 0,
      ms: best ? best.ms : undefined,
      bytes: best ? best.bytes : undefined,
      kind: isSingle ? 'config' : (best ? (parsed ? 'not-single-config' : 'not-json') : undefined),
      sites: count.sites,
      lives: count.lives,
      hasSpider: count.hasSpider,
      error: best ? undefined : ((attempts.find((a) => a.error) || attempts[0] || {}).error || 'bad response'),
      attempts,
      upstreamPushedAt: info ? info.pushedAt : undefined,
      upstreamStars: info ? info.stars : undefined,
      upstreamArchived: info ? info.archived : undefined,
    };
    sources.push(entry);

    if (isSingle && !chosen) {
      entry.selected = true;
      chosen = { entry, parsed, sourceUrl: best.url };
      console.log(`SELECT ${s.id}  ${best.status} ${best.bytes}B  sites=${entry.sites} lives=${entry.lives || 0}`);
    } else if (best) {
      console.log(`OK     ${s.id.padEnd(18)} ${best.status} ${best.bytes}B ${entry.sites != null ? 'sites=' + entry.sites : entry.kind}`);
    } else {
      console.log(`FAIL   ${s.id.padEnd(18)} ${entry.error}`);
    }
  }

  if (chosen) {
    const counter = { n: 0 };
    const normalized = resolveValue(chosen.parsed, chosen.sourceUrl, counter);
    // 轻量版上游没有豆瓣：补上豆瓣站点（已有时不重复加）。
    if (Array.isArray(normalized.sites) && !normalized.sites.some((s) => /豆瓣/.test(s.name || '') || s.key === DOUBAN_SITE.key)) {
      normalized.sites.push(DOUBAN_SITE);
      console.log('已补上豆瓣站点：' + DOUBAN_SITE.name);
    }
    // 直播源统一用实测可用的那一组（见 CURATED_LIVES），不再沿用上游的失效默认项。
    normalized.lives = CURATED_LIVES;
    chosen.entry.lives = CURATED_LIVES.length;
    chosen.entry.livesOverridden = true;
    const left = JSON.stringify(normalized).match(/"\.\.?\//g);
    await fs.writeFile(path.join(DOCS, 'config.json'), JSON.stringify(normalized, null, 2) + '\n', 'utf8');
    console.log(`config.json ← ${chosen.entry.name}（${chosen.entry.sites} 站），已把 ${counter.n} 处相对路径按原地址补全` + (left ? `，仍有 ${left.length} 处未补全` : ''));
    console.log(`内置直播已换成 ${CURATED_LIVES.length} 个实测源：${CURATED_LIVES.map((x) => x.name).join(' / ')}`);
  } else {
    console.error('本次没有可用的单仓上游；保留上一次的 docs/config.json（如果存在）。');
  }

  // 直播列表现在用人工逐条测速后的精选版 docs/live.m3u。
  // 它已经存在时不再从上游自动覆盖，避免上游刷新把刚刚淘汰的慢线路又带回来。
  let liveStats = null;
  const hasCuratedLive = await fs.access(path.join(DOCS, 'live.m3u')).then(() => true, () => false);
  if (hasCuratedLive) console.log('保留测速精选的 docs/live.m3u（不自动覆盖）');
  else try {
    const [bf, il] = await Promise.all([fetchText(LIVE_SOURCES.bestfan), fetchText(LIVE_SOURCES.inliang)]);
    if (bf.ok && il.ok) {
      const live = buildLiveM3u(bf.text, il.text);
      if (live.cctv >= 15 && live.sat >= 25) {
        await fs.writeFile(path.join(DOCS, 'live.m3u'), live.text, 'utf8');
        liveStats = {
          updatedAt: new Date().toISOString(),
          channels: live.channels,
          urls: live.urls,
          cctv: live.cctv,
          satellite: live.sat,
        };
        console.log(`live.m3u ← 央视 ${live.cctv} 个 / 卫视 ${live.sat} 个，共 ${live.urls} 条线路（仅保留这两个分组）`);
      } else {
        console.error(`live.m3u 生成结果过少（央视 ${live.cctv} / 卫视 ${live.sat}），保留上一版。`);
      }
    } else {
      console.error(`live.m3u 上游获取失败：bestfan=${bf.status || bf.error} inliang=${il.status || il.error}，保留上一版。`);
    }
  } catch (e) {
    console.error('live.m3u 生成异常，保留上一版：' + e.message);
  }

  const selected = chosen
    ? { id: chosen.entry.id, name: chosen.entry.name, url: chosen.sourceUrl, repo: chosen.entry.repo, sites: chosen.entry.sites, lives: chosen.entry.lives || 0 }
    : null;

  const status = {
    generatedAt: new Date().toISOString(),
    mode: 'single',
    total: sources.length,
    okCount: sources.filter((s) => s.ok).length,
    selected,
    live: liveStats,
    sources,
  };

  await fs.writeFile(path.join(DOCS, 'status.json'), JSON.stringify(status, null, 2) + '\n', 'utf8');
  await fs.writeFile(path.join(DOCS, 'index.html'), buildHtml(status), 'utf8');
  console.log(`完成：${status.okCount}/${status.total} 个上游可访问；单仓 config.json ${chosen ? '已更新' : '未更新（保留上一版）'}。`);
}

main().catch((e) => { console.error(e); process.exit(1); });
