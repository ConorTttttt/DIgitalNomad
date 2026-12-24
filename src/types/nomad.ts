export type Continent = 'Asia' | 'South America' | 'Exploratory';

export type CurrencyCode =
  | 'GBP'
  | 'USD'
  | 'EUR'
  | 'THB'
  | 'VND'
  | 'MYR'
  | 'IDR'
  | 'JPY'
  | 'KRW'
  | 'TWD'
  | 'LKR'
  | 'NPR'
  | 'COP'
  | 'PEN'
  | 'ARS'
  | 'BRL'
  | 'CLP'
  | 'UYU'
  | 'SGD'
  | 'PHP'
  | 'KHR'
  | 'LAK';

export type AccommodationType =
  | 'furnished_apartment'
  | 'coliving'
  | 'hotel'
  | 'private_hostel'
  | 'hostel_dorm';

export type ClimatePreference = 'tropical' | 'warm_temperate' | 'mild_mountain' | 'four_seasons' | 'any';

export type LifestyleInterest =
  | 'beaches'
  | 'surfing'
  | 'hiking'
  | 'fitness'
  | 'nightlife'
  | 'culture'
  | 'nature'
  | 'food'
  | 'socialising'
  | 'city_living';

export type DayOfWeek = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';

export type RatingLevel = 'excellent' | 'good' | 'moderate' | 'limited' | 'poor' | 'unknown';
export type SafetyLevel = 'high' | 'moderate' | 'caution' | 'high_risk' | 'unknown';
export type ClimateStatus = 'recommended' | 'good' | 'less_favourable' | 'unknown';

export type RemoteWorkPermission =
  | 'explicitly_permitted'
  | 'dedicated_visa_required'
  | 'restricted'
  | 'unclear'
  | 'not_researched';

export type ConfidenceLevel = 'high' | 'medium' | 'low' | 'demonstration' | 'awaiting_research';

export interface SourceReference {
  id: string;
  label: string;
  url?: string;
  verifiedDate?: string;
  confidence: ConfidenceLevel;
  notes?: string;
}

