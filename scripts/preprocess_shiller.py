"""Convert Robert Shiller's ie_data.xls into annual returns JSON.

Source: https://shillerdata.com/  (file: ie_data.xls, "Data" sheet)

For each calendar year y we use January-to-January values:
  stock real total return  = RealTRPrice[Jan y+1] / RealTRPrice[Jan y] - 1   (col J)
  bond  real total return  = RealTotalBondReturns[Jan y+1] / ...[Jan y] - 1  (col S)
  inflation                = CPI[Jan y+1] / CPI[Jan y] - 1                     (col E)
Nominal returns are rebuilt as (1 + real) * (1 + inflation) - 1.
Cash: Shiller has no short-rate series, so cash is set to 0% real
(nominal = inflation). This is a documented assumption (see README).

Usage: python3 -I scripts/preprocess_shiller.py data-raw/ie_data.xls public/data/us_shiller_annual.json
"""
import json
import math
import sys

import pandas as pd

COL_DATE, COL_CPI, COL_GS10, COL_REAL_TR, COL_REAL_BOND = 0, 4, 6, 9, 18


def main(src: str, dst: str) -> None:
    df = pd.read_excel(src, sheet_name="Data", header=None, skiprows=8)
    jan = {}
    for _, row in df.iterrows():
        d = row[COL_DATE]
        if not isinstance(d, (int, float)) or math.isnan(d):
            continue
        year = int(math.floor(d))
        month = int(round((d - year) * 100))
        if month != 1:
            continue
        vals = (row[COL_CPI], row[COL_REAL_TR], row[COL_REAL_BOND], row[COL_GS10])
        if any(pd.isna(v) for v in vals):
            continue
        jan[year] = {"cpi": float(vals[0]), "tr": float(vals[1]),
                     "bond": float(vals[2]), "gs10": float(vals[3])}

    years = []
    for y in sorted(jan):
        if y + 1 not in jan:
            continue
        a, b = jan[y], jan[y + 1]
        infl = b["cpi"] / a["cpi"] - 1
        s_real = b["tr"] / a["tr"] - 1
        b_real = b["bond"] / a["bond"] - 1
        years.append({
            "year": y,
            "stock": round((1 + s_real) * (1 + infl) - 1, 6),
            "bond": round((1 + b_real) * (1 + infl) - 1, 6),
            "cash": round(infl, 6),
            "inflation": round(infl, 6),
            "gs10": round(a["gs10"] / 100, 6),
        })

    out = {
        "id": "us",
        "name": "美國（Shiller）",
        "currency": "USD",
        "source": "Robert J. Shiller, ie_data.xls (shillerdata.com), January-to-January annual returns",
        "notes": "cash = 0% real (nominal = CPI inflation); returns are nominal",
        "firstYear": years[0]["year"],
        "lastYear": years[-1]["year"],
        "years": years,
    }
    with open(dst, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=0)
    print(f"wrote {len(years)} years {out['firstYear']}-{out['lastYear']} -> {dst}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
