"""Floor 2 — μοίρασμα ψήφου μέσα σε κοινές δεξαμενές κομμάτων + κανόνας στάθμισης ×2.
Προεπιλεγμένος τρόπος του Lab για κάθε νέα έρευνα με πρόθεση ψήφου (βλ. docs/synthetic-lab/FLOOR2.md)."""
from .weights import WEIGHT_CAP, WEIGHT_FLOOR, capped_rake, capped_adjust  # noqa: F401
from . import ecological, ptv, rules, twofloor  # noqa: F401
