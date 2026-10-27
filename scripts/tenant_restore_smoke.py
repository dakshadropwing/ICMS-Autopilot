#!/usr/bin/env python3
"""Application smoke check after a tenant restore: log in as one of the tenant's admins and read its data through the
real API, then compare the counts the API reports with the counts in the database. (Rehearsal note: some list endpoints return 500
on the synthetic rehearsal data because their response models reject placeholder values; the endpoints used here work.)

  python tenant_restore_smoke.py --base http://backend:8000 --email admin101@rehearsal.example --password-env SMOKE_PASSWORD \
      --expect-shipments 9 --expect-hubs 5 --other-tenant-hub-ids 17,18

Prints PASS/FAIL lines and counts only (no names, addresses or other personal data). Exit 0 only if every check passes.
The password comes from an environment variable so it never appears in the process list.
"""
import argparse
import json
import os
import sys
import urllib.error
import urllib.request


def call(base, path, token=None, body=None):
    req = urllib.request.Request(base + path, data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Content-Type": "application/json", **({"Authorization": f"Bearer {token}"} if token else {})})
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            return resp.status, json.loads(resp.read() or b"null")
    except urllib.error.HTTPError as exc:
        return exc.code, None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", required=True)
    ap.add_argument("--email", required=True)
    ap.add_argument("--password-env", required=True)
    ap.add_argument("--expect-shipments", type=int, help="/api/admin/stats total_shipments")
    ap.add_argument("--expect-hubs", type=int, help="length of /api/hubs")
    ap.add_argument("--expect-categories", type=int, help="length of /api/package-categories (tenant rows + global rows)")
    ap.add_argument("--other-tenant-hub-ids", default="", help="comma separated hub ids of other tenants that must NOT be visible")
    args = ap.parse_args()
    failed = 0

    def check(label, ok, detail=""):
        nonlocal failed
        print(("PASS " if ok else "FAIL ") + label + (f" ({detail})" if detail else ""))
        failed += 0 if ok else 1

    status, body = call(args.base, "/api/auth/login", body={"email": args.email, "password": os.environ[args.password_env]})
    check("tenant admin can sign in", status == 200 and bool(body and body.get("access_token")), f"HTTP {status}")
    if status != 200:
        sys.exit(1)
    token = body["access_token"]
    status, stats = call(args.base, "/api/admin/stats", token)
    check("dashboard statistics load", status == 200 and isinstance(stats, dict), f"HTTP {status}")
    if args.expect_shipments is not None and isinstance(stats, dict):
        check("shipment total matches the database", stats.get("total_shipments") == args.expect_shipments,
              f"api {stats.get('total_shipments')} vs db {args.expect_shipments}")
    status, hubs = call(args.base, "/api/hubs", token)
    check("hub list loads", status == 200 and isinstance(hubs, list), f"HTTP {status}")
    if isinstance(hubs, list):
        if args.expect_hubs is not None:
            check("hub count matches the database", len(hubs) == args.expect_hubs, f"api {len(hubs)} vs db {args.expect_hubs}")
        hidden = {int(x) for x in args.other_tenant_hub_ids.split(",") if x}
        check("no hub of another tenant is visible", not (hidden & {h.get("id") for h in hubs}))
    status, cats = call(args.base, "/api/package-categories", token)
    check("package categories load", status == 200 and isinstance(cats, list), f"HTTP {status}")
    if isinstance(cats, list) and args.expect_categories is not None:
        check("category count matches the database", len(cats) == args.expect_categories, f"api {len(cats)} vs db {args.expect_categories}")
    status, _ = call(args.base, "/api/wallet/balance", token)
    check("wallet balance loads", status == 200, f"HTTP {status}")
    status, _ = call(args.base, "/api/tenant/subscription", token)
    check("subscription overview loads", status == 200, f"HTTP {status}")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
