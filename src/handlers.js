/**
 * Message Handlers - core bot logic routing messages to appropriate actions
 */
const moment = require('moment');
const { getSession, updateSession, resetFilters, STEPS } = require('./sessionManager');
const { detectIntent, parseSearchCommand, parseFilters, parseDate } = require('./messageParser');
const { searchFlights, searchFlexibleDates, searchAirport, formatFlight } = require('./flightSearch');
const {
  processWizardStep,
  getFiltersSummary,
  getFilterEditMenu,
  formatCabin,
  isValidIATA,
  isValidFutureDate,
} = require('./filterWizard');
const logger = require('./logger');

const RESULTS_PER_PAGE = parseInt(process.env.RESULTS_PER_PAGE || '5');

// ─── Helper: send long messages in chunks ────────────────────────────────────
async function sendChunked(client, chatId, text) {
  const MAX_LEN = 4000;
  if (text.length <= MAX_LEN) {
    await client.sendMessage(chatId, text);
    return;
  }
  const chunks = [];
  let remaining = text;
  while (remaining.length > 0) {
    chunks.push(remaining.substring(0, MAX_LEN));
    remaining = remaining.substring(MAX_LEN);
  }
  for (const chunk of chunks) {
    await client.sendMessage(chatId, chunk);
  }
}

// ─── Welcome / Menu ──────────────────────────────────────────────────────────
function getWelcomeMessage() {
  return `✈️ *Welcome to FlightBot!*\n\n` +
    `I can help you search for the best flights with powerful filters.\n\n` +
    `*How to search:*\n` +
    `1️⃣ Type *search* to start the guided wizard\n` +
    `2️⃣ Or search directly: \`search TLV JFK 2024-08-15\`\n` +
    `3️⃣ Or detailed: \`search TLV to JFK on 15/08/2024, return 22/08/2024, 2 adults, business, max $2000, nonstop\`\n\n` +
    `*Commands:*\n` +
    `• *search* — guided search wizard\n` +
    `• *filters* — view/edit current filters\n` +
    `• *more* — next page of results\n` +
    `• *reset* — clear all filters\n` +
    `• *help* — show this menu`;
}

// ─── Parse inline "set X Y" commands ────────────────────────────────────────
function applySetCommand(text, filters) {
  const lower = text.toLowerCase().trim();
  const updated = {};

  const setMatch = lower.match(/^set\s+(.+)/);
  const cmd = setMatch ? setMatch[1] : lower;

  // Price
  const maxP = cmd.match(/^max\s*(?:price\s*)?\$?(\d+)/);
  if (maxP) { updated.maxPrice = parseInt(maxP[1]); return updated; }

  const minP = cmd.match(/^min\s*(?:price\s*)?\$?(\d+)/);
  if (minP) { updated.minPrice = parseInt(minP[1]); return updated; }

  // Stops
  if (cmd.match(/^non.?stop|^direct|^0\s*stops?/)) { updated.maxStops = 0; return updated; }
  if (cmd.match(/^1\s*stops?|^one\s*stop|^max\s*1/)) { updated.maxStops = 1; return updated; }
  if (cmd.match(/^any\s*stops?|^no\s*stop\s*pref/)) { updated.maxStops = null; return updated; }

  // Cabin class
  const classMap = {
    economy: 'ECONOMY', eco: 'ECONOMY',
    'premium economy': 'PREMIUM_ECONOMY', premium: 'PREMIUM_ECONOMY',
    business: 'BUSINESS', biz: 'BUSINESS',
    first: 'FIRST',
  };
  const classMatch = cmd.match(/^(?:class\s+)?(\w+(?:\s+\w+)?)\s*$/);
  if (classMatch && classMap[classMatch[1]]) {
    updated.cabinClass = classMap[classMatch[1]]; return updated;
  }

  // Airlines
  const airlineMatch = cmd.match(/^airline\s+([a-z]{2}(?:,[a-z]{2})*)/i);
  if (airlineMatch) {
    updated.airlines = airlineMatch[1].toUpperCase().split(','); return updated;
  }
  const excludeMatch = cmd.match(/^exclude\s+(?:airline\s+)?([a-z]{2}(?:,[a-z]{2})*)/i);
  if (excludeMatch) {
    updated.excludeAirlines = excludeMatch[1].toUpperCase().split(','); return updated;
  }

  // Sort
  const sortByMatch = cmd.match(/^sort\s+(?:by\s+)?(price|duration|departure|arrival|cheapest|fastest)/);
  if (sortByMatch) {
    const map = { cheapest: 'price', fastest: 'duration' };
    updated.sortBy = map[sortByMatch[1]] || sortByMatch[1]; return updated;
  }
  if (cmd.match(/^sort\s+asc/)) { updated.sortOrder = 'asc'; return updated; }
  if (cmd.match(/^sort\s+desc/)) { updated.sortOrder = 'desc'; return updated; }

  // Flexible dates
  const flexMatch = cmd.match(/^flexible?\s*(\d+)/);
  if (flexMatch) { updated.flexibleDates = parseInt(flexMatch[1]); return updated; }

  // Currency
  const currMatch = cmd.match(/^currency\s+([a-z]{3})/i);
  if (currMatch) { updated.currency = currMatch[1].toUpperCase(); return updated; }

  // Passengers
  const adultsMatch = cmd.match(/^adults?\s+(\d+)/);
  if (adultsMatch) { updated.adults = parseInt(adultsMatch[1]); return updated; }
  const childMatch = cmd.match(/^children?\s+(\d+)/);
  if (childMatch) { updated.children = parseInt(childMatch[1]); return updated; }
  const infantMatch = cmd.match(/^infants?\s+(\d+)/);
  if (infantMatch) { updated.infants = parseInt(infantMatch[1]); return updated; }

  return null; // Not recognized
}

