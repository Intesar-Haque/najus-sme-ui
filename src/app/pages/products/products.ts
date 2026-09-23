import { Component, inject, signal, computed, OnInit, DestroyRef, effect } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { toObservable, toSignal, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { debounceTime, switchMap } from 'rxjs/operators';

import { NzButtonModule }     from 'ng-zorro-antd/button';
import { NzIconModule }       from 'ng-zorro-antd/icon';
import { NzInputModule }      from 'ng-zorro-antd/input';
import { NzSelectModule }     from 'ng-zorro-antd/select';
import { NzSliderModule }     from 'ng-zorro-antd/slider';
import { NzSwitchModule }     from 'ng-zorro-antd/switch';
import { NzTagModule }        from 'ng-zorro-antd/tag';
import { NzPaginationModule } from 'ng-zorro-antd/pagination';
import { NzDrawerModule }     from 'ng-zorro-antd/drawer';
import { NzEmptyModule }      from 'ng-zorro-antd/empty';
import { NzBreadCrumbModule } from 'ng-zorro-antd/breadcrumb';
import { NzDividerModule }    from 'ng-zorro-antd/divider';
import { NzBadgeModule }      from 'ng-zorro-antd/badge';
import { NzToolTipModule }    from 'ng-zorro-antd/tooltip';
import { NzSpinModule }       from 'ng-zorro-antd/spin';
import { NzMessageService }  from 'ng-zorro-antd/message';

import { ApiService }  from '../../core/services/api.service';
import { CartService }  from '../../core/services/cart.service';
import { FavoritesService } from '../../core/services/favorites.service';
import { ProductCard }  from '../../shared/components/product-card/product-card';
import { Category, Product } from '../../core/models';

export type SortOption = 'default' | 'price-asc' | 'price-desc' | 'rating' | 'popular' | 'most-viewed' | 'newest';
export type ViewMode   = 'grid' | 'list';

interface FilterChip {
  label: string;
  type: 'search' | 'category' | 'price' | 'rating' | 'stock';
  value?: string;
}

@Component({
  selector: 'app-products',
  imports: [
    RouterLink, FormsModule, DecimalPipe,
    NzButtonModule, NzIconModule, NzInputModule, NzSelectModule,
    NzSliderModule, NzSwitchModule, NzTagModule, NzPaginationModule,
    NzDrawerModule, NzEmptyModule, NzBreadCrumbModule, NzDividerModule,
    NzBadgeModule, NzToolTipModule, NzSpinModule,
    ProductCard, NgTemplateOutlet,
  ],
  templateUrl: './products.html',
  styleUrl:    './products.less',
})
export class Products implements OnInit {
  private api        = inject(ApiService);
  private cart       = inject(CartService);
  private message    = inject(NzMessageService);
  private route      = inject(ActivatedRoute);
  private favorites  = inject(FavoritesService);
  private destroyRef = inject(DestroyRef);

  // ── Static ────────────────────────────────────────────────────────────
  readonly PAGE_SIZE = 12;

  readonly sortOptions = [
    { value: 'default',    label: 'Relevance'         },
    { value: 'newest',     label: 'Newest First'      },
    { value: 'price-asc',  label: 'Price: Low → High' },
    { value: 'price-desc', label: 'Price: High → Low' },
    { value: 'rating',     label: 'Highest Rated'     },
    { value: 'popular',    label: 'Most Reviewed'     },
    // Fix for QA bug #16 — see SQA-FIX.md Fix #25.
    { value: 'most-viewed', label: 'Most Viewed'      },
  ];

  readonly ratingOptions = [
    { value: 0,   label: 'Any'  },
    { value: 4.5, label: '4.5+' },
    { value: 4,   label: '4+'   },
    { value: 3,   label: '3+'   },
  ];

  // ── Categories (from API — L1 with nested children) ─────────────────
  readonly categories = toSignal(this.api.getCategories(), { initialValue: [] as Category[] });

  // Which L1 is active (directly selected, or a descendant is selected)
  readonly activeL1 = computed(() => {
    const [id] = this.selectedCategories();
    if (!id) return null;
    for (const l1 of this.categories()) {
      if (l1.id === id) return id;
      for (const l2 of l1.children ?? []) {
        if (l2.id === id || l2.children?.some(l3 => l3.id === id)) return l1.id;
      }
    }
    return null;
  });

  // L2 children of the active L1 (for sub-strip)
  readonly l2Visible = computed(() =>
    this.categories().find(c => c.id === this.activeL1())?.children ?? [] as Category[]
  );

  // Which L2 is active
  readonly activeL2 = computed(() => {
    const [id] = this.selectedCategories();
    if (!id) return null;
    for (const l1 of this.categories()) {
      for (const l2 of l1.children ?? []) {
        if (l2.id === id) return id;
        if (l2.children?.some(l3 => l3.id === id)) return l2.id;
      }
    }
    return null;
  });

  // L3 children of the active L2 (for sub-sub-strip)
  readonly l3Visible = computed(() => {
    const l2id = this.activeL2();
    if (!l2id) return [] as Category[];
    for (const l1 of this.categories()) {
      const l2 = l1.children?.find(c => c.id === l2id);
      if (l2) return l2.children ?? [];
    }
    return [] as Category[];
  });

  // Sidebar expand state
  sidebarExpanded = signal<Set<string>>(new Set());

  isSidebarExpanded(id: string): boolean {
    return this.sidebarExpanded().has(id) || this.activeL1() === id || this.activeL2() === id;
  }

  toggleSidebarExpand(id: string, event: Event) {
    event.stopPropagation();
    this.sidebarExpanded.update(s => {
      const next = new Set(s);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  // ── Filter state ──────────────────────────────────────────────────────
  searchQuery        = signal('');
  selectedCategories = signal<string[]>([]);
  priceRange         = signal<[number, number]>([0, 0]);
  minRating          = signal(0);
  inStockOnly        = signal(false);
  sortBy             = signal<SortOption>('default');
  viewMode           = signal<ViewMode>('grid');
  currentPage        = signal(1);
  filterDrawerOpen   = signal(false);

  // Slider needs a plain array for two-way ngModel binding
  priceSlider: [number, number] = [0, 0];

  // ── Combined filter params (drives API query) ─────────────────────────
  private filterParams = computed(() => ({
    q:          this.searchQuery(),
    categories: this.selectedCategories(),
    min_price:  this.priceRange()[0] > 0   ? this.priceRange()[0] : undefined,
    max_price:  this.priceRange()[1] > 0   ? this.priceRange()[1] : undefined,
    min_rating: this.minRating() > 0       ? this.minRating()     : undefined,
    in_stock:   this.inStockOnly()         || undefined,
    sort:       this.sortBy() !== 'default' ? this.sortBy()        : undefined,
    page:       this.currentPage(),
    per_page:   this.PAGE_SIZE,
  }));

  // ── API result (debounced search, immediate on other filters) ────────
  private result$ = toObservable(this.filterParams).pipe(
    debounceTime(300),
    switchMap(params => this.api.getProducts(params)),
  );

  private result = toSignal(this.result$, {
    initialValue: {
      data: [] as Product[],
      meta: { total: 0, current_page: 1, last_page: 1, per_page: this.PAGE_SIZE, max_price: 0 },
    },
  });

  // ── Derived ───────────────────────────────────────────────────────────
  readonly paginatedProducts = computed(() => this.result().data);
  readonly totalCount        = computed(() => this.result().meta.total);
  readonly apiMaxPrice       = computed<number>(() => this.result().meta.max_price || 10000);

  // ── Active filter chips ───────────────────────────────────────────────
  activeFilterCount = computed(() =>
    (this.searchQuery() ? 1 : 0) +
    this.selectedCategories().length +
    (this.minRating() > 0 ? 1 : 0) +
    (this.inStockOnly() ? 1 : 0) +
    (this.priceRange()[0] > 0 || (this.priceRange()[1] > 0 && this.priceRange()[1] < this.apiMaxPrice()) ? 1 : 0)
  );

  activeChips = computed<FilterChip[]>(() => {
    const chips: FilterChip[] = [];
    if (this.searchQuery()) chips.push({ label: `"${this.searchQuery()}"`, type: 'search' });
    this.selectedCategories().forEach(id => {
      const cat = this.categories().find(c => c.id === id);
      if (cat) chips.push({ label: cat.name, type: 'category', value: id });
    });
    if (this.minRating() > 0) chips.push({ label: `${this.minRating()}+ stars`, type: 'rating' });
    if (this.inStockOnly()) chips.push({ label: 'In Stock Only', type: 'stock' });
    const [min, max] = this.priceRange();
    if (min > 0 || (max > 0 && max < this.apiMaxPrice()))
      chips.push({ label: `৳${min.toLocaleString()} – ৳${max.toLocaleString()}`, type: 'price' });
    return chips;
  });

  activeCategoryLabel = computed(() => {
    const cats = this.selectedCategories();
    if (!cats.length) return 'All Products';
    if (cats.length === 1) return this.categories().find(c => c.id === cats[0])?.name ?? 'Products';
    return `${cats.length} Categories`;
  });

  // ── Lifecycle ─────────────────────────────────────────────────────────
  ngOnInit() {
    // Bug: this used to read route.snapshot.queryParamMap once, here in
    // ngOnInit — but Angular reuses this component when navigating from
    // /products to /products with only query params changing (e.g. the
    // navbar's search box, used while already on this page), so ngOnInit
    // never re-ran and a new search silently did nothing. Subscribing to
    // route.queryParamMap instead reacts to every change. Same fix as QA
    // bug #22 on the detail page — see SQA-FIX.md Fix #4.
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const category = params.get('category');
      this.searchQuery.set(params.get('q') ?? '');
      this.selectedCategories.set(category ? [category] : []);
      this.currentPage.set(1);
    });
  }

  // ── Handlers ──────────────────────────────────────────────────────────
  onSearchChange() { this.currentPage.set(1); }

  clearCategories() {
    this.selectedCategories.set([]);
    this.currentPage.set(1);
  }

  onL1StripClick(id: string) {
    const [cur] = this.selectedCategories();
    this.selectedCategories.set(this.selectedCategories().length === 1 && cur === id ? [] : [id]);
    this.currentPage.set(1);
  }

  onL2StripClick(id: string) {
    const [cur] = this.selectedCategories();
    if (this.selectedCategories().length === 1 && cur === id) {
      const l1id = this.activeL1();
      this.selectedCategories.set(l1id ? [l1id] : []);
    } else {
      this.selectedCategories.set([id]);
    }
    this.currentPage.set(1);
  }

  onL3StripClick(id: string) {
    const [cur] = this.selectedCategories();
    if (this.selectedCategories().length === 1 && cur === id) {
      const l2id = this.activeL2();
      this.selectedCategories.set(l2id ? [l2id] : []);
    } else {
      this.selectedCategories.set([id]);
    }
    this.currentPage.set(1);
  }

  isCategorySelected(id: string): boolean {
    return this.selectedCategories().includes(id);
  }

  // Bug: List view had no way to favourite a product at all — the heart
  // toggle only ever existed on app-product-card (grid view). List view
  // renders its own markup instead of that component, so it needs its own
  // wiring to the same shared FavoritesService.
  isFavorite(productId: string): boolean {
    return this.favorites.isFavorite(productId);
  }

  toggleFavorite(product: Product, event: Event) {
    event.preventDefault();
    event.stopPropagation();
    this.favorites.toggle(product.id);
  }

  onPriceSliderChange(range: number | number[]) {
    const r = Array.isArray(range) ? range : [0, range];
    this.priceRange.set([r[0], r[1]]);
    this.priceSlider = [r[0], r[1]];
    this.currentPage.set(1);
  }

  onRatingSelect(rating: number) {
    this.minRating.set(this.minRating() === rating ? 0 : rating);
    this.currentPage.set(1);
  }

  onStockToggle(val: boolean) {
    this.inStockOnly.set(val);
    this.currentPage.set(1);
  }

  onSortChange() { this.currentPage.set(1); }

  onPageChange(page: number) {
    this.currentPage.set(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  removeChip(chip: FilterChip) {
    switch (chip.type) {
      case 'search':   this.searchQuery.set(''); break;
      case 'category': this.selectedCategories.update(c => c.filter(v => v !== chip.value)); break;
      case 'rating':   this.minRating.set(0); break;
      case 'stock':    this.inStockOnly.set(false); break;
      case 'price':    this.priceRange.set([0, 0]); this.priceSlider = [0, 0]; break;
    }
    this.currentPage.set(1);
  }

  clearAllFilters() {
    this.searchQuery.set('');
    this.selectedCategories.set([]);
    this.priceRange.set([0, 0]);
    this.priceSlider = [0, 0];
    this.minRating.set(0);
    this.inStockOnly.set(false);
    this.sortBy.set('default');
    this.currentPage.set(1);
  }

  onAddToCart(product: Product) {
    // Fix for QA bug #62 — see SQA-FIX.md Fix #22.
    const { wasAlreadyInCart } = this.cart.add(product);
    this.message.success(
      wasAlreadyInCart ? `${product.name} is already in your cart — quantity updated` : `${product.name} added to cart`
    );
    // Fix for QA bug #61 — see SQA-FIX.md Fix #25. Dropped the
    // redirect-to-cart-on-first-add; the toast is enough.
  }

  getPriceFormatter(value: number): string {
    return `৳${value.toLocaleString()}`;
  }
}
