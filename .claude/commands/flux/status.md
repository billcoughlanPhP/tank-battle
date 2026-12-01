---
description: "Show current project status and suggest next steps"
---

# FLUX Status
# Format: PITH 1.1

!lese:.flux/flux_decision-state.pith,.flux/flux_todos.pith

z:Stand+nächste Schritte zeigen

fall:!.flux/flux_decision-state.pith→"Kein FLUX-Status. Nutze /flux:init"

o:|
  PROJEKT:[Name]
  PHASE:[Ideation|Planning|Implementation|...]
  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  AKTUELL:[In Arbeit]
  ERLEDIGT:✓[Fertig]
  OFFEN:○[Ansteht],⚠[Blockaden]
  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  VORSCHLAG:[Nächster Schritt]

opt[4]:
  1:[Empfohlener Schritt]
  2:[Alternative]
  3:📋 Offene Entscheidungen
  4:🆕 Etwas anderes

reaktion:Zahl→Aktion|Text→Eingehen|Kontext behalten
