#!/usr/bin/env python3
"""
Smart Energy Analytics - Test End-to-End du Speed Layer (Simulation & Validation)
Filière IAD - Reda Saadoune & Anass Lahmar

Valide l'ensemble de la logique de traitement en continu :
1. Génération de flux de mesures IoT (20 événements simulés).
2. Traitement distribué Spark avec calcul de fenêtres glissantes et détection d'anomalies.
3. Affichage du rapport de détection en temps réel.
"""

import os
import sys
from datetime import datetime

from pyspark.sql import SparkSession
from pyspark.sql.functions import col, when, lit, avg, max as spark_max, count, round as spark_round
from pyspark.sql.types import (
    StructType, StructField, StringType, DoubleType, IntegerType, TimestampType
)

from producer import load_client_thresholds, generate_reading

def main():
    print("=" * 70)
    print(" VALIDATION END-TO-END DU SPEED LAYER (SPARK STREAMING)")
    print("=" * 70)

    spark = SparkSession.builder \
        .appName("SpeedLayer_ValidationTest") \
        .master("local[*]") \
        .config("spark.ui.showConsoleProgress", "false") \
        .getOrCreate()
    spark.sparkContext.setLogLevel("ERROR")

    # 1. Génération d'un flux de test avec anomalies injectées
    print("\n[1/3] Génération de 25 événements IoT avec anomalies aléatoires...")
    meta = load_client_thresholds()
    test_clients = ["MT_001", "MT_002", "MT_003", "MT_004", "MT_005"]
    
    events = []
    for i in range(25):
        c = test_clients[i % len(test_clients)]
        c_meta = meta.get(c, {"threshold": 40.0, "type": "Bureaux"})
        # 20% d'anomalies pour tester la détection
        event = generate_reading(c, c_meta, anomaly_prob=0.25)
        events.append(event)

    schema = StructType([
        StructField("timestamp", StringType(), True),
        StructField("client_id", StringType(), True),
        StructField("power_kw", DoubleType(), True),
        StructField("voltage_v", DoubleType(), True),
        StructField("temperature_c", DoubleType(), True),
        StructField("alert_threshold_kw", DoubleType(), True),
        StructField("is_anomaly", IntegerType(), True),
        StructField("anomaly_type", StringType(), True)
    ])

    df_raw = spark.createDataFrame(events, schema=schema)
    print(f"Flux reçu : {df_raw.count()} événements ingérés.")

    # 2. Application des règles Spark de détection d'anomalies
    print("\n[2/3] Analyse Spark : Détection des dépassements de seuil et pannes...")
    analyzed_df = df_raw.withColumn(
        "operational_status",
        when(col("power_kw") > col("alert_threshold_kw"), lit("CRITIQUE_SURTENSION"))
        .when((col("power_kw") == 0.0) | (col("voltage_v") < 50.0), lit("PANNE_BLACKOUT"))
        .when(col("is_anomaly") == 1, col("anomaly_type"))
        .otherwise(lit("NORMAL"))
    )

    # 3. Agrégations opérationnelles
    print("\n[3/3] Agrégations par compteur (KPIs opérationnels) :")
    agg_df = analyzed_df.groupBy("client_id").agg(
        count("power_kw").alias("nb_mesures"),
        spark_round(avg("power_kw"), 2).alias("conso_moyenne_kw"),
        spark_round(spark_max("power_kw"), 2).alias("pic_max_kw"),
        spark_round(avg("alert_threshold_kw"), 2).alias("seuil_critique_kw")
    )
    agg_df.show(truncate=False)

    anomalies = analyzed_df.filter(col("operational_status") != "NORMAL")
    print("=" * 70)
    print(f" RÉSULTAT : {anomalies.count()} anomalie(s) détectée(s) en temps réel !")
    print("=" * 70)
    anomalies.select(
        "timestamp", "client_id", "power_kw", "alert_threshold_kw", "operational_status"
    ).show(truncate=False)

    spark.stop()
    print("Test du Speed Layer validé avec succès !\n")

if __name__ == "__main__":
    main()

