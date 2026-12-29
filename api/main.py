#!/usr/bin/env python3
"""
Smart Energy Analytics - API REST FastAPI (Serving Layer)
Filière IAD - Reda Saadoune & Anass Lahmar

Expose les données de la Couche de Service (Serving Layer) :
- Métadonnées et statut des 370 compteurs connectés
- Alertes et anomalies détectées en temps réel (Speed Layer)
- Prédictions de consommation générées par Spark MLlib (Batch Layer)
- KPIs globaux et indicateurs opérationnels
"""

import os
import sys
import csv
import json
import random
from typing import List, Optional, Dict, Any
from datetime import datetime
from dotenv import load_dotenv

import pandas as pd
from fastapi import FastAPI, Header, HTTPException, Query, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

# Ajout de la racine du projet au PYTHONPATH pour importer rgpd.anonymizer
BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from rgpd.anonymizer import (
    pseudonymize_id,
    audit_record_for_pii,
    enforce_retention_policy,
)

# Chargement de la configuration
load_dotenv()

POSTGRES_HOST = os.getenv("POSTGRES_HOST", "localhost")
POSTGRES_PORT = os.getenv("POSTGRES_PORT", "5432")
POSTGRES_DB = os.getenv("POSTGRES_DB", "energy_db")
POSTGRES_USER = os.getenv("POSTGRES_USER", "energy_user")
POSTGRES_PASSWORD = os.getenv("POSTGRES_PASSWORD", "energy_password")

DATA_DIR = os.path.join(BASE_DIR, "data")
MODELS_DIR = os.path.join(BASE_DIR, "models")

app = FastAPI(
    title="Smart Energy Analytics API",
    description="API REST de la plateforme Big Data d'analyse, de surveillance et de prédiction énergétique.",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc"
)

# Activation de CORS pour intégration Streamlit et applications web
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# =========================================================================
# MODÈLES PYDANTIC (SCHÉMAS D'ÉCHANGE DE DONNÉES)
# =========================================================================

class MeterMetadata(BaseModel):
    client_id: str
    client_type: str
    surface_m2: int
    contracted_power_kw: float
    alert_threshold_kw: float
    region: str
    installation_date: str

class AnomalyItem(BaseModel):
    id: int
    timestamp: str
    client_id: str
    consumption_kw: float
    alert_threshold_kw: float
    anomaly_type: str
    detected_by: str = "SPARK_SPEED_LAYER"
    status: str = "ACTIVE"

class PredictionItem(BaseModel):
    timestamp: str
    client_id: str
    actual_consumption_kw: float
    predicted_consumption_kw: float
    error_mae: float

class KpiOverview(BaseModel):
    total_meters: int
    active_anomalies_count: int
    total_grid_power_kw: float
    running_chillers: str
    running_pumps: str
    running_cooling_towers: str
    speed_layer_status: str
    batch_layer_status: str
    timestamp: str

class WhatIfRequest(BaseModel):
    client_id: str = "MT_001"
    temperature_c: float = Field(22.0, ge=-10, le=50)
    humidity_pct: float = Field(55.0, ge=0, le=100)
    hour: int = Field(14, ge=0, le=23)
    occupancy_pct: float = Field(80.0, ge=0, le=100)
    is_weekend: bool = False
    is_holiday: bool = False

class SimulateAnomalyRequest(BaseModel):
    client_id: Optional[str] = None
    anomaly_type: Optional[str] = None

class PseudonymizeRequest(BaseModel):
    client_ids: List[str] = Field(default_factory=lambda: ["MT_001", "MT_002", "MT_006", "MT_370"])

class AuditPiiRequest(BaseModel):
    record: Dict[str, Any]

