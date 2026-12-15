# zflow — deploy guide

A fund-flow tracer: paste a wallet, get where the money came from and where it went.
It reads public block explorers directly from the browser. No server, no database, no accounts.

Three ways to have it:

| Version | What it is | Who runs it |
|---|---|---|
| Hosted page | The Instinct File page (private link) | Nothing to run; open the link |
| Standalone site | `index.html` + `app.js` + `analyze.js` + `style.css` in this folder | Any static host: Vercel, Netlify, nginx, GitHub Pages |
| Python CLI | `zflow.py` from the zip | Your machine, for batch work and JSON output |

This guide covers the standalone site: what it needs, how to run it locally, and how to deploy it to Vercel and to a plain VPS.

---

## 1. What it needs

**No API keys. No environment variables. No build step.**

The page talks to these public endpoints, straight from the browser:

| Endpoint | Used for | Key | Limits |
|---|---|---|---|
| `https://eth.blockscout.com` | Ethereum transfers, labels, tags | none | ~10 req/s; be polite |
| `https://base.blockscout.com` | Base | none | same |
| `https://arbitrum.blockscout.com` | Arbitrum | none | same |
| `https://polygon.blockscout.com` | Polygon | none | same |
| `https://celo.blockscout.com` | Celo | none | same |
| `https://explorer.optimism.io` | Optimism transfers | none | same |
| `https://mempool.space` | Bitcoin transfers | none | ~1 req/s suggested |
| `https://coins.llama.fi` | USD prices at run time | none | generous |
| `https://solana-rpc.publicnode.com` | Solana signatures and transactions (browser) | none | **incomplete signature index** - see below |
| `https://lite-api.jup.ag` | Solana token symbols | none | generous |

Because the calls happen in the visitor's browser, the site itself does no server work. That also means:

- **CORS matters.** Each endpoint must allow browser requests. All four above answer `Access-Control-Allow-Origin: *` today. If an endpoint ever drops that, the page shows a "Source problems this run" note instead of failing silently.
- **No secrets to leak.** There is nothing to put in a `.env`.
- **Your host only serves four static files.**

Optional, if you later add a paid data source: put its key behind your own small proxy, never in `app.js`. Anything in a static file is public.

---

## 2. Run it locally

Any static file server works. Python is the shortest path:

    cd zflow-standalone
    python3 -m http.server 8000

Open http://localhost:8000 — paste an address, or open:

    http://localhost:8000/?address=0x098B716B8Aaf21512996dC57EB0615e2383E2f96

`?address=` runs a trace on load, which is handy for sharing a specific case. `&chain=bitcoin` switches chain.

Opening `index.html` directly from the filesystem mostly works, but some browsers block `fetch` from `file://`. Use the local server.

---

## 3. Deploy to Vercel

**Option A — CLI (fastest):**

    npm i -g vercel        # once
    cd zflow-standalone
    vercel                 # first run: log in, accept defaults
    vercel --prod          # publish to the production URL

Vercel asks for a project name and serves the folder as-is. There is no build step; if it asks for a framework, choose **Other** and leave the build command empty, with the output directory as the project root.

**Option B — dashboard:** drag the `zflow-standalone` folder onto https://vercel.com/new and deploy.

**Option C — Git:** push the folder to a repo, import it in Vercel, framework preset **Other**, no build command, output directory `.`.

The included `vercel.json` adds `cleanUrls` and two safe headers. Nothing else is configured, on purpose.

Result: `https://<project>.vercel.app`. Put it behind a custom domain in Project → Settings → Domains.

---

## 4. Deploy to a plain VPS

Tested shape: Ubuntu 22.04 or newer, nginx, a domain pointed at the box.

**Copy the files:**

    rsync -av zflow-standalone/ user@your-server:/var/www/zflow/