// ─── Run search and format results ──────────────────────────────────────────
async function runSearch(client, chatId, userId, session) {
  const { filters } = session;

  // Validate required fields
  if (!filters.origin || !isValidIATA(filters.origin)) {
    await client.sendMessage(chatId, '❌ Origin airport is missing or invalid. Type *reset* to start over.');
    return;
  }
  if (!filters.destination || !isValidIATA(filters.destination)) {
    await client.sendMessage(chatId, '❌ Destination airport is missing or invalid. Type *reset* to start over.');
    return;
  }
  if (!filters.departureDate || !isValidFutureDate(filters.departureDate)) {
    await client.sendMessage(chatId, '❌ Departure date is missing or in the past. Type *reset* to start over.');
    return;
  }

  await client.sendMessage(chatId, `🔍 Searching flights...\n${filters.origin} → ${filters.destination} | ${filters.departureDate}${filters.returnDate ? ` ↩ ${filters.returnDate}` : ''}`);

  const searchFn = filters.flexibleDates > 0 ? searchFlexibleDates : searchFlights;
  const result = await searchFn(filters);

  if (!result.success) {
    await client.sendMessage(chatId, `❌ ${result.error}`);
    return;
  }

  if (result.offers.length === 0) {
    await client.sendMessage(chatId,
      `😔 No flights found matching your criteria.\n\nTry:\n• Removing price limits\n• Allowing more stops\n• Choosing different dates\n\nType *filters* to adjust or *reset* to start over.`
    );
    return;
  }

  updateSession(userId, {
    lastResults: result.offers,
    lastResultsPage: 0,
    step: STEPS.SHOWING_RESULTS,
  });

  await sendResultsPage(client, chatId, result.offers, 0, result.total);
}

async function sendResultsPage(client, chatId, offers, page, total) {
  const start = page * RESULTS_PER_PAGE;
  const end = Math.min(start + RESULTS_PER_PAGE, offers.length);
  const pageOffers = offers.slice(start, end);

  let msg = `✈️ *${total} flight${total !== 1 ? 's' : ''} found* — showing ${start + 1}–${end}\n\n`;

  for (let i = 0; i < pageOffers.length; i++) {
    msg += formatFlight(pageOffers[i], start + i + 1);
    msg += '\n';
  }

  if (end < offers.length) {
    msg += `\n📄 Type *more* to see next ${Math.min(RESULTS_PER_PAGE, offers.length - end)} results`;
  } else {
    msg += `\n✅ That's all results. Type *reset* for a new search or *filters* to adjust.`;
  }

  await sendChunked(client, chatId, msg);
}

