import json

from geo_analyzer.agreement import differences


def test_identical_results_agree():
    text = '{"a":[1.5,null,"x",true],"b":{"c":2}}'
    assert differences(text, text) == []


def test_numbers_within_one_millionth_agree():
    assert differences('{"p":[1.0000005,1e-13]}', '{"p":[1.0,0.0]}') == []


def test_numbers_further_apart_are_listed():
    assert differences('{"p":[1.00001]}', '{"p":[1.0]}') == ["p[0]: 1.00001 vs 1.0"]


def test_null_where_a_number_was_stored_is_listed():
    assert differences('{"t":[null]}', '{"t":[2.0]}') == ["t[0]: None vs 2.0"]


def test_shape_differences_are_listed():
    found = differences('{"a":[1],"b":{"c":1}}', '{"a":[1,2],"b":{"d":1}}')
    assert found == ["a: 1 items vs 2", "b: keys ['c'] vs ['d']"]


def test_at_most_twenty_differences_are_listed():
    live, stored = json.dumps({"x": [1.0] * 50}), json.dumps({"x": [2.0] * 50})
    assert len(differences(live, stored)) == 20
