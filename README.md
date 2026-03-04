# ✈️ WhatsApp Flight Search Bot

A powerful WhatsApp bot built with **whatsapp-web.js** and the **Amadeus API** that lets users search for flights with complex filters through natural conversation.

## Features

- **Guided wizard** — step-by-step search flow via WhatsApp chat
- **Inline search** — search directly with natural language
- **Complex filters:**
  - Origin & destination (IATA codes or city names)
  - Departure & return dates (one-way or round-trip)
  - Number of passengers (adults, children, infants)
  - Cabin class (Economy, Premium Economy, Business, First)
  - Max/min price range
  - Number of stops (nonstop, max 1 stop, any)
  - Specific airlines (include or exclude)
  - Flexible dates (±N days search)
  - Currency selection
  - Sort by price, duration, departure, or arrival time
- **Paginated results** — browse results page by page
- **Per-user sessions** — each user has their own independent search state
- **Persistent authentication** — scans QR once, stays logged in

## Prerequisites

- **Node.js** ≥ 18
- **Chromium/Chrome** (for puppeteer — usually installed automatically)
- **Amadeus API account** (free at [developers.amadeus.com](https://developers.amadeus.com))
- A **WhatsApp account** to run the bot on

## Setup

### 1. Clone & install

```bash
git clone <repo-url>
cd whatsapp-flight-search-bot
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
```

Edit `.env` and fill in:

| Variable | Required | Description |
|---|---|---|
| `AMADEUS_CLIENT_ID` | ✅ | Amadeus API client ID |
| `AMADEUS_CLIENT_SECRET` | ✅ | Amadeus API client secret |
| `AMADEUS_ENV` | | `test` (default) or `production` |
| `BOT_NAME` | | Display name (default: `FlightBot`) |
| `ALLOWED_NUMBERS` | | Whitelist of phone numbers (empty = allow all) |
| `RESULTS_PER_PAGE` | | Results per page (default: 5) |
| `LOG_LEVEL` | | `error`, `warn`, `info`, or `debug` |

### 3. Get Amadeus API keys

1. Go to [developers.amadeus.com](https://developers.amadeus.com)
2. Sign up for a free account
3. Create a new application
4. Copy **Client ID** and **Client Secret** into `.env`

> **Note:** The free Amadeus test environment has real flight data but limited quotas.

### 4. Start the bot

```bash
npm start
```

On first run, a QR code will appear in the terminal. Scan it with WhatsApp:
- Open WhatsApp → **Settings** → **Linked Devices** → **Link a Device**

The bot will stay connected until you log out.

## Usage

### Guided Wizard

Send `search` (or `hi`, `hello`) to start the step-by-step wizard:

```
You:  search
Bot:  ✈️ Flight Search Wizard
      What's your origin airport? (e.g. TLV, JFK, LHR)

You:  TLV
Bot:  ✅ Origin set to TLV
      Now, what's your destination airport?

You:  LHR
Bot:  ✅ Destination set to LHR
      What's your departure date?

You:  15/08/2024
Bot:  ✅ Departure: 2024-08-15
      Return date? (or 'skip' for one-way)

...and so on
```

### Inline Search

```
search TLV to JFK on 2024-08-15
search TLV JFK 2024-08-15 return 2024-08-22 2 adults business max $2000 nonstop
find flights from Tel Aviv to London on 20 Aug 2024, under $500
```

### Setting Filters

After a search or any time:

```
set max price 800
set nonstop
set class business
set airline LY
set sort cheapest
set flexible 3
set currency EUR
```

### Commands

| Command | Action |
|---|---|
| `search` | Start guided wizard |
| `search [params]` | Inline search |
| `filters` | View and edit current filters |
| `set [filter] [value]` | Update a specific filter |
| `more` | Next page of results |
| `back` | Previous page |
| `reset` | Clear all filters, start over |
| `help` | Show help menu |

## Architecture

```
src/
├── index.js          # Bot entry point, WhatsApp client setup
├── handlers.js       # Message routing and core logic
├── messageParser.js  # Natural language parsing
├── filterWizard.js   # Step-by-step wizard logic
├── flightSearch.js   # Amadeus API integration + result formatting
├── sessionManager.js # Per-user conversation state (in-memory)
└── logger.js         # Winston logger
```

## Docker (optional)

```dockerfile
FROM node:20-slim
RUN apt-get update && apt-get install -y chromium
ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY . .
CMD ["npm", "start"]
```

## Supported Filter Reference

| Filter | Example commands |
|---|---|
| Max price | `max $500`, `set max price 500`, `under $300` |
| Min price | `min $200`, `set min price 200`, `above $100` |
| Price range | `between $200 and $800` |
| Stops | `nonstop`, `1 stop`, `any stops`, `set nonstop` |
| Cabin class | `economy`, `business`, `first class`, `set class biz` |
| Airlines | `airline UA`, `set airline AA,UA` |
| Exclude airline | `set exclude airline FR` |
| Passengers | `2 adults`, `1 adult 2 children`, `family of 4` |
| Flexible dates | `flexible 3 days`, `set flexible 2` |
| Currency | `currency EUR`, `set currency GBP` |
| Sort | `sort cheapest`, `sort fastest`, `sort departure desc` |

## License

MIT
