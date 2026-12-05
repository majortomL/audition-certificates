# Audition Certificates Network

Diese Anwendung dient zur Erforschung von arabischen Samāʿ- und Lesebescheinigungen aus Handschriften. Sie macht Personen, Orte, Datierungen und ihre Beziehungen als Netzwerk sichtbar.

Die Oberfläche ist für die wissenschaftliche Exploration gedacht: Sie ersetzt keine philologische Prüfung der Quellen, hilft aber dabei, auffällige Personen, Orte, Zeiträume und Überlieferungszusammenhänge schneller zu finden.

## Starten der Anwendung

Wenn die Anwendung bereits läuft, öffnen Sie im Browser:

```text
http://127.0.0.1:8080/
```

Falls sie noch nicht läuft, muss sie zuerst gestartet werden. Dafür wird `npm` benötigt.

## Was ist npm und wie bekommt man es?

`npm` ist ein Hilfsprogramm, mit dem JavaScript-Anwendungen gestartet und vorbereitet werden können. Es wird zusammen mit Node.js installiert.

So installieren Sie Node.js und npm:

1. Öffnen Sie die Webseite:

```text
https://nodejs.org/
```

2. Laden Sie die empfohlene LTS-Version herunter.
3. Installieren Sie Node.js mit den vorgeschlagenen Standardeinstellungen.
4. Danach stehen sowohl `node` als auch `npm` auf dem Computer zur Verfügung.

Um zu prüfen, ob die Installation funktioniert hat, öffnen Sie ein Terminal und geben Sie ein:

```bash
npm --version
```

Wenn eine Versionsnummer erscheint, ist npm installiert.

## Wo gibt man den Startbefehl ein?

Der Befehl muss im Projektordner eingegeben werden. Dieser Ordner heißt in diesem Fall:

```text
audition-certificates
```

Unter Windows geht das zum Beispiel so:

1. Öffnen Sie den Ordner `audition-certificates` im Datei-Explorer.
2. Klicken Sie oben in die Adresszeile des Datei-Explorers.
3. Geben Sie dort `cmd` ein.
4. Drücken Sie Enter.

Es öffnet sich ein schwarzes Fenster, die Eingabeaufforderung. Dieses Fenster befindet sich dann bereits im richtigen Ordner.

Alternativ können Sie PowerShell oder das Terminal Ihrer Entwicklungsumgebung verwenden. Wichtig ist nur, dass der aktuelle Ordner der Projektordner `audition-certificates` ist.

Beim ersten Mal müssen die benötigten Programmpakete installiert werden:

```bash
npm install
```

Danach starten Sie die Anwendung mit:

```bash
npm start
```

Danach öffnet sich die Seite entweder automatisch oder ist über die Adresse oben erreichbar.

## Was wird angezeigt?

Die Anwendung nutzt die Datei:

```text
resources/master_merged.json
```

Darin befinden sich mehrere tausend annotierte Bescheinigungen. Jede Bescheinigung enthält:

- den arabischen Text
- Personen
- Orte
- Datierungen
- Rollen wie Leser, Hörer, Schreiber, Besitzer oder Überlieferer
- Angaben zu Handschrift, Bibliothek, Signatur und Werk

## Die Netzwerkgrafik

Die große Grafik in der Mitte ist die Hauptansicht.

- Blaue Knoten stehen für Personen.
- Braune Knoten stehen für Orte.
- Linien zeigen Beziehungen oder gemeinsames Auftreten in denselben Bescheinigungen.
- Der farbige Ring um einen Knoten zeigt seine Community, also eine automatisch erkannte Gruppe eng verbundener Knoten.

Ein Klick auf einen Knoten öffnet rechts Detailinformationen.

## Communities

Communities sind automatisch berechnete Gruppen im Netzwerk. Sie zeigen, welche Personen und Orte besonders häufig miteinander verbunden sind.

Das ist hilfreich, um zum Beispiel zu erkennen:

- welche Gelehrten in denselben Überlieferungszusammenhängen auftreten
- welche Orte mit bestimmten Personengruppen verbunden sind
- ob sich regionale oder zeitliche Cluster bilden
- welche Personen als Brücken zwischen Gruppen erscheinen

Die Communities sind eine rechnerische Annäherung. Sie sollten als Hinweis verstanden werden, nicht als endgültige historische Aussage.

## Wichtige Bedienelemente

