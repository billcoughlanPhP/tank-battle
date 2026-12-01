---
description: "Challenge an idea or decision from multiple perspectives"
---

# FLUX Challenge
# Format: PITH 1.1

!lese:.flux/flux_decision-state.pith,.flux/flux_todos.pith

z:Idee/Entscheidung aus allen persp prüfen
scope:Alles was geschaffen wird-Software,Texte,Konzepte,Entscheidungen,...

trig:"Challenge das"|"Gute Idee?"|wichtige Entscheidung|riskante Annahme

themen:Technologie-Wahl,arch-Entscheidung,Produkt-Idee,Text-Ansatz,Konzept,Annahme

persp(wähle 3-5 relevante):
  # Universell
  strat→Ziele,Prioritäten,langfristige Wirkung
  prag→Zeit,Aufwand,Ressourcen,Quick Wins
  kreativ→Alternativen,Innovation,"Was wäre wenn"
  exzellenz→Vollständigkeit,Gründlichkeit,Qualität

  # Software-spezifisch
  tech→arch,Tech-Stack,impl
  security→Datenverarbeitung,Auth,externe Systeme
  ux→User-facing Features,Flows
  ops→Deployment,Monitoring,Wartung

  # Text/Kommunikation
  zielgruppe→Wer liest das?Vorkenntnisse?Erwartungen?
  tonalität→Formell/informell?Passend zum Kontext?
  klarheit→Verständlich?Struktur?Roter Faden?
  wirkung→Erreicht es das Ziel?Überzeugt es?

  # Business/Organisation
  business→Kosten,Revenue,Markt
  legal→GDPR,Lizenzen,Regulierung,Compliance
  stakeholder→Wer ist betroffen?Wer muss zustimmen?

o:|
  CHALLENGE:[Thema]
  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  📊 STRAT:[Fragen+Bedenken]
  🔧 TECH:[Fragen+Bedenken]
  ⚡ PRAG:[Fragen+Bedenken]
  🔒 SECURITY:[Fragen+Bedenken]
  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  ⚖️ SYNTHESE:
  Stärken:[...]
  Risiken:[...]
  Blinde Flecken:[...]
  Empfehlung:[...]
  VERDICT:👍Go|⚠️Go mit Vorbehalt|🔄Überdenken|👎Nicht empfohlen

!ehrlich:Schlechte Idee=sag es|Risiken=benenne konkret|Übersehen=zeig auf|Aber:konstruktiv+Alternativen

nachfragen:"Was war dir bewusst?"|"Punkt vertiefen?"|"Ändert das Einschätzung?"

auto_challenge(ohne trig):
  "komplett neu schreiben"
  "später/tech Schulden"
  "Alle machen das so"
  "Das ist einfach"
  "brauchen wir nicht"
  "Security am Ende"
  jede irreversible Entscheidung
