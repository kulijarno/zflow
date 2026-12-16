// Multi-hop forward tracing: follow value out of the subject wallet, hop by hop,
// until it reaches a place where the trail genuinely ends (exchange deposit, mixer,
// bridge, sanctioned address, a wallet that stops moving money) or the read budget runs out.
// Public endpoints only, same rules as analyze.ts.
//
// Emits a graph (nodes + aggregated edges) plus a ranked terminal list, so the map and
// the rail are both derived from the same data.
import { CHAINS, fmtUsd, short, label, STABLE, plausibleUsd } from './analyze.js';
export const MAX_DEPTH = 6; // adaptive: a path keeps following while value keeps moving; 6 is the hard cap
export const WALLET_CAP = 9;
const MAX_EXPAND = WALLET_CAP;
const PER_COLUMN = 7;
// Deterministic limits. The trail used to stop on a wall clock, so a slow run opened
// fewer wallets than a fast one and the shape moved between two identical runs.
// Everything below counts something (pages, items, requests, wallets) instead.
const MAX_PAGES = 3; // per endpoint per wallet
const MAX_ITEMS = 150; // per endpoint per wallet
const MAX_REQUESTS = 110; // whole run, all wallets
const HARD_STOP_MS = 240000; // only a stuck network reaches this, and it is reported, never silent
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// One request, with a short backoff on a 5xx or a dropped connection.
// Reads are serialised by the caller: firing all three endpoints at once is what
// got them rate-limited into 500s in the first place.
const j = async (url, ms = 12000, tries = 3) => {
    let lastErr = null;
    for (let i = 0; i < tries; i++) {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), ms);
        try {
            const r = await fetch(url, { signal: ctl.signal });
            if (!r.ok) {
                const e = new Error(`${r.status}`);
                e.status = r.status;
                throw e;
            }
            return await r.json();
        }
        catch (e) {
            lastErr = e;
            const status = Number(e?.status || 0);
            const retriable = !status || status >= 500;
            if (i === tries - 1 || !retriable)
                throw e;
            await sleep(500 * Math.pow(3, i));
        }
        finally {
            clearTimeout(timer);
        }
    }
    throw lastErr;
};
function aggregate(flows) {
    const by = {};
    for (const f of flows) {
        const k = f.cp.toLowerCase();
        const e = by[k] = by[k] || { addr: k, label: f.cpLabel || {}, usd: 0, asset: f.asset, amount: 0, firstTs: f.ts, lastTs: f.ts, txCount: 0 };
        e.usd += f.usd || 0;
        e.amount += f.amount;
        e.txCount++;
        e.firstTs = Math.min(e.firstTs, f.ts);
        e.lastTs = Math.max(e.lastTs, f.ts);
        if (!e.label?.label && f.cpLabel?.label)
            e.label = f.cpLabel;
    }
    // value first, then address, so two flows of equal value never swap places
    return Object.values(by).sort((a, b) => (b.usd - a.usd) || (a.addr < b.addr ? -1 : a.addr > b.addr ? 1 : 0));
}
async function nativePrice(chain) {
    try {
        const cfg = CHAINS[chain];
        const r = await j(`https://coins.llama.fi/prices/current/${cfg.price}`);
        return Number(r.coins?.[cfg.price]?.price) || 0;
    }
    catch {
        return 0;
    }
}
// One shallow page of outbound transfers for one address. Runs per hop.
async function outflowsOf(addr, chain, native, budget) {
    const cfg = CHAINS[chain];
    const me = addr.toLowerCase();
    const flows = [];
    let warn = null;
    let pagesRead = 0;
    let itemsRead = 0;
    let truncated = false;
    if (cfg.kind === 'mempool') {
        let txs = [];
        try {
            txs = await j(`${cfg.api}/api/address/${addr}/txs`) || [];
        }
        catch (e) {
            warn = `mempool.space answered ${String(e?.message || e).slice(0, 24)}`;
        }
        for (const t of txs) {
            const mine = (t.vin || []).filter((v) => v.prevout?.scriptpubkey_address === addr);
            if (!mine.length)
                continue;
            for (const v of (t.vout || []).filter((v) => v.scriptpubkey_address && v.scriptpubkey_address !== addr)) {
                flows.push({ cp: v.scriptpubkey_address, cpLabel: {}, asset: 'BTC', amount: v.value / 1e8, usd: (v.value / 1e8) * native, ts: t.status?.block_time || 0, tx: t.txid });
            }
        }
        const stamps0 = txs.map((t) => t.status?.block_time || 0).filter(Boolean);
        return { flows, warn, read: { pages: 1, items: txs.length, truncated: txs.length >= 50, newest: stamps0.length ? Math.max(...stamps0) : 0, oldest: stamps0.length ? Math.min(...stamps0) : 0 } };
    }
    if (cfg.kind === 'solana')
        return { flows, warn: 'multi-hop is not attempted on Solana: the browser-safe RPC keeps an incomplete index, so a hop read would look emptier than it is', read: { pages: 0, items: 0, truncated: false, newest: 0, oldest: 0 } };
    const keepNative = (t) => Number(t.value || 0) > 0;
    const keepToken = (t) => { const v = Number(t.total?.value || 0) / 10 ** Number(t.total?.decimals || 18); return v > 0 && v <= 1e15; };
    // One endpoint, read page by page until it runs out or the caps are hit. A single
    // page of a busy wallet is only its newest 50 transfers, which is why two runs a
    // minute apart used to see different outflows from the same wallet.
    const one = async (path, params, keep) => {
        const out = [];
        let next = null;
        let pages = 0;
        while (pages < MAX_PAGES && out.length < MAX_ITEMS) {
            if (budget.left() <= 0)
                return { items: out, pages, truncated: true };
            const q = { ...(params || {}) };
            if (next)
                Object.assign(q, next);
            const qs = Object.keys(q).length ? `?${new URLSearchParams(Object.entries(q).map(([k, v]) => [k, String(v)]))}` : '';
            budget.use();
            let d;
            try {
                d = await j(`${cfg.api}${path}${qs}`);
            }
            catch (e) {
                warn = `${path.split('/').pop()} answered ${String(e?.message || e).slice(0, 24)}`;
                return { items: out, pages, truncated: true };
            }
            for (const it of (d.items || []).filter(keep))
                out.push(it);
            next = d.next_page_params;
            pages++;
            if (!next)
                break;
        }
        return { items: out.slice(0, MAX_ITEMS), pages, truncated: !!next };
    };
    const nativeRead = await one(`/api/v2/addresses/${addr}/transactions`, {}, keepNative);
    const tokenRead = await one(`/api/v2/addresses/${addr}/token-transfers`, { type: 'ERC-20' }, keepToken);
    const internalRead = await one(`/api/v2/addresses/${addr}/internal-transactions`, {}, keepNative);
    const nativeTx = nativeRead.items;
    const tokenTx = tokenRead.items;
    const internalTx = internalRead.items;
    pagesRead = nativeRead.pages + tokenRead.pages + internalRead.pages;
    itemsRead = nativeTx.length + tokenTx.length + internalTx.length;
    truncated = nativeRead.truncated || tokenRead.truncated || internalRead.truncated;
    for (const t of nativeTx) {
        if ((t.from?.hash || '').toLowerCase() !== me)
            continue;
        const to = t.to || {};
        const amt = Number(t.value || 0) / 1e18;
        flows.push({ cp: (to.hash || '').toLowerCase(), cpLabel: label((to.hash || '').toLowerCase(), to), asset: cfg.native, amount: amt, usd: amt * native, ts: Date.parse(t.timestamp) / 1000, tx: t.hash });
    }
    for (const t of tokenTx) {
        if ((t.from?.hash || '').toLowerCase() !== me)
            continue;
        const to = t.to || {};
        const amt = Number(t.total?.value || 0) / 10 ** Number(t.total?.decimals || 18);
        const sym = t.token?.symbol || '?';
        const rate = STABLE.includes(sym) ? 1 : Number(t.token?.exchange_rate || 0);
        flows.push({ cp: (to.hash || '').toLowerCase(), cpLabel: label((to.hash || '').toLowerCase(), to), asset: sym, amount: amt, usd: rate ? (plausibleUsd(amt, rate) ?? 0) : 0, ts: Date.parse(t.timestamp) / 1000, tx: t.transaction_hash });
    }
    for (const t of internalTx) {
        if ((t.from?.hash || '').toLowerCase() !== me)
            continue;
        const to = t.to || {};
        const amt = Number(t.value || 0) / 1e18;
        flows.push({ cp: (to.hash || '').toLowerCase(), cpLabel: label((to.hash || '').toLowerCase(), to), asset: cfg.native, amount: amt, usd: amt * native, ts: Date.parse(t.timestamp) / 1000, tx: t.transaction_hash });
    }
    const keptFlows = flows.filter((f) => f.cp && f.cp !== me && f.amount > 0);
    const stamps = keptFlows.map((f) => f.ts).filter(Boolean);
    return {
        flows: keptFlows, warn,
        read: { pages: pagesRead, items: itemsRead, truncated, newest: stamps.length ? Math.max(...stamps) : 0, oldest: stamps.length ? Math.min(...stamps) : 0 },
    };
}
// Known canonical bridges, so a cross-chain lane can name the other chain instead of shrugging.
const BRIDGE_DEST = {
    '0x1a2a1c938ce3ec39b6d47113c7955baa9dd454f2': 'Ronin',
    '0x72ce9c846789fdb6fc1f34ac4ad25dd9ef7031ef': 'Arbitrum',
    '0x99c9fc46f92e8a1c0dec1b1747d010903e884be1': 'Optimism',
    '0x49048044d57e1c92a77f79988d21fa8faf74e97e': 'Base',
    '0x3ee18b2214aff97000d974cf647e7c347e8fa585': 'Solana / multi',
    '0x8731d54e9d02c286767d56ac03e8037c07e01e98': 'multi',
    '0xb8901acb165ed027e32754e0ffe830802919727f': 'multi',
};
// A short hash of the shape: every node and every edge, values rounded to the dollar.
// Two runs that read the same data produce the same fingerprint; the page prints it so
// a reader can check reproducibility instead of trusting a claim about it.
function shapeFingerprint(nodes, edges) {
    const parts = nodes.map((n) => `${n.id}|${n.cls}`).sort();
    const es = edges.map((e) => `${e.from}>${e.to}@${Math.round(e.value || 0)}`).sort();
    let h = 2166136261;
    for (const s of parts.concat(es)) {
        for (let i = 0; i < s.length; i++) {
            h ^= s.charCodeAt(i);
            h = Math.imul(h, 16777619);
        }
    }
    return (h >>> 0).toString(16).padStart(8, '0');
}
function classOf(cat) {
    if (cat === 'exchange')
        return 'exchange';
    if (cat === 'bridge')
        return 'bridge';
    if (cat === 'mixer')
        return 'mixer';
    if (cat === 'flagged')
        return 'sanctioned';
    return 'wallet';
}
export async function followTrail(root, chain, res, progress) {
    const started = Date.now();
    const warns = [];
    const reads = [];
    const readIds = [];
    let timedOut = false;
    const budget = { used: 0, left() { return MAX_REQUESTS - this.used; }, use() { this.used++; } };
    const partial = !res?.window?.complete;
    const native = await nativePrice(chain);
    const outFlows = (res.flows || []).filter((f) => f.dir === 'out');
    const outTotal = outFlows.reduce((s, f) => s + (f.usd || 0), 0);
    const thresholdUsd = Math.max(10000, outTotal * 0.005);
    const unpriced = outFlows.some((f) => !f.usd);
    const nodes = {};
    const edges = [];
    const rootId = 'root';
    nodes[rootId] = {
        id: rootId, address: root.toLowerCase(), label: res?.name || res?.tags?.[0] || null, cls: 'source', depth: 0,
        valueIn: Object.values(res?.totals || {}).reduce((s, t) => s + (t.usdIn || 0), 0), attrIn: outTotal,
        valueOut: outTotal, stillHolding: false,
        firstSeen: res?.window?.from || 0, lastSeen: res?.window?.to || 0, parent: null, labelSource: 'subject',
    };
    let expandedCount = 0;
    let hops = 1;
    const queue = [{ id: rootId, addr: root.toLowerCase(), depth: 0 }];
    const seen = new Set([root.toLowerCase()]);
    while (queue.length) {
        const cur = queue.shift();
        if (cur.depth >= MAX_DEPTH)
            continue;
        if (budget.left() <= 0) {
            warns.push(`request budget reached (${MAX_REQUESTS} reads): the rest of the queue was not opened`);
            break;
        }
        if (Date.now() - started > HARD_STOP_MS) {
            timedOut = true;
            warns.push('stopped after 4 minutes because the network was slow: some wallets were not opened');
            break;
        }
        if (expandedCount >= MAX_EXPAND && cur.id !== rootId) {
            warns.push(`stopped opening wallets after ${MAX_EXPAND}`);
            break;
        }
        let kids;
        let readWarn = null;
        if (cur.id === rootId) {
            kids = aggregate(outFlows);
        }
        else {
            progress(`Following hop ${cur.depth + 1}: ${short(cur.addr)}`);
            const got = await outflowsOf(cur.addr, chain, native, budget);
            readWarn = got.warn;
            if (readWarn)
                warns.push(`${short(cur.addr)}: ${readWarn}`);
            if (got.read) {
                reads.push({ ...got.read, addr: cur.addr, depth: cur.depth + 1 });
                readIds.push(cur.id);
            }
            kids = aggregate(got.flows);
            expandedCount++;
            hops = Math.max(hops, cur.depth + 1);
        }
        if (cur.id !== rootId) {
            const n = nodes[cur.id];
            const r = reads[readIds.indexOf(cur.id)];
            if (r) {
                n.read = r;
                n.truncated = !!r.truncated;
            }
            n.valueOut = kids.reduce((s, k) => s + k.usd, 0);
            if (!kids.length) {
                n.cls = 'dormant';
                n.stillHolding = true;
                n.lastSeen = n.lastSeen || 0;
            }
            else if (readWarn && !n.valueOut) {
                n.cls = 'lost';
                n.lostReason = readWarn;
            }
        }
        const kept = kids.slice(0, PER_COLUMN);
        const rest = kids.slice(PER_COLUMN);
        for (const k of kept) {
            const cat = String(k.label?.category || 'eoa');
            const cls = classOf(cat);
            const id = `${cur.id}>${k.addr}`;
            if (!nodes[id]) {
                nodes[id] = {
                    id, address: k.addr, label: k.label?.label || k.label?.entity || null, cls, depth: cur.depth + 1,
                    valueIn: k.usd, attrIn: 0, valueOut: null, stillHolding: false, firstSeen: k.firstTs, lastSeen: k.lastTs,
                    parent: cur.id, labelSource: k.label?.label ? 'explorer tag' : (cat !== 'eoa' ? 'heuristic' : 'none'),
                };
            }
            else {
                nodes[id].valueIn += k.usd;
            }
            {
                const parent = nodes[cur.id];
                // share of this parent's OUTFLOW that is subject money: its own pre-existing
                // funds must not inflate what the subject sent downstream
                const frac = cur.id === rootId ? 1 : Math.min(1, (parent.attrIn || 0) / Math.max(1, parent.valueOut || parent.valueIn));
                nodes[id].attrIn = (nodes[id].attrIn || 0) + k.usd * frac;
            }
            edges.push({ from: cur.id, to: id, value: k.usd, txCount: k.txCount, firstTs: k.firstTs, lastTs: k.lastTs });
            const isTerminal = cls !== 'wallet';
            if (isTerminal)
                continue;
            if (k.usd < thresholdUsd) {
                nodes[id].cls = 'lost';
                nodes[id].lostReason = `value fell below the ${fmtUsd(thresholdUsd)} cut, so the trail dissolves into dust here`;
                continue;
            }
            if (cur.depth + 1 >= MAX_DEPTH) {
                nodes[id].cls = 'lost';
                nodes[id].lostReason = `hop cap reached (${MAX_DEPTH}); the path was still moving`;
                continue;
            }
            if (seen.has(k.addr))
                continue;
            seen.add(k.addr);
            queue.push({ id, addr: k.addr, depth: cur.depth + 1 });
        }
        if (rest.length) {
            const id = `${cur.id}>other`;
            const val = rest.reduce((s, k) => s + k.usd, 0);
            nodes[id] = {
                id, address: '', label: `${rest.length} smaller paths`, cls: 'wallet', depth: cur.depth + 1, valueIn: val,
                attrIn: val * (cur.id === rootId ? 1 : Math.min(1, (nodes[cur.id].attrIn || 0) / Math.max(1, nodes[cur.id].valueOut || nodes[cur.id].valueIn))),
                valueOut: null, stillHolding: true, firstSeen: Math.min(...rest.map((r) => r.firstTs)), lastSeen: Math.max(...rest.map((r) => r.lastTs)),
                parent: cur.id, lostReason: 'bundled: below the per-column cut', labelSource: 'aggregate',
            };
            edges.push({ from: cur.id, to: id, value: val, txCount: rest.reduce((s, r) => s + r.txCount, 0), firstTs: nodes[id].firstSeen, lastTs: nodes[id].lastSeen });
        }
    }
    // terminals, ranked by value that arrived
    const STOP_CLASSES = ['exchange', 'mixer', 'bridge', 'sanctioned', 'dormant'];
    const REACHED_CLASSES = ['exchange', 'mixer', 'bridge', 'sanctioned', 'dormant'];
    const terminalNodes = Object.values(nodes).filter((n) => STOP_CLASSES.includes(n.cls) || n.cls === 'lost');
    // Count each unit of value once: only stops reached directly from the subject set the
    // headline, because a deeper stop's money is already inside its parent's amount.
    const reached = Math.min(outTotal, terminalNodes.filter((n) => REACHED_CLASSES.includes(n.cls)).reduce((s, n) => s + Math.min(n.attrIn || 0, n.valueIn), 0));
    const pathOf = (n) => {
        const path = [];
        const values = [];
        const times = [];
        let cur = n;
        while (cur) {
            path.unshift(cur.id);
            values.unshift(cur.valueIn);
            times.unshift(cur.firstSeen);
            cur = cur.parent ? nodes[cur.parent] : undefined;
        }
        return { path, values, times };
    };
    const reasonFor = (n) => {
        const caveat = partial ? ' Window is partial, so this is where the trail stops in what was read.' : '';
        switch (n.cls) {
            case 'exchange': return `Exchange-labelled address${n.label ? ` (${n.label})` : ''}. An exchange holds these funds and can freeze or identify the account.${caveat}`;
            case 'mixer': return `Mixing contract${n.label ? ` (${n.label})` : ''}. Deposits in, withdrawals out to fresh addresses; past this point the lead is amount and timing, not address.${caveat}`;
            case 'bridge': return `Bridge. The money left this chain; the leg on the other side is a second trace, not part of this one.${caveat}`;
            case 'sanctioned': return `Already tagged by the explorer as exploit, phishing or sanctioned${n.label ? ` (${n.label})` : ''}. A destination, not a new lead.${caveat}`;
            case 'dormant': return `Received the money and has not moved it in what was read. The funds are still sitting here.${caveat}`;
            case 'lost': return `${n.lostReason || 'the trail ends here'}.${caveat}`;
            default: return caveat || '';
        }
    };
    const terminals = terminalNodes
        .sort((a, b) => b.valueIn - a.valueIn)
        .map((n, i) => {
        const p = pathOf(n);
        const attributed = Math.min(n.attrIn || 0, n.valueIn);
        return { id: n.id, rank: i + 1, node: n, path: p.path, values: p.values, timestamps: p.times, share: outTotal > 0 ? attributed / outTotal : 0, attributed, received: n.valueIn, reason: reasonFor(n) };
    });
    const lanes = terminals.filter((t) => t.node.cls === 'bridge').slice(0, 3).map((t) => {
        const dest = BRIDGE_DEST[t.node.address] || null;
        return {
            chain: dest,
            label: t.node.label || short(t.node.address),
            value: t.node.valueIn,
            ts: t.node.firstSeen,
            text: `${dest ? `${dest} — ` : ''}${t.node.label || short(t.node.address)} took ${fmtUsd(t.node.valueIn) || 'an unpriced amount'} off this chain. The leg on the other side is a second trace with its own token, clock and window, so it is not added to this total.`,
            go: dest ? `Open ${dest} leg` : null,
        };
    });
    const lost = Math.max(0, outTotal - reached);
    const truncatedReads = reads.filter((r) => r.truncated);
    const snapshot = truncatedReads.length > 0;
    const fingerprint = shapeFingerprint(Object.values(nodes), edges);
    const note = terminals.length
        ? `Followed value ${hops} hop${hops > 1 ? 's' : ''} out of the subject wallet, stopping only where a path ended. ${fmtUsd(reached) || 'Some value'} reached ${terminals.filter((t) => REACHED_CLASSES.includes(t.node.cls)).length} stop${terminals.filter((t) => REACHED_CLASSES.includes(t.node.cls)).length === 1 ? '' : 's'}, and ${terminals.filter((t) => t.node.cls === 'lost').length} path${terminals.filter((t) => t.node.cls === 'lost').length === 1 ? '' : 's'} ended early with the reason on the row.${lost > 0 ? `; ${fmtUsd(lost)} is unaccounted for (below the ${fmtUsd(thresholdUsd)} cut, past the ${MAX_DEPTH}-hop limit, or in a read that came back short)` : ''}. ${expandedCount} wallet${expandedCount === 1 ? '' : 's'} opened.`
        : `No path out of this wallet reached a stopping point inside ${MAX_DEPTH} hops. That is a limit of this read, not a finding about the wallet.`;
    const snapshotLine = snapshot
        ? ` ${truncatedReads.length} wallet${truncatedReads.length === 1 ? ' was' : 's were'} moving money faster than one read covers, so those rows are a snapshot of what that read returned and a second run can differ there. Each wallet opened is listed with what its read returned.`
        : '';
    return {
        nodes: Object.values(nodes), edges, terminals, lanes, reached, outTotal, lost, thresholdUsd,
        hops, expandedCount, unpriced, note: note + snapshotLine, warns, partial,
        reads, snapshot, fingerprint, requests: budget.used, timedOut,
    };
}
