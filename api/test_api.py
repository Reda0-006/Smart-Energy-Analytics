#!/usr/bin/env python3
"""
Smart Energy Analytics - Test de validation des Endpoints FastAPI
Filière IAD - Reda Saadoune & Anass Lahmar
"""

import sys
from fastapi.testclient import TestClient
from main import app

def test_endpoints():
    client = TestClient(app)
    
    print("=" * 70)
    print(" TEST DES ENDPOINTS DE L'API REST FASTAPI (SERVING LAYER)")
    print("=" * 70)

    # 1. Root / Healthcheck
    resp = client.get("/")
    assert resp.status_code == 200, f"Erreur Root: {resp.status_code}"
    print(f"✓ GET / -> HTTP 200 : {resp.json()['project']} (v{resp.json()['version']})")

    # 2. KPIs Overview
    resp = client.get("/api/kpis")
    assert resp.status_code == 200, f"Erreur KPIs: {resp.status_code}"
    data = resp.json()
    print(f"✓ GET /api/kpis -> HTTP 200 : {data['total_meters']} compteurs, {data['active_anomalies_count']} anomalie(s)")

    # 3. List Meters
    resp = client.get("/api/meters?limit=5")
    assert resp.status_code == 200, f"Erreur Meters: {resp.status_code}"
    meters = resp.json()
    assert len(meters) == 5
    print(f"✓ GET /api/meters?limit=5 -> HTTP 200 : Échantillon [{', '.join([m['client_id'] for m in meters])}]")

    # 4. Meter Details
    resp = client.get("/api/meters/MT_001")
    assert resp.status_code == 200, f"Erreur Meter Detail: {resp.status_code}"
    m1 = resp.json()
    print(f"✓ GET /api/meters/MT_001 -> HTTP 200 : Type '{m1['client_type']}', Seuil {m1['alert_threshold_kw']} kW")

    # 5. List Anomalies
    resp = client.get("/api/anomalies")
    assert resp.status_code == 200, f"Erreur Anomalies: {resp.status_code}"
    anoms = resp.json()
    print(f"✓ GET /api/anomalies -> HTTP 200 : {len(anoms)} alerte(s) récupérée(s)")

    # 6. ML Predictions
    resp = client.get("/api/predictions/MT_001?limit=5")
    assert resp.status_code == 200, f"Erreur Predictions: {resp.status_code}"
    preds = resp.json()
    assert len(preds) > 0
    print(f"✓ GET /api/predictions/MT_001 -> HTTP 200 : {len(preds)} prédictions Spark MLlib récupérées")

    # 7. Weather
    resp = client.get("/api/weather/current")
    assert resp.status_code == 200, f"Erreur Weather: {resp.status_code}"
    w = resp.json()
    print(f"✓ GET /api/weather/current -> HTTP 200 : {w['city']} ({w['temperature_c']}°C)")

    # 8. ML Metrics & What-If
    resp = client.get("/api/ml/metrics")
    assert resp.status_code == 200, f"Erreur ML Metrics: {resp.status_code}"
    resp = client.post("/api/ml/whatif", json={"client_id": "MT_001", "temperature_c": 32.0, "hour": 14})
    assert resp.status_code == 200, f"Erreur What-If: {resp.status_code}"
    print(f"✓ ML Metrics & What-If -> HTTP 200 : Projection {resp.json()['projected_kw']} kW")

    # 9. RGPD Pseudonymize, Audit & Policy
    resp = client.post("/api/rgpd/pseudonymize", json={"client_ids": ["MT_001", "MT_002"]})
    assert resp.status_code == 200 and len(resp.json()["results"]) == 2
    resp = client.post("/api/rgpd/audit", json={"record": {"client_id": "MT_001", "user_email": "a@b.com"}})
    assert resp.status_code == 200 and resp.json()["compliant"] is False
    resp = client.get("/api/rgpd/policy")
    assert resp.status_code == 200
    print("✓ RGPD (Pseudonymize, Audit PII, Policy) -> HTTP 200")

    # 10. Simulate Anomaly & Benchmarks
    resp = client.post("/api/anomalies/simulate", json={"client_id": "MT_005", "anomaly_type": "SPIKE_SURCONSOMMATION"})
    assert resp.status_code == 200 and resp.json()["client_id"] == "MT_005"
    resp = client.get("/api/benchmarks/summary")
    assert resp.status_code == 200
    print("✓ Simulate Anomaly & Benchmarks -> HTTP 200")

    print("=" * 70)
    print(" TOUS LES TESTS DE L'API ONT RÉUSSI AVEC SUCCÈS (10/10 PASSÉS) !")
    print("=" * 70)

if __name__ == "__main__":
    test_endpoints()

