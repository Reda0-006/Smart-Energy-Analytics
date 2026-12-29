#!/usr/bin/env python3
"""
Smart Energy Analytics - Pipeline Machine Learning Distribué (Spark MLlib)
Filière IAD - Reda Saadoune & Anass Lahmar

Implémente l'Étape 3 :
1. Prétraitement et Feature Engineering distribué avec PySpark.
2. Modèle de Régression : Random Forest Regressor (Prédiction de la consommation future).
   -> Évaluation : MAE, RMSE, R²
3. Modèle de Classification : Random Forest Classifier (Détection et classification des anomalies).
   -> Évaluation : Precision, Recall, F1-Score
4. Sauvegarde des modèles et export des prédictions batch (Parquet & compatible PostgreSQL).
"""

import os
import sys
import time

from pyspark.sql import SparkSession
from pyspark.sql.functions import col, when
from pyspark.ml.feature import VectorAssembler, StandardScaler
from pyspark.ml.regression import RandomForestRegressor
from pyspark.ml.classification import RandomForestClassifier
from pyspark.ml.evaluation import RegressionEvaluator, MulticlassClassificationEvaluator

def create_spark_session():
    """Initialise une session PySpark optimisée pour le traitement local."""
    print("Initialisation de la session Apache Spark...")
    spark = SparkSession.builder \
        .appName("SmartEnergyAnalytics_MLlib") \
        .master("local[*]") \
        .config("spark.driver.memory", "4g") \
        .config("spark.sql.shuffle.partitions", "8") \
        .config("spark.ui.showConsoleProgress", "false") \
        .getOrCreate()
    
    spark.sparkContext.setLogLevel("WARN")
    return spark