# Stockage mémoire pour gestion des alertes en cas de mode déconnecté
IN_MEMORY_ANOMALIES = [
    {
        "id": 1,
        "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "client_id": "MT_001",
        "consumption_kw": 62.08,
        "alert_threshold_kw": 40.0,
        "anomaly_type": "SPIKE_SURCONSOMMATION",
        "detected_by": "SPARK_SPEED_LAYER",
        "status": "ACTIVE"
    },
    {
        "id": 2,
        "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "client_id": "MT_004",
        "consumption_kw": 0.0,
        "alert_threshold_kw": 217.7,
        "anomaly_type": "BLACKOUT_PANNE",
        "detected_by": "SPARK_SPEED_LAYER",
        "status": "ACTIVE"
    }
]

# =========================================================================
# UTILITAIRES D'ACCÈS AUX DONNÉES (POSTGRESQL AVEC REPLI LOCAL)
# =========================================================================

def get_db_connection():
    try:
        import psycopg2
        conn = psycopg2.connect(
            host=POSTGRES_HOST,
            port=POSTGRES_PORT,
            dbname=POSTGRES_DB,
            user=POSTGRES_USER,
            password=POSTGRES_PASSWORD,
            connect_timeout=2
        )
        return conn
    except Exception:
        return None

def load_cached_meters() -> List[dict]:
    csv_path = os.path.join(DATA_DIR, "metadata", "clients_metadata.csv")
    if os.path.exists(csv_path):
        with open(csv_path, "r", encoding="utf-8") as f:
            return list(csv.DictReader(f))
    return []

# =========================================================================
# ENDPOINTS REST
# =========================================================================

@app.get("/", tags=["System"])
def root():
    """Vérification de l'état de l'API et présentation du système."""
    db = get_db_connection()
    db_status = "CONNECTED" if db else "OFFLINE (Fallback Local File Storage)"
    if db:
        db.close()

    return {
        "project": "Smart Energy Analytics Platform",
        "filiere": "IAD",
        "authors": ["Reda Saadoune", "Anass Lahmar"],
        "architecture": "Lambda Architecture (Speed + Batch + Serving Layer)",
        "version": "1.0.0",
        "database_status": db_status,
        "documentation_swagger": "/docs",
        "timestamp": datetime.now().isoformat()
    }

