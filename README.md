# HomeExchange Request Viewer

A browser app for HomeExchange requests. It keeps the earlier layout: left sidebar date and country filters, title, optional Excel upload, success banner, country-colored timeline, and data table.

Local use needs no password. Online hosting is prepared for `homeexchange.apps49.com`, but this repository does not deploy the app.

## Open it locally

1. Put the current Exchange Atlas backup here (this file stays on your Mac and is gitignored):

```text
data/exchange-atlas-live-backup.json
```

2. Start the viewer from this folder:

```bash
node scripts/serve-viewer.mjs
```

3. Open:

```text
http://localhost:3011
```

Exchange Atlas already uses `http://localhost:3010`, so this viewer uses **3011** and can run at the same time.

On a Mac you can also double-click `start.command`.

**Update data** copies the newest Exchange Atlas backup from:

```text
../exchange-atlas-mobile/.local/exchange-atlas-live-backup.json
```

relative to this viewer folder. The previous viewer file is kept as `data/exchange-atlas-live-backup.prev.json`. If the Atlas file is missing, the button says so.

**Download as Excel** saves the currently filtered rows as `homeexchange_requests_YYYY-MM-DD.xlsx`.

## Privacy

This repository is public. **Do not commit** the live backup, the old Excel file, screenshots of real requests, guest names, messages, photos, or any other personal data.

The repo contains only fake sample files: `data/sample-exchange-atlas.json` and `public/sample-exchange-atlas.json`.

The Worker never serves the real backup as a static file. Hosted data lives in Workers KV and is returned only through `/api/data` after the owner signs in.

## What the table shows

The table keeps the old columns:

`Name, City, Country, From Date, Until Date, Nights, Bedroom, Bathrooms, Max People, Sqr Meters, Stars, Points, Reciprocal, Link`

Atlas fields are mapped onto those columns:

- `beds` → Bedroom
- `baths` → Bathrooms
- `sleeps`, or `guests` if sleeps is missing → Max People
- `size` → Sqr Meters
- `platformRating` → Stars
- `gp`, or `homeGp` if gp is missing → Points
- `type` → Reciprocal (`Y` for Reciprocal, `N` for GuestPoints)
- `link` → Link

The table also shows status, direction, type, whether the type was inferred, guests, started by, last message date, conversation link, photo, message text, and cleaning fee.

The date filter keeps a stay when **any** of its dates overlap the chosen range. Requests with no dates stay visible unless you hide them in the sidebar.

On the timeline, left-click a bar to highlight that request in the data table and bring its conversation link into view. Right-click a bar for a small menu: show the table row, or open the HomeExchange conversation in a new tab.

To try the viewer with fake sample data only, open `http://localhost:3011/?sample=1`.

## Hosted deploy prep, do not run until you mean to publish

Planned host: `https://homeexchange.apps49.com`

Cloudflare Access is the preferred owner check, but it is attached to the Worker or hostname at deploy time in the dashboard or Access API. It is not fully configured by `wrangler.jsonc` alone. Until Access is in place, the Worker itself requires an owner password on every route, including `/api/data`.

Deploy needs:

- KV binding `VIEWER_DATA`, key `exchange-atlas-live-backup`
- Secret `OWNER_PASSWORD`
- Custom domain `homeexchange.apps49.com`
- Assets binding `ASSETS`

Steps, when you later decide to publish:

1. Create the KV namespace and put its id in `wrangler.jsonc`:

```bash
npx wrangler kv namespace create VIEWER_DATA
```

2. Store the real backup in KV, not in `public/`:

```bash
npx wrangler kv key put --binding=VIEWER_DATA exchange-atlas-live-backup --path data/exchange-atlas-live-backup.json
```

3. Set the owner password secret:

```bash
npx wrangler secret put OWNER_PASSWORD
```

4. Only then deploy:

```bash
npx wrangler deploy
```

5. In Cloudflare Zero Trust, protect the `homeexchange-viewer` Worker or `homeexchange.apps49.com` with Access, allowing only the owner email.

Local `node scripts/serve-viewer.mjs` stays password-free.