// ─── Main message handler ────────────────────────────────────────────────────
async function handleMessage(client, message) {
  const chat = await message.getChat();
  const chatId = message.from;
  const userId = message.from;
  const text = message.body?.trim();

  if (!text) return;

  logger.info('Message received', { userId, text: text.substring(0, 100) });

  const session = getSession(userId);
  const intent = detectIntent(text);
  const lower = text.toLowerCase().trim();

  // Always allow reset/cancel from any state
  if (intent === 'RESET' || intent === 'CANCEL') {
    resetFilters(userId);
    await client.sendMessage(chatId, `🔄 Filters cleared! Ready for a new search.\n\n${getWelcomeMessage()}`);
    return;
  }

  // Greeting / help
  if (intent === 'GREETING') {
    await client.sendMessage(chatId, getWelcomeMessage());
    return;
  }

  // Show current filters
  if (intent === 'SHOW_FILTERS' || lower === 'filters') {
    const summary = getFiltersSummary(session.filters);
    const isReady = session.filters.origin && session.filters.destination && session.filters.departureDate;
    await client.sendMessage(chatId,
      `📋 *Current Filters:*\n\n${summary}\n\n${getFilterEditMenu()}`
    );
    return;
  }

  // Pagination
  if (intent === 'NEXT_PAGE') {
    if (!session.lastResults || session.lastResults.length === 0) {
      await client.sendMessage(chatId, '❌ No results to show. Run a search first!');
      return;
    }
    const nextPage = (session.lastResultsPage || 0) + 1;
    const total = session.lastResults.length;
    if (nextPage * RESULTS_PER_PAGE >= total) {
      await client.sendMessage(chatId, '✅ No more results. Type *reset* for a new search or *filters* to adjust.');
      return;
    }
    updateSession(userId, { lastResultsPage: nextPage });
    await sendResultsPage(client, chatId, session.lastResults, nextPage, total);
    return;
  }

  if (intent === 'PREV_PAGE') {
    const prevPage = Math.max(0, (session.lastResultsPage || 0) - 1);
    updateSession(userId, { lastResultsPage: prevPage });
    await sendResultsPage(client, chatId, session.lastResults, prevPage, session.lastResults.length);
    return;
  }

  // ── Handle "set X" commands from any state ──────────────────────────────
  if (lower.startsWith('set ') || lower.startsWith('filter ')) {
    const applied = applySetCommand(text, session.filters);
    if (applied && Object.keys(applied).length > 0) {
      const newFilters = { ...session.filters, ...applied };
      updateSession(userId, { filters: newFilters });
      const keys = Object.keys(applied).join(', ');
      await client.sendMessage(chatId,
        `✅ Updated: *${keys}*\n\n${getFiltersSummary(newFilters)}\n\nType *search* to run search or set more filters.`
      );
    } else {
      await client.sendMessage(chatId, `❌ Could not understand that filter.\n\n${getFilterEditMenu()}`);
    }
    return;
  }

  // ── Handle wizard steps ──────────────────────────────────────────────────
  if (session.step !== STEPS.IDLE && session.step !== STEPS.SHOWING_RESULTS) {
    // Special: "search" in AWAITING_FILTERS step triggers search
    if ((session.step === STEPS.AWAITING_FILTERS) &&
        (lower === 'search' || lower === 'go' || lower === 'find')) {
      await runSearch(client, chatId, userId, session);
      return;
    }

    // Apply optional filters in AWAITING_FILTERS step
    if (session.step === STEPS.AWAITING_FILTERS) {
      const applied = applySetCommand(text, session.filters) || parseFilters(text);
      if (applied && Object.keys(applied).length > 0) {
        const newFilters = { ...session.filters, ...applied };
        updateSession(userId, { filters: newFilters });
        await client.sendMessage(chatId,
          `✅ Filter applied!\n\n${getFiltersSummary(newFilters)}\n\nSet more filters or type *search* to go!`
        );
        return;
      }
    }

    const wizardResult = processWizardStep(session.step, text, session.filters);
    if (wizardResult.valid) {
      const newFilters = { ...session.filters, ...wizardResult.filters };
      updateSession(userId, {
        step: wizardResult.nextStep,
        filters: newFilters,
      });
      if (wizardResult.message) {
        await client.sendMessage(chatId, wizardResult.message);
      }
    } else {
      await client.sendMessage(chatId, wizardResult.message);
    }
    return;
  }

  // ── Direct search command (inline) ──────────────────────────────────────
  if (intent === 'SEARCH' || lower.startsWith('search ') || lower.startsWith('find ') || lower.startsWith('fly ')) {
    // Check if it's just "search" alone → start wizard
    if (lower === 'search' || lower === 'find' || lower === 'fly') {
      updateSession(userId, { step: STEPS.AWAITING_ORIGIN });
      await client.sendMessage(chatId,
        `✈️ *Flight Search Wizard*\n\nWhat's your *origin airport*? (3-letter IATA code)\nExamples: TLV, JFK, LHR, CDG, DXB`
      );
      return;
    }

    // Parse inline search command
    const parsed = parseSearchCommand(text);
    logger.debug('Parsed search command', parsed);

    const newFilters = { ...session.filters, ...parsed };
    updateSession(userId, { filters: newFilters, step: STEPS.IDLE });

    // If we have all required fields, search immediately
    if (parsed.origin && parsed.destination && parsed.departureDate) {
      const updatedSession = getSession(userId);
      await runSearch(client, chatId, userId, updatedSession);
    } else {
      // Missing required fields - go to wizard for missing ones
      updateSession(userId, { filters: newFilters });

      if (!parsed.origin) {
        updateSession(userId, { step: STEPS.AWAITING_ORIGIN });
        await client.sendMessage(chatId, `What's your *origin airport*? (IATA code, e.g. TLV)`);
      } else if (!parsed.destination) {
        updateSession(userId, { step: STEPS.AWAITING_DESTINATION });
        await client.sendMessage(chatId, `What's your *destination airport*? (IATA code, e.g. JFK)`);
      } else {
        updateSession(userId, { step: STEPS.AWAITING_DEPARTURE_DATE });
        await client.sendMessage(chatId, `What's your *departure date*? (e.g. 2024-06-15)`);
      }
    }
    return;
  }

  // ── Re-search after viewing results ─────────────────────────────────────
  if (lower === 'search' && session.step === STEPS.SHOWING_RESULTS) {
    await runSearch(client, chatId, userId, session);
    return;
  }

  // ── Fallback ─────────────────────────────────────────────────────────────
  await client.sendMessage(chatId,
    `🤷 I didn't understand that.\n\n${getWelcomeMessage()}`
  );
}

module.exports = { handleMessage, getWelcomeMessage };
