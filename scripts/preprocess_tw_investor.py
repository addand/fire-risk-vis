"""Build public/data/tw_investor_annual.json: what a Taiwan investor earns, in NTD.

Four assets, all nominal NTD returns for calendar year y (December y-1 -> December y):
  usStock   US stocks (S&P Composite, dividends reinvested), unhedged:
            (1 + USD total return) x (1 + change in NTD per USD) - 1
  twStock   TAIEX with dividends (from tw_annual.json, see preprocess_taiwan.py)
  usBond    US 10-year Treasury total return, unhedged, same conversion
  cash      NTD 1-year deposit rate (from tw_annual.json)
  inflation Taiwan CPI December / December (from tw_annual.json)

Extra fields used by the model:
  usDivYield   dividends paid during the year / price at the start (Shiller D[Dec y] / P[Dec y-1]).
               A Taiwan resident holding US-listed ETFs (複委託) has 30% of this withheld;
               the withholding is applied in the model (src/domain/withholding.js), not here.
  usBondYield  10-year yield at the start of the year (the coupon income), same treatment.
  fx, fxChange NTD per USD (December monthly average) and its change over the year.

Sources:
  data-raw/ie_data.xls                Robert J. Shiller, shillerdata.com (monthly)
  data-raw/tw-fx/cbc_fx_monthly_*.xls 中央銀行 新臺幣對美元匯率 月資料 (monthly averages of the
                                      interbank closing rate; 1960-2001 and 2002-now files)
  public/data/tw_annual.json          output of preprocess_taiwan.py

December monthly averages are used on both the US side (Shiller prices are monthly
averages) and for the exchange rate, so both sides are measured the same way.
Before 1979 the NTD was pegged (40, then 38 from 1973, 36 from 1978), so the exchange
rate risk of those years is understated.

Usage: python -I scripts/preprocess_tw_investor.py data-raw public/data/tw_annual.json public/data/tw_investor_annual.json
"""
import json
import math
import sys

import warnings

import pandas as pd

warnings.filterwarnings("ignore", message=".*xlrd.*")

# Shiller "Data" sheet columns
COL_DATE, COL_P, COL_D, COL_CPI, COL_GS10, COL_REAL_TR, COL_REAL_BOND = 0, 1, 2, 4, 6, 9, 18


def shiller_december(path):
    df = pd.read_excel(path, sheet_name="Data", header=None, skiprows=8)
    out = {}
    for _, row in df.iterrows():
        d = row[COL_DATE]
        if not isinstance(d, (int, float)) or math.isnan(d):
            continue
        year = int(math.floor(d))
        month = int(round((d - year) * 100))
        if month != 12:
            continue
        vals = [row[c] for c in (COL_P, COL_D, COL_CPI, COL_GS10, COL_REAL_TR, COL_REAL_BOND)]
        if any(pd.isna(v) for v in vals):
            continue
        p, dv, cpi, gs10, tr, bond = (float(v) for v in vals)
        out[year] = {"p": p, "d": dv, "cpi": cpi, "gs10": gs10 / 100, "tr": tr, "bond": bond}
    return out


def cbc_december_fx(paths):
    """NTD per USD, December monthly average, from the CBC monthly files (column 2 = NTD/USD)."""
    out = {}
    for path in paths:
        df = pd.read_excel(path, header=None)
        for _, row in df.iterrows():
            ts, v = row[1], row[2]
            if hasattr(ts, "month") and ts.month == 12 and isinstance(v, (int, float)) and not math.isnan(v):
                out[ts.year] = float(v)
    return out


def main(raw, tw_json, dst):
    us = shiller_december(f"{raw}/ie_data.xls")
    fx = cbc_december_fx([f"{raw}/tw-fx/cbc_fx_monthly_1960_2001.xls", f"{raw}/tw-fx/cbc_fx_monthly_2002_now.xls"])
    with open(tw_json, encoding="utf-8") as f:
        tw = json.load(f)

    years = []
    for m in tw["years"]:
        y = m["year"]
        if not all(k in us for k in (y - 1, y)) or not all(k in fx for k in (y - 1, y)):
            continue
        a, b = us[y - 1], us[y]
        us_infl = b["cpi"] / a["cpi"] - 1
        stock_usd = (b["tr"] / a["tr"]) * (1 + us_infl) - 1
        bond_usd = (b["bond"] / a["bond"]) * (1 + us_infl) - 1
        fx_change = fx[y] / fx[y - 1] - 1
        years.append({
            "year": y,
            "usStock": round((1 + stock_usd) * (1 + fx_change) - 1, 6),
            "twStock": m["stock"],
            "usBond": round((1 + bond_usd) * (1 + fx_change) - 1, 6),
            "cash": m["cash"],
            "inflation": m["inflation"],
            "usStockUsd": round(stock_usd, 6),
            "usBondUsd": round(bond_usd, 6),
            "usInflation": round(us_infl, 6),
            "usDivYield": round(b["d"] / a["p"], 6),
            "usBondYield": round(a["gs10"], 6),
            "fx": round(fx[y], 4),
            "fxChange": round(fx_change, 6),
            "twDividend": m["dividend"],
        })

    def geo_real(key):
        s = sum(math.log((1 + r[key]) / (1 + r["inflation"])) for r in years)
        return math.exp(s / len(years)) - 1

    out = {
        "id": "tw",
        "name": "台灣投資人（美股、台股、美債、台幣定存）",
        "currency": "TWD",
        "source": "Robert J. Shiller ie_data.xls; 中央銀行 新臺幣對美元匯率; TWSE TAIEX & 報酬指數; 中央銀行利率; 主計總處 CPI",
        "notes": (
            "All returns nominal NTD, December to December. US assets unhedged: USD return x NTD/USD change "
            "(CBC December monthly average; pegged before 1979). US dividends and bond coupons are gross here; "
            "the 30% US withholding for 複委託 is applied by the model. Taiwan stock dividends before 2003 are assumed "
            "(see tw_annual.json)."
        ),
        "assumedDividendYield": tw.get("assumedDividendYield"),
        "firstYear": years[0]["year"],
        "lastYear": years[-1]["year"],
        "years": years,
    }
    with open(dst, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=0)
    print(f"wrote {len(years)} years {out['firstYear']}-{out['lastYear']} -> {dst}")
    for k in ("usStock", "twStock", "usBond", "cash"):
        print(f"  {k:8s} real NTD geometric mean {geo_real(k) * 100:6.2f}%")
    print(f"  fx {years[0]['fx']} -> {years[-1]['fx']}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], sys.argv[3])
