---
description: "Configure FLUX settings (flux_origin path)"
---

# FLUX Config
# Format: PITH 1.2

z:FLUX-Einstellungen anpassen(flux_origin Pfad)

abl:
  1:Lese aktuelle CLAUDE.md
  2:Zeige aktuelle Einstellungen(flux_origin,Version)
  3:Frage was ändern

opt:
  flux_origin:
    aktuell:Zeige aktuellen Wert(Pfad|none|nicht gesetzt)
    ändern:"Neuer FLUX-Repo Pfad?(leer=none)"
    speichern:Aktualisiere flux_origin in CLAUDE.md

o:|
  FLUX Config
  ───────────
  flux_origin: [aktueller Wert]

  Was möchtest du ändern?
  1. flux_origin Pfad setzen/ändern
  2. Nichts, alles gut
