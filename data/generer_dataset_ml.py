#!/usr/bin/env python3
"""
Générateur de Dataset ML enrichi pour le projet Smart Energy Analytics.
Fusionne :
- Les consommations du dataset UCI (LD2011_2014.txt)
- L'historique météo de Lisbonne (temperature, humidite, vent)
- Le calendrier des jours fériés et week-ends du Portugal
- L'injection d'anomalies réalistes et étiquetées (Spike, Panne/Blackout, Fuite/Sous-consommation)
"""

import sys
import csv
import random
from datetime import datetime

def load_holidays(holidays_file):
    holidays_set = set()
    with open(holidays_file, 'r', encoding='utf-8') as f:
        r = csv.DictReader(f)
        for row in r:
            holidays_set.add(row['date'])
    return holidays_set

def load_weather(weather_file):
    weather_dict = {}
    with open(weather_file, 'r', encoding='utf-8') as f:
        for line in f:
            if line.startswith('time,'):
                break
        for line in f:
            parts = line.strip().split(',')
            if len(parts) >= 6:
                ts_key = parts[0].replace('T', ' ')[:13] + ':00:00'
                weather_dict[ts_key] = {
                    'temp': parts[1],
                    'humidity': parts[2],
                    'apparent_temp': parts[3],
                    'precipitation': parts[4],
                    'wind_speed': parts[5]
                }
    return weather_dict

def main():
    holidays_file = "data/holidays/jours_feries_portugal_2011_2014.csv"
    weather_file = "data/weather/meteo_lisbon_2011_2014.csv"
    uci_file = "electricityloaddiagrams20112014/LD2011_2014.txt"
    output_file = "data/anomalies/dataset_energy_labeled_ml.csv"

    print("Chargement des jours fériés...")
    holidays_set = load_holidays(holidays_file)
    print(f"{len(holidays_set)} jours fériés chargés.")

    print("Chargement des données météo...")
    weather_dict = load_weather(weather_file)
    print(f"{len(weather_dict)} heures météo chargées.")

    target_clients = ['MT_001', 'MT_002', 'MT_003', 'MT_004', 'MT_005']
    start_date = "2013-01-01"
    end_date = "2014-06-30 23:45:00"
    anomaly_rate = 0.02 # 2% d'anomalies injectées

    random.seed(42)

    with open(uci_file, 'r', encoding='utf-8') as f_in, \
         open(output_file, 'w', newline='', encoding='utf-8') as f_out:
        
        raw_header = [h.strip('"\n\r ') for h in f_in.readline().split(';')]
        indices = {c: raw_header.index(c) for c in target_clients}

        fieldnames = [
            'timestamp', 'client_id', 'consumption_kw', 
            'temperature_c', 'humidity_pct', 'wind_speed_kmh',
            'hour', 'day_of_week', 'is_weekend', 'is_holiday',
            'is_anomaly', 'anomaly_type'
        ]
        writer = csv.DictWriter(f_out, fieldnames=fieldnames)
        writer.writeheader()

        count = 0
        anom_count = 0

        for line in f_in:
            parts = [p.strip('"\n\r ') for p in line.split(';')]
            ts_str = parts[0]

            if ts_str < start_date:
                continue
            if ts_str > end_date:
                break

            dt = datetime.strptime(ts_str, '%Y-%m-%d %H:%M:%S')
            date_str = ts_str[:10]
            hour_key = ts_str[:13] + ':00:00'

            w = weather_dict.get(hour_key, {
                'temp': '15.0', 'humidity': '70', 'apparent_temp': '15.0',
                'precipitation': '0.0', 'wind_speed': '10.0'
            })

            is_weekend = 1 if dt.weekday() >= 5 else 0
            is_holiday = 1 if date_str in holidays_set else 0

            for c in target_clients:
                val_str = parts[indices[c]].replace(',', '.')
                val = float(val_str) if val_str else 0.0

                is_anomaly = 0
                anomaly_type = 'NORMAL'

                if val > 1.0 and random.random() < anomaly_rate:
                    is_anomaly = 1
                    anom_choice = random.choice(['SPIKE', 'BLACKOUT', 'DRIFT'])
                    if anom_choice == 'SPIKE':
                        val = val * round(random.uniform(2.5, 4.5), 2)
                        anomaly_type = 'SPIKE_SURCONSOMMATION'
                    elif anom_choice == 'BLACKOUT':
                        val = 0.0
                        anomaly_type = 'BLACKOUT_PANNE'
                    elif anom_choice == 'DRIFT':
                        val = val * 0.2
                        anomaly_type = 'SOUS_CONSOMMATION_FUITE'
                    anom_count += 1

                writer.writerow({
                    'timestamp': ts_str,
                    'client_id': c,
                    'consumption_kw': round(val, 3),
                    'temperature_c': w['temp'],
                    'humidity_pct': w['humidity'],
                    'wind_speed_kmh': w['wind_speed'],
                    'hour': dt.hour,
                    'day_of_week': dt.weekday(),
                    'is_weekend': is_weekend,
                    'is_holiday': is_holiday,
                    'is_anomaly': is_anomaly,
                    'anomaly_type': anomaly_type
                })
                count += 1

    print(f"Génération terminée avec succès !")
    print(f"Fichier : {output_file}")
    print(f"Nombre de lignes : {count}")
    print(f"Anomalies : {anom_count} ({anom_count/count*100:.2f}%)")

if __name__ == "__main__":
    main()

