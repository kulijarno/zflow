import { CHAINS, fmtAmt, fmtUsd, iso, short, trace } from './analyze.js';
import { followTrail } from './trail.js';
import { mountTrail } from './trail-ui.js';
import { fetchHoldings } from './holdings.js';

const IN = '#34D6A0', OUT = '#FF6B7A', INK = '#E7EBF1';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function shape(cat, x, y, r, dir) {
  const stroke = dir === 'in' ? IN : OUT;
  const fill = cat === 'mixer' ? 'rgba(155,120,255,.2)' : cat === 'exchange' ? 'rgba(255,107,122,.2)' : cat === 'bridge' ? 'rgba(52,214,160,.16)' : cat === 'flagged' ? 'rgba(229,72,77,.2)' : 'transparent';
  const a = `fill="${fill}" stroke="${stroke}"`;
  if (cat === 'mixer') {
    const pts = Array.from({ length: 6 }, (_, i) => { const ang = (Math.PI / 3) * i - Math.PI / 6; return `${(x + r * Math.cos(ang)).toFixed(1)},${(y + r * Math.sin(ang)).toFixed(1)}`; }).join(' ');
    return `<polygon points="${pts}" ${a} stroke-width="3" stroke-dasharray="4 3"/>`;
  }
  if (cat === 'exchange') return `<rect x="${x - r * 0.9}" y="${y - r * 0.9}" width="${r * 1.8}" height="${r * 1.8}" rx="4" ${a} stroke-width="2"/>`;
  if (cat === 'bridge') return `<polygon points="${x},${y - r} ${x + r},${y} ${x},${y + r} ${x - r},${y}" ${a} stroke-width="2"/>`;
  if (cat === 'flagged') return `<circle cx="${x}" cy="${y}" r="${r}" ${a} stroke-width="2"/><circle cx="${x}" cy="${y}" r="${r + 4}" fill="none" stroke="${stroke}" stroke-width="1.5" opacity=".7"/>`;
  if (cat === 'contract') return `<rect x="${x - r}" y="${y - r}" width="${r * 2}" height="${r * 2}" rx="${r * 0.35}" ${a} stroke-width="2"/>`;
  return `<circle cx="${x}" cy="${y}" r="${r}" ${a} stroke-width="2"/>`;
}

