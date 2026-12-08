"""The debrief (CTL-16, TDD §11.5, §12.3) and the first visible signal (D-08).

Each scenario names one leading signal and its direction. The band is mean ± max(3σ, floor) over
the 1 s samples in the 300 s before onset; the first visible signal is the start of the first run
of 10 or more consecutive seconds after onset outside the band in that direction.
"""

from statistics import mean, pstdev

from controller.health import _retry_share
from controller.scoring import action_penalty

BASELINE_MS = 300_000
RUN_S = 10
CLUE_MARGIN_MS = 60_000  # each clue's chart snapshot spans onset - 1 min to T0 + 1 min
SAVE_FAILED = "Couldn't save this result."

SIGNALS = {
    "ledger.pool_used": lambda s: s["ledger"]["pool_in_use"]["ledger.db"]["used"],
    "worker.completed_rps": lambda s: s["worker"]["throughput_rps"]["completed"],
    "ledger.retry_share": lambda s: _retry_share(s["ledger"]),
}


def first_signal_ms(samples: list[tuple[int, float]], onset_ms: int, spec: dict) -> int | None:
    """`samples`: (sim time, value), one per second in order. None if the signal never left its band."""
    base = [v for t, v in samples if onset_ms - BASELINE_MS < t <= onset_ms]
    if len(base) < 2:
        return None
    centre, width = mean(base), max(3 * pstdev(base), spec["floor"])
    sign = 1 if spec["direction"] == "up" else -1
    start, run = None, 0
    for t, v in samples:
        if t <= onset_ms:
            continue
        if sign * (v - centre) > width:
            start, run = (start if run else t), run + 1
            if run >= RUN_S:
                return start
        else:
            run = 0
    return None


def build(rnd, copy: dict, weights: dict, actions: list[dict], events: list[dict], first_ms: int | None) -> dict:
    t0 = rnd.t0_ms
    declared = [e["sim_time_ms"] for e in events if e["kind"] == "declaration" and e["payload"]["accepted"]]
    snapshot = {"from_ms": max(0, rnd.t_onset_ms - CLUE_MARGIN_MS), "to_ms": t0 + CLUE_MARGIN_MS}
    return {
        "round_id": rnd.id, "scenario_id": rnd.scenario_id, "mode": rnd.mode, "outcome": rnd.outcome,
        "score": rnd.score, "score_max": 700 if rnd.mode == "practice" else 1000,  # D-02: speed not scored
        "explanation": copy["explanation"],
        "fault_began_ms": rnd.t_onset_ms, "first_signal_ms": first_ms,
        "first_signal_offset_s": None if first_ms is None else (first_ms - t0) / 1000,
        "alert_ms": t0, "ttd_s": (t0 - rnd.t_onset_ms) / 1000,
        "healthy_from_ms": None if rnd.ttr_s is None else t0 + round(rnd.ttr_s * 1000), "ttr_s": rnd.ttr_s,
        "declared_at_ms": declared[0] if declared else None,
        "clues": [{"text": text, "snapshot": snapshot} for text in copy["clues"]],
        "actions": [{k: a[k] for k in ("id", "type", "target", "params", "cost", "status", "effect_class")}
                    | {"t_s": (a["submitted_at_ms"] - t0) / 1000, "penalty": action_penalty(weights, a)}
                    for a in actions if a["status"] != "rejected"],
        "rejected": [{k: a[k] for k in ("type", "target", "params", "reject_reason")}
                     | {"t_s": (a["submitted_at_ms"] - t0) / 1000} for a in actions if a["status"] == "rejected"],
        "held": rnd.held, "held_explanation": copy["held"] if rnd.held else copy["not_held"],
        "takeaway": copy["takeaway"],
        "note": None,  # SAVE_FAILED when the result could not be written (CTL-17)
    }
