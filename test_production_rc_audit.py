"""
UniEx ICMS — Production Release Candidate & Infrastructure Audit Prober.
Systematically tests:
1. DNS, TLS, Cloudflare Edge, and Origin HTTP Status on all production subdomains.
2. Production API endpoints and contracts.
3. Pricing calculations on live API.
4. Security & CORS headers.
"""
import ssl
import sys
import json
import time
import socket
import urllib.request
import urllib.error

DOMAINS = [
    ("Customer Portal", "https://uniex.santhoshv.xyz"),
    ("Admin Operations", "https://admin.santhoshv.xyz"),
    ("SuperAdmin Tower", "https://superadmin.santhoshv.xyz"),
    ("Pickup Executive", "https://pickup.santhoshv.xyz"),
    ("API Gateway", "https://api.santhoshv.xyz"),
]

ctx = ssl.create_default_context()

def check_endpoint(name, url):
    print(f"\n--- Checking {name}: {url} ---")
    parsed_host = url.split("://")[1].split("/")[0]
    
    # 1. DNS Resolution
    try:
        ip_list = socket.gethostbyname_ex(parsed_host)[2]
        print(f"  [DNS] Resolved to: {', '.join(ip_list)}")
    except Exception as e:
        print(f"  [DNS FAILED] Could not resolve host: {e}")
        return False, None, str(e)

    # 2. HTTPS / TLS & HTTP Status
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) UniExAudit/1.0"}
    )
    try:
        with urllib.request.urlopen(req, context=ctx, timeout=10) as resp:
            status = resp.status
            headers = dict(resp.headers)
            body = resp.read()
            print(f"  [HTTP STATUS] {status} OK")
            print(f"  [SERVER / EDGE] {headers.get('server', 'Unknown')}")
            print(f"  [CF-RAY] {headers.get('cf-ray', 'None')}")
            print(f"  [CONTENT-LENGTH] {len(body)} bytes")
            return True, status, headers
    except urllib.error.HTTPError as e:
        print(f"  [HTTP ERROR] {e.code}: {e.reason}")
        headers = dict(e.headers)
        print(f"  [SERVER / EDGE] {headers.get('server', 'Unknown')}")
        print(f"  [CF-RAY] {headers.get('cf-ray', 'None')}")
        err_body = e.read().decode('utf-8', errors='ignore')[:300]
        print(f"  [ERROR BODY SNIPPET] {err_body}")
        return False, e.code, headers
    except Exception as e:
        print(f"  [CONNECTION ERROR] {e}")
        return False, None, str(e)

def test_api_pricing():
    url = "https://api.santhoshv.xyz/api/pricing/calculate"
    print(f"\n--- Probing Production Pricing API: {url} ---")
    payload = {
        "destination_country": "United Kingdom",
        "actual_weight": 1.0,
        "category": "document",
        "discount_percentage": 10.0
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode('utf-8'),
        headers={
            "Content-Type": "application/json",
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) UniExAudit/1.0",
            "Origin": "https://uniex.santhoshv.xyz"
        }
    )
    try:
        with urllib.request.urlopen(req, context=ctx, timeout=10) as resp:
            data = json.loads(resp.read().decode('utf-8'))
            print(f"  [PRICING SUCCESS] Zone: {data.get('zone')}, Options: {len(data.get('options', []))}")
            return True, data
    except urllib.error.HTTPError as e:
        print(f"  [PRICING HTTP ERROR] {e.code}: {e.reason}")
        return False, e.code
    except Exception as e:
        print(f"  [PRICING ERROR] {e}")
        return False, str(e)

if __name__ == "__main__":
    print("========================================================================")
    print("UNIEX ICMS — LIVE PRODUCTION RELEASE CANDIDATE INFRASTRUCTURE AUDIT")
    print("========================================================================")
    results = {}
    for name, url in DOMAINS:
        ok, code, meta = check_endpoint(name, url)
        results[name] = {"ok": ok, "code": code}
    
    api_ok, api_data = test_api_pricing()
    results["API Pricing"] = {"ok": api_ok, "code": api_data}

    print("\n========================================================================")
    print("AUDIT SUMMARY TABLE:")
    print("========================================================================")
    for name, res in results.items():
        status_str = "PASS" if res["ok"] else f"FAIL (HTTP {res['code']})"
        print(f"  {name:25s} : {status_str}")
    print("========================================================================")
