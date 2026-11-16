-- ====================================================================
-- Smart Energy Analytics - Schéma Relationnel PostgreSQL (Serving Layer)
-- ====================================================================

-- 1. Table Dimensionnelle : Métadonnées des Compteurs
CREATE TABLE IF NOT EXISTS clients_metadata (
    client_id VARCHAR(20) PRIMARY KEY,
    client_type VARCHAR(50) NOT NULL,
    surface_m2 INT,
    contracted_power_kw NUMERIC(8, 2) NOT NULL,
    alert_threshold_kw NUMERIC(8, 2) NOT NULL,
    region VARCHAR(50),
    installation_date DATE
);

CREATE INDEX IF NOT EXISTS idx_clients_region ON clients_metadata(region);
CREATE INDEX IF NOT EXISTS idx_clients_type ON clients_metadata(client_type);

-- Chargement automatique des 370 compteurs si le fichier est présent
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_tables WHERE tablename = 'clients_metadata') THEN
        BEGIN
            COPY clients_metadata(client_id, client_type, surface_m2, contracted_power_kw, alert_threshold_kw, region, installation_date)
            FROM '/tmp/clients_metadata.csv' DELIMITER ',' CSV HEADER;
            RAISE NOTICE '370 clients importes avec succes.';
        EXCEPTION WHEN OTHERS THEN
            RAISE NOTICE 'Fichier /tmp/clients_metadata.csv absent ou deja importe, ignoré.';
        END;
    END IF;
END $$;

-- 2. Table des Mesures Énergétiques Agrégées (Batch / Hourly)
CREATE TABLE IF NOT EXISTS energy_readings_hourly (
    id BIGSERIAL PRIMARY KEY,
    timestamp TIMESTAMP WITHOUT TIME ZONE NOT NULL,
    client_id VARCHAR(20) NOT NULL REFERENCES clients_metadata(client_id),
    consumption_kw NUMERIC(10, 3) NOT NULL,
    temperature_c NUMERIC(5, 2),
    humidity_pct NUMERIC(5, 2),
    is_weekend SMALLINT DEFAULT 0,
    is_holiday SMALLINT DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_readings_ts ON energy_readings_hourly(timestamp);
CREATE INDEX IF NOT EXISTS idx_readings_client_ts ON energy_readings_hourly(client_id, timestamp);

-- 3. Table des Anomalies & Alertes (Speed Layer Spark Streaming & ML)
CREATE TABLE IF NOT EXISTS anomalies_detected (
    id BIGSERIAL PRIMARY KEY,
    timestamp TIMESTAMP WITHOUT TIME ZONE NOT NULL,
    client_id VARCHAR(20) NOT NULL,
    consumption_kw NUMERIC(10, 3) NOT NULL,
    alert_threshold_kw NUMERIC(10, 3),
    anomaly_type VARCHAR(50) NOT NULL, -- 'SPIKE_SURCONSOMMATION', 'BLACKOUT_PANNE', 'SOUS_CONSOMMATION'
    confidence_score NUMERIC(5, 3) DEFAULT 1.0,
    detected_by VARCHAR(30) DEFAULT 'SPARK_SPEED_LAYER',
    status VARCHAR(20) DEFAULT 'ACTIVE', -- 'ACTIVE', 'ACKNOWLEDGED', 'RESOLVED'
    detected_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_anomalies_ts ON anomalies_detected(timestamp);
CREATE INDEX IF NOT EXISTS idx_anomalies_client ON anomalies_detected(client_id);
CREATE INDEX IF NOT EXISTS idx_anomalies_status ON anomalies_detected(status);

-- 4. Table des Prédictions de Consommation (Batch Layer Spark MLlib)
CREATE TABLE IF NOT EXISTS ml_predictions (
    id BIGSERIAL PRIMARY KEY,
    target_timestamp TIMESTAMP WITHOUT TIME ZONE NOT NULL,
    client_id VARCHAR(20) NOT NULL,
    predicted_consumption_kw NUMERIC(10, 3) NOT NULL,
    actual_consumption_kw NUMERIC(10, 3),
    absolute_error_mae NUMERIC(10, 3),
    model_version VARCHAR(50) DEFAULT 'RandomForestRegressor_v1',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_predictions_target_ts ON ml_predictions(target_timestamp);
CREATE INDEX IF NOT EXISTS idx_predictions_client ON ml_predictions(client_id);

-- 5. Vue d'analyse combinée (Monitoring Réel vs Prédictions)
CREATE OR REPLACE VIEW view_realtime_energy_monitoring AS
SELECT 
    m.client_id,
    c.client_type,
    c.region,
    c.contracted_power_kw,
    c.alert_threshold_kw,
    m.target_timestamp,
    m.predicted_consumption_kw,
    m.actual_consumption_kw,
    CASE 
        WHEN m.actual_consumption_kw > c.alert_threshold_kw THEN 'PIC_CRITIQUE'
        WHEN m.actual_consumption_kw IS NULL THEN 'EN_ATTENTE_MESURE'
        ELSE 'NORMAL'
    END AS operational_status
FROM ml_predictions m
JOIN clients_metadata c ON m.client_id = c.client_id;
