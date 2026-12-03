"""Pull the Fitbit sleep logs out of LifeSnaps' MongoDB dump (fitbit.bson, ~9.7 GB).

The daily CSV only has stage ratios relative to a 30-day average and no bed/wake times,
so the full sleep logs (same shape as PMData's sleep.json) come from the dump. One pass,
reading document by document; only documents whose type is "sleep" are decoded.

    pipeline/.venv/bin/python pipeline/extract_lifesnaps_sleep.py [datasets_dir]

Writes datasets/lifesnaps/sleep_by_user.json: {user id: [sleep log, ...]}.
Needs the `bson` module from pymongo (python3 -m venv pipeline/.venv &&
pipeline/.venv/bin/pip install pymongo).
"""

import json
import os
import struct
import sys
from collections import Counter, defaultdict
from datetime import datetime

import bson

TYPE_KEY = b"\x02type\x00"


def doc_type(body):
    i = body.find(TYPE_KEY)
    if i < 0:
        return None
    j = i + len(TYPE_KEY)
    length = struct.unpack("<i", body[j : j + 4])[0]
    return body[j + 4 : j + 4 + length - 1].decode("utf-8", "replace")


def plain(value):
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, dict):
        return {k: plain(v) for k, v in value.items()}
    if isinstance(value, list):
        return [plain(v) for v in value]
    if isinstance(value, (str, int, float, bool)) or value is None:
        return value
    return str(value)


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    root = sys.argv[1] if len(sys.argv) > 1 else os.path.join(here, "..", "datasets")
    dump = os.path.join(root, "lifesnaps", "rais_anonymized", "mongo_rais_anonymized", "fitbit.bson")
    out = os.path.join(root, "lifesnaps", "sleep_by_user.json")

    by_user = defaultdict(list)
    types = Counter()
    total = os.path.getsize(dump)
    with open(dump, "rb") as f:
        read = 0
        next_report = 0
        while True:
            head = f.read(4)
            if len(head) < 4:
                break
            size = struct.unpack("<i", head)[0]
            body = head + f.read(size - 4)
            read += size
            kind = doc_type(body)
            types[kind] += 1
            if kind == "sleep":
                doc = bson.decode(body)
                by_user[str(doc.get("id"))].append(plain(doc.get("data", {})))
            if read >= next_report:
                print(f"{read / total:5.0%}  sleep logs so far: {sum(map(len, by_user.values()))}", flush=True)
                next_report += total // 20

    with open(out, "w", encoding="utf-8") as f:
        json.dump(by_user, f)
    print("document types:", dict(types.most_common(12)))
    print(f"{len(by_user)} users, {sum(map(len, by_user.values()))} sleep logs -> {out}")


if __name__ == "__main__":
    main()
