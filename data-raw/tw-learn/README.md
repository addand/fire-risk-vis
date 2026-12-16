# Data behind the charts on learn.html

These small tables were copied from the official files below in December 2026.
The session that built them could not download the files directly, so values were
read from each source page or PDF and checked with a second, independent read
(life table) or spot checks. Re-check against the source before citing a number.

| File | Source |
|---|---|
| life_table_114.csv | 內政部 114 年全國簡易生命表 (PDF), https://www.moi.gov.tw/cl.aspx?n=2953 ; l(0) = 100000. e(65): 男 18.77、女 22.90; e(0): 全體 81.27、男 77.93、女 84.75 |
| old_age_dependency.csv | 國家發展委員會 人口推估（中推估）扶養比查詢, https://pop-proj.ndc.gov.tw/main_en/Custom_Fast_Statistics_Search.aspx?n=138&sms=0&d=H04&m=77 ; 2026 年起為推估值 |
| bli_old_age_claims.csv | 勞動部 勞保老年給付趨勢分析統計表 (data.gov.tw/dataset/13325, CSV, 2026-11 metadata update), https://apiservice.mol.gov.tw/OdService/download/A17010000J-000019-N7W ; the file does not state its reporting period |

Build: python3 -I scripts/preprocess_learn.py data-raw/tw-learn public/data/tw_learn.json
