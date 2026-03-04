'use strict';

const moment = require('moment');
const { parseDate, parseFilters, parseSearchCommand, detectIntent } = require('../src/messageParser');

// ─── parseDate ───────────────────────────────────────────────────────────────
describe('parseDate', () => {
  test('parses ISO date YYYY-MM-DD', () => {
    expect(parseDate('2027-06-15')).toBe('2027-06-15');
  });

  test('parses DD/MM/YYYY', () => {
    expect(parseDate('15/06/2027')).toBe('2027-06-15');
  });

  test('parses DD-MM-YYYY', () => {
    expect(parseDate('15-06-2027')).toBe('2027-06-15');
  });

  test('parses DD.MM.YYYY', () => {
    expect(parseDate('15.06.2027')).toBe('2027-06-15');
  });

  test('parses "15 Jun 2027"', () => {
    expect(parseDate('15 Jun 2027')).toBe('2027-06-15');
  });

  test('parses "15th Jun 2027"', () => {
    expect(parseDate('15th Jun 2027')).toBe('2027-06-15');
  });

  test('parses "Jun 15 2027"', () => {
    expect(parseDate('Jun 15 2027')).toBe('2027-06-15');
  });

  test('parses "January 15 2027" (full month name)', () => {
    expect(parseDate('January 15 2027')).toBe('2027-01-15');
  });

  test('"today" returns today\'s date', () => {
    expect(parseDate('today')).toBe(moment().format('YYYY-MM-DD'));
  });

  test('"tomorrow" returns tomorrow\'s date', () => {
    expect(parseDate('tomorrow')).toBe(moment().add(1, 'day').format('YYYY-MM-DD'));
  });

  test('returns null for invalid input', () => {
    expect(parseDate('not-a-date')).toBeNull();
  });

  test('returns null for empty string', () => {
    expect(parseDate('')).toBeNull();
  });

  test('parses two-digit year DD/MM/YY', () => {
    expect(parseDate('15/06/27')).toBe('2027-06-15');
  });
});

// ─── parseFilters ────────────────────────────────────────────────────────────
describe('parseFilters', () => {
  // Price
  test('parses "max $500"', () => {
    expect(parseFilters('max $500')).toMatchObject({ maxPrice: 500 });
  });

  test('parses "under $300"', () => {
    expect(parseFilters('under $300')).toMatchObject({ maxPrice: 300 });
  });

  test('parses "below 200"', () => {
    expect(parseFilters('below 200')).toMatchObject({ maxPrice: 200 });
  });

  test('parses "less than $750"', () => {
    expect(parseFilters('less than $750')).toMatchObject({ maxPrice: 750 });
  });

  test('parses "min $100"', () => {
    expect(parseFilters('min $100')).toMatchObject({ minPrice: 100 });
  });

  test('parses "above $250"', () => {
    expect(parseFilters('above $250')).toMatchObject({ minPrice: 250 });
  });

  test('parses "at least $200"', () => {
    expect(parseFilters('at least $200')).toMatchObject({ minPrice: 200 });
  });

  test('parses "between $200 and $800"', () => {
    expect(parseFilters('between $200 and $800')).toMatchObject({ minPrice: 200, maxPrice: 800 });
  });

  test('parses "between 300 to 600"', () => {
    expect(parseFilters('between 300 to 600')).toMatchObject({ minPrice: 300, maxPrice: 600 });
  });

  // Cabin class
  test('parses "economy"', () => {
    expect(parseFilters('economy')).toMatchObject({ cabinClass: 'ECONOMY' });
  });

  test('parses "business"', () => {
    expect(parseFilters('business')).toMatchObject({ cabinClass: 'BUSINESS' });
  });

  test('parses "biz"', () => {
    expect(parseFilters('biz')).toMatchObject({ cabinClass: 'BUSINESS' });
  });

  test('parses "first class"', () => {
    expect(parseFilters('first class')).toMatchObject({ cabinClass: 'FIRST' });
  });

  test('parses "premium economy"', () => {
    expect(parseFilters('premium economy')).toMatchObject({ cabinClass: 'PREMIUM_ECONOMY' });
  });

  // Stops
  test('parses "nonstop"', () => {
    expect(parseFilters('nonstop')).toMatchObject({ maxStops: 0 });
  });

  test('parses "non-stop"', () => {
    expect(parseFilters('non-stop')).toMatchObject({ maxStops: 0 });
  });

  test('parses "direct"', () => {
    expect(parseFilters('direct')).toMatchObject({ maxStops: 0 });
  });

  test('parses "1 stop"', () => {
    expect(parseFilters('1 stop')).toMatchObject({ maxStops: 1 });
  });

  test('parses "one stop"', () => {
    expect(parseFilters('one stop')).toMatchObject({ maxStops: 1 });
  });

  test('parses "any stops"', () => {
    const result = parseFilters('any stops');
    expect(result).toHaveProperty('maxStops', null);
  });

  // Passengers
  test('parses "2 adults"', () => {
    expect(parseFilters('2 adults')).toMatchObject({ adults: 2 });
  });

  test('parses "3 adult"', () => {
    expect(parseFilters('3 adult')).toMatchObject({ adults: 3 });
  });

  test('parses "1 adult 2 children"', () => {
    expect(parseFilters('1 adult 2 children')).toMatchObject({ adults: 1, children: 2 });
  });

  test('parses "2 infants"', () => {
    expect(parseFilters('2 infants')).toMatchObject({ infants: 2 });
  });

  test('parses "family of 4" as 2 adults + 2 children', () => {
    expect(parseFilters('family of 4')).toMatchObject({ adults: 2, children: 2 });
  });

  test('parses "family of 5" as 3 adults + 2 children', () => {
    expect(parseFilters('family of 5')).toMatchObject({ adults: 3, children: 2 });
  });

  // Sort
  test('parses "sort cheapest"', () => {
    expect(parseFilters('sort cheapest')).toMatchObject({ sortBy: 'price' });
  });

  test('parses "sort fastest"', () => {
    expect(parseFilters('sort fastest')).toMatchObject({ sortBy: 'duration' });
  });

  test('parses "sort departure"', () => {
    expect(parseFilters('sort departure')).toMatchObject({ sortBy: 'departure' });
  });

  // Airlines
  test('parses "airline LY"', () => {
    expect(parseFilters('airline LY')).toMatchObject({ airlines: ['LY'] });
  });

  // Flexible dates
  test('parses "flexible 3 days"', () => {
    expect(parseFilters('flexible 3 days')).toMatchObject({ flexibleDates: 3 });
  });

  test('parses "flex 2 days"', () => {
    expect(parseFilters('flex 2 days')).toMatchObject({ flexibleDates: 2 });
  });

  // Currency
  test('parses "currency EUR"', () => {
    expect(parseFilters('currency EUR')).toMatchObject({ currency: 'EUR' });
  });

  test('parses "currency gbp" (case insensitive)', () => {
    expect(parseFilters('currency gbp')).toMatchObject({ currency: 'GBP' });
  });

  test('returns empty object for unrecognized text', () => {
    expect(parseFilters('hello world')).toEqual({});
  });
});

