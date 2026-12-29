#!/usr/bin/env python3
"""
Smart Energy Analytics - Producteur d'Événements IoT Kafka (Speed Layer)
Filière IAD - Reda Saadoune & Anass Lahmar

Simule l'envoi continu de mesures issues de compteurs intelligents connectés :
- Horodatage temps réel
- ID Compteur (MT_001 à MT_370)
- Consommation active (kW)
- Tension du réseau (V)
- Température ambiante (°C)
- Injection contrôlée d'anomalies (Pics de surconsommation, coupures/blackout)
"""

import os
import sys
import json
import time
import random
import argparse
from datetime import datetime
from dotenv import load_dotenv

# Charger les variables d'environnement
load_dotenv()

KAFKA_BROKER = os.getenv("KAFKA_BOOTSTRAP_SERVERS", "localhost:9092")
KAFKA_TOPIC = os.getenv("KAFKA_TOPIC", "smartmeter-events")

def parse_arguments():
    parser = argparse.ArgumentParser(description="Générateur et Producteur Kafka de compteurs intelligents")
    parser.add_argument("--broker", type=str, default=KAFKA_BROKER, help="Broker Kafka (ex: localhost:9092)")
    parser.add_argument("--topic", type=str, default=KAFKA_TOPIC, help="Topic Kafka cible")
    parser.add_argument("--num-meters", type=int, default=10, help="Nombre de compteurs simulés simultanément")
    parser.add_argument("--rate", type=float, default=1.0, help="Nombre d'émissions par seconde")
    parser.add_argument("--anomaly-prob", type=float, default=0.08, help="Probabilité d'injecter une anomalie (0 à 1)")
    parser.add_argument("--max-events", type=int, default=0, help="Nombre maximal d'événements à émettre (0 = infini)")
    parser.add_argument("--dry-run", action="store_true", help="Afficher les messages sur la console sans envoyer à Kafka")
    return parser.parse_args()

def load_client_thresholds():
    """Charge les seuils critiques depuis clients_metadata.csv pour calibrer les consommations."""
    base_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
    meta_path = os.path.join(base_dir, "data", "metadata", "clients_metadata.csv")
    thresholds = {}
    
    if os.path.exists(meta_path):
        import csv
        with open(meta_path, "r", encoding="utf-8") as f:
            reader = csv.DictReader(f)
            for row in reader:
                thresholds[row["client_id"]] = {
                    "type": row["client_type"],
                    "contracted": float(row["contracted_power_kw"]),
                    "threshold": float(row["alert_threshold_kw"])
                }
    return thresholds

def generate_reading(client_id, meta, anomaly_prob=0.08):
    """Génère une mesure IoT réaliste avec possibilité d'injection d'anomalie."""
    now = datetime.now()
    hour = now.hour
    
    base_power = meta.get("threshold", 40.0) * 0.45
    # Cycle diurne/nocturne (consommation plus forte de 8h à 20h)
    daily_factor = 1.3 if 8 <= hour <= 20 else 0.7
    noise = random.uniform(-0.15, 0.15) * base_power
    
    power = round(max(0.5, base_power * daily_factor + noise), 2)
    voltage = round(random.gauss(230.0, 3.0), 1)
    temp = round(14.0 + 6.0 * (1 - abs(hour - 14)/12) + random.uniform(-1, 1), 1)
    
    is_anomaly = 0
    anomaly_type = "NORMAL"
    
    # Injection aléatoire d'anomalies
    if random.random() < anomaly_prob:
        is_anomaly = 1
        anom_kind = random.choice(["SPIKE", "BLACKOUT", "DRIFT"])
        
        if anom_kind == "SPIKE":
            # Pic dépassant le seuil critique
            power = round(meta.get("threshold", 40.0) * random.uniform(1.2, 2.0), 2)
            anomaly_type = "SPIKE_SURCONSOMMATION"
        elif anom_kind == "BLACKOUT":
            # Panne brutale
            power = 0.0
            voltage = round(random.uniform(0.0, 10.0), 1)
            anomaly_type = "BLACKOUT_PANNE"
        elif anom_kind == "DRIFT":
            # Sous-consommation anormale
            power = round(base_power * 0.08, 2)
            anomaly_type = "SOUS_CONSOMMATION_FUITE"
            
    return {
        "timestamp": now.strftime("%Y-%m-%d %H:%M:%S"),
        "client_id": client_id,
        "power_kw": power,
        "voltage_v": voltage,
        "temperature_c": temp,
        "alert_threshold_kw": meta.get("threshold", 40.0),
        "is_anomaly": is_anomaly,
        "anomaly_type": anomaly_type
    }

