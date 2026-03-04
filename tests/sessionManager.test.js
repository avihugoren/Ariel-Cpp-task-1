'use strict';

const { getSession, updateSession, resetFilters, deleteSession, STEPS } = require('../src/sessionManager');

const USER_A = 'test-user-session-a';
const USER_B = 'test-user-session-b';

beforeEach(() => {
  // Clean up test users before each test
  deleteSession(USER_A);
  deleteSession(USER_B);
});

// ─── getSession ───────────────────────────────────────────────────────────────
describe('getSession', () => {
  test('creates a new session with default values', () => {
    const session = getSession(USER_A);
    expect(session.userId).toBe(USER_A);
    expect(session.step).toBe(STEPS.IDLE);
    expect(session.lastResults).toEqual([]);
    expect(session.lastResultsPage).toBe(0);
    expect(session.activeFilterKey).toBeNull();
    expect(session.createdAt).toBeDefined();
  });

  test('default filters have correct values', () => {
    const { filters } = getSession(USER_A);
    expect(filters.origin).toBeNull();
    expect(filters.destination).toBeNull();
    expect(filters.departureDate).toBeNull();
    expect(filters.returnDate).toBeNull();
    expect(filters.adults).toBe(1);
    expect(filters.children).toBe(0);
    expect(filters.infants).toBe(0);
    expect(filters.cabinClass).toBe('ECONOMY');
    expect(filters.maxPrice).toBeNull();
    expect(filters.minPrice).toBeNull();
    expect(filters.currency).toBe('USD');
    expect(filters.maxStops).toBeNull();
    expect(filters.airlines).toEqual([]);
    expect(filters.excludeAirlines).toEqual([]);
    expect(filters.flexibleDates).toBe(0);
    expect(filters.sortBy).toBe('price');
    expect(filters.sortOrder).toBe('asc');
  });

  test('returns the same session on subsequent calls', () => {
    const s1 = getSession(USER_A);
    const s2 = getSession(USER_A);
    expect(s1.createdAt).toBe(s2.createdAt);
    expect(s1.userId).toBe(s2.userId);
  });

  test('independent sessions for different users', () => {
    const sA = getSession(USER_A);
    const sB = getSession(USER_B);
    expect(sA.userId).toBe(USER_A);
    expect(sB.userId).toBe(USER_B);
  });
});

// ─── updateSession ────────────────────────────────────────────────────────────
describe('updateSession', () => {
  test('updates step', () => {
    updateSession(USER_A, { step: STEPS.AWAITING_ORIGIN });
    expect(getSession(USER_A).step).toBe(STEPS.AWAITING_ORIGIN);
  });

  test('updates nested filters via spread', () => {
    const original = getSession(USER_A);
    const newFilters = { ...original.filters, origin: 'TLV', adults: 2 };
    updateSession(USER_A, { filters: newFilters });
    const updated = getSession(USER_A);
    expect(updated.filters.origin).toBe('TLV');
    expect(updated.filters.adults).toBe(2);
    expect(updated.filters.currency).toBe('USD'); // unchanged
  });

  test('updates lastResults and page', () => {
    updateSession(USER_A, { lastResults: ['a', 'b'], lastResultsPage: 1 });
    const s = getSession(USER_A);
    expect(s.lastResults).toEqual(['a', 'b']);
    expect(s.lastResultsPage).toBe(1);
  });

  test('returns the updated session', () => {
    const result = updateSession(USER_A, { step: STEPS.AWAITING_DESTINATION });
    expect(result.step).toBe(STEPS.AWAITING_DESTINATION);
  });

  test('does not affect other users', () => {
    getSession(USER_B); // create B
    updateSession(USER_A, { step: STEPS.SHOWING_RESULTS });
    expect(getSession(USER_B).step).toBe(STEPS.IDLE);
  });
});

// ─── resetFilters ─────────────────────────────────────────────────────────────
describe('resetFilters', () => {
  test('resets all filter fields to defaults', () => {
    updateSession(USER_A, {
      filters: { origin: 'TLV', destination: 'JFK', adults: 3, maxPrice: 1000 },
      step: STEPS.SHOWING_RESULTS,
      lastResults: [{ id: '1' }],
      lastResultsPage: 2,
    });

    resetFilters(USER_A);
    const s = getSession(USER_A);

    expect(s.filters.origin).toBeNull();
    expect(s.filters.destination).toBeNull();
    expect(s.filters.adults).toBe(1);
    expect(s.filters.maxPrice).toBeNull();
    expect(s.step).toBe(STEPS.IDLE);
    expect(s.lastResults).toEqual([]);
    expect(s.lastResultsPage).toBe(0);
    expect(s.activeFilterKey).toBeNull();
  });
});

// ─── deleteSession ────────────────────────────────────────────────────────────
describe('deleteSession', () => {
  test('creates a fresh session after deletion', () => {
    updateSession(USER_A, { step: STEPS.AWAITING_ORIGIN });
    expect(getSession(USER_A).step).toBe(STEPS.AWAITING_ORIGIN);

    deleteSession(USER_A);
    expect(getSession(USER_A).step).toBe(STEPS.IDLE);
  });
});

// ─── STEPS constants ──────────────────────────────────────────────────────────
describe('STEPS', () => {
  test('has all required step names', () => {
    const expected = [
      'IDLE', 'AWAITING_ORIGIN', 'AWAITING_DESTINATION', 'AWAITING_DEPARTURE_DATE',
      'AWAITING_RETURN_DATE', 'AWAITING_PASSENGERS', 'AWAITING_CABIN_CLASS',
      'AWAITING_FILTERS', 'SHOWING_RESULTS', 'AWAITING_FILTER_VALUE',
    ];
    for (const key of expected) {
      expect(STEPS[key]).toBe(key);
    }
  });
});
