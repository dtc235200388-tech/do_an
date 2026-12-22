export interface User {
  id: number;
  fullName: string;
  email: string;
  phone: string;
  address?: string | null;
  role: 'CUSTOMER' | 'ADMIN';
  isActive: boolean;
  createdAt: string;
}

export interface Destination {
  id: number;
  name: string;
  slug: string;
  region: string;
  description?: string | null;
  imageUrl?: string | null;
  isActive: boolean;
  tourCount: number;
}

export interface TourListItem {
  id: number;
  code: string;
  title: string;
  slug: string;
  destinationId: number;
  destinationName: string;
  region: string;
  durationDays: number;
  durationNights: number;
  basePrice: number;
  departureLocation: string;
  transport: string;
  primaryImageUrl?: string | null;
  itineraryPdfUrl?: string | null;
  averageRating: number;
  reviewCount: number;
  isFeatured: boolean;
  status: string;
  nextDepartureDate?: string | null;
  nextReturnDate?: string | null;
  minDeparturePrice?: number | null;
  totalAvailableSeats: number;
  totalMaxSeats: number;
  departureCount: number;
}

export interface TourImage {
  id: number;
  imageUrl: string;
  caption?: string | null;
  isPrimary: boolean;
  sortOrder: number;
}

export interface TourItinerary {
  id: number;
  dayNumber: number;
  title: string;
  description: string;
}

export interface Departure {
  id: number;
  tourId: number;
  departureDate: string;
  returnDate: string;
  price: number;
  maxSeats: number;
  availableSeats: number;
  status: string;
}

export interface Review {
  id: number;
  tourId: number;
  userId: number;
  userName: string;
  rating: number;
  comment?: string | null;
  createdAt: string;
}

export interface TourDetail {
  id: number;
  code: string;
  title: string;
  slug: string;
  destinationId: number;
  destinationName: string;
  region: string;
  durationDays: number;
  durationNights: number;
  basePrice: number;
  departureLocation: string;
  transport: string;
  summary?: string | null;
  highlights?: string | null;
  includedServices?: string | null;
  excludedServices?: string | null;
  policy?: string | null;
  itineraryPdfUrl?: string | null;
  averageRating: number;
  reviewCount: number;
  isFeatured: boolean;
  status: string;
  images: TourImage[];
  itineraries: TourItinerary[];
  departures: Departure[];
  reviews: Review[];
}

export interface Promotion {
  id: number;
  code: string;
  name: string;
  description?: string | null;
  discountType: 'PERCENT' | 'FIXED';
  discountValue: number;
  maxDiscountAmount?: number | null;
  minOrderAmount: number;
  startDate: string;
  endDate: string;
  usageLimit: number;
  usedCount: number;
  isActive: boolean;
}

export interface PaymentSummary {
  id: number;
  paymentMethod: string;
  amount: number;
  vnpTxnRef: string;
  vnpTransactionNo?: string | null;
  vnpBankCode?: string | null;
  vnpResponseCode?: string | null;
  paymentStatus: 'PENDING' | 'PAID' | 'FAILED';
  paidAt?: string | null;
}

export interface Booking {
  id: number;
  bookingCode: string;
  userId: number;
  userName: string;
  departureId: number;
  tourId: number;
  tourTitle: string;
  tourSlug: string;
  destinationName: string;
  tourImageUrl?: string | null;
  itineraryPdfUrl?: string | null;
  departureDate: string;
  returnDate: string;
  numGuests: number;
  unitPrice: number;
  totalAmount: number;
  discountAmount: number;
  finalAmount: number;
  contactName: string;
  contactPhone: string;
  contactEmail: string;
  note?: string | null;
  bookingStatus: 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'COMPLETED';
  refundStatus: 'NONE' | 'PENDING_REFUND' | 'REFUNDED';
  cancelReason?: string | null;
  cancelledAt?: string | null;
  expiresAt?: string | null;
  createdAt: string;
  latestPayment?: PaymentSummary | null;
  isPaid: boolean;
  canReview: boolean;
}

export interface DashboardReport {
  totalRevenue: number;
  totalBookings: number;
  confirmedBookings: number;
  pendingBookings: number;
  cancelledBookings: number;
  pendingRefunds: number;
  totalCustomers: number;
  activeTours: number;
  monthlyStats: { month: string; bookingsCount: number; revenue: number }[];
  topTours: {
    tourId: number;
    tourTitle: string;
    destinationName: string;
    bookingsCount: number;
    totalGuests: number;
    revenue: number;
  }[];
  confirmedUnpaidBookings: number;
  pendingRefundAmount: number;
}

export interface ChatbotTourCard {
  tourId: number;
  title: string;
  slug: string;
  destinationName: string;
  durationDays: number;
  durationNights: number;
  imageUrl?: string | null;
  nextDepartureId?: number | null;
  nextDepartureDate?: string | null;
  price: number;
  availableSeats: number;
  averageRating: number;
}

export interface ChatResponse {
  sessionId: string;
  reply: string;
  detectedIntent: string;
  extractedEntities: {
    destination?: string | null;
    minBudget?: number | null;
    maxBudget?: number | null;
    month?: number | null;
    durationDays?: number | null;
    guests?: number | null;
  };
  recommendedTours: ChatbotTourCard[];
  quickReplies: string[];
}

export interface ChatHistoryMessage {
  id: number;
  sender: 'USER' | 'BOT';
  message: string;
  detectedIntent?: string | null;
  createdAt: string;
}
