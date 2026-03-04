/**
 * Filter Wizard - interactive step-by-step filter configuration
 * Guides user through setting complex filters via conversation
 */
const moment = require('moment');
const { parseDate, parseFilters } = require('./messageParser');
const { STEPS } = require('./sessionManager');

/**
 * Validate IATA airport code format (3 uppercase letters)
 */
function isValidIATA(code) {
  return /^[A-Z]{3}$/.test(code);
}

/**
 * Validate date string
 */
function isValidFutureDate(dateStr) {
  const m = moment(dateStr, 'YYYY-MM-DD', true);
  return m.isValid() && m.isSameOrAfter(moment(), 'day');
}

/**
 * Get summary of current filters
 */
function getFiltersSummary(filters) {
  const lines = [];

  lines.push(`📍 *Route:* ${filters.origin || '❓'} → ${filters.destination || '❓'}`);
  lines.push(`📅 *Departure:* ${filters.departureDate || '❓'}`);

  if (filters.returnDate) {
    lines.push(`📅 *Return:* ${filters.returnDate}`);
  } else {
    lines.push(`✈️ *Trip type:* One-way`);
  }

  lines.push(`👤 *Passengers:* ${filters.adults} adult${filters.adults !== 1 ? 's' : ''}` +
    (filters.children > 0 ? `, ${filters.children} child${filters.children !== 1 ? 'ren' : ''}` : '') +
    (filters.infants > 0 ? `, ${filters.infants} infant${filters.infants !== 1 ? 's' : ''}` : ''));

  lines.push(`💺 *Cabin:* ${formatCabin(filters.cabinClass)}`);

  if (filters.maxPrice || filters.minPrice) {
    const priceRange = [
      filters.minPrice ? `min $${filters.minPrice}` : null,
      filters.maxPrice ? `max $${filters.maxPrice}` : null,
    ].filter(Boolean).join(', ');
    lines.push(`💰 *Price:* ${priceRange} ${filters.currency}`);
  }

  if (filters.maxStops !== null && filters.maxStops !== undefined) {
    lines.push(`🛑 *Max stops:* ${filters.maxStops === 0 ? 'Nonstop only' : `Max ${filters.maxStops}`}`);
  }

  if (filters.airlines && filters.airlines.length > 0) {
    lines.push(`✈️ *Airlines:* ${filters.airlines.join(', ')}`);
  }

  if (filters.excludeAirlines && filters.excludeAirlines.length > 0) {
    lines.push(`🚫 *Excluded airlines:* ${filters.excludeAirlines.join(', ')}`);
  }

  if (filters.flexibleDates > 0) {
    lines.push(`📆 *Flexible:* ±${filters.flexibleDates} days`);
  }

  lines.push(`📊 *Sort by:* ${filters.sortBy} (${filters.sortOrder})`);

  return lines.join('\n');
}

function formatCabin(cabin) {
  const map = {
    'ECONOMY': '🟢 Economy',
    'PREMIUM_ECONOMY': '🔵 Premium Economy',
    'BUSINESS': '🟡 Business',
    'FIRST': '🔴 First Class',
  };
  return map[cabin] || cabin;
}

/**
 * Process user input based on current wizard step
 * Returns { nextStep, message, valid, filters }
 */
