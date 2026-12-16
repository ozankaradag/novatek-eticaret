/* ==========================================================================
   NOVATEK — Storefront State, Catalog, Product Detail, Auth, Favorites, Orders
   ========================================================================== */

(function (global) {
  'use strict';

  const API = global.NovatekAPI;
  const UI = global.NovatekUI;

  const CART_KEY = 'novatek_cart_v1';
  const FAV_KEY = 'novatek_favorites_v1';

  const state = {
    user: null,
    categories: [],
    products: [],
    productMap: {},
    filters: {
      category: '',
      q: '',
      min_price: '',
      max_price: '',
      in_stock: false,
      sort: 'featured',
    },
    cart: [],
    favorites: [],
    coupon: null,
    currentDetailId: null,
  };

  function loadLocalStorage() {
    try {
      const rawCart = localStorage.getItem(CART_KEY);
      if (rawCart) {
        const parsed = JSON.parse(rawCart);
        if (Array.isArray(parsed)) state.cart = parsed;
      }
    } catch (_err) {
      state.cart = [];
    }

    try {
      const rawFav = localStorage.getItem(FAV_KEY);
      if (rawFav) {
        const parsed = JSON.parse(rawFav);
        if (Array.isArray(parsed)) state.favorites = parsed.map(Number).filter(Boolean);
      }
    } catch (_err) {
      state.favorites = [];
    }
  }

  function saveCart() {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(state.cart));
    } catch (_err) {
      // Ignore storage quota errors
    }
    updateCartBadge();
    if (global.NovatekCheckout && typeof global.NovatekCheckout.renderCartDrawer === 'function') {
      global.NovatekCheckout.renderCartDrawer();
    }
  }

  function saveFavorites() {
    try {
      localStorage.setItem(FAV_KEY, JSON.stringify(state.favorites));
    } catch (_err) {
      // Ignore storage quota errors
    }
    updateFavoritesBadge();
  }

  function updateCartBadge() {
    const count = state.cart.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
    const el = document.getElementById('cart-count');
    if (el) el.textContent = String(count);
  }

  function updateFavoritesBadge() {
    const el = document.getElementById('favorites-count');
    if (el) el.textContent = String(state.favorites.length);
  }

  function getCartTotals() {
    const subtotal = state.cart.reduce(
      (sum, item) => sum + (Number(item.price) || 0) * (Number(item.quantity) || 0),
      0
    );
    const shipping = subtotal === 0 ? 0 : subtotal >= 2500 ? 0 : 79;
    let discount = 0;
    if (state.coupon && state.coupon.valid) {
      discount = Math.min(subtotal, Number(state.coupon.discount) || 0);
    }
    const total = Math.max(0, subtotal + shipping - discount);
    return { subtotal, shipping, discount, total };
  }

  async function revalidateCouponIfActive() {
    if (!state.coupon || !state.coupon.code) return;
    const { subtotal } = getCartTotals();
    if (subtotal <= 0) {
      state.coupon = null;
      return;
    }
    try {
      const res = await API.validateCoupon({ code: state.coupon.code, subtotal });
      if (res.valid) {
        state.coupon = res;
      } else {
        state.coupon = null;
      }
    } catch (_err) {
      state.coupon = null;
    }
  }

  async function addToCart(product, qty = 1) {
    if (!product) return;
    const stock = Number(product.stock) || 0;
    if (stock <= 0) {
      UI.showToast('Bu ürün şu anda stokta yok.', 'error');
      return;
    }

    const existing = state.cart.find((item) => Number(item.product_id) === Number(product.id));
    const desiredQty = (existing ? existing.quantity : 0) + qty;
    if (desiredQty > stock) {
      UI.showToast(`Stok sınırı aşıldı. En fazla ${stock} adet ekleyebilirsiniz.`, 'error');
      return;
    }

    if (existing) {
      existing.quantity = desiredQty;
      existing.price = Number(product.price);
      existing.stock = stock;
      existing.name = product.name;
      existing.image_url = UI.resolveAssetUrl(product.image_url);
    } else {
      state.cart.push({
        product_id: Number(product.id),
        name: product.name,
        brand: product.brand || '',
        price: Number(product.price),
        image_url: UI.resolveAssetUrl(product.image_url),
        stock,
        quantity: qty,
      });
    }

    await revalidateCouponIfActive();
    saveCart();
    UI.showToast(`${product.name} sepete eklendi.`, 'success');
  }

  async function updateCartQty(productId, delta) {
    const idx = state.cart.findIndex((item) => Number(item.product_id) === Number(productId));
    if (idx === -1) return;

    const item = state.cart[idx];
    const latest = state.productMap[productId];
    const maxStock = latest ? Number(latest.stock) : Number(item.stock || 99);
    const nextQty = item.quantity + delta;

    if (nextQty <= 0) {
      state.cart.splice(idx, 1);
    } else if (nextQty > maxStock) {
      UI.showToast(`Stokta en fazla ${maxStock} adet mevcut.`, 'error');
      return;
    } else {
      item.quantity = nextQty;
      item.stock = maxStock;
    }

    await revalidateCouponIfActive();
    saveCart();
  }

  async function removeFromCart(productId) {
    state.cart = state.cart.filter((item) => Number(item.product_id) !== Number(productId));
    await revalidateCouponIfActive();
    saveCart();
  }

  function clearCart() {
    state.cart = [];
    state.coupon = null;
    saveCart();
  }

  function toggleFavorite(productId) {
    const id = Number(productId);
    const exists = state.favorites.includes(id);
    if (exists) {
      state.favorites = state.favorites.filter((x) => x !== id);
      UI.showToast('Ürün favorilerden çıkarıldı.', 'info');
    } else {
      state.favorites.push(id);
      UI.showToast('Ürün favorilere eklendi.', 'success');
    }
    saveFavorites();
    renderProducts();
    if (!document.getElementById('favorites-modal').classList.contains('hidden')) {
      renderFavoritesModal();
    }
    if (state.currentDetailId === id && !document.getElementById('product-modal').classList.contains('hidden')) {
      const favBtn = document.getElementById('detail-fav-btn');
      if (favBtn) {
        const active = state.favorites.includes(id);
        favBtn.classList.toggle('is-active', active);
        favBtn.setAttribute('aria-pressed', String(active));
      }
    }
  }

  function renderAuthUI() {
    const btnAuth = document.getElementById('btn-auth');
    const userMenu = document.getElementById('user-menu');
    const btnOrders = document.getElementById('btn-orders');
    const btnAdmin = document.getElementById('btn-admin');
    const userNameEl = document.getElementById('user-display-name');
    const avatarEl = document.getElementById('user-avatar-initials');
    const roleBadge = document.getElementById('user-role-badge');

    if (state.user) {
      btnAuth.classList.add('hidden');
      userMenu.classList.remove('hidden');
      btnOrders.classList.remove('hidden');
      userNameEl.textContent = state.user.full_name || state.user.email;
      const initials = (state.user.full_name || state.user.email || 'N')
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((p) => p[0].toUpperCase())
        .join('');
      avatarEl.textContent = initials || 'N';

      const isAdmin = state.user.role === 'admin';
      btnAdmin.classList.toggle('hidden', !isAdmin);
      roleBadge.classList.toggle('hidden', !isAdmin);
    } else {
      btnAuth.classList.remove('hidden');
      userMenu.classList.add('hidden');
      btnOrders.classList.add('hidden');
      btnAdmin.classList.add('hidden');
      roleBadge.classList.add('hidden');
    }
  }

  async function refreshSession() {
    try {
      const data = await API.getMe();
      state.user = data.user || null;
    } catch (_err) {
      state.user = null;
    }
    renderAuthUI();
  }

  function renderCategories() {
    const pillsWrap = document.getElementById('category-pills');
    const headerNav = document.getElementById('header-category-nav');
    const footerLinks = document.getElementById('footer-category-links');

    const totalCount = state.categories.reduce((s, c) => s + (Number(c.product_count) || 0), 0);

    if (pillsWrap) {
      let html = `<button type="button" class="cat-pill ${
        state.filters.category === '' ? 'is-active' : ''
      }" data-category="" data-testid="cat-pill-all">Tümü <span class="cat-pill__count">${totalCount}</span></button>`;

      state.categories.forEach((cat) => {
        const active = state.filters.category === cat.slug ? 'is-active' : '';
        html += `<button type="button" class="cat-pill ${active}" data-category="${UI.escapeHtml(
          cat.slug
        )}" data-testid="cat-pill-${UI.escapeHtml(cat.slug)}">${UI.escapeHtml(
          cat.name
        )} <span class="cat-pill__count">${Number(cat.product_count) || 0}</span></button>`;
      });
      pillsWrap.innerHTML = html;
    }

    if (headerNav) {
      let navHtml = `<button type="button" class="nav-cat-link ${
        state.filters.category === '' ? 'is-active' : ''
      }" data-category="">Tüm Ürünler</button>`;
      state.categories.forEach((cat) => {
        const active = state.filters.category === cat.slug ? 'is-active' : '';
        navHtml += `<button type="button" class="nav-cat-link ${active}" data-category="${UI.escapeHtml(
          cat.slug
        )}">${UI.escapeHtml(cat.name)}</button>`;
      });
      headerNav.innerHTML = navHtml;
    }

    if (footerLinks) {
      footerLinks.innerHTML = state.categories
        .map(
          (cat) =>
            `<li><button type="button" data-footer-cat="${UI.escapeHtml(cat.slug)}">${UI.escapeHtml(
              cat.name
            )}</button></li>`
        )
        .join('');
    }
  }

  async function refreshCategories() {
    try {
      const data = await API.getCategories();
      state.categories = Array.isArray(data.categories) ? data.categories : [];
      renderCategories();
    } catch (err) {
      UI.showToast(err.message || 'Kategoriler yüklenemedi.', 'error');
    }
  }

  function renderSkeletons() {
    const grid = document.getElementById('product-grid');
    if (!grid) return;
    let html = '';
    for (let i = 0; i < 8; i += 1) {
      html += `
        <div class="skeleton-card" aria-hidden="true">
          <div class="skeleton-box" style="height:220px;"></div>
          <div class="skeleton-box" style="height:14px;width:45%;"></div>
          <div class="skeleton-box" style="height:20px;width:85%;"></div>
          <div class="skeleton-box" style="height:36px;margin-top:auto;"></div>
        </div>
      `;
    }
    grid.innerHTML = html;
  }

  function hasActiveFilters() {
    const f = state.filters;
    return Boolean(f.category || f.q || f.min_price || f.max_price || f.in_stock || f.sort !== 'featured');
  }

  function renderProducts() {
    const grid = document.getElementById('product-grid');
    const empty = document.getElementById('catalog-empty');
    const countLabel = document.getElementById('catalog-count-label');
    const resetBtn = document.getElementById('btn-reset-filters');

    if (resetBtn) {
      resetBtn.classList.toggle('hidden', !hasActiveFilters());
    }

    if (!grid) return;

    if (countLabel) {
      countLabel.textContent = `${state.products.length} ürün listeleniyor`;
    }

    if (state.products.length === 0) {
      grid.innerHTML = '';
      if (empty) empty.classList.remove('hidden');
      return;
    }

    if (empty) empty.classList.add('hidden');

    grid.innerHTML = state.products
      .map((p) => {
        const stock = Number(p.stock) || 0;
        const price = Number(p.price) || 0;
        const oldPrice = p.old_price ? Number(p.old_price) : 0;
        const discountPct =
          oldPrice > price ? Math.round(((oldPrice - price) / oldPrice) * 100) : 0;

        let stockBadge = `<span class="badge badge--stock-ok">Stokta (${stock})</span>`;
        if (stock <= 0) {
          stockBadge = `<span class="badge badge--stock-out">Tükendi</span>`;
        } else if (stock <= 5) {
          stockBadge = `<span class="badge badge--stock-low">Son ${stock} Adet</span>`;
        }

        const isFav = state.favorites.includes(Number(p.id));
        const rating = Number(p.rating) || 0;
        const reviewCount = Number(p.review_count) || 0;

        return `
          <article class="product-card" data-product-id="${p.id}" data-testid="product-card-${p.id}" tabindex="0">
            <div class="product-card__media">
              <div class="product-card__badges">
                ${discountPct > 0 ? `<span class="badge badge--discount">-%${discountPct}</span>` : ''}
                ${stockBadge}
              </div>
              <button
                type="button"
                class="fav-toggle-btn ${isFav ? 'is-active' : ''}"
                data-fav-id="${p.id}"
                data-testid="fav-toggle-${p.id}"
                aria-label="${isFav ? 'Favorilerden çıkar' : 'Favorilere ekle'}"
                aria-pressed="${isFav}"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
                </svg>
              </button>
              <img
                src="${UI.escapeHtml(UI.resolveAssetUrl(p.image_url))}"
                alt="${UI.escapeHtml(p.name)}"
                class="product-card__img"
              />
            </div>

            <div class="product-card__body">
              <div class="product-card__meta">
                <span>${UI.escapeHtml(p.brand)}</span>
                <span>${UI.escapeHtml(p.category_name || '')}</span>
              </div>
              <h3 class="product-card__title">${UI.escapeHtml(p.name)}</h3>
              <div class="product-card__rating">
                ${UI.renderStars(rating, 13)}
                <strong>${rating.toFixed(1)}</strong>
                <span>(${reviewCount})</span>
              </div>
              <div class="product-card__footer">
                <div class="product-price-row">
                  <span class="price-current">${UI.formatTRY(price)}</span>
                  ${oldPrice > price ? `<span class="price-old">${UI.formatTRY(oldPrice)}</span>` : ''}
                </div>
                <button
                  type="button"
                  class="btn btn-primary btn-sm btn-block"
                  data-add-id="${p.id}"
                  data-testid="add-to-cart-${p.id}"
                  ${stock <= 0 ? 'disabled' : ''}
                >
                  ${stock <= 0 ? 'Stokta Yok' : 'Sepete Ekle'}
                </button>
              </div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  async function refreshCatalog(showSkeleton = false) {
    if (showSkeleton) renderSkeletons();
    try {
      const params = {
        category: state.filters.category,
        q: state.filters.q,
        min_price: state.filters.min_price,
        max_price: state.filters.max_price,
        in_stock: state.filters.in_stock ? '1' : '',
        sort: state.filters.sort,
      };
      const data = await API.getProducts(params);
      state.products = Array.isArray(data.products) ? data.products : [];
      state.products.forEach((p) => {
        state.productMap[p.id] = p;
      });
      renderProducts();
    } catch (err) {
      UI.showToast(err.message || 'Ürünler yüklenirken bir sorun oluştu.', 'error');
    }
  }

  function resetFilters() {
    state.filters = {
      category: '',
      q: '',
      min_price: '',
      max_price: '',
      in_stock: false,
      sort: 'featured',
    };
    const searchInput = document.getElementById('search-input');
    const searchClear = document.getElementById('search-clear-btn');
    const minEl = document.getElementById('filter-min-price');
    const maxEl = document.getElementById('filter-max-price');
    const stockEl = document.getElementById('filter-in-stock');
    const sortEl = document.getElementById('sort-select');

    if (searchInput) searchInput.value = '';
    if (searchClear) searchClear.classList.add('hidden');
    if (minEl) minEl.value = '';
    if (maxEl) maxEl.value = '';
    if (stockEl) stockEl.checked = false;
    if (sortEl) sortEl.value = 'featured';

    renderCategories();
    refreshCatalog();
  }

  function setCategoryFilter(slug, scrollToCatalog = false) {
    state.filters.category = slug || '';
    renderCategories();
    refreshCatalog();
    if (scrollToCatalog) {
      const el = document.getElementById('catalog-section');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  // ========================================================================
  // Product Detail Modal + Specs + Reviews
  // ========================================================================
  async function openProductDetail(productId) {
    state.currentDetailId = Number(productId);
    const body = document.getElementById('product-detail-content');
    if (body) {
      body.innerHTML = `<div style="padding:48px;text-align:center;color:var(--ink-muted);">Ürün detayları yükleniyor...</div>`;
    }
    UI.openModal('product-modal');

    try {
      const data = await API.getProductDetail(productId);
      const p = data.product;
      const reviews = Array.isArray(data.reviews) ? data.reviews : [];
      if (!p) throw new Error('Ürün bulunamadı.');
      state.productMap[p.id] = p;
      renderProductDetail(p, reviews);
    } catch (err) {
      if (body) {
        body.innerHTML = `<div style="padding:40px;text-align:center;color:var(--danger);">${UI.escapeHtml(
          err.message || 'Ürün yüklenemedi.'
        )}</div>`;
      }
    }
  }

  function renderProductDetail(p, reviews) {
    const body = document.getElementById('product-detail-content');
    if (!body) return;

    const stock = Number(p.stock) || 0;
    const price = Number(p.price) || 0;
    const oldPrice = p.old_price ? Number(p.old_price) : 0;
    const discountPct =
      oldPrice > price ? Math.round(((oldPrice - price) / oldPrice) * 100) : 0;
    const isFav = state.favorites.includes(Number(p.id));

    let specsObj = p.specs;
    if (!specsObj && p.specs_json) {
      try {
        specsObj = typeof p.specs_json === 'string' ? JSON.parse(p.specs_json) : p.specs_json;
      } catch (_err) {
        specsObj = {};
      }
    }
    specsObj = specsObj && typeof specsObj === 'object' ? specsObj : {};

    const specsRows = Object.entries(specsObj)
      .map(
        ([k, v]) =>
          `<tr><th>${UI.escapeHtml(k)}</th><td>${UI.escapeHtml(String(v))}</td></tr>`
      )
      .join('');

    const reviewsHtml =
      reviews.length > 0
        ? reviews
            .map(
              (r) => `
            <div class="review-card" data-testid="review-item">
              <div class="review-card__head">
                <div>
                  <span class="review-card__author">${UI.escapeHtml(r.user_name || 'Müşteri')}</span>
                  <div>${UI.renderStars(r.rating, 13)}</div>
                </div>
                <span class="review-card__date">${UI.formatDateTR(r.created_at)}</span>
              </div>
              <p class="review-card__comment">${UI.escapeHtml(r.comment)}</p>
            </div>
          `
            )
            .join('')
        : `<p style="color:var(--ink-muted);font-size:13.5px;margin-bottom:16px;">Bu ürün için henüz değerlendirme yapılmamış. İlk yorumu siz yazın!</p>`;

    const reviewFormHtml = state.user
      ? `
        <form id="review-form" class="review-form" data-testid="review-form">
          <strong style="font-size:14px;">Ürünü Değerlendir</strong>
          <div style="display:flex;align-items:center;gap:10px;">
            <span style="font-size:13px;color:var(--ink-secondary);">Puanınız:</span>
            <div class="star-picker" id="review-star-picker" data-rating="5">
              ${[1, 2, 3, 4, 5]
                .map(
                  (n) => `
                  <button type="button" class="star-pick-btn is-active" data-star="${n}" data-testid="review-star-${n}" aria-label="${n} Yıldız">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.5">
                      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
                    </svg>
                  </button>`
                )
                .join('')}
            </div>
          </div>
          <label class="form-field">
            <span>Yorumunuz</span>
            <textarea id="review-comment" data-testid="review-comment" rows="3" required placeholder="Ürün deneyiminizi paylaşın..."></textarea>
          </label>
          <button type="submit" class="btn btn-primary btn-sm" id="review-submit" data-testid="review-submit">
            Yorumu Gönder
          </button>
        </form>
      `
      : `
        <div class="review-form">
          <p style="font-size:13.5px;color:var(--ink-secondary);">Yorum yazabilmek için NOVATEK hesabınızla giriş yapmalısınız.</p>
          <button type="button" class="btn btn-outline btn-sm" id="detail-login-prompt-btn">
            Yorum Yazmak İçin Giriş Yap
          </button>
        </div>
      `;

    body.innerHTML = `
      <div class="detail-grid">
        <div class="detail-gallery">
          <img src="${UI.escapeHtml(UI.resolveAssetUrl(p.image_url))}" alt="${UI.escapeHtml(p.name)}" />
        </div>

        <div>
          <div class="detail-brand-row">
            <span>${UI.escapeHtml(p.brand)}</span>
            <span>·</span>
            <span>${UI.escapeHtml(p.category_name || '')}</span>
          </div>
          <h2 id="detail-title" class="detail-title" data-testid="detail-title">${UI.escapeHtml(p.name)}</h2>
          <div class="detail-rating-row" data-testid="detail-rating">
            ${UI.renderStars(p.rating, 16)}
            <strong>${Number(p.rating || 0).toFixed(1)}</strong>
            <span>(${Number(p.review_count || 0)} değerlendirme)</span>
          </div>

          <div class="detail-price-box">
            <span class="price-current" data-testid="detail-price">${UI.formatTRY(price)}</span>
            ${oldPrice > price ? `<span class="price-old">${UI.formatTRY(oldPrice)}</span>` : ''}
            ${discountPct > 0 ? `<span class="badge badge--discount">%${discountPct} İndirim</span>` : ''}
          </div>

          <div class="detail-stock-line" data-testid="detail-stock" style="color:${
            stock > 5 ? 'var(--success)' : stock > 0 ? 'var(--warning)' : 'var(--danger)'
          };">
            ${
              stock > 0
                ? `Stokta ${stock} adet mevcut — 16:00'a kadar aynı gün kargo`
                : 'Bu ürün geçici olarak tükendi'
            }
          </div>

          <p class="detail-desc">${UI.escapeHtml(p.description)}</p>

          <div class="detail-actions">
            <div class="qty-stepper" aria-label="Adet seçimi">
              <button type="button" id="detail-qty-minus" aria-label="Adeti azalt">-</button>
              <span id="detail-qty-val" data-testid="detail-qty-val">1</span>
              <button type="button" id="detail-qty-plus" aria-label="Adeti artır">+</button>
            </div>
            <button
              type="button"
              class="btn btn-primary btn-lg"
              id="detail-add-to-cart"
              data-testid="detail-add-to-cart"
              style="flex:1;"
              ${stock <= 0 ? 'disabled' : ''}
            >
              ${stock <= 0 ? 'Stokta Yok' : 'Sepete Ekle'}
            </button>
            <button
              type="button"
              class="btn btn-outline fav-toggle-btn ${isFav ? 'is-active' : ''}"
              id="detail-fav-btn"
              style="position:static;width:46px;height:46px;padding:0;border-radius:var(--radius-md);"
              aria-label="Favorilere ekle veya çıkar"
              aria-pressed="${isFav}"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
              </svg>
            </button>
          </div>
        </div>
      </div>

      <div class="detail-lower">
        <div>
          <h3 class="detail-section-title">Teknik Özellikler</h3>
          ${
            specsRows
              ? `<table class="specs-table" data-testid="detail-specs-table"><tbody>${specsRows}</tbody></table>`
              : `<p style="color:var(--ink-muted);font-size:13.5px;">Teknik özellik bilgisi girilmemiş.</p>`
          }
        </div>

        <div>
          <h3 class="detail-section-title">Müşteri Değerlendirmeleri (${reviews.length})</h3>
          <div class="reviews-list" data-testid="detail-reviews-list">${reviewsHtml}</div>
          ${reviewFormHtml}
        </div>
      </div>
    `;

    // Wire Detail Actions
    let qty = 1;
    const qtyEl = document.getElementById('detail-qty-val');
    const minusBtn = document.getElementById('detail-qty-minus');
    const plusBtn = document.getElementById('detail-qty-plus');
    const addBtn = document.getElementById('detail-add-to-cart');
    const favBtn = document.getElementById('detail-fav-btn');

    if (minusBtn) {
      minusBtn.addEventListener('click', () => {
        if (qty > 1) {
          qty -= 1;
          qtyEl.textContent = String(qty);
        }
      });
    }
    if (plusBtn) {
      plusBtn.addEventListener('click', () => {
        if (qty < stock) {
          qty += 1;
          qtyEl.textContent = String(qty);
        } else {
          UI.showToast(`Maksimum stok adedi: ${stock}`, 'info');
        }
      });
    }
    if (addBtn) {
      addBtn.addEventListener('click', () => addToCart(p, qty));
    }
    if (favBtn) {
      favBtn.addEventListener('click', () => toggleFavorite(p.id));
    }

    const loginPromptBtn = document.getElementById('detail-login-prompt-btn');
    if (loginPromptBtn) {
      loginPromptBtn.addEventListener('click', () => {
        UI.closeModal('product-modal');
        openAuthModal('login');
      });
    }

    const starPicker = document.getElementById('review-star-picker');
    if (starPicker) {
      starPicker.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-star]');
        if (!btn) return;
        const val = Number(btn.getAttribute('data-star'));
        starPicker.setAttribute('data-rating', String(val));
        starPicker.querySelectorAll('.star-pick-btn').forEach((sb) => {
          const sVal = Number(sb.getAttribute('data-star'));
          sb.classList.toggle('is-active', sVal <= val);
        });
      });
    }

    const reviewForm = document.getElementById('review-form');
    if (reviewForm) {
      reviewForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const ratingVal = Number(starPicker.getAttribute('data-rating') || 5);
        const commentEl = document.getElementById('review-comment');
        const comment = (commentEl.value || '').trim();
        if (comment.length < 3) {
          UI.showToast('Yorum en az 3 karakter olmalıdır.', 'error');
          return;
        }
        const submitBtn = document.getElementById('review-submit');
        submitBtn.disabled = true;
        try {
          await API.postReview(p.id, { rating: ratingVal, comment });
          UI.showToast('Değerlendirmeniz yayınlandı.', 'success');
          await openProductDetail(p.id);
          await refreshCatalog();
        } catch (err) {
          UI.showToast(err.message || 'Yorum gönderilemedi.', 'error');
        } finally {
          submitBtn.disabled = false;
        }
      });
    }
  }

  // ========================================================================
  // Favorites Modal
  // ========================================================================
  async function openFavoritesModal() {
    UI.openModal('favorites-modal');
    await renderFavoritesModal();
  }

  async function renderFavoritesModal() {
    const container = document.getElementById('favorites-list-container');
    if (!container) return;

    // Ensure productMap has products if catalog was filtered
    if (Object.keys(state.productMap).length === 0) {
      try {
        const all = await API.getProducts({});
        (all.products || []).forEach((p) => {
          state.productMap[p.id] = p;
        });
      } catch (_err) {
        // ignore
      }
    }

    const favProducts = state.favorites
      .map((id) => state.productMap[id])
      .filter(Boolean);

    if (favProducts.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <h3>Favori listeniz henüz boş</h3>
          <p>Beğendiğiniz ürünlerin üzerindeki kalp simgesine tıklayarak buraya ekleyebilirsiniz.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = favProducts
      .map(
        (p) => `
        <div class="fav-item-row" data-testid="fav-row-${p.id}">
          <div class="fav-item-row__left" data-open-fav-detail="${p.id}">
            <img src="${UI.escapeHtml(UI.resolveAssetUrl(p.image_url))}" alt="${UI.escapeHtml(p.name)}" />
            <div>
              <div style="font-weight:700;font-size:14.5px;">${UI.escapeHtml(p.name)}</div>
              <div style="font-size:13px;color:var(--ink-muted);">${UI.escapeHtml(p.brand)} · <strong>${UI.formatTRY(p.price)}</strong></div>
            </div>
          </div>
          <div class="fav-item-row__actions">
            <button type="button" class="btn btn-primary btn-sm" data-fav-add="${p.id}" ${
          Number(p.stock) <= 0 ? 'disabled' : ''
        }>Sepete Ekle</button>
            <button type="button" class="btn btn-outline btn-sm" data-fav-remove="${p.id}">Kaldır</button>
          </div>
        </div>
      `
      )
      .join('');
  }

  // ========================================================================
  // Orders Modal (Siparişlerim)
  // ========================================================================
  async function openOrdersModal() {
    if (!state.user) {
      openAuthModal('login');
      UI.showToast('Siparişlerinizi görmek için giriş yapın.', 'info');
      return;
    }
    UI.openModal('orders-modal');
    const container = document.getElementById('orders-list-container');
    if (container) {
      container.innerHTML = `<div style="padding:36px;text-align:center;color:var(--ink-muted);">Siparişleriniz yükleniyor...</div>`;
    }

    try {
      const data = await API.getMyOrders();
      const orders = Array.isArray(data.orders) ? data.orders : [];
      if (orders.length === 0) {
        container.innerHTML = `
          <div class="empty-state">
            <h3>Henüz siparişiniz bulunmuyor</h3>
            <p>Katalogdan beğendiğiniz ürünleri sepete ekleyerek ilk siparişinizi oluşturabilirsiniz.</p>
          </div>
        `;
        return;
      }

      container.innerHTML = orders
        .map((o) => {
          const items = Array.isArray(o.items) ? o.items : [];
          return `
            <div class="order-card" data-testid="my-order-card-${UI.escapeHtml(o.order_code)}">
              <div class="order-card__head">
                <div>
                  <span class="order-code">${UI.escapeHtml(o.order_code)}</span>
                  <div style="font-size:12px;color:var(--ink-muted);">${UI.formatDateTR(o.created_at)}</div>
                </div>
                <span class="status-badge ${UI.getStatusBadgeClass(o.status)}">${UI.escapeHtml(o.status)}</span>
              </div>

              <div class="order-items-row">
                ${items
                  .map(
                    (it) => `
                    <div class="order-item-line">
                      <div class="order-item-line__left">
                        ${
                          it.image_url
                            ? `<img src="${UI.escapeHtml(UI.resolveAssetUrl(it.image_url))}" alt="${UI.escapeHtml(it.product_name)}" />`
                            : ''
                        }
                        <span><strong>${UI.escapeHtml(it.product_name)}</strong> × ${Number(it.quantity)}</span>
                      </div>
                      <span style="font-weight:600;font-variant-numeric:tabular-nums;">${UI.formatTRY(
                        Number(it.unit_price) * Number(it.quantity)
                      )}</span>
                    </div>
                  `
                  )
                  .join('')}
              </div>

              <div class="order-card__foot">
                <span>Teslimat: ${UI.escapeHtml(o.city || '')} · Kart: •••• ${UI.escapeHtml(o.payment_last4 || '0000')}</span>
                <strong style="font-size:15px;color:var(--ink-primary);">Toplam: ${UI.formatTRY(o.total)}</strong>
              </div>
            </div>
          `;
        })
        .join('');
    } catch (err) {
      if (container) {
        container.innerHTML = `<div style="padding:36px;text-align:center;color:var(--danger);">${UI.escapeHtml(
          err.message || 'Siparişler yüklenemedi.'
        )}</div>`;
      }
    }
  }

  // ========================================================================
  // Auth Modal
  // ========================================================================
  function switchAuthTab(tab) {
    const isLogin = tab === 'login';
    document.getElementById('tab-login').classList.toggle('is-active', isLogin);
    document.getElementById('tab-register').classList.toggle('is-active', !isLogin);
    document.getElementById('login-form').classList.toggle('hidden', !isLogin);
    document.getElementById('register-form').classList.toggle('hidden', isLogin);
  }

  function openAuthModal(tab = 'login') {
    switchAuthTab(tab);
    UI.openModal('auth-modal');
  }

  // ========================================================================
  // Event Wiring
  // ========================================================================
  function bindEvents() {
    // Utility coupon copy
    document.querySelectorAll('.utility-coupon-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const code = btn.getAttribute('data-coupon');
        if (navigator.clipboard && code) {
          navigator.clipboard.writeText(code).catch(() => {});
        }
        UI.showToast(`${code} kupon kodu panoya kopyalandı.`, 'success');
      });
    });

    // Search with debounce
    let searchTimer = null;
    const searchInput = document.getElementById('search-input');
    const searchClear = document.getElementById('search-clear-btn');

    if (searchInput) {
      searchInput.addEventListener('input', () => {
        const val = searchInput.value.trim();
        if (searchClear) searchClear.classList.toggle('hidden', !val);
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => {
          state.filters.q = val;
          refreshCatalog();
        }, 240);
      });
    }

    if (searchClear) {
      searchClear.addEventListener('click', () => {
        searchInput.value = '';
        searchClear.classList.add('hidden');
        state.filters.q = '';
        refreshCatalog();
      });
    }

    // Category clicks (header nav, pills, footer)
    document.getElementById('category-pills').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-category]');
      if (!btn) return;
      setCategoryFilter(btn.getAttribute('data-category'));
    });

    document.getElementById('header-category-nav').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-category]');
      if (!btn) return;
      setCategoryFilter(btn.getAttribute('data-category'), true);
    });

    document.getElementById('footer-category-links').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-footer-cat]');
      if (!btn) return;
      setCategoryFilter(btn.getAttribute('data-footer-cat'), true);
    });

    // Hero Featured button
    const heroFeatBtn = document.getElementById('hero-featured-btn');
    if (heroFeatBtn) {
      heroFeatBtn.addEventListener('click', () => {
        state.filters.sort = 'featured';
        state.filters.category = '';
        const sortEl = document.getElementById('sort-select');
        if (sortEl) sortEl.value = 'featured';
        renderCategories();
        refreshCatalog();
        document.getElementById('catalog-section').scrollIntoView({ behavior: 'smooth' });
      });
    }

    // Price / Stock / Sort filters
    let priceTimer = null;
    const minPriceEl = document.getElementById('filter-min-price');
    const maxPriceEl = document.getElementById('filter-max-price');
    const inStockEl = document.getElementById('filter-in-stock');
    const sortEl = document.getElementById('sort-select');

    const handlePriceChange = () => {
      clearTimeout(priceTimer);
      priceTimer = setTimeout(() => {
        state.filters.min_price = minPriceEl.value.trim();
        state.filters.max_price = maxPriceEl.value.trim();
        refreshCatalog();
      }, 280);
    };

    if (minPriceEl) minPriceEl.addEventListener('input', handlePriceChange);
    if (maxPriceEl) maxPriceEl.addEventListener('input', handlePriceChange);
    if (inStockEl) {
      inStockEl.addEventListener('change', () => {
        state.filters.in_stock = inStockEl.checked;
        refreshCatalog();
      });
    }
    if (sortEl) {
      sortEl.addEventListener('change', () => {
        state.filters.sort = sortEl.value;
        refreshCatalog();
      });
    }

    document.getElementById('btn-reset-filters').addEventListener('click', resetFilters);
    document.getElementById('btn-empty-reset').addEventListener('click', resetFilters);

    // Product Grid delegation
    const grid = document.getElementById('product-grid');
    grid.addEventListener('click', (e) => {
      const favBtn = e.target.closest('[data-fav-id]');
      if (favBtn) {
        e.stopPropagation();
        toggleFavorite(favBtn.getAttribute('data-fav-id'));
        return;
      }

      const addBtn = e.target.closest('[data-add-id]');
      if (addBtn) {
        e.stopPropagation();
        const pid = Number(addBtn.getAttribute('data-add-id'));
        const product = state.productMap[pid];
        if (product) addToCart(product, 1);
        return;
      }

      const card = e.target.closest('.product-card[data-product-id]');
      if (card) {
        openProductDetail(card.getAttribute('data-product-id'));
      }
    });

    grid.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        const card = e.target.closest('.product-card[data-product-id]');
        if (card && e.target === card) {
          e.preventDefault();
          openProductDetail(card.getAttribute('data-product-id'));
        }
      }
    });

    // Favorites modal events
    document.getElementById('btn-favorites').addEventListener('click', openFavoritesModal);
    document.getElementById('close-favorites-modal').addEventListener('click', () =>
      UI.closeModal('favorites-modal')
    );
    document.getElementById('favorites-list-container').addEventListener('click', (e) => {
      const openBtn = e.target.closest('[data-open-fav-detail]');
      if (openBtn) {
        UI.closeModal('favorites-modal');
        openProductDetail(openBtn.getAttribute('data-open-fav-detail'));
        return;
      }
      const addBtn = e.target.closest('[data-fav-add]');
      if (addBtn) {
        const pid = Number(addBtn.getAttribute('data-fav-add'));
        if (state.productMap[pid]) addToCart(state.productMap[pid], 1);
        return;
      }
      const remBtn = e.target.closest('[data-fav-remove]');
      if (remBtn) {
        toggleFavorite(remBtn.getAttribute('data-fav-remove'));
      }
    });

    // Product detail modal close
    document.getElementById('close-product-modal').addEventListener('click', () =>
      UI.closeModal('product-modal')
    );

    // Orders modal
    document.getElementById('btn-orders').addEventListener('click', openOrdersModal);
    document.getElementById('close-orders-modal').addEventListener('click', () =>
      UI.closeModal('orders-modal')
    );

    // Auth modal & actions
    document.getElementById('btn-auth').addEventListener('click', () => openAuthModal('login'));
    document.getElementById('close-auth-modal').addEventListener('click', () =>
      UI.closeModal('auth-modal')
    );
    document.getElementById('tab-login').addEventListener('click', () => switchAuthTab('login'));
    document.getElementById('tab-register').addEventListener('click', () => switchAuthTab('register'));

    document.getElementById('fill-demo-customer').addEventListener('click', () => {
      document.getElementById('login-email').value = 'musteri@novatek.com';
      document.getElementById('login-password').value = 'Musteri123!';
    });

    document.getElementById('fill-demo-admin').addEventListener('click', () => {
      document.getElementById('login-email').value = 'admin@novatek.com';
      document.getElementById('login-password').value = 'Admin123!';
    });

    document.getElementById('login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('login-email').value.trim();
      const password = document.getElementById('login-password').value;
      if (!email || !password) {
        UI.showToast('E-posta ve şifre gereklidir.', 'error');
        return;
      }
      const btn = document.getElementById('login-submit');
      btn.disabled = true;
      try {
        const res = await API.login({ email, password });
        state.user = res.user;
        renderAuthUI();
        UI.closeModal('auth-modal');
        UI.showToast(`Hoş geldiniz, ${state.user.full_name}!`, 'success');
      } catch (err) {
        UI.showToast(err.message || 'Giriş yapılamadı.', 'error');
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById('register-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const full_name = document.getElementById('register-name').value.trim();
      const email = document.getElementById('register-email').value.trim();
      const password = document.getElementById('register-password').value;
      if (full_name.length < 2 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || password.length < 6) {
        UI.showToast('Ad soyad (en az 2 karakter), geçerli e-posta ve en az 6 karakterli şifre girin.', 'error');
        return;
      }
      const btn = document.getElementById('register-submit');
      btn.disabled = true;
      try {
        const res = await API.register({ full_name, email, password });
        state.user = res.user;
        renderAuthUI();
        UI.closeModal('auth-modal');
        UI.showToast(`Hesabınız oluşturuldu. Hoş geldiniz, ${state.user.full_name}!`, 'success');
      } catch (err) {
        UI.showToast(err.message || 'Kayıt tamamlanamadı.', 'error');
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById('btn-logout').addEventListener('click', async () => {
      try {
        await API.logout();
      } catch (_err) {
        // ignore
      }
      state.user = null;
      renderAuthUI();
      UI.closeModal('admin-modal');
      UI.closeModal('orders-modal');
      UI.showToast('Oturumunuz kapatıldı.', 'info');
    });

    // Backdrop click & Escape key to close overlays
    document.querySelectorAll('.modal-overlay').forEach((overlay) => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
          overlay.classList.add('hidden');
          UI.syncBodyModalState();
        }
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        UI.closeAllOverlays();
      }
    });
  }

  async function init() {
    loadLocalStorage();
    updateCartBadge();
    updateFavoritesBadge();
    bindEvents();

    await Promise.all([
      refreshSession(),
      refreshCategories(),
      refreshCatalog(true),
    ]);
  }

  global.NovatekState = state;
  global.NovatekStore = {
    addToCart,
    updateCartQty,
    removeFromCart,
    clearCart,
    getCartTotals,
    toggleFavorite,
    refreshCatalog,
    refreshCategories,
    refreshSession,
    openProductDetail,
    openOrdersModal,
    openAuthModal,
    updateCartBadge,
  };

  document.addEventListener('DOMContentLoaded', init);
})(window);