### Suche

Mit dem Suchfeld können Sie nach Personen, Orten, Werktiteln, Bibliotheken, Signaturen oder Textstellen suchen.

Beispiele:

```text
دمشق
القاهرة
أبو بكر
Stabi
```

### Nodes

Hier wählen Sie, welche Arten von Knoten angezeigt werden:

- `People and places`: Personen und Orte
- `People`: nur Personen
- `Places`: nur Orte

### Links

Hier wählen Sie, welche Verbindungen angezeigt werden:

- `People-place and co-presence`: Personen-Orte-Verbindungen und gemeinsames Auftreten
- `People to places`: nur Personen-Orte-Verbindungen
- `Person co-presence`: Personen, die in denselben Bescheinigungen auftreten

### Limit

Legt fest, wie viele Knoten angezeigt werden.

Für die meisten Forschungsfragen ist ein kleineres Limit übersichtlicher:

- `140 nodes`: guter Einstieg
- `500 nodes`: breitere Übersicht
- `1,000` oder mehr: dichter und schwerer lesbar
- `No limit`: nur für spezielle Prüfungen verwenden

### Cluster Density

Bestimmt, wie eng Knoten innerhalb einer Community zusammengezogen werden.

- `Loose`: lockerer
- `Balanced`: ausgewogen
- `Tight`: enger
- `Very tight`: sehr kompakt

### Community Distance

Bestimmt, wie weit Communities voneinander getrennt werden.

- `Near`: näher zusammen
- `Balanced`: ausgewogen
- `Far`: weiter auseinander
- `Very far`: maximale Trennung

## Timeline

Unten befindet sich die Timeline. Sie zeigt datierte Bescheinigungen nach Jahren.

- Ein Klick auf einen Balken filtert das Netzwerk auf diesen Zeitraum.
- Ein Ziehen über mehrere Balken filtert auf einen größeren Zeitraum.
- `Clear years` entfernt den Zeitfilter.

Die Jahresangaben stammen aus den annotierten Datierungen. Bei unsicheren oder unvollständigen Datierungen ist Vorsicht geboten.

## Detailansicht

Wenn Sie auf einen Knoten klicken, erscheint rechts eine Detailansicht.

Dort sehen Sie:

- Name des Knotens
- Typ, zum Beispiel Person oder Ort
- Anzahl der verbundenen Bescheinigungen
- Rollen bei Personen
- verbundene Personen und Orte
- relevante Bescheinigungen

Wenn Sie eine Bescheinigung öffnen, sehen Sie:

- Werk
- Bibliothek
- Signatur
- Folio
- Datum
- Personen und Orte
- den arabischen Text mit Markierungen

## Renderer-Anzeige

Links unten in der Grafik steht entweder:

- `GPU renderer`
- `CPU renderer`

`GPU renderer` bedeutet, dass die Grafik mit WebGL über die Grafikkarte gezeichnet wird. Das ist meist schneller.

`CPU renderer` bedeutet, dass der Browser auf eine sichere Zeichenmethode zurückgefallen ist. Das ist normal, wenn WebGL nicht verfügbar ist oder der Browser Probleme mit der Grafikkarte meldet.

## Forschungshinweise

Die Netzwerkgrafik zeigt Beziehungen aus den Annotationen. Eine Linie bedeutet nicht automatisch eine direkte Lehrer-Schüler-Beziehung. Oft bedeutet sie zunächst nur:

- gemeinsames Auftreten in einer Bescheinigung
- Verbindung über Ort, Text, Handschrift oder Rolle
- Beteiligung am selben Überlieferungskontext

Für belastbare Aussagen sollten Sie immer die Detailansicht und den arabischen Originaltext prüfen.

## Praktische Empfehlungen

Für den Einstieg:

1. Beginnen Sie mit `140 nodes`.
2. Nutzen Sie `People and places`.
3. Setzen Sie `Cluster Density` auf `Balanced`.
4. Setzen Sie `Community Distance` auf `Far`.
5. Suchen Sie nach einem bekannten Ort oder Namen.
6. Öffnen Sie auffällige Knoten über die Detailansicht.
7. Prüfen Sie anschließend die zugehörigen Bescheinigungstexte.

Für größere Überblicksfragen:

1. Erhöhen Sie das Limit auf `500 nodes`.
2. Stellen Sie `Community Distance` auf `Very far`.
3. Nutzen Sie die Timeline, um Zeiträume einzugrenzen.

