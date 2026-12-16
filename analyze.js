// Browser port of zflow's reader + heuristics. No keys, public endpoints only.
export const CHAINS = {
    ethereum: { api: 'https://eth.blockscout.com', ui: 'https://eth.blockscout.com', native: 'ETH', kind: 'blockscout', price: 'coingecko:ethereum', llama: 'ethereum', txPath: '/tx/', addrPath: '/address/' },
    base: { api: 'https://base.blockscout.com', ui: 'https://base.blockscout.com', native: 'ETH', kind: 'blockscout', price: 'coingecko:ethereum', llama: 'base', txPath: '/tx/', addrPath: '/address/' },
    arbitrum: { api: 'https://arbitrum.blockscout.com', ui: 'https://arbitrum.blockscout.com', native: 'ETH', kind: 'blockscout', price: 'coingecko:ethereum', llama: 'arbitrum', txPath: '/tx/', addrPath: '/address/' },
    optimism: { api: 'https://explorer.optimism.io', ui: 'https://explorer.optimism.io', native: 'ETH', kind: 'blockscout', price: 'coingecko:ethereum', llama: 'optimism', txPath: '/tx/', addrPath: '/address/' },
    polygon: { api: 'https://polygon.blockscout.com', ui: 'https://polygon.blockscout.com', native: 'POL', kind: 'blockscout', price: 'coingecko:polygon-ecosystem-token', llama: 'polygon', txPath: '/tx/', addrPath: '/address/' },
    celo: { api: 'https://celo.blockscout.com', ui: 'https://celo.blockscout.com', native: 'CELO', kind: 'blockscout', price: 'coingecko:celo', llama: 'celo', txPath: '/tx/', addrPath: '/address/' },
    bitcoin: { api: 'https://mempool.space', ui: 'https://mempool.space', native: 'BTC', kind: 'mempool', price: 'coingecko:bitcoin', llama: 'bitcoin', txPath: '/tx/', addrPath: '/address/' },
    solana: { api: 'https://solana-rpc.publicnode.com', ui: 'https://solscan.io', native: 'SOL', kind: 'solana', price: 'coingecko:solana', llama: 'solana', txPath: '/tx/', addrPath: '/account/' },
};
const SEED = {
    '0xd90e2f925da726b50c4ed8d0fb90ad053324f31b': ['Tornado Cash Router', 'mixer'],
    '0x722122df12d4e14e13ac3b6895a86e84145b6967': ['Tornado Cash Proxy', 'mixer'],
    '0x12d66f87a04a9e220743712ce6d9bb1b5616b8fc': ['Tornado Cash 0.1 ETH pool', 'mixer'],
    '0x47ce0c6ed5b0ce3d3a51fdb1c52dc66a7c3c2936': ['Tornado Cash 1 ETH pool', 'mixer'],
    '0x910cbd523d972eb0a6f4cae4618ad62622b39dbf': ['Tornado Cash 10 ETH pool', 'mixer'],
    '0xa160cdab225685da1d56aa342ad8841c3b53f291': ['Tornado Cash 100 ETH pool', 'mixer'],
    '0x72ce9c846789fdb6fc1f34ac4ad25dd9ef7031ef': ['Arbitrum L1 gateway', 'bridge'],
    '0x99c9fc46f92e8a1c0dec1b1747d010903e884be1': ['Optimism L1 bridge', 'bridge'],
    '0x3ee18b2214aff97000d974cf647e7c347e8fa585': ['Wormhole token bridge', 'bridge'],
    '0x8731d54e9d02c286767d56ac03e8037c07e01e98': ['Stargate router', 'bridge'],
    '0xb8901acb165ed027e32754e0ffe830802919727f': ['Hop L1 bridge', 'bridge'],
    '0x5427fefa711eff984124bfbb1ab6fbf5e3da1820': ['cBridge', 'bridge'],
    '0xd37bbe5744d730a1d98d8dc97c42f0ca46ad7146': ['THORChain router', 'bridge'],
    '0x49048044d57e1c92a77f79988d21fa8faf74e97e': ['Base L1 portal', 'bridge'],
};
const EXCHANGES = ['binance', 'coinbase', 'okx', 'bybit', 'kraken', 'kucoin', 'gate', 'bitfinex', 'huobi', 'htx', 'crypto.com', 'bitget', 'mexc', 'robinhood', 'upbit', 'bithumb', 'gemini', 'bitstamp', 'coinex', 'poloniex', 'bitmart', 'lbank', 'bingx', 'phemex', 'tokocrypto'];
const FLAG_WORDS = ['exploiter', 'exploit', 'hacker', 'phishing', 'scam', 'drainer', 'sanctioned', 'stolen', 'fraud', 'attacker', 'theft'];
const BRIDGE_WORDS = ['bridge', 'gateway', 'portal', 'wormhole', 'layerzero', 'stargate', 'across', 'synapse', 'orbiter', 'debridge', 'cctp'];
const DEX_WORDS = ['uniswap', '1inch', 'curve', 'sushi', 'pancakeswap', 'balancer', 'router', 'swap'];
export const STABLE = ['USDT', 'USDC', 'DAI', 'BUSD', 'TUSD', 'USDP', 'FDUSD', 'USDE', 'PYUSD', 'LUSD', 'GUSD'];
// A spam token arrives with an invented supply and sometimes an invented rate: one Base
// wallet once read as $45.9 billion in. No single transfer or holding worth more than a
// billion dollars is printed as a value; it is left unpriced and counted instead.
export const IMPLAUSIBLE_USD = 1e9;
export const plausibleUsd = (amount, rate) => {
    const usd = Number(amount) * Number(rate);
    return Number.isFinite(usd) && usd > 0 && usd <= IMPLAUSIBLE_USD ? usd : null;
};
export const fmtAmt = (x, a = '') => {
    if (x == null || isNaN(x))
        return '?';
    const v = Math.abs(x);
    if (v >= 1000)
        return `${x.toLocaleString(undefined, { maximumFractionDigits: 0 })} ${a}`;
    if (v >= 1)
        return `${x.toFixed(3)} ${a}`;
    if (v >= 0.0001)
        return `${x.toFixed(6)} ${a}`;
    return `${x.toFixed(8)} ${a}`;
};
export const fmtUsd = (x) => {
    if (!x && x !== 0)
        return '';
    if (Math.abs(x) >= 1e6)
        return `$${(x / 1e6).toFixed(2)}M`;
    if (Math.abs(x) >= 1e3)
        return `$${(x / 1e3).toFixed(1)}k`;
    return `$${x.toFixed(0)}`;
};
export const short = (a = '') => (a.length > 14 ? `${a.slice(0, 6)}...${a.slice(-4)}` : a);
export const iso = (ts) => (ts ? new Date(ts * 1000).toISOString().replace('T', ' ').slice(0, 16) : '?');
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
export function label(addr, obj) {
    const seed = SEED[addr.toLowerCase()];
    const md = obj?.metadata || {};
    const tags = (md.tags || []).map((t) => t.name).filter(Boolean);
    const entity = (md.tags || []).map((t) => t.meta?.main_entity).filter(Boolean)[0] || null;
    const name = obj?.name || obj?.ens_domain_name || null;
    const blob = [entity || '', name || '', ...tags].join(' ').toLowerCase();
    let cat = null;
    if (seed)
        cat = seed[1];
    else if (/tornado|railgun|mixer/.test(blob))
        cat = 'mixer';
    else if (FLAG_WORDS.some((w) => blob.includes(w)))
        cat = 'flagged';
    else if (BRIDGE_WORDS.some((w) => blob.includes(w)) || tags.includes('Bridge'))
        cat = 'bridge';
    else if (entity && EXCHANGES.includes(String(entity).toLowerCase()))
        cat = 'exchange';
    else if (/exchange|hot wallet|deposit|cex/.test(blob))
        cat = 'exchange';
    else if (DEX_WORDS.some((w) => blob.includes(w)))
        cat = 'dex';
    else
        cat = obj?.is_contract ? 'contract' : 'eoa';
    return { label: seed ? seed[0] : (entity && name ? `${entity} (${name})` : entity || name || tags[0] || null), category: cat, entity };
}
export async function trace(addr, chain, progress) {
    const cfg = CHAINS[chain];
    if (cfg.kind === 'solana')
        return traceSolana(addr, progress);
    const flows = [];
    const warn = [];
    let btcRate = 0;
    let btcTxCount = 0;
    let selfObj = null;
    if (cfg.kind === 'mempool') {
        progress('Reading Bitcoin transfers');
        let txs = [];
        let last = null;
        for (let p = 0; p < 8 && txs.length < 250; p++) {
            const batch = await j(`${cfg.api}/api/address/${addr}/txs${last ? `/chain/${last}` : ''}`);
            if (!batch.length)
                break;
            txs = txs.concat(batch);
            last = batch[batch.length - 1].txid;
            if (batch.length < 25)
                break;
        }
        // the address object carries the real transaction count, so a short read cannot claim full history
        try {
            const a = await j(`${cfg.api}/api/address/${addr}`);
            btcTxCount = Number((a.chain_stats || a.chain || {}).tx_count || 0);
        }
        catch (e) { /* keep 0; the read then falls back to the 300-transfer rule */ }
        // price the coin, or every BTC row reads as zero
        try {
            const r = await j(`https://coins.llama.fi/prices/current/${cfg.price}`);
            btcRate = Number(r.coins?.[cfg.price]?.price) || 0;
        }
        catch (e) {
            warn.push('prices unavailable; USD columns are blank');
        }
        for (const t of txs) {
            const ts = t.status?.block_time;
            const ins = (t.vin || []).filter((v) => v.prevout?.scriptpubkey_address === addr);
            const outs = (t.vout || []).filter((v) => v.scriptpubkey_address === addr);
            const inVal = ins.reduce((s, v) => s + v.prevout.value, 0) / 1e8;
            const outVal = outs.reduce((s, v) => s + v.value, 0) / 1e8;
            if (inVal && !outVal) {
                for (const v of t.vout || [])
                    if (v.scriptpubkey_address && v.scriptpubkey_address !== addr)
                        flows.push({ ts, dir: 'out', cp: v.scriptpubkey_address, cpLabel: {}, asset: 'BTC', amount: v.value / 1e8, tx: t.txid, kind: 'native' });
            }
            else if (outVal && !inVal) {
                const senders = {};
                for (const v of t.vin || []) {
                    const a = v.prevout?.scriptpubkey_address;
                    if (a && a !== addr)
                        senders[a] = (senders[a] || 0) + v.prevout.value / 1e8;
                }
                for (const a of Object.keys(senders))
                    flows.push({ ts, dir: 'in', cp: a, cpLabel: {}, asset: 'BTC', amount: senders[a], tx: t.txid, kind: 'native' });
            }
        }
    }
    else {
        progress('Reading address profile');
        const profile = await j(`${cfg.api}/api/v2/addresses/${addr}`).catch(() => ({}));
        const counters = await j(`${cfg.api}/api/v2/addresses/${addr}/counters`).catch(() => ({}));
        const keepNative = (t) => Number(t.value || 0) > 0;
        const keepToken = (t) => { const v = Number(t.total?.value || 0) / 10 ** Number(t.total?.decimals || 18); return v > 0 && v <= 1e15; };
        async function page(path, max, params, keep) {
            let out = [];
            let next = null;
            let pages = 0;
            // count pages, not seconds: a wall clock made the read itself differ between a
            // fast run and a slow one
            while (out.length < max && pages < 6) {
                const q = { ...(params || {}) };
                if (next)
                    Object.assign(q, next);
                const qs = Object.keys(q).length ? `?${new URLSearchParams(Object.entries(q).map(([k, v]) => [k, String(v)]))}` : '';
                let data;
                try {
                    data = await j(`${cfg.api}${path}${qs}`);
                }
                catch (e) {
                    warn.push(`${path.split('/').pop()}: stopped early (${String(e?.message || e).slice(0, 40)})`);
                    break;
                }
                const items = data.items || [];
                if (!items.length)
                    break;
                for (const it of items)
                    if (keep(it))
                        out.push(it);
                next = data.next_page_params;
                pages++;
                if (!next)
                    break;
            }
            return out.slice(0, max);
        }
        progress('Reading native transfers');
        const native = await page(`/api/v2/addresses/${addr}/transactions`, 200, {}, keepNative);
        progress('Reading token transfers');
        const token = await page(`/api/v2/addresses/${addr}/token-transfers`, 200, { type: 'ERC-20' }, keepToken);
        progress('Reading internal transfers');
        const internal = await page(`/api/v2/addresses/${addr}/internal-transactions`, 60, {}, (t) => Number(t.value || 0) > 0);
        const me = addr.toLowerCase();
        for (const t of native) {
            const f = t.from || {};
            const to = t.to || {};
            const fh = (f.hash || '').toLowerCase();
            const th = (to.hash || '').toLowerCase();
            if (fh !== me && th !== me)
                continue;
            const val = Number(t.value || 0) / 1e18;
            const dir = fh === me ? 'out' : 'in';
            const cp = dir === 'out' ? to : f;
            const self = dir === 'out' ? f : to;
            if (self?.metadata || self?.name)
                selfObj = self;
            flows.push({ ts: Date.parse(t.timestamp) / 1000, dir, cp: (cp.hash || '').toLowerCase(), cpLabel: label((cp.hash || '').toLowerCase(), cp), asset: cfg.native, amount: val, tx: t.hash, kind: 'native' });
        }
        for (const t of token) {
            const f = t.from || {};
            const to = t.to || {};
            const fh = (f.hash || '').toLowerCase();
            const th = (to.hash || '').toLowerCase();
            if (fh !== me && th !== me)
                continue;
            const dec = Number(t.total?.decimals || 18);
            const amt = Number(t.total?.value || 0) / 10 ** dec;
            const dir = fh === me ? 'out' : 'in';
            const cp = dir === 'out' ? to : f;
            flows.push({ ts: Date.parse(t.timestamp) / 1000, dir, cp: (cp.hash || '').toLowerCase(), cpLabel: label((cp.hash || '').toLowerCase(), cp), asset: t.token?.symbol || '?', assetAddr: t.token?.address_hash || t.token?.address, amount: amt, rate: t.token?.exchange_rate ? Number(t.token.exchange_rate) : undefined, tx: t.transaction_hash, kind: 'erc20' });
        }
        for (const t of internal) {
            const f = t.from || {};
            const to = t.to || {};
            const fh = (f.hash || '').toLowerCase();
            const th = (to.hash || '').toLowerCase();
            if (fh !== me && th !== me)
                continue;
            const val = Number(t.value || 0) / 1e18;
            const dir = th === me ? 'in' : 'out';
            const cp = dir === 'out' ? to : f;
            flows.push({ ts: Date.parse(t.timestamp) / 1000, dir, cp: (cp.hash || '').toLowerCase(), cpLabel: label((cp.hash || '').toLowerCase(), cp), asset: cfg.native, amount: val, tx: t.transaction_hash, kind: 'internal' });
        }
        // prices
        progress('Pricing transfers');
        try {
            const rates = await j(`https://coins.llama.fi/prices/current/${[cfg.price, 'coingecko:ethereum'].join(',')}`);
            const nativeRate = rates.coins?.[cfg.price]?.price;
            let rejected = 0;
            for (const f of flows) {
                const r = f.asset === cfg.native ? nativeRate : (STABLE.includes(f.asset) ? 1 : f.rate);
                if (!r)
                    continue;
                // Spam tokens carry invented exchange rates; a single transfer worth more than
                // a billion dollars is a fake price, not a finding. Leave it unpriced.
                const usd = plausibleUsd(f.amount, r);
                if (usd == null) {
                    rejected++;
                    continue;
                }
                f.usd = usd;
            }
            if (rejected)
                warn.push(`${rejected} transfer(s) left unpriced: the token price implied an implausible value (spam token)`);
        }
        catch (e) {
            warn.push('prices unavailable; USD columns are blank');
        }
        return finish(addr, chain, flows.filter((f) => f.ts && f.cp && f.cp !== me && f.amount > 0), profile, counters, warn, selfObj);
    }
    for (const f of flows)
        if (btcRate)
            f.usd = f.amount * btcRate;
    return finish(addr, chain, flows.filter((f) => f.ts && f.amount > 0), {}, { transactions_count: btcTxCount }, warn, null);
}
function finish(addr, chain, flows, profile, counters, warn, selfObj) {
    flows.sort((a, b) => a.ts - b.ts);
    const cfg = CHAINS[chain];
    const known = Number(counters?.transactions_count || 0) + Number(counters?.token_transfers_count || 0);
    const window = {
        from: flows[0]?.ts || 0, to: flows[flows.length - 1]?.ts || 0, transfers: flows.length,
        known: known || null, // no counter means no proof: never claim a full history from a partial read
        complete: known > 0 ? flows.length >= 0.9 * known : false,
    };
    const tags = (selfObj?.metadata?.tags || profile?.metadata?.tags || []).map((t) => t.name).filter(Boolean);
    const isContract = !!(profile?.is_contract || selfObj?.is_contract);
    const impls = profile?.implementations || selfObj?.implementations || [];
    const name = profile?.name || selfObj?.name || profile?.ens_domain_name || '';
    const totals = {};
    for (const f of flows) {
        const t = totals[f.asset] = totals[f.asset] || { in: 0, out: 0, usdIn: 0, usdOut: 0 };
        if (f.dir === 'in') {
            t.in += f.amount;
            t.usdIn += f.usd || 0;
        }
        else {
            t.out += f.amount;
            t.usdOut += f.usd || 0;
        }
    }
    const cps = {};
    for (const f of flows) {
        const c = cps[f.cp] = cps[f.cp] || { addr: f.cp, label: f.cpLabel || {}, in: 0, out: 0, usdIn: 0, usdOut: 0, count: 0, first: f.ts, last: f.ts };
        c[f.dir] += f.amount;
        c[f.dir === 'in' ? 'usdIn' : 'usdOut'] += f.usd || 0;
        c.count++;
        c.first = Math.min(c.first, f.ts);
        c.last = Math.max(c.last, f.ts);
        if (!c.label?.label && f.cpLabel?.label)
            c.label = f.cpLabel;
    }
    const findings = [];
    const ev = (f, note = '') => ({ ts: f.ts, tx: f.tx, amount: f.amount, asset: f.asset, usd: f.usd, cp: f.cp, cpLabel: f.cpLabel?.label, dir: f.dir, note });
    const winNote = () => {
        const base = `Window read: ${window.transfers} transfers from ${iso(window.from).slice(0, 10)} to ${iso(window.to).slice(0, 10)}`;
        if (window.complete)
            return `${base}, which is the address's full history.`;
        return `${base}, older history not read, so absence here is not proof of absence.`;
    };
    const add = (key, title, conf, summary, evidence = [], rank = 5) => findings.push({ key, title, conf, summary, evidence, rank });
    if (tags.length) {
        const risky = tags.some((t) => FLAG_WORDS.some((w) => t.toLowerCase().includes(w)));
        add('tags', 'Explorer tags on this address', risky ? 'high' : 'medium', `Public tags: ${tags.slice(0, 8).join(', ')}.${risky ? ' A sanctioned or exploit tag is a hard fact from the explorer, not a heuristic.' : ''}`, [], risky ? 10 : 4);
    }
    const outFlows = flows.filter((f) => f.dir === 'out');
    const inFlows = flows.filter((f) => f.dir === 'in');
    const ex = outFlows.filter((f) => f.cpLabel?.category === 'exchange' && ((f.usd || 0) >= 1 || f.kind === 'native'));
    if (ex.length) {
        const by = {};
        for (const f of ex) {
            const k = f.cpLabel?.entity || f.cpLabel?.label || short(f.cp);
            by[k] = by[k] || { n: 0, usd: 0 };
            by[k].n++;
            by[k].usd += f.usd || 0;
        }
        add('exchange', 'Exchange deposits (cash-out points)', 'high', 'Outbound to exchange-labelled addresses: ' + Object.entries(by).map(([k, v]) => `${k} (${v.n}, ${fmtUsd(v.usd) || 'unpriced'})`).join('; ') + '. These are addresses an exchange can act on.', ex.slice(0, 5).map((f) => ev(f, f.cpLabel?.label)), 9);
    }
    else {
        add('exchange', 'Exchange deposits (cash-out points)', 'high', 'None found: no outbound transfer in the window went to an address the explorer labels as an exchange. ' + winNote() + ' An unlabelled deposit address looks like an ordinary wallet, which is the main blind spot of a label check.', [], 7);
    }
    const br = flows.filter((f) => f.cpLabel?.category === 'bridge');
    add('bridges', 'Cross-chain hop', br.length ? 'medium' : 'medium', br.length ? `Interacted with ${new Set(br.map((f) => f.cpLabel?.label || f.cp)).size} bridge contract(s): ${[...new Set(br.map((f) => f.cpLabel?.label || short(f.cp)))].slice(0, 4).join(', ')}. The destination chain is not visible from this chain alone.`
        : 'None found: no bridge contract in the window read. ' + winNote(), br.slice(0, 4).map((f) => ev(f, f.cpLabel?.label)), br.length ? 8 : 4);
    const mx = flows.filter((f) => f.cpLabel?.category === 'mixer');
    add('mixers', 'Mixer interaction', 'high', mx.length ? `${mx.length} transfer(s) to a mixing contract. Amounts and timing on both sides of a mixer are the usual way through.`
        : 'None found: no transfer to a known mixing contract in the window read. ' + winNote() + ' Mixers are found by contract label, so an unknown mixer will not appear.', mx.slice(0, 5).map((f) => ev(f, f.cpLabel?.label)), mx.length ? 9 : 5);
    const flaggedOut = outFlows.filter((f) => f.cpLabel?.category === 'flagged');
    const flaggedIn = inFlows.filter((f) => f.cpLabel?.category === 'flagged');
    if (flaggedOut.length)
        add('flagged', 'Outbound to already-tagged addresses', 'high', `${flaggedOut.length} transfer(s) out to ${new Set(flaggedOut.map((f) => f.cp)).size} address(es) the explorer tags as exploit/phishing/sanctioned.`, flaggedOut.slice(0, 5).map((f) => ev(f, f.cpLabel?.label)), 9);
    if (flaggedIn.length)
        add('dust', 'Dust from already-tagged addresses', 'low', `${flaggedIn.length} inbound transfer(s) came from tagged addresses. Inbound dust is usually address poisoning aimed at this wallet, not evidence against it.`, flaggedIn.slice(0, 3).map((f) => ev(f)), 2);
    // funding
    const nativeIn = inFlows.filter((f) => f.kind === 'native' && f.asset === cfg.native);
    if (nativeIn.length) {
        const first = nativeIn[0];
        if (!window.complete)
            add('funding', 'Where the money came from', 'low', `Earliest inflow in the window: ${fmtAmt(first.amount, first.asset)} from ${short(first.cp)} on ${iso(first.ts)}. ${winNote()} Because the window is partial, no gas-money claim is made.`, [ev(first)], 5);
        else if (first.amount <= 0.01 && inFlows.length > 3 && outFlows.length > 0
            && (outFlows.reduce((s2, f) => s2 + (f.usd || 0), 0) >= 100 * (first.usd || 0.0000001)))
            add('gas', 'Funded with gas money', 'high', `First native transfer in was ${fmtAmt(first.amount, first.asset)} from ${short(first.cp)} on ${iso(first.ts)}. A wallet that only receives enough for fees is usually a fresh address funded by the operator of the sending wallet.`, [ev(first)], 9);
        else
            add('funding', 'Where the money came from', 'medium', `Earliest native inflow: ${fmtAmt(first.amount, first.asset)} from ${short(first.cp)} on ${iso(first.ts)}.`, [ev(first)], 7);
    }
    // pass-through
    const pairs = [];
    const used = new Set();
    for (const i of inFlows)
        for (const o of outFlows) {
            if (used.has(o.tx) || o.asset !== i.asset || i.amount <= 0)
                continue;
            const dt = o.ts - i.ts;
            if (dt < 0 || dt > 86400)
                continue;
            if (Math.abs(o.amount - i.amount) / i.amount <= 0.03) {
                pairs.push([i, o, dt]);
                used.add(o.tx);
                break;
            }
        }
    if (pairs.length)
        add('pass', 'Same-size relay (pass-through)', 'high', `${pairs.length} inbound transfer(s) were followed within 24h by an outbound of the same asset within 3% of the amount. Money that arrives and leaves at the same size is usually being relayed, not spent.`, pairs.slice(0, 5).map(([i, o, dt]) => ev(i, `in, out ${Math.round(dt / 60)} min later`)), 8);
    // consolidation
    let best = null;
    for (const o of outFlows) {
        const win = inFlows.filter((f) => f.asset === o.asset && f.ts <= o.ts && o.ts - f.ts <= 3 * 86400 && f.amount >= 0.005 * o.amount);
        const senders = new Set(win.map((f) => f.cp));
        if (senders.size >= 3) {
            const tot = win.reduce((s, f) => s + f.amount, 0);
            if (tot > 0 && tot >= 0.5 * o.amount && tot <= 2 * o.amount && (!best || senders.size > best[1]))
                best = [o, senders.size, win, tot];
        }
    }
    if (best)
        add('consolidation', `Consolidation: ${best[1]} senders into one transfer`, 'high', `${best[1]} distinct addresses sent ${fmtAmt(best[3], best[0].asset)} in the 72h before ${fmtAmt(best[0].amount, best[0].asset)} left on ${iso(best[0].ts)}. Consolidation is how operators gather proceeds before a cash-out.`, best[2].slice(0, 5).map((f) => ev(f)), 8);
    // fan-out
    for (const i of inFlows.filter((f) => (f.usd || 0) >= 500)) {
        const win = outFlows.filter((o) => o.ts >= i.ts && o.ts - i.ts <= 86400);
        const dests = new Set(win.map((o) => o.cp));
        if (dests.size >= 4 && win.reduce((s, o) => s + o.amount, 0) >= 0.5 * i.amount) {
            add('fanout', `Fan-out: one inflow split to ${dests.size} addresses`, 'medium', `After receiving ${fmtAmt(i.amount, i.asset)} on ${iso(i.ts)}, the address sent to ${dests.size} different addresses within 24h.`, win.slice(0, 5).map((o) => ev(o)), 7);
            break;
        }
    }
    // dormant
    let dorm = null;
    for (let k = 1; k < flows.length; k++) {
        const gap = flows[k].ts - flows[k - 1].ts;
        if (gap >= 180 * 86400 && ((flows[k].usd || 0) >= 100 || flows[k].amount >= 0.5) && (!dorm || gap > dorm[0]))
            dorm = [gap, flows[k - 1], flows[k]];
    }
    if (dorm)
        add('dormant', `Dormant for ${Math.round(dorm[0] / 86400)} days, then moved`, 'medium', `No activity between ${iso(dorm[1].ts)} and ${iso(dorm[2].ts)}, then ${fmtAmt(dorm[2].amount, dorm[2].asset)} moved. Old wallets waking up is one of the strongest signals in a theft case.`, [ev(dorm[1]), ev(dorm[2])], 6);
    // distinctive amounts
    const odd = flows.filter((f) => f.asset !== 'USDT' && f.asset !== 'USDC' && f.amount > 0 && Math.abs(f.amount - Number(f.amount.toFixed(3))) > 1e-9 && (f.usd || 0) >= 100);
    if (odd.length >= 2)
        add('amounts', 'Distinctive amounts worth matching elsewhere', 'low', 'Amounts with unusual precision are fingerprints: the same odd figure on the other side of a mixer or bridge is a demix lead.', odd.slice(-6).map((f) => ev(f)), 4);
    findings.sort((a, b) => b.rank - a.rank);
    const distinctIn = new Set(inFlows.map((f) => f.cp)).size;
    const distinctOut = new Set(outFlows.map((f) => f.cp)).size;
    const outUsd = outFlows.reduce((s, f) => s + (f.usd || 0), 0);
    const exUsd = ex.reduce((s, f) => s + (f.usd || 0), 0);
    let role = 'wallet';
    let why = 'ordinary transfer pattern';
    if (isContract && impls.length) {
        role = 'delegated EOA';
        why = 'delegates to a contract (EIP-7702); treat it as a wallet';
    }
    else if (isContract) {
        role = 'contract';
        why = 'holds contract code';
    }
    else if (distinctIn >= 5 && distinctOut <= 2 && outUsd > 0 && exUsd / outUsd > 0.5) {
        role = 'deposit address';
        why = `${distinctIn} senders in, ${distinctOut} destinations out, most value to exchanges`;
    }
    else if (outUsd > 0 && exUsd / outUsd >= 0.6) {
        role = 'cash-out wallet';
        why = `${Math.round((exUsd / outUsd) * 100)}% of outgoing value went to exchange-labelled addresses`;
    }
    else if (distinctIn >= 5 && distinctOut >= 5) {
        role = 'hub wallet';
        why = `${distinctIn} distinct senders, ${distinctOut} distinct destinations`;
    }
    return { addr, chain, name, role, why, totals, cps: Object.values(cps), flows, findings, window, warn, tags };
}
// ------------------------------------------------------------------ solana
const SOL_PROGRAMS = new Set([
    '11111111111111111111111111111111', 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
    'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL', 'ComputeBudget111111111111111111111111111111',
    'SysvarRent111111111111111111111111111111111', 'Vote111111111111111111111111111111111111111',
]);
export async function traceSolana(addr, progress, maxSigs = 60) {
    const rpc = CHAINS.solana.api;
    const warn = [];
    const rpcCall = async (method, params) => {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 12000);
        try {
            const r = await fetch(rpc, {
                method: 'POST', headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: ctl.signal,
            });
            if (!r.ok)
                throw new Error(`${r.status}`);
            const j = await r.json();
            if (j.error)
                throw new Error(j.error.message || 'rpc error');
            return j.result;
        }
        finally {
            clearTimeout(timer);
        }
    };
    progress('Reading Solana signatures');
    let sigs = [];
    try {
        sigs = await rpcCall('getSignaturesForAddress', [addr, { limit: maxSigs }]) || [];
    }
    catch (e) {
        warn.push(`Solana RPC: ${String(e?.message || e).slice(0, 60)} - the public endpoint rate-limits`);
    }
    if (!sigs.length) {
        warn.push('this RPC returned no signatures: public Solana endpoints that allow browser requests keep an incomplete index, so inactive accounts can come back empty even when history exists');
    }
    const ok = sigs.filter((s) => !s.err);
    const flows = [];
    let partial = false;
    const deadline = Date.now() + 40000;
    const txs = [];
    for (let i = 0; i < ok.length; i += 10) {
        if (Date.now() > deadline) {
            warn.push('stopped at the time budget: older signatures not read');
            break;
        }
        const chunk = ok.slice(i, i + 10);
        progress(`Reading transactions ${i + 1}–${i + chunk.length} of ${ok.length}`);
        try {
            const body = chunk.map((s, k) => ({ jsonrpc: '2.0', id: k, method: 'getTransaction',
                params: [s.signature, { maxSupportedTransactionVersion: 0, encoding: 'jsonParsed' }] }));
            const r = await fetch(rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
            const arr = await r.json();
            const list = Array.isArray(arr) ? arr : [arr];
            const byId = new Map(list.map((x) => [x.id, x.result]));
            chunk.forEach((s, k) => { const t = byId.get(k); if (t?.meta)
                txs.push({ sig: s.signature, tx: t, blockTime: s.blockTime }); });
        }
        catch (e) {
            warn.push(`transaction batch failed (${String(e?.message || e).slice(0, 40)}); the window is partial`);
            partial = true;
        }
    }
    for (const { sig, tx, blockTime } of txs) {
        const s = { signature: sig, blockTime };
        const keys = (tx.transaction?.message?.accountKeys || []).map((k) => (typeof k === 'string' ? k : k.pubkey));
        const pre = tx.meta.preBalances || [];
        const post = tx.meta.postBalances || [];
        const ts = tx.blockTime || s.blockTime || 0;
        const idx = keys.indexOf(addr);
        if (idx >= 0 && pre[idx] != null && post[idx] != null) {
            const mine = (post[idx] - pre[idx]) / 1e9;
            if (Math.abs(mine) > 0.000000001) {
                let best = -1;
                let bestDelta = 0;
                for (let i = 0; i < keys.length; i++) {
                    if (i === idx || pre[i] == null)
                        continue;
                    const d = (post[i] - pre[i]) / 1e9;
                    if (mine < 0 && d > bestDelta) {
                        bestDelta = d;
                        best = i;
                    }
                    if (mine > 0 && d < bestDelta) {
                        bestDelta = d;
                        best = i;
                    }
                }
                if (best >= 0 && !SOL_PROGRAMS.has(keys[best])) {
                    const amt = Math.min(Math.abs(mine), Math.abs(bestDelta));
                    flows.push({ ts, dir: mine < 0 ? 'out' : 'in', cp: keys[best], cpLabel: {}, asset: 'SOL', amount: amt, tx: s.signature, kind: 'native' });
                }
            }
        }
        const before = new Map();
        for (const b of tx.meta.preTokenBalances || [])
            before.set(b.accountIndex, b);
        const after = new Map();
        for (const b of tx.meta.postTokenBalances || [])
            after.set(b.accountIndex, b);
        const indices = new Set([...before.keys(), ...after.keys()]);
        for (const i of indices) {
            const b = before.get(i);
            const a = after.get(i);
            const owner = a?.owner || b?.owner;
            const decimals = a?.uiTokenAmount?.decimals ?? b?.uiTokenAmount?.decimals ?? 0;
            const d = (a?.uiTokenAmount?.uiAmount || 0) - (b?.uiTokenAmount?.uiAmount || 0);
            if (!owner || owner === addr || Math.abs(d) < 1e-9)
                continue;
            const mint = a?.mint || b?.mint || 'token';
            const raw = Math.abs(d);
            if (raw > 1e15)
                continue;
            flows.push({
                ts, dir: d < 0 ? 'in' : 'out', cp: owner, cpLabel: {}, asset: mint.slice(0, 4) + '…' + mint.slice(-4),
                assetAddr: mint, amount: raw, tx: s.signature, kind: 'spl',
            });
        }
    }
    // token symbols (Jupiter's public token list, no key)
    const mints = [...new Set(flows.filter((f) => f.assetAddr).map((f) => f.assetAddr))].slice(0, 8);
    if (mints.length) {
        progress('Naming tokens');
        await Promise.all(mints.map(async (m) => {
            try {
                const r = await fetch(`https://lite-api.jup.ag/tokens/v2/search?query=${m}`);
                const j = await r.json();
                const sym = Array.isArray(j) ? j[0]?.symbol : null;
                if (sym)
                    for (const f of flows)
                        if (f.assetAddr === m)
                            f.asset = sym;
            }
            catch (e) { /* keep the mint fragment */ }
        }));
    }
    // prices
    progress('Pricing transfers');
    try {
        const mints = [...new Set(flows.filter((f) => f.assetAddr).map((f) => f.assetAddr))].slice(0, 20);
        const ids = ['coingecko:solana', ...mints.map((m) => `solana:${m}`)];
        const r = await fetch(`https://coins.llama.fi/prices/current/${ids.join(',')}`);
        const j = await r.json();
        const sol = j.coins?.['coingecko:solana']?.price;
        for (const f of flows) {
            const rate = f.asset === 'SOL' ? sol : (f.assetAddr ? j.coins?.[`solana:${f.assetAddr}`]?.price : undefined);
            if (rate)
                f.usd = f.amount * rate;
        }
    }
    catch (e) {
        warn.push('prices unavailable; USD columns are blank');
    }
    const res = finish(addr, 'solana', flows.filter((f) => f.ts && f.amount > 0), {}, {}, warn, null);
    res.window.complete = ok.length < maxSigs && !partial;
    return res;
}
