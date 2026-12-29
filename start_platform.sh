#!/usr/bin/env bash
# =============================================================================
# Smart Energy Analytics - Script de Démarrage Global (1 seule commande)
# Filière IAD - Reda Saadoune & Anass Lahmar
# Lance : Docker (Kafka + PostgreSQL), FastAPI (:8000), Tower 3D (:3000),
#         Producer IoT et Spark Structured Streaming.
# =============================================================================

set -e

BASE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$BASE_DIR"

BUN_BIN="$HOME/.bun/bin/bun"
if [ ! -f "$BUN_BIN" ]; then
    BUN_BIN="$(which bun || which npm || echo "bun")"
fi

# Couleurs
GREEN='\033[0;32m'
CYAN='\033[0;36m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

echo -e "${CYAN}=====================================================================${NC}"
echo -e "${CYAN}  SMART ENERGY ANALYTICS PLATFORM - DÉMARRAGE COMPLET (IAD)          ${NC}"
echo -e "${CYAN}=====================================================================${NC}"

port_open() {
    (echo >/dev/tcp/127.0.0.1/"$1") >/dev/null 2>&1
}

usage() {
    echo "Usage: $0 {start|stop|status|lakehouse|train-ml|stream-test|benchmark}"
    echo ""
    echo "Commandes disponibles :"
    echo "  start        : Démarre TOUT le projet (Docker, FastAPI, Tower 3D, Streaming)"
    echo "  stop         : Arrête tous les services et conteneurs du projet"
    echo "  status       : Vérifie l'état de tous les services"
    echo "  lakehouse    : Exécute le pipeline Médaillon (Bronze -> Silver GE -> Gold Cube)"
    echo "  train-ml     : Entraîne les modèles Spark MLlib (Random Forest + MLflow)"
    echo "  stream-test  : Exécute un test de flux continu (Speed Layer)"
    echo "  benchmark    : Lance le test de scalabilité et de charge (50k msg)"
    exit 1
}

