#!/usr/bin/env python3
"""
Contrôle qualité de la couche Silver avec Great Expectations.
Exécute une suite de règles sur les mesures énergétiques nettoyées
et génère un rapport JSON consommé par la couche de gouvernance.
"""

from __future__ import annotations

import json
import logging
import os
from datetime import datetime, timezone
from typing import Any, Dict

import great_expectations as gx
import pandas as pd

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("quality.silver")

BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
DEFAULT_SILVER_CSV = os.path.join(BASE_DIR, "data", "anomalies", "dataset_energy_labeled_ml.csv")
DEFAULT_REPORT_PATH = os.path.join(BASE_DIR, "data", "lakehouse", "quality_report.json")


def run_silver_validation(
    df: pd.DataFrame,
    report_path: str = DEFAULT_REPORT_PATH,
    dataset_name: str = "silver.energy_cleaned",
) -> Dict[str, Any]:
    """Valide un DataFrame Silver via Great Expectations et sauvegarde le rapport."""
    context = gx.get_context(mode="ephemeral")
    data_source = context.data_sources.add_pandas(name="silver_pandas_source")
    data_asset = data_source.add_dataframe_asset(name="energy_silver_asset")
    batch_definition = data_asset.add_batch_definition_whole_dataframe("silver_batch")
    batch = batch_definition.get_batch(batch_parameters={"dataframe": df})

    expectations = [
        gx.expectations.ExpectColumnValuesToNotBeNull(column="client_id"),
        gx.expectations.ExpectColumnValuesToNotBeNull(column="timestamp"),
        gx.expectations.ExpectColumnValuesToNotBeNull(column="consumption_kw"),
        gx.expectations.ExpectColumnValuesToBeBetween(column="consumption_kw", min_value=0.0, max_value=10000.0),
        gx.expectations.ExpectColumnValuesToBeBetween(column="temperature_c", min_value=-20.0, max_value=55.0),
        gx.expectations.ExpectColumnValuesToBeBetween(column="humidity_pct", min_value=0.0, max_value=100.0),
        gx.expectations.ExpectColumnValuesToBeInSet(column="is_weekend", value_set=[0, 1]),
        gx.expectations.ExpectColumnValuesToBeInSet(column="is_anomaly", value_set=[0, 1]),
    ]

    results = []
    passed = 0
    for exp in expectations:
        res = batch.validate(exp)
        ok = bool(res.success)
        if ok:
            passed += 1
        results.append(
            {
                "expectation": exp.__class__.__name__,
                "column": exp.column,
                "success": ok,
                "unexpected_count": int(res.result.get("unexpected_count", 0)) if isinstance(res.result, dict) else 0,
            }
        )

    total = len(expectations)
    report = {
        "dataset": dataset_name,
        "engine": f"great_expectations {gx.__version__}",
        "evaluated_at": datetime.now(timezone.utc).isoformat(),
        "rows_validated": int(len(df)),
        "expectations_total": total,
        "expectations_passed": passed,
        "success_rate_pct": round((passed / total) * 100.0, 2) if total else 0.0,
        "overall_success": passed == total,
        "details": results,
    }

    os.makedirs(os.path.dirname(report_path), exist_ok=True)
    with open(report_path, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2, ensure_ascii=False)

    logger.info(
        "Validation Great Expectations terminée : %d/%d règles réussies (%.1f%%) sur %d lignes.",
        passed,
        total,
        report["success_rate_pct"],
        len(df),
    )
    return report


def main() -> None:
    if not os.path.exists(DEFAULT_SILVER_CSV):
        raise FileNotFoundError(f"Dataset introuvable : {DEFAULT_SILVER_CSV}")
    sample_df = pd.read_csv(DEFAULT_SILVER_CSV, nrows=50000).dropna()
    run_silver_validation(sample_df)


if __name__ == "__main__":
    main()

