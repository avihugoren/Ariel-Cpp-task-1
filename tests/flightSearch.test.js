'use strict';

// Mock amadeus before requiring the module
jest.mock('amadeus');

const Amadeus = require('amadeus');

// ─── Test fixtures ────────────────────────────────────────────────────────────
function makeOffer({ id = '1', price = '450.00', currency = 'USD', carrier = 'LY',
  depAt = '2027-08-15T10:00:00', arrAt = '2027-08-15T20:30:00',
  depCode = 'TLV', arrCode = 'JFK', duration = 'PT10H30M',
  cabin = 'ECONOMY', segments = null } = {}) {
  const seg = segments || [
    {
      departure: { iataCode: depCode, at: depAt },
      arrival: { iataCode: arrCode, at: arrAt },
      carrierCode: carrier,
      number: '1',
      duration,
    },
  ];
  return {
    id,
    price: { currency, total: price },
    itineraries: [{ duration, segments: seg }],
    travelerPricings: [{ fareDetailsBySegment: [{ cabin }] }],
  };
}

function makeRoundTripOffer() {
  return {
    id: '99',
    price: { currency: 'USD', total: '900.00' },
    itineraries: [
      {
        duration: 'PT10H30M',
        segments: [{
          departure: { iataCode: 'TLV', at: '2027-08-15T10:00:00' },
          arrival: { iataCode: 'JFK', at: '2027-08-15T20:30:00' },
          carrierCode: 'LY', number: '1', duration: 'PT10H30M',
        }],
      },
      {
        duration: 'PT11H00M',
        segments: [{
          departure: { iataCode: 'JFK', at: '2027-08-22T09:00:00' },
          arrival: { iataCode: 'TLV', at: '2027-08-22T20:00:00' },
          carrierCode: 'LY', number: '2', duration: 'PT11H00M',
        }],
      },
    ],
    travelerPricings: [{ fareDetailsBySegment: [{ cabin: 'ECONOMY' }] }],
  };
}

// ─── formatDuration ───────────────────────────────────────────────────────────
describe('formatDuration', () => {
  let formatDuration;

  beforeAll(() => {
    ({ formatDuration } = require('../src/flightSearch'));
  });

  test.each([
    ['PT2H30M', '2h 30m'],
    ['PT10H0M', '10h 0m'],
    ['PT45M', '45m'],
    ['PT1H', '1h 0m'],
    ['PT0H5M', '5m'],
    ['PT12H45M', '12h 45m'],
  ])('%s → "%s"', (iso, expected) => {
    expect(formatDuration(iso)).toBe(expected);
  });
});

// ─── formatFlight ─────────────────────────────────────────────────────────────
describe('formatFlight', () => {
  let formatFlight;

  beforeAll(() => {
    ({ formatFlight } = require('../src/flightSearch'));
  });

  test('includes origin and destination', () => {
    const result = formatFlight(makeOffer(), 1);
    expect(result).toContain('TLV');
    expect(result).toContain('JFK');
  });

  test('includes flight number', () => {
    const result = formatFlight(makeOffer(), 1);
    expect(result).toContain('LY1');
  });

  test('includes price', () => {
    const result = formatFlight(makeOffer({ price: '350.00' }), 1);
    expect(result).toContain('350');
  });

  test('shows Nonstop for single segment', () => {
    const result = formatFlight(makeOffer(), 1);
    expect(result).toContain('Nonstop');
  });

  test('shows stop count for multi-segment', () => {
    const offer = makeOffer({
      segments: [
        {
          departure: { iataCode: 'TLV', at: '2027-08-15T10:00:00' },
          arrival: { iataCode: 'IST', at: '2027-08-15T12:00:00' },
          carrierCode: 'TK', number: '10', duration: 'PT2H',
        },
        {
          departure: { iataCode: 'IST', at: '2027-08-15T14:00:00' },
          arrival: { iataCode: 'JFK', at: '2027-08-15T18:00:00' },
          carrierCode: 'TK', number: '11', duration: 'PT10H',
        },
      ],
    });
    const result = formatFlight(offer, 1);
    expect(result).toContain('1 stop');
  });

  test('shows duration', () => {
    const result = formatFlight(makeOffer({ duration: 'PT10H30M' }), 1);
    expect(result).toContain('10h 30m');
  });

  test('shows return leg for round-trip offer', () => {
    const result = formatFlight(makeRoundTripOffer(), 1);
    expect(result).toContain('↩ Return');
    expect(result).toContain('JFK');
    expect(result).toContain('TLV');
  });

  test('uses result index in heading', () => {
    const result = formatFlight(makeOffer(), 5);
    expect(result).toContain('5.');
  });

  test('includes cabin class', () => {
    const result = formatFlight(makeOffer({ cabin: 'BUSINESS' }), 1);
    expect(result).toContain('BUSINESS');
  });

  test('includes currency', () => {
    const result = formatFlight(makeOffer({ currency: 'EUR', price: '400.00' }), 1);
    expect(result).toContain('EUR');
  });
});

