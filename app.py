"""Flask application and REST API for the NOVATEK technology e-commerce store."""

from __future__ import annotations

import json
import os
import re
import sqlite3
from typing import Any

from flask import Flask, g, jsonify, render_template, request, send_from_directory, session
from werkzeug.security import check_password_hash, generate_password_hash

from db import (
    BASE_DIR,
    VALID_ORDER_STATUSES,
    get_db,
    init_db,
    normalize_turkish,
    recalculate_product_rating,
    serialize_order,
    serialize_product,
    serialize_user,
    slugify,
    utc_now_str,
)

ALLOWED_IMAGE_EXTENSIONS = (".png", ".jpg", ".jpeg", ".webp")
FREE_SHIPPING_THRESHOLD = 2500.0
SHIPPING_FEE = 79.0


def _get_conn() -> sqlite3.Connection:
    """Return a per-request SQLite connection stored on Flask's g."""
    if "db_conn" not in g:
        g.db_conn = get_db()
    return g.db_conn


def _current_user(conn: sqlite3.Connection) -> sqlite3.Row | None:
    """Return the currently authenticated user row from session, or None."""
    user_id = session.get("user_id")
    if not user_id:
        return None
    row = conn.execute(
        "SELECT id, full_name, email, role, created_at FROM users WHERE id = ?",
        (user_id,),
    ).fetchone()
    if row is None:
        session.pop("user_id", None)
    return row


def _evaluate_coupon(code: str | None, subtotal: float) -> tuple[bool, str, float, str, str]:
    """Validate a coupon code against subtotal and return (valid, norm_code, discount, desc, error)."""
    norm_code = (code or "").strip().upper()
    if not norm_code:
        return False, "", 0.0, "", "Kupon kodu boş olamaz."
    if norm_code == "NOVATEK10":
        discount = round(subtotal * 0.10, 2)
        return True, norm_code, discount, "%10 NOVATEK indirimi uygulandı.", ""
    if norm_code == "HOSGELDIN500":
        if subtotal < 5000:
            return (
                False,
                norm_code,
                0.0,
                "",
                "HOSGELDIN500 kuponu en az 5.000 ₺ sepet tutarında geçerlidir.",
            )
        return True, norm_code, 500.0, "500 ₺ hoş geldin indirimi uygulandı.", ""
    return False, norm_code, 0.0, "", "Geçersiz kupon kodu."


def _parse_specs_payload(data: dict[str, Any], default: str = "{}") -> tuple[str, str | None]:
    """Extract and validate specs JSON string from `specs` or `specs_json` fields."""
    if "specs" in data and data["specs"] is not None:
        raw_specs = data["specs"]
        if isinstance(raw_specs, dict):
            return json.dumps(raw_specs, ensure_ascii=False), None
        if isinstance(raw_specs, str):
            try:
                parsed = json.loads(raw_specs)
                if not isinstance(parsed, dict):
                    return "", "Teknik özellikler JSON nesnesi olmalıdır."
                return json.dumps(parsed, ensure_ascii=False), None
            except ValueError:
                return "", "Teknik özellikler geçerli bir JSON olmalıdır."
        return "", "Teknik özellikler formatı geçersiz."

    if "specs_json" in data and data["specs_json"] is not None:
        raw = data["specs_json"]
        if isinstance(raw, dict):
            return json.dumps(raw, ensure_ascii=False), None
        if isinstance(raw, str):
            raw_s = raw.strip() or "{}"
            try:
                parsed = json.loads(raw_s)
                if not isinstance(parsed, dict):
                    return "", "specs_json bir JSON nesnesi olmalıdır."
                return json.dumps(parsed, ensure_ascii=False), None
            except ValueError:
                return "", "specs_json geçerli bir JSON olmalıdır."
        return "", "specs_json formatı geçersiz."

    return default, None


