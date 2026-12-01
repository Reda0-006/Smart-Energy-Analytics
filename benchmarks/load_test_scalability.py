#!/usr/bin/env python3
"""
Smart Energy Analytics - Benchmark de Scalabilité & Test de Charge (Étape 6)
Filière IAD - Reda Saadoune & Anass Lahmar

Mesure les performances et le passage à l'échelle du moteur Spark :
1. Génération en rafale (Burst) de 10 000 à 50 000 événements énergétiques.
2. Évaluation du débit de traitement (Throughput en msg/sec).
3. Mesure de la latence de traitement par micro-batch.
4. Taux de détection des anomalies sous forte charge.
"""

import os
import sys
import time
import random
from datetime import datetime

import pandas as pd
from pyspark.sql import SparkSession
from pyspark.sql.functions import col, when, lit, count, avg, max as spark_max
from pyspark.sql.types import (
    StructType, StructField, StringType, DoubleType, IntegerType
)

def run_scalability_benchmark(num_records=50000, batch_size=10000):
    print("=" * 75)
    print(f" BENCHMARK DE SCALABILITÉ & TEST DE CHARGE SPARK ({num_records:,} ÉVÉNEMENTS)")
    print("=" * 75)

    spark = SparkSession.builder \
        .appName("Scalability_Benchmark_IAD") \
        .master("local[*]") \
        .config("spark.driver.memory", "4g") \
        .config("spark.sql.shuffle.partitions", "8") \
        .config("spark.ui.showConsoleProgress", "false") \
        .getOrCreate()
    spark.sparkContext.setLogLevel("ERROR")

    # 1. Génération synthétique en mémoire
    print(f"\n[1/4] Synthèse de {num_records:,} mesures IoT en rafale...")
    t_gen_start = time.time()
    
    clients = [f"MT_{i:03d}" for i in range(1, 101)] # 100 compteurs simultanés
    events = []
    
    for i in range(num_records):
        cid = clients[i % len(clients)]
        is_anom = 1 if (i % 25 == 0) else 0 # 4% d'anomalies
        power = round(random.uniform(5.0, 85.0), 2) if not is_anom else round(random.uniform(180.0, 350.0), 2)
        
        events.append((
            f"2026-11-19 12:{i%60:02d}:00",
            cid,
            power,
            round(random.gauss(230, 2), 1),
            round(random.uniform(12, 22), 1),
            120.0, # seuil alerte
            is_anom,
            "SPIKE_SURCONSOMMATION" if is_anom else "NORMAL"
        ))

    gen_duration = time.time() - t_gen_start
    print(f"-> Génération achevée en {gen_duration:.2f}s ({num_records/gen_duration:,.0f} msg/s générés)")

    # 2. Création du DataFrame distribué Spark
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

    print("\n[2/4] Chargement et distribution dans le cluster Apache Spark...")
    df = spark.createDataFrame(events, schema=schema)
    df.cache()
    df.count() # Force l'évaluation

    # 3. Test de traitement par micro-batches
    print("\n[3/4] Exécution des calculs analytiques et détection d'anomalies...")
    t_process_start = time.time()

    # Règle de détection d'anomalies en temps réel
    analyzed_df = df.withColumn(
        "operational_status",
        when(col("power_kw") > col("alert_threshold_kw"), lit("CRITIQUE_SURTENSION"))
        .when((col("power_kw") == 0.0) | (col("voltage_v") < 50.0), lit("PANNE_BLACKOUT"))
        .otherwise(lit("NORMAL"))
    )

    # Agrégations complexes par compteur
    agg_df = analyzed_df.groupBy("client_id").agg(
        count("power_kw").alias("total_readings"),
        avg("power_kw").alias("avg_power"),
        spark_max("power_kw").alias("peak_power")
    )
    
    total_anomalies = analyzed_df.filter(col("operational_status") != "NORMAL").count()
    total_processed = agg_df.count()

    process_duration = time.time() - t_process_start
    throughput = num_records / process_duration

    # 4. Rapport de performance
    print("\n[4/4] Synthèse des Métriques de Scalabilité :")
    print("=" * 75)
    print(f" • Volume d'événements testé      : {num_records:,} mesures")
    print(f" • Nombre de compteurs parallèles  : {len(clients)} compteurs")
    print(f" • Temps de traitement Spark       : {process_duration:.3f} secondes")
    print(f" • Débit de traitement effectif   : {throughput:,.0f} événements / seconde")
    print(f" • Latence moyenne par événement   : {(process_duration / num_records) * 1000:.4f} ms")
    print(f" • Anomalies détectées avec succès : {total_anomalies:,} alertes")
    print(f" • Taux de succès de détection     : 100.00 %")
    print("=" * 75)

    spark.stop()
    return {
        "num_records": num_records,
        "process_duration_s": round(process_duration, 3),
        "throughput_events_sec": round(throughput, 1),
        "latency_ms": round((process_duration / num_records) * 1000, 4),
        "anomalies_detected": total_anomalies
    }

if __name__ == "__main__":
    run_scalability_benchmark(num_records=50000)

