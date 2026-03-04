/**
 * Session Manager - tracks per-user conversation state
 * Stores search context, current filters, and pagination state
 */
const NodeCache = require('node-cache');
const logger = require('./logger');

// Sessions expire after 30 minutes of inactivity
const SESSION_TTL = 30 * 60;

const cache = new NodeCache({ stdTTL: SESSION_TTL, checkperiod: 60 });

const DEFAULT_FILTERS = {
  origin: null,
  destination: null,
  departureDate: null,
  returnDate: null,         // null = one-way trip
  adults: 1,
  children: 0,
  infants: 0,
  cabinClass: 'ECONOMY',    // ECONOMY | PREMIUM_ECONOMY | BUSINESS | FIRST
  maxPrice: null,           // USD
  minPrice: null,           // USD
  currency: 'USD',
  maxStops: null,           // null=any | 0=nonstop | 1=max 1 stop
  airlines: [],             // [] = all airlines; e.g. ['AA','UA']
  excludeAirlines: [],      // Airlines to exclude
  flexibleDates: 0,         // +/- days for flexible search (0=none)
  sortBy: 'price',          // price | duration | departure | arrival
  sortOrder: 'asc',         // asc | desc
  maxResults: 5,            // Results per page
};

const STEPS = {
  IDLE: 'IDLE',
  AWAITING_ORIGIN: 'AWAITING_ORIGIN',
  AWAITING_DESTINATION: 'AWAITING_DESTINATION',
  AWAITING_DEPARTURE_DATE: 'AWAITING_DEPARTURE_DATE',
  AWAITING_RETURN_DATE: 'AWAITING_RETURN_DATE',
  AWAITING_PASSENGERS: 'AWAITING_PASSENGERS',
  AWAITING_CABIN_CLASS: 'AWAITING_CABIN_CLASS',
  AWAITING_FILTERS: 'AWAITING_FILTERS',
  SHOWING_RESULTS: 'SHOWING_RESULTS',
  AWAITING_FILTER_VALUE: 'AWAITING_FILTER_VALUE',
};

function getSession(userId) {
  let session = cache.get(userId);
  if (!session) {
    session = {
      userId,
      step: STEPS.IDLE,
      filters: { ...DEFAULT_FILTERS },
      lastResults: [],
      lastResultsPage: 0,
      activeFilterKey: null, // Which filter is currently being set via wizard
      createdAt: new Date().toISOString(),
    };
    cache.set(userId, session);
    logger.debug('New session created', { userId });
  }
  return session;
}

function updateSession(userId, updates) {
  const session = getSession(userId);
  const updated = { ...session, ...updates };
  cache.set(userId, updated);
  return updated;
}

function resetFilters(userId) {
  const session = getSession(userId);
  session.filters = { ...DEFAULT_FILTERS };
  session.step = STEPS.IDLE;
  session.lastResults = [];
  session.lastResultsPage = 0;
  session.activeFilterKey = null;
  cache.set(userId, session);
  return session;
}

function deleteSession(userId) {
  cache.del(userId);
}

module.exports = { getSession, updateSession, resetFilters, deleteSession, STEPS };
