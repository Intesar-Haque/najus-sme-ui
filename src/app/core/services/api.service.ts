import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, catchError, map, of, startWith, throwError } from 'rxjs';

import { environment } from '../../../environments/environment';
import { Category, Member, Product, ProductReview, Vendor, BlogPost, SmeEvent, SiteStats } from '../models';

interface ApiList<T> { data: T[] }

export interface ProductsMeta {
  total: number;
  current_page: number;
  last_page: number;
  per_page: number;
  max_price: number;
}

export interface ProductsResponse {
  data: Product[];
  meta: ProductsMeta;
}

export interface ProductsParams {
  q?: string;
  categories?: string[];
  min_price?: number;
  max_price?: number;
  min_rating?: number;
  in_stock?: boolean;
  sort?: string;
  page?: number;
  per_page?: number;
}

export interface EventsResponse {
  data: SmeEvent[];
}

export interface EventsParams {
  q?: string;
  types?: string[];
  free?: boolean;
  open?: boolean;
  sort?: string;
  page?: number;
  per_page?: number;
}

export interface VendorsMeta {
  total: number;
  current_page: number;
  last_page: number;
  per_page: number;
  all_categories: string[];
  all_districts: string[];
}

export interface VendorsResponse {
  data: Vendor[];
  meta: VendorsMeta;
}

export interface VendorsParams {
  q?: string;
  categories?: string[];
  districts?: string[];
  verified?: boolean;
  sort?: string;
  page?: number;
  per_page?: number;
}

export interface BlogMeta {
  total: number;
  current_page: number;
  last_page: number;
  per_page: number;
  all_categories: string[];
  all_tags: string[];
}

export interface BlogResponse {
  data: BlogPost[];
  featured: BlogPost | null;
  meta: BlogMeta;
}

export interface BlogParams {
  q?: string;
  category?: string;
  tags?: string[];
  sort?: string;
  page?: number;
  per_page?: number;
}

// ─── Dashboard ────────────────────────────────────────────────────────────────
export interface DashboardOverview {
  member: Member;
  vendor: Vendor | null;
  product_count: number;
  total_orders: number;
  monthly_revenue: number;
}

export interface DashboardAnalytics {
  monthly_revenue: { month: string; revenue: number }[];
  top_products:    { name: string; reviews: number; rating: number; pct: number }[];
  summary: {
    orders_this_month:      number;
    orders_last_month:      number;
    avg_order_value:        number;
    avg_order_value_last:   number;
    pending_orders:         number;
    cancellation_rate:      number;
    cancellation_rate_last: number;
  };
}

export interface DashApiOrder {
  id:            number;
  product_name:  string;
  customer_name: string;
  amount:        number;
  order_date:    string;
  status:        'pending' | 'processing' | 'delivered' | 'cancelled';
}

export type OrderStatus = 'pending' | 'processing' | 'delivered' | 'cancelled';

export interface OrderItem {
  productName: string;
  quantity:    number;
  unitPrice:   number;
  subtotal:    number;
}

export interface Order {
  id:            string;
  source:        string | null;
  status:        OrderStatus;
  totalAmount:   number;
  customerName:  string | null;
  customerEmail: string | null;
  notes:         string | null;
  membership:    { id: string; name: string; email: string } | null;
  items:         OrderItem[];
  createdAt:     string;
}

export interface OrdersMeta {
  currentPage: number;
  lastPage:    number;
  total:       number;
  perPage:     number;
}

export interface OrdersResponse {
  data: Order[];
  meta: OrdersMeta;
}

export interface OrdersParams {
  membership_id?: number;
  source?:        string;
  status?:        OrderStatus;
  per_page?:      number;
  page?:          number;
}

/** Map frontend sort keys to API sort keys */
const PRODUCT_SORT_MAP: Record<string, string> = {
  'price-asc':  'price_asc',
  'price-desc': 'price_desc',
  'rating':     'rating',
  'popular':    'popular',
  'most-viewed': 'most_viewed', // Fix #16, see SQA-FIX.md Fix #25.
  'newest':     'newest',
};

