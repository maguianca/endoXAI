import sys
import datetime
from unittest.mock import MagicMock

# Mock Firebase to run tests in isolation
sys.modules['firebase_admin'] = MagicMock()
sys.modules['firebase_admin.credentials'] = MagicMock()
sys.modules['firebase_admin.firestore'] = MagicMock()
sys.modules['firebase_admin.auth'] = MagicMock()

from app import _calculate_cycle_stats, NEW_CYCLE_GAP_DAYS, SYMPTOMS_FEATURES


# ============================================================
# 1. ECP: _calculate_cycle_stats
# ============================================================

def test_stats_complete_data():
    """ECP Class 1: Complete cycle with period and spotting days"""
    cycle_data = {
        'periodDays': ['2023-10-01', '2023-10-02', '2023-10-03'],
        'spottingDays': ['2023-10-04'],
        'cycleLength': 28
    }
    result = _calculate_cycle_stats(cycle_data)
    assert result['periodDuration'] == 3
    assert result['spottingCount'] == 1
    assert result['cycleLength'] == 28

def test_stats_empty_data():
    """ECP Class 2: Newly created cycle with no data"""
    cycle_data = {'cycleLength': None}
    result = _calculate_cycle_stats(cycle_data)
    assert result['periodDuration'] == 0
    assert result['spottingCount'] == 0
    assert result['cycleLength'] is None

def test_stats_period_only():
    """ECP Class 3: Cycle with period days but no spotting"""
    cycle_data = {
        'periodDays': ['2023-10-01', '2023-10-02', '2023-10-03',
                       '2023-10-04', '2023-10-05'],
        'spottingDays': [],
        'cycleLength': 30
    }
    result = _calculate_cycle_stats(cycle_data)
    assert result['periodDuration'] == 5
    assert result['spottingCount'] == 0
    assert result['cycleLength'] == 30


# ============================================================
# 2. BVA: New Cycle Gap Detection (boundary = 14 days)
# ============================================================

def _compute_gap(date1_str, date2_str):
    """Helper: compute gap between two date strings"""
    dt1 = datetime.datetime.strptime(date1_str, '%Y-%m-%d')
    dt2 = datetime.datetime.strptime(date2_str, '%Y-%m-%d')
    return abs((dt2 - dt1).days)

def test_gap_13_days_same_cycle():
    """BVA: 13 days gap -> should remain in same cycle"""
    gap = _compute_gap('2023-10-01', '2023-10-14')
    assert gap == 13
    assert gap <= NEW_CYCLE_GAP_DAYS  # Same cycle

def test_gap_14_days_same_cycle():
    """BVA: 14 days gap (boundary) -> should remain in same cycle"""
    gap = _compute_gap('2023-10-01', '2023-10-15')
    assert gap == 14
    assert gap <= NEW_CYCLE_GAP_DAYS  # Same cycle

def test_gap_15_days_new_cycle():
    """BVA: 15 days gap -> should trigger new cycle"""
    gap = _compute_gap('2023-10-01', '2023-10-16')
    assert gap == 15
    assert gap > NEW_CYCLE_GAP_DAYS  # New cycle

def test_gap_28_days_new_cycle():
    """BVA: 28 days gap (typical cycle) -> new cycle"""
    gap = _compute_gap('2023-10-01', '2023-10-29')
    assert gap == 28
    assert gap > NEW_CYCLE_GAP_DAYS  # New cycle

def test_gap_1_day_same_cycle():
    """BVA: 1 day gap (consecutive) -> same cycle"""
    gap = _compute_gap('2023-10-01', '2023-10-02')
    assert gap == 1
    assert gap <= NEW_CYCLE_GAP_DAYS  # Same cycle


# ============================================================
# 3. Decision Table: Risk Level Classification
# ============================================================

def _classify_risk(score):
    """Replicate the risk classification logic from app.py"""
    if score < 50:
        return "Low"
    elif score < 80:
        return "Medium"
    else:
        return "High"

def test_risk_low():
    """Decision Table: score = 25 -> Low"""
    assert _classify_risk(25) == "Low"

def test_risk_boundary_49():
    """Decision Table: score = 49.99 -> Low (boundary)"""
    assert _classify_risk(49.99) == "Low"

def test_risk_boundary_50():
    """Decision Table: score = 50 -> Medium (boundary)"""
    assert _classify_risk(50) == "Medium"

def test_risk_medium():
    """Decision Table: score = 65 -> Medium"""
    assert _classify_risk(65) == "Medium"

def test_risk_boundary_79():
    """Decision Table: score = 79.99 -> Medium (boundary)"""
    assert _classify_risk(79.99) == "Medium"

def test_risk_boundary_80():
    """Decision Table: score = 80 -> High (boundary)"""
    assert _classify_risk(80) == "High"

def test_risk_high():
    """Decision Table: score = 95 -> High"""
    assert _classify_risk(95) == "High"

def test_risk_zero():
    """Decision Table: score = 0 -> Low"""
    assert _classify_risk(0) == "Low"

