"""Build public/data/tw_learn.json, the Taiwan data behind the charts on learn.html.

Inputs (data-raw/tw-learn/, see its README for sources):
  life_table_114.csv      內政部 114 年全國簡易生命表: survivors l(x), radix 100000
  old_age_dependency.csv  國發會人口推估（中推估）扶養比, 1970-2075 (2026+ projected)
  bli_old_age_claims.csv  勞動部 勞保老年給付核付件數 by type, sex, age band

Outputs:
  survival      P(alive at age x | alive at 65), by sex
  dependency    old-age dependency ratio per year, with a projected flag
  bliAnnuity    share of 老年年金 claims by age band, by sex (all job categories summed)

Usage: python3 -I scripts/preprocess_learn.py data-raw/tw-learn public/data/tw_learn.json
"""
import csv
import json
import sys

FIRST_PROJECTED_YEAR = 2026


def rows(path):
    with open(path, encoding="utf-8") as f:
        return list(csv.DictReader(f))


def survival(path):
    data = rows(path)
    base = next(r for r in data if r["age"] == "65")
    out = []
    for r in data:
        age = int(r["age"])
        if age < 65:
            continue
        out.append({
            "age": age,
            "male": round(int(r["male_lx"]) / int(base["male_lx"]), 4),
            "female": round(int(r["female_lx"]) / int(base["female_lx"]), 4),
        })
    return out


def dependency(path):
    return [
        {"year": int(r["year"]), "oldAge": float(r["old_age"]),
         "projected": int(r["year"]) >= FIRST_PROJECTED_YEAR}
        for r in rows(path)
    ]


def bli_annuity(path):
    data = [r for r in rows(path) if r["一次判別"] == "老年年金"]
    bands = [k for k in data[0] if k.endswith("核付件數")]
    out = {}
    for sex, key in (("男", "male"), ("女", "female")):
        totals = [sum(int(r[b]) for r in data if r["性別名稱"] == sex) for b in bands]
        n = sum(totals)
        out[key] = {"total": n, "shares": [round(t / n, 4) for t in totals]}
    labels = [b.replace("核付件數", "").replace("－", "–") for b in bands]
    return {"bands": labels, **out}


def main(src, dst):
    result = {
        "survival": {"source": "內政部 114 年全國簡易生命表", "points": survival(f"{src}/life_table_114.csv"),
                     "e65": {"male": 18.77, "female": 22.90}},
        "dependency": {"source": "國家發展委員會 人口推估（中推估）", "firstProjectedYear": FIRST_PROJECTED_YEAR,
                       "points": dependency(f"{src}/old_age_dependency.csv")},
        "bliAnnuity": {"source": "勞動部 勞保老年給付趨勢分析統計表（老年年金）", **bli_annuity(f"{src}/bli_old_age_claims.csv")},
    }
    with open(dst, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