// ─── searchFlights (mocked Amadeus) ──────────────────────────────────────────
describe('searchFlights', () => {
  let searchFlights;
  let mockGet;

  beforeEach(() => {
    jest.resetModules();
    jest.mock('amadeus');

    mockGet = jest.fn();
    const AmadeusMock = require('amadeus');
    AmadeusMock.mockImplementation(() => ({
      shopping: { flightOffersSearch: { get: mockGet } },
    }));

    // Set required env vars
    process.env.AMADEUS_CLIENT_ID = 'test-id';
    process.env.AMADEUS_CLIENT_SECRET = 'test-secret';

    ({ searchFlights } = require('../src/flightSearch'));
  });

  const baseFilters = {
    origin: 'TLV', destination: 'JFK',
    departureDate: '2027-08-15', returnDate: null,
    adults: 1, children: 0, infants: 0,
    cabinClass: 'ECONOMY', currency: 'USD',
    maxPrice: null, minPrice: null, maxStops: null,
    airlines: [], excludeAirlines: [],
    sortBy: 'price', sortOrder: 'asc',
  };

  test('returns success with offers on valid response', async () => {
    const offers = [makeOffer({ id: '1', price: '300' }), makeOffer({ id: '2', price: '200' })];
    mockGet.mockResolvedValue({ data: offers });

    const result = await searchFlights(baseFilters);
    expect(result.success).toBe(true);
    expect(result.offers.length).toBe(2);
  });

  test('sorts by price ascending by default', async () => {
    const offers = [
      makeOffer({ id: '1', price: '500' }),
      makeOffer({ id: '2', price: '200' }),
      makeOffer({ id: '3', price: '350' }),
    ];
    mockGet.mockResolvedValue({ data: offers });

    const result = await searchFlights(baseFilters);
    expect(result.offers[0].price.total).toBe('200');
    expect(result.offers[1].price.total).toBe('350');
    expect(result.offers[2].price.total).toBe('500');
  });

  test('sorts by price descending when sortOrder=desc', async () => {
    const offers = [
      makeOffer({ id: '1', price: '200' }),
      makeOffer({ id: '2', price: '500' }),
    ];
    mockGet.mockResolvedValue({ data: offers });

    const result = await searchFlights({ ...baseFilters, sortOrder: 'desc' });
    expect(result.offers[0].price.total).toBe('500');
    expect(result.offers[1].price.total).toBe('200');
  });

  test('filters out offers above maxPrice', async () => {
    const offers = [
      makeOffer({ id: '1', price: '300' }),
      makeOffer({ id: '2', price: '600' }),
      makeOffer({ id: '3', price: '450' }),
    ];
    mockGet.mockResolvedValue({ data: offers });

    const result = await searchFlights({ ...baseFilters, maxPrice: 400 });
    expect(result.offers.length).toBe(1);
    expect(result.offers[0].price.total).toBe('300');
  });

  test('filters out offers below minPrice', async () => {
    const offers = [
      makeOffer({ id: '1', price: '100' }),
      makeOffer({ id: '2', price: '500' }),
    ];
    mockGet.mockResolvedValue({ data: offers });

    const result = await searchFlights({ ...baseFilters, minPrice: 300 });
    expect(result.offers.length).toBe(1);
    expect(result.offers[0].price.total).toBe('500');
  });

  test('filters by max stops', async () => {
    const nonstopOffer = makeOffer({ id: '1', price: '400' }); // 1 segment → 0 stops
    const oneStopOffer = makeOffer({
      id: '2', price: '250',
      segments: [
        { departure: { iataCode: 'TLV', at: '2027-08-15T08:00:00' }, arrival: { iataCode: 'IST', at: '2027-08-15T10:00:00' }, carrierCode: 'TK', number: '10', duration: 'PT2H' },
        { departure: { iataCode: 'IST', at: '2027-08-15T12:00:00' }, arrival: { iataCode: 'JFK', at: '2027-08-15T18:00:00' }, carrierCode: 'TK', number: '11', duration: 'PT10H' },
      ],
    });
    mockGet.mockResolvedValue({ data: [nonstopOffer, oneStopOffer] });

    // maxStops=1 allows both
    const result1 = await searchFlights({ ...baseFilters, maxStops: 1 });
    expect(result1.offers.length).toBe(2);
  });

  test('excludes specified airlines', async () => {
    const lyOffer = makeOffer({ id: '1', price: '300', carrier: 'LY' });
    const tkOffer = makeOffer({ id: '2', price: '200', carrier: 'TK' });
    mockGet.mockResolvedValue({ data: [lyOffer, tkOffer] });

    const result = await searchFlights({ ...baseFilters, excludeAirlines: ['TK'] });
    expect(result.offers.length).toBe(1);
    expect(result.offers[0].itineraries[0].segments[0].carrierCode).toBe('LY');
  });

  test('returns success:false on API error', async () => {
    mockGet.mockRejectedValue(new Error('Network error'));
    const result = await searchFlights(baseFilters);
    expect(result.success).toBe(false);
    expect(result.error).toBeDefined();
  });

  test('returns empty offers array when API returns no data', async () => {
    mockGet.mockResolvedValue({ data: [] });
    const result = await searchFlights(baseFilters);
    expect(result.success).toBe(true);
    expect(result.offers).toEqual([]);
    expect(result.total).toBe(0);
  });
});

