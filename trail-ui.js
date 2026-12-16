// Multi-hop trail renderer for the standalone page: layered map + ranked rail + phone path.
// Plain DOM, no framework. Geometry mirrors the hosted page.
import { CHAINS, fmtUsd, short } from './analyze.js';
const CLS_WORD = {
    source: 'subject', wallet: 'wallet', exchange: 'exchange', bridge: 'bridge',
    mixer: 'mixer', sanctioned: 'sanctioned', dormant: 'dormant', lost: 'trail lost',
};
const isStop = (cls) => ['exchange', 'bridge', 'mixer', 'sanctioned', 'dormant'].includes(cls);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const COL = { src: '#34D6A0', out: '#FF6B7A', stop: '#E5484D', mix: '#9B78FF', bridge: '#34D6A0', lost: '#F5B544', ink: '#E7EBF1', mute: '#98A2B2', panel: 'transparent' };
function strokeFor(cls) {
    if (cls === 'source')
        return COL.src;
    if (cls === 'mixer')
        return COL.mix;
    if (cls === 'bridge')
        return COL.bridge;
    if (cls === 'sanctioned')
        return COL.stop;
    if (cls === 'lost')
        return COL.lost;
    return COL.out;
}
function fillFor(cls) {
    if (cls === 'mixer')
        return 'rgba(155,120,255,.20)';
    if (cls === 'exchange')
        return 'rgba(255,107,122,.22)';
    if (cls === 'bridge')
        return 'rgba(52,214,160,.16)';
    if (cls === 'sanctioned')
        return 'rgba(229,72,77,.22)';
    if (cls === 'dormant')
        return 'rgba(255,107,122,.12)';
    return COL.panel;
}
function diamond(cx, cy, r) {
    const k = r * 0.34;
    const pts = [[0, -r], [r, 0], [0, r], [-r, 0]];
    const out = [];
    pts.forEach((p, i) => {
        const prev = pts[(i + 3) % 4];
        const next = pts[(i + 1) % 4];
        const a = [cx + p[0] + (prev[0] - p[0]) * k / r, cy + p[1] + (prev[1] - p[1]) * k / r];
        const b = [cx + p[0] + (next[0] - p[0]) * k / r, cy + p[1] + (next[1] - p[1]) * k / r];
        if (i === 0)
            out.push(`M ${a[0].toFixed(1)},${a[1].toFixed(1)}`);
        out.push(`L ${b[0].toFixed(1)},${b[1].toFixed(1)}`);
        const nn = pts[(i + 2) % 4];
        const c = [cx + nn[0] + (next[0] - nn[0]) * k / r, cy + nn[1] + (next[1] - nn[1]) * k / r];
        out.push(`L ${c[0].toFixed(1)},${c[1].toFixed(1)}`);
    });
    return `${out.join(' ')} Z`;
}
function shapeSvg(cls, cx, cy, r) {
    const stroke = strokeFor(cls);
    const fill = fillFor(cls);
    if (cls === 'wallet' && r <= 8)
        return `<circle cx="${cx}" cy="${cy}" r="5" fill="${COL.out}" opacity=".55"/>`;
    if (cls === 'lost')
        return `<circle cx="${cx}" cy="${cy}" r="${Math.max(9, r * 0.7)}" fill="none" stroke="${COL.lost}" stroke-width="1.6" stroke-dasharray="3 3"/><text x="${cx}" y="${cy + 4}" text-anchor="middle" font-size="11" font-weight="700" fill="${COL.lost}">?</text>`;
    if (cls === 'exchange')
        return `<rect x="${cx - r}" y="${cy - r}" width="${r * 2}" height="${r * 2}" rx="${(r * 0.62).toFixed(1)}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`;
    if (cls === 'bridge') {
        const pts = Array.from({ length: 6 }, (_, i) => { const a = (Math.PI / 3) * i; return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`; }).join(' ');
        return `<polygon points="${pts}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`;
    }
    if (cls === 'mixer')
        return `<path d="${diamond(cx, cy, r)}" fill="${fill}" stroke="${stroke}" stroke-width="2" stroke-dasharray="4 3"/>`;
    if (cls === 'sanctioned') {
        const d = `M ${cx - r},${cy - r * 0.82} L ${cx + r},${cy - r * 0.82} L ${cx + r},${cy + r * 0.1} L ${cx},${cy + r} L ${cx - r},${cy + r * 0.1} Z`;
        return `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`;
    }
    if (cls === 'dormant')
        return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="2"/><circle cx="${cx}" cy="${cy}" r="${Math.max(2.5, r * 0.22)}" fill="${stroke}"/>`;
    return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`;
}
function layout(trail) {
    const nodes = trail.nodes || [];
    const maxDepth = Math.max(1, ...nodes.map((n) => n.depth));
    const drawId = (n) => (n.address ? `a:${n.address}` : n.id);
    const merged = {};
    for (const n of nodes) {
        const k = drawId(n);
        const e = merged[k] = merged[k] || { ...n, id: k, valueIn: 0, attrIn: 0, depth: n.depth };
        e.valueIn += n.valueIn || 0;
        e.attrIn = (e.attrIn || 0) + (n.attrIn || 0);
        e.depth = Math.min(e.depth, n.depth);
        if (n.valueOut != null)
            e.valueOut = Math.max(e.valueOut || 0, n.valueOut);
        if (n.cls !== 'wallet')
            e.cls = n.cls;
        if (!e.label && n.label)
            e.label = n.label;
    }
    const list = Object.values(merged);
    const byId = {};
    for (const n of nodes)
        byId[n.id] = drawId(n);
    const rawEdges = (trail.edges || []).map((e) => ({ ...e, from: byId[e.from] || e.from, to: byId[e.to] || e.to })).filter((e) => merged[e.from] && merged[e.to] && e.from !== e.to);
    const agg = {};
    for (const e of rawEdges) {
        const k = `${e.from}|${e.to}`;
        const a = agg[k] = agg[k] || { from: e.from, to: e.to, value: 0, txCount: 0 };
        a.value += e.value;
        a.txCount += e.txCount;
    }
    const edgeList = Object.values(agg);
    const parents = {};
    for (const e of edgeList)
        (parents[e.to] = parents[e.to] || []).push(e.from);
    const W = 1080;
    const cols = {};
    for (const n of list)
        (cols[n.depth] = cols[n.depth] || []).push(n);
    const maxCol = Math.max(...Object.keys(cols).map(Number));
    const tallest = Math.max(...Object.values(cols).map((c) => c.length));
    const H = Math.max(320, Math.min(664, 150 + tallest * 84));
    const xFor = (d) => (maxDepth >= 3 ? [80, 310, 560, 800][Math.min(3, d)] : 80 + (d / maxDepth) * (W - 230));
    const yMap = {};
    for (let d = 0; d <= maxCol; d++) {
        const col = cols[d] || [];
        const bary = (n) => ((parents[n.id] || []).length ? (parents[n.id] || []).map((p) => yMap[p] ?? H / 2).reduce((s, v) => s + v, 0) / (parents[n.id] || []).length : H / 2);
        col.sort((a, b) => bary(a) - bary(b));
        const k = col.length;
        const gap = Math.min(96, (H - 120) / Math.max(1, k));
        const startY = H / 2 - ((k - 1) * gap) / 2;
        col.forEach((n, i) => { yMap[n.id] = startY + i * gap; });
        cols[d] = col;
    }
    const vmax = Math.max(...list.map((n) => n.valueIn || 0), 1);
    const rFor = (v) => 15 + 26 * Math.sqrt(Math.min(1, v / vmax));
    const emax = Math.max(...edgeList.map((e) => e.value), 1);
    const swFor = (v) => 1.4 + 8.2 * Math.sqrt(Math.min(1, v / emax));
    return { W, H, cols, xFor, yMap, rFor, swFor, edgeList, maxCol, all: list, maxDepth };
}
function mapSvg(trail, selectedId) {
    const L = layout(trail);
    const sel = (trail.terminals || []).find((t) => t.id === selectedId) || (trail.terminals || [])[0];
    const pathIds = new Set((sel?.path || []).map((id) => {
        const n = (trail.nodes || []).find((x) => x.id === id);
        return n && n.address ? `a:${n.address}` : id;
    }));
    const parts = [`<svg class="dag" viewBox="0 0 ${L.W} ${L.H}" role="img" aria-label="Multi-hop money flow map">`];
    for (let d = 0; d <= L.maxCol; d++) {
        parts.push(`<text x="${L.xFor(d)}" y="26" text-anchor="${d === 0 ? 'start' : 'middle'}" font-size="10" letter-spacing="1.4" fill="${COL.mute}">${d === 0 ? 'SUBJECT' : d === L.maxCol ? 'FINAL STOP' : `HOP ${d} \u2192`}</text>`);
    }
    for (const e of L.edgeList) {
        const from = L.all.find((n) => n.id === e.from);
        const to = L.all.find((n) => n.id === e.to);
        if (!from || !to)
            continue;
        const x1 = L.xFor(from.depth) + L.rFor(from.valueIn);
        const y1 = L.yMap[from.id];
        const x2 = L.xFor(to.depth) - L.rFor(to.valueIn) - 2;
        const y2 = L.yMap[to.id];
        const dx = (x2 - x1) * 0.42;
        const on = pathIds.has(e.from) && pathIds.has(e.to);
        parts.push(`<path d="M ${x1},${y1} C ${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}" fill="none" stroke="${COL.out}" stroke-opacity="${on ? 0.8 : 0.26}" stroke-width="${L.swFor(e.value).toFixed(1)}" stroke-linecap="round"/>`);
    }
    for (const n of L.all) {
        const cx = L.xFor(n.depth);
        const cy = L.yMap[n.id];
        const r = Math.max(6, L.rFor(n.valueIn));
        const passThrough = n.cls === 'wallet' && r < 15.5;
        const lastCol = n.depth === L.maxCol;
        const lbl = n.label ? String(n.label) : (n.address ? short(n.address) : '');
        parts.push(`<g>${shapeSvg(n.cls, cx, cy, r)}`);
        if (!passThrough && lbl) {
            if (lastCol)
                parts.push(`<text x="1074" y="${cy + 4}" text-anchor="end" font-size="11.5" fill="${COL.ink}">${esc(lbl.length > 18 ? `${lbl.slice(0, 17)}\u2026` : lbl)}</text>`);
            else
                parts.push(`<text x="${cx}" y="${cy - r - 8}" text-anchor="middle" font-size="11" fill="${COL.mute}">${esc(lbl.length > 23 ? `${lbl.slice(0, 22)}\u2026` : lbl)}</text>`);
        }
        if (isStop(n.cls))
            parts.push(`<text x="${lastCol ? 1074 : cx}" y="${lastCol ? cy + 19 : cy - r - 20}" text-anchor="${lastCol ? 'end' : 'middle'}" font-size="11" font-weight="600" fill="${COL.out}">${esc(fmtUsd(n.attrIn || n.valueIn) || '')}</text>`);
        parts.push('</g>');
    }
    parts.push('</svg>');
    return parts.join('');
}
function railHtml(trail, selectedId) {
    const terms = trail.terminals || [];
    const still = terms.filter((t) => t.node.stillHolding).length;
    const rows = terms.map((t) => {
        const n = t.node;
        const name = n.label ? String(n.label) : short(n.address);
        const path = t.path.map((id) => {
            const x = (trail.nodes || []).find((y) => y.id === id);
            return x?.label ? String(x.label).slice(0, 16) : short(x?.address || '');
        }).join(' \u2192 ');
        return `<button type="button" class="term${t.id === selectedId ? ' is-on' : ''}" data-term="${esc(t.id)}">
            <span class="t-rank">${t.rank}</span>
            <span class="t-glyph"><svg width="15" height="15" viewBox="-8 -8 16 16">${shapeSvg(n.cls, 0, 0, 7)}</svg></span>
            <span class="t-main">
                <span class="t-name">${esc(name.slice(0, 42))}</span>
                <span class="chip cls-${esc(n.cls)}">${esc(CLS_WORD[n.cls] || n.cls)}</span>
                <span class="t-why">${esc(t.reason)}</span>
                <span class="t-path">${esc(path)}</span>
            </span>
            <span class="t-amt"><b>${esc(fmtUsd(t.attributed) || '\u2014')}</b><span>${n.cls === 'lost' ? 'ended early' : `${Math.round(t.share * 100)}% of out`}</span>${t.received > (t.attributed || 0) * 1.02 ? `<span>received ${esc(fmtUsd(t.received))}</span>` : ''}</span>
        </button>`;
    }).join('');
    const lede = still > 0 ? `<div class="r-lede">Ranked by what arrived. <b>${still}</b> are still holding, so this money can still move.</div>` : '';
    const empty = terms.length ? '' : `<div class="r-lede">${trail.outTotal === 0 ? 'No outbound transfers in the window read, so there is no path to follow yet. That is the read, not the wallet: on Bitcoin only the newest 250 transfers are read, and an address whose recent history is all inbound will look like this.' : 'Nothing reached a stopping point inside the limits on this card.'}</div>`;
    return `<div class="r-head"><h2>Ranked by what arrived</h2><span class="n">${terms.length} stops</span></div>${lede}${rows}${empty}`;
}
function readsHtml(trail) {
    const reads = trail.reads || [];
    if (!reads.length)
        return '';
    const rows = reads.map((r) => {
        const stamp = r.newest ? new Date(r.newest * 1000).toISOString().slice(0, 10) : '?';
        const cut = r.truncated ? ` \u00b7 still had more, so this row is a snapshot` : ' \u00b7 the whole recent history';
        return `<li><span class="mono">${esc(short(r.addr))}</span> \u00b7 hop ${r.depth} \u00b7 <b>${r.items}</b> transfer${r.items === 1 ? '' : 's'} in ${r.pages} page${r.pages === 1 ? '' : 's'} \u00b7 newest ${esc(stamp)}${esc(cut)}</li>`;
    }).join('');
    return `<div class="reads"><h3>What each wallet's read returned</h3><ul>${rows}</ul></div>`;
}
function phonePathHtml(trail, selectedId) {
    const t = (trail.terminals || []).find((x) => x.id === selectedId) || (trail.terminals || [])[0];
    if (!t)
        return '';
    const rows = t.path.map((id, i) => {
        const n = (trail.nodes || []).find((x) => x.id === id);
        const role = i === 0 ? 'source wallet' : i === t.path.length - 1 ? `final stop \u00b7 ${CLS_WORD[t.node.cls]}` : `hop ${i} \u00b7 ${CLS_WORD[n?.cls || 'wallet']}`;
        const cls = i === 0 ? ' is-src' : i === t.path.length - 1 ? ' is-stop' : '';
        return `<div class="pp-row${cls}"><i class="pp-dot"></i><span class="pp-main"><b>${esc(n?.label ? String(n.label).slice(0, 26) : short(n?.address || ''))}</b><em>${esc(role)}</em></span><span class="pp-amt">${esc(fmtUsd(t.values[i]) || '')}</span></div>`;
    }).join('');
    return `<div class="pp-h">Path to ${esc(t.node.label ? String(t.node.label).slice(0, 26) : short(t.node.address))} \u00b7 ${esc(fmtUsd(t.attributed))} of out</div>${rows}`;
}
export function mountTrail(root, trail, chain) {
    const host = document.createElement('section');
    host.className = 'card trailcard';
    const terms = trail.terminals || [];
    const reduced = terms.length > 12;
    let selected = terms[0]?.id || null;
    const draw = () => {
        const still = terms.filter((t) => t.node.stillHolding).length;
        const lostCount = (trail.nodes || []).filter((n) => n.cls === 'lost').length;
        host.innerHTML = `
        <div class="card-h"><h2>Where the money stops</h2><span class="sub">${terms.length} stopping point${terms.length === 1 ? '' : 's'} \u00b7 ${trail.hops} hop${trail.hops > 1 ? 's' : ''}</span></div>
        <div class="thead">
            <div class="hero"><b>${esc(fmtUsd(trail.reached) || '\u2014')}</b><span>reached a stop${trail.hops > 1 ? ` in ${trail.hops} hops` : ' in one hop'}</span></div>
            <div class="hsub">of ${esc(fmtUsd(trail.outTotal) || '\u2014')} out${trail.lost > 0 ? ` \u00b7 <b>${esc(fmtUsd(trail.lost))}</b> unaccounted (${Math.round((trail.lost / Math.max(1, trail.outTotal)) * 100)}%)` : ''}</div>
            <div class="chips"><span class="fchip">cut \u2265 ${esc(fmtUsd(trail.thresholdUsd))} \u00b7 max 6 hops \u00b7 9 wallets</span>${still ? `<span class="chip">${still} still holding</span>` : ''}${lostCount ? `<span class="chip cls-lost">${lostCount} trail${lostCount > 1 ? 's' : ''} lost</span>` : ''}</div>
        </div>
        ${reduced ? `<div class="banner warn">Map reduced to the top 5 of ${terms.length} paths. Ranking is by value at the stop; every path is in the list below.</div>` : ''}
        <div class="mapwrap">${mapSvg(trail, selected)}</div>
        ${(trail.lanes || []).map((l) => `<div class="lane"><span class="lane-tag">${esc(l.chain ? l.chain.toUpperCase() : 'OTHER CHAIN')}</span><span class="lane-txt">${esc(l.text)}</span></div>`).join('')}
        <div class="legendbar">
            <span class="lg">squircle \u00b7 exchange</span><span class="lg">hexagon \u00b7 bridge</span><span class="lg">diamond \u00b7 mixer</span>
            <span class="lg">shield \u00b7 sanctioned</span><span class="lg">dot ring \u00b7 dormant</span><span class="lg">dashed ? \u00b7 trail lost</span>
            <span class="lg"><b>Filled</b> = a stop</span><span class="lg">Hollow = not a stop</span>
        </div>
        <div class="phonePath">${phonePathHtml(trail, selected)}</div>
        <div class="rail">${railHtml(trail, selected)}</div>
        ${readsHtml(trail)}
        <div class="trailfoot"><p>${esc(trail.note)}</p>
            <p>Reads ${esc(CHAINS[chain]?.ui ? new URL(CHAINS[chain].ui).host : chain)} directly from your browser. Follows value forward only; it never merges chains into one total.</p>
            ${(trail.warns || []).length ? `<p class="warnp">Short reads: ${esc(trail.warns.slice(0, 4).join('; '))}</p>` : ''}
            ${trail.partial ? '<p class="warnp">The subject window is partial, so a stop here is where the trail ends in what was read, not a proven final destination.</p>' : ''}
            ${trail.snapshot ? '<p class="warnp">Where a wallet read came back truncated (listed above), that row is a snapshot of what the read returned. A wallet still moving money can change between two runs; the fingerprint below is how you tell.</p>' : ''}
            <p class="fp">Run fingerprint <b class="mono">${esc(trail.fingerprint || '')}</b> \u00b7 ${trail.requests || 0} reads \u00b7 ${trail.snapshot ? 'this run is a snapshot' : 'two runs that read the same data print the same fingerprint'}</p>
        </div>`;
        host.querySelectorAll('[data-term]').forEach((el) => el.addEventListener('click', () => {
            selected = el.dataset.term || null;
            draw();
        }));
    };
    draw();
    root.appendChild(host);
}
