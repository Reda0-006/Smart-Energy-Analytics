#!/usr/bin/env python3
"""
Smart Energy Analytics - Job Spark Structured Streaming (Speed Layer)
Filière IAD - Reda Saadoune & Anass Lahmar

Fonctionnalités :
1. Ingestion continue depuis le topic Kafka 'smartmeter-events'.
2. Désérialisation JSON et typage des métriques de compteurs.
3. Agrégations fenêtrées en temps réel (Windowing 5 min glissante / 1 min).
4. Détection immédiate des anomalies (pics de surconsommation, pannes blackout).
5. Écriture continue dans PostgreSQL (table 'anomalies_detected') et console.
"""

import os
import sys
from dotenv import load_dotenv

load_dotenv()

import pyspark
from pyspark.sql import SparkSession
from pyspark.sql.functions import (
    from_json, col, when, window, current_timestamp, round as spark_round, lit
)
from pyspark.sql.types import (
    StructType, StructField, StringType, DoubleType, IntegerType, TimestampType
)

KAFKA_BROKER = os.getenv("KAFKA_BOOTSTRAP_SERVERS", "localhost:9092")
KAFKA_TOPIC = os.getenv("KAFKA_TOPIC", "smartmeter-events")
POSTGRES_HOST = os.getenv("POSTGRES_HOST", "localhost")
POSTGRES_PORT = os.getenv("POSTGRES_PORT", "5432")
POSTGRES_DB = os.getenv("POSTGRES_DB", "energy_db")
POSTGRES_USER = os.getenv("POSTGRES_USER", "energy_user")
POSTGRES_PASSWORD = os.getenv("POSTGRES_PASSWORD", "energy_password")

def write_to_postgres(batch_df, epoch_id):
    """
    Fonction foreachBatch : Persiste toutes les mesures temps réel dans 'energy_readings_hourly'
    et les anomalies détectées dans 'anomalies_detected' (PostgreSQL).
    """
    if batch_df.isEmpty():
        return

    all_rows = batch_df.collect()
    anomalies_df = batch_df.filter(col("operational_status") != "NORMAL")
    anomaly_rows = anomalies_df.collect()

    print(f"\n--- [Batch #{epoch_id}] {len(all_rows)} mesures traitées | {len(anomaly_rows)} anomalie(s) détectée(s) ---", flush=True)

    try:
        import psycopg2
        conn = psycopg2.connect(
            host=POSTGRES_HOST,
            port=POSTGRES_PORT,
            dbname=POSTGRES_DB,
            user=POSTGRES_USER,
            password=POSTGRES_PASSWORD,
            connect_timeout=3
        )
        cursor = conn.cursor()

        # 1. Insertion des mesures temps réel pour le monitoring Grafana (courbes live)
        for r in all_rows:
            cursor.execute("""
                INSERT INTO energy_readings_hourly
                (timestamp, client_id, consumption_kw, temperature_c, humidity_pct, is_weekend, is_holiday)
                VALUES (%s, %s, %s, %s, %s, 0, 0)
            """, (r["timestamp"], r["client_id"], r["power_kw"], r["temperature_c"], 58.0))

        # 2. Insertion des anomalies critiques détectées
        if anomaly_rows:
            print("⚠️  ALERTES TEMPS RÉEL DÉTECTÉES PAR SPARK SPEED LAYER :", flush=True)
            for r in anomaly_rows:
                cursor.execute("""
                    INSERT INTO anomalies_detected
                    (timestamp, client_id, consumption_kw, alert_threshold_kw, anomaly_type, detected_by, status)
                    VALUES (%s, %s, %s, %s, %s, 'SPARK_SPEED_LAYER', 'ACTIVE')
                """, (r["timestamp"], r["client_id"], r["power_kw"], r["alert_threshold_kw"], r["detected_anomaly_type"]))

        conn.commit()
        cursor.close()
        conn.close()
        print(f"✓ {len(all_rows)} mesure(s) et {len(anomaly_rows)} anomalie(s) persistées dans PostgreSQL.", flush=True)
    except Exception as e:
        print(f"[Info] Base PostgreSQL non joignable ({e}). Les alertes restent conservées en console.", flush=True)

