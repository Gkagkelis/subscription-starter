"""GSRL market module: στατιστικά κατηγοριών και θέση τιμής.

Δεδομένα: products_list.csv (sku, name, brand_guess, price, rating, reviews, cat_slug, cat_url).
Κανόνας: ο κώδικας μετράει — ποτέ το LLM. Κάθε έξοδος είναι JSON-σειριοποιήσιμη.
"""
import os
import numpy as np
import pandas as pd

DATA = os.environ.get("HYPERADAR_DATA", os.path.join(os.path.dirname(__file__), "..", "data"))
_df = None


def _load() -> pd.DataFrame:
    global _df
    if _df is None:
        path = os.path.join(DATA, "products_list.csv")
        if not os.path.exists(path):
            path += ".gz"
        df = pd.read_csv(path, low_memory=False)
        df["price"] = pd.to_numeric(df["price"], errors="coerce")
        df["rating"] = pd.to_numeric(df["rating"], errors="coerce")
        df["reviews"] = pd.to_numeric(df["reviews"], errors="coerce").fillna(0).astype(int)
        _df = df
    return _df


def categories() -> list:
    """Όλα τα cat_slug με πλήθος προϊόντων, φθίνοντα."""
    df = _load()
    vc = df["cat_slug"].value_counts()
    return [{"cat_slug": k, "n": int(v)} for k, v in vc.items()]


def stats(cat_slug: str) -> dict:
    """Στατιστικά μιας κατηγορίας. insufficient_data αν n < 10."""
    df = _load()
    sub = df[df["cat_slug"] == cat_slug]
    if len(sub) == 0:
        return {"status": "not_found", "cat_slug": cat_slug}
    prices = sub["price"].dropna()
    if len(prices) < 10:
        return {"status": "insufficient_data", "cat_slug": cat_slug, "n": int(len(sub))}

    brands = sub["brand_guess"].dropna()
    top = brands.value_counts().head(5)
    rated = sub[sub["reviews"] >= 10]

    edges = np.quantile(prices, [0, 0.2, 0.4, 0.6, 0.8, 1.0])
    buckets = []
    for i in range(5):
        lo, hi = float(edges[i]), float(edges[i + 1])
        inb = prices[(prices >= lo) & (prices <= hi if i == 4 else prices < hi)]
        buckets.append({"from": round(lo, 2), "to": round(hi, 2), "n": int(len(inb))})

    return {
        "status": "ok",
        "cat_slug": cat_slug,
        "n_products": int(len(sub)),
        "price_median": round(float(prices.median()), 2),
        "price_p25": round(float(np.percentile(prices, 25)), 2),
        "price_p75": round(float(np.percentile(prices, 75)), 2),
        "n_brands": int(brands.nunique()),
        "top_brands": [{"brand": b, "n": int(n)} for b, n in top.items()],
        "rating_mean": round(float(rated["rating"].mean()), 2) if len(rated) else None,
        "n_with_reviews": int(len(rated)),
        "price_buckets": buckets,
    }


def position(cat_slug: str, price: float) -> dict:
    """Σε ποιο εκατοστημόριο της κατηγορίας πέφτει μια τιμή."""
    df = _load()
    prices = df.loc[df["cat_slug"] == cat_slug, "price"].dropna()
    if len(prices) < 10:
        return {"status": "insufficient_data", "cat_slug": cat_slug, "n": int(len(prices))}
    pct = float((prices < price).mean() * 100)
    return {
        "status": "ok",
        "cat_slug": cat_slug,
        "price": float(price),
        "percentile": round(pct, 1),
        "median": round(float(prices.median()), 2),
        "cheaper_than_pct": round(100 - pct, 1),
        "n_products": int(len(prices)),
    }


if __name__ == "__main__":
    import argparse, json
    ap = argparse.ArgumentParser()
    ap.add_argument("--cat", required=True)
    ap.add_argument("--price", type=float)
    a = ap.parse_args()
    out = position(a.cat, a.price) if a.price is not None else stats(a.cat)
    print(json.dumps(out, ensure_ascii=False, indent=2))