def main():
    start_total_time = time.time()
    spark = create_spark_session()

    base_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
    dataset_path = os.path.join(base_dir, "data", "anomalies", "dataset_energy_labeled_ml.csv")
    models_dir = os.path.join(base_dir, "models")
    os.makedirs(models_dir, exist_ok=True)

    print(f"\n[1/5] Chargement du dataset enrichi : {dataset_path}")
    if not os.path.exists(dataset_path):
        print(f"Erreur : Le fichier {dataset_path} est introuvable.")
        sys.exit(1)

    df_raw = spark.read.csv(dataset_path, header=True, inferSchema=True)
    total_records = df_raw.count()
    print(f"Total d'enregistrements chargés : {total_records:,} lignes")

    # Nettoyage et typage explicite
    df = df_raw.select(
        col("timestamp"),
        col("client_id"),
        col("consumption_kw").cast("double"),
        col("temperature_c").cast("double"),
        col("humidity_pct").cast("double"),
        col("wind_speed_kmh").cast("double"),
        col("hour").cast("double"),
        col("day_of_week").cast("double"),
        col("is_weekend").cast("double"),
        col("is_holiday").cast("double"),
        col("is_anomaly").cast("double"),
        col("anomaly_type")
    ).dropna()

    # Feature Engineering : VectorAssembler
    feature_cols = [
        "temperature_c", "humidity_pct", "wind_speed_kmh",
        "hour", "day_of_week", "is_weekend", "is_holiday"
    ]
    print(f"\n[2/5] Feature Engineering - Features retenues : {feature_cols}")
    assembler = VectorAssembler(inputCols=feature_cols, outputCol="raw_features")
    df_assembled = assembler.transform(df)

    # Mise à l'échelle (StandardScaler)
    scaler = StandardScaler(inputCol="raw_features", outputCol="features", withMean=True, withStd=True)
    scaler_model = scaler.fit(df_assembled)
    df_prepared = scaler_model.transform(df_assembled)

    # Division Train / Test (80% / 20%)
    train_df, test_df = df_prepared.randomSplit([0.8, 0.2], seed=42)
    print(f"Données d'entraînement : {train_df.count():,} | Données de test : {test_df.count():,}")

    # =========================================================================
    # PARTIE A : MODÈLE DE RÉGRESSION (RANDOM FOREST REGRESSOR)
    # Question prédictive : "Quelle sera la consommation énergétique des prochaines périodes ?"
    # =========================================================================
    print("\n[3/5] Entraînement du Random Forest Regressor (Prédiction Consommation)...")
    t0 = time.time()
    rf_regressor = RandomForestRegressor(
        featuresCol="features",
        labelCol="consumption_kw",
        numTrees=25,
        maxDepth=8,
        seed=42
    )
    reg_model = rf_regressor.fit(train_df)
    reg_train_time = time.time() - t0
    print(f"Modèle de régression entraîné en {reg_train_time:.2f} secondes.")

    # Évaluation de la régression
    reg_predictions = reg_model.transform(test_df)
    
    eval_mae = RegressionEvaluator(labelCol="consumption_kw", predictionCol="prediction", metricName="mae")
    eval_rmse = RegressionEvaluator(labelCol="consumption_kw", predictionCol="prediction", metricName="rmse")
    eval_r2 = RegressionEvaluator(labelCol="consumption_kw", predictionCol="prediction", metricName="r2")

    mae_val = eval_mae.evaluate(reg_predictions)
    rmse_val = eval_rmse.evaluate(reg_predictions)
    r2_val = eval_r2.evaluate(reg_predictions)

    # =========================================================================
    # PARTIE B : MODÈLE DE CLASSIFICATION (RANDOM FOREST CLASSIFIER)
    # Question prédictive : "Une consommation actuelle présente-t-elle un comportement anormal ?"
    # =========================================================================
    print("\n[4/5] Entraînement du Random Forest Classifier (Classification Anomalies)...")
    t1 = time.time()
    
    # Pour la classification, on inclut également la consommation brute parmi les features
    clf_assembler = VectorAssembler(
        inputCols=feature_cols + ["consumption_kw"],
        outputCol="clf_raw_features"
    )
    clf_scaler = StandardScaler(inputCol="clf_raw_features", outputCol="clf_features", withMean=True, withStd=True)
    
    train_clf_prep = clf_scaler.fit(clf_assembler.transform(train_df)).transform(clf_assembler.transform(train_df))
    test_clf_prep = clf_scaler.fit(clf_assembler.transform(test_df)).transform(clf_assembler.transform(test_df))

    rf_classifier = RandomForestClassifier(
        featuresCol="clf_features",
        labelCol="is_anomaly",
        numTrees=25,
        maxDepth=8,
        seed=42
    )
    clf_model = rf_classifier.fit(train_clf_prep)
    clf_train_time = time.time() - t1
    print(f"Modèle de classification entraîné en {clf_train_time:.2f} secondes.")

    # Évaluation de la classification
    clf_predictions = clf_model.transform(test_clf_prep)

    eval_prec = MulticlassClassificationEvaluator(labelCol="is_anomaly", predictionCol="prediction", metricName="weightedPrecision")
    eval_rec = MulticlassClassificationEvaluator(labelCol="is_anomaly", predictionCol="prediction", metricName="weightedRecall")
    eval_f1 = MulticlassClassificationEvaluator(labelCol="is_anomaly", predictionCol="prediction", metricName="f1")

    prec_val = eval_prec.evaluate(clf_predictions)
    rec_val = eval_rec.evaluate(clf_predictions)
    f1_val = eval_f1.evaluate(clf_predictions)

    # =========================================================================
    # PARTIE C : SAUVEGARDE ET EXPORT DES RÉSULTATS
    # =========================================================================
    print("\n[5/5] Sauvegarde des modèles et export des prédictions batch...")
    reg_path = os.path.join(models_dir, "spark_rf_regressor")
    clf_path = os.path.join(models_dir, "spark_rf_classifier")

    reg_model.write().overwrite().save(reg_path)
    clf_model.write().overwrite().save(clf_path)
    print(f"Modèle Régression sauvegardé dans : {reg_path}")
    print(f"Modèle Classification sauvegardé dans : {clf_path}")

    # Export d'un échantillon de prédictions batch au format Parquet
    batch_output_parquet = os.path.join(base_dir, "data", "batch_predictions_sample.parquet")
    export_df = reg_predictions.select(
        col("timestamp"),
        col("client_id"),
        col("consumption_kw").alias("actual_consumption"),
        col("prediction").alias("predicted_consumption")
    ).limit(50000)
    export_df.write.mode("overwrite").parquet(batch_output_parquet)
    print(f"Prédictions batch exportées dans : {batch_output_parquet}")

    # Suivi MLOps via MLflow (serveur :5000 ou local ./mlruns)
    try:
        import mlflow
        tracking_uri = os.getenv("MLFLOW_TRACKING_URI", "http://localhost:5000")
        mlflow.set_tracking_uri(tracking_uri)
        mlflow.set_experiment("smart-energy-spark-mllib")
        with mlflow.start_run(run_name="random_forest_batch_pipeline"):
            mlflow.log_params({
                "regressor": "RandomForestRegressor",
                "classifier": "RandomForestClassifier",
                "num_trees": 25,
                "max_depth": 8,
                "train_split": 0.8,
                "features_count": len(feature_cols),
                "dataset_rows": total_records,
            })
            mlflow.log_metrics({
                "reg_mae_kw": round(float(mae_val), 4),
                "reg_rmse_kw": round(float(rmse_val), 4),
                "reg_r2": round(float(r2_val), 4),
                "clf_precision": round(float(prec_val), 4),
                "clf_recall": round(float(rec_val), 4),
                "clf_f1": round(float(f1_val), 4),
                "reg_train_time_s": round(float(reg_train_time), 2),
                "clf_train_time_s": round(float(clf_train_time), 2),
            })
        print(f"Expérience enregistrée dans MLflow ({tracking_uri}).")
    except Exception as e:
        print(f"[Info] MLflow non joignable ({e}), métriques conservées localement.")

    # =========================================================================
    # BILAN FINAL DES MÉTRIQUES (CONFORME À LA FICHE IAD)
    # =========================================================================
    total_duration = time.time() - start_total_time
    print("\n" + "="*70)
    print(" RÉSULTATS D'ÉVALUATION DES MODÈLES SPARK MLLIB (PROJET IAD)")
    print("="*70)
    print(" 1. Modèle de Prédiction (Random Forest Regressor) :")
    print(f"    - Erreur Absolue Moyenne (MAE) : {mae_val:.4f} kW")
    print(f"    - Racine de l'Erreur Quadratique Moyenne (RMSE) : {rmse_val:.4f} kW")
    print(f"    - Coefficient de détermination (R²) : {r2_val:.4f} ({r2_val*100:.2f}%)")
    print("-" * 70)
    print(" 2. Modèle de Détection d'Anomalies (Random Forest Classifier) :")
    print(f"    - Précision (Precision) : {prec_val:.4f} ({prec_val*100:.2f}%)")
    print(f"    - Rappel (Recall)       : {rec_val:.4f} ({rec_val*100:.2f}%)")
    print(f"    - F1-Score             : {f1_val:.4f} ({f1_val*100:.2f}%)")
    print("-" * 70)
    print(f" Durée totale d'exécution : {total_duration:.2f} secondes")
    print("="*70 + "\n")

    spark.stop()

if __name__ == "__main__":
    main()