const EMPTY_STATS: SiteStats = {
  members: 0, products: 0, categories: 0, events: 0, districts: 0, yearsActive: 0,
};

// Same fallback set as StatsController::popularSearches()'s own cold-start
// fallback — used here only if the request itself fails (offline, API
// down), so the tag row never just disappears.
const FALLBACK_POPULAR_SEARCHES = [
  'Jamdani Saree', 'Organic Tea', 'Nakshi Kantha', 'Mustard Oil', 'Handicrafts',
];

const EMPTY_EVENTS: EventsResponse = { data: [] };

/**
 * Events that are managed outside the NAJUS backend and registered through an
 * external form. Merged into the event endpoints below; remove an entry once
 * the backend serves it.
 */
const EXTERNAL_EVENTS: SmeEvent[] = [
  // Youth Fair 2026 — disabled for now (registration form link needs correcting).
  // Uncomment to show it again; also re-enable it in scripts/generate-share-pages.mjs.
  // {
  //   id: 'youth-fair-2026',
  //   title: 'Youth Fair 2026',
  //   description: [
  //     'Youth Fair 2026 is organised by the Department of Youth Development (DYD), Bangladesh, under the Youth Fair Organising Sub-committee 2026, to mark National Youth Day on 1 November.',
  //     'The fair brings together young entrepreneurs and self-employed people from across Bangladesh to display and sell their products, promote self-employment among youth, and raise awareness of DYD’s activities.',
  //   ].join('\n\n'),
  //   image: 'assets/images/events/youth-fair-2026.jpg',
  //   imageIsBanner: true,
  //   imageFocus: 'left center',
  //   date: '2026-11-01', endDate: '2026-11-07',
  //   venue: 'Old Commerce Fair Ground (beside Bangladesh-China Friendship Conference Centre)',
  //   location: 'Sher-e-Bangla Nagar, Dhaka',
  //   type: 'trade-fair',
  //   organizer: 'Department of Youth Development (DYD), Youth Fair Organising Sub-committee 2026',
  //   isFree: true, price: null,
  //   featured: true, registrationOpen: true,
  //   maxTickets: null, ticketsSold: 0, ticketsRemaining: null,
  //   timings: '9:00 AM to 10:00 PM',
  //   highlights: [
  //     'Stall allocation (food and non-food)',
  //     'Display and sale of products by self-employed people and young entrepreneurs',
  //     'Promotion of Department of Youth Development (DYD) activities',
  //     'Motivation toward self-employment',
  //   ],
  //   registrationUrl: 'https://forms.gle/8iGxxQbubLwLvuc57',
  // },
];

const EMPTY_VENDORS: VendorsResponse = {
  data: [],
  meta: { total: 0, current_page: 1, last_page: 1, per_page: 20, all_categories: [], all_districts: [] },
};

const EMPTY_BLOG: BlogResponse = {
  data: [],
  featured: null,
  meta: { total: 0, current_page: 1, last_page: 1, per_page: 50, all_categories: [], all_tags: [] },
};

@Injectable({ providedIn: 'root' })
export class ApiService {
  private http = inject(HttpClient);
  private base = environment.api;

  // ─── Stats ───────────────────────────────────────────────────────────────
  getStats(): Observable<SiteStats> {
    return this.http.get<SiteStats>(`${this.base}/stats`).pipe(
      catchError(() => of(EMPTY_STATS)),
    );
  }

  getPopularSearches(): Observable<string[]> {
    return this.http.get<{ data: string[] }>(`${this.base}/stats/popular-searches`).pipe(
      map(r => r.data),
      catchError(() => of(FALLBACK_POPULAR_SEARCHES)),
    );
  }

  // ─── Categories ──────────────────────────────────────────────────────────
  getCategories(): Observable<Category[]> {
    return this.http.get<ApiList<Category>>(`${this.base}/categories`).pipe(
      map(r => r.data),
      catchError(() => of([])),
    );
  }

