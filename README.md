# Smart Energy Analytics

Plateforme Big Data de surveillance, de détection d'anomalies temps réel et de prédiction énergétique basée sur une **Architecture Lambda** avec **Jumeau Numérique 3D** (React 19 / Three.js).

## Architecture & Technologies

- **Speed Layer (Temps réel)** : Apache Kafka, Zookeeper, Kafka UI, Spark Structured Streaming (`streaming/`)
- **Batch Layer & IA** : Apache Spark MLlib — Random Forest Regressor & Classifier (`ml/train_models.py`)
- **Serving Layer** : PostgreSQL 15 (`docker/init_db.sql`), API REST FastAPI (`api/main.py`)
- **Conformité RGPD** : Pseudonymisation HMAC-SHA256, audit PII, K-anonymat temporel et politique TTL (`rgpd/anonymizer.py`)
- **Frontend & Jumeau 3D** : React 19, TypeScript, Three.js (`@react-three/fiber`), Recharts, Tailwind CSS (`tower-energy-twin-main/`)
- **Benchmarks** : Test de scalabilité Spark 50 000 événements (`benchmarks/load_test_scalability.py`)

## Démarrage rapide

```bash
# 1. Configurer l'environnement
cp .env.example .env
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# 2. Installer les dépendances frontend
cd tower-energy-twin-main && bun install && cd ..

# 3. (Optionnel) Démarrer Kafka, Kafka UI et PostgreSQL
docker compose up -d

# 4. Démarrer la plateforme (FastAPI :8000 + Jumeau 3D :3000)
./start_platform.sh start
```

### Services & URLs

- **Application principale (Jumeau 3D, ML & What-If, Streaming, 370 Compteurs, RGPD)** : `http://localhost:3000`
- **API REST & Swagger UI** : `http://localhost:8000/docs`
- **Kafka UI** *(Docker)* : `http://localhost:8080`
- **Grafana (Monitoring Temps Réel)** *(Docker — `admin` / `admin`)* : `http://localhost:3001`
- **Apache Airflow (Orchestration DAGs)** *(Docker — `admin` / `admin`)* : `http://localhost:8088`

### Commandes utiles

```bash
./start_platform.sh status       # Vérifier l'état des services
./start_platform.sh stop         # Arrêter les services
./start_platform.sh train-ml     # Entraîner les modèles Spark MLlib
./start_platform.sh stream-test  # Tester le Speed Layer sans Kafka
./start_platform.sh benchmark    # Lancer le benchmark Spark (50k événements)
```

## Auteurs

- **Reda Saadoune** (`Reda0-006`)
- **Anass Lahmar** (`anass-learning`)

