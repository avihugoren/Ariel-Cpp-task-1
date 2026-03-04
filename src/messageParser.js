/**
 * Message Parser - extracts flight search intent and entities from user messages
 * Supports natural language commands and structured commands
 */
const moment = require('moment');

// IATA airport/city code pattern
const IATA_PATTERN = /\b([A-Z]{3})\b/g;

// Date patterns
const DATE_PATTERNS = [
  /\b(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})\b/,   // DD/MM/YYYY or MM/DD/YYYY
  /\b(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})\b/,       // YYYY-MM-DD
  /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*,?\s*(\d{4}))?\b/i,
  /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+(\d{4}))?\b/i,
];

const MONTH_MAP = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
};

const CABIN_CLASSES = {
  'economy': 'ECONOMY',
  'eco': 'ECONOMY',
  'coach': 'ECONOMY',
  'premium economy': 'PREMIUM_ECONOMY',
  'premium eco': 'PREMIUM_ECONOMY',
  'business': 'BUSINESS',
  'biz': 'BUSINESS',
  'first': 'FIRST',
  'first class': 'FIRST',
};

const SORT_OPTIONS = {
  'price': 'price',
  'cheapest': 'price',
  'cost': 'price',
  'duration': 'duration',
  'fastest': 'duration',
  'time': 'duration',
  'departure': 'departure',
  'depart': 'departure',
  'arrival': 'arrival',
  'arrive': 'arrival',
};

const STOP_OPTIONS = {
  'nonstop': 0,
  'non-stop': 0,
  'direct': 0,
  'no stops': 0,
  '0 stops': 0,
  '1 stop': 1,
  'one stop': 1,
  'max 1': 1,
  'any': null,
  'any stops': null,
};

/**
 * Parse a date string into YYYY-MM-DD format
 */
function parseDate(text) {
  const today = moment();
  const lower = text.toLowerCase().trim();

  // Relative dates
  if (lower === 'today') return today.format('YYYY-MM-DD');
  if (lower === 'tomorrow') return today.clone().add(1, 'day').format('YYYY-MM-DD');
  if (lower.match(/^next\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)$/i)) {
    const day = lower.replace('next ', '');
    return today.clone().day(day).add(7, 'days').format('YYYY-MM-DD');
  }

  // YYYY-MM-DD
  const isoMatch = text.match(/(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})/);
  if (isoMatch) {
    return moment(`${isoMatch[1]}-${isoMatch[2].padStart(2,'0')}-${isoMatch[3].padStart(2,'0')}`).format('YYYY-MM-DD');
  }

  // DD/MM/YYYY or MM/DD/YYYY
  const numericMatch = text.match(/(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})/);
  if (numericMatch) {
    let year = numericMatch[3];
    if (year.length === 2) year = '20' + year;
    // Assume DD/MM/YYYY (international format)
    const m = moment(`${year}-${numericMatch[2].padStart(2,'0')}-${numericMatch[1].padStart(2,'0')}`);
    if (m.isValid()) return m.format('YYYY-MM-DD');
  }

  // "Jan 15" or "15 Jan 2024"
  const monthNameMatch = text.match(/(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+(\d{4}))?/i)
    || text.match(/(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*,?\s*(\d{4}))?/i);

  if (monthNameMatch) {
    let day, monthStr, year;
    if (isNaN(monthNameMatch[1])) {
      // "Jan 15 2024"
      monthStr = monthNameMatch[1].toLowerCase().substring(0, 3);
      day = monthNameMatch[2];
      year = monthNameMatch[3] || today.year();
    } else {
      // "15 Jan 2024"
      day = monthNameMatch[1];
      monthStr = monthNameMatch[2].toLowerCase().substring(0, 3);
      year = monthNameMatch[3] || today.year();
    }
    const month = MONTH_MAP[monthStr];
    const m = moment(`${year}-${month}-${day.toString().padStart(2,'0')}`);
    if (m.isValid()) return m.format('YYYY-MM-DD');
  }

  // Try moment's flexible parsing as fallback
  const m = moment(text, ['YYYY-MM-DD', 'DD/MM/YYYY', 'MM/DD/YYYY', 'D MMM YYYY', 'MMM D YYYY'], true);
  if (m.isValid()) return m.format('YYYY-MM-DD');

  return null;
}

/**
 * Extract filters from free-text message
 */
