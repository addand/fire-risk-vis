"""Build public/data/tw_annual.json from official Taiwan sources.

Inputs (data-raw/tw/):
  taiex_yearend.csv       TAIEX (發行量加權股價指數) year-end close.
                          2003-2025 from TWSE MI_5MINS_HIST (December data);
                          earlier years from the Wikipedia TAIEX annual table,
                          which matches TWSE for every overlapping year.
  taiex_tr_yearend.csv    TAIEX Total Return Index (發行量加權股價報酬指數, TWSE MFI94U)
                          year-end close, 2003+ (base 2002-12-31 = TAIEX close).
  cbc_rates_yearend.csv   CBC 一年期存款牌告利率 and 十年期公債次級市場利率 (year-end),
                          from cbc.gov.tw/public/data/economic/statistics/key/interest-y.pdf
  dgbas_cpispl.xls        DGBAS 消費者物價指數銜接表 (monthly, 1959+)

Annual returns for calendar year y (December y-1 -> December y):
  stock     price return x dividend factor. Dividend factor = TR return / price return
            where the TR index exists. Years whose TR year-end is missing spread the
            multi-year factor evenly. Before 2003 there is no official total return
            index, so the geometric mean 2003-2025 dividend factor is applied (assumption).
  bond      10-year government bond (1995+): par bond bought at last year's yield,
            repriced with 9 years left at this year's yield. Before 1995 the 1-year
            deposit rate is used as the bond proxy (flagged per year).
  cash      1-year deposit rate set at the end of the previous year.
  inflation CPI December / December.

Usage: python3 -I scripts/preprocess_taiwan.py data-raw/tw public/data/tw_annual.json
"""
import csv
import json
import math
import sys

import pandas as pd

FIRST_YEAR = 1975


def read_csv(path, col):
    with open(path, encoding="utf-8") as f:
        return {int(r["year"]): (float(r[col]) if r[col] else None) for r in csv.DictReader(f)}


def dec_cpi(path):
    df = pd.read_excel(path, sheet_name="CPI", header=None)
    out = {}
    for _, row in df.iterrows():
        roc = row[0]
        if isinstance(roc, (int, float)) and not math.isnan(roc) and not pd.isna(row[12]):
            out[int(roc) + 1911] = float(row[12])
    return out


def bond_return(y0, y1, n=10):
    """Par bond with coupon y0 bought at y0, sold one year later at yield y1 with n-1 years left."""
    if y1 == 0:
        price = y0 * (n - 1) + 1
    else:
        price = y0 * (1 - (1 + y1) ** -(n - 1)) / y1 + (1 + y1) ** -(n - 1)
    return price - 1 + y0


def main(src, dst):
    px = read_csv(f"{src}/taiex_yearend.csv", "close")
    tr = read_csv(f"{src}/taiex_tr_yearend.csv", "close")
    deposit = read_csv(f"{src}/cbc_rates_yearend.csv", "deposit_1y_pct")
    gov10 = read_csv(f"{src}/cbc_rates_yearend.csv", "gov_bond_10y_pct")
    cpi = dec_cpi(f"{src}/dgbas_cpispl.xls")
    last = max(y for y in px if y in cpi)

    # dividend factor per year where TR exists; spread gaps evenly
    tr_years = sorted(tr)
    div = {}
    for a, b in zip(tr_years, tr_years[1:]):
        f = (tr[b] / tr[a]) / (px[b] / px[a])
        per = f ** (1 / (b - a))
        for y in range(a + 1, b + 1):
            div[y] = (per, b - a > 1)
    mean_div = math.exp(sum(math.log(v[0]) for v in div.values()) / len(div))

    years = []
    for y in range(FIRST_YEAR, last + 1):
        price_ret = px[y] / px[y - 1] - 1
        factor, interpolated = div.get(y, (mean_div, None))
        stock = (1 + price_ret) * factor - 1
        infl = cpi[y] / cpi[y - 1] - 1
        # 1-year deposit rate starts at end-1975; 1975 uses its own year-end rate
        cash = (deposit[y - 1] if deposit.get(y - 1) is not None else deposit[y]) / 100
        if gov10.get(y - 1) is not None and gov10.get(y) is not None:
            bond = bond_return(gov10[y - 1] / 100, gov10[y] / 100)
            bond_src = "gov10y"
        else:
            bond = cash
            bond_src = "deposit1y"
        years.append({
            "year": y,
            "stock": round(stock, 6),
            "bond": round(bond, 6),
            "cash": round(cash, 6),
            "inflation": round(infl, 6),
            "dividend": "assumed" if interpolated is None else ("interpolated" if interpolated else "official"),
            "bondSource": bond_src,
        })

    out = {
        "id": "tw",
        "name": "台灣（TAIEX）",
        "currency": "TWD",
        "source": "TWSE TAIEX & TAIEX Total Return Index; CBC interest rates; DGBAS CPI",
        "notes": (
            f"Stock = TAIEX price return x dividend factor; before 2003 the 2003-{last} "
            f"geometric-mean dividend factor ({(mean_div - 1) * 100:.2f}%/yr) is assumed. "
            "Bond = 10Y government bond from 1995; 1-year deposit rate before that. "
            "Cash = 1-year deposit rate. Inflation = DGBAS CPI Dec/Dec."
        ),
        "assumedDividendYield": round(mean_div - 1, 6),
        "firstYear": years[0]["year"],
        "lastYear": years[-1]["year"],
        "years": years,
    }
    with open(dst, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=0)
    print(f"wrote {len(years)} years {out['firstYear']}-{out['lastYear']} -> {dst}; assumed dividend {(mean_div-1)*100:.2f}%")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
