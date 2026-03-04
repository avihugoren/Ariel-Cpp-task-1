/**
 * Flight Search Module - Amadeus API integration with complex filter support
 */
const Amadeus = require('amadeus');
const moment = require('moment');
const logger = require('./logger');

let amadeusClient = null;

function getAmadeusClient() {
  if (!amadeusClient) {
    if (!process.env.AMADEUS_CLIENT_ID || !process.env.AMADEUS_CLIENT_SECRET) {
      throw new Error('AMADEUS_CLIENT_ID and AMADEUS_CLIENT_SECRET environment variables are required');
    }
    amadeusClient = new Amadeus({
      clientId: process.env.AMADEUS_CLIENT_ID,
      clientSecret: process.env.AMADEUS_CLIENT_SECRET,
      hostname: process.env.AMADEUS_ENV === 'production' ? 'production' : 'test',
    });
  }
  return amadeusClient;
}

/**
 * Search for airports/cities by keyword (for user-friendly input)
 */
async function searchAirport(keyword) {
  try {
    const amadeus = getAmadeusClient();
    const response = await amadeus.referenceData.locations.get({
      keyword: keyword,
      subType: 'AIRPORT,CITY',
    });
    return response.data.slice(0, 5).map(loc => ({
      iataCode: loc.iataCode,
      name: loc.name,
      city: loc.address?.cityName || '',
      country: loc.address?.countryCode || '',
      type: loc.subType,
    }));
  } catch (error) {
    logger.error('Airport search failed', { keyword, error: error.message });
    return [];
  }
}

/**
 * Build Amadeus search parameters from filters
 */
function buildSearchParams(filters) {
  const params = {
    originLocationCode: filters.origin,
    destinationLocationCode: filters.destination,
    departureDate: filters.departureDate,
    adults: filters.adults || 1,
    currencyCode: filters.currency || 'USD',
    max: 20, // Fetch more, filter client-side
  };

  if (filters.returnDate) {
    params.returnDate = filters.returnDate;
  }

  if (filters.children > 0) params.children = filters.children;
  if (filters.infants > 0) params.infants = filters.infants;

  if (filters.cabinClass) {
    params.travelClass = filters.cabinClass;
  }

  if (filters.maxPrice) {
    params.maxPrice = filters.maxPrice;
  }

  if (filters.maxStops !== null && filters.maxStops !== undefined) {
    params.nonStop = filters.maxStops === 0;
  }

  if (filters.airlines && filters.airlines.length > 0) {
    params.includedAirlineCodes = filters.airlines.join(',');
  }

  if (filters.excludeAirlines && filters.excludeAirlines.length > 0) {
    params.excludedAirlineCodes = filters.excludeAirlines.join(',');
  }

  return params;
}

/**
 * Apply client-side filters that Amadeus doesn't support natively
 */
function applyClientFilters(offers, filters) {
  let results = [...offers];

  // Price range filter
  if (filters.minPrice) {
    results = results.filter(o => parseFloat(o.price.total) >= filters.minPrice);
  }
  if (filters.maxPrice) {
    results = results.filter(o => parseFloat(o.price.total) <= filters.maxPrice);
  }

  // Max stops (if not using nonStop param)
  if (filters.maxStops !== null && filters.maxStops !== undefined && filters.maxStops > 0) {
    results = results.filter(o => {
      const maxStopsInOffer = Math.max(...o.itineraries.map(it =>
        Math.max(...it.segments.map((_, i, arr) => arr.length - 1))
      ));
      return maxStopsInOffer <= filters.maxStops;
    });
  }

  // Exclude airlines
  if (filters.excludeAirlines && filters.excludeAirlines.length > 0) {
    results = results.filter(o =>
      !o.itineraries.some(it =>
        it.segments.some(s => filters.excludeAirlines.includes(s.carrierCode))
      )
    );
  }

  return results;
}

/**
 * Sort flight offers
 */
function sortOffers(offers, sortBy, sortOrder = 'asc') {
  const sorted = [...offers];
  const dir = sortOrder === 'desc' ? -1 : 1;

  sorted.sort((a, b) => {
    switch (sortBy) {
      case 'price':
        return dir * (parseFloat(a.price.total) - parseFloat(b.price.total));

      case 'duration': {
        const durationA = a.itineraries.reduce((sum, it) => sum + parseDuration(it.duration), 0);
        const durationB = b.itineraries.reduce((sum, it) => sum + parseDuration(it.duration), 0);
        return dir * (durationA - durationB);
      }

      case 'departure': {
        const depA = new Date(a.itineraries[0].segments[0].departure.at);
        const depB = new Date(b.itineraries[0].segments[0].departure.at);
        return dir * (depA - depB);
      }

      case 'arrival': {
        const segA = a.itineraries[0].segments;
        const segB = b.itineraries[0].segments;
        const arrA = new Date(segA[segA.length - 1].arrival.at);
        const arrB = new Date(segB[segB.length - 1].arrival.at);
        return dir * (arrA - arrB);
      }

      default:
        return dir * (parseFloat(a.price.total) - parseFloat(b.price.total));
    }
  });

  return sorted;
}

/**
 * Parse ISO 8601 duration to minutes (PT2H30M -> 150)
 */