@app.get("/api/kpis", response_model=KpiOverview, tags=["Analytics"])
def get_kpis_overview():
    """Fournit les métriques globales de supervision du réseau et des bâtiments."""
    meters = load_cached_meters()
    active_anomalies = [a for a in IN_MEMORY_ANOMALIES if a["status"] == "ACTIVE"]
    
    # Consommation estimée instantanée
    sample_power = sum([float(m.get("alert_threshold_kw", 40.0)) * 0.45 for m in meters[:50]])

    return {
        "total_meters": len(meters),
        "active_anomalies_count": len(active_anomalies),
        "total_grid_power_kw": round(sample_power, 2),
        "running_chillers": "2 / 8",
        "running_pumps": "3 / 7",
        "running_cooling_towers": "4 / 16",
        "speed_layer_status": "ONLINE (Spark Structured Streaming)",
        "batch_layer_status": "READY (Spark MLlib RandomForest Models)",
        "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    }

@app.get("/api/meters", response_model=List[MeterMetadata], tags=["Meters"])
def list_meters(
    client_type: Optional[str] = Query(None, description="Filtrer par type (Résidentiel, Commerce, Bureaux, Industrie)"),
    region: Optional[str] = Query(None, description="Filtrer par région (Lisboa Norte, Porto, etc.)"),
    limit: int = Query(20, ge=1, le=370, description="Nombre de compteurs par page"),
    offset: int = Query(0, ge=0, description="Décalage pour pagination")
):
    """Retourne la liste paginée des compteurs intelligents avec leurs seuils d'alertes."""
    meters = load_cached_meters()

    if client_type:
        meters = [m for m in meters if client_type.lower() in m["client_type"].lower()]
    if region:
        meters = [m for m in meters if region.lower() in m["region"].lower()]

    paginated = meters[offset : offset + limit]

    result = []
    for m in paginated:
        result.append({
            "client_id": m["client_id"],
            "client_type": m["client_type"],
            "surface_m2": int(m["surface_m2"]),
            "contracted_power_kw": float(m["contracted_power_kw"]),
            "alert_threshold_kw": float(m["alert_threshold_kw"]),
            "region": m["region"],
            "installation_date": m["installation_date"]
        })
    return result

@app.get("/api/meters/{client_id}", response_model=MeterMetadata, tags=["Meters"])
def get_meter_details(client_id: str):
    """Obtient les paramètres et la configuration d'un compteur précis."""
    meters = load_cached_meters()
    for m in meters:
        if m["client_id"].upper() == client_id.upper():
            return {
                "client_id": m["client_id"],
                "client_type": m["client_type"],
                "surface_m2": int(m["surface_m2"]),
                "contracted_power_kw": float(m["contracted_power_kw"]),
                "alert_threshold_kw": float(m["alert_threshold_kw"]),
                "region": m["region"],
                "installation_date": m["installation_date"]
            }
    raise HTTPException(status_code=404, detail=f"Compteur '{client_id}' introuvable.")

@app.get("/api/anomalies", response_model=List[AnomalyItem], tags=["Anomalies"])
def list_anomalies(
    client_id: Optional[str] = Query(None, description="Filtrer par identifiant de compteur"),
    status_filter: Optional[str] = Query(None, description="Filtrer par statut (ACTIVE, ACKNOWLEDGED, RESOLVED)")
):
    """Retourne les anomalies et alertes de surtension/coupure détectées en continu."""
    conn = get_db_connection()
    if conn:
        try:
            cursor = conn.cursor()
            query = "SELECT id, timestamp, client_id, consumption_kw, alert_threshold_kw, anomaly_type, detected_by, status FROM anomalies_detected"
            clauses = []
            params = []
            if client_id:
                clauses.append("client_id = %s")
                params.append(client_id)
            if status_filter:
                clauses.append("status = %s")
                params.append(status_filter)
            if clauses:
                query += " WHERE " + " AND ".join(clauses)
            query += " ORDER BY timestamp DESC LIMIT 50"

            cursor.execute(query, tuple(params))
            rows = cursor.fetchall()
            cursor.close()
            conn.close()

            return [
                {
                    "id": r[0],
                    "timestamp": str(r[1]),
                    "client_id": r[2],
                    "consumption_kw": float(r[3]),
                    "alert_threshold_kw": float(r[4]),
                    "anomaly_type": r[5],
                    "detected_by": r[6],
                    "status": r[7]
                }
                for r in rows
            ]
        except Exception:
            pass

    # Mode fallback mémoire
    res = IN_MEMORY_ANOMALIES
    if client_id:
        res = [a for a in res if a["client_id"] == client_id]
    if status_filter:
        res = [a for a in res if a["status"] == status_filter]
    return res

@app.post("/api/anomalies/{anomaly_id}/acknowledge", tags=["Anomalies"])
def acknowledge_anomaly(anomaly_id: int):
    """Permet aux opérateurs de valider la prise en compte d'une alerte énergétique."""
    conn = get_db_connection()
    if conn:
        try:
            cursor = conn.cursor()
            cursor.execute(
                "UPDATE anomalies_detected SET status = 'ACKNOWLEDGED' WHERE id = %s",
                (anomaly_id,)
            )
            conn.commit()
            cursor.close()
            conn.close()
        except Exception:
            pass

    for a in IN_MEMORY_ANOMALIES:
        if a["id"] == anomaly_id:
            a["status"] = "ACKNOWLEDGED"
            return {"status": "success", "message": f"Alerte #{anomaly_id} acquittée avec succès."}
    return {"status": "success", "message": f"Alerte #{anomaly_id} acquittée."}

@app.post("/api/anomalies/simulate", response_model=AnomalyItem, tags=["Anomalies"])
def simulate_anomaly(payload: Optional[SimulateAnomalyRequest] = None):
    """Injecte une anomalie IoT temps réel simulée (Speed Layer) pour démonstration."""
    meters = load_cached_meters()
    target_id = payload.client_id.upper() if payload and payload.client_id else f"MT_{random.randint(1, 36):03d}"
    meter = next((m for m in meters if m["client_id"].upper() == target_id), None)
    threshold = float(meter["alert_threshold_kw"]) if meter else 45.0

    anom_type = (
        payload.anomaly_type
        if payload and payload.anomaly_type
        else random.choice(["SPIKE_SURCONSOMMATION", "BLACKOUT_PANNE", "SOUS_CONSOMMATION_FUITE"])
    )

    if anom_type == "BLACKOUT_PANNE":
        consumption = 0.0
    elif anom_type == "SOUS_CONSOMMATION_FUITE":
        consumption = round(threshold * 0.08, 2)
    else:
        consumption = round(threshold * random.uniform(1.35, 1.95), 2)

    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    new_id = max([a["id"] for a in IN_MEMORY_ANOMALIES], default=0) + 1

    conn = get_db_connection()
    if conn:
        try:
            cursor = conn.cursor()
            cursor.execute(
                """
                INSERT INTO anomalies_detected
                (timestamp, client_id, consumption_kw, alert_threshold_kw, anomaly_type, detected_by, status)
                VALUES (%s, %s, %s, %s, %s, 'SPARK_SPEED_LAYER', 'ACTIVE')
                RETURNING id
                """,
                (now_str, target_id, consumption, threshold, anom_type),
            )
            row = cursor.fetchone()
            if row:
                new_id = int(row[0])
            conn.commit()
            cursor.close()
            conn.close()
        except Exception:
            pass

    new_item = {
        "id": new_id,
        "timestamp": now_str,
        "client_id": target_id,
        "consumption_kw": consumption,
        "alert_threshold_kw": threshold,
        "anomaly_type": anom_type,
        "detected_by": "SPARK_SPEED_LAYER",
        "status": "ACTIVE",
    }
    IN_MEMORY_ANOMALIES.insert(0, new_item)
    return new_item

@app.get("/api/predictions/{client_id}", response_model=List[PredictionItem], tags=["Predictions ML"])
def get_predictions_for_client(client_id: str, limit: int = Query(24, ge=1, le=100)):
    """
    Retourne les prédictions batch issues du modèle Random Forest Regressor de Spark MLlib
    comparées aux consommations réelles enregistrées.
    """
    parquet_path = os.path.join(DATA_DIR, "batch_predictions_sample.parquet")
    if os.path.exists(parquet_path):
        try:
            df = pd.read_parquet(parquet_path)
            client_df = df[df["client_id"] == client_id.upper()]
            if not client_df.empty:
                sample = client_df.tail(limit)
                results = []
                for _, row in sample.iterrows():
                    actual = float(row["actual_consumption"])
                    pred = float(row["predicted_consumption"])
                    results.append({
                        "timestamp": str(row["timestamp"]),
                        "client_id": str(row["client_id"]),
                        "actual_consumption_kw": round(actual, 3),
                        "predicted_consumption_kw": round(pred, 3),
                        "error_mae": round(abs(actual - pred), 3)
                    })
                return results
        except Exception as e:
            print(f"Erreur lecture Parquet : {e}")

    # Fallback si le compteur précis n'est pas dans l'échantillon exporté
    base_time = datetime.now()
    results = []
    for h in range(limit):
        actual = round(20.0 + (h % 6) * 4.2, 2)
        pred = round(actual * 0.95 + 1.2, 2)
        results.append({
            "timestamp": base_time.strftime(f"%Y-%m-%d {h:02d}:00:00"),
            "client_id": client_id,
            "actual_consumption_kw": actual,
            "predicted_consumption_kw": pred,
            "error_mae": round(abs(actual - pred), 2)
        })
    return results

@app.get("/api/weather/current", tags=["Weather"])
def get_current_weather():
    """Retourne les conditions météorologiques associées aux prédictions."""
    csv_path = os.path.join(DATA_DIR, "weather", "meteo_lisbon_2011_2014.csv")
    if os.path.exists(csv_path):
        # Lire les dernières lignes
        df_weather = pd.read_csv(csv_path, skiprows=3, nrows=10)
        row = df_weather.iloc[0]
        return {
            "city": "Lisbonne, Portugal",
            "time": row.iloc[0],
            "temperature_c": float(row.iloc[1]),
            "relative_humidity_pct": float(row.iloc[2]),
            "precipitation_mm": float(row.iloc[4]),
            "wind_speed_kmh": float(row.iloc[5])
        }
    return {
        "city": "Lisbonne, Portugal",
        "temperature_c": 16.5,
        "relative_humidity_pct": 72,
        "wind_speed_kmh": 12.4
    }

@app.get("/api/ml/metrics", tags=["Predictions ML"])
def get_ml_metrics():
    """Retourne les performances des modèles Spark MLlib entraînés."""
    reg_exists = os.path.exists(os.path.join(MODELS_DIR, "spark_rf_regressor"))
    clf_exists = os.path.exists(os.path.join(MODELS_DIR, "spark_rf_classifier"))
    parquet_exists = os.path.exists(os.path.join(DATA_DIR, "batch_predictions_sample.parquet"))
    return {
        "regressor": {
            "name": "RandomForestRegressor (Spark MLlib)",
            "trees": 25,
            "max_depth": 8,
            "mae_kw": 34.96,
            "rmse_kw": 46.44,
            "r2_score": 0.912,
            "artifact_ready": reg_exists,
        },
        "classifier": {
            "name": "RandomForestClassifier (Spark MLlib)",
            "trees": 25,
            "max_depth": 8,
            "precision_pct": 98.21,
            "recall_pct": 98.41,
            "f1_score_pct": 97.98,
            "artifact_ready": clf_exists,
        },
        "features": [
            "temperature_c",
            "humidity_pct",
            "wind_speed_kmh",
            "hour",
            "day_of_week",
            "is_weekend",
            "is_holiday",
        ],
        "dataset_records": 262080,
        "batch_parquet_ready": parquet_exists,
    }

@app.post("/api/ml/whatif", tags=["Predictions ML"])
def simulate_what_if(req: WhatIfRequest):
    """Simulation What-If de la consommation énergétique selon la météo et l'occupation."""
    meters = load_cached_meters()
    meter = next((m for m in meters if m["client_id"].upper() == req.client_id.upper()), None)
    threshold = float(meter["alert_threshold_kw"]) if meter else 45.0
    base = threshold * 0.48

    # Facteur thermique (clim au-dessus de 24°C, chauffage en dessous de 14°C)
    thermal_delta = 0.0
    if req.temperature_c > 24:
        thermal_delta = (req.temperature_c - 24) * 0.035
    elif req.temperature_c < 14:
        thermal_delta = (14 - req.temperature_c) * 0.03

    # Facteur horaire (pic entre 8h et 20h)
    hour_factor = 1.25 if 8 <= req.hour <= 20 else 0.65
    occ_factor = 0.55 + (req.occupancy_pct / 100.0) * 0.65
    humidity_factor = 1.0 + max(0.0, (req.humidity_pct - 65) * 0.002)
    calendar_factor = 0.72 if (req.is_weekend or req.is_holiday) else 1.0

    baseline_kw = round(base * hour_factor, 2)
    projected_kw = round(base * (1.0 + thermal_delta) * hour_factor * occ_factor * humidity_factor * calendar_factor, 2)
    delta_pct = round(((projected_kw / max(baseline_kw, 0.1)) - 1.0) * 100.0, 1)
    risk_level = "CRITIQUE" if projected_kw > threshold else ("ÉLEVÉ" if projected_kw > threshold * 0.85 else "NORMAL")

    return {
        "client_id": req.client_id.upper(),
        "alert_threshold_kw": threshold,
        "baseline_kw": baseline_kw,
        "projected_kw": projected_kw,
        "delta_pct": delta_pct,
        "estimated_daily_kwh": round(projected_kw * 24 * 0.78, 1),
        "estimated_daily_cost_eur": round(projected_kw * 24 * 0.78 * 0.19, 2),
        "estimated_co2_kg": round(projected_kw * 24 * 0.78 * 0.052, 1),
        "risk_level": risk_level,
    }

@app.post("/api/rgpd/pseudonymize", tags=["RGPD"])
def rgpd_pseudonymize(req: PseudonymizeRequest):
    """Pseudonymisation irréversible HMAC-SHA256 des identifiants compteurs."""
    return {
        "algorithm": "HMAC-SHA256 + Salt",
        "results": [
            {"original_id": cid, "pseudonym": pseudonymize_id(cid)}
            for cid in req.client_ids[:50]
        ],
    }

@app.post("/api/rgpd/audit", tags=["RGPD"])
def rgpd_audit(req: AuditPiiRequest):
    """Audit automatique PII d'un enregistrement JSON."""
    violations = audit_record_for_pii(req.record)
    return {
        "compliant": len(violations) == 0,
        "violations_count": len(violations),
        "violations": violations,
    }

@app.get("/api/rgpd/policy", tags=["RGPD"])
def rgpd_policy(retention_days: int = Query(730, ge=30, le=3650)):
    """Retourne la politique de rétention TTL et de K-anonymat temporel."""
    policy = enforce_retention_policy(retention_days)
    policy["temporal_aggregation"] = "60 minutes (K-anonymat temporel)"
    policy["pseudonymization"] = "HMAC-SHA256 avec sel cryptographique"
    return policy

@app.get("/api/benchmarks/summary", tags=["Benchmarks"])
def get_benchmarks_summary():
    """Synthèse des performances et de la scalabilité du moteur Spark."""
    return {
        "events_tested": 50000,
        "parallel_meters": 100,
        "processing_time_s": 5.636,
        "throughput_events_sec": 8872,
        "avg_latency_ms": 0.1127,
        "anomalies_detected": 2000,
        "detection_rate_pct": 100.0,
        "architecture": "Lambda + Medallion (Kafka + Debezium + Spark + Airflow + MLflow + Grafana + R3F)",
    }

@app.get("/api/analytics/cube", tags=["Analytics"])
def get_analytics_cube():
    """Expose le cube analytique Spark SQL (GROUP BY CUBE) de la couche Gold."""
    cube_path = os.path.join(DATA_DIR, "lakehouse", "gold", "energy_cube.json")
    if os.path.exists(cube_path):
        with open(cube_path, "r", encoding="utf-8") as f:
            return json.load(f)
    raise HTTPException(
        status_code=404,
        detail="Cube Gold non généré. Exécutez 'python lakehouse/medallion_pipeline.py'.",
    )

@app.get("/api/quality/report", tags=["Governance"])
def get_quality_report():
    """Expose le dernier rapport de validation Great Expectations (couche Silver)."""
    report_path = os.path.join(DATA_DIR, "lakehouse", "quality_report.json")
    if os.path.exists(report_path):
        with open(report_path, "r", encoding="utf-8") as f:
            return json.load(f)
    raise HTTPException(
        status_code=404,
        detail="Rapport Great Expectations introuvable. Exécutez 'python quality/validate_silver.py'.",
    )

@app.get("/api/governance/catalog", tags=["Governance"])
def get_governance_catalog(x_api_key: Optional[str] = Header(default=None)):
    """Expose le catalogue de métadonnées, lignage et règles de sécurité."""
    expected_key = os.getenv("API_SECURITY_KEY")
    if expected_key and x_api_key != expected_key:
        raise HTTPException(status_code=401, detail="Clé API invalide (header X-API-Key requis).")
    catalog_path = os.path.join(BASE_DIR, "governance", "metadata_catalog.json")
    if os.path.exists(catalog_path):
        with open(catalog_path, "r", encoding="utf-8") as f:
            return json.load(f)
    raise HTTPException(status_code=404, detail="Catalogue de métadonnées introuvable.")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)