case "$1" in
    start)
        echo -e "\n${YELLOW}[1/5] Vérification de l'environnement virtuel (.venv)...${NC}"
        if [ ! -d ".venv" ]; then
            echo -e "${RED}Erreur : .venv introuvable. Exécutez 'python3 -m venv .venv && pip install -r requirements.txt'.${NC}"
            exit 1
        fi
        source .venv/bin/activate

        echo -e "${YELLOW}[2/5] Démarrage de l'infrastructure Docker (Kafka + PostgreSQL)...${NC}"
        if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
            docker compose up -d
            echo -e "${GREEN}✓ Docker actif (Kafka :9092, Kafka UI :8080, PostgreSQL :5432)${NC}"
            # Attendre jusqu'à 15s que Kafka écoute sur 9092
            for _ in $(seq 1 15); do
                port_open 9092 && break
                sleep 1
            done
        else
            echo -e "${YELLOW}⚠ Docker non accessible sans sudo (mode repli local activé).${NC}"
            echo -e "${YELLOW}  Pour activer Kafka/PostgreSQL : sudo docker compose up -d${NC}"
        fi

        echo -e "${YELLOW}[3/5] Démarrage de l'API REST FastAPI (Port 8000)...${NC}"
        pkill -f "uvicorn api.main:app" || true
        nohup .venv/bin/uvicorn api.main:app --host 0.0.0.0 --port 8000 > /tmp/fastapi_energy.log 2>&1 < /dev/null &
        disown
        sleep 2
        echo -e "${GREEN}✓ FastAPI actif : http://localhost:8000/docs${NC}"

        echo -e "${YELLOW}[4/5] Démarrage du Frontend Tower Energy Twin 3D (Port 3000)...${NC}"
        pkill -f "vite dev" || true
        if [ -d "tower-energy-twin-main" ]; then
            cd tower-energy-twin-main
            nohup "$BUN_BIN" run dev --host 0.0.0.0 --port 3000 > /tmp/tower_twin.log 2>&1 < /dev/null &
            disown
            cd ..
            sleep 3
            echo -e "${GREEN}✓ Tower Energy Twin actif : http://localhost:3000${NC}"
        fi

        echo -e "${YELLOW}[5/5] Démarrage du Speed Layer (Producer IoT + Spark Streaming)...${NC}"
        pkill -f "streaming/producer.py" || true
        pkill -f "streaming/spark_streaming_consumer.py" || true
        if port_open 9092; then
            # Créer le topic smartmeter-events s'il n'existe pas encore
            docker exec smart_energy_kafka kafka-topics --create --if-not-exists \
                --topic smartmeter-events --bootstrap-server kafka:29092 \
                --partitions 3 --replication-factor 1 >/dev/null 2>&1 || true

            PYTHONUNBUFFERED=1 nohup .venv/bin/python streaming/producer.py --rate 1.5 --anomaly-prob 0.15 > /tmp/kafka_producer.log 2>&1 < /dev/null &
            disown
            sleep 2
            PYTHONUNBUFFERED=1 nohup .venv/bin/python streaming/spark_streaming_consumer.py > /tmp/spark_streaming.log 2>&1 < /dev/null &
            disown
            echo -e "${GREEN}✓ Producer IoT & Spark Streaming lancés (logs: /tmp/kafka_producer.log, /tmp/spark_streaming.log)${NC}"
        else
            echo -e "${YELLOW}⚠ Kafka (:9092) non détecté — Producer et Spark Streaming en attente de Docker.${NC}"
        fi

        echo -e "\n${GREEN}=====================================================================${NC}"
        echo -e "${GREEN}  PLATEFORME SMART ENERGY ANALYTICS OPÉRATIONNELLE !                 ${NC}"
        echo -e "${GREEN}  - Application Principale  : http://localhost:3000                  ${NC}"
        echo -e "${GREEN}  - API REST & Documentation: http://localhost:8000/docs             ${NC}"
        if port_open 8080; then
            echo -e "${GREEN}  - Kafka UI                : http://localhost:8080                  ${NC}"
        fi
        if port_open 3001; then
            echo -e "${GREEN}  - Grafana (admin/admin)   : http://localhost:3001                  ${NC}"
        fi
        if port_open 8088; then
            echo -e "${GREEN}  - Airflow (admin/admin)   : http://localhost:8088                  ${NC}"
        fi
        if port_open 5000; then
            echo -e "${GREEN}  - MLflow Tracking         : http://localhost:5000                  ${NC}"
        fi
        if port_open 8083; then
            echo -e "${GREEN}  - Kafka Connect (Debezium): http://localhost:8083/connectors       ${NC}"
        fi
        echo -e "${GREEN}=====================================================================${NC}"
        ;;

    stop)
        echo -e "${YELLOW}Arrêt de tous les services en cours...${NC}"
        pkill -f "uvicorn api.main:app" || true
        pkill -f "vite dev" || true
        pkill -f "streaming/producer.py" || true
        pkill -f "streaming/spark_streaming_consumer.py" || true
        pkill -f "streamlit run dashboard/app.py" || true
        if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
            docker compose down || true
        fi
        echo -e "${GREEN}✓ Tous les services ont été arrêtés.${NC}"
        ;;

    status)
        echo -e "\n${YELLOW}État de tous les services :${NC}"
        echo -n " • Tower Energy Twin (:3000) : "
        if curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/ | grep -q "200"; then
            echo -e "${GREEN}EN LIGNE (HTTP 200)${NC}"
        else
            echo -e "${RED}HORS LIGNE${NC}"
        fi

        echo -n " • FastAPI           (:8000) : "
        if curl -s -o /dev/null -w "%{http_code}" http://localhost:8000/ | grep -q "200"; then
            echo -e "${GREEN}EN LIGNE (HTTP 200)${NC}"
        else
            echo -e "${RED}HORS LIGNE${NC}"
        fi

        echo -n " • Kafka Broker      (:9092) : "
        if port_open 9092; then
            echo -e "${GREEN}EN LIGNE${NC}"
        else
            echo -e "${YELLOW}HORS LIGNE (Docker requis)${NC}"
        fi

        echo -n " • PostgreSQL        (:5432) : "
        if port_open 5432; then
            echo -e "${GREEN}EN LIGNE${NC}"
        else
            echo -e "${YELLOW}HORS LIGNE (Mode fallback local actif)${NC}"
        fi

        echo -n " • Grafana           (:3001) : "
        if port_open 3001; then
            echo -e "${GREEN}EN LIGNE (http://localhost:3001)${NC}"
        else
            echo -e "${YELLOW}HORS LIGNE (Docker requis)${NC}"
        fi

        echo -n " • Apache Airflow    (:8088) : "
        if port_open 8088; then
            echo -e "${GREEN}EN LIGNE (http://localhost:8088)${NC}"
        else
            echo -e "${YELLOW}HORS LIGNE (Docker requis)${NC}"
        fi

        echo -n " • MLflow Tracking   (:5000) : "
        if port_open 5000; then
            echo -e "${GREEN}EN LIGNE (http://localhost:5000)${NC}"
        else
            echo -e "${YELLOW}HORS LIGNE (Docker requis)${NC}"
        fi

        echo -n " • Debezium Connect  (:8083) : "
        if port_open 8083; then
            echo -e "${GREEN}EN LIGNE (http://localhost:8083)${NC}"
        else
            echo -e "${YELLOW}HORS LIGNE (Docker requis)${NC}"
        fi

        echo -n " • Producer IoT              : "
        if pgrep -f "streaming/producer.py" >/dev/null 2>&1; then
            echo -e "${GREEN}EN COURS${NC}"
        else
            echo -e "${YELLOW}ARRÊTÉ${NC}"
        fi

        echo -n " • Spark Streaming           : "
        if pgrep -f "streaming/spark_streaming_consumer.py" >/dev/null 2>&1; then
            echo -e "${GREEN}EN COURS${NC}"
        else
            echo -e "${YELLOW}ARRÊTÉ${NC}"
        fi
        ;;

    lakehouse)
        echo -e "\n${YELLOW}Exécution du pipeline Lakehouse Médaillon (Bronze -> Silver GE -> Gold Cube)...${NC}"
        source .venv/bin/activate
        python lakehouse/medallion_pipeline.py
        ;;

    train-ml)
        echo -e "\n${YELLOW}Exécution du pipeline Spark MLlib...${NC}"
        source .venv/bin/activate
        python ml/train_models.py
        ;;

    stream-test)
        echo -e "\n${YELLOW}Test de flux streaming (Speed Layer)...${NC}"
        source .venv/bin/activate
        python streaming/test_speed_layer.py
        ;;

    benchmark)
        echo -e "\n${YELLOW}Lancement du test de charge Spark...${NC}"
        source .venv/bin/activate
        python benchmarks/load_test_scalability.py
        ;;

    *)
        usage
        ;;
esac
