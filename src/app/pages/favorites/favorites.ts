import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzSpinModule } from 'ng-zorro-antd/spin';
import { NzMessageService } from 'ng-zorro-antd/message';

import { ApiService } from '../../core/services/api.service';
import { CartService } from '../../core/services/cart.service';
import { FavoritesService } from '../../core/services/favorites.service';
import { ProductCard } from '../../shared/components/product-card/product-card';
import { Product } from '../../core/models';

/**
 * Row 08 of the QA sheet ("no designated Favourite List to view the marked
 * favourite products"). FavoritesService (see its own header comment) only
 * ever stored ids in localStorage — there was no page that read them back.
 *
 * No batch-by-ids endpoint exists on the backend, so favourited products
 * are fetched individually in parallel via the same getProductById() the
 * detail page already uses. Favourites lists are expected to stay small
 * (a handful of products), so N parallel GETs is fine here — same
 * trade-off already accepted elsewhere in this app (e.g. the detail
 * page's forkJoin for related/vendor/reviews).
 */
@Component({
  selector: 'app-favorites',
  imports: [RouterLink, NzButtonModule, NzIconModule, NzEmptyModule, NzSpinModule, ProductCard],
  templateUrl: './favorites.html',
  styleUrl: './favorites.less',
})
export class Favorites {
  private api     = inject(ApiService);
  private cart    = inject(CartService);
  private message = inject(NzMessageService);
  favorites = inject(FavoritesService);

  private fetched = signal<Product[]>([]);
  loading = signal(true);

  // Filtered live against the current favourites set (not just the
  // snapshot fetched on load), so un-favouriting a card on this page
  // removes it immediately — no refetch needed.
  visibleProducts = computed(() =>
    this.fetched().filter(p => this.favorites.isFavorite(p.id))
  );

  constructor() {
    this.load();
  }

  private load() {
    const ids = [...this.favorites.ids()];
    if (!ids.length) {
      this.fetched.set([]);
      this.loading.set(false);
      return;
    }

    this.loading.set(true);
    forkJoin(ids.map(id => this.api.getProductById(id))).subscribe(results => {
      this.fetched.set(results.filter((p): p is Product => p !== null));
      this.loading.set(false);
    });
  }

  onAddToCart(product: Product) {
    const { wasAlreadyInCart } = this.cart.add(product);
    this.message.success(
      wasAlreadyInCart ? `${product.name} is already in your cart — quantity updated` : `${product.name} added to cart`
    );
  }
}