export interface UserPreferences {
  name: string;
  passportNationality?: string;
  countryOfResidence: string;
  employerTimeZone: string; // IANA e.g. 'Europe/London'
  workStartTime: string; // '09:00'
  workEndTime: string; // '17:00'
  workingDays: DayOfWeek[];
  monthlyBudget: number;
  preferredCurrency: CurrencyCode;
  typicalStayDays: number;
  preferredAccommodations: AccommodationType[];
  minInternetMbps: number;
  requiresCoworking: boolean;
  requiresCallBooths: boolean;
  climatePreference: ClimatePreference;
  preferredLifestyle: 'balanced' | 'budget_focused' | 'comfort_focused' | 'social_hub';
  safetyPreference: 'strict' | 'standard' | 'adventurous';
  interests: LifestyleInterest[];
  maxLocalFinishTime: string; // e.g. '23:30'
  onboardingCompleted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MonthlyClimateEntry {
  month: number; // 1..12
  status: ClimateStatus;
  avgHighC?: number;
  avgLowC?: number;
  rainfallMm?: number;
  humidityPct?: number;
  daylightHours?: number;
  aqiNote?: string;
  hazards: string[]; // e.g., ['Burning season', 'Monsoon']
  crowds?: 'low' | 'moderate' | 'high' | 'unknown';
  priceSeason?: 'low' | 'shoulder' | 'peak' | 'unknown';
  reason: string;
}

export interface DestinationCostEstimate {
  currency: CurrencyCode; // GBP base for demonstration comparison
  accommodationBudget: number;
  accommodationComfortable: number;
  accommodationHigher: number;
  foodMonthly: number;
  groceriesMonthly: number;
  coworkingMonthly: number;
  gymMonthly: number;
  localTransportMonthly: number;
  mobileDataMonthly: number;
  utilitiesMonthly: number;
  laundryMonthly: number;
  entertainmentMonthly: number;
  insuranceMonthly: number;
  isDemonstration: boolean;
  verifiedDate?: string;
}

export interface ImmigrationInfo {
  passportScope: string; // e.g. 'UK passport holders (demonstration summary)'
  visaFreeDays?: number;
  countingRule: 'per_entry' | 'rolling_180' | 'calendar_year' | 'unknown';
  touristVisaNotes: string;
  visaFeeEstimate?: string;
  extensionRules: string;
  permissionToEnter: string;
  remoteWorkingPermission: RemoteWorkPermission;
  localEmploymentAllowed: 'no' | 'with_work_permit' | 'unknown';
  taxResidencyNote: string;
  employerApprovalNote: string;
  digitalNomadVisaAvailable: boolean | 'unknown';
  digitalNomadVisaName?: string;
  incomeRequirement?: string;
  savingsRequirement?: string;
  insuranceRequirement?: string;
  officialSourceUrl?: string;
  officialSourceLabel?: string;
  lastVerifiedDate?: string;
  confidence: ConfidenceLevel;
}

export interface NeighbourhoodInfo {
  id: string;
  name: string;
  vibe: string;
  remoteWorkSuitability: RatingLevel;
  walkability: RatingLevel;
  typicalMonthlyRentGBP?: string;
  highlights: string[];
}

export interface Destination {
  id: string;
  city: string;
  country: string;
  continent: Continent;
  isExploratory?: boolean;
  timeZone: string; // IANA
  lat: number;
  lng: number;
  imageUrl?: string;
  accentGradient: string;
  summary: string;
  population?: string;
  localCurrency: CurrencyCode;
  languages: string[];
  internetReliability: RatingLevel;
  typicalDownloadMbps?: number;
  electricityReliability: RatingLevel;
  mobileNetworkQuality: RatingLevel;
  coworkingAvailability: RatingLevel;
  backupWorkspaceNotes: string;
  touristSafety: SafetyLevel;
  safetyWarnings: string[];
  safetyNotes: string;
  healthcareNotes: string;
  publicTransport: RatingLevel;
  nomadCommunity: RatingLevel;
  hasBeaches: boolean;
  hasMountains: boolean;
  lifestyleTags: LifestyleInterest[];
  costEstimate?: DestinationCostEstimate; // undefined = awaiting research / unknown
  monthlyClimate: MonthlyClimateEntry[]; // 12 entries (may be 'unknown')
  immigration: ImmigrationInfo;
  neighbourhoods: NeighbourhoodInfo[];
  accommodationSummary: string;
  lifestyleSummary: string;
  sources: SourceReference[];
  dataStatus: 'demonstration' | 'awaiting_research';
  personalNotes?: string;
  createdAt: string;
  updatedAt: string;
}

export type PlaceCategory =
  | 'apartment'
  | 'hotel'
  | 'hostel'
  | 'coliving'
  | 'coworking'
  | 'gym'
  | 'swimming_pool'
  | 'yoga_studio'
  | 'cafe'
  | 'restaurant'
  | 'supermarket'
  | 'pharmacy'
  | 'hospital'
  | 'laundry'
  | 'scooter_rental'
  | 'bicycle_rental'
  | 'transport_station'
  | 'beach'
  | 'hiking_trail'
  | 'tourist_attraction'
  | 'bar'
  | 'social_venue'
  | 'activity'
  | 'custom';

/** How often a place will be visited during a stay. */
export type VisitFrequency = 'daily' | 'weekly' | 'once' | 'ignore';

export type PlaceStatus =
  | 'interested'
  | 'shortlisted'
  | 'contacted'
  | 'booked'
  | 'visited'
  | 'favourite'
  | 'rejected';

export type PlacePriority = 'high' | 'medium' | 'low';

export type PricingFrequency = 'night' | 'day' | 'week' | 'month' | 'one_off' | 'unknown';

export type BookingProviderName =
  | 'Booking.com'
  | 'Hostelworld'
  | 'Airbnb'
  | 'Agoda'
  | 'Trip.com'
  | 'Google Maps'
  | 'Google My Maps'
  | 'Tripadvisor'
  | 'Reddit'
  | 'Instagram'
  | 'TikTok'
  | 'YouTube'
  | 'Direct Website'
  | 'Other';

export interface PlaceProviderLink {
  id: string;
  provider: BookingProviderName;
  url: string;
  externalId?: string;
  quotedPrice?: number;
  currency?: CurrencyCode;
  frequency?: PricingFrequency;
  checkIn?: string;
  checkOut?: string;
  notes?: string;
}

export interface PlaceDatePrice {
  id: string;
  label: string;
  startDate: string;
  endDate: string;
  amount: number;
  currency: CurrencyCode;
  frequency: PricingFrequency;
  provider?: BookingProviderName;
}

export interface CoworkingDetails {
  dailyPassPrice?: number;
  weeklyPassPrice?: number;
  monthlyMembershipPrice?: number;
  downloadMbps?: number;
  uploadMbps?: number;
  latencyMs?: number;
  internetReliability?: RatingLevel;
  access24Hour?: boolean | 'unknown';
  membershipHours?: string; // e.g. '08:00-22:00' or '24/7'
  openHour?: number; // 0..24
  closeHour?: number; // 0..24 (24 = midnight)
  privateCallBooths?: boolean | 'unknown';
  meetingRooms?: boolean | 'unknown';
  ergonomicChairs?: boolean | 'unknown';
  airConditioning?: boolean | 'unknown';
  externalMonitors?: boolean | 'unknown';
  backupElectricity?: boolean | 'unknown';
  backupInternet?: boolean | 'unknown';
  accessRequirements?: string;
}

export interface GymDetails {
  dayPassPrice?: number;
  weeklyPrice?: number;
  monthlyPrice?: number;
  openingHoursText?: string;
  access24Hour?: boolean | 'unknown';
  freeWeights?: boolean | 'unknown';
  weightMachines?: boolean | 'unknown';
  cardioEquipment?: boolean | 'unknown';
  swimmingPool?: boolean | 'unknown';
  sauna?: boolean | 'unknown';
  classes?: boolean | 'unknown';
  showers?: boolean | 'unknown';
  airConditioning?: boolean | 'unknown';
  contractRequirements?: string;
}

export interface AccommodationDetails {
  accommodationType: AccommodationType;
  nightlyPrice?: number;
  weeklyPrice?: number;
  monthlyPrice?: number;
  dormPrice?: number;
  privateRoomPrice?: number;
  cleaningFee?: number;
  taxesFee?: number;
  deposit?: number;
  checkInDate?: string;
  checkOutDate?: string;
  internetMbps?: number;
  dedicatedWorkspace?: boolean | 'unknown';
  kitchen?: boolean | 'unknown';
  privateBathroom?: boolean | 'unknown';
  washingMachine?: boolean | 'unknown';
  airConditioning?: boolean | 'unknown';
  swimmingPool?: boolean | 'unknown';
  gymIncluded?: boolean | 'unknown';
  coworkingIncluded?: boolean | 'unknown';
  backupElectricity?: boolean | 'unknown';
  socialSuitability?: RatingLevel;
  cancellationTerms?: string;
  bookingStatus?: 'not_booked' | 'enquired' | 'reserved' | 'confirmed' | 'cancelled';
}

export type PlaceCoordinatesOrigin =
  | 'user_manual'
  | 'osm_pin'
  | 'url_extract'
  | 'takeout_import'
  | 'mymaps_import'
  | 'demo_seed'
  | 'google_places_api';

export interface GooglePlaceReference {
  placeId: string;
  googleMapsUri?: string;
  linkedAt: string;
  verifiedVia:
    | 'places_api_new'
    | 'google_maps_url'
    | 'takeout_import'
    | 'mymaps_import'
    | 'manual';
}

export interface SavedPlace {
  id: string;
  name: string;
  category: PlaceCategory;
  customCategoryLabel?: string;
  country: string;
  city: string;
  destinationId?: string;
  neighbourhood?: string;
  address?: string;
  lat?: number;
  lng?: number;
  coordinatesOrigin?: PlaceCoordinatesOrigin;
  googlePlaceId?: string;
  googleReference?: GooglePlaceReference;
  website?: string;
  providerLinks: PlaceProviderLink[];
  photoUrls: string[];
  notes: string;
  price?: number;
  priceCurrency: CurrencyCode;
  pricingFrequency: PricingFrequency;
  datePrices: PlaceDatePrice[];
  openingHours?: string;
  tags: string[];
  personalRating?: number; // 1..5
  visitFrequency?: VisitFrequency; // unset = the category's default
  source: string;
  lastVerifiedDate?: string;
  priority: PlacePriority;
  status: PlaceStatus;
  collectionIds: string[];
  tripIds: string[];
  isDemonstration?: boolean;
  coworkingDetails?: CoworkingDetails;
  gymDetails?: GymDetails;
  accommodationDetails?: AccommodationDetails;
  createdAt: string;
  updatedAt: string;
}

export interface PlaceCollection {
  id: string;
  name: string;
  description?: string;
  destinationId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LifestylePlanItem {
  id: string;
  label: string;
  category:
    | 'accommodation'
    | 'coworking'
    | 'gym'
    | 'food'
    | 'groceries'
    | 'transport'
    | 'mobile_data'
    | 'utilities'
    | 'laundry'
    | 'entertainment'
    | 'insurance'
    | 'other';
  monthlyAmount: number;
  currency: CurrencyCode;
  savedPlaceId?: string;
  includedInAccommodation?: boolean;
  notes?: string;
}

export interface LifestylePlan {
  id: string;
  name: string;
  destinationId: string;
  city: string;
  country: string;
  description?: string;
  isPreferred?: boolean;
  items: LifestylePlanItem[];
  backupAccommodationPlaceId?: string;
  backupCoworkingPlaceId?: string;
  isDemonstration?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ReadinessChecklistItem {
  id: string;
  key:
    | 'destination_researched'
    | 'weather_checked'
    | 'working_hours_checked'
    | 'visa_confirmed'
    | 'employer_approval'
    | 'accommodation_shortlisted'
    | 'accommodation_booked'
    | 'coworking_arranged'
    | 'gym_shortlisted'
    | 'insurance_arranged'
    | 'transport_booked'
    | 'mobile_data_arranged'
    | 'backup_internet_arranged';
  label: string;
  completed: boolean;
  notes?: string;
}

export interface ExpenseItem {
  id: string;
  stayId: string;
  category: string;
  description: string;
  amount: number;
  currency: CurrencyCode;
  date: string;
}

export interface DestinationStay {
  id: string;
  destinationId: string;
  country: string;
  city: string;
  arrivalDate: string; // YYYY-MM-DD
  departureDate: string; // YYYY-MM-DD
  lifestylePlanId?: string;
  accommodationPlaceId?: string;
  coworkingPlaceId?: string;
  gymPlaceId?: string;
  visaStatus: 'not_checked' | 'visa_free_confirmed' | 'application_in_progress' | 'approved' | 'issue_flagged';
  transportBooked: boolean;
  transportNotes?: string;
  estimatedMonthlyBudgetGBP?: number;
  notes: string;
  checklist: ReadinessChecklistItem[];
}

export interface Trip {
  id: string;
  name: string;
  description?: string;
  stays: DestinationStay[];
  expenses: ExpenseItem[];
  isDemonstration?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface VisaStayLog {
  id: string;
  country: string;
  destinationId?: string;
  entryDate: string;
  exitDate: string;
  countingRule: 'per_entry' | 'rolling_180' | 'calendar_year';
  maxAllowedDays: number;
  notes?: string;
}

export type ExchangeRateSource = 'demo' | 'live' | 'manual';

export interface ExchangeRatesConfig {
  mode: 'demonstration' | 'live' | 'manual';
  lastUpdated: string;
  exchangeRateSource?: ExchangeRateSource;
  exchangeRatesUpdatedAt?: string | null;
  // Value of 1 GBP in target currency
  ratesFromGBP: Record<CurrencyCode, number>;
}

/** A link or idea to look into. Text fields are '' rather than missing, so clearing one syncs. */
export interface ResearchItem {
  id: string;
  title: string;
  url: string;
  notes: string;
  country: string; // '' = not sorted yet
  destinationId: string; // '' = applies to the whole country
  addedAt: string;
}

/** Somewhere already visited. Stays on this device and in backups; never sent to Cloud Sync. */
export interface VisitedPlace {
  id: string;
  country: string;
  city: string; // '' = the country as a whole
  year?: number;
}

/** Someone met while travelling. Stays on this device and in backups; never sent to Cloud Sync. */
export interface Contact {
  id: string;
  name: string;
  emoji: string;
  nationality: string; // country name, '' = unknown
  metCountry: string;
  metCity: string;
  livesInCountry: string;
  livesInCity: string;
  notes: string;
}

export type TravelDocumentType = 'passport' | 'visa' | 'insurance' | 'residence_permit' | 'other';

/** An expiry reminder. Deliberately holds no document numbers or scans. */
export interface TravelDocument {
  id: string;
  type: TravelDocumentType;
  label: string;
  expiryDate: string; // YYYY-MM-DD
}

export interface PackingItem {
  id: string;
  label: string;
  quantity: number;
  packed: boolean;
}

/** A trip's list uses the trip's ID; a reusable list has its own. */
export interface PackingList {
  id: string;
  name: string;
  items: PackingItem[];
}

/** Records kept on this device and in backups only. */
export interface DeviceOnlyRecords {
  visitedPlaces: VisitedPlace[];
  contacts: Contact[];
  travelDocuments: TravelDocument[];
  packingLists: PackingList[];
  packingTemplates: PackingList[];
}

export interface NomadAppState extends DeviceOnlyRecords {
  version: number;
  theme: 'light' | 'dark';
  preferences: UserPreferences;
  savedDestinationIds: string[];
  destinationNotes: Record<string, string>;
  customDestinations: Destination[];
  savedPlaces: SavedPlace[];
  collections: PlaceCollection[];
  lifestylePlans: LifestylePlan[];
  trips: Trip[];
  visaLogs: VisaStayLog[];
  researchItems: ResearchItem[];
  exchangeRates: ExchangeRatesConfig;
}