// ─── searchFlexibleDates ──────────────────────────────────────────────────────
describe('searchFlexibleDates', () => {
  let searchFlexibleDates;
  let mockGet;

  beforeEach(() => {
    jest.resetModules();
    jest.mock('amadeus');

    mockGet = jest.fn();
    const AmadeusMock = require('amadeus');
    AmadeusMock.mockImplementation(() => ({
      shopping: { flightOffersSearch: { get: mockGet } },
    }));

    process.env.AMADEUS_CLIENT_ID = 'test-id';
    process.env.AMADEUS_CLIENT_SECRET = 'test-secret';

    ({ searchFlexibleDates } = require('../src/flightSearch'));
  });

  const baseFilters = {
    origin: 'TLV', destination: 'JFK',
    departureDate: '2027-08-15', returnDate: null,
    adults: 1, children: 0, infants: 0,
    cabinClass: 'ECONOMY', currency: 'USD',
    maxPrice: null, minPrice: null, maxStops: null,
    airlines: [], excludeAirlines: [],
    sortBy: 'price', sortOrder: 'asc',
  };

  test('when flexibleDates=0, delegates to single search', async () => {
    mockGet.mockResolvedValue({ data: [makeOffer()] });
    const result = await searchFlexibleDates({ ...baseFilters, flexibleDates: 0 });
    expect(result.success).toBe(true);
    expect(mockGet).toHaveBeenCalledTimes(1);
  });

  test('with flexibleDates=2, makes 5 API calls (±2 days)', async () => {
    // Returns 1 unique offer per call with unique id based on call count
    let callCount = 0;
    mockGet.mockImplementation(() => {
      callCount++;
      return Promise.resolve({ data: [makeOffer({ id: String(callCount), price: String(callCount * 100) })] });
    });

    const result = await searchFlexibleDates({ ...baseFilters, flexibleDates: 2 });
    expect(result.success).toBe(true);
    expect(mockGet).toHaveBeenCalledTimes(5); // -2, -1, 0, +1, +2
    expect(result.offers.length).toBe(5);
  });

  test('deduplicates offers with same id across date variants', async () => {
    // All calls return an offer with the same id
    mockGet.mockResolvedValue({ data: [makeOffer({ id: 'dupe-id', price: '300' })] });
    const result = await searchFlexibleDates({ ...baseFilters, flexibleDates: 1 });
    expect(result.offers.length).toBe(1); // deduplicated
  });
});