## Bekannte Grenzen

- Große Netzwerke können unübersichtlich werden.
- Automatisch berechnete Communities sind heuristisch.
- Datierungen können unvollständig oder unsicher sein.
- Personen mit ähnlichen Namen können getrennt erscheinen.
- Gleiche Personen können unterschiedlich geschrieben sein.
- Eine Netzwerkverbindung muss quellenkritisch geprüft werden.

## Ziel der Anwendung

Die Anwendung soll helfen, Muster in den Samāʿ-Bescheinigungen sichtbar zu machen:

- zentrale Personen
- wiederkehrende Orte
- Gruppierungen von Überlieferungskontexten
- zeitliche Konzentrationen
- mögliche Forschungsfragen für die weitere Quellenarbeit

Sie ist ein Werkzeug zur Orientierung und Hypothesenbildung, nicht das Ende der Analyse.

## Personen-Normdatei (ACP)

Über **Identity → Authority persons (ACP)** werden Personen nicht mehr über ihren Namens-String, sondern über die Personen-Normdatei des Projekts zusammengeführt ([authorityfiles-v1](https://github.com/arabicmanuscript001-bit/authorityfiles-v1)). Jede Personen-Annotation wird über ihre GUID einer ACP-ID zugeordnet. Gleichlautende Namen verschiedener Personen bleiben so getrennt, und unterschiedliche Schreibweisen derselben Person werden zusammengeführt. Nicht zugeordnete Nennungen werden in diesem Modus ausgeblendet. Wie viele Nennungen zugeordnet sind, zeigt die Kopfzeile.

**Links → Teacher to hearer** verbindet im selben Zertifikat Lehrer (`musmi`) mit Hörern (`sami`, `reader`). Die Detailansicht einer Person listet ihre Lehrer und Hörer auf.

Der Index `resources/authority_persons.json` wird aus einem lokalen Klon der Normdatei erzeugt:

```bash
git clone https://github.com/arabicmanuscript001-bit/authorityfiles-v1
python python/build_authority_index.py authorityfiles-v1/persons
```

## Ansichten auf Basis der Normdatei

Über die Reiter oberhalb der Grafik stehen neben dem Netzwerk weitere Ansichten zur Verfügung. Sie arbeiten immer mit den in der Normdatei identifizierten Personen (unabhängig von **Identity**) und folgen der Suche sowie dem Jahresfilter der Zeitleiste. Ein Klick auf eine Person öffnet ihre Detailansicht; dabei wird **Identity** automatisch auf *Authority persons (ACP)* gestellt.

- **Transmission**: Lehrer → Hörer über die Zeit. Jede Person steht beim Medianjahr der Bescheinigungen, in denen sie lehrt oder hört. Gestrichelte Linien folgen dem annotierten Isnad (`sanad_al_musmi`) in Textreihenfolge; Personen, die nur im Isnad vorkommen, stehen eine Generation (30 Jahre) vor ihrem Nachfolger. Am aussagekräftigsten mit einem ausgewählten Werk. Beim Überfahren einer Person werden ihre Lehrer- und Schülerketten hervorgehoben.
- **People**: alle identifizierten Personen nach belegtem Zeitraum (Normdatei) und Anzahl der Bescheinigungen, gefärbt nach der häufigsten Rolle.
- **Teachers × works**: welche Lehrer welche Werke wie oft weitergegeben haben.
- **Study circles**: Personen, die wiederholt gemeinsam auftreten (Paare und Gruppen, in denen alle Mitglieder mindestens *n*-mal zusammen vorkommen).
- **Authority coverage**: Anteil identifizierter Nennungen nach Bibliothek, Werk und Zeitraum; häufigste nicht identifizierte Namen (hervorgehoben, wenn dieselbe Namensform anderswo genau einer Person zugeordnet ist); gleiche Namen für verschiedene Personen; Personen mit vielen Namensformen.

In der Detailansicht einer Person zeigt **Career** ihre Rollen pro Jahr. Bei identifizierten Personen ist der belegte Zeitraum der Normdatei hinterlegt, Lebensdaten sind gestrichelt markiert. Bescheinigungen außerhalb dieses Zeitraums oder nach dem Todesjahr werden schwarz umrandet und aufgelistet: Hier lohnt sich eine Prüfung von Zuordnung oder Datierung.
