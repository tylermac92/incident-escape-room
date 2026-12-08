"""CTL-16: the first visible signal (D-08) and the debrief payload."""

import asyncio

from fakes import DEBRIEF_COPY, ONSET_MS
from fastapi.testclient import TestClient
from test_actions import on_call, request
from test_declare import HEALS, T0

from controller import app as app_module
from controller.debrief import first_signal_ms

UP = {"signal": "x", "direction": "up", "floor": 1}


def series(after, base=lambda t: 4.0):
    """One sample a second to 1000 s; `after(t)` from onset on."""
    return [(t, after(t) if t > ONSET_MS else base(t)) for t in range(1000, 1_000_001, 1000)]


def test_the_first_run_of_ten_seconds_outside_the_band_counts():
    blip = lambda t: 9.0 if t <= ONSET_MS + 9000 or t > ONSET_MS + 20_000 else 4.0  # noqa: E731
    assert first_signal_ms(series(blip), ONSET_MS, UP) == ONSET_MS + 21_000  # the 9 s blip is too short


def test_the_floor_and_the_direction():
    assert first_signal_ms(series(lambda t: 4.9), ONSET_MS, UP) is None  # inside the 1-connection floor
    assert first_signal_ms(series(lambda t: 2.0), ONSET_MS, UP) is None  # outside, but downward
    down = {"signal": "x", "direction": "down", "floor": 2}
    assert first_signal_ms(series(lambda t: 1.0), ONSET_MS, down) == ONSET_MS + 1000


def test_three_sigma_widens_a_noisy_band():
    noisy = lambda t: 4.0 + (2 if t // 1000 % 2 else -2)  # noqa: E731  σ = 2: band ±6
    assert first_signal_ms(series(lambda t: 9.0, noisy), ONSET_MS, UP) is None
    assert first_signal_ms(series(lambda t: 11.0, noisy), ONSET_MS, UP) == ONSET_MS + 1000


def leaking(t):
    out = HEALS(t)
    out["ledger"]["pool_in_use"]["ledger.db"]["used"] = 6.0 if t > ONSET_MS + 5000 else 4.0
    return out


def test_the_debrief_of_a_declared_round(tmp_path):
    body, rnd, view = run_declared(tmp_path)
    assert "debrief" not in view
    assert (body["round_id"], body["outcome"], body["score"], body["score_max"]) == (rnd.id, "recovered", rnd.score, 1000)
    assert body["explanation"] == DEBRIEF_COPY["explanation"] and body["takeaway"] == DEBRIEF_COPY["takeaway"]
    assert (body["fault_began_ms"], body["alert_ms"], body["ttd_s"]) == (ONSET_MS, T0, 30)
    assert (body["first_signal_ms"], body["first_signal_offset_s"]) == (ONSET_MS + 6000, -24)
    assert (body["ttr_s"], body["healthy_from_ms"], body["declared_at_ms"]) == (6, T0 + 6000, T0 + 66_000)
    assert [c["text"] for c in body["clues"]] == DEBRIEF_COPY["clues"]
    assert body["clues"][0]["snapshot"] == {"from_ms": ONSET_MS - 60_000, "to_ms": T0 + 60_000}
    [action] = body["actions"]
    assert (action["type"], action["cost"], action["effect_class"], action["penalty"], action["t_s"]) == (
        "restart_service", 3, "no_effect", 25 + 30, 1)
    assert body["rejected"] == [{"type": "set_retry_policy", "target": "api", "params": {"mode": "backoff"},
                                 "reject_reason": "action_in_progress", "t_s": 1}]
    assert (body["held"], body["held_explanation"], body["note"]) == (True, DEBRIEF_COPY["held"], None)


def run_declared(tmp_path):
    async def main():
        game, rnd, link = await on_call(tmp_path, leaking)
        await game.act(rnd.id, request(1, "restart_service", "api"))
        try:
            await game.act(rnd.id, request(2, "set_retry_policy", "api", mode="backoff"))
        except Exception:
            pass
        link.neutralized = True
        await link.tick(65)
        await game.declare(rnd.id)
        return game.debrief(rnd.id), rnd, game.view(rnd)

    return asyncio.run(main())


def test_no_debrief_before_the_round_ends(tmp_path):
    async def main():
        game, rnd, link = await on_call(tmp_path)
        try:
            game.debrief(rnd.id)
        except Exception as e:
            return e.status, e.code

    assert asyncio.run(main()) == (409, "invalid_state")


def test_the_route():
    response = TestClient(app_module.app).get("/api/rounds/r_x/debrief")
    assert (response.status_code, response.json()["error"]["code"]) == (404, "not_found")
