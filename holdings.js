// What the wallet still holds right now. Same public sources as the rest of the page.
// Every asset that cannot be priced is listed with its amount and no value, never a guess.
import { CHAINS } from './analyze.js';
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
async function prices(ids) {
    if (!ids.length)
        return {};
    try {
        const r = await j(`https://coins.llama.fi/prices/current/${ids.join(',')}`);
        const out = {};
        for (const k of Object.keys(r.coins || {}))
            out[k] = Number(r.coins[k].price) || 0;
        return out;
    }
    catch {
        return {};
    }
}
export async function fetchHoldings(addr, chain) {
    const cfg = CHAINS[chain];
    const asOf = Date.now() / 1000;
    if (cfg.kind === 'mempool') {
        try {
            const a = await j(`${cfg.api}/api/address/${addr}`);
            const st = a.chain_stats || a.chain || {};
            const sats = (st.funded_txo_sum || 0) - (st.spent_txo_sum || 0);
            const amount = sats / 1e8;
            const p = await prices([cfg.price]);
            const usd = p[cfg.price] ? amount * p[cfg.price] : undefined;
            return {
                assets: [{ symbol: 'BTC', name: 'Bitcoin', amount, usd, priced: usd != null }],
                totalUsd: usd || 0, unpriced: usd == null ? 1 : 0,
                note: 'Bitcoin has one asset, so this is the whole balance.',
                source: 'mempool.space', asOf,
            };
        }
        catch (e) {
            return { assets: [], totalUsd: 0, unpriced: 0, note: `mempool.space could not give balances (${String(e?.message || e).slice(0, 30)}).`, source: 'mempool.space', asOf };
        }
    }
    if (cfg.kind === 'solana') {
        const rpc = cfg.api;
        const call = async (method, params) => {
            const r = await fetch(rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
            const jr = await r.json();
            if (jr.error)
                throw new Error(jr.error.message || 'rpc error');
            return jr.result;
        };
        try {
            const bal = await call('getBalance', [addr]);
            const sol = (bal?.value || 0) / 1e9;
            const tok = await call('getTokenAccountsByOwner', [addr, { programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' }, { encoding: 'jsonParsed' }]);
            const rows = [];
            for (const acc of tok?.value || []) {
                const info = acc.account?.data?.parsed?.info;
                const amt = Number(info?.tokenAmount?.uiAmount || 0);
                if (info?.mint && amt > 0)
                    rows.push({ mint: info.mint, amount: amt, decimals: info.tokenAmount?.decimals || 0 });
            }
            const mints = rows.slice(0, 12).map((r) => r.mint);
            const ids = [cfg.price, ...mints.map((m) => `solana:${m}`)];
            const p = await prices(ids);
            const assets = [{ symbol: 'SOL', name: 'Solana', amount: sol, usd: p[cfg.price] ? sol * p[cfg.price] : undefined, priced: !!p[cfg.price] }];
            for (const r of rows) {
                const rate = p[`solana:${r.mint}`];
                assets.push({ symbol: `${r.mint.slice(0, 4)}…${r.mint.slice(-4)}`, amount: r.amount, usd: rate ? r.amount * rate : undefined, addr: r.mint, priced: !!rate });
            }
            // name the tokens we could price
            await Promise.all(assets.filter((a) => a.addr && a.priced).map(async (a) => {
                try {
                    const r = await fetch(`https://lite-api.jup.ag/tokens/v2/search?query=${a.addr}`);
                    const jj = await r.json();
                    if (Array.isArray(jj) && jj[0]?.symbol)
                        a.symbol = jj[0].symbol;
                }
                catch { /* keep the mint fragment */ }
            }));
            const total = assets.reduce((s, a) => s + (a.usd || 0), 0);
            return {
                assets, totalUsd: total, unpriced: assets.filter((a) => !a.priced).length,
                note: 'Solana balances come from the public RPC; the token list is capped at the first 12 token accounts.',
                source: 'solana-rpc.publicnode.com', asOf,
            };
        }
        catch (e) {
            return { assets: [], totalUsd: 0, unpriced: 0, note: `The browser-safe Solana RPC could not give balances (${String(e?.message || e).slice(0, 40)}).`, source: 'solana-rpc.publicnode.com', asOf };
        }
    }
    // Blockscout chains: native coin from the address object, tokens from token-balances
    try {
        const [profile, tokens] = await Promise.all([
            j(`${cfg.api}/api/v2/addresses/${addr}`).catch(() => null),
            j(`${cfg.api}/api/v2/addresses/${addr}/token-balances`).catch(() => null),
        ]);
        if (!profile && !tokens)
            throw new Error('no answer');
        const assets = [];
        const wei = Number(profile?.coin_balance || 0);
        const nativeAmt = wei / 1e18;
        const ids = [cfg.price];
        const tokRows = Array.isArray(tokens) ? tokens : [];
        for (const t of tokRows.slice(0, 15)) {
            const a = t.token?.address_hash || t.token?.address;
            if (a)
                ids.push(`ethereum:${a}`);
        }
        const p = await prices(ids);
        const nativeUsd = p[cfg.price] ? nativeAmt * p[cfg.price] : undefined;
        if (nativeAmt > 0)
            assets.push({ symbol: cfg.native, amount: nativeAmt, usd: nativeUsd, priced: !!p[cfg.price] });
        for (const t of tokRows.slice(0, 15)) {
            const dec = Number(t.token?.decimals || 18);
            const amount = Number(t.value || 0) / 10 ** dec;
            if (!(amount > 0))
                continue;
            const a = t.token?.address_hash || t.token?.address;
            const rate = (a && p[`ethereum:${a}`]) || Number(t.token?.exchange_rate || 0);
            const rawUsd = rate ? amount * rate : 0;
            // a spam token's invented rate must not become a headline balance
            const usd = rawUsd > 1e9 || !isFinite(rawUsd) ? undefined : (rawUsd || undefined);
            assets.push({
                symbol: t.token?.symbol || '?', name: t.token?.name, amount,
                usd, addr: a, priced: !!usd,
            });
        }
        assets.sort((x, y) => (y.usd || 0) - (x.usd || 0));
        const total = assets.reduce((s, a) => s + (a.usd || 0), 0);
        return {
            assets, totalUsd: total, unpriced: assets.filter((a) => !a.priced).length,
            note: 'Balances are read now, not at the time of the transfers, so they are the wallet as it stands today.',
            source: new URL(cfg.api).host, asOf,
        };
    }
    catch (e) {
        return { assets: [], totalUsd: 0, unpriced: 0, note: `${new URL(cfg.api).host} could not give balances for this address (${String(e?.message || e).slice(0, 40)}). Nothing is guessed in place of it.`, source: new URL(cfg.api).host, asOf };
    }
}
