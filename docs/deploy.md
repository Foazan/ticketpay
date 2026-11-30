# Hosting a demo on Railway

TicketPay runs as one container (`Dockerfile`): the web app answers on the public port, the API runs beside it on port 4000 inside the container, and the web app forwards `/v1` and `/media` to it (same-origin mode, as in local development). PostgreSQL and Redis are Railway services next to it. Railway gives the app an HTTPS address, so phone cameras (QR and KTP scanning) and Midtrans notifications work without ngrok.

On every start the container applies database migrations, seeds the demo data if the database has no accounts yet (when `SEED_DEMO_DATA=true`), then starts the API and the web app. If either stops, the container stops and Railway restarts it.

This is an academic prototype: Midtrans **sandbox** only, Ethereum **Sepolia testnet** only.

## What it costs

A new Railway account starts with a 30-day Trial: a one-time $5 credit, no card required, up to 1 GB of RAM and 5 services per project. TicketPay uses 3 services (app, PostgreSQL, Redis) and about 250 MB of RAM for the app. The Hobby plan ($5 a month, $5 of usage included) removes the trial limits. Check the current terms at <https://railway.com/pricing>.

## 1. Create the project

1. Sign in at <https://railway.com> with the GitHub account that owns the repository.
2. **New Project → Deploy from GitHub repo →** `ticketpay`. Railway reads `railway.json` and builds the `Dockerfile`. The first build takes about 5 minutes. It will fail to start until step 3: that is expected.
3. In the same project: **+ Create → Database → PostgreSQL**, then **+ Create → Database → Redis**.

## 2. Give the app a public address

App service → **Settings → Networking → Generate Domain**, target port `3000` (the app listens on the `PORT` variable, set to 3000 below). You get an address such as `https://ticketpay-production.up.railway.app`. It is used below as `https://<domain>`.

## 3. Set the variables

App service → **Variables → Raw Editor**. Paste the block below and fill in the values. Railway fills in `${{Postgres.DATABASE_URL}}` and `${{Redis.REDIS_URL}}` itself (the names must match the database service names in the project).

Generate the five secrets on your own computer with `pnpm secrets` and paste them yourself. Do not reuse the values from your local `.env` for `JWT_SECRET`, and never send any of them in a chat or commit them.

```env
NODE_ENV=production
PORT=3000
DATABASE_URL=${{Postgres.DATABASE_URL}}
REDIS_URL=${{Redis.REDIS_URL}}
WEB_ORIGIN=https://<domain>
API_PUBLIC_URL=https://<domain>

JWT_SECRET=
WEBHOOK_SECRET_ENC_KEY=
NIK_HMAC_SECRET=
CUSTODIAL_MASTER_SECRET=

# Demo data on first start, with a password only the team knows (not the public default).
SEED_DEMO_DATA=true
DEMO_PASSWORD=
# Keep the labelled demo tools: mock payment buttons and the demo merchant webhook receiver.
DEMO_TOOLS=true
UPLOAD_DIR=/data/storage

# Payments: mock, or midtrans (sandbox). See docs/payments.md.
PAYMENT_PROVIDER=midtrans
MIDTRANS_SERVER_KEY=
MIDTRANS_SIGNATURE_SECRET_KEY=
MIDTRANS_IS_PRODUCTION=false
MIDTRANS_ENABLED_METHODS=VA,QRIS,EWALLET

# Blockchain: disabled, or sepolia. See docs/blockchain.md.
CHAIN_MODE=sepolia
CHAIN_ID=11155111
SEPOLIA_RPC_URL=
SIGNER_PRIVATE_KEY=
```

Notes:

- `PORT=3000` must match the domain's target port. Do not set `API_PORT`: the API always uses 4000 inside the container.
- `DEPLOYER_PRIVATE_KEY` and `ETHERSCAN_API_KEY` are only for deploy and admin scripts run from your computer. The hosted app does not need them.
- The contract address comes from `blockchain/deployments/sepolia.json` in the repository.
- `TRUST_PROXY` can stay unset. Railway's proxy sets `X-Forwarded-For`, and the web app passes it on, so rate limits apply to each visitor.

## 4. Keep uploaded posters

App service → **Settings → Volumes → Add Volume**, mount path `/data`. Without it, posters uploaded by organizers disappear on every redeploy. The seeded posters are part of the image and need no volume.

## 5. Deploy and check

Click **Deploy** (or wait for the automatic redeploy after the variable change). In **Deployments → View logs** you should see:

```
[start] Applying database migrations
Migrations applied.
[start] Seeding demo data if the database is empty
Seeded an empty database: 9 users, 12 events.
[start] API on 4000 (private), web on 3000 (public)
```

Then open `https://<domain>/v1/health`. It should answer `"status":"ok"` with your payment provider and chain mode. Log in with a demo account (for example `admin@ticketpay.example`) and the `DEMO_PASSWORD` you set.

A missing or invalid variable stops the API with a message naming it, in the same log.

## 6. Point Midtrans at the hosted app

Midtrans dashboard (Sandbox) → **Settings → Payment → Notification URL**:

```
https://<domain>/v1/webhooks/midtrans
```

Save. Notifications that still go to an old ngrok address are lost, which is what the `ERR_NGROK_3200` page meant.

## 7. Sepolia admin role (once per contract)

Admin refunds cancel tickets on-chain, which needs the signer wallet to hold the contract's admin role. If you have not done it yet, run once on your computer:

```bash
pnpm chain:grant-admin:sepolia
```

## Before the demo

- Open every page you will show once, and run one purchase end to end (Midtrans sandbox payment, ticket minted, gate scan) on the hosted address from a phone.
- Keep a fallback: if the Midtrans sandbox misbehaves, set `PAYMENT_PROVIDER=mock` and redeploy (about 1 minute). Mock payments are labelled as demo payments in the UI.
- The data on Railway is separate from your laptop: accounts and events you created locally are not there. Register your own account and NIK again on the hosted app if the demo needs them.

## After the demo

Changing `DEMO_PASSWORD` later does nothing: the seed runs only on an empty database. To lock the demo down, change each demo account's password from its Account page, or remove the project (**Settings → Danger → Delete project**), which also stops any charges.

## Running the same image elsewhere

Any Docker host works the same way:

```bash
docker build -t ticketpay .
docker run -p 3000:3000 --env-file .env.production -v ticketpay-data:/data ticketpay
```

with `DATABASE_URL` and `REDIS_URL` pointing at reachable PostgreSQL 16 and Redis 7 servers.
