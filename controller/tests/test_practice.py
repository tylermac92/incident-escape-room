"""CTL-21: practice mode has no countdown, never times out, and ends when the player chooses."""

import asyncio
import json

from fastapi.testclient import TestClient
from test_actions import code, on_call
from test_declare import HEALS

from controller import app as app_module


def test_a_practice_round_counts_up_and_never_times_out(tmp_path):
    async def main():
        game, rnd, link = await on_call(tmp_path, mode="practice")
        await link.tick(800)  # past the 720 s standard limit
        return game.view(rnd)

    view = asyncio.run(main())
    assert view["state"] == "ACTIVE" and view["timer_remaining_s"] is None and view["timer_elapsed_s"] == 801


def test_ending_a_stable_practice_round(tmp_path):
    async def main():
        game, rnd, link = await on_call(tmp_path, HEALS, mode="practice")
        link.neutralized = True
        await link.tick(65)  # healthy since T0 + 6 s: 60 s green
        await game.pause(rnd.id)
        await game.end(rnd.id)
        return game, rnd, link

    game, rnd, link = asyncio.run(main())
    assert (rnd.state, rnd.outcome, rnd.ttr_s, rnd.held) == ("DEBRIEF", "recovered_undeclared", 6, True)
    assert rnd.score["speed"] is None and rnd.score["hold"] == 100  # not declared: no +100 (§11.3)
    assert game.debrief(rnd.id)["score_max"] == 700 and link.sent[-1] == {"type": "cmd.stop"}
    assert [e["payload"]["to"] for e in game.events if e["kind"] == "state_change"][-2:] == ["ENDED", "DEBRIEF"]
    assert json.loads(game.results.read_text().splitlines()[0])["mode"] == "practice"


def test_ending_an_unstable_practice_round(tmp_path):
    async def main():
        game, rnd, link = await on_call(tmp_path, mode="practice")
        await link.tick(10)
        await game.end(rnd.id)
        return rnd

    rnd = asyncio.run(main())
    assert (rnd.outcome, rnd.ttr_s, rnd.score["speed"]) == ("not_recovered", None, None)


def test_standard_rounds_cannot_be_ended(tmp_path):
    async def main():
        game, rnd, link = await on_call(tmp_path)
        return await code(game.end(rnd.id)), rnd.state

    assert asyncio.run(main()) == ((409, "invalid_state"), "ACTIVE")


def test_the_route():
    response = TestClient(app_module.app).post("/api/rounds/r_x/end")
    assert (response.status_code, response.json()["error"]["code"]) == (404, "not_found")
