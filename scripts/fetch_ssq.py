#!/usr/bin/env python3
"""抓取双色球历史开奖数据，合并写入 data/ssq.json。

只用标准库。数据源按顺序尝试：
  1. 500.com 历史数据页（一次请求返回 2003 年至今全部期次）
  2. 中国福彩网官方接口（只取最近 100 期，用于增量补充；海外 IP 常被 403）

已有数据只增不减：新抓到的期次按期号合并进旧数据，抓取失败不会破坏旧文件。
数据没有变化时不改写文件（避免无意义的提交）。
"""
import datetime
import json
import os
import re
import sys
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "ssq.json")
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/126.0 Safari/537.36")

# 每期一行: [期号, 日期, 红1..红6, 蓝, 奖池, 一等奖注数, 一等奖单注奖金, 二等奖注数, 二等奖单注奖金, 销售额]
FIELDS = ["issue", "date", "r1", "r2", "r3", "r4", "r5", "r6", "blue",
          "pool", "n1", "p1", "n2", "p2", "sales"]


def http_get(url, headers=None, timeout=40):
    req = urllib.request.Request(url, headers={"User-Agent": UA, **(headers or {})})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def to_int(text):
    digits = re.sub(r"[^\d]", "", str(text or ""))
    return int(digits) if digits else 0


def valid(row):
    issue, date, reds, blue = row[0], row[1], row[2:8], row[8]
    return (
        2003001 <= issue <= 2099999
        and re.fullmatch(r"\d{4}-\d{2}-\d{2}", date) is not None
        and str(issue)[:4] == date[:4]
        and len(set(reds)) == 6
        and all(1 <= r <= 33 for r in reds)
        and 1 <= blue <= 16
    )


def make_row(issue, date, reds, blue, pool, n1, p1, n2, p2, sales):
    row = [issue, date, *sorted(reds), blue, pool, n1, p1, n2, p2, sales]
    return row if valid(row) else None


def fetch_500():
    url = "https://datachart.500.com/ssq/history/newinc/history.php?start=03001&end=99999"
    raw = http_get(url, {"Referer": "https://datachart.500.com/ssq/history/history.shtml"})
    try:
        html = raw.decode("utf-8")
    except UnicodeDecodeError:
        html = raw.decode("gbk", "replace")
    html = re.sub(r"<!--.*?-->", "", html, flags=re.S)
    rows = []
    for tr in re.findall(r'<tr class="t_tr1">(.*?)</tr>', html, flags=re.S):
        cells = [re.sub(r"<[^>]+>|&nbsp;", "", c).strip()
                 for c in re.findall(r"<td[^>]*>(.*?)</td>", tr, flags=re.S)]
        # 期号, 红×6, 蓝, 快乐星期天, 奖池, 一等注数, 一等奖金, 二等注数, 二等奖金, 销售额, 日期
        if len(cells) != 16 or not re.fullmatch(r"\d{5}", cells[0]):
            continue
        row = make_row(
            2000000 + int(cells[0]), cells[15],
            [to_int(c) for c in cells[1:7]], to_int(cells[7]),
            to_int(cells[9]), to_int(cells[10]), to_int(cells[11]),
            to_int(cells[12]), to_int(cells[13]), to_int(cells[14]),
        )
        if row:
            rows.append(row)
    return rows


def fetch_cwl():
    url = ("https://www.cwl.gov.cn/cwl_admin/front/cwlkj/search/kjxx/findDrawNotice"
           "?name=ssq&issueCount=100&pageNo=1&pageSize=100&systemType=PC")
    raw = http_get(url, {"Referer": "https://www.cwl.gov.cn/ygkj/wqkjgg/ssq/",
                         "Accept": "application/json"})
    rows = []
    for item in json.loads(raw.decode("utf-8")).get("result") or []:
        grades = {str(g.get("type")): g for g in item.get("prizegrades") or []}
        g1, g2 = grades.get("1", {}), grades.get("2", {})
        row = make_row(
            to_int(item.get("code")), str(item.get("date", ""))[:10],
            [to_int(x) for x in str(item.get("red", "")).split(",")], to_int(item.get("blue")),
            to_int(item.get("poolmoney")), to_int(g1.get("typenum")), to_int(g1.get("typemoney")),
            to_int(g2.get("typenum")), to_int(g2.get("typemoney")), to_int(item.get("sales")),
        )
        if row:
            rows.append(row)
    return rows


def load_existing():
    try:
        with open(OUT, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def main():
    old = load_existing()
    merged = {row[0]: row for row in old.get("draws", [])}
    old_count = len(merged)
    old_snapshot = json.dumps(sorted(merged.values()))

    used = []
    for name, fn, enough in (("500.com", fetch_500, 1000), ("cwl.gov.cn", fetch_cwl, 1)):
        try:
            rows = fn()
        except Exception as exc:  # 网络/解析错误：换下一个数据源
            print(f"[{name}] 失败: {exc!r}", file=sys.stderr)
            continue
        if len(rows) < enough:
            print(f"[{name}] 只解析到 {len(rows)} 期，视为失败", file=sys.stderr)
            continue
        print(f"[{name}] 解析到 {len(rows)} 期")
        for row in rows:
            # 开奖当晚派奖数据可能还没出（全是 0），不要用它覆盖已有的完整记录
            prev = merged.get(row[0])
            if prev and sum(prev[9:]) > 0 and sum(row[9:]) == 0:
                continue
            merged[row[0]] = row
        used.append(name)
        break

    if not used:
        print("所有数据源都失败了，保留原有数据。", file=sys.stderr)
        return 1

    draws = sorted(merged.values())
    if len(draws) < old_count or len(draws) < 1000 and old_count == 0:
        print(f"数据量异常（{len(draws)} 期，原有 {old_count} 期），放弃写入。", file=sys.stderr)
        return 1
    dates = [d[1] for d in draws]
    if dates != sorted(dates):
        print("期号与日期顺序不一致，放弃写入。", file=sys.stderr)
        return 1

    if json.dumps(draws) == old_snapshot:
        print(f"没有新数据。最新一期 {draws[-1][0]}（{draws[-1][1]}），共 {len(draws)} 期。")
        return 0

    now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    body = ",\n".join(json.dumps(d, separators=(",", ":")) for d in draws)
    head = json.dumps({"updated": now, "source": used[0], "count": len(draws), "fields": FIELDS},
                      ensure_ascii=False, separators=(",", ":"))
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        f.write(head[:-1] + ',"draws":[\n' + body + "\n]}\n")
    print(f"已写入 {len(draws)} 期（新增 {len(draws) - old_count} 期），最新一期 {draws[-1][0]}（{draws[-1][1]}）。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