def main():
    args = parse_arguments()
    print("=" * 70)
    print(" DÉMARRAGE DU PRODUCTEUR KAFKA - SMART ENERGY ANALYTICS")
    print("=" * 70)
    print(f"Broker cible       : {args.broker}")
    print(f"Topic cible        : {args.topic}")
    print(f"Nombre de compteurs: {args.num_meters}")
    print(f"Fréquence          : {args.rate} msg/sec")
    print(f"Taux d'anomalies   : {args.anomaly_prob * 100:.1f} %")
    print("=" * 70)

    # Chargement des métadonnées des compteurs
    all_thresholds = load_client_thresholds()
    target_clients = [f"MT_{i:03d}" for i in range(1, args.num_meters + 1)]

    # Initialisation du client Kafka si non dry-run
    producer = None
    if not args.dry_run:
        try:
            from kafka import KafkaProducer
            producer = KafkaProducer(
                bootstrap_servers=args.broker,
                value_serializer=lambda v: json.dumps(v).encode("utf-8"),
                acks="all",
                retries=3
            )
            print("Connexion au cluster Apache Kafka établie avec succès !\n")
        except Exception as e:
            print(f"[!] Attention : Impossible de joindre Kafka à {args.broker} ({e}).")
            print("--> Bascule automatique en mode SIMULATION (Dry-Run / Console).\n")
            args.dry_run = True

    sent_count = 0
    anomaly_count = 0
    delay = 1.0 / max(0.1, args.rate)

    try:
        while True:
            # Émettre pour un compteur aléatoire parmi les actifs
            client = random.choice(target_clients)
            meta = all_thresholds.get(client, {"threshold": 45.0, "type": "Bureaux"})
            msg = generate_reading(client, meta, anomaly_prob=args.anomaly_prob)

            if msg["is_anomaly"]:
                anomaly_count += 1
                badge = f"⚠️ [ANOMALIE: {msg['anomaly_type']}]"
            else:
                badge = "✓ [NORMAL]"

            # Envoi Kafka ou affichage console
            if not args.dry_run and producer:
                producer.send(args.topic, value=msg)
                producer.flush(timeout=2)
                print(f"{badge} {msg['timestamp']} | {msg['client_id']} -> {msg['power_kw']:>6.2f} kW (Seuil: {msg['alert_threshold_kw']} kW) -> Kafka", flush=True)
            else:
                print(f"{badge} {msg['timestamp']} | {msg['client_id']} -> {msg['power_kw']:>6.2f} kW (Tension: {msg['voltage_v']} V)", flush=True)

            sent_count += 1
            if args.max_events > 0 and sent_count >= args.max_events:
                print(f"\nLimite de {args.max_events} messages atteinte.")
                break

            time.sleep(delay)

    except KeyboardInterrupt:
        print("\nArrêt du producteur demandé par l'utilisateur.")
    finally:
        if producer:
            producer.flush()
            producer.close()
        print("-" * 70)
        print(f"Total messages émis : {sent_count} | Anomalies injectées : {anomaly_count}")
        print("=" * 70)

if __name__ == "__main__":
    main()