function processWizardStep(step, input, currentFilters) {
  const trimmed = input.trim().toUpperCase();
  const lower = input.trim().toLowerCase();

  switch (step) {
    case STEPS.AWAITING_ORIGIN: {
      if (isValidIATA(trimmed)) {
        return {
          valid: true,
          filters: { origin: trimmed },
          nextStep: STEPS.AWAITING_DESTINATION,
          message: `✅ Origin set to *${trimmed}*\n\nNow, what's your *destination airport*? (e.g. JFK, LHR, CDG)`,
        };
      }
      return {
        valid: false,
        message: '❌ Please enter a valid 3-letter IATA airport code (e.g. TLV, JFK, LHR).',
      };
    }

    case STEPS.AWAITING_DESTINATION: {
      if (isValidIATA(trimmed)) {
        return {
          valid: true,
          filters: { destination: trimmed },
          nextStep: STEPS.AWAITING_DEPARTURE_DATE,
          message: `✅ Destination set to *${trimmed}*\n\nWhat's your *departure date*? (e.g. 2024-06-15 or 15/06/2024)`,
        };
      }
      return {
        valid: false,
        message: '❌ Please enter a valid 3-letter IATA airport code (e.g. TLV, JFK, LHR).',
      };
    }

    case STEPS.AWAITING_DEPARTURE_DATE: {
      const parsed = parseDate(input.trim());
      if (parsed && isValidFutureDate(parsed)) {
        return {
          valid: true,
          filters: { departureDate: parsed },
          nextStep: STEPS.AWAITING_RETURN_DATE,
          message: `✅ Departure date: *${parsed}*\n\nDo you need a *return date*? (type a date, or *skip* for one-way)`,
        };
      }
      return {
        valid: false,
        message: '❌ Invalid or past date. Please use format YYYY-MM-DD, DD/MM/YYYY, or "15 Jan 2024".',
      };
    }

    case STEPS.AWAITING_RETURN_DATE: {
      if (lower === 'skip' || lower === 'no' || lower === 'one-way' || lower === 'one way') {
        return {
          valid: true,
          filters: { returnDate: null },
          nextStep: STEPS.AWAITING_PASSENGERS,
          message: `✅ One-way trip selected.\n\n👤 How many *passengers*?\nType like: *2 adults*, *1 adult 1 child*, or just a number for adults.\n(or type *skip* for 1 adult)`,
        };
      }
      const parsed = parseDate(input.trim());
      if (parsed && moment(parsed).isAfter(moment(currentFilters.departureDate))) {
        return {
          valid: true,
          filters: { returnDate: parsed },
          nextStep: STEPS.AWAITING_PASSENGERS,
          message: `✅ Return date: *${parsed}*\n\n👤 How many *passengers*?\nType like: *2 adults*, *1 adult 1 child*, or just a number for adults.\n(or type *skip* for 1 adult)`,
        };
      }
      return {
        valid: false,
        message: '❌ Return date must be after departure date. Please try again, or type *skip* for one-way.',
      };
    }

    case STEPS.AWAITING_PASSENGERS: {
      if (lower === 'skip' || lower === '1') {
        return {
          valid: true,
          filters: { adults: 1, children: 0, infants: 0 },
          nextStep: STEPS.AWAITING_CABIN_CLASS,
          message: `✅ 1 adult passenger.\n\n💺 Choose *cabin class*:\n1. Economy\n2. Premium Economy\n3. Business\n4. First Class\n(or type *skip* for Economy)`,
        };
      }

      const passengerFilters = parseFilters(input);
      if (!passengerFilters.adults && /^\d+$/.test(lower)) {
        passengerFilters.adults = parseInt(lower);
      }

      if (passengerFilters.adults) {
        const adults = passengerFilters.adults || 1;
        const children = passengerFilters.children || 0;
        const infants = passengerFilters.infants || 0;
        return {
          valid: true,
          filters: { adults, children, infants },
          nextStep: STEPS.AWAITING_CABIN_CLASS,
          message: `✅ ${adults} adult${adults !== 1 ? 's' : ''}${children > 0 ? `, ${children} child${children !== 1 ? 'ren' : ''}` : ''}${infants > 0 ? `, ${infants} infant${infants !== 1 ? 's' : ''}` : ''}\n\n💺 Choose *cabin class*:\n1. Economy\n2. Premium Economy\n3. Business\n4. First Class\n(or type *skip* for Economy)`,
        };
      }

      return {
        valid: false,
        message: '❌ Could not understand passenger count. Try "2 adults" or just "2".',
      };
    }

    case STEPS.AWAITING_CABIN_CLASS: {
      const cabinMap = {
        '1': 'ECONOMY', 'economy': 'ECONOMY', 'eco': 'ECONOMY',
        '2': 'PREMIUM_ECONOMY', 'premium economy': 'PREMIUM_ECONOMY', 'premium': 'PREMIUM_ECONOMY',
        '3': 'BUSINESS', 'business': 'BUSINESS', 'biz': 'BUSINESS',
        '4': 'FIRST', 'first': 'FIRST', 'first class': 'FIRST',
        'skip': 'ECONOMY',
      };

      const cabin = cabinMap[lower] || cabinMap[lower.replace(/\s+/g, ' ')];
      if (cabin) {
        return {
          valid: true,
          filters: { cabinClass: cabin },
          nextStep: STEPS.AWAITING_FILTERS,
          message: `✅ Cabin: *${formatCabin(cabin)}*\n\n🔧 *Optional filters* (type *search* to skip, or set any of these):\n\n` +
            `• *max $500* — maximum price\n` +
            `• *nonstop* or *1 stop* — stop preferences\n` +
            `• *airline UA* — specific airline (IATA code)\n` +
            `• *sort cheapest* / *sort fastest*\n` +
            `• *flexible 3 days* — search ±3 days\n` +
            `• *currency EUR* — change currency\n\n` +
            `Or type *search* to search now!`,
        };
      }

      return {
        valid: false,
        message: '❌ Please choose 1, 2, 3, or 4 (or type the class name like "business").',
      };
    }

    case STEPS.AWAITING_FILTERS: {
      // This is handled by the main bot handler
      return { valid: true, filters: {}, nextStep: STEPS.AWAITING_FILTERS, message: '' };
    }

    default:
      return { valid: false, message: 'Unknown step.' };
  }
}

/**
 * Build the filter editing menu message
 */
function getFilterEditMenu() {
  return `🔧 *Filter Options* — type a command to change:\n\n` +
    `• *set max price 500* — max price\n` +
    `• *set min price 100* — min price\n` +
    `• *set nonstop* — nonstop flights only\n` +
    `• *set 1 stop* — max 1 stop\n` +
    `• *set any stops* — any stops\n` +
    `• *set airline AA,UA* — only these airlines\n` +
    `• *set exclude airline FR* — exclude airline\n` +
    `• *set class business* — cabin class\n` +
    `• *set flexible 2* — ±2 day date flexibility\n` +
    `• *set sort price* — sort by price\n` +
    `• *set sort duration* — sort by duration\n` +
    `• *set sort asc* / *set sort desc*\n` +
    `• *set currency EUR* — change currency\n` +
    `• *set adults 2* — adults count\n` +
    `• *set children 1* — children count\n\n` +
    `Type *search* to run the search, or *reset* to start over.`;
}

module.exports = { processWizardStep, getFiltersSummary, getFilterEditMenu, formatCabin, isValidIATA, isValidFutureDate };
