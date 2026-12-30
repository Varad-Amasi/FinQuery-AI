from decimal import Decimal as D

import pytest

from backend.finance import RULES, calculate, dec, from_question, indian


@pytest.mark.parametrize(
    "name,values,expected",
    [
        ("revenue growth", [153670, 162990], "6.06%"),
        ("profit growth", [27234, 25568], "-6.12%"),
        ("net profit margin", [26750, 162990], "16.41%"),
        ("gross profit margin", [30, 120], "25.00%"),
        ("operating profit margin", [81, 90], "90.00%"),
        ("roe", [500, 1000], "50.00%"),
        ("roa", [12, 48], "25.00%"),
        ("debt to equity", [30, 60], "0.50×"),
        ("current ratio", [97099, 42850], "2.27×"),
        ("quick ratio", [100, 10, 60], "1.50×"),
        ("eps", [350, 50], "7.00 INR/share"),
        ("cagr", [100, 121, 2], "10.00%"),
        ("roi", [80, 100], "25.00%"),
        ("simple interest", [100, 5, 2], "10.00 INR"),
        ("compound interest", [100, 10, 2], "21.00 INR"),
        ("emi", [100000, 10, 24], "4,614.49 INR"),
        ("emi", [12000, 0, 12], "1,000.00 INR"),
        ("sip", [1000, 0, 12], "12,000.00 INR"),
        ("sip", [1000, 12, 2], "2,030.10 INR"),
        ("absolute change", [10, 20], "10.00 INR"),
        ("margin change", [10, 20], "10.00 pp"),
    ],
)
def test_formula(name, values, expected):
    r = calculate(name, dict(zip(RULES[name][0], values, strict=False)))
    assert r["result"] == expected
    assert r["steps"] and r["substitution"] and r["inputs"] and r["formula"]


@pytest.mark.parametrize("values", [(0, 100), (-20, 50), ("", "-"), ("nan", "30")])
def test_growth_base(values):
    with pytest.raises(ValueError):
        calculate("profit growth", dict(zip(["previous", "current"], values, strict=False)))


def test_inputs():
    assert dec("(1,23,456)") == D(-123456)
    assert indian(12345678) == "1,23,45,678"
    assert (
        from_question("revenue growth", "Revenue growth from 50 lakh to 1 crore")["result"]
        == "100.00%"
    )
    with pytest.raises(ValueError):
        calculate("eps", {})
    with pytest.raises(ValueError):
        calculate("net profit margin", dict(profit=10, revenue=0))
    with pytest.raises(ValueError):
        calculate("net profit margin", dict(profit=10, revenue=20), periods=[2024, 2025])
    with pytest.raises(ValueError):
        from_question("revenue growth", "USD 25 to INR 30")
    with pytest.raises(ValueError):
        calculate("emi", dict(principal=100, rate=10, months=0))


def test_scale_and_scope():
    assert from_question("emi", "EMI on 10 lakh for 10 years at 9%")["result"] == "12,667.58 INR"
    assert (
        calculate(
            "net profit margin",
            {"profit": 50, "revenue": 1},
            units={"profit": "lakh", "revenue": "crore"},
        )["result"]
        == "50.00%"
    )
    with pytest.raises(ValueError):
        calculate(
            "net profit margin",
            {"profit": 10, "revenue": 20},
            scopes=["standalone", "consolidated"],
        )
    with pytest.raises(ValueError):
        dec("2,3,56")
    with pytest.raises(ValueError):
        calculate("roe", {"profit": 5, "average_equity": 10}, units={"profit": "USD"})
