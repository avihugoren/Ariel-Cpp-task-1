'use strict';

const {
  processWizardStep,
  getFiltersSummary,
  getFilterEditMenu,
  formatCabin,
  isValidIATA,
  isValidFutureDate,
} = require('../src/filterWizard');
const { STEPS } = require('../src/sessionManager');

// ─── isValidIATA ──────────────────────────────────────────────────────────────
describe('isValidIATA', () => {
  test.each(['TLV', 'JFK', 'LHR', 'CDG', 'DXB', 'SIN'])('"%s" is valid', (code) => {
    expect(isValidIATA(code)).toBe(true);
  });

  test.each(['tlv', 'jfk', 'Tlv'])('lowercase "%s" is invalid', (code) => {
    expect(isValidIATA(code)).toBe(false);
  });

  test.each(['TLVX', 'TL', 'T', '', '123', 'T1V'])('"%s" is invalid', (code) => {
    expect(isValidIATA(code)).toBe(false);
  });
});

// ─── isValidFutureDate ────────────────────────────────────────────────────────
describe('isValidFutureDate', () => {
  test('returns true for a far future date', () => {
    expect(isValidFutureDate('2030-12-31')).toBe(true);
  });

  test('returns true for today', () => {
    const today = new Date().toISOString().split('T')[0];
    expect(isValidFutureDate(today)).toBe(true);
  });

  test('returns false for a past date', () => {
    expect(isValidFutureDate('2020-01-01')).toBe(false);
  });

  test('returns false for invalid string', () => {
    expect(isValidFutureDate('not-a-date')).toBe(false);
  });

  test('returns false for wrong format', () => {
    expect(isValidFutureDate('31/12/2030')).toBe(false); // strict YYYY-MM-DD required
  });
});

// ─── formatCabin ─────────────────────────────────────────────────────────────
describe('formatCabin', () => {
  test.each([
    ['ECONOMY', '🟢 Economy'],
    ['PREMIUM_ECONOMY', '🔵 Premium Economy'],
    ['BUSINESS', '🟡 Business'],
    ['FIRST', '🔴 First Class'],
  ])('%s → "%s"', (input, expected) => {
    expect(formatCabin(input)).toBe(expected);
  });

  test('returns the input unchanged for unknown cabin', () => {
    expect(formatCabin('UNKNOWN')).toBe('UNKNOWN');
  });
});

// ─── processWizardStep ───────────────────────────────────────────────────────
describe('processWizardStep – AWAITING_ORIGIN', () => {
  test('accepts valid 3-letter IATA code', () => {
    const result = processWizardStep(STEPS.AWAITING_ORIGIN, 'TLV', {});
    expect(result.valid).toBe(true);
    expect(result.filters).toMatchObject({ origin: 'TLV' });
    expect(result.nextStep).toBe(STEPS.AWAITING_DESTINATION);
  });

  test('accepts lowercase and uppercases it', () => {
    const result = processWizardStep(STEPS.AWAITING_ORIGIN, 'tlv', {});
    expect(result.valid).toBe(true);
    expect(result.filters.origin).toBe('TLV');
  });

  test('rejects non-IATA input', () => {
    const result = processWizardStep(STEPS.AWAITING_ORIGIN, 'London', {});
    expect(result.valid).toBe(false);
    expect(result.message).toMatch(/3-letter/);
  });

  test('rejects numeric input', () => {
    const result = processWizardStep(STEPS.AWAITING_ORIGIN, '123', {});
    expect(result.valid).toBe(false);
  });
});

describe('processWizardStep – AWAITING_DESTINATION', () => {
  test('accepts valid IATA code', () => {
    const result = processWizardStep(STEPS.AWAITING_DESTINATION, 'JFK', {});
    expect(result.valid).toBe(true);
    expect(result.filters).toMatchObject({ destination: 'JFK' });
    expect(result.nextStep).toBe(STEPS.AWAITING_DEPARTURE_DATE);
  });

  test('rejects invalid code', () => {
    const result = processWizardStep(STEPS.AWAITING_DESTINATION, 'New York', {});
    expect(result.valid).toBe(false);
  });
});