// ─── parseSearchCommand ──────────────────────────────────────────────────────
describe('parseSearchCommand', () => {
  test('extracts IATA codes TLV and JFK', () => {
    const result = parseSearchCommand('search TLV JFK 2027-08-15');
    expect(result.origin).toBe('TLV');
    expect(result.destination).toBe('JFK');
  });

  test('extracts ISO departure date', () => {
    const result = parseSearchCommand('search TLV JFK 2027-08-15');
    expect(result.departureDate).toBe('2027-08-15');
  });

  test('extracts two ISO dates as departure + return', () => {
    const result = parseSearchCommand('search TLV JFK 2027-08-15 return 2027-08-22');
    expect(result.departureDate).toBe('2027-08-15');
    expect(result.returnDate).toBe('2027-08-22');
  });

  test('detects one-way keyword', () => {
    const result = parseSearchCommand('search TLV JFK 2027-08-15 one-way');
    expect(result.tripType).toBe('ONE_WAY');
    expect(result.returnDate).toBeNull();
  });

  test('combines price filter with route', () => {
    const result = parseSearchCommand('search TLV JFK 2027-08-15, business, max $2000');
    expect(result.origin).toBe('TLV');
    expect(result.maxPrice).toBe(2000);
    expect(result.cabinClass).toBe('BUSINESS');
  });

  test('extracts passenger count', () => {
    const result = parseSearchCommand('search TLV LHR 2027-09-01, 3 adults');
    expect(result.adults).toBe(3);
  });
});

// ─── detectIntent ────────────────────────────────────────────────────────────
describe('detectIntent', () => {
  test.each([
    ['hi', 'GREETING'],
    ['hello', 'GREETING'],
    ['hey', 'GREETING'],
    ['help', 'GREETING'],
    ['start', 'GREETING'],
    ['menu', 'GREETING'],
  ])('"%s" → GREETING', (msg, intent) => {
    expect(detectIntent(msg)).toBe(intent);
  });

  test.each([
    ['search TLV JFK', 'SEARCH'],
    ['find flights', 'SEARCH'],
    ['fly to London', 'SEARCH'],
    ['book a flight', 'SEARCH'],
  ])('"%s" → SEARCH', (msg, intent) => {
    expect(detectIntent(msg)).toBe(intent);
  });

  test.each([
    ['set max price 500', 'SET_FILTER'],
    ['filter nonstop', 'SET_FILTER'],
    ['change cabin class', 'SET_FILTER'],
    ['update currency', 'SET_FILTER'],
  ])('"%s" → SET_FILTER', (msg, intent) => {
    expect(detectIntent(msg)).toBe(intent);
  });

  test.each([
    ['more', 'NEXT_PAGE'],
    ['next', 'NEXT_PAGE'],
    ['show more', 'NEXT_PAGE'],
    ['page', 'NEXT_PAGE'],
  ])('"%s" → NEXT_PAGE', (msg, intent) => {
    expect(detectIntent(msg)).toBe(intent);
  });

  test.each([
    ['back', 'PREV_PAGE'],
    ['previous', 'PREV_PAGE'],
    ['prev', 'PREV_PAGE'],
  ])('"%s" → PREV_PAGE', (msg, intent) => {
    expect(detectIntent(msg)).toBe(intent);
  });

  test.each([
    ['reset', 'RESET'],
    ['clear', 'RESET'],
    ['start over', 'RESET'],
    ['new search', 'RESET'],
  ])('"%s" → RESET', (msg, intent) => {
    expect(detectIntent(msg)).toBe(intent);
  });

  test.each([
    ['cancel', 'CANCEL'],
    ['stop', 'CANCEL'],
    ['exit', 'CANCEL'],
    ['quit', 'CANCEL'],
  ])('"%s" → CANCEL', (msg, intent) => {
    expect(detectIntent(msg)).toBe(intent);
  });

  test('digit string → SELECT_RESULT', () => {
    expect(detectIntent('3')).toBe('SELECT_RESULT');
    expect(detectIntent('12')).toBe('SELECT_RESULT');
  });

  test('"sort by price" → SORT', () => {
    expect(detectIntent('sort by price')).toBe('SORT');
  });

  test('unknown text → UNKNOWN', () => {
    expect(detectIntent('qwerty')).toBe('UNKNOWN');
  });
});
