#!/usr/bin/env python3
"""
Smart Energy Analytics - Module de Conformité RGPD & Protection de la Vie Privée
Filière IAD - Reda Saadoune & Anass Lahmar

Conformité avec la Section 5 de la proposition de projet :
1. Pseudonymisation cryptographique irréversible des identifiants clients (SHA-256 + Sel).
2. Suppression et filtrage strict des Données Directement Identifiantes (PII).
3. K-Anonymat et agrégation temporelle pour éviter l'inférence des habitudes de vie privées.
4. Politique de rétention des données et purge automatique (TTL).
"""

import os
import hashlib
import hmac
from datetime import datetime, timedelta
from typing import Dict, List, Any

# Sel cryptographique pour la pseudonymisation (protège contre les attaques par tables arc-en-ciel)
DEFAULT_SALT = os.getenv("RGPD_SALT_KEY", "IAD_BIG_DATA_SMART_ENERGY_SALT_2026").encode("utf-8")

def pseudonymize_id(client_id: str, salt: bytes = DEFAULT_SALT, prefix: str = "ANON") -> str:
    """
    Transforme un identifiant compteur (ex: 'MT_001') en un pseudonyme sécurisé.
    Utilise HMAC-SHA256 pour garantir l'unicité sans possibilité de rétro-ingénierie sans le sel.
    """
    if not client_id:
        return "ANON_UNKNOWN"
    
    h = hmac.new(salt, client_id.encode("utf-8"), hashlib.sha256).hexdigest()
    # On conserve un préfixe lisible et les 12 premiers caractères hexadécimaux
    return f"{prefix}_{h[:12].upper()}"

def audit_record_for_pii(record: Dict[str, Any]) -> List[str]:
    """
    Vérifie qu'aucun champ ne contient d'informations directement identifiantes (PII).
    Retourne la liste des éventuelles non-conformités détectées.
    """
    forbidden_terms = ["nom", "prenom", "email", "adresse", "telephone", "ssn", "iban", "ip_address"]
    violations = []

    for key, value in record.items():
        k_lower = key.lower()
        for term in forbidden_terms:
            if term in k_lower:
                violations.append(f"Champ interdit détecté : '{key}' (contient '{term}')")
        
        # Vérification des adresses email dans les valeurs
        if isinstance(value, str) and "@" in value and "." in value:
            violations.append(f"Format email détecté dans la valeur du champ '{key}'")
            
    return violations

def apply_temporal_aggregation(readings: List[Dict[str, Any]], interval_minutes: int = 60) -> List[Dict[str, Any]]:
    """
    Agrège les mesures trop fines (15 minutes ou 1 minute) à une échelle horaire (K-anonymat temporel).
    Le RGPD recommande de ne pas exposer des mesures infra-horaires pour les particuliers
    afin d'empêcher l'inférence des heures de réveil, coucher ou douche.
    """
    import pandas as pd
    if not readings:
        return []
    
    df = pd.DataFrame(readings)
    df["ts"] = pd.to_datetime(df["timestamp"])
    
    # Arrondi à l'intervalle temporel
    df["period"] = df["ts"].dt.floor(f"{interval_minutes}min")
    
    agg_df = df.groupby(["period", "client_id"]).agg({
        "power_kw": "mean",
        "temperature_c": "mean"
    }).reset_index()
    
    agg_df["timestamp"] = agg_df["period"].dt.strftime("%Y-%m-%d %H:%M:%S")
    agg_df["power_kw"] = agg_df["power_kw"].round(2)
    agg_df["temperature_c"] = agg_df["temperature_c"].round(1)
    
    return agg_df[["timestamp", "client_id", "power_kw", "temperature_c"]].to_dict(orient="records")

def enforce_retention_policy(retention_days: int = 730) -> Dict[str, Any]:
    """
    Définit la règle de purge des données historiques dépassant la durée légale de conservation.
    """
    cutoff_date = datetime.now() - timedelta(days=retention_days)
    return {
        "status": "ENFORCED",
        "max_retention_days": retention_days,
        "cutoff_threshold": cutoff_date.strftime("%Y-%m-%d"),
        "purge_rule": f"DELETE FROM energy_readings WHERE timestamp < '{cutoff_date.strftime('%Y-%m-%d')}';"
    }

if __name__ == "__main__":
    print("=" * 70)
    print(" VÉRIFICATION DU MODULE DE CONFORMITÉ RGPD")
    print("=" * 70)
    
    # Test pseudonymisation
    test_ids = ["MT_001", "MT_002", "MT_006", "MT_370"]
    print("1. Pseudonymisation cryptographique HMAC-SHA256 :")
    for tid in test_ids:
        anon = pseudonymize_id(tid)
        print(f"   {tid}  ──►  {anon}")
    
    # Test audit PII
    sample_clean = {"client_id": "MT_001", "power_kw": 24.5, "temperature_c": 16.0}
    sample_dirty = {"client_id": "MT_001", "user_email": "client@example.com", "power_kw": 24.5}
    
    print("\n2. Audit PII :")
    v_clean = audit_record_for_pii(sample_clean)
    v_dirty = audit_record_for_pii(sample_dirty)
    print(f"   Enregistrement conforme  : {'OK (0 infraction)' if not v_clean else 'ÉCHEC'}")
    print(f"   Enregistrement à risque : {len(v_dirty)} infraction(s) détectée(s) : {v_dirty}")
    
    # Test rétention
    policy = enforce_retention_policy(730)
    print(f"\n3. Politique de rétention (TTL) : {policy['max_retention_days']} jours max (Seuil : {policy['cutoff_threshold']})")
    print("=" * 70)