**nginx site** — `/etc/nginx/sites-available/zflow`:

    server {
        listen 80;
        server_name tracer.example.com;
        root /var/www/zflow;
        index index.html;

        location / {
            try_files $uri $uri/ /index.html;
        }

        # the data files are small; let the browser keep the code, never the data
        location ~* \.(js|css)$ {
            add_header Cache-Control "public, max-age=3600";
        }

        add_header X-Content-Type-Options nosniff;
        add_header Referrer-Policy strict-origin-when-cross-origin;
    }

**Enable it and get HTTPS:**

    ln -s /etc/nginx/sites-available/zflow /etc/nginx/sites-enabled/zflow
    nginx -t && systemctl reload nginx
    apt install -y certbot python3-certbot-nginx
    certbot --nginx -d tracer.example.com

HTTPS is worth doing: the page calls `https://` endpoints, and a plain-HTTP page is a worse look for something you send to people.

**Permissions:** nginx only needs read access. `chown -R www-data:www-data /var/www/zflow` is enough. There is no write path, no upload, no database.

**Updating:** replace the files and reload nginx. Nothing to migrate.

---

## 5. Using the tracer

1. Paste an address. EVM addresses start `0x`; Bitcoin addresses work under the Bitcoin chain.
2. Wait 20–40 seconds on a busy wallet. The page shows what it is reading.
3. Read the result top to bottom:
   - **Value in / value out** — totals priced at run time.
   - **Money flow** — the subject in the middle; inflows left, outflows right. Bubble size is value, edge thickness is value, teal is in, coral is out. Shapes: circle wallet, square exchange, diamond bridge, dashed hexagon mixer, double ring tagged/sanctioned. Hover a bubble for the address, tag and amount.
   - **Findings** — each with a confidence label, the reason it fired, and the transactions behind it. Gas funding, consolidation, fan-out, same-size relay, peel chain, exchange deposits, bridge hops, mixer hits, dormancy, odd amounts worth matching.
   - **Counterparties** — every address with in/out totals and whatever label the explorer has.
   - **What this cannot tell you** — the limits, on the page, always.
4. A trace is shareable: the URL carries `?address=`.

---

## 6. Chain coverage: what is read, and what is refused

| Chain | Source | Status |
|---|---|---|
| Ethereum | `eth.blockscout.com` | full: transfers, tokens, internals, labels |
| Base | `base.blockscout.com` | full: transfers, tokens, internals, labels |
| Arbitrum | `arbitrum.blockscout.com` | full: transfers, tokens, internals, labels |
| Optimism | `explorer.optimism.io` | full: transfers, tokens, internals, labels |
| Polygon | `polygon.blockscout.com` | full: transfers, tokens, internals, labels |
| Celo | `celo.blockscout.com` | full: transfers, tokens, internals, labels |
| Bitcoin | `mempool.space` | transfers only; no address labels, so no exchange naming |
| Solana | `solana-rpc.publicnode.com` | partial: incomplete signature index, no labels |
| Gnosis, Linea, Scroll, Blast, Avalanche | - | refused: their explorers block scripted browser requests or need a key |
| BSC | - | refused: BscScan only, needs a key |

"Refused" is deliberate: those chains are not in the picker at all. A chain that cannot be read is not shown as an empty result, because an empty result reads as "this wallet did nothing".

A note on Base, Arbitrum and Polygon: from a script (curl, a server) their Blockscout instances answer **403** behind Cloudflare. From a real browser they answer **200** with CORS. That is why the page reads them and the Python CLI does not.

## 7. Solana: which RPC, and why it is the weak chain in the browser

Solana needs a JSON-RPC endpoint, and the choice matters more than on EVM.

- **The page uses `solana-rpc.publicnode.com`.** It is the only free endpoint I found that accepts requests from a browser (CORS `*`).
- **The official endpoint cannot be used from a page.** `api.mainnet-beta.solana.com` answers **403** to any request carrying a browser `Origin` header, which every cross-site fetch has. It works fine from a server or the CLI.
- **publicnode's signature index is incomplete.** For two inactive accounts it returned 0 signatures where `api.mainnet-beta.solana.com` returned 3. So an old wallet can look empty in the browser even though its history exists.
- The page says so instead of looking empty: when the RPC returns no signatures, it prints a warning naming the incomplete index.

