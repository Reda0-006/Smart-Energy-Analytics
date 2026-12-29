#!/usr/bin/env python3
"""
Pipeline Lakehouse Médaillon (Bronze -> Silver -> Gold) & Cube Analytique Spark SQL.
Stocke les couches au format Delta Lake (ou Parquet partitionné si le connecteur Delta JVM est absent)
et applique le contrôle qualité Great Expectations à l'entrée de Silver.
"""

from __future__ import annotations

import json
import logging
import os
import sys
from datetime import datetime, timezone

import pyspark
from pyspark.sql import SparkSession
from pyspark.sql.functions import (
    avg,
    coalesce,
    col,
    count,
    current_timestamp,
    lit,
    max as spark_max,
    round as spark_round,
    sum as spark_sum,
    udf,
)
from pyspark.sql.types import StringType

BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from quality.validate_silver import run_silver_validation
from rgpd.anonymizer import pseudonymize_id

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("lakehouse.medallion")

LAKEHOUSE_DIR = os.path.join(BASE_DIR, "data", "lakehouse")
BRONZE_DIR = os.path.join(LAKEHOUSE_DIR, "bronze", "energy_raw")
SILVER_DIR = os.path.join(LAKEHOUSE_DIR, "silver", "energy_cleaned")
GOLD_FEATURES_DIR = os.path.join(LAKEHOUSE_DIR, "gold", "energy_features")
GOLD_CUBE_DIR = os.path.join(LAKEHOUSE_DIR, "gold", "energy_cube")
GOLD_CUBE_JSON = os.path.join(LAKEHOUSE_DIR, "gold", "energy_cube.json")


def build_spark_session() -> tuple[SparkSession, str]:
    """Initialise SparkSession avec support Delta Lake si disponible."""
    spark_ver = pyspark.__version__
    major = int(spark_ver.split(".")[0])
    builder = (
        SparkSession.builder.appName("SmartEnergy_Medallion_Lakehouse")
        .master("local[*]")
        .config("spark.driver.memory", "3g")
        .config("spark.sql.shuffle.partitions", "8")
        .config("spark.ui.enabled", "false")
        .config("spark.driver.bindAddress", "127.0.0.1")
        .config("spark.driver.host", "127.0.0.1")
    )

    storage_format = "parquet"
    if major == 3:
        builder = (
            builder.config("spark.jars.packages", "io.delta:delta-spark_2.12:3.2.0")
            .config("spark.sql.extensions", "io.delta.sql.DeltaSparkSessionExtension")
            .config("spark.sql.catalog.spark_catalog", "org.apache.spark.sql.delta.catalog.DeltaCatalog")
        )
        storage_format = "delta"

    spark = builder.getOrCreate()
    spark.sparkContext.setLogLevel("WARN")
    return spark, storage_format