  // ─── Products ────────────────────────────────────────────────────────────
  getProducts(p: ProductsParams = {}): Observable<ProductsResponse> {
    let params = new HttpParams();
    if (p.q)              params = params.set('q',          p.q);
    if (p.categories?.length) {
      p.categories.forEach(c => { params = params.append('categories[]', c); });
    }
    if (p.min_price)      params = params.set('min_price',  p.min_price);
    if (p.max_price)      params = params.set('max_price',  p.max_price);
    if (p.min_rating)     params = params.set('min_rating', p.min_rating);
    if (p.in_stock)       params = params.set('in_stock',   '1');
    if (p.sort && p.sort !== 'default') params = params.set('sort', PRODUCT_SORT_MAP[p.sort] ?? p.sort);
    if (p.page)           params = params.set('page',       p.page);
    if (p.per_page)       params = params.set('per_page',   p.per_page);

    const empty: ProductsResponse = {
      data: [],
      meta: { total: 0, current_page: 1, last_page: 1, per_page: 12, max_price: 0 },
    };
    return this.http.get<ProductsResponse>(`${this.base}/products`, { params }).pipe(
      catchError(() => of(empty)),
    );
  }

  getFeaturedProducts(limit = 8): Observable<Product[]> {
    const params = new HttpParams()
      .set('featured', '1')
      .set('per_page', limit);
    return this.http.get<ApiList<Product>>(`${this.base}/products`, { params }).pipe(
      map(r => r.data),
      catchError(() => of([])),
    );
  }

  getProductById(id: string): Observable<Product | null> {
    return this.http.get<{ data: Product }>(`${this.base}/products/${id}`).pipe(
      map(r => r.data),
      catchError(() => of(null)),
    );
  }

  getRelatedProducts(id: string): Observable<Product[]> {
    return this.http.get<ApiList<Product>>(`${this.base}/products/${id}/related`).pipe(
      map(r => r.data),
      catchError(() => of([])),
    );
  }

  // Fix for QA bug #66 ("Not being able to rate any product") — see
  // SQA-FIX.md Fix #3.
  getProductReviews(productId: string): Observable<ProductReview[]> {
    return this.http.get<ApiList<ProductReview>>(`${this.base}/products/${productId}/reviews`).pipe(
      map(r => r.data),
      catchError(() => of([])),
    );
  }

  submitProductReview(productId: string, body: { name: string; email: string; rating: number; comment?: string }):
    Observable<{ data: ProductReview; product: { rating: number; reviewCount: number } }> {
    return this.http.post<{ data: ProductReview; product: { rating: number; reviewCount: number } }>(
      `${this.base}/products/${productId}/reviews`, body,
    );
  }

  // ─── Membership purchase (public) ────────────────────────────────────────
  // No catchError: the page must know whether payments are open and why a
  // purchase failed to start.
  getMembershipPlans(): Observable<{ paymentsEnabled: boolean; plans: { type: string; name: string; price: number }[] }> {
    return this.http.get<{ paymentsEnabled: boolean; plans: { type: string; name: string; price: number }[] }>(
      `${this.base}/memberships/plans`,
    );
  }

  purchaseMembership(body: {
    membership_type: string; full_name: string; email: string; phone: string;
    address?: string; city?: string; country?: string; agree_terms: boolean;
  }): Observable<{ paymentUrl: string }> {
    return this.http.post<{ paymentUrl: string }>(`${this.base}/memberships`, body);
  }

