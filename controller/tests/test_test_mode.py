"""CTL-19: the test-mode controls, and their absence in player mode."""

import asyncio

import pytest
from fakes import CONTENT, FakeSim
from fastapi.testclient import TestClient
from test_actions import BROKEN

from controller import app as app_module
from controller.game import Game


@pytest.fixture
def client(monkeypatch):
    def make(test_mode):
        monkeypatch.setattr(app_module.game, "test_mode", test_mode)
        return TestClient(app_module.app)
    return make


def test_player_mode_hides_every_test_control(client):
    c = client(False)
    for path, body in [("/api/test/clock/step", {"n": 10}), ("/api/test/clock/step", {"n": "bad"}),
                       ("/api/test/inject", {"kind": "ledger_slowdown", "duration_s": 10}),
                       ("/api/test/inject", {"kind": "anything"}), ("/api/test/other", {}),
                       ("/api/sessions/current/rounds", {"seed": 7})]:
        response = c.post(path, json=body)
        assert (response.status_code, response.json()["error"]["code"]) == (404, "not_found"), path


def test_test_mode_validates_the_enumerations(client):
    c = client(True)
    for body in [{"kind": "ledger_slowdown", "duration_s": 15}, {"kind": "db_outage", "duration_s": 10}]:
        assert c.post("/api/test/inject", json=body).status_code == 422
    assert c.post("/api/test/clock/step", json={"n": 601}).status_code == 422


def test_a_test_mode_round_has_a_fixed_seed_and_a_manual_clock(tmp_path):
    async def main():
        link = FakeSim(BROKEN)
        game = Game(link, lambda: False, tmp_path / "session.json", test_mode=True)
        game.content = CONTENT
        await game.new_session("standard")
        rnd = await game.prepare(seed=42)
        while rnd.state == "PREPARING":
            await asyncio.sleep(0)
        await game.start(rnd.id)
        t0 = game._tick["sim_time_ms"]
        await game.clock_step(20)
        await game.inject("ledger_slowdown", 10)
        for _ in range(5):
            await asyncio.sleep(0)
        return rnd, link, game._tick["sim_time_ms"] - t0

    rnd, link, moved = asyncio.run(main())
    kinds = [c["type"] for c in link.sent if c["type"] != "cmd.step" or c["n"] == 20]
    assert rnd.seed == 42 and rnd.state == "ACTIVE" and moved == 2000  # only the manual steps moved time
    assert kinds[-3:] == ["cmd.start_round", "cmd.step", "cmd.test_inject"] and "cmd.resume" not in kinds
    assert link.sent[-1] == {"type": "cmd.test_inject", "kind": "ledger_slowdown", "duration_s": 10}
