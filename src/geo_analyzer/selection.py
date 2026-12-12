"""Choosing each analysis's samples: exclusions, a subset, two groups and pairs by patient.

Every refusal is a ValueError whose message the app shows as it is.
"""

from __future__ import annotations

import numbers
from collections import Counter
from collections.abc import Mapping, Sequence

import numpy as np

from geo_analyzer.config import MIN_SAMPLES_PER_GROUP


def is_missing(value: object) -> bool:
    return value is None or (isinstance(value, float) and np.isnan(value))


def holds_numbers(values: Sequence) -> bool:
    """True when every value that is present is a number (a bool is not a number)."""
    present = [value for value in values if not is_missing(value)]
    return bool(present) and all(
        isinstance(value, numbers.Real) and not isinstance(value, (bool, np.bool_))
        for value in present
    )


def included_samples(
    samples: Mapping[str, Sequence],
    excluded: Sequence[str] = (),
    min_n: int = MIN_SAMPLES_PER_GROUP,
) -> np.ndarray:
    """Column indices of the samples left after the exclusions, in bundle order."""
    keep = _not_excluded(samples, excluded)
    if keep.sum() < min_n:
        raise ValueError(
            f"Only {keep.sum()} samples are left after the exclusions; at least {min_n} are needed."
        )
    return np.flatnonzero(keep)


def comparison_groups(
    samples: Mapping[str, Sequence],
    trait: str,
    group_a: str,
    group_b: str,
    subset: Mapping[str, str] | None = None,
    paired: bool = False,
    excluded: Sequence[str] = (),
    min_n: int = MIN_SAMPLES_PER_GROUP,
) -> tuple[np.ndarray, np.ndarray]:
    """Column indices of groups A and B, in bundle order.

    ``subset`` keeps only samples whose traits have the given values, in both groups. When
    ``paired``, only patients with a sample in both groups are kept, and A[i] and B[i] are
    the same patient, with patients sorted.
    """
    keep = _not_excluded(samples, excluded)
    subset = subset or {}
    for name in (trait, *subset):
        if name not in samples:
            raise ValueError(f"Unknown trait: {name}.")
    values = samples[trait]
    if holds_numbers(values):
        raise ValueError(f"Can't compare by {trait}: it holds numbers, not groups.")
    if group_a == group_b:
        raise ValueError("Choose two different groups.")
    for value in (group_a, group_b):
        if value not in values:
            raise ValueError(f"No samples have {trait} = {value}.")

    for name, wanted in subset.items():
        keep &= np.array([value == wanted for value in samples[name]])
    members = {}
    for value in (group_a, group_b):
        members[value] = np.flatnonzero(keep & np.array([v == value for v in values]))
        if len(members[value]) < min_n:
            raise ValueError(
                f"Only {len(members[value])} samples have {trait} = {value}; "
                f"at least {min_n} are needed."
            )
    a, b = members[group_a], members[group_b]
    if not paired:
        return a, b
    return _pair_by_patient(samples["patient_id"], trait, (group_a, a), (group_b, b), min_n=min_n)


def _not_excluded(samples: Mapping[str, Sequence], excluded: Sequence[str]) -> np.ndarray:
    ids = list(samples["sample_id"])
    known = set(ids)
    for sample in excluded:
        if sample not in known:
            raise ValueError(f"Unknown sample: {sample}.")
    dropped = set(excluded)
    return np.array([sample not in dropped for sample in ids])


def _pair_by_patient(
    patients: Sequence[str],
    trait: str,
    *groups: tuple[str, np.ndarray],
    min_n: int,
) -> tuple[np.ndarray, np.ndarray]:
    by_patient = []
    for value, columns in groups:
        counts = Counter(patients[i] for i in columns)
        for patient, k in counts.items():
            if k > 1:
                raise ValueError(
                    f"Can't pair the samples: patient {patient} has {k} samples "
                    f"with {trait} = {value}."
                )
        by_patient.append({patients[i]: i for i in columns})
    in_a, in_b = by_patient
    both = sorted(in_a.keys() & in_b.keys())
    if len(both) < min_n:
        raise ValueError(
            f"Only {len(both)} patients have a sample in both groups; "
            f"at least {min_n} pairs are needed."
        )
    return np.array([in_a[p] for p in both]), np.array([in_b[p] for p in both])
