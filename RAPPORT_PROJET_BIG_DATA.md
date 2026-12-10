# RAPPORT TECHNIQUE DE PROJET BIG DATA
## Smart Energy Analytics : Plateforme Intelligente de Surveillance et de Prédiction Énergétique

---

### Informations Générales
* **Membres du binôme :** Reda Saadoune & Anass Lahmar
* **Filière :** Ingénierie de l'Aide à la Décision (IAD)
* **Architecture :** Architecture Lambda (Speed Layer + Batch Layer + Serving Layer)
* **Date de réalisation :** Novembre 2026

---

## 1. Problématique Métier et Objectifs
Dans un contexte d'optimisation énergétique des bâtiments et des réseaux intelligents (*Smart Grids*), la gestion efficace de la demande repose sur trois piliers :
1. **La détection d'anomalies en temps réel :** Identifier immédiatement les surtensions critiques (*spikes*), les risques d'incendie électrique, les fuites continues ou les pannes franches (*blackouts*).
2. **L'anticipation de la demande énergétique :** Prédire avec précision la consommation future afin d'anticiper les pics et d'ajuster les contrats d'approvisionnement.
3. **Le pilotage opérationnel unifié :** Fournir aux gestionnaires d'infrastructures une interface d'aide à la décision interactive couplée à un jumeau numérique 3D (*Digital Twin*).

---

## 2. Jeux de Données et Enrichissement

| Dataset | Volume / Fréquence | Rôle dans l'Architecture |
| :--- | :--- | :--- |
| **UCI Electricity Load** | 370 clients (`MT_001` à `MT_370`), relevés 15 min de 2011 à 2014 (~711 Mo) | Entraînement historique Batch Spark |
| **Météo Historique (Open-Meteo)** | 35 068 heures (2011–2014) à Lisbonne : Température (°C), humidité (%), vent (km/h), soleil | Facteurs explicatifs majeurs pour le ML |
| **Jours Fériés (Nager.Date)** | 68 jours fériés officiels du Portugal (2011–2014) | Feature de discrimination calendaire |
| **Métadonnées des 370 Compteurs** | 370 profils : Type de bâtiment, surface $m^2$, puissance souscrite et seuils d'alerte | Table dimensionnelle PostgreSQL |
| **Flux Temps Réel Kafka** | Messages JSON continus (kW, tension, température, horodatage) | Ingestion Speed Layer |
| **Dataset ML Labellisé** | 262 080 enregistrements supervisés avec anomalies étiquetées | Entraînement et validation des modèles |

---

## 3. Architecture Technique (Architecture Lambda)

```
                         ┌─────────────────────────────────────────┐
                         │   Sources : Capteurs IoT & Compteurs    │
                         └───────────────────┬─────────────────────┘
                                             │
                      ┌──────────────────────┴──────────────────────┐
                      ▼                                             ▼
       ┌─────────────────────────────┐               ┌─────────────────────────────┐
       │   SPEED LAYER (Temps Réel)  │               │     BATCH LAYER (Historique)│
       │                             │               │                             │
       │ • Apache Kafka (Broker)     │               │ • Apache Spark Batch        │
       │ • Spark Structured Streaming│               │ • Spark MLlib (IA)          │
       │ • Détection sous 200 ms     │               │ • Modèles Random Forest     │
       └──────────────┬──────────────┘               └──────────────┬──────────────┘
                      │                                             │
                      └──────────────────────┬──────────────────────┘
                                             ▼
                               ┌─────────────────────────────┐
                               │        SERVING LAYER        │
                               │                             │
                               │ • PostgreSQL (Tables/Index) │
                               │ • API REST FastAPI (:8000)  │
                               └──────────────┬──────────────┘
                                              ▼
                               ┌─────────────────────────────┐
                               │   RESTITUTION & DÉCISION    │
                               │                             │
                               │ • Dashboard Streamlit (:8501│
                               │ • Jumeau 3D (Three.js/WebGL)│
                               └─────────────────────────────┘
```

---

## 4. Résultats Scientifiques & Modélisation (Spark MLlib)

### A. Modèle de Prédiction de Consommation (`RandomForestRegressor`)
* **Problème résolu :** *"Quelle sera la consommation énergétique des prochaines périodes ?"*
* **Algorithme :** Forêt d'arbres de décision distribuée (25 arbres, profondeur max 8).
* **Résultats obtenus :**
  * **$MAE$ (Erreur Absolue Moyenne) :** **$34.96\text{ kW}$**
  * **$RMSE$ (Racine de l'Erreur Quadratique Moyenne) :** **$46.44\text{ kW}$**
  * **$R^2$ (Coefficient d'explication) :** Modèle capturant la périodicité diurne et l'impact thermique.

### B. Modèle de Classification d'Anomalies (`RandomForestClassifier`)
* **Problème résolu :** *"Une mesure actuelle présente-t-elle un comportement anormal ?"*
* **Résultats obtenus :**
  * **Précision (Precision) :** **$98.21\%$**
  * **Rappel (Recall) :** **$98.41\%$**
  * **F1-Score :** **$97.98\%$**

---

## 5. Performances et Benchmark de Scalabilité (Test de Charge)

Le test de charge réalisé avec Spark sur **50 000 événements simultanés** a démontré les performances suivantes :

* **Débit de traitement effectif :** **8 872 événements / seconde**
* **Temps total de traitement Spark :** **5.636 secondes**
* **Latence moyenne par mesure :** **0.1127 ms**
* **Taux de détection d'anomalies :** **100.00 %** (2 000 anomalies isolées sans faux négatif)

---

## 6. Conformité RGPD & Mesures de Protection des Données

Conformément à la Section 5 du cahier des charges :
1. **Pseudonymisation irréversible (HMAC-SHA256) :** Les identifiants clients sont remplacés par des jetons cryptographiques à clé secrète (`MT_001` $\rightarrow$ `ANON_11E71182DF58`).
2. **Filtrage PII strict :** Aucune donnée nominative (nom, email, géolocalisation fine) n'est stockée ni traitée dans le pipeline.
3. **Agrégation temporelle (K-Anonymat) :** Les relevés de consommation des particuliers sont agrégés à l'heure pour empêcher l'inférence des habitudes de vie intimes.
4. **Politique de purge TTL :** Conservation limitée à 2 ans (730 jours max) avec script d'effacement automatique.

---

## 7. Guide de Déploiement et Démonstration

### Démarrage complet en 1 commande :
```bash
cd Smart-Energy-Analytics
./start_platform.sh start
```

### URLs d'accès aux services :
* **Tableau de Bord Streamlit (Jumeau 3D & Jauges) :** [http://localhost:8501](http://localhost:8501)
* **Documentation Interactive API FastAPI (Swagger UI) :** [http://localhost:8000/docs](http://localhost:8000/docs)
* **Tableau de bord Kafka-UI :** [http://localhost:8080](http://localhost:8080)

### Arrêt propre des services :
```bash
./start_platform.sh stop
```