**The reliable Solana path today is the CLI**, which talks to `api.mainnet-beta.solana.com` with no CORS problem:

    python3 zflow.py trace <SOLANA_ADDRESS> --chain solana --out solana.html

**If you need Solana correct in the browser**, put a keyed RPC behind a tiny proxy you control and point `CHAINS.solana.api` in `analyze.js` at it:

    # never put a key in the static files; the page's JS is public
    https://your-proxy.example.com/solana   ->   https://mainnet.helius-rpc.com/?api-key=...

That is a different deployment shape (one small server), and it is the honest way to get full Solana history in a browser. A key pasted into `app.js` is a public key.

Other Solana limits worth knowing before you promise anything:
- No free address-label source, so exchange, mixer and bridge detection return "none found" on Solana. The tool will not guess.
- Public RPCs rate-limit: a run can come back partial. The page and the CLI both say "the window is partial" when a batch fails, and they refuse to claim a wallet's first funding from a partial window.

## 8. What it cannot do (also stated on the page)

- One chain per run. A bridge hop is recorded, not followed to the far side.
- Exchange names come from the explorer's public tags only. An unlabelled deposit address looks like an ordinary wallet, and that is the biggest blind spot.
- No attribution. The tool never names a person; that needs offchain evidence and usually a legal process.
- Heuristics find patterns, not proof. Every finding prints the transfers behind it so it can be argued with.
- Bitcoin has no free label source here, so BTC exchange deposits are not named.
- Solana is wired up with the RPC caveats in section 7. BSC, Gnosis, Linea, Scroll, Blast and Avalanche are not offered at all.

---

## 9. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| "Could not read that address" | endpoint rate limit, or a typo in the address | wait a minute, retry; check the address length |
| Empty chart but a long table | no counterparty carried value in the window | read the table; the chart plots value only |
| "Source problems this run" | one endpoint stopped early | reload; the window line tells you what was covered |
| Blank page on a host | `app.js` is a module | make sure the host serves `.js` as `text/javascript` |
| Old version after deploy | browser cache | hard reload; the files carry no build hash |

---

## 10. Files

    index.html        markup and the form
    app.js            rendering, the flow chart, wiring
    analyze.js        the reader and the heuristics (plain ES module, no dependencies)
    style.css         the whole design: paper, ink, teal in, coral out
    vercel.json       clean URLs and two headers
    README-DEPLOY.md  this file

Nothing is minified and nothing is bundled, so the site stays readable and editable with a text editor.

## 8. Multi-hop: following value to where it stops

After the single-wallet read the page follows value forward until a path genuinely ends:

- **Stops:** an exchange-labelled address, a mixer, a bridge (drawn as a terminal, with an amber lane naming the other chain where the bridge is known), an address the explorer already tags as exploit/phishing/sanctioned, dormancy (the wallet received and has not moved it), or the value dissolving below the cut.
- **Caps, printed on the card:** a per-wallet cut of 0.5% of outflow with a $10k floor, a hard cap of 6 hops, and at most 9 wallets opened. Depth is not the stop condition; it is the backstop when value keeps moving past the cap.
- **No silent cuts:** every path that ends early says why on its row: below the cut, hop cap reached while still moving, or the read failure with its status. A partial window blocks any "final destination" wording; the page says where the trail ends *in what was read*.
- **Arithmetic is on the card:** value that reached a stop, plus value that did not (below the cut, past the cap, or in a read that came back short), stated as unaccounted rather than hidden.
- **Solana is single-hop only:** the browser-safe RPC keeps an incomplete signature index, so a hop read would look emptier than it is. The page says so instead of drawing a fake trail.

Files: `trail.js` (the tracer) and `trail-ui.js` (the layered map, ranked rail and phone path). Both are plain ES modules loaded from `app.js`, so no build step is needed to deploy.
