# Umpire Pool Gear Edition (Youth Sports Officiating Edition)

[![License: MIT](https://img.shields.io/badge/License-MIT-059669.svg)](LICENSE)
[![Price: 100% Free](https://img.shields.io/badge/Price-100%25_Free_%26_Zero_Ads-0284c7.svg)](https://49caliber.com/umpire-pool/)
[![Policy: Strictly Non-Monetary](https://img.shields.io/badge/Policy-Strictly_Non--Monetary_(Zero_Wagering)-10b981.svg)](https://49caliber.com/umpire-pool/privacy.html)
[![Package ID](https://img.shields.io/badge/Google_Play-com.caliber49labs.umpirepool-334155.svg)](https://49caliber.com/umpire-pool/)

**Umpire Pool Gear Edition** (`com.caliber49labs.umpirepool`) is a 100% free, MIT open-source straight-up NFL pick'em organizer and volunteer protective equipment wishlist tracker built by **[49Caliber Labs](https://49caliber.com)** to unite Little League umpire crews, youth sports referees, and volunteer officiating boards (up to **20 human contenders**).

- **Live Web / PWA Application:** [https://49caliber.com/umpire-pool/](https://49caliber.com/umpire-pool/)
- **Google Play Privacy Policy:** [https://49caliber.com/umpire-pool/privacy.html](https://49caliber.com/umpire-pool/privacy.html)
- **GitHub Releases:** [https://github.com/49Caliber-Labs/Umpire-Pool/releases](https://github.com/49Caliber-Labs/Umpire-Pool/releases)

---

## Strictly Non-Monetary & Zero-Gambling Policy

**Umpire Pool Gear Edition** processes **zero entry fees, wagers, donations, or monetary payouts**. All weekly picks, standings, and Official's Call Strike Jar citations carry **zero monetary value**; any local booster club or youth league protective equipment drives occur strictly offline outside this application. Published free forever under the MIT License with zero advertisements, zero tracking SDKs, and zero recurring subscriptions.

---

## Key Capabilities

- **Officiating Protective Gear Wishlist Tracker**:
  - Spotlight the protective gear your volunteer crew needs—chest protectors, masks, shin guards, plate shoes, ball bags, and indicator clickers.
- **20-Contender Crew Roster & 5-Step Setup Wizard**:
  - Purpose-built for local Little League umpire crews, youth soccer/basketball referee staffs, and volunteer boards (up to **20 human contenders** + optional honorary consensus pacer bot).
  - **Midseason Launch Protection**: Queries the live ESPN NFL calendar on launch; if the season is already underway (`Week > 1`), prompts the Pool Admin before initializing into the active week.
  - Add contenders mid-week or mid-season from **Admin Hub → Roster Management ("+ Add Contender")** without overwriting existing picks, dispatches, chat history, or season standings.
- **Power-Outage & Server-Restart Resilience**:
  - Atomic disk persistence (`data/pool-storage.json`) paired with an automatic rolling backup (`data/pool-storage.bak.json`) and crash recovery.
  - Once configured (`isConfigured: true`), server restarts never overwrite the active week, game slate, or contender picks.
- **Straight-Up Weekly Picks & Kickoff Lockouts**:
  - 1 point per outright game win with a Monday Night Football combined-points tiebreaker and automatic per-game kickoff lockouts.
  - Optional **Elvis (Consensus Favorites Pacer)** automated bot contender.
- **Official's Call & Honorary Indicator Strike Jar**:
  - Playful, strictly non-monetary locker-room banter logging honorary Umpire Strikes for questioning the strike zone, alongside the 1986 volunteer umpire origin story.
- **Automated Weekly Dispatches & Printable Sheets**:
  - Generates *Friday Wire*, *Sunday Recap*, and *Tuesday Final* standings recaps with one-click **PDF** and **Word (`.docx`)** exports plus 32 team color themes and landscape master scoring sheets.

---

## Quick Start

### Prerequisites
- **Node.js** 20+ (or **Bun** 1.2+)

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables (Optional)
Copy `.env.example` to `.env.local` if you want to enable optional Gemini AI pick-sheet OCR or custom port configuration:
```bash
cp .env.example .env.local
```
- `GEMINI_API_KEY` *(optional)*: Enables AI OCR parsing of photographed paper pick sheets (`POST /api/picks/parse-image`). All core pool operations, live ESPN score syncing, and weekly dispatches work without an API key.
- `PORT` *(optional)*: Defaults to `3000`.

### 3. Start the Application
```bash
npm run dev
```
Open `http://localhost:3000` in your browser. On first launch, the **Setup Wizard** opens automatically to configure your officiating crew name and roster.

---

## Production Build & Backup

- **Build Frontend & Bundled Server Assets**:
  ```bash
  npm run build
  ```
- **Native Android / Play Store Packaging**:
  Capacitor Android build assets, store icons, and signing release kits are cleanly isolated in `../Branham-Hills-Mobile-Packaging/umpire-pool`:
  ```bash
  npm run mobile:sync
  ```
- **Export / Restore JSON Backups**:
  Use **Admin Hub → System Operations → Download Full JSON Backup** at the end of each week for off-machine archival, or **Restore JSON Backup** to migrate between hosts.

---

## Open-Source License

MIT License — Copyright (c) 2026 **49Caliber Labs, Inc.** ([LICENSE](LICENSE)). Free and open-source for youth sports associations, officiating crews, and community use.
