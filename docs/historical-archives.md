# Historical incident archive

The archive is optional. Apply the historical_incidents migration after the private reader and member views. An owner of a noncommercial research installation can then open Incidents → Historical incident archives and import the pinned edition. Demo mode refuses imports. No records are packaged with the code.

## Provenance and rights

Advanced Dataset of Maritime cyber Incidents ReleAsed for Litterature, ADMIRAL dataset, retrieved from https://www.m-cert.fr/admiral/ (France Cyber Maritime, M-CERT, © 2024). The dataset is licensed under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). See the [publisher's terms](https://gitlab.com/m-cert/admiral). Retain source credit, the licence and the change notice. Do not use this dataset commercially without separate permission. The software licence does not cover the dataset. The publisher does not warrant the reports or endorse Maribly's associations. Third-party articles are outside the import.

The [JSON edition](https://www.m-cert.fr/admiral/admiral.json) contains 473 records from 1980 to 2024. The importer checks SHA-256 d340c1347a54c8bdaafbec935713bc667925bdbe75344d253035d8afe5622d6e before decoding. It preserves incident IDs, stores text without HTML, separates category, country and target, and retains year precision since dates can be partial. A different edition requires a new review. The (archive, source_id) key makes reruns safe. MCAD from NHL Stenden stays an external link. Its records are not imported.

## Component associations

Review admiral-2024-v1 screens source narratives against the 34 reference functions. A link needs both a reviewed source ID and a matching phrase in that narrative. The joint GPS/AIS category is never used as evidence. Steering symptoms identify a function, not a component failure diagnosis. ECDIS settings concern navigation integration, while an erroneous ENC concerns chart data. No inference is made from the mere presence of an onboard computer, an attack on an equipment supplier or an affected port crane. An unlinked record can still describe a real incident.

For this edition 20 records have at least one functional association. The rest remain searchable. Counts are archive records, not independent confirmed attacks. No propagation, gap scoring, model extraction, alerting or news ingestion is performed. Authenticated, rate-limited views are paged in groups of ten. No client role can read the table directly. Original records remain accessible at the publisher.