def _unique_product_slug(conn: sqlite3.Connection, base_text: str, exclude_id: int | None = None) -> str:
    """Generate a unique slug for a product."""
    base = slugify(base_text)
    candidate = base
    suffix = 2
    while True:
        if exclude_id is not None:
            exists = conn.execute(
                "SELECT 1 FROM products WHERE slug = ? AND id != ?",
                (candidate, exclude_id),
            ).fetchone()
        else:
            exists = conn.execute(
                "SELECT 1 FROM products WHERE slug = ?",
                (candidate,),
            ).fetchone()
        if not exists:
            return candidate
        candidate = f"{base}-{suffix}"
        suffix += 1


def _next_order_code(conn: sqlite3.Connection) -> str:
    """Generate a unique human-readable order code like NVT-2026-1003."""
    row = conn.execute("SELECT COALESCE(MAX(id), 0) AS max_id FROM orders").fetchone()
    seq = 1001 + int(row["max_id"])
    while True:
        code = f"NVT-2026-{seq}"
        exists = conn.execute("SELECT 1 FROM orders WHERE order_code = ?", (code,)).fetchone()
        if not exists:
            return code
        seq += 1


def _fetch_product_row(conn: sqlite3.Connection, product_id: int) -> sqlite3.Row | None:
    """Fetch a single product row joined with category details."""
    return conn.execute(
        """
        SELECT p.*, c.name AS category_name, c.slug AS category_slug
        FROM products p
        JOIN categories c ON c.id = p.category_id
        WHERE p.id = ?
        """,
        (product_id,),
    ).fetchone()