function chart(res) {
  const cps = res.cps || [];
  const ins = cps.filter((c) => c.usdIn > 0 || c.in > 0).sort((a, b) => (b.usdIn || 0) - (a.usdIn || 0)).slice(0, 6);
  const outs = cps.filter((c) => c.usdOut > 0 || c.out > 0).sort((a, b) => (b.usdOut || 0) - (a.usdOut || 0)).slice(0, 6);
  const maxIn = Math.max(1, ...ins.map((c) => c.usdIn || 0));
  const maxOut = Math.max(1, ...outs.map((c) => c.usdOut || 0));
  const W = 1000, H = 600, cx = 500, cy = H / 2;
  const place = (list, side, max) => list.map((c, i) => {
    const k = Math.ceil((i + 1) / 2);
    const y = cy + (i % 2 === 0 ? -1 : 1) * k * 74;
    const usd = side === 'in' ? c.usdIn || 0 : c.usdOut || 0;
    return { x: side === 'in' ? 285 : W - 285, y, r: 14 + 26 * Math.sqrt(usd / max), usd, c, side };
  });
  const left = place(ins, 'in', maxIn), right = place(outs, 'out', maxOut);
  const edge = (n, max) => {
    const sign = n.side === 'in' ? 1 : -1;
    const x1 = cx + sign * -46, y1 = cy, ex = n.x + sign * (n.r + 6);
    const w = 1.5 + 9 * Math.sqrt(n.usd / max);
    return `<path d="M${x1},${y1} C${x1 + sign * 110},${y1} ${ex - sign * 110},${n.y} ${ex},${n.y}" fill="none" stroke="${n.side === 'in' ? IN : OUT}" stroke-width="${w.toFixed(1)}" stroke-linecap="round" opacity=".55"/>`;
  };
  const node = (n) => {
    const cat = n.c.label?.category || 'eoa';
    const raw = n.c.label?.label ? String(n.c.label.label).replace(/\s*[.…]+$/, '') : short(n.c.addr);
    const label = raw.length > 23 ? raw.slice(0, 22) + '…' : raw;
    const tx = `${fmtUsd(n.usd) || ''} ${n.side === 'in' ? 'in' : 'out'}`.trim();
    const anchor = n.side === 'in' ? 'end' : 'start';
    const lx = n.side === 'in' ? n.x - n.r - 10 : n.x + n.r + 10;
    return `<g><title>${esc(raw)}\n${esc(n.c.addr)}\n${esc(tx)} · ${n.c.count} transfers</title>${shape(cat, n.x, n.y, n.r, n.side)}
      <text x="${lx}" y="${n.y - 3}" text-anchor="${anchor}" font-size="13" font-weight="600" fill="${INK}">${esc(label)}</text>
      <text x="${lx}" y="${n.y + 13}" text-anchor="${anchor}" font-size="12" fill="${n.side === 'in' ? IN : OUT}">${esc(tx)}</text></g>`;
  };
  const svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Money flow between the address and its counterparties">
    ${left.map((n) => edge(n, maxIn)).join('')}${right.map((n) => edge(n, maxOut)).join('')}
    ${left.map(node).join('')}${right.map(node).join('')}
    <circle cx="${cx}" cy="${cy}" r="52" fill="#1A1A1A"/>
    <text x="${cx}" y="${cy - 4}" text-anchor="middle" font-size="12" fill="#FAF6EF" font-weight="600">${esc(res.addr.slice(0, 6))}…${esc(res.addr.slice(-4))}</text>
    <text x="${cx}" y="${cy + 13}" text-anchor="middle" font-size="11" fill="#C9BFB2">${esc(res.role)}</text></svg>`;
  return `<div class="chartwrap"><div class="chart">${svg}</div></div>
    <p class="pan">Swipe the chart sideways to see every address.</p>
    <div class="legend">
      <span><i class="dot" style="background:${IN}"></i> money in</span>
      <span><i class="dot" style="background:${OUT}"></i> money out</span>
      <span><i class="sh circle"></i> wallet</span><span><i class="sh square"></i> exchange</span>
      <span><i class="sh diamond"></i> bridge</span><span><i class="sh hex"></i> mixer</span>
      <span><i class="sh ring"></i> tagged / sanctioned</span></div>`;
}

function holdHtmlOf(hold) {
  if (!hold) return '';
  if (!hold.assets.length) return `<section class="trailcard"><div class="card-h"><h2>What this wallet holds now</h2></div><p class="r-lede">${esc(hold.note)}</p></section>`;
  const rows = hold.assets.slice(0, 12).map((a) => {
    const share = hold.totalUsd > 0 && a.usd ? (a.usd / hold.totalUsd) * 100 : 0;
    return `<div class="hrow"><span class="hsym">${esc(a.symbol)}</span><span class="hamt">${esc(fmtAmt(a.amount, ''))}</span>
      <span class="hbar"><i style="width:${Math.max(0, Math.min(100, share)).toFixed(0)}%"></i></span>
      <span class="husd">${a.priced ? esc(fmtUsd(a.usd) || '—') : 'no price'}</span>
      <span class="hshare">${a.priced ? Math.round(share) + '%' : ''}</span></div>`;
  }).join('');
  return `<section class="trailcard"><div class="card-h"><h2>What this wallet holds now</h2><span class="sub">${hold.totalUsd > 0 ? esc(fmtUsd(hold.totalUsd)) + ' priced' : 'no priced balance'}${hold.unpriced ? ' · ' + hold.unpriced + ' unpriced' : ''}</span></div>
    <div class="hlist">${rows}</div>
    <p class="trailfoot">${esc(hold.note)} Source: ${esc(hold.source)}. Tokens this page cannot price are listed with their amount and marked "no price"; no value is invented for them.</p></section>`;
}

function render(res) {
  const inUsd = Object.values(res.totals).reduce((s, t) => s + t.usdIn, 0);
  const outUsd = Object.values(res.totals).reduce((s, t) => s + t.usdOut, 0);
  const findings = res.findings.map((f) => `<article class="card ${f.conf}">
      <header><h3>${esc(f.title)}</h3><span class="badge ${f.conf}">${f.conf}</span></header>
      <p>${esc(f.summary)}</p>
      ${f.evidence?.length ? `<div class="ev">${f.evidence.map((e) => `<div><span class="mono">${esc(iso(e.ts))}</span><span class="sep">·</span>${esc(fmtAmt(e.amount, e.asset))}${e.usd ? ` <b class="${e.dir}">${esc(fmtUsd(e.usd))}</b>` : ''}<span class="sep">·</span>${esc(short(e.cp))}${e.cpLabel ? ' ' + esc(e.cpLabel) : ''}${e.note ? ' · ' + esc(e.note) : ''}<span class="sep">·</span><a href="${CHAINS[res.chain].ui}${CHAINS[res.chain].txPath || '/tx/'}${esc(e.tx)}" target="_blank" rel="noreferrer">tx</a></div>`).join('')}</div>` : ''}
    </article>`).join('');
  const rows = [...res.cps].sort((a, b) => (b.usdIn + b.usdOut) - (a.usdIn + a.usdOut)).slice(0, 40).map((c) => `<tr>
      <td><a class="mono" href="${CHAINS[res.chain].ui}${CHAINS[res.chain].addrPath || '/address/'}${esc(c.addr)}" target="_blank" rel="noreferrer">${esc(short(c.addr))}</a>${c.label?.label ? `<div class="sub">${esc(String(c.label.label).slice(0, 70))}</div>` : ''}</td>
      <td><span class="pill ${esc(c.label?.category || 'eoa')}">${esc(c.label?.category || 'wallet')}</span></td>
      <td class="in">${esc(fmtUsd(c.usdIn) || (c.in ? fmtAmt(c.in) : ''))}</td>
      <td class="out">${esc(fmtUsd(c.usdOut) || (c.out ? fmtAmt(c.out) : ''))}</td>
      <td>${c.count}</td></tr>`).join('');

  $('out').innerHTML = `
    <section class="summary">
      <div class="figure"><span>Value in</span><strong class="in">${esc(fmtUsd(inUsd) || '—')}</strong></div>
      <div class="figure"><span>Value out</span><strong class="out">${esc(fmtUsd(outUsd) || '—')}</strong></div>
      <div class="figure"><span>Looks like</span><strong>${esc(res.role)}</strong></div>
      <div class="figure"><span>Counterparties</span><strong>${res.cps.length}</strong></div>
    </section>
    <p class="caption">${esc(res.addr)}${res.name ? ' · ' + esc(res.name) : ''} · ${esc(res.chain)} · read ${res.window.transfers} transfers from ${esc(iso(res.window.from).slice(0, 10))} to ${esc(iso(res.window.to).slice(0, 10))}${res.window.complete ? ' (full history)' : ' (older history not read)'}. ${esc(res.why)}.</p>
    <div id="holdslot">${window.__holdHtml || ''}</div>
    <h2>Money flow</h2>${chart(res)}
    <h2>Findings</h2>${findings}
    <h2>Counterparties</h2><div class="tablewrap"><table><thead><tr><th>Address / label</th><th>Type</th><th>In</th><th>Out</th><th>Transfers</th></tr></thead><tbody>${rows}</tbody></table></div>
    <section class="limits"><h2>What this cannot tell you</h2><ul>
      <li>One chain per run. A bridge hop is recorded, not followed.</li>
      <li>Multi-hop follows value forward until it stops; it does not look backward from the stops.</li>
      <li>Chains read here: Ethereum, Base, Arbitrum, Optimism, Polygon, Celo, Bitcoin and Solana, each from its own public explorer. Gnosis, Linea, Scroll, Blast, Avalanche and BSC are not offered because they block scripted browser requests or need a key.</li>
      <li>Exchange names come only from the explorer's public tags, so an unlabelled deposit address looks like an ordinary wallet.</li>
      <li>No attribution. This page never names a person.</li>
      <li>Patterns are leads, not proof. Every finding prints the transfers behind it.</li></ul>
      ${res.warn?.length ? `<p class="step">Source problems this run: ${esc(res.warn.join('; '))}</p>` : ''}</section>`;
}

async function run(addr, chain) {
  const a = (addr || '').trim();
  $('err').hidden = true;
  if (!a) { $('err').textContent = 'Paste an address first.'; $('err').hidden = false; return; }
  const evm = /^0x[0-9a-fA-F]{40}$/.test(a);
  const sol = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a);
  if (chain === 'solana' ? !sol : (chain !== 'bitcoin' && !evm)) { $('err').textContent = chain === 'solana' ? 'Solana addresses are 32–44 base58 characters.' : 'EVM addresses are 0x followed by 40 hex characters.'; $('err').hidden = false; return; }
  $('out').innerHTML = ''; $('step').hidden = false; $('go').disabled = true;
  try {
    const res = await trace(a, chain, (s) => { $('step').textContent = `${s}… a busy address takes 20–40 seconds.`; });
    render(res);
    history.replaceState(null, '', `?address=${a}&chain=${chain}`);
    window.__holdHtml = '';
    fetchHoldings(a, chain).then((h) => { window.__holdHtml = holdHtmlOf(h); const slot = $('holdslot'); if (slot) slot.innerHTML = window.__holdHtml; }).catch(() => {});
    $('step').hidden = false;
    try {
      const trail = await followTrail(a, chain, res, (s) => { $('step').textContent = `${s}…`; });
      mountTrail($('out'), trail, chain);
    } catch (e) {
      const note = document.createElement('p');
      note.className = 'step';
      note.textContent = `Following the money stopped early: ${e?.message || e}. The single-wallet read above is unaffected.`;
      $('out').appendChild(note);
    }
  } catch (e) {
    $('err').textContent = `Could not read that address: ${e?.message || e}. Public endpoints rate-limit sometimes; wait a moment and try again.`;
    $('err').hidden = false;
  } finally { $('step').hidden = true; $('go').disabled = false; }
}

$('go').addEventListener('click', () => run($('addr').value, $('chain').value));
$('addr').addEventListener('keydown', (e) => { if (e.key === 'Enter') run($('addr').value, $('chain').value); });
document.querySelectorAll('.link').forEach((b) => b.addEventListener('click', () => {
  const ch = b.dataset.chain || 'ethereum'; $('addr').value = b.dataset.addr; $('chain').value = ch; run(b.dataset.addr, ch);
}));
const q = new URLSearchParams(location.search);
if (q.get('address')) { $('addr').value = q.get('address'); $('chain').value = q.get('chain') || 'ethereum'; run($('addr').value, $('chain').value); }