  // ─── Contact ─────────────────────────────────────────────────────────────
  // Fix for LAUNCH-GAPS.md #2 — contact.ts previously faked this entirely
  // client-side (a setTimeout + a success toast); this now hits the real
  // endpoint, which persists the message and notifies the team.
  submitContact(body: { name: string; email: string; subject: string; message: string }): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.base}/contact`, body);
  }

  // ─── Vendors ─────────────────────────────────────────────────────────────
  getVendors(p: VendorsParams = {}): Observable<VendorsResponse> {
    let params = new HttpParams();
    if (p.q) params = params.set('q', p.q);
    if (p.categories?.length) {
      p.categories.forEach(c => { params = params.append('categories[]', c); });
    }
    if (p.districts?.length) {
      p.districts.forEach(d => { params = params.append('districts[]', d); });
    }
    if (p.verified) params = params.set('verified', '1');
    if (p.sort && p.sort !== 'default') params = params.set('sort', p.sort);
    if (p.page)     params = params.set('page',     p.page);
    if (p.per_page) params = params.set('per_page', p.per_page);

    return this.http.get<VendorsResponse>(`${this.base}/vendors`, { params }).pipe(
      catchError(() => of(EMPTY_VENDORS)),
    );
  }

  getFeaturedVendors(limit = 4): Observable<Vendor[]> {
    const params = new HttpParams()
      .set('featured', '1')
      .set('per_page', limit);
    return this.http.get<ApiList<Vendor>>(`${this.base}/vendors`, { params }).pipe(
      map(r => r.data),
      catchError(() => of([])),
    );
  }

  getVendorById(id: string): Observable<Vendor | null> {
    return this.http.get<{ data: Vendor }>(`${this.base}/vendors/${id}`).pipe(
      map(r => r.data),
      catchError(() => of(null)),
    );
  }

  getVendorProducts(id: string): Observable<Product[]> {
    return this.http.get<ApiList<Product>>(`${this.base}/vendors/${id}/products`).pipe(
      map(r => r.data),
      catchError(() => of([])),
    );
  }

  // ─── Events ──────────────────────────────────────────────────────────────
  getEvents(p: EventsParams = {}): Observable<EventsResponse> {
    let params = new HttpParams();
    if (p.q) params = params.set('q', p.q);
    if (p.types?.length) p.types.forEach(t => { params = params.append('type[]', t); });
    if (p.free) params = params.set('free', '1');
    if (p.open) params = params.set('open', '1');
    if (p.sort && p.sort !== 'date-asc') {
      params = params.set('sort', p.sort === 'date-desc' ? 'date_desc' : p.sort);
    }
    if (p.page)     params = params.set('page',     p.page);
    if (p.per_page) params = params.set('per_page', p.per_page);

    const q = p.q?.trim().toLowerCase();
    const external = EXTERNAL_EVENTS.filter(e =>
      (!q || `${e.title} ${e.description} ${e.location} ${e.venue}`.toLowerCase().includes(q)) &&
      (!p.types?.length || p.types.includes(e.type)) &&
      (!p.free || e.isFree) &&
      (!p.open || e.registrationOpen),
    );
    const desc = p.sort === 'date-desc';

    const merge = (api: SmeEvent[]): EventsResponse => {
      const data = [...external, ...api];
      if (p.sort === 'date-asc' || desc) {
        data.sort((a, b) => desc ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date));
      }
      return { data };
    };

    // Emit the locally-held events straight away; the backend list follows
    // when it responds so a slow API doesn't block the page.
    return this.http.get<EventsResponse>(`${this.base}/events`, { params }).pipe(
      catchError(() => of(EMPTY_EVENTS)),
      map(r => ({ ...r, ...merge(r.data) })),
      startWith(merge([])),
    );
  }

  getFeaturedEvents(limit = 3): Observable<SmeEvent[]> {
    const params = new HttpParams().set('per_page', limit);
    return this.http.get<EventsResponse>(`${this.base}/events`, { params }).pipe(
      map(r => [...EXTERNAL_EVENTS, ...r.data].slice(0, limit)),
      catchError(() => of(EXTERNAL_EVENTS.slice(0, limit))),
    );
  }

  getEventById(id: string): Observable<SmeEvent | null> {
    const external = EXTERNAL_EVENTS.find(e => e.id === id);
    if (external) return of(external);
    return this.http.get<{ data: SmeEvent }>(`${this.base}/events/${id}`).pipe(
      map(r => r.data),
      catchError(() => of(null)),
    );
  }

  getRelatedEvents(id: string): Observable<SmeEvent[]> {
    if (EXTERNAL_EVENTS.some(e => e.id === id)) return of([]);
    return this.http.get<{ data: SmeEvent[] }>(`${this.base}/events/${id}/related`).pipe(
      map(r => r.data),
      catchError(() => of([])),
    );
  }

  registerForEvent(id: string, body: { full_name: string; email: string; attendees: number }): Observable<{
    message: string;
    registration_id: string;
    requires_payment: boolean;
    // present only when requires_payment is true — the SSLCommerz checkout
    // page to redirect the browser to (bugs #26/#43, see SQA-FIX.md Fix #2)
    payment_url?: string;
  }> {
    return this.http.post<{
      message: string;
      registration_id: string;
      requires_payment: boolean;
      payment_url?: string;
    }>(`${this.base}/events/${id}/register`, body);
  }

  /** Poll "did my payment go through" after returning from the gateway. */
  getPaymentStatus(tranId: string): Observable<{
    transactionStatus: 'Pending' | 'Complete' | 'Failed' | 'Canceled';
    amount: number;
    registration: {
      id: string; status: 'pending' | 'confirmed' | 'cancelled';
      eventId: string; eventTitle: string | null; amountPaid: number;
    } | null;
  }> {
    return this.http.get<any>(`${this.base}/payment/status/${tranId}`);
  }

  // ─── Blog ─────────────────────────────────────────────────────────────────
  getBlogPosts(p: BlogParams = {}): Observable<BlogResponse> {
    let params = new HttpParams();
    if (p.q)       params = params.set('q',        p.q);
    if (p.category) params = params.set('category', p.category);
    if (p.tags?.length) p.tags.forEach(t => { params = params.append('tags[]', t); });
    if (p.sort && p.sort !== 'newest') {
      params = params.set('sort', p.sort === 'read-time' ? 'read_time' : p.sort);
    }
    if (p.page)     params = params.set('page',     p.page);
    if (p.per_page) params = params.set('per_page', p.per_page);

    return this.http.get<BlogResponse>(`${this.base}/blog`, { params }).pipe(
      catchError(() => of(EMPTY_BLOG)),
    );
  }

  getFeaturedBlogPosts(limit = 3): Observable<BlogPost[]> {
    const params = new HttpParams()
      .set('featured', '1')
      .set('per_page', limit);
    return this.http.get<ApiList<BlogPost>>(`${this.base}/blog`, { params }).pipe(
      map(r => r.data),
      catchError(() => of([])),
    );
  }

  getBlogPostById(id: string): Observable<BlogPost | null> {
    return this.http.get<{ data: BlogPost }>(`${this.base}/blog/${id}`).pipe(
      map(r => r.data),
      catchError(() => of(null)),
    );
  }

  // ─── Dashboard (authenticated) ────────────────────────────────────────────
  getDashboardOverview(): Observable<DashboardOverview | null> {
    return this.http.get<DashboardOverview>(`${this.base}/dashboard/overview`).pipe(
      catchError(() => of(null)),
    );
  }

  getDashboardProducts(status?: string): Observable<Product[]> {
    let params = new HttpParams();
    if (status) params = params.set('status', status);
    return this.http.get<ApiList<Product>>(`${this.base}/dashboard/products`, { params }).pipe(
      map(r => r.data),
      catchError(() => of([])),
    );
  }

  getDashboardOrders(): Observable<DashApiOrder[]> {
    return this.http.get<{ data: DashApiOrder[] }>(`${this.base}/dashboard/orders`).pipe(
      map(r => r.data),
      catchError(() => of([])),
    );
  }

  getDashboardAnalytics(): Observable<DashboardAnalytics> {
    const empty: DashboardAnalytics = {
      monthly_revenue: [],
      top_products: [],
      summary: {
        orders_this_month: 0, orders_last_month: 0,
        avg_order_value: 0,   avg_order_value_last: 0,
        pending_orders: 0,
        cancellation_rate: 0, cancellation_rate_last: 0,
      },
    };
    return this.http.get<DashboardAnalytics>(`${this.base}/dashboard/analytics`).pipe(
      catchError(() => of(empty)),
    );
  }

  getDashboardEvents(): Observable<SmeEvent[]> {
    return this.http.get<ApiList<SmeEvent>>(`${this.base}/dashboard/events`).pipe(
      map(r => r.data),
      catchError(() => of([])),
    );
  }

  getDashboardProductById(id: string): Observable<Product | null> {
    return this.http.get<{ data: Product }>(`${this.base}/dashboard/products/${id}`).pipe(
      map(r => r.data),
      catchError(() => of(null)),
    );
  }

  createDashboardProduct(body: object): Observable<{ data: Product }> {
    return this.http.post<{ data: Product }>(`${this.base}/dashboard/products`, body);
  }

  updateDashboardProduct(id: string, body: FormData | object): Observable<{ data: Product }> {
    if (body instanceof FormData) {
      body.append('_method', 'PUT');
      return this.http.post<{ data: Product }>(`${this.base}/dashboard/products/${id}`, body);
    }
    return this.http.put<{ data: Product }>(`${this.base}/dashboard/products/${id}`, body);
  }

  deleteDashboardProduct(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/dashboard/products/${id}`);
  }

  submitDashboardProductForReview(id: string): Observable<{ data: Product }> {
    return this.http.post<{ data: Product }>(`${this.base}/dashboard/products/${id}/submit`, {});
  }

  restoreDashboardProduct(id: string): Observable<{ data: Product }> {
    return this.http.post<{ data: Product }>(`${this.base}/dashboard/products/${id}/restore`, {});
  }

  updateDashboardSettings(body: object): Observable<{ member: Member }> {
    return this.http.put<{ member: Member }>(`${this.base}/dashboard/settings`, body);
  }

  updateDashboardVendor(body: FormData): Observable<{ data: Vendor }> {
    return this.http.post<{ data: Vendor }>(`${this.base}/dashboard/vendor`, body);
  }

  // ─── Vendor Registration (public) ─────────────────────────────────────────
  // ─── Orders ───────────────────────────────────────────────────────────────
  // This used to hit the public GET /orders (OrderController::index()),
  // which has no auth and no vendor filter — every vendor's dashboard was
  // showing every other vendor's orders, including customer name/email.
  // /dashboard/placed-orders is auth:sanctum-protected and already scopes to
  // the logged-in member's own vendor (DashboardController::placedOrders()),
  // so this now returns only orders that actually belong to this vendor. The
  // response shape is the same (same field names, same paginator keys).
  getOrders(p: OrdersParams = {}): Observable<OrdersResponse> {
    let params = new HttpParams();
    if (p.status)        params = params.set('status',        p.status);
    if (p.per_page)      params = params.set('per_page',      p.per_page);
    if (p.page)          params = params.set('page',          p.page);

    const empty: OrdersResponse = {
      data: [],
      meta: { currentPage: 1, lastPage: 1, total: 0, perPage: 20 },
    };
    return this.http.get<OrdersResponse>(`${this.base}/dashboard/placed-orders`, { params }).pipe(
      catchError(() => of(empty)),
    );
  }

  cancelOrder(id: string): Observable<{ data: Order }> {
    return this.http.post<{ data: Order }>(`${this.base}/dashboard/placed-orders/${id}/cancel`, {});
  }

  placeOrder(body: {
    customer_name: string;
    customer_email: string;
    customer_phone?: string;
    delivery_address: string;
    postal_code: string;
    delivery_zone: 'inside' | 'outside';
    notes?: string;
    // product_id/quantity only — price and vendor are resolved server-side
    // (see CheckoutController::store, fix #64 in SQA-FIX.md). variant_id is
    // accepted for when a variant selector exists (bug #60, not yet built).
    items: { product_id: string | number; variant_id?: string | number; quantity: number }[];
  }): Observable<{ message: string; id: string; total: number; status: string;
                   orders: { id: string; vendorId: string; total: number; status: string }[] }> {
    return this.http.post<{ message: string; id: string; total: number; status: string;
                             orders: { id: string; vendorId: string; total: number; status: string }[] }>(
      `${this.base}/orders`, body,
    ).pipe(
      catchError(err => {
        const msg = err.error?.message ?? 'Order submission failed. Please try again.';
        return throwError(() => new Error(msg));
      }),
    );
  }

  // ─── Vendor Registration (public) ─────────────────────────────────────────
  submitRegistration(data: FormData): Observable<{ message: string; id: string }> {
    return this.http.post<{ message: string; id: string }>(
      `${this.base}/register`, data,
    ).pipe(
      catchError(err => {
        const msg = err.error?.message ?? 'Registration submission failed. Please try again.';
        return throwError(() => new Error(msg));
      }),
    );
  }
}