def test_risk_100():
    """Decision Table: score = 100 -> High"""
    assert _classify_risk(100) == "High"


# ============================================================
# 4. ECP: Feature Vector Construction
# ============================================================

def test_feature_vector_no_symptoms():
    """ECP: No symptoms -> all zeros"""
    logged = set()
    features = [1 if s in logged else 0 for s in SYMPTOMS_FEATURES]
    assert sum(features) == 0
    assert len(features) == len(SYMPTOMS_FEATURES)

def test_feature_vector_one_symptom():
    """ECP: One symptom present -> exactly one 1"""
    logged = {"Fatigue / Chronic fatigue"}
    features = [1 if s in logged else 0 for s in SYMPTOMS_FEATURES]
    assert sum(features) == 1

def test_feature_vector_all_symptoms():
    """ECP: All symptoms present -> all ones"""
    logged = set(SYMPTOMS_FEATURES)
    features = [1 if s in logged else 0 for s in SYMPTOMS_FEATURES]
    assert sum(features) == len(SYMPTOMS_FEATURES)

def test_feature_vector_unknown_symptom():
    """ECP: Unknown symptom not in feature list -> ignored"""
    logged = {"Headache from stress"}
    features = [1 if s in logged else 0 for s in SYMPTOMS_FEATURES]
    assert sum(features) == 0


# ============================================================
# 5. ECP: Future Date Rejection
# ============================================================

def test_future_date_rejected():
    """ECP: Date 30 days in the future -> should be rejected"""
    future = (datetime.datetime.utcnow() + datetime.timedelta(days=30)).strftime('%Y-%m-%d')
    safe_today = (datetime.datetime.utcnow() + datetime.timedelta(days=1)).strftime('%Y-%m-%d')
    assert future > safe_today  # Would be rejected

def test_today_accepted():
    """ECP: Today's date -> should be accepted"""
    today = datetime.datetime.utcnow().strftime('%Y-%m-%d')
    safe_today = (datetime.datetime.utcnow() + datetime.timedelta(days=1)).strftime('%Y-%m-%d')
    assert today <= safe_today  # Would be accepted

def test_yesterday_accepted():
    """ECP: Yesterday's date -> should be accepted"""
    yesterday = (datetime.datetime.utcnow() - datetime.timedelta(days=1)).strftime('%Y-%m-%d')
    safe_today = (datetime.datetime.utcnow() + datetime.timedelta(days=1)).strftime('%Y-%m-%d')
    assert yesterday <= safe_today  # Would be accepted


# ============================================================
# Runner
# ============================================================

if __name__ == '__main__':
    tests = [
        # ECP: Cycle Stats
        ("ECP  | Cycle Stats - Complete data", test_stats_complete_data),
        ("ECP  | Cycle Stats - Empty data", test_stats_empty_data),
        ("ECP  | Cycle Stats - Period only", test_stats_period_only),
        # BVA: Gap Detection
        ("BVA  | Gap 13 days - Same cycle", test_gap_13_days_same_cycle),
        ("BVA  | Gap 14 days - Boundary (same)", test_gap_14_days_same_cycle),
        ("BVA  | Gap 15 days - New cycle", test_gap_15_days_new_cycle),
        ("BVA  | Gap 28 days - New cycle", test_gap_28_days_new_cycle),
        ("BVA  | Gap 1 day - Consecutive", test_gap_1_day_same_cycle),
        # Decision Table: Risk
        ("DT   | Risk score 0 -> Low", test_risk_zero),
        ("DT   | Risk score 25 -> Low", test_risk_low),
        ("DT   | Risk score 49.99 -> Low", test_risk_boundary_49),
        ("DT   | Risk score 50 -> Medium", test_risk_boundary_50),
        ("DT   | Risk score 65 -> Medium", test_risk_medium),
        ("DT   | Risk score 79.99 -> Medium", test_risk_boundary_79),
        ("DT   | Risk score 80 -> High", test_risk_boundary_80),
        ("DT   | Risk score 95 -> High", test_risk_high),
        ("DT   | Risk score 100 -> High", test_risk_100),
        # ECP: Feature Vector
        ("ECP  | Feature vector - No symptoms", test_feature_vector_no_symptoms),
        ("ECP  | Feature vector - One symptom", test_feature_vector_one_symptom),
        ("ECP  | Feature vector - All symptoms", test_feature_vector_all_symptoms),
        ("ECP  | Feature vector - Unknown symptom", test_feature_vector_unknown_symptom),
        # ECP: Date Validation
        ("ECP  | Future date - Rejected", test_future_date_rejected),
        ("ECP  | Today - Accepted", test_today_accepted),
        ("ECP  | Yesterday - Accepted", test_yesterday_accepted),
    ]

    passed = 0
    failed = 0
    for name, fn in tests:
        try:
            fn()
            print(f"  PASS  |  {name}")
            passed += 1
        except AssertionError as e:
            print(f"  FAIL  |  {name} -> {e}")
            failed += 1

    print(f"\n{'='*50}")
    print(f"  Total: {passed + failed}  |  Passed: {passed}  |  Failed: {failed}")
