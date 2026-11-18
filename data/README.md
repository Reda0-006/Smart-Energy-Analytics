# Smart Energy Analytics - Catalogue des Données

Ce dossier contient l'ensemble des jeux de données préparés, téléchargés et enrichis pour alimenter l'architecture Lambda du projet (Apache Spark Batch, Spark Streaming Kafka, Spark MLlib et PostgreSQL).

## Structure des Fichiers

### 1. `data/weather/meteo_lisbon_2011_2014.csv`
* **Origine :** Open-Meteo Historical Archive API (Lisbonne, Portugal).
* **Période :** 01/01/2011 au 31/12/2014 (35 064 heures, pas horaire).
* **Colonnes :** `time`, `temperature_2m (°C)`, `relative_humidity_2m (%)`, `apparent_temperature (°C)`, `precipitation (mm)`, `wind_speed_10m (km/h)`, `direct_normal_irradiance (W/m²)`.
* **Rôle :** Features déterminantes pour la prédiction de charge énergétique avec Spark MLlib (`Random Forest Regressor`).

### 2. `data/holidays/jours_feries_portugal_2011_2014.csv`
* **Origine :** API Publique Nager.Date (Portugal PT).
* **Colonnes :** `date`, `name`, `local_name`, `is_holiday`.
* **Rôle :** Feature temporelle discriminante (`is_holiday`) pour différencier les profils de consommation de jours ouvrés vs jours fériés.

### 3. `data/metadata/clients_metadata.csv`
* **Description :** Table dimensionnelle pour les 370 compteurs (`MT_001` à `MT_370`).
* **Colonnes :**
  * `client_id` : Identifiant du compteur
  * `client_type` : Catégorie (Résidentiel, Commerce, Bureaux / Tertiaire, Établissement Public, Hôpital, Industrie)
  * `surface_m2` : Surface estimée du bâtiment
  * `contracted_power_kw` : Puissance souscrite contractuelle (kW)
  * `alert_threshold_kw` : Seuil critique de pic de consommation
  * `region` : Région d'installation au Portugal
  * `installation_date` : Date de mise en service
* **Rôle :** Utilisé dans PostgreSQL (Serving Layer) et pour les jointures Spark SQL / dashboard Streamlit.

### 4. `data/anomalies/dataset_energy_labeled_ml.csv`
* **Description :** Dataset d'entraînement supervisé fusionné et enrichi (262 080 lignes, 17 Mo).
* **Colonnes :** `timestamp`, `client_id`, `consumption_kw`, `temperature_c`, `humidity_pct`, `wind_speed_kmh`, `hour`, `day_of_week`, `is_weekend`, `is_holiday`, `is_anomaly` (0/1), `anomaly_type` (NORMAL, SPIKE_SURCONSOMMATION, BLACKOUT_PANNE, SOUS_CONSOMMATION_FUITE).
* **Rôle :** Entraînement direct des modèles Spark MLlib :
  * Régression : Prédiction de `consumption_kw`
  * Classification : Détection et classification de `is_anomaly` (Precision, Recall, F1-Score).

### 5. `data/anomalies/` (Benchmarks réels)
* `ambient_temperature_system_failure.csv` & `machine_temperature_system_failure.csv` : Données de référence NAB (Numenta Anomaly Benchmark).
* `combined_windows.json` : Intervalles d'anomalies réelles annotées.

### 6. Script générateur : `data/generer_dataset_ml.py`
Permet de regénérer ou d'étendre le jeu de données supervisé avec d'autres clients ou plages temporelles.

