# HomeExchange Request Viewer

A local browser app for HomeExchange requests. It keeps the earlier layout: left sidebar date and country filters, title, optional Excel upload, success banner, country-colored timeline, and data table.

This is a static HTML/JS page served on your computer. It is not Streamlit, and it is not deployed online.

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

The page loads all requests from that local backup, including stays with no dates. Uploading another Excel or JSON file is optional.

## Privacy

This repository is public. **Do not commit** the live backup, the old Excel file, screenshots of real requests, guest names, messages, photos, or any other personal data.

The repo contains only fake sample files: `data/sample-exchange-atlas.json` and `public/sample-exchange-atlas.json`.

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