function parseFilters(text) {
  const filters = {};
  const lower = text.toLowerCase();

  // Price range: "max $500", "under $300", "budget 200-500", "between $200 and $800"
  const maxPriceMatch = lower.match(/(?:max|maximum|under|below|less than|budget)\s*\$?\s*(\d+)/);
  if (maxPriceMatch) filters.maxPrice = parseInt(maxPriceMatch[1]);

  const minPriceMatch = lower.match(/(?:min|minimum|above|over|more than|at least)\s*\$?\s*(\d+)/);
  if (minPriceMatch) filters.minPrice = parseInt(minPriceMatch[1]);

  const betweenMatch = lower.match(/between\s*\$?\s*(\d+)\s*(?:and|to|-)\s*\$?\s*(\d+)/);
  if (betweenMatch) {
    filters.minPrice = parseInt(betweenMatch[1]);
    filters.maxPrice = parseInt(betweenMatch[2]);
  }

  // Cabin class — check longer/more-specific keys first to avoid 'economy' matching inside 'premium economy'
  const cabinKeys = Object.keys(CABIN_CLASSES).sort((a, b) => b.length - a.length);
  for (const key of cabinKeys) {
    if (lower.includes(key)) {
      filters.cabinClass = CABIN_CLASSES[key];
      break;
    }
  }

  // Stops
  for (const [key, val] of Object.entries(STOP_OPTIONS)) {
    if (lower.includes(key)) {
      filters.maxStops = val;
      break;
    }
  }

  // Passengers: "2 adults", "3 passengers", "family of 4"
  const adultsMatch = lower.match(/(\d+)\s+adults?/);
  if (adultsMatch) filters.adults = parseInt(adultsMatch[1]);

  const childrenMatch = lower.match(/(\d+)\s+child(?:ren)?/);
  if (childrenMatch) filters.children = parseInt(childrenMatch[1]);

  const infantsMatch = lower.match(/(\d+)\s+infants?/);
  if (infantsMatch) filters.infants = parseInt(infantsMatch[1]);

  // "family of 4" = 2 adults + 2 children
  const familyMatch = lower.match(/family\s+of\s+(\d+)/);
  if (familyMatch && !adultsMatch) {
    const total = parseInt(familyMatch[1]);
    filters.adults = Math.ceil(total / 2);
    filters.children = Math.floor(total / 2);
  }

  // Sort
  for (const [key, val] of Object.entries(SORT_OPTIONS)) {
    if (lower.includes(key)) {
      filters.sortBy = val;
      break;
    }
  }

  // Airlines: "on AA", "airline UA", "American Airlines"
  const airlineMatch = lower.match(/(?:on|airline|with)\s+([a-z]{2})\b/i);
  if (airlineMatch) filters.airlines = [airlineMatch[1].toUpperCase()];

  // Flexible dates: "flexible +/- 3 days", "flex 2 days"
  const flexMatch = lower.match(/flex(?:ible)?\s*(?:\+\/?-?)?\s*(\d+)\s*days?/);
  if (flexMatch) filters.flexibleDates = parseInt(flexMatch[1]);

  // Currency
  const currencyMatch = lower.match(/\b(usd|eur|gbp|ils|inr|jpy|cad|aud)\b/i);
  if (currencyMatch) filters.currency = currencyMatch[1].toUpperCase();

  return filters;
}

/**
 * Parse a full search command like:
 * "search TLV to JFK on 2024-06-15, return 2024-06-22, 2 adults, business, max $1500"
 */
function parseSearchCommand(text) {
  const result = {};
  const lower = text.toLowerCase();

  // Extract IATA codes (3 uppercase letters)
  const words = text.split(/\s+/);
  const iataCodes = words.filter(w => /^[A-Z]{3}$/.test(w));
  if (iataCodes.length >= 1) result.origin = iataCodes[0];
  if (iataCodes.length >= 2) result.destination = iataCodes[1];

  // Origin/destination from natural language: "from X to Y"
  const fromToMatch = text.match(/\bfrom\s+([A-Za-z\s]+?)\s+to\s+([A-Za-z\s]+?)(?:\s+on|\s+\d|\s*$)/i);
  if (fromToMatch) {
    const originStr = fromToMatch[1].trim();
    const destStr = fromToMatch[2].trim();
    // Check if 3-letter codes
    if (/^[A-Z]{3}$/.test(originStr)) result.origin = originStr;
    if (/^[A-Z]{3}$/.test(destStr)) result.destination = destStr;
  }

  // Extract dates
  const dateMatches = [];
  for (const pattern of DATE_PATTERNS) {
    let m;
    const str = text;
    const r = new RegExp(pattern.source, 'gi');
    while ((m = r.exec(str)) !== null) {
      const parsed = parseDate(m[0]);
      if (parsed && !dateMatches.includes(parsed)) dateMatches.push(parsed);
    }
  }
  // Also try ISO dates
  const isoMatches = text.match(/\d{4}-\d{2}-\d{2}/g) || [];
  for (const d of isoMatches) {
    if (!dateMatches.includes(d)) dateMatches.push(d);
  }

  if (dateMatches.length >= 1) result.departureDate = dateMatches[0];
  if (dateMatches.length >= 2) result.returnDate = dateMatches[1];

  // "one-way" or "round trip"
  if (lower.includes('one-way') || lower.includes('one way') || lower.includes('oneway')) {
    result.returnDate = null;
    result.tripType = 'ONE_WAY';
  }
  if (lower.includes('round trip') || lower.includes('return')) {
    result.tripType = 'ROUND_TRIP';
  }

  // Merge other filters
  const filters = parseFilters(text);
  Object.assign(result, filters);

  return result;
}

/**
 * Detect the intent of a message
 */
function detectIntent(text) {
  const lower = text.toLowerCase().trim();

  // Check RESET before GREETING so "start over" doesn't match the 'start' in GREETING
  if (/^(reset|clear|start over|new search)/.test(lower)) return 'RESET';
  if (/^(hi|hello|hey|start|menu|help)\b/.test(lower)) return 'GREETING';
  if (/^(search|find|look for|flights?|fly|book|show me flights?)/.test(lower)) return 'SEARCH';
  if (/^(filter|set|change|update|modify)\s+/.test(lower)) return 'SET_FILTER';
  if (/^(more|next|show more|page)/.test(lower)) return 'NEXT_PAGE';
  if (/^(back|previous|prev)/.test(lower)) return 'PREV_PAGE';
  if (/^(status|my filters|current filters|show filters)/.test(lower)) return 'SHOW_FILTERS';
  if (/^\d+$/.test(lower)) return 'SELECT_RESULT';
  if (/^(cancel|stop|exit|quit)/.test(lower)) return 'CANCEL';
  if (lower.startsWith('sort by ') || lower.startsWith('sort ')) return 'SORT';

  return 'UNKNOWN';
}

module.exports = { parseDate, parseFilters, parseSearchCommand, detectIntent, CABIN_CLASSES };