def run_medallion_pipeline() -> None:
    spark, fmt = build_spark_session()
    logger.info("Démarrage du pipeline Lakehouse Médaillon (format=%s, Spark=%s)", fmt, pyspark.__version__)

    raw_csv = os.path.join(BASE_DIR, "data", "anomalies", "dataset_energy_labeled_ml.csv")
    meta_csv = os.path.join(BASE_DIR, "data", "metadata", "clients_metadata.csv")

    if not os.path.exists(raw_csv) or not os.path.exists(meta_csv):
        raise FileNotFoundError("Fichiers sources introuvables dans data/")

    # 1. COUCHE BRONZE : ingestion brute + horodatage + source
    df_raw = spark.read.csv(raw_csv, header=True, inferSchema=True)
    df_bronze = df_raw.withColumn("ingestion_timestamp", current_timestamp()).withColumn(
        "source_system", lit("uci_lisbon_batch")
    )
    df_bronze.write.format(fmt).mode("overwrite").save(BRONZE_DIR)
    bronze_count = df_bronze.count()
    logger.info("[BRONZE] %d enregistrements écrits dans %s", bronze_count, BRONZE_DIR)

    # 2. COUCHE SILVER : typage, déduplication, pseudonymisation RGPD + Great Expectations
    pseudo_udf = udf(lambda cid: pseudonymize_id(cid), StringType())
    df_silver = (
        spark.read.format(fmt)
        .load(BRONZE_DIR)
        .select(
            col("timestamp"),
            col("client_id"),
            col("consumption_kw").cast("double"),
            col("temperature_c").cast("double"),
            col("humidity_pct").cast("double"),
            col("wind_speed_kmh").cast("double"),
            col("hour").cast("int"),
            col("day_of_week").cast("int"),
            col("is_weekend").cast("int"),
            col("is_holiday").cast("int"),
            col("is_anomaly").cast("int"),
            col("anomaly_type"),
            col("ingestion_timestamp"),
            col("source_system"),
        )
        .dropna(subset=["timestamp", "client_id", "consumption_kw"])
        .filter((col("consumption_kw") >= 0.0) & (col("consumption_kw") <= 10000.0))
        .dropDuplicates(["client_id", "timestamp"])
        .withColumn("client_pseudonym", pseudo_udf(col("client_id")))
    )

    # Contrôle qualité Great Expectations sur échantillon représentatif de Silver
    sample_pd = df_silver.limit(50000).toPandas()
    ge_report = run_silver_validation(sample_pd)
    if not ge_report["overall_success"]:
        raise RuntimeError(f"Échec validation Great Expectations : {ge_report}")

    df_silver.write.format(fmt).mode("overwrite").save(SILVER_DIR)
    silver_count = df_silver.count()
    logger.info("[SILVER] %d enregistrements validés écrits dans %s", silver_count, SILVER_DIR)

    # 3. COUCHE GOLD : jointure métadonnées, features ML & Cube analytique Spark SQL
    df_meta = spark.read.csv(meta_csv, header=True, inferSchema=True).select(
        col("client_id"),
        col("client_type"),
        col("region"),
        col("surface_m2").cast("int"),
        col("contracted_power_kw").cast("double"),
        col("alert_threshold_kw").cast("double"),
    )

    df_gold_features = df_silver.join(df_meta, on="client_id", how="left")
    df_gold_features.write.format(fmt).mode("overwrite").save(GOLD_FEATURES_DIR)
    logger.info("[GOLD/FEATURES] Table de features ML écrite dans %s", GOLD_FEATURES_DIR)

    # Cube analytique Spark SQL (GROUP BY CUBE)
    df_gold_features.createOrReplaceTempView("gold_energy")
    df_cube = spark.sql(
        """
        SELECT
            COALESCE(region, 'ALL_REGIONS') AS region,
            COALESCE(client_type, 'ALL_TYPES') AS client_type,
            CASE
                WHEN is_weekend IS NULL THEN 'ALL_DAYS'
                WHEN is_weekend = 1 THEN 'WEEKEND'
                ELSE 'WEEKDAY'
            END AS day_segment,
            COUNT(*) AS readings_count,
            ROUND(AVG(consumption_kw), 2) AS avg_consumption_kw,
            ROUND(MAX(consumption_kw), 2) AS max_consumption_kw,
            ROUND(SUM(consumption_kw), 2) AS total_consumption_kw,
            SUM(is_anomaly) AS anomaly_count
        FROM gold_energy
        GROUP BY CUBE(region, client_type, is_weekend)
        ORDER BY readings_count DESC
        """
    )

    df_cube.write.format(fmt).mode("overwrite").save(GOLD_CUBE_DIR)
    cube_records = [row.asDict() for row in df_cube.collect()]

    os.makedirs(os.path.dirname(GOLD_CUBE_JSON), exist_ok=True)
    with open(GOLD_CUBE_JSON, "w", encoding="utf-8") as f:
        json.dump(
            {
                "generated_at": datetime.now(timezone.utc).isoformat(),
                "storage_format": fmt,
                "dimensions": ["region", "client_type", "day_segment"],
                "cells_count": len(cube_records),
                "rows": cube_records,
            },
            f,
            indent=2,
            ensure_ascii=False,
        )

    logger.info("[GOLD/CUBE] Cube Spark SQL généré (%d cellules) -> %s", len(cube_records), GOLD_CUBE_JSON)
    spark.stop()


if __name__ == "__main__":
    run_medallion_pipeline()

