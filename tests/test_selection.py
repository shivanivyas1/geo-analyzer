import re

import pytest

from geo_analyzer.selection import comparison_groups, included_samples

SAMPLES = {
    "sample_id": ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8"],
    "patient_id": ["p1", "p1", "p2", "p2", "p3", "p3", "p4", "p5"],
    "tissue": ["tumor", "normal", "tumor", "normal", "tumor", "normal", "tumor", "normal"],
    "smoking": ["current", "current", "never", "never", "current", "current", "never", "never"],
    "age": [60, 60, 52, 52, 71, 71, 66, 58],
}


def groups(**kwargs):
    a, b = comparison_groups(SAMPLES, **kwargs)
    return a.tolist(), b.tolist()


def test_each_group_holds_the_samples_with_its_value():
    assert groups(trait="tissue", group_a="normal", group_b="tumor") == ([1, 3, 5, 7], [0, 2, 4, 6])


def test_excluded_samples_are_left_out():
    a, _ = groups(trait="tissue", group_a="normal", group_b="tumor", excluded=["s8"])
    assert a == [1, 3, 5]


def test_a_subset_limits_both_groups():
    kwargs = {"trait": "smoking", "group_a": "never", "group_b": "current"}
    assert groups(**kwargs, subset={"tissue": "tumor"}, min_n=2) == ([2, 6], [0, 4])


def test_a_group_left_with_too_few_samples_is_refused():
    message = "Only 2 samples have tissue = normal; at least 3 are needed."
    with pytest.raises(ValueError, match=re.escape(message)):
        groups(trait="tissue", group_a="normal", group_b="tumor", excluded=["s6", "s8"])


def test_pairs_are_matched_by_patient():
    paired = groups(trait="tissue", group_a="normal", group_b="tumor", paired=True)
    assert paired == ([1, 3, 5], [0, 2, 4])  # p1, p2, p3; p4 and p5 have no partner


def test_pairing_refuses_a_patient_with_two_samples_in_one_group():
    samples = {**SAMPLES, "patient_id": ["p1", "p1", "p2", "p2", "p3", "p3", "p4", "p3"]}
    message = "Can't pair the samples: patient p3 has 2 samples with tissue = normal."
    with pytest.raises(ValueError, match=re.escape(message)):
        comparison_groups(samples, "tissue", "normal", "tumor", paired=True)


def test_pairing_needs_three_complete_pairs():
    message = "Only 2 patients have a sample in both groups; at least 3 pairs are needed."
    with pytest.raises(ValueError, match=re.escape(message)):
        groups(trait="tissue", group_a="normal", group_b="tumor", paired=True, excluded=["s1"])


@pytest.mark.parametrize(
    ("kwargs", "message"),
    [
        ({"group_a": "tumor", "group_b": "tumor"}, "Choose two different groups."),
        ({"group_a": "normal", "group_b": "blood"}, "No samples have tissue = blood."),
        (
            {"trait": "age", "group_a": "60", "group_b": "52"},
            "Can't compare by age: it holds numbers, not groups.",
        ),
        ({"trait": "stage", "group_a": "IA", "group_b": "IB"}, "Unknown trait: stage."),
        ({"subset": {"stage": "IA"}}, "Unknown trait: stage."),
        ({"excluded": ["s99"]}, "Unknown sample: s99."),
    ],
)
def test_impossible_requests_are_refused_with_a_reason(kwargs, message):
    request = {"trait": "tissue", "group_a": "normal", "group_b": "tumor", **kwargs}
    with pytest.raises(ValueError, match=re.escape(message)):
        comparison_groups(SAMPLES, **request)


def test_quality_and_sample_map_need_three_samples():
    assert included_samples(SAMPLES, ["s1"]).tolist() == [1, 2, 3, 4, 5, 6, 7]
    message = "Only 2 samples are left after the exclusions; at least 3 are needed."
    with pytest.raises(ValueError, match=re.escape(message)):
        included_samples(SAMPLES, ["s1", "s2", "s3", "s4", "s5", "s6"])