describe('processWizardStep – AWAITING_DEPARTURE_DATE', () => {
  test('accepts a future ISO date', () => {
    const result = processWizardStep(STEPS.AWAITING_DEPARTURE_DATE, '2030-06-15', {});
    expect(result.valid).toBe(true);
    expect(result.filters).toMatchObject({ departureDate: '2030-06-15' });
    expect(result.nextStep).toBe(STEPS.AWAITING_RETURN_DATE);
  });

  test('accepts DD/MM/YYYY format', () => {
    const result = processWizardStep(STEPS.AWAITING_DEPARTURE_DATE, '15/06/2030', {});
    expect(result.valid).toBe(true);
    expect(result.filters.departureDate).toBe('2030-06-15');
  });

  test('rejects past date', () => {
    const result = processWizardStep(STEPS.AWAITING_DEPARTURE_DATE, '2020-01-01', {});
    expect(result.valid).toBe(false);
    expect(result.message).toMatch(/past/i);
  });

  test('rejects invalid date string', () => {
    const result = processWizardStep(STEPS.AWAITING_DEPARTURE_DATE, 'not a date', {});
    expect(result.valid).toBe(false);
  });
});

describe('processWizardStep – AWAITING_RETURN_DATE', () => {
  const currentFilters = { departureDate: '2030-06-15' };

  test('"skip" → one-way, moves to AWAITING_PASSENGERS', () => {
    const result = processWizardStep(STEPS.AWAITING_RETURN_DATE, 'skip', currentFilters);
    expect(result.valid).toBe(true);
    expect(result.filters.returnDate).toBeNull();
    expect(result.nextStep).toBe(STEPS.AWAITING_PASSENGERS);
  });

  test('"no" → one-way', () => {
    const result = processWizardStep(STEPS.AWAITING_RETURN_DATE, 'no', currentFilters);
    expect(result.valid).toBe(true);
    expect(result.filters.returnDate).toBeNull();
  });

  test('"one-way" → one-way', () => {
    const result = processWizardStep(STEPS.AWAITING_RETURN_DATE, 'one-way', currentFilters);
    expect(result.valid).toBe(true);
  });

  test('accepts a valid return date after departure', () => {
    const result = processWizardStep(STEPS.AWAITING_RETURN_DATE, '2030-06-22', currentFilters);
    expect(result.valid).toBe(true);
    expect(result.filters.returnDate).toBe('2030-06-22');
    expect(result.nextStep).toBe(STEPS.AWAITING_PASSENGERS);
  });

  test('rejects return date before departure', () => {
    const result = processWizardStep(STEPS.AWAITING_RETURN_DATE, '2030-06-10', currentFilters);
    expect(result.valid).toBe(false);
    expect(result.message).toMatch(/after departure/i);
  });
});

describe('processWizardStep – AWAITING_PASSENGERS', () => {
  test('"skip" → 1 adult', () => {
    const result = processWizardStep(STEPS.AWAITING_PASSENGERS, 'skip', {});
    expect(result.valid).toBe(true);
    expect(result.filters).toMatchObject({ adults: 1, children: 0, infants: 0 });
    expect(result.nextStep).toBe(STEPS.AWAITING_CABIN_CLASS);
  });

  test('"2 adults" → 2 adults', () => {
    const result = processWizardStep(STEPS.AWAITING_PASSENGERS, '2 adults', {});
    expect(result.valid).toBe(true);
    expect(result.filters.adults).toBe(2);
  });

  test('"3" (just number) → 3 adults', () => {
    const result = processWizardStep(STEPS.AWAITING_PASSENGERS, '3', {});
    expect(result.valid).toBe(true);
    expect(result.filters.adults).toBe(3);
  });

  test('"2 adults 1 child" → parsed correctly', () => {
    const result = processWizardStep(STEPS.AWAITING_PASSENGERS, '2 adults 1 child', {});
    expect(result.valid).toBe(true);
    expect(result.filters).toMatchObject({ adults: 2, children: 1 });
  });

  test('rejects unparseable input', () => {
    const result = processWizardStep(STEPS.AWAITING_PASSENGERS, 'many people', {});
    expect(result.valid).toBe(false);
  });
});