def create_app() -> Flask:
    """Create and configure the Flask application instance."""
    app = Flask(__name__, static_folder="static", template_folder="templates")
    app.secret_key = (
        os.environ.get("FLASK_SECRET_KEY") or "novatek-dev-session-secret-2026"
    )
    app.config["JSON_AS_ASCII"] = False

    init_db()

    @app.teardown_appcontext
    def _close_conn(_exc: BaseException | None) -> None:
        conn = g.pop("db_conn", None)
        if conn is not None:
            conn.close()

    @app.get("/")
    def index():
        return render_template("index.html")

    @app.route("/favicon.ico")
    def favicon():
        return send_from_directory(
            BASE_DIR, "favicon.ico", mimetype="image/vnd.microsoft.icon"
        )

    # ------------------------------------------------------------------
    # Authentication Endpoints
    # ------------------------------------------------------------------
    @app.get("/api/auth/me")
    def auth_me():
        conn = _get_conn()
        user = _current_user(conn)
        return jsonify({"user": serialize_user(user) if user else None})

    @app.post("/api/auth/register")
    def auth_register():
        data = request.get_json(silent=True) or {}
        full_name = str(data.get("full_name") or "").strip()
        email = str(data.get("email") or "").strip().lower()
        password = str(data.get("password") or "")

        if len(full_name) < 2:
            return jsonify({"error": "Ad soyad en az 2 karakter olmalıdır."}), 400
        if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email):
            return jsonify({"error": "Geçerli bir e-posta adresi giriniz."}), 400
        if len(password) < 6:
            return jsonify({"error": "Şifre en az 6 karakter olmalıdır."}), 400

        conn = _get_conn()
        existing = conn.execute(
            "SELECT id FROM users WHERE LOWER(email) = ?", (email,)
        ).fetchone()
        if existing:
            return (
                jsonify({"error": "Bu e-posta adresi ile kayıtlı bir hesap zaten var."}),
                409,
            )

        pw_hash = generate_password_hash(password)
        now = utc_now_str()
        cur = conn.execute(
            """
            INSERT INTO users (full_name, email, password_hash, role, created_at)
            VALUES (?, ?, ?, 'customer', ?)
            """,
            (full_name, email, pw_hash, now),
        )
        conn.commit()
        user = conn.execute(
            "SELECT id, full_name, email, role, created_at FROM users WHERE id = ?",
            (cur.lastrowid,),
        ).fetchone()
        session["user_id"] = user["id"]
        return jsonify({"user": serialize_user(user)}), 201

    @app.post("/api/auth/login")
    def auth_login():
        data = request.get_json(silent=True) or {}
        email = str(data.get("email") or "").strip().lower()
        password = str(data.get("password") or "")

        if not email or not password:
            return jsonify({"error": "E-posta ve şifre gereklidir."}), 400

        conn = _get_conn()
        user = conn.execute(
            "SELECT id, full_name, email, password_hash, role, created_at FROM users WHERE LOWER(email) = ?",
            (email,),
        ).fetchone()
        if not user or not check_password_hash(user["password_hash"], password):
            return jsonify({"error": "E-posta veya şifre hatalı."}), 401

        session["user_id"] = user["id"]
        return jsonify({"user": serialize_user(user)})

    @app.post("/api/auth/logout")
    def auth_logout():
        session.pop("user_id", None)
        return jsonify({"ok": True})

    # ------------------------------------------------------------------
    # Catalog & Reviews Endpoints
    # ------------------------------------------------------------------
    @app.get("/api/categories")
    def list_categories():
        conn = _get_conn()
        rows = conn.execute(
            """
            SELECT c.id, c.name, c.slug, c.description, COUNT(p.id) AS product_count
            FROM categories c
            LEFT JOIN products p ON p.category_id = c.id
            GROUP BY c.id
            ORDER BY c.id ASC
            """
        ).fetchall()
        return jsonify({"categories": [dict(r) for r in rows]})

    @app.get("/api/products")
    def list_products():
        conn = _get_conn()
        category = (request.args.get("category") or "").strip()
        q = (request.args.get("q") or "").strip()
        min_price_raw = (request.args.get("min_price") or "").strip()
        max_price_raw = (request.args.get("max_price") or "").strip()
        sort = (request.args.get("sort") or "featured").strip()
        in_stock_raw = (request.args.get("in_stock") or "").strip().lower()

        where_clauses: list[str] = []
        params: list[Any] = []

        if category and category.lower() not in ("all", "tumu"):
            if category.isdigit():
                where_clauses.append("c.id = ?")
                params.append(int(category))
            else:
                where_clauses.append("c.slug = ?")
                params.append(category)

        if min_price_raw:
            try:
                min_price = float(min_price_raw)
            except ValueError:
                return jsonify({"error": "min_price geçerli bir sayı olmalıdır."}), 400
            where_clauses.append("p.price >= ?")
            params.append(min_price)

        if max_price_raw:
            try:
                max_price = float(max_price_raw)
            except ValueError:
                return jsonify({"error": "max_price geçerli bir sayı olmalıdır."}), 400
            where_clauses.append("p.price <= ?")
            params.append(max_price)

        if in_stock_raw in ("1", "true", "yes", "evet"):
            where_clauses.append("p.stock > 0")

        sort_map = {
            "featured": "p.is_featured DESC, p.rating DESC, p.id ASC",
            "price_asc": "p.price ASC, p.id ASC",
            "price_desc": "p.price DESC, p.id ASC",
            "rating": "p.rating DESC, p.review_count DESC, p.id ASC",
            "newest": "p.created_at DESC, p.id DESC",
        }
        order_by = sort_map.get(sort, sort_map["featured"])

        sql = """
            SELECT p.*, c.name AS category_name, c.slug AS category_slug
            FROM products p
            JOIN categories c ON c.id = p.category_id
        """
        if where_clauses:
            sql += " WHERE " + " AND ".join(where_clauses)
        sql += f" ORDER BY {order_by}"

        rows = conn.execute(sql, params).fetchall()
        products = [serialize_product(r) for r in rows]

        if q:
            needle = normalize_turkish(q)
            products = [
                prod
                for prod in products
                if needle in normalize_turkish(prod["name"])
                or needle in normalize_turkish(prod["brand"])
                or needle in normalize_turkish(prod["description"])
                or needle in normalize_turkish(prod.get("category_name", ""))
            ]

        return jsonify({"products": products})

    @app.get("/api/products/<int:pid>")
    def get_product_detail(pid: int):
        conn = _get_conn()
        row = _fetch_product_row(conn, pid)
        if not row:
            return jsonify({"error": "Ürün bulunamadı."}), 404

        reviews = conn.execute(
            """
            SELECT id, product_id, user_id, user_name, rating, comment, created_at
            FROM reviews
            WHERE product_id = ?
            ORDER BY created_at DESC, id DESC
            """,
            (pid,),
        ).fetchall()

        return jsonify(
            {
                "product": serialize_product(row),
                "reviews": [dict(r) for r in reviews],
            }
        )

    @app.post("/api/products/<int:pid>/reviews")
    def create_product_review(pid: int):
        conn = _get_conn()
        user = _current_user(conn)
        if not user:
            return jsonify({"error": "Değerlendirme yazmak için giriş yapmalısınız."}), 401

        product = _fetch_product_row(conn, pid)
        if not product:
            return jsonify({"error": "Ürün bulunamadı."}), 404

        data = request.get_json(silent=True) or {}
        try:
            rating = int(data.get("rating"))
        except (TypeError, ValueError):
            return jsonify({"error": "Puan 1 ile 5 arasında bir tam sayı olmalıdır."}), 400

        if rating < 1 or rating > 5:
            return jsonify({"error": "Puan 1 ile 5 arasında olmalıdır."}), 400

        comment = str(data.get("comment") or "").strip()
        if len(comment) < 3:
            return jsonify({"error": "Yorum en az 3 karakter olmalıdır."}), 400

        now = utc_now_str()
        cur = conn.execute(
            """
            INSERT INTO reviews (product_id, user_id, user_name, rating, comment, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (pid, user["id"], user["full_name"], rating, comment, now),
        )
        recalculate_product_rating(conn, pid)
        conn.commit()

        review_row = conn.execute(
            "SELECT id, product_id, user_id, user_name, rating, comment, created_at FROM reviews WHERE id = ?",
            (cur.lastrowid,),
        ).fetchone()
        updated_product = _fetch_product_row(conn, pid)

        return (
            jsonify(
                {
                    "review": dict(review_row),
                    "product": serialize_product(updated_product),
                }
            ),
            201,
        )

    # ------------------------------------------------------------------
    # Coupons & Orders Endpoints
    # ------------------------------------------------------------------
    @app.post("/api/coupons/validate")
    def validate_coupon():
        data = request.get_json(silent=True) or {}
        code = str(data.get("code") or "")
        try:
            subtotal = float(data.get("subtotal", 0))
        except (TypeError, ValueError):
            return jsonify({"valid": False, "error": "Geçersiz sepet tutarı."}), 400

        if subtotal < 0:
            return jsonify({"valid": False, "error": "Sepet tutarı negatif olamaz."}), 400

        valid, norm_code, discount, desc, err = _evaluate_coupon(code, subtotal)
        if not valid:
            return jsonify({"valid": False, "error": err}), 400

        return jsonify(
            {
                "valid": True,
                "code": norm_code,
                "discount": discount,
                "description": desc,
            }
        )

    @app.post("/api/orders")
    def create_order():
        data = request.get_json(silent=True) or {}
        customer_name = str(data.get("customer_name") or "").strip()
        email = str(data.get("email") or "").strip()
        phone = str(data.get("phone") or "").strip()
        city = str(data.get("city") or "").strip()
        address = str(data.get("address") or "").strip()
        coupon_raw = str(data.get("coupon_code") or "").strip()

        if not customer_name or not email or not phone or not city or not address:
            return jsonify({"error": "Tüm teslimat bilgilerini eksiksiz doldurunuz."}), 400
        if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email):
            return jsonify({"error": "Geçerli bir e-posta adresi giriniz."}), 400

        # Validate simulated card fields (never persist full PAN or CVV)
        card_digits = re.sub(r"[\s-]+", "", str(data.get("card_number") or ""))
        if not re.match(r"^\d{16}$", card_digits):
            return jsonify({"error": "Kart numarası 16 haneli olmalıdır."}), 400
        payment_last4 = card_digits[-4:]

        card_expiry = re.sub(r"\s+", "", str(data.get("card_expiry") or ""))
        if not re.match(r"^(0[1-9]|1[0-2])\/\d{2}$", card_expiry):
            return jsonify({"error": "Son kullanma tarihi AA/YY formatında olmalıdır."}), 400

        card_cvv = str(data.get("card_cvv") or "").strip()
        if not re.match(r"^\d{3,4}$", card_cvv):
            return jsonify({"error": "CVV kodu 3 veya 4 haneli olmalıdır."}), 400

        raw_items = data.get("items")
        if not isinstance(raw_items, list) or len(raw_items) == 0:
            return jsonify({"error": "Sepetinizde en az bir ürün olmalıdır."}), 400

        merged_items: dict[int, int] = {}
        for entry in raw_items:
            if not isinstance(entry, dict):
                return jsonify({"error": "Geçersiz ürün kalemi."}), 400
            try:
                pid = int(entry.get("product_id"))
                qty = int(entry.get("quantity"))
            except (TypeError, ValueError):
                return jsonify({"error": "Geçersiz ürün ID veya adet."}), 400
            if pid <= 0 or qty <= 0:
                return jsonify({"error": "Ürün adedi en az 1 olmalıdır."}), 400
            merged_items[pid] = merged_items.get(pid, 0) + qty

        conn = _get_conn()
        user = _current_user(conn)
        user_id = user["id"] if user else None

        try:
            conn.execute("BEGIN IMMEDIATE")
            resolved_items: list[tuple[sqlite3.Row, int]] = []
            subtotal = 0.0

            for pid, qty in merged_items.items():
                prod = conn.execute(
                    "SELECT id, name, price, stock, image_url FROM products WHERE id = ?",
                    (pid,),
                ).fetchone()
                if not prod:
                    conn.rollback()
                    return jsonify({"error": f"Ürün bulunamadı (ID: {pid})."}), 404
                if int(prod["stock"]) < qty:
                    conn.rollback()
                    return (
                        jsonify(
                            {
                                "error": f"'{prod['name']}' için yeterli stok yok (Mevcut: {prod['stock']})."
                            }
                        ),
                        400,
                    )
                subtotal += float(prod["price"]) * qty
                resolved_items.append((prod, qty))

            subtotal = round(subtotal, 2)
            shipping = 0.0 if subtotal >= FREE_SHIPPING_THRESHOLD else SHIPPING_FEE

            applied_coupon: str | None = None
            discount = 0.0
            if coupon_raw:
                valid, norm_code, calc_discount, _desc, err = _evaluate_coupon(
                    coupon_raw, subtotal
                )
                if not valid:
                    conn.rollback()
                    return jsonify({"error": err}), 400
                applied_coupon = norm_code
                discount = min(calc_discount, subtotal)

            total = round(max(0.0, subtotal + shipping - discount), 2)
            order_code = _next_order_code(conn)
            now = utc_now_str()

            cur = conn.execute(
                """
                INSERT INTO orders (
                    order_code, user_id, customer_name, email, phone, address, city,
                    payment_last4, coupon_code, subtotal, shipping, discount, total,
                    status, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Hazırlanıyor', ?)
                """,
                (
                    order_code,
                    user_id,
                    customer_name,
                    email,
                    phone,
                    address,
                    city,
                    payment_last4,
                    applied_coupon,
                    subtotal,
                    shipping,
                    discount,
                    total,
                    now,
                ),
            )
            order_id = int(cur.lastrowid)

            for prod, qty in resolved_items:
                conn.execute(
                    """
                    INSERT INTO order_items (
                        order_id, product_id, product_name, image_url, unit_price, quantity
                    ) VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (
                        order_id,
                        prod["id"],
                        prod["name"],
                        prod["image_url"],
                        prod["price"],
                        qty,
                    ),
                )
                conn.execute(
                    "UPDATE products SET stock = stock - ? WHERE id = ?",
                    (qty, prod["id"]),
                )

            conn.commit()
        except sqlite3.Error as exc:
            if conn.in_transaction:
                conn.rollback()
            return jsonify({"error": f"Sipariş oluşturulurken veritabanı hatası: {exc}"}), 500

        order_row = conn.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()
        return jsonify({"order": serialize_order(conn, order_row)}), 201

    @app.get("/api/orders/my")
    def my_orders():
        conn = _get_conn()
        user = _current_user(conn)
        if not user:
            return jsonify({"error": "Siparişlerinizi görüntülemek için giriş yapmalısınız."}), 401

        rows = conn.execute(
            """
            SELECT * FROM orders
            WHERE user_id = ?
            ORDER BY created_at DESC, id DESC
            """,
            (user["id"],),
        ).fetchall()
        return jsonify({"orders": [serialize_order(conn, r) for r in rows]})

    # ------------------------------------------------------------------
    # Admin Endpoints
    # ------------------------------------------------------------------
    def _ensure_admin(conn: sqlite3.Connection):
        user = _current_user(conn)
        if not user or user["role"] != "admin":
            return None, (
                jsonify({"error": "Bu işlem için yönetici yetkisi gerekiyor."}),
                403,
            )
        return user, None

    @app.get("/api/admin/stats")
    def admin_stats():
        conn = _get_conn()
        _admin, err_resp = _ensure_admin(conn)
        if err_resp:
            return err_resp

        total_revenue = float(
            conn.execute(
                "SELECT COALESCE(SUM(total), 0) FROM orders WHERE status != 'İptal Edildi'"
            ).fetchone()[0]
        )
        total_orders = int(conn.execute("SELECT COUNT(*) FROM orders").fetchone()[0])
        total_products = int(conn.execute("SELECT COUNT(*) FROM products").fetchone()[0])
        total_users = int(conn.execute("SELECT COUNT(*) FROM users").fetchone()[0])

        low_stock_rows = conn.execute(
            """
            SELECT p.*, c.name AS category_name, c.slug AS category_slug
            FROM products p
            JOIN categories c ON c.id = p.category_id
            WHERE p.stock <= 10
            ORDER BY p.stock ASC, p.id ASC
            """
        ).fetchall()

        status_counts = {status: 0 for status in VALID_ORDER_STATUSES}
        for row in conn.execute(
            "SELECT status, COUNT(*) AS cnt FROM orders GROUP BY status"
        ).fetchall():
            status_counts[row["status"]] = int(row["cnt"])

        return jsonify(
            {
                "total_revenue": round(total_revenue, 2),
                "total_orders": total_orders,
                "total_products": total_products,
                "total_users": total_users,
                "low_stock_products": [serialize_product(r) for r in low_stock_rows],
                "status_counts": status_counts,
            }
        )

    @app.get("/api/admin/orders")
    def admin_list_orders():
        conn = _get_conn()
        _admin, err_resp = _ensure_admin(conn)
        if err_resp:
            return err_resp

        rows = conn.execute(
            "SELECT * FROM orders ORDER BY created_at DESC, id DESC"
        ).fetchall()
        return jsonify({"orders": [serialize_order(conn, r) for r in rows]})

    @app.patch("/api/admin/orders/<int:oid>")
    def admin_update_order_status(oid: int):
        conn = _get_conn()
        _admin, err_resp = _ensure_admin(conn)
        if err_resp:
            return err_resp

        order_row = conn.execute("SELECT * FROM orders WHERE id = ?", (oid,)).fetchone()
        if not order_row:
            return jsonify({"error": "Sipariş bulunamadı."}), 404

        data = request.get_json(silent=True) or {}
        status = str(data.get("status") or "").strip()
        if status not in VALID_ORDER_STATUSES:
            return (
                jsonify(
                    {
                        "error": f"Geçersiz sipariş durumu. İzin verilenler: {', '.join(VALID_ORDER_STATUSES)}"
                    }
                ),
                400,
            )

        conn.execute("UPDATE orders SET status = ? WHERE id = ?", (status, oid))
        conn.commit()
        updated = conn.execute("SELECT * FROM orders WHERE id = ?", (oid,)).fetchone()
        return jsonify({"order": serialize_order(conn, updated)})

    @app.post("/api/admin/products")
    def admin_create_product():
        conn = _get_conn()
        _admin, err_resp = _ensure_admin(conn)
        if err_resp:
            return err_resp

        data = request.get_json(silent=True) or {}
        name = str(data.get("name") or "").strip()
        brand = str(data.get("brand") or "").strip()
        description = str(data.get("description") or "").strip()
        image_url = str(
            data.get("image_url") or "/static/images/products/laptop-pro.png"
        ).strip()
        is_featured = 1 if bool(data.get("is_featured", False)) else 0

        if not name or not brand:
            return jsonify({"error": "Ürün adı ve marka zorunludur."}), 400

        # Resolve category by id or slug
        category_id = data.get("category_id")
        category_slug = str(data.get("category_slug") or "").strip()
        if category_id is not None and str(category_id).strip() != "":
            try:
                category_id = int(category_id)
            except (TypeError, ValueError):
                return jsonify({"error": "Geçersiz kategori ID."}), 400
            cat_row = conn.execute(
                "SELECT id FROM categories WHERE id = ?", (category_id,)
            ).fetchone()
        elif category_slug:
            cat_row = conn.execute(
                "SELECT id FROM categories WHERE slug = ?", (category_slug,)
            ).fetchone()
        else:
            cat_row = None

        if not cat_row:
            return jsonify({"error": "Geçerli bir kategori seçiniz."}), 400
        resolved_cat_id = int(cat_row["id"])

        try:
            price = float(data.get("price"))
        except (TypeError, ValueError):
            return jsonify({"error": "Geçerli bir fiyat giriniz."}), 400
        if price < 0:
            return jsonify({"error": "Fiyat negatif olamaz."}), 400

        old_price_raw = data.get("old_price")
        old_price: float | None = None
        if old_price_raw not in (None, "", "null"):
            try:
                old_price = float(old_price_raw)
            except (TypeError, ValueError):
                return jsonify({"error": "Eski fiyat geçerli bir sayı olmalıdır."}), 400
            if old_price < 0:
                return jsonify({"error": "Eski fiyat negatif olamaz."}), 400

        try:
            stock = int(data.get("stock", 0))
        except (TypeError, ValueError):
            return jsonify({"error": "Stok miktarı tam sayı olmalıdır."}), 400
        if stock < 0:
            return jsonify({"error": "Stok miktarı negatif olamaz."}), 400

        specs_json, specs_err = _parse_specs_payload(data, default="{}")
        if specs_err:
            return jsonify({"error": specs_err}), 400

        slug_base = str(data.get("slug") or "").strip() or name
        slug = _unique_product_slug(conn, slug_base)
        now = utc_now_str()

        cur = conn.execute(
            """
            INSERT INTO products (
                category_id, name, slug, brand, price, old_price, stock,
                rating, review_count, description, specs_json, image_url,
                is_featured, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?)
            """,
            (
                resolved_cat_id,
                name,
                slug,
                brand,
                price,
                old_price,
                stock,
                description,
                specs_json,
                image_url,
                is_featured,
                now,
            ),
        )
        conn.commit()
        created = _fetch_product_row(conn, int(cur.lastrowid))
        return jsonify({"product": serialize_product(created)}), 201

    @app.put("/api/admin/products/<int:pid>")
    def admin_update_product(pid: int):
        conn = _get_conn()
        _admin, err_resp = _ensure_admin(conn)
        if err_resp:
            return err_resp

        existing = conn.execute("SELECT * FROM products WHERE id = ?", (pid,)).fetchone()
        if not existing:
            return jsonify({"error": "Ürün bulunamadı."}), 404

        data = request.get_json(silent=True) or {}

        name = str(data["name"]).strip() if "name" in data else existing["name"]
        brand = str(data["brand"]).strip() if "brand" in data else existing["brand"]
        if not name or not brand:
            return jsonify({"error": "Ürün adı ve marka boş olamaz."}), 400

        description = (
            str(data["description"]).strip()
            if "description" in data and data["description"] is not None
            else existing["description"]
        )
        image_url = (
            str(data["image_url"]).strip()
            if "image_url" in data and data["image_url"]
            else existing["image_url"]
        )
        is_featured = (
            (1 if bool(data["is_featured"]) else 0)
            if "is_featured" in data
            else existing["is_featured"]
        )

        category_id = existing["category_id"]
        if "category_id" in data and data["category_id"] not in (None, ""):
            try:
                cid = int(data["category_id"])
            except (TypeError, ValueError):
                return jsonify({"error": "Geçersiz kategori ID."}), 400
            if not conn.execute("SELECT 1 FROM categories WHERE id = ?", (cid,)).fetchone():
                return jsonify({"error": "Kategori bulunamadı."}), 400
            category_id = cid
        elif "category_slug" in data and data["category_slug"]:
            cat_row = conn.execute(
                "SELECT id FROM categories WHERE slug = ?",
                (str(data["category_slug"]).strip(),),
            ).fetchone()
            if not cat_row:
                return jsonify({"error": "Kategori bulunamadı."}), 400
            category_id = int(cat_row["id"])

        price = float(existing["price"])
        if "price" in data:
            try:
                price = float(data["price"])
            except (TypeError, ValueError):
                return jsonify({"error": "Geçerli bir fiyat giriniz."}), 400
            if price < 0:
                return jsonify({"error": "Fiyat negatif olamaz."}), 400

        old_price = existing["old_price"]
        if "old_price" in data:
            if data["old_price"] in (None, "", "null"):
                old_price = None
            else:
                try:
                    old_price = float(data["old_price"])
                except (TypeError, ValueError):
                    return jsonify({"error": "Eski fiyat geçerli bir sayı olmalıdır."}), 400
                if old_price < 0:
                    return jsonify({"error": "Eski fiyat negatif olamaz."}), 400

        stock = int(existing["stock"])
        if "stock" in data:
            try:
                stock = int(data["stock"])
            except (TypeError, ValueError):
                return jsonify({"error": "Stok miktarı tam sayı olmalıdır."}), 400
            if stock < 0:
                return jsonify({"error": "Stok miktarı negatif olamaz."}), 400

        specs_json, specs_err = _parse_specs_payload(
            data, default=existing["specs_json"]
        )
        if specs_err:
            return jsonify({"error": specs_err}), 400

        slug = existing["slug"]
        if "slug" in data and str(data["slug"] or "").strip():
            slug = _unique_product_slug(conn, str(data["slug"]), exclude_id=pid)

        conn.execute(
            """
            UPDATE products
            SET category_id = ?, name = ?, slug = ?, brand = ?, price = ?,
                old_price = ?, stock = ?, description = ?, specs_json = ?,
                image_url = ?, is_featured = ?
            WHERE id = ?
            """,
            (
                category_id,
                name,
                slug,
                brand,
                price,
                old_price,
                stock,
                description,
                specs_json,
                image_url,
                is_featured,
                pid,
            ),
        )
        conn.commit()
        updated = _fetch_product_row(conn, pid)
        return jsonify({"product": serialize_product(updated)})

    @app.delete("/api/admin/products/<int:pid>")
    def admin_delete_product(pid: int):
        conn = _get_conn()
        _admin, err_resp = _ensure_admin(conn)
        if err_resp:
            return err_resp

        existing = conn.execute("SELECT id FROM products WHERE id = ?", (pid,)).fetchone()
        if not existing:
            return jsonify({"error": "Ürün bulunamadı."}), 404

        conn.execute("DELETE FROM products WHERE id = ?", (pid,))
        conn.commit()
        return jsonify({"ok": True, "deleted_id": pid})

    @app.get("/api/admin/images")
    def admin_list_images():
        conn = _get_conn()
        _admin, err_resp = _ensure_admin(conn)
        if err_resp:
            return err_resp

        products_dir = os.path.join(BASE_DIR, "static", "images", "products")
        if not os.path.isdir(products_dir):
            return jsonify({"images": []})

        files = sorted(
            f
            for f in os.listdir(products_dir)
            if os.path.isfile(os.path.join(products_dir, f))
            and f.lower().endswith(ALLOWED_IMAGE_EXTENSIONS)
        )
        return jsonify({"images": [f"/static/images/products/{f}" for f in files]})

    return app


app = create_app()

if __name__ == "__main__":
    port = int(os.environ.get("PORT", "5000"))
    app.run(host="127.0.0.1", port=port, debug=False)