function parseDuration(iso) {
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?/);
  if (!match) return 0;
  return (parseInt(match[1] || 0) * 60) + parseInt(match[2] || 0);
}

/**
 * Format duration in minutes to human-readable "2h 30m"
 */
function formatDuration(iso) {
  const minutes = parseDuration(iso);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

/**
 * Format a flight offer into a readable summary
 */
function formatFlight(offer, index) {
  const price = `${offer.price.currency || 'USD'} ${parseFloat(offer.price.total).toLocaleString()}`;
  const itinerary = offer.itineraries[0];
  const segments = itinerary.segments;

  const firstSeg = segments[0];
  const lastSeg = segments[segments.length - 1];

  const depTime = moment(firstSeg.departure.at).format('HH:mm');
  const arrTime = moment(lastSeg.arrival.at).format('HH:mm');
  const depDate = moment(firstSeg.departure.at).format('DD MMM');

  const airline = firstSeg.carrierCode;
  const flightNum = `${firstSeg.carrierCode}${firstSeg.number}`;
  const stops = segments.length - 1;
  const stopsLabel = stops === 0 ? 'Nonstop' : `${stops} stop${stops > 1 ? 's' : ''}`;
  const duration = formatDuration(itinerary.duration);

  let msg = `*${index}. ${firstSeg.departure.iataCode} ✈ ${lastSeg.arrival.iataCode}*\n`;
  msg += `   ${depDate} | ${depTime} → ${arrTime}\n`;
  msg += `   ✈ ${flightNum} | ${stopsLabel} | ${duration}\n`;
  msg += `   💺 ${offer.travelerPricings?.[0]?.fareDetailsBySegment?.[0]?.cabin || 'N/A'}\n`;
  msg += `   💰 *${price}* (total for all passengers)\n`;

  // Round trip return leg
  if (offer.itineraries.length > 1) {
    const retIt = offer.itineraries[1];
    const retSegs = retIt.segments;
    const retFirst = retSegs[0];
    const retLast = retSegs[retSegs.length - 1];
    const retDep = moment(retFirst.departure.at).format('HH:mm');
    const retArr = moment(retLast.arrival.at).format('HH:mm');
    const retDate = moment(retFirst.departure.at).format('DD MMM');
    const retDuration = formatDuration(retIt.duration);
    const retStops = retSegs.length - 1;
    msg += `   ↩ Return: ${retDate} ${retDep}→${retArr} | ${retStops === 0 ? 'Nonstop' : retStops + ' stop(s)'} | ${retDuration}\n`;
  }

  return msg;
}

/**
 * Main search function
 */
async function searchFlights(filters) {
  try {
    const amadeus = getAmadeusClient();
    const params = buildSearchParams(filters);

    logger.info('Searching flights', { params });
    const response = await amadeus.shopping.flightOffersSearch.get(params);
    let offers = response.data || [];

    // Apply additional client-side filters
    offers = applyClientFilters(offers, filters);

    // Sort
    offers = sortOffers(offers, filters.sortBy || 'price', filters.sortOrder || 'asc');

    logger.info('Flight search complete', { count: offers.length });
    return { success: true, offers, total: offers.length };

  } catch (error) {
    logger.error('Flight search error', {
      error: error.message,
      description: error.description,
      code: error.code,
    });

    // Parse Amadeus error codes
    let userMessage = 'Sorry, I could not find flights. Please check your search criteria.';
    if (error.description) {
      const desc = error.description[0];
      if (desc?.title === 'INVALID DATE') {
        userMessage = 'Invalid date. Please use format YYYY-MM-DD or DD/MM/YYYY.';
      } else if (desc?.title === 'INVALID LOCATION CODE') {
        userMessage = 'Invalid airport code. Please use a valid IATA code (e.g. TLV, JFK, LHR).';
      }
    }

    return { success: false, error: userMessage };
  }
}

/**
 * Search with flexible dates (±N days)
 */
async function searchFlexibleDates(filters) {
  const flexDays = filters.flexibleDates || 0;
  if (flexDays === 0) return searchFlights(filters);

  const results = [];
  const baseDate = moment(filters.departureDate);

  const promises = [];
  for (let offset = -flexDays; offset <= flexDays; offset++) {
    const dateVariant = baseDate.clone().add(offset, 'days').format('YYYY-MM-DD');
    const variantFilters = {
      ...filters,
      departureDate: dateVariant,
      flexibleDates: 0, // prevent recursion
    };
    promises.push(searchFlights(variantFilters));
  }

  const allResults = await Promise.allSettled(promises);
  for (const r of allResults) {
    if (r.status === 'fulfilled' && r.value.success) {
      results.push(...r.value.offers);
    }
  }

  // Deduplicate and sort
  const unique = [];
  const seen = new Set();
  for (const offer of results) {
    const key = `${offer.id}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(offer);
    }
  }

  const sorted = sortOffers(unique, filters.sortBy || 'price', filters.sortOrder || 'asc');
  return { success: true, offers: sorted, total: sorted.length };
}

module.exports = {
  searchFlights,
  searchFlexibleDates,
  searchAirport,
  formatFlight,
  formatDuration,
};