describe('processWizardStep – AWAITING_CABIN_CLASS', () => {
  test.each([
    ['1', 'ECONOMY'],
    ['economy', 'ECONOMY'],
    ['eco', 'ECONOMY'],
    ['skip', 'ECONOMY'],
    ['2', 'PREMIUM_ECONOMY'],
    ['premium', 'PREMIUM_ECONOMY'],
    ['3', 'BUSINESS'],
    ['business', 'BUSINESS'],
    ['biz', 'BUSINESS'],
    ['4', 'FIRST'],
    ['first', 'FIRST'],
  ])('"%s" → %s', (input, expectedCabin) => {
    const result = processWizardStep(STEPS.AWAITING_CABIN_CLASS, input, {});
    expect(result.valid).toBe(true);
    expect(result.filters.cabinClass).toBe(expectedCabin);
    expect(result.nextStep).toBe(STEPS.AWAITING_FILTERS);
  });

  test('invalid input → invalid result', () => {
    const result = processWizardStep(STEPS.AWAITING_CABIN_CLASS, 'premium plus', {});
    expect(result.valid).toBe(false);
  });
});

// ─── getFiltersSummary ────────────────────────────────────────────────────────
describe('getFiltersSummary', () => {
  const baseFilters = {
    origin: 'TLV', destination: 'JFK',
    departureDate: '2027-08-15', returnDate: null,
    adults: 2, children: 1, infants: 0,
    cabinClass: 'BUSINESS',
    maxPrice: 1500, minPrice: 200,
    currency: 'USD',
    maxStops: 0,
    airlines: ['LY'], excludeAirlines: [],
    flexibleDates: 2,
    sortBy: 'price', sortOrder: 'asc',
  };

  test('contains route', () => {
    expect(getFiltersSummary(baseFilters)).toContain('TLV → JFK');
  });

  test('contains departure date', () => {
    expect(getFiltersSummary(baseFilters)).toContain('2027-08-15');
  });

  test('shows One-way when no return date', () => {
    expect(getFiltersSummary(baseFilters)).toContain('One-way');
  });

  test('shows return date when present', () => {
    const f = { ...baseFilters, returnDate: '2027-08-22' };
    expect(getFiltersSummary(f)).toContain('2027-08-22');
  });

  test('contains passenger info', () => {
    const summary = getFiltersSummary(baseFilters);
    expect(summary).toContain('2 adults');
    expect(summary).toContain('1 child');
  });

  test('contains cabin class', () => {
    expect(getFiltersSummary(baseFilters)).toContain('Business');
  });

  test('contains price range', () => {
    const summary = getFiltersSummary(baseFilters);
    expect(summary).toContain('200');
    expect(summary).toContain('1500');
  });

  test('shows Nonstop when maxStops = 0', () => {
    expect(getFiltersSummary(baseFilters)).toContain('Nonstop');
  });

  test('shows Max stops when maxStops = 1', () => {
    const f = { ...baseFilters, maxStops: 1 };
    expect(getFiltersSummary(f)).toContain('Max 1');
  });

  test('shows included airlines', () => {
    expect(getFiltersSummary(baseFilters)).toContain('LY');
  });

  test('shows flexible days', () => {
    expect(getFiltersSummary(baseFilters)).toContain('±2 days');
  });

  test('shows sort info', () => {
    expect(getFiltersSummary(baseFilters)).toContain('price');
  });
});

// ─── getFilterEditMenu ────────────────────────────────────────────────────────
describe('getFilterEditMenu', () => {
  test('returns a non-empty string', () => {
    expect(typeof getFilterEditMenu()).toBe('string');
    expect(getFilterEditMenu().length).toBeGreaterThan(50);
  });

  test('mentions key filter options', () => {
    const menu = getFilterEditMenu();
    expect(menu).toContain('max price');
    expect(menu).toContain('nonstop');
    expect(menu).toContain('airline');
    expect(menu).toContain('currency');
    expect(menu).toContain('sort');
  });
});
