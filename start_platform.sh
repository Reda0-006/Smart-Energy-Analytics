#!/usr/bin/env bash
# =============================================================================
# Smart Energy Analytics - Script de Démarrage Global
# Filière IAD - Reda Saadoune & Anass Lahmar
# Interface unique : Tower Energy Twin (React/Three.js :3000) + FastAPI (:8000)
# =============================================================================

set -e

BASE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$BASE_DIR"

BUN_BIN="$HOME/.bun/bin/bun"
if [ ! -f "$BUN_BIN" ]; then
    BUN_BIN="$(which bun || which npm || echo "bun")"
fi

# Couleurs pour l'affichage console
GREEN='\033[0;32m'
CYAN='\033[0;36m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

echo -e "${CYAN}=====================================================================${NC}"
echo -e "${CYAN}  SMART ENERGY ANALYTICS PLATFORM - GESTION DU DÉPLOIEMENT (IAD)     ${NC}"
echo -e "${CYAN}=====================================================================${NC}"

usage() {
    echo "Usage: $0 {start|stop|status|train-ml|stream-test|benchmark}"
    echo ""
    echo "Commandes disponibles :"
    echo "  start        : Démarre FastAPI (:8000) et Tower Energy Twin (:3000)"
    echo "  stop         : Arrête tous les serveurs et processus du projet"
    echo "  status       : Vérifie l'état des ports et services actifs"
    echo "  train-ml     : Entraîne les modèles Spark MLlib (Random Forest)"
    echo "  stream-test  : Exécute un test de flux continu (Speed Layer)"
    echo "  benchmark    : Lance le test de scalabilité et de charge (50k msg)"
    exit 1
}

case "$1" in
    start)
        echo -e "\n${YELLOW}[1/3] Vérification de l'environnement virtuel (.venv)...${NC}"
        if [ ! -d ".venv" ]; then
            echo -e "${RED}Erreur : .venv introuvable. Veuillez exécuter 'python3 -m venv .venv'.${NC}"
            exit 1
        fi
        source .venv/bin/activate

        echo -e "${YELLOW}[2/3] Démarrage de l'API REST FastAPI (Port 8000)...${NC}"
        pkill -f "uvicorn api.main:app" || true
        nohup .venv/bin/uvicorn api.main:app --host 0.0.0.0 --port 8000 > /tmp/fastapi_energy.log 2>&1 < /dev/null &
        disown
        sleep 2
        echo -e "${GREEN}✓ API active : http://localhost:8000/docs${NC}"

        echo -e "${YELLOW}[3/3] Démarrage de Tower Energy Twin React / Three.js (Port 3000)...${NC}"
        pkill -f "vite dev" || true
        if [ -d "tower-energy-twin-main" ]; then
            cd tower-energy-twin-main
            nohup "$BUN_BIN" run dev --host 0.0.0.0 --port 3000 > /tmp/tower_twin.log 2>&1 < /dev/null &
            disown
            cd ..
            sleep 3
            echo -e "${GREEN}✓ Tower Energy Twin actif : http://localhost:3000${NC}"
        fi

        echo -e "\n${GREEN}=====================================================================${NC}"
        echo -e "${GREEN}  PLATEFORME BIG DATA OPÉRATIONNELLE EN DIRECT !                    ${NC}"
        echo -e "${GREEN}  - Application Principale  : http://localhost:3000                 ${NC}"
        echo -e "${GREEN}  - API REST & Documentation: http://localhost:8000/docs            ${NC}"
        echo -e "${GREEN}=====================================================================${NC}"
        ;;

    stop)
        echo -e "${YELLOW}Arrêt des serveurs en cours...${NC}"
        pkill -f "uvicorn api.main:app" || true
        pkill -f "vite dev" || true
        pkill -f "streamlit run dashboard/app.py" || true
        echo -e "${GREEN}✓ Tous les services applicatifs ont été arrêtés.${NC}"
        ;;

    status)
        echo -e "\n${YELLOW}Vérification des ports et services :${NC}"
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