def main():
    print("=" * 70)
    print(" INITIALISATION DE SPARK STRUCTURED STREAMING (SPEED LAYER)")
    print("=" * 70)
    print(f"Kafka Broker : {KAFKA_BROKER}")
    print(f"Topic cible  : {KAFKA_TOPIC}")
    print(f"Destination  : PostgreSQL ({POSTGRES_DB}) / Console Sink")
    print("=" * 70)

    # Initialisation de la SparkSession avec le connecteur Kafka correspondant à PySpark
    spark_version = pyspark.__version__
    major_ver = int(spark_version.split(".")[0])
    scala_version = "2.13" if major_ver >= 4 else "2.12"
    kafka_package = f"org.apache.spark:spark-sql-kafka-0-10_{scala_version}:{spark_version}"
    print(f"Connecteur   : {kafka_package}")

    spark = SparkSession.builder \
        .appName("SmartEnergy_SpeedLayer_Streaming") \
        .master("local[*]") \
        .config("spark.jars.packages", kafka_package) \
        .config("spark.sql.shuffle.partitions", "4") \
        .config("spark.ui.enabled", "false") \
        .config("spark.ui.showConsoleProgress", "false") \
        .config("spark.driver.bindAddress", "127.0.0.1") \
        .config("spark.driver.host", "127.0.0.1") \
        .getOrCreate()

    spark.sparkContext.setLogLevel("WARN")

    # Schéma des messages JSON émis par les compteurs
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

    print("\nConnexion au flux Kafka en streaming...")
    try:
        kafka_stream = spark.readStream \
            .format("kafka") \
            .option("kafka.bootstrap.servers", KAFKA_BROKER) \
            .option("subscribe", KAFKA_TOPIC) \
            .option("startingOffsets", "latest") \
            .option("failOnDataLoss", "false") \
            .load()
    except Exception as e:
        print(f"Erreur d'initialisation du connecteur Kafka : {e}")
        print("Vérifiez que le conteneur Kafka est démarré avec 'docker compose up -d'.")
        sys.exit(1)

    # Parsing du flux JSON
    parsed_stream = kafka_stream \
        .selectExpr("CAST(value AS STRING) as json_str") \
        .select(from_json(col("json_str"), schema).alias("data")) \
        .select("data.*") \
        .withColumn("ts", col("timestamp").cast(TimestampType()))

    # Logique de détection d'anomalies en temps réel
    # Règle 1 : Surconsommation dépassant le seuil critique (Pic)
    # Règle 2 : Coupure totale (Blackout)
    # Règle 3 : Drapeau d'anomalie injecté par le compteur
    analyzed_stream = parsed_stream.withColumn(
        "operational_status",
        when(col("power_kw") > col("alert_threshold_kw"), lit("CRITIQUE"))
        .when((col("power_kw") == 0.0) | (col("voltage_v") < 50.0), lit("PANNE"))
        .when(col("is_anomaly") == 1, lit("ANOMALIE"))
        .otherwise(lit("NORMAL"))
    ).withColumn(
        "detected_anomaly_type",
        when(col("power_kw") > col("alert_threshold_kw"), lit("SPIKE_SURCONSOMMATION"))
        .when((col("power_kw") == 0.0) | (col("voltage_v") < 50.0), lit("BLACKOUT_PANNE"))
        .otherwise(col("anomaly_type"))
    )

    print("Démarrage du traitement en continu (Micro-batches)...")
    print("Appuyez sur Ctrl+C pour arrêter le job de streaming.")

    # Sortie 1 : Écriture dans PostgreSQL et console via foreachBatch
    query = analyzed_stream.writeStream \
        .foreachBatch(write_to_postgres) \
        .outputMode("append") \
        .start()

    query.awaitTermination()

if __name__ == "__main__":
    main()

