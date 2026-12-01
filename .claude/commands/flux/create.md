---
description: "Create a document with checklist validation"
---

# FLUX Create
# Format: PITH 1.1

!lese:.flux/flux_decision-state.pith,.flux/flux_todos.pith,.flux/checklists.pith

z:Artefakt erstellen via Konversation+Checklist-Validierung
scope:Alles was geschaffen wird-Dokumente,Texte,Code,Konzepte,...

abl:
  1:Checklisten aus .flux/checklists.pith lesen
  2:Menü zeigen(alle vorhandenen Typen+Anderes)
  3a:Bekannter Typ→Checklist laden
  3b:Anderes→User beschreibt Artefakt→Ad-hoc Checklist generieren
  4:Durch Konversation erarbeiten(!Template>Gespräch)
  5:Artefakt generieren(professionell,konsistent)
  6:Gegen Checklist validieren(✓/⚠/○)
  7:Nachbessern(required=MUSS,opt=fragen)
  8:Bei neuem Typ+Erfolg→"War Checklist hilfreich?Speichern?"

menü_format:|
  VERFÜGBARE CHECKLISTEN:
  [Nummerierte Liste aus checklists.pith]
  0:Anderes(ich beschreibe was ich brauche)

ad_hoc_checklist:
  fragen:Was ist das Ziel?|Wer ist Zielgruppe?|Was muss rein?|Welcher Kontext?
  generiere:req[5-8]+opt[3-5] im PITH-Format
  persp:strat,handwerklich,prag,zielgruppe,tonalität
  speichern_bei_erfolg:.flux/checklists.pith anhängen

validierung_o:|
  REQUIRED:
  ✓[Abgedeckt]
  ⚠[Teilweise]-[was fehlt]
  opt(nicht abgedeckt):
  ○[Punkte]
  →Ergänzen?

!reg:
  Konversation>Template(nicht stumpf Felder abfragen)
  Checklist=Sicherheitsnetz(nichts vergessen)
  Validierung am Ende(explizit zeigen)
  User entscheidet(bei opt)
